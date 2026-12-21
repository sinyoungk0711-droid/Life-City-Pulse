"""Local editor CLI. Run with a dedicated newsroom database writer account."""
import argparse
import json
import re

from .db import current_dataset, database


def create_draft(slug, title, author, evidence_ids):
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) or len(slug) > 80:
        raise ValueError("기사 slug는 80자 이하 영문 소문자·숫자·하이픈으로 입력하세요.")
    if not 0 < len(author.strip()) <= 80 or not 0 < len(title.strip()) <= 180:
        raise ValueError("작성자와 제목을 올바르게 입력하세요.")
    version = current_dataset()
    with database(write=True) as cursor:
        blocks = []
        for evidence_id in dict.fromkeys(evidence_ids):
            cursor.execute(
                """SELECT evidence_id,year,region,category,facility_count,rate FROM culture_metrics
                   WHERE dataset_version=%s AND evidence_id=%s""", (version, evidence_id))
            row = cursor.fetchone()
            if row is None:
                raise ValueError(f"등록되지 않은 근거: {evidence_id}")
            label = "문화시설" if row["category"] == "전체" else row["category"]
            blocks.append({
                "evidence_id": evidence_id,
                "text": f"{row['year']}년 총람 기준 {row['region']}의 {label}은 "
                        f"{row['facility_count']:,}곳으로, 주민등록 인구 10만 명당 {row['rate']:.2f}곳입니다.",
            })
        if not blocks:
            raise ValueError("근거를 한 건 이상 입력하세요.")
        cursor.execute(
            "INSERT INTO article_version (slug,dataset_version,title,author,blocks) VALUES (%s,%s,%s,%s,%s)",
            (slug, version, title.strip(), author.strip(), json.dumps(blocks, ensure_ascii=False)))
        return cursor.lastrowid


def approve(version_id, reviewer):
    reviewer = reviewer.strip()
    if not 0 < len(reviewer) <= 80:
        raise ValueError("검수자 ID는 1~80자여야 합니다.")
    with database(write=True) as cursor:
        cursor.execute(
            """UPDATE article_version SET state='approved',reviewer=%s,reviewed_at=UTC_TIMESTAMP(6)
               WHERE id=%s AND state='draft' AND author<>%s""", (reviewer, version_id, reviewer))
        if cursor.rowcount != 1:
            raise ValueError("초안이 없거나 이미 검수됐거나 작성자와 검수자가 같습니다.")


def publish(version_id):
    with database(write=True) as cursor:
        cursor.execute("SELECT slug FROM article_version WHERE id=%s", (version_id,))
        found = cursor.fetchone()
        if found is None:
            raise ValueError("기사 버전을 찾을 수 없습니다.")
        cursor.execute("SELECT id,state,dataset_version FROM article_version WHERE slug=%s ORDER BY id FOR UPDATE",
                       (found["slug"],))
        row = cursor.fetchall()[-1]
        if row["id"] != version_id or row["state"] != "approved" or row["dataset_version"] != current_dataset():
            raise ValueError("현재 데이터셋과 일치하는 최신 승인 버전만 발행할 수 있습니다.")
        cursor.execute("UPDATE article_version SET state='superseded' WHERE current_slug=%s", (found["slug"],))
        cursor.execute("UPDATE article_version SET state='published',published_at=UTC_TIMESTAMP(6) WHERE id=%s", (version_id,))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    draft = commands.add_parser("draft")
    draft.add_argument("--slug", default="culture-gap")
    draft.add_argument("--title", required=True)
    draft.add_argument("--author", required=True)
    draft.add_argument("--evidence", action="append", required=True)
    review = commands.add_parser("approve")
    review.add_argument("version", type=int)
    review.add_argument("--reviewer", required=True)
    review.add_argument("--confirm", action="store_true", required=True)
    release = commands.add_parser("publish")
    release.add_argument("version", type=int)
    args = parser.parse_args()
    try:
        if args.action == "draft":
            print(create_draft(args.slug, args.title, args.author, args.evidence))
        elif args.action == "approve":
            approve(args.version, args.reviewer)
            print(f"승인 기록: {args.version}")
        else:
            publish(args.version)
            print(f"발행 기록: {args.version}")
    except ValueError as error:
        parser.exit(1, str(error) + "\n")


if __name__ == "__main__":
    main()

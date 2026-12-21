"""Local editor CLI. Run with a dedicated newsroom database writer account."""
import argparse
import json
import re

from .db import current_dataset, database
from .facts import load_facts, statement


def create_draft(slug, title, author, evidence_ids):
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) or len(slug) > 80:
        raise ValueError("기사 slug는 80자 이하 영문 소문자·숫자·하이픈으로 입력하세요.")
    if not 0 < len(author.strip()) <= 80 or not 0 < len(title.strip()) <= 180:
        raise ValueError("작성자와 제목을 올바르게 입력하세요.")
    version = current_dataset()
    with database(write=True) as cursor:
        facts = load_facts(cursor, version, evidence_ids)
        blocks = [{"evidence_id": fact["evidence_id"], "text": statement(fact)} for fact in facts]
        cursor.execute(
            "INSERT INTO article_version (slug,dataset_version,title,author,blocks) VALUES (%s,%s,%s,%s,%s)",
            (slug, version, title.strip(), author.strip(), json.dumps(blocks, ensure_ascii=False)))
        return cursor.lastrowid


def manifest_for(cursor, article):
    blocks = json.loads(article["blocks"])
    if not blocks or any(not isinstance(block, dict) or not block.get("evidence_id") for block in blocks):
        raise ValueError("기사에 검증할 근거가 없거나 형식이 올바르지 않습니다.")
    facts = load_facts(cursor, article["dataset_version"], [block["evidence_id"] for block in blocks])
    verified = [{"evidence_id": fact["evidence_id"], "text": statement(fact)} for fact in facts]
    if blocks != verified:
        raise ValueError("기사 문장과 근거 수치가 일치하지 않습니다. 새 초안을 만들어 검수하세요.")
    return {
        "article_version": article["id"],
        "dataset_version": article["dataset_version"],
        "slug": article["slug"],
        "title": article["title"],
        "author": article["author"],
        "blocks": verified,
        "facts": facts,
    }


def review(version_id):
    with database(write=True) as cursor:
        cursor.execute("SELECT id,slug,title,author,dataset_version,blocks,state FROM article_version WHERE id=%s",
                       (version_id,))
        found = cursor.fetchone()
        if found is None:
            raise ValueError("기사 버전을 찾을 수 없습니다.")
        return {**manifest_for(cursor, found), "state": found["state"]}


def latest_for_update(cursor, version_id):
    cursor.execute("SELECT slug FROM article_version WHERE id=%s", (version_id,))
    found = cursor.fetchone()
    if found is None:
        raise ValueError("기사 버전을 찾을 수 없습니다.")
    cursor.execute(
        """SELECT id,slug,title,author,dataset_version,blocks,state
           FROM article_version WHERE slug=%s ORDER BY id FOR UPDATE""",
        (found["slug"],),
    )
    editions = cursor.fetchall()
    if not editions or editions[-1]["id"] != version_id or editions[-1]["dataset_version"] != current_dataset():
        raise ValueError("현재 데이터셋과 일치하는 최신 기사 버전만 처리할 수 있습니다.")
    return editions[-1]


def approve(version_id, reviewer):
    reviewer = reviewer.strip()
    if not 0 < len(reviewer) <= 80:
        raise ValueError("검수자 ID는 1~80자여야 합니다.")
    with database(write=True) as cursor:
        row = latest_for_update(cursor, version_id)
        if row["state"] not in {"draft", "approved"}:
            raise ValueError("초안이나 승인 대기 중인 최신 버전만 검수할 수 있습니다.")
        manifest = manifest_for(cursor, row)
        cursor.execute(
            """UPDATE article_version SET state='approved',reviewer=%s,reviewed_at=UTC_TIMESTAMP(6)
               WHERE id=%s AND author<>%s""",
            (reviewer, version_id, reviewer),
        )
        if cursor.rowcount != 1:
            raise ValueError("작성자와 검수자는 달라야 합니다.")
        snapshot = json.dumps(manifest, ensure_ascii=False)
        cursor.execute(
            """INSERT INTO article_verification (article_version_id,manifest) VALUES (%s,%s)
               ON DUPLICATE KEY UPDATE manifest=%s""",
            (version_id, snapshot, snapshot),
        )


def publish(version_id):
    with database(write=True) as cursor:
        row = latest_for_update(cursor, version_id)
        if row["state"] != "approved":
            raise ValueError("최신 승인 버전만 발행할 수 있습니다.")
        cursor.execute("SELECT manifest FROM article_verification WHERE article_version_id=%s FOR UPDATE",
                       (version_id,))
        checked = cursor.fetchone()
        if checked is None or json.loads(checked["manifest"]) != manifest_for(cursor, row):
            raise ValueError("승인 시점과 기사 또는 근거가 다릅니다. 검수한 후 다시 승인하세요.")
        cursor.execute("UPDATE article_version SET state='superseded' WHERE current_slug=%s", (row["slug"],))
        cursor.execute("UPDATE article_version SET state='published',published_at=UTC_TIMESTAMP(6) WHERE id=%s",
                       (version_id,))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    draft = commands.add_parser("draft")
    draft.add_argument("--slug", default="culture-gap")
    draft.add_argument("--title", required=True)
    draft.add_argument("--author", required=True)
    draft.add_argument("--evidence", action="append", required=True)
    check = commands.add_parser("review", help="검수할 근거와 기사 문장을 JSON으로 확인")
    check.add_argument("version", type=int)
    approval = commands.add_parser("approve")
    approval.add_argument("version", type=int)
    approval.add_argument("--reviewer", required=True)
    approval.add_argument("--confirm", action="store_true", required=True)
    release = commands.add_parser("publish")
    release.add_argument("version", type=int)
    args = parser.parse_args()
    try:
        if args.action == "draft":
            print(create_draft(args.slug, args.title, args.author, args.evidence))
        elif args.action == "review":
            print(json.dumps(review(args.version), ensure_ascii=False, indent=2))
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

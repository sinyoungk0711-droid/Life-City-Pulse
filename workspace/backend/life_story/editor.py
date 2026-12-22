"""Local editor CLI. Run with a dedicated newsroom database writer account."""
import argparse
import json
import re

from .activity import audit
from .db import current_dataset, database
from .facts import load_facts, statement


def create_draft(slug, title, author, evidence_ids, *, editorial=None, base_version=None):
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) or len(slug) > 80:
        raise ValueError("기사 slug는 80자 이하 영문 소문자·숫자·하이픈으로 입력하세요.")
    if not 0 < len(author.strip()) <= 80 or not 0 < len(title.strip()) <= 180:
        raise ValueError("작성자와 제목을 올바르게 입력하세요.")
    version = current_dataset()
    with database(write=True) as cursor:
        if base_version is not None and latest_for_update(cursor, base_version)["slug"] != slug:
            raise ValueError("개정판은 기존 기사의 주소 식별자를 사용해야 합니다.")
        facts = load_facts(cursor, version, evidence_ids)
        blocks = [{"evidence_id": fact["evidence_id"], "text": statement(fact)} for fact in facts]
        cursor.execute(
            "INSERT INTO article_version (slug,dataset_version,title,author,blocks) VALUES (%s,%s,%s,%s,%s)",
            (slug, version, title.strip(), author.strip(), json.dumps(blocks, ensure_ascii=False)))
        version_id = cursor.lastrowid
        if editorial and any(editorial.values()):
            cursor.execute(
                "INSERT INTO article_workspace (article_version_id,deck,body,caption) VALUES (%s,%s,%s,%s)",
                (version_id, editorial["deck"], editorial["body"], editorial["caption"]),
            )
        audit(cursor, author, "revision" if base_version is not None else "draft", version_id)
        return version_id


def workspace_record(cursor, version_id):
    cursor.execute("SELECT * FROM article_workspace WHERE article_version_id=%s", (version_id,))
    return cursor.fetchone() or {}


def manifest_for(cursor, article):
    blocks = json.loads(article["blocks"])
    if not blocks or any(not isinstance(block, dict) or not block.get("evidence_id") for block in blocks):
        raise ValueError("기사에 검증할 근거가 없거나 형식이 올바르지 않습니다.")
    facts = load_facts(cursor, article["dataset_version"], [block["evidence_id"] for block in blocks])
    verified = [{"evidence_id": fact["evidence_id"], "text": statement(fact)} for fact in facts]
    if blocks != verified:
        raise ValueError("기사 문장과 근거 수치가 일치하지 않습니다. 새 초안을 만들어 검수하세요.")
    manifest = {
        "article_version": article["id"],
        "dataset_version": article["dataset_version"],
        "slug": article["slug"],
        "title": article["title"],
        "author": article["author"],
        "blocks": verified,
        "facts": facts,
    }
    editorial = {field: article.get(field) or "" for field in ("deck", "body", "caption")}
    if any(editorial.values()):
        manifest["editorial"] = editorial
    return manifest


def dashboard():
    dataset = current_dataset()
    with database(write=True) as cursor:
        cursor.execute(
            """SELECT (SELECT COUNT(DISTINCT region_code) FROM population_observation
                       WHERE dataset_version=%s) AS region_count,
                      (SELECT COUNT(DISTINCT slug) FROM article_version
                       WHERE dataset_version=%s) AS article_count""", (dataset, dataset),
        )
        counts = cursor.fetchone()
        cursor.execute(
            """SELECT a.id,a.slug,a.title,a.author,a.reviewer,a.state,a.reviewed_at,a.published_at,
                      JSON_LENGTH(a.blocks) AS evidence_count, w.hold_reason,w.checked_at
               FROM article_version a LEFT JOIN article_workspace w ON w.article_version_id=a.id
               WHERE a.dataset_version=%s AND NOT EXISTS (
                  SELECT 1 FROM article_version newer WHERE newer.slug=a.slug AND newer.id>a.id
               )
               ORDER BY a.state IN ('draft','approved') DESC, a.id DESC LIMIT 1""", (dataset,),
        )
        active = cursor.fetchone()
        cursor.execute(
            """SELECT a.id,a.title,a.state,a.reviewed_at,a.published_at,w.checked_at,w.hold_reason
               FROM article_version a LEFT JOIN article_workspace w ON w.article_version_id=a.id
               WHERE a.dataset_version=%s
               ORDER BY COALESCE(a.published_at,a.reviewed_at,w.checked_at) DESC, a.id DESC LIMIT 5""",
            (dataset,),
        )
        return {**counts, "active": active, "recent": cursor.fetchall()}


def versions(before=None, state=None):
    with database(write=True) as cursor:
        query = """SELECT a.id,a.slug,a.title,a.author,a.dataset_version,a.state,a.reviewer,
                          a.reviewed_at,a.published_at,w.hold_reason,w.checked_at,
                          NOT EXISTS (SELECT 1 FROM article_version newer
                                      WHERE newer.slug=a.slug AND newer.id>a.id) AS is_latest
                   FROM article_version a LEFT JOIN article_workspace w ON w.article_version_id=a.id"""
        clauses = []
        params = []
        if before is not None:
            clauses.append("a.id < %s")
            params.append(before)
        if state:
            if state == "held":
                clauses.append("w.hold_reason IS NOT NULL")
            else:
                clauses.append("a.state=%s")
                params.append(state)
                if state == "draft":
                    clauses.append("w.hold_reason IS NULL")
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        cursor.execute(query + where + " ORDER BY a.id DESC LIMIT 51", params)
        rows = cursor.fetchall()
        return {"rows": rows[:50], "next_before": rows[49]["id"] if len(rows) > 50 else None}


def review(version_id):
    with database(write=True) as cursor:
        cursor.execute(
            """SELECT a.*, w.deck,w.body,w.caption,w.hold_reason,w.checked_manifest,w.checked_by,w.checked_at,
                      m.reviewed_at AS p3_media_reviewed_at,
                      NOT EXISTS (SELECT 1 FROM article_version newer
                                  WHERE newer.slug=a.slug AND newer.id>a.id) AS is_latest
               FROM article_version a LEFT JOIN article_workspace w ON w.article_version_id=a.id
               LEFT JOIN article_media_review m ON m.article_version_id=a.id
               WHERE a.id=%s""", (version_id,),
        )
        found = cursor.fetchone()
        if found is None:
            raise ValueError("기사 버전을 찾을 수 없습니다.")
        manifest = manifest_for(cursor, found)
        return {
            **manifest, "state": found["state"], "is_latest": bool(found["is_latest"]),
            "reviewer": found["reviewer"], "reviewed_at": found["reviewed_at"],
            "published_at": found["published_at"], "hold_reason": found["hold_reason"],
            "checked_at": found["checked_at"], "checked_by": found["checked_by"],
            "p3_media_reviewed_at": found["p3_media_reviewed_at"],
            "factcheck_complete": not found["hold_reason"] and bool(found["checked_manifest"])
                                  and json.loads(found["checked_manifest"]) == manifest,
        }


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


def check_evidence(manifest, evidence_ids):
    required = {fact["evidence_id"] for fact in manifest["facts"]}
    if set(evidence_ids) != required:
        raise ValueError("기사에 연결된 근거를 모두 확인해야 합니다.")


def factcheck(version_id, reviewer, checked_evidence_ids, copy_checked):
    with database(write=True) as cursor:
        article = latest_for_update(cursor, version_id)
        workspace = workspace_record(cursor, version_id)
        if article["state"] != "draft" or workspace.get("hold_reason"):
            raise ValueError("보류되지 않은 최신 초안만 팩트체크를 완료할 수 있습니다.")
        if article["author"].casefold() == reviewer.casefold():
            raise ValueError("작성자와 검수자는 달라야 합니다.")
        manifest = manifest_for(cursor, {**article, **workspace})
        check_evidence(manifest, checked_evidence_ids)
        if manifest.get("editorial") and not copy_checked:
            raise ValueError("부제·본문·캡션의 문장도 원자료와 대조하세요.")
        cursor.execute(
            """INSERT INTO article_workspace (article_version_id,checked_manifest,checked_by,checked_at)
               VALUES (%s,%s,%s,UTC_TIMESTAMP(6)) AS incoming
               ON DUPLICATE KEY UPDATE checked_manifest=incoming.checked_manifest,
                 checked_by=incoming.checked_by, checked_at=incoming.checked_at""",
            (version_id, json.dumps(manifest, ensure_ascii=False), reviewer),
        )
        audit(cursor, reviewer, "factcheck", version_id)


def set_hold(version_id, reason, role="editor"):
    with database(write=True) as cursor:
        row = latest_for_update(cursor, version_id)
        if row["state"] != "draft":
            raise ValueError("검수 중인 초안만 보류하거나 보류를 해제할 수 있습니다.")
        cursor.execute(
            """INSERT INTO article_workspace (article_version_id,hold_reason) VALUES (%s,%s) AS incoming
               ON DUPLICATE KEY UPDATE hold_reason=incoming.hold_reason,
                 checked_manifest=NULL, checked_at=NULL, checked_by=NULL""",
            (version_id, reason),
        )
        audit(cursor, role, "hold" if reason else "release_hold", version_id)


def approve(version_id, reviewer, checked_evidence_ids=None, *, require_factcheck=False):
    reviewer = reviewer.strip()
    if not 0 < len(reviewer) <= 80:
        raise ValueError("검수자 ID는 1~80자여야 합니다.")
    with database(write=True) as cursor:
        row = latest_for_update(cursor, version_id)
        if row["state"] not in {"draft", "approved"}:
            raise ValueError("초안이나 승인 대기 중인 최신 버전만 검수할 수 있습니다.")
        workspace = workspace_record(cursor, version_id)
        if workspace.get("hold_reason"):
            raise ValueError("보류 사유를 해결하고 팩트체크를 다시 완료하세요.")
        manifest = manifest_for(cursor, {**row, **workspace})
        if checked_evidence_ids is not None:
            check_evidence(manifest, checked_evidence_ids)
        if require_factcheck or manifest.get("editorial"):
            snapshot = workspace.get("checked_manifest")
            if not snapshot or json.loads(snapshot) != manifest:
                raise ValueError("현재 버전의 팩트체크를 완료하세요.")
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
        audit(cursor, reviewer, "approve", version_id)


def publish(version_id, actor=None):
    with database(write=True) as cursor:
        row = latest_for_update(cursor, version_id)
        if row["state"] != "approved":
            raise ValueError("최신 승인 버전만 발행할 수 있습니다.")
        cursor.execute("SELECT manifest FROM article_verification WHERE article_version_id=%s FOR UPDATE",
                       (version_id,))
        checked = cursor.fetchone()
        workspace = workspace_record(cursor, version_id)
        if checked is None or json.loads(checked["manifest"]) != manifest_for(cursor, {**row, **workspace}):
            raise ValueError("승인 시점과 기사 또는 근거가 다릅니다. 검수한 후 다시 승인하세요.")
        cursor.execute("UPDATE article_version SET state='superseded' WHERE current_slug=%s", (row["slug"],))
        cursor.execute("UPDATE article_version SET state='published',published_at=UTC_TIMESTAMP(6) WHERE id=%s",
                       (version_id,))
        audit(cursor, actor or "local-cli", "publish", version_id)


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
            print(json.dumps(review(args.version), ensure_ascii=False, indent=2, default=str))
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

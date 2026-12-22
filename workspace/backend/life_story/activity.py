"""Shared audit writes for editorial and workspace transactions."""


def audit(cursor, actor, action, subject):
    cursor.execute(
        "INSERT INTO platform_audit (actor,action,subject,created_at) VALUES (%s,%s,%s,UTC_TIMESTAMP(6))",
        (actor, action, str(subject)),
    )

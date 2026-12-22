from contextlib import contextmanager
import os

import pymysql
from pymysql.cursors import DictCursor


def current_dataset():
    return os.environ.get("LS_DATASET_VERSION", "721f0d724030")


@contextmanager
def database(*, write=False):
    fallback_user = "life_story_editor" if write else "life_story_reader"
    role = "WRITE" if write else "READ"
    connection = pymysql.connect(
        host=os.environ.get("LS_DB_HOST", "127.0.0.1"),
        port=int(os.environ.get("LS_DB_PORT", "3306")),
        database=os.environ.get("LS_DB_NAME", "life_story"),
        user=os.environ.get(f"LS_DB_{role}_USER", os.environ.get("LS_DB_USER", fallback_user)),
        password=os.environ.get(f"LS_DB_{role}_PASSWORD", os.environ.get("LS_DB_PASSWORD", "")),
        charset="utf8mb4",
        cursorclass=DictCursor,
        connect_timeout=5,
        read_timeout=15,
        write_timeout=15,
        autocommit=not write,
    )
    try:
        with connection.cursor() as cursor:
            yield cursor
        if write:
            connection.commit()
    except Exception:
        if write:
            connection.rollback()
        raise
    finally:
        connection.close()

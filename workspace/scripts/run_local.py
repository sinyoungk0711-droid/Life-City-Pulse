"""Run the local Culture Gap web app and its own MySQL instance on Windows."""
import argparse
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import time

import pymysql
from pymysql.constants import CLIENT


ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / ".local"
DATA = LOCAL / "mysql"
CREDENTIALS = LOCAL / "runtime.json"
DEFAULT_MYSQL = Path(r"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqld.exe")
ACCOUNTS = {"reader": "life_story_reader", "writer": "life_story_editor"}


def load_credentials():
    if CREDENTIALS.is_file():
        return json.loads(CREDENTIALS.read_text(encoding="utf-8"))
    LOCAL.mkdir(exist_ok=True)
    credentials = {
        "root": secrets.token_hex(32),
        "reader": secrets.token_hex(32),
        "writer": secrets.token_hex(32),
        "reporter_token": secrets.token_urlsafe(32),
        "editor_token": secrets.token_urlsafe(32),
    }
    try:
        with CREDENTIALS.open("x", encoding="utf-8") as output:
            json.dump(credentials, output, indent=2)
    except FileExistsError:
        return json.loads(CREDENTIALS.read_text(encoding="utf-8"))
    return credentials


def load_admin_token():
    path = LOCAL / "admin-key.txt"
    if not path.is_file():
        try:
            with path.open("x", encoding="ascii") as output:
                output.write(secrets.token_urlsafe(32))
        except FileExistsError:
            pass
    return path.read_text(encoding="ascii").strip()


def require_free_port(port):
    with socket.socket() as probe:
        if probe.connect_ex(("127.0.0.1", port)) == 0:
            raise RuntimeError(f"포트 {port}가 사용 중입니다. 실행 중인 서버를 확인하거나 다른 포트를 지정하세요.")


def mysql_connection(port, user, password, database=None):
    return pymysql.connect(
        host="127.0.0.1", port=port, user=user, password=password, database=database,
        charset="utf8mb4", autocommit=True, connect_timeout=2, read_timeout=10,
        client_flag=CLIENT.MULTI_STATEMENTS,
    )


def wait_for_mysql(server, port, credentials):
    deadline = time.monotonic() + 40
    while time.monotonic() < deadline:
        if server.poll() is not None:
            break
        try:
            return mysql_connection(port, "root", credentials["root"])
        except pymysql.err.OperationalError:
            time.sleep(.3)
    raise RuntimeError("프로젝트 MySQL을 시작하지 못했습니다. .local/mysql.log를 확인하세요.")


def apply_sql(cursor, source):
    cursor.execute(source)
    while cursor.nextset():
        pass


def prepare_database(admin, credentials):
    with admin.cursor() as cursor:
        cursor.execute("SELECT GET_LOCK('life_story_local_install', 10)")
        if cursor.fetchone()[0] != 1:
            raise RuntimeError("프로젝트 데이터 초기화가 이미 실행 중입니다.")
        apply_sql(cursor, (ROOT / "db" / "001_schema.sql").read_text(encoding="utf-8"))
        cursor.execute("SELECT 1 FROM dataset_version WHERE version=%s", ("721f0d724030",))
        version_exists = cursor.fetchone() is not None
        if not version_exists:
            apply_sql(cursor, (ROOT / "db" / "002_culture_gap.sql").read_text(encoding="utf-8"))
        apply_sql(cursor, (ROOT / "db" / "004_newsroom.sql").read_text(encoding="utf-8"))
        apply_sql(cursor, (ROOT / "db" / "005_platform.sql").read_text(encoding="utf-8"))
        apply_sql(cursor, (ROOT / "db" / "006_p3_media.sql").read_text(encoding="utf-8"))
        cursor.execute("SELECT 1 FROM dataset_version WHERE version=%s", ("public-library-2017-26",))
        if cursor.fetchone() is None:
            apply_sql(cursor, (ROOT / "db" / "007_library_history.sql").read_text(encoding="utf-8"))
        apply_sql(cursor, (ROOT / "db" / "008_article_cover.sql").read_text(encoding="utf-8"))
        roles = (ROOT / "db" / "003_roles.sql").read_text(encoding="utf-8")
        for role, user in ACCOUNTS.items():
            account = f"'{user}'@'127.0.0.1'"
            cursor.execute(f"CREATE USER IF NOT EXISTS {account} IDENTIFIED BY %s", (credentials[role],))
            create_line = f"CREATE USER {account} IDENTIFIED BY RANDOM PASSWORD;"
            roles = roles.replace(create_line, "")
        apply_sql(cursor, roles)


def run(args, credentials):
    if not args.mysqld.is_file():
        raise RuntimeError("MySQL 8.0 서버 실행 파일을 찾을 수 없습니다. --mysqld에 실제 경로를 지정하세요.")
    require_free_port(args.port)
    require_free_port(args.mysql_port)
    if not (ROOT / "frontend" / "dist" / "index.html").is_file():
        raise RuntimeError("frontend에서 npm.cmd ci와 npm.cmd run build를 먼저 실행하세요.")

    common = [str(args.mysqld), "--no-defaults", f"--basedir={args.mysqld.parent.parent}", f"--datadir={DATA}"]
    if not (DATA / "mysql").is_dir():
        subprocess.run([*common, "--initialize-insecure", f"--log-error={LOCAL / 'mysql-init.log'}"], check=True)

    complete = LOCAL / "mysql-root-ready"
    init = LOCAL / "mysql-bootstrap.sql"
    command = [*common, "--bind-address=127.0.0.1", f"--port={args.mysql_port}",
               "--mysqlx=OFF", f"--log-error={LOCAL / 'mysql.log'}"]
    if not complete.is_file():
        # Root is assigned before the private server accepts connections.
        init.write_text(
            "ALTER USER 'root'@'localhost' IDENTIFIED BY '" + credentials["root"] + "';\n",
            encoding="ascii",
        )
        command.append(f"--init-file={init}")

    with subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as server:
        try:
            with wait_for_mysql(server, args.mysql_port, credentials) as admin:
                complete.touch()
                init.unlink(missing_ok=True)
                prepare_database(admin, credentials)
            environment = {
                **os.environ,
                "LS_DB_HOST": "127.0.0.1", "LS_DB_PORT": str(args.mysql_port), "LS_DB_NAME": "life_story",
                "LS_DB_READ_USER": ACCOUNTS["reader"], "LS_DB_READ_PASSWORD": credentials["reader"],
                "LS_DB_WRITE_USER": ACCOUNTS["writer"], "LS_DB_WRITE_PASSWORD": credentials["writer"],
                "LS_REPORTER_TOKEN": credentials["reporter_token"], "LS_EDITOR_TOKEN": credentials["editor_token"],
                "LS_ADMIN_TOKEN": load_admin_token(),
                "LS_SERVE_WEB": "1", "LS_DATASET_VERSION": "721f0d724030",
            }
            print(f"Life City Pulse http://127.0.0.1:{args.port}/", flush=True)
            result = subprocess.run(
                [sys.executable, "-m", "uvicorn", "life_story.api:app", "--app-dir", "backend",
                 "--host", "127.0.0.1", "--port", str(args.port)],
                cwd=ROOT, env=environment,
            )
            return result.returncode
        finally:
            if server.poll() is None:
                try:
                    with mysql_connection(args.mysql_port, "root", credentials["root"]) as admin:
                        with admin.cursor() as cursor:
                            cursor.execute("SHUTDOWN")
                except pymysql.MySQLError:
                    pass
                try:
                    server.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    server.terminate()
                    server.wait(timeout=8)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mysqld", type=Path, default=DEFAULT_MYSQL)
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--mysql-port", type=int, default=8337)
    parser.add_argument("--access", action="store_true", help="Show the local newsroom access keys")
    args = parser.parse_args()
    try:
        credentials = load_credentials()
        if args.access:
            print("작성자 키:", credentials["reporter_token"])
            print("편집자 키:", credentials["editor_token"])
            print("관리자 키:", load_admin_token())
            return 0
        return run(args, credentials)
    except KeyboardInterrupt:
        return 0
    except (RuntimeError, OSError, ValueError, pymysql.MySQLError, subprocess.CalledProcessError) as error:
        if isinstance(error, pymysql.MySQLError):
            message = ".local/mysql.log에서 초기화 상태를 확인하세요."
        else:
            message = str(error)
        print(f"실행 실패: {message}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

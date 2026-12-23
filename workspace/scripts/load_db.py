"""Apply MySQL schema and seed without a shell-dependent file encoding."""
import argparse
from pathlib import Path
import subprocess

DB = Path(__file__).resolve().parents[1] / "db"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mysql", default="mysql", help="Path to the MySQL client")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=3306)
    parser.add_argument("--user", default="root")
    parser.add_argument("--defaults-file", type=Path, help="Use an existing local MySQL client option file")
    parser.add_argument("--roles", action="store_true", help="Also create the local runtime accounts once")
    args = parser.parse_args()
    if args.defaults_file:
        credentials = ["--defaults-extra-file=" + str(args.defaults_file.resolve())]
    else:
        credentials = ["--user=" + args.user, "-p"]
    command = [
        args.mysql, *credentials, "--protocol=tcp", "--host=" + args.host,
        "--port=" + str(args.port), "--default-character-set=utf8mb4", "--batch",
    ]
    scripts = ["001_schema.sql", "002_culture_gap.sql", "004_newsroom.sql", "005_platform.sql", "006_p3_media.sql", "007_library_history.sql", "008_article_cover.sql"]
    if args.roles:
        scripts.append("003_roles.sql")
    # Feed a single UTF-8 stream so mysql prompts for the password once.
    subprocess.run(command, input=b"\n".join((DB / file).read_bytes() for file in scripts), check=True)
    print("MySQL schema and Culture Gap seed applied.")


if __name__ == "__main__":
    main()

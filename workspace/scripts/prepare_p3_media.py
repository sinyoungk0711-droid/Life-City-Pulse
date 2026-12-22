"""Install the verified P3 media bundle from the existing implementation folder."""
import argparse
from hashlib import sha256
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from life_story.p3_media import FILES, bundle_directory


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Folder containing the prior P3 implementation's media and data directories")
    args = parser.parse_args()
    verified = {}
    for kind, (name, checksum, _) in FILES.items():
        folder = "data" if kind == "metrics" else "media"
        path = args.source / folder / name
        raw = path.read_bytes()
        if sha256(raw).hexdigest() != checksum:
            parser.error(f"검토용 P3 파일과 일치하지 않습니다. {path}")
        verified[name] = raw
    target = bundle_directory()
    target.mkdir(parents=True, exist_ok=True)
    for name, raw in verified.items():
        with NamedTemporaryFile(dir=target, delete=False) as staged:
            staged.write(raw)
            staged_path = Path(staged.name)
        try:
            staged_path.replace(target / name)
        finally:
            staged_path.unlink(missing_ok=True)
    print(f"P3 패키지 {len(verified)}개 파일 준비 완료. {target}")


if __name__ == "__main__":
    main()

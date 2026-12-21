"""Export the API contract or check that the checked-in snapshot is current."""
import argparse
import json
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from life_story.api import app


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    destination = ROOT / "docs" / "openapi.json"
    schema = json.dumps(app.openapi(), ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.check:
        if not destination.exists() or destination.read_text(encoding="utf-8") != schema:
            parser.exit(1, "docs/openapi.json is out of date. Run scripts/export_openapi.py.\n")
        print("OpenAPI snapshot matches FastAPI.")
        return
    destination.write_text(schema, encoding="utf-8")
    print(destination)


if __name__ == "__main__":
    main()

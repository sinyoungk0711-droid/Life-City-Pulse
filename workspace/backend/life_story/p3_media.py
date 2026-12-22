"""Verified local P3 video and journal bundle."""
import csv
from dataclasses import dataclass
from decimal import Decimal
from functools import lru_cache
from hashlib import sha256
from io import StringIO
import os
from pathlib import Path

DATASET = "721f0d724030"
EVIDENCE = frozenset(("CUL-2026-50-00", "CUL-2026-28-00", "CUL-2026-41-00"))
ROOT = Path(__file__).resolve().parents[2]
# Reviewed P3 source artifacts, including the chart data snapshot used to build the media.
FILES = {
    "video": ("Life_Story_P3_News_60s.mp4", "340573b484fac19173f62b09629835844568e3d628af7d940051ec73efa849a6", "video/mp4"),
    "journal": ("Life_Story_P3_Journal_01.pdf", "606e1adec79b53b36f9ae5dcd78b5048bb69d7c1679502cab3a5f6af3bafd083", "application/pdf"),
    "poster": ("video_cover.png", "bd6b5497f0b273f4a6bc491450206f3f92b3ed6e901a6de41bf1eb073f8e10f5", "image/png"),
    "metrics": ("metrics.csv", "232c86b580928478bb6fbf865e9cae715a85d4211c6fe1e1bce3412c36448d0d", "text/csv"),
}
BUNDLE_SHA = sha256("\n".join(artifact[1] for artifact in FILES.values()).encode("ascii")).hexdigest()


@dataclass
class Bundle:
    root: Path

    def locate(self, kind):
        name, _, media = FILES[kind]
        return self.root / name, media


def bundle_directory():
    return Path(os.environ.get("LS_P3_MEDIA_ROOT", str(ROOT / ".local" / "p3-media")))


@lru_cache(maxsize=32)
def digest(path, size, mtime_ns):
    # The file fingerprint changes when the local copy is replaced.
    return sha256(path.read_bytes()).hexdigest()


def checked_bundle():
    root = bundle_directory()
    for name, expected, _ in FILES.values():
        path = root / name
        try:
            stat = path.stat()
            if digest(path, stat.st_size, stat.st_mtime_ns) != expected:
                return None
        except OSError:
            return None
    return Bundle(root)


def compare_snapshot(cursor, bundle):
    table, _ = bundle.locate("metrics")
    original = csv.DictReader(StringIO(table.read_text(encoding="utf-8-sig")))
    expected = {
        row["evidence_id"]: (row["region"], row["category"], int(row["count"]), int(row["population"]),
                             Decimal(row["rate"]), row["facility_date"], row["population_date"])
        for row in original
    }
    cursor.execute(
        """SELECT evidence_id,region,category,facility_count,population,rate,facility_date,population_date
           FROM culture_metrics WHERE dataset_version=%s""", (DATASET,),
    )
    actual = {
        row["evidence_id"]: (row["region"], row["category"], row["facility_count"], row["population"],
                             row["rate"], row["facility_date"].isoformat(), row["population_date"].isoformat())
        for row in cursor.fetchall()
    }
    if expected != actual or len(actual) != 680:
        raise ValueError("영상·저널의 데이터 스냅샷과 현재 MySQL 분석표가 일치하지 않습니다.")

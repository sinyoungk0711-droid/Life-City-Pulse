"""Build the public-library ten-year seed from the two official source manifests."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
import unicodedata

import pandas as pd
from openpyxl import load_workbook

from build_seed import insert, ranges

VERSION = "public-library-2017-26"
YEARS = tuple(range(2017, 2027))
# MCST National Library Statistics, consolidated nationwide count at the previous year end.
NATIONAL = (1010, 1042, 1096, 1134, 1172, 1208, 1236, 1271, 1296, 1328)
NATIONAL_SOURCE = "https://www.index.go.kr/unity/potal/eNara/sub/showStblGams3.do?freq=Y&idx_cd=F0158&period=N&stts_cd=F015801"
REGIONS = {
    "11": ("서울", "서울특별시"), "26": ("부산", "부산광역시"), "27": ("대구", "대구광역시"),
    "28": ("인천", "인천광역시"), "29": ("광주", "광주광역시"), "30": ("대전", "대전광역시"),
    "31": ("울산", "울산광역시"), "36": ("세종", "세종특별자치시"), "41": ("경기", "경기도"),
    "51": ("강원", "강원도", "강원특별자치도"), "43": ("충북", "충청북도"), "44": ("충남", "충청남도"),
    "52": ("전북", "전라북도", "전북특별자치도"), "46": ("전남", "전라남도"), "47": ("경북", "경상북도"),
    "48": ("경남", "경상남도"), "50": ("제주", "제주도", "제주특별자치도"),
}
ALIASES = {alias: code for code, variants in REGIONS.items() for alias in variants}
OLD_CODES = {"42": "51", "45": "52"}


def clean(value):
    return " ".join(unicodedata.normalize("NFKC", str(value)).split()) if value is not None else ""


def load_manifests(raw):
    combined = []
    for manifest, prefix, offset, suffix in (
        ("facilities", "facilities", 0, "xlsx"), ("population", "population", -1, "csv"),
    ):
        rows = json.loads((raw / f"{manifest}_manifest.json").read_text(encoding="utf-8-sig"))
        expected = {f"{prefix}_{y + offset}.{suffix}" for y in YEARS}
        if {row["filename"] for row in rows} != expected or len(rows) != len(expected):
            raise ValueError(f"Unexpected files in the {manifest} source register")
        for row in rows:
            if sha256((raw / row["filename"]).read_bytes()).hexdigest() != row["sha256"]:
                raise ValueError(f"Source checksum mismatch: {row['filename']}")
        combined.extend(rows)
    return sorted(combined, key=lambda row: row["filename"])


def load_population(raw, year):
    filename = f"population_{year - 1}.csv"
    try:
        frame = pd.read_csv(raw / filename, encoding="utf-8-sig", dtype=str)
    except UnicodeDecodeError:
        frame = pd.read_csv(raw / filename, encoding="cp949", dtype=str)
    if len(frame) != 18 or not frame.columns[1].startswith(f"{year - 1}년12월_"):
        raise ValueError(f"Wrong population coverage or reference month: {filename}")
    provinces, national = {}, None
    for number, row in enumerate(frame.itertuples(index=False, name=None), 2):
        match = re.search(r"\((\d{10})\)\s*$", row[0])
        if not match:
            raise ValueError(f"Missing province code in {filename}:{number}")
        code = match[1][:2]
        amount = int(row[1].replace(",", ""))
        if code == "10":
            national = amount
            continue
        code = OLD_CODES.get(code, code)
        if code not in REGIONS or code in provinces or amount <= 0:
            raise ValueError(f"Invalid population observation in {filename}:{number}")
        provinces[code] = (amount, number)
    if provinces.keys() != REGIONS.keys() or sum(val[0] for val in provinces.values()) != national:
        raise ValueError(f"Population total does not reconcile: {filename}")
    return filename, provinces


def load_library_rows(raw, year):
    filename = f"facilities_{year}.xlsx"
    workbook = load_workbook(raw / filename, data_only=True, read_only=True)
    try:
        sheet = workbook["공공도서관"]
        records, invalid, duplicates = [], [], []
        seen = set()
        for index, row in enumerate(sheet.iter_rows(max_col=6, values_only=True), 1):
            if not re.fullmatch(r"\d+", clean(row[0])):
                continue
            code = ALIASES.get(clean(row[1]).replace(" ", ""))
            name = clean(row[4])
            identity = (code, clean(row[2]), name, clean(row[5]))
            if not code or not name or name in {"-", "없음"}:
                invalid.append(index)
                continue
            if identity in seen:
                duplicates.append(index)
                continue
            seen.add(identity)
            records.append((code, index))
    finally:
        workbook.close()
    return filename, records, invalid, duplicates


def build(raw, sql_path, audit_path, observation_path):
    source = load_manifests(raw)
    observations, counts, audit, facility_years = [], [], [], []
    for year, expected in zip(YEARS, NATIONAL):
        population_file, people = load_population(raw, year)
        facility_file, records, invalid, duplicates = load_library_rows(raw, year)
        locations = defaultdict(list)
        for code, row_index in records:
            locations[code].append(row_index)
            facility_years.append((year, code, facility_file, row_index))
        if len(records) != expected or locations.keys() != REGIONS.keys():
            raise ValueError(
                f"{year}: listing {len(records)}, national statistics {expected}, "
                f"provinces {len(locations)}, invalid source rows={invalid}, duplicates={duplicates}"
            )
        for code in sorted(REGIONS):
            population, population_row = people[code]
            observations.append((VERSION, year, code, population, f"{year-1}-12-31", population_file, population_row))
            loc = json.dumps([{"sheet": "공공도서관", "rows": ranges(locations[code])}], ensure_ascii=False)
            counts.append((VERSION, year, code, "01", len(locations[code]), f"{year}-01-01", facility_file, loc))
        audit.append((year, len(records), len(locations), len(invalid), len(duplicates), expected, NATIONAL_SOURCE))
    source_values = [
        (VERSION, row["filename"], "문화체육관광부" if row["filename"].startswith("facilities") else "행정안전부",
         row["source_url"], row["sha256"], row["downloaded_utc"]) for row in source
    ]
    sql = "\n".join([
        "-- Ten-year public-library comparator. Only region counts and original row locations are released.",
        "USE life_story;",
        "SET NAMES utf8mb4;",
        "START TRANSACTION;",
        insert("dataset_version", ("version", "first_year", "last_year", "title"),
               [(VERSION, min(YEARS), max(YEARS), "전국 공공도서관 10개년 비교")], "version"),
        insert("source_file", ("dataset_version", "filename", "publisher", "source_url", "sha256", "collected_at"),
               source_values, "filename"),
        insert("population_observation", ("dataset_version", "year", "region_code", "population", "reference_date",
                                          "source_filename", "source_row"), observations, "source_row"),
        insert("facility_count", ("dataset_version", "year", "region_code", "category_code", "facility_count",
                                  "reference_date", "source_filename", "source_locations"), counts, "facility_count"),
        "COMMIT;", "",
    ])
    sql_path.write_text(sql, encoding="utf-8", newline="\n")
    columns = ("year", "accepted", "regions", "invalid", "duplicate", "official_total", "official_url")
    pd.DataFrame(audit, columns=columns).to_csv(audit_path, index=False, encoding="utf-8", lineterminator="\n")
    pd.DataFrame(facility_years, columns=["year", "region_code", "facility_filename", "source_row"]).to_csv(
        observation_path, index=False, encoding="utf-8-sig", lineterminator="\n")
    print(f"{sum(record[1] for record in audit)} facility-year rows, {len(counts)} region-year aggregates")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw", type=Path)
    parser.add_argument("--sql", type=Path, default=Path("db/007_library_history.sql"))
    parser.add_argument("--audit", type=Path, default=Path("docs/library_history_validation.csv"))
    parser.add_argument("--observations", type=Path, default=Path("data/public_library_facility_years.csv"))
    args = parser.parse_args()
    args.observations.parent.mkdir(parents=True, exist_ok=True)
    build(args.raw, args.sql, args.audit, args.observations)

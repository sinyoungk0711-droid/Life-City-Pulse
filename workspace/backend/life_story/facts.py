"""Culture Gap fact sheets and the numbers used by newsroom drafts."""
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
import json

METRIC_COLUMNS = """evidence_id, year, region_code, region, category_code, category,
facility_count, population, rate, facility_date, population_date"""
FORMULA = "문화시설 수 ÷ 주민등록 인구 × 100,000"
LIMITATION = "시설 수는 공급량 지표입니다. 문화 접근성과 이용 수준을 판단하려면 이동시간, 운영시간, 비용, 이용률 등을 함께 확인해야 합니다."


class FactUnavailable(ValueError):
    """An evidence identifier is absent from the selected data version."""


class FactInvalid(ValueError):
    """An observation cannot be checked against its units and source locations."""


def load_facts(cursor, version, identifiers):
    identifiers = list(dict.fromkeys(identifiers))
    if not identifiers:
        raise ValueError("근거를 한 건 이상 입력하세요.")
    slots = ",".join(["%s"] * len(identifiers))
    cursor.execute(
        f"""SELECT {METRIC_COLUMNS}, source_locations, facility_filename, population_filename, population_row
            FROM culture_metrics WHERE dataset_version=%s AND evidence_id IN ({slots})""",
        (version, *identifiers),
    )
    rows = {row["evidence_id"]: row for row in cursor.fetchall()}
    missing = [evidence_id for evidence_id in identifiers if evidence_id not in rows]
    if missing:
        raise FactUnavailable("현재 데이터 버전에서 근거를 찾을 수 없습니다: " + ", ".join(missing))
    return [fact_record(rows[evidence_id]) for evidence_id in identifiers]


def fact_record(row):
    evidence_id = row["evidence_id"]
    try:
        year = row["year"]
        population = row["population"]
        count = row["facility_count"]
        rate = row["rate"]
        if population <= 0 or count < 0:
            raise ValueError("invalid totals")
        if row["facility_date"] != date(year, 1, 1) or row["population_date"] != date(year - 1, 12, 31):
            raise ValueError("invalid dates")
        calculated = (Decimal(count) * 100000 / population).quantize(Decimal("0.00000001"), ROUND_HALF_UP)
        if calculated != rate:
            raise ValueError("rate mismatch")
        locations = json.loads(row["source_locations"])
        # A zero observation can have no facility rows to list. The source file still supports the total.
        if not isinstance(locations, list) or (count > 0 and not locations):
            raise ValueError("missing source locations")
        for location in locations:
            if not location["sheet"] or not location["rows"]:
                raise ValueError("missing sheet or rows")
            if not all(0 < start <= end for start, end in location["rows"]):
                raise ValueError("invalid source rows")
        if not row["facility_filename"] or not row["population_filename"] or row["population_row"] <= 0:
            raise ValueError("incomplete source reference")
    except (TypeError, ValueError, KeyError, ArithmeticError) as error:
        raise FactInvalid(f"근거의 산식·기준일·출처 위치를 재검산할 수 없습니다: {evidence_id}") from error
    return {
        "evidence_id": evidence_id,
        "year": year,
        "region": row["region"],
        "category": row["category"],
        "facility_count": count,
        "population": population,
        "rate": f"{calculated:.8f}",
        "display_rate": f"{calculated:.2f}",
        "facility_date": row["facility_date"].isoformat(),
        "population_date": row["population_date"].isoformat(),
        "facility_source": row["facility_filename"],
        "population_source": row["population_filename"],
        "population_row": row["population_row"],
        "locations": locations,
    }


def statement(fact):
    label = "문화시설" if fact["category"] == "전체" else fact["category"]
    return (
        f"{fact['year']}년 총람 기준 {fact['region']}의 {label}은 "
        f"{fact['facility_count']:,}곳으로, 주민등록 인구 10만 명당 {fact['display_rate']}곳입니다."
    )

"""Build portable text assets from a published, verified article version."""
from .facts import FORMULA, LIMITATION


def render_asset(article, manifest, kind):
    facts = manifest["facts"]
    title = article["title"].replace("\r", " ").replace("\n", " ")
    lead = [
        f"# {title}",
        "",
        f"기사 버전 {article['id']} · 데이터 버전 {article['dataset_version']}",
        "",
    ]
    statements = article["blocks"]
    if kind == "video-script":
        # Keep the spoken section short. All selected observations remain in the sources below.
        lead.extend(["## 60초 영상 구성안", "", "목표 길이 60초. 녹음 후 실제 길이를 확인하세요.", "",
                     "### 00:00–00:10 질문", title, "", "### 00:10–00:45 핵심 수치"])
        lead.extend(f"- {block['text']} ({block['evidence_id']})" for block in statements[:3])
        lead.extend(["", "### 00:45–01:00 해석과 출처", LIMITATION, ""])
    elif kind == "card":
        lead.extend(["## 카드뉴스 원고", ""])
        for i, block in enumerate(statements, 1):
            lead.extend([f"### 카드 {i}", f"{block['text']} ({block['evidence_id']})", ""])
        lead.extend(["### 해석", LIMITATION, ""])
    else:
        lead.extend(["## 뉴스레터 본문 초안", "", f"제목 제안 — {title}", ""])
        lead.extend(f"- {block['text']} ({block['evidence_id']})" for block in statements)
        lead.extend(["", LIMITATION, "", "배포 채널에서 원문 주소와 수신 거부 링크를 연결하세요.", ""])

    lead.extend(["## 산식과 근거", "", FORMULA, ""])
    for fact in facts:
        lead.append(
            f"- {fact['evidence_id']} · 시설 {fact['facility_count']:,}곳 ({fact['facility_date']}) · "
            f"인구 {fact['population']:,}명 ({fact['population_date']}) · 인구 10만 명당 {fact['display_rate']}곳"
        )
        lead.append(f"  - 시설 출처 {fact['facility_source']}")
        for location in fact["locations"]:
            ranges = ", ".join(str(a) if a == b else f"{a}–{b}" for a, b in location["rows"])
            lead.append(f"    - {location['sheet']} 시트 {ranges}행")
        lead.append(f"  - 인구 출처 {fact['population_source']} {fact['population_row']}행")
        lead.append(f"  - 근거 조회 /api/evidence/{fact['evidence_id']}")
    return "\n".join([*lead, ""])

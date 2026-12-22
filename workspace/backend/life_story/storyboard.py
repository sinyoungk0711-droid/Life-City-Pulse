"""Optional OpenAI direction for a 60-second draft anchored to checked facts."""
import json
import os
from urllib.request import Request, urlopen

from .facts import LIMITATION, statement


def configuration():
    return os.getenv("OPENAI_API_KEY", "").strip(), os.getenv("LS_OPENAI_MODEL", "").strip()


def storyboard(facts, key, model):
    identifiers = [fact["evidence_id"] for fact in facts]
    scene_schema = {
        "type": "object", "additionalProperties": False, "required": ["visual", "image_prompt"],
        "properties": {"visual": {"type": "string"}, "image_prompt": {"type": "string"}},
    }
    schema = {
        "type": "object", "additionalProperties": False, "required": identifiers,
        "properties": {identifier: scene_schema for identifier in identifiers},
    }
    payload = {
        "model": model, "store": False, "max_output_tokens": 2000,
        "instructions": (
            "한국어 데이터 저널리즘 영상의 시각 연출만 제안하세요. 각 근거 ID에 두 개의 짧은 연출문을 쓰세요. "
            "visual은 기존 차트를 활용한 화면 연출이고 image_prompt는 자막·로고·식별 가능한 얼굴이 없는 개념 이미지입니다. "
            "수치, 비교 결론, 실제 인물, 실제 장소를 재현한 이미지나 실사 보도 화면을 지시하지 마세요."
        ),
        "input": json.dumps([{"id": fact["evidence_id"], "topic": fact["category"]} for fact in facts], ensure_ascii=False),
        "text": {"format": {"type": "json_schema", "name": "culture_visual_direction", "strict": True, "schema": schema}},
    }
    request = Request("https://api.openai.com/v1/responses", data=json.dumps(payload).encode("utf-8"),
                      headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"}, method="POST")
    with urlopen(request, timeout=35) as response:
        result = json.load(response)
    if not isinstance(result, dict) or result.get("status") != "completed":
        raise ValueError("AI generation did not complete")
    generated = json.loads("".join(part["text"] for item in result["output"] if item["type"] == "message"
                                   for part in item["content"] if part["type"] == "output_text"))
    if not isinstance(generated, dict) or set(generated) != set(identifiers):
        raise ValueError("Unexpected storyboard evidence")

    scenes = [{"start": 0, "end": 5, "narration": "우리 지역 문화시설 공급량을 데이터로 살펴봅니다."}]
    for index, fact in enumerate(facts):
        identifier = fact["evidence_id"]
        direction = generated[identifier]
        if not isinstance(direction, dict) or set(direction) != {"visual", "image_prompt"}:
            raise ValueError("Unexpected storyboard fields")
        if any(not isinstance(value, str) or not 1 <= len(value.strip()) <= 280
               or any(character.isnumeric() for character in value) for value in direction.values()):
            raise ValueError("Invalid visual direction")
        scenes.append({"start": 5 + 45 * index // len(facts), "end": 5 + 45 * (index + 1) // len(facts),
                       "evidence_id": identifier, "narration": statement(fact), **direction})
    scenes.append({"start": 50, "end": 60, "narration": LIMITATION})
    return {"model": model, "label": "AI 생성 연출안 · 검수 전 · 실제 음성·영상 생성 시간 미측정", "scenes": scenes}

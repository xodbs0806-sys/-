"""챗봇 에이전트 서버 오류(5xx) 재시도·대체 모델 폴백 및 빈 응답 캐시 제외 단위 테스트."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from google.genai import errors

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import config  # noqa: E402
from services import chatbot_agent  # noqa: E402


class _FakeChatSession:
    def __init__(self, handler):
        self._handler = handler

    def send_message(self, message: str):
        return self._handler(message)


class _FakeChatsNamespace:
    def __init__(self, create_handler):
        self._create_handler = create_handler

    def create(self, *, model: str, config=None, history=None):
        return self._create_handler(model, config, history)


class _FakeGenAIClient:
    def __init__(self, create_handler):
        self.chats = _FakeChatsNamespace(create_handler)


class TestChatResilience(unittest.TestCase):
    """실제 네트워크 호출 없이 가짜 클라이언트로 챗봇 복원력을 검증한다."""

    def setUp(self) -> None:
        with chatbot_agent._CHAT_CACHE_LOCK:
            chatbot_agent.CHAT_RESPONSE_CACHE.clear()

    def tearDown(self) -> None:
        with chatbot_agent._CHAT_CACHE_LOCK:
            chatbot_agent.CHAT_RESPONSE_CACHE.clear()

    def test_01_server_error_twice_falls_back_to_fallback_model(self) -> None:
        """1) 기본 모델이 ServerError(5xx)를 2번 연속 발생시키면 대체 모델로 응답하고 model_used를 기록한다."""
        called_models: list[str] = []
        sleep_calls: list[float] = []

        def fake_create(model: str, _cfg, _hist):
            called_models.append(model)

            def handle_msg(_msg: str):
                if len(called_models) <= 2:
                    raise errors.ServerError(503, {"error": {"message": "Service Unavailable"}})
                return SimpleNamespace(text="대체 모델이 정상적으로 생성한 답변입니다.")

            return _FakeChatSession(handle_msg)

        fake_client = _FakeGenAIClient(fake_create)

        with (
            patch.object(config, "GEMINI_CHAT_MODEL", "gemini-3.5-flash-lite"),
            patch.object(config, "GEMINI_FALLBACK_MODEL", "gemini-3.8-flash"),
            patch.object(chatbot_agent, "_get_genai_client", return_value=fake_client),
            patch.object(chatbot_agent.time, "sleep", side_effect=lambda sec: sleep_calls.append(sec)),
        ):
            res = chatbot_agent.generate_chat_reply(
                user_message="호주 워킹홀리데이 나이 제한 알려줘",
                active_country="AUS",
            )

        self.assertEqual(
            called_models,
            ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite", "gemini-3.8-flash"],
        )
        self.assertEqual(sleep_calls, [1.5])
        self.assertEqual(res["model_used"], "gemini-3.8-flash")
        self.assertEqual(res["reply"], "대체 모델이 정상적으로 생성한 답변입니다.")

    def test_02_empty_reply_is_not_cached(self) -> None:
        """2) 빈 텍스트 응답은 CHAT_RESPONSE_CACHE에 저장하지 않아 재질문 시 새로 호출된다."""
        call_count = 0

        def fake_create(_model: str, _cfg, _hist):
            def handle_msg(_msg: str):
                nonlocal call_count
                call_count += 1
                if call_count == 1:
                    return SimpleNamespace(text="   ")
                return SimpleNamespace(text="두 번째 시도에서 정상 생성된 답변입니다.")

            return _FakeChatSession(handle_msg)

        fake_client = _FakeGenAIClient(fake_create)
        question = "독일 청년 고용률이 몇 퍼센트야?"

        with (
            patch.object(config, "GEMINI_CHAT_MODEL", "gemini-3.5-flash-lite"),
            patch.object(chatbot_agent, "_get_genai_client", return_value=fake_client),
        ):
            first = chatbot_agent.generate_chat_reply(user_message=question, active_country="DEU")
            self.assertIn("비어 있습니다", first["reply"])
            self.assertNotIn(("DEU", question), chatbot_agent.CHAT_RESPONSE_CACHE)

            second = chatbot_agent.generate_chat_reply(user_message=question, active_country="DEU")
            self.assertEqual(second["reply"], "두 번째 시도에서 정상 생성된 답변입니다.")
            self.assertEqual(call_count, 2)
            self.assertIn(("DEU", question), chatbot_agent.CHAT_RESPONSE_CACHE)

    def test_03_missing_api_key_returns_friendly_message_without_500_or_cache(self) -> None:
        """3) API 키가 없을 때 예외 전파(500) 대신 친절한 안내 문구를 반환하고 캐시하지 않는다."""
        question = "일본 해외취업 통계 알려줘"
        with (
            patch.object(config, "GEMINI_API_KEY", ""),
            patch.object(chatbot_agent, "_GENAI_CLIENT", None),
        ):
            res = chatbot_agent.generate_chat_reply(user_message=question, active_country="JPN")

        self.assertIn("AI 키가 설정되지 않았어요", res["reply"])
        self.assertNotIn(("JPN", question), chatbot_agent.CHAT_RESPONSE_CACHE)


if __name__ == "__main__":
    unittest.main(verbosity=2)

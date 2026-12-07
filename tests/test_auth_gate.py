"""웹 접속 비밀번호(10004) 인증 게이트 자동 검증 테스트."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from app import create_app  # noqa: E402


class TestSitePasswordGate(unittest.TestCase):
    """미인증 차단, 오답 거부, 10004 인증 성공, API 보호 및 로그아웃 검증."""

    def setUp(self) -> None:
        self.app = create_app()
        self.app.config["TESTING"] = True
        self.app.config["ENFORCE_AUTH_IN_TESTS"] = True
        self.client = self.app.test_client()

    def test_01_unauthenticated_redirects_and_blocks_api(self) -> None:
        """미인증 상태에서 /는 /login으로 리다이렉트되고 /api/*는 401 반환."""
        resp_home = self.client.get("/")
        self.assertEqual(resp_home.status_code, 302)
        self.assertTrue(resp_home.headers["Location"].endswith("/login"))

        resp_api = self.client.get("/api/overview?metric=employment")
        self.assertEqual(resp_api.status_code, 401)

        resp_country = self.client.get("/api/country/KOR")
        self.assertEqual(resp_country.status_code, 401)

        resp_chat = self.client.post("/api/chat", json={"message": "안녕"})
        self.assertEqual(resp_chat.status_code, 401)

        resp_health = self.client.get("/health")
        self.assertEqual(resp_health.status_code, 200)

    def test_02_wrong_password_rejected(self) -> None:
        """틀린 비밀번호 입력 시 401 에러 메시지를 표시하고 접근을 허용하지 않음."""
        resp = self.client.post("/login", data={"password": "99999"})
        self.assertEqual(resp.status_code, 401)
        html = resp.get_data(as_text=True)
        self.assertIn("비밀번호가 올바르지 않습니다", html)

        # 여전히 접근 불가
        self.assertEqual(self.client.get("/").status_code, 302)
        self.assertEqual(self.client.get("/api/overview").status_code, 401)

    def test_03_correct_password_10004_unlocks_and_logout_relocks(self) -> None:
        """비밀번호 10004 입력 시 대시보드·API 접근 허용, /logout 시 재차단."""
        resp_login = self.client.post("/login", data={"password": "10004"})
        self.assertEqual(resp_login.status_code, 302)
        self.assertEqual(resp_login.headers["Location"], "/")

        resp_home = self.client.get("/")
        self.assertEqual(resp_home.status_code, 200)
        self.assertIn("worldMapChart", resp_home.get_data(as_text=True))

        resp_api = self.client.get("/api/overview?metric=employment")
        self.assertEqual(resp_api.status_code, 200)
        self.assertEqual(resp_api.get_json()["count"], 43)

        # 로그아웃 후 다시 차단되는지 검증
        resp_logout = self.client.get("/logout")
        self.assertEqual(resp_logout.status_code, 302)
        self.assertTrue(resp_logout.headers["Location"].endswith("/login"))
        self.assertEqual(self.client.get("/").status_code, 302)
        self.assertEqual(self.client.get("/api/overview").status_code, 401)

    def test_04_external_next_url_sanitized(self) -> None:
        """외부 도메인 next 파라미터가 주입되어도 /로 안전하게 리다이렉트."""
        resp = self.client.post(
            "/login",
            data={"password": "10004", "next": "https://evil.example.com/phish"},
        )
        self.assertEqual(resp.status_code, 302)
        self.assertEqual(resp.headers["Location"], "/")


if __name__ == "__main__":
    unittest.main()

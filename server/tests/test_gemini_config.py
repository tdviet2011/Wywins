import json
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx

from app import ai_text, slide_audio


class GeminiConfigTest(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(ai_text.os.environ, {"GEMINI_API_KEY": "", "GOOGLE_API_KEY": "", "GEMINI_MODEL": ""})
        self.env.start()
        self.addCleanup(self.env.stop)
        ai_text._calls.clear()
        app = FastAPI()
        app.include_router(ai_text.build_router(lambda: SimpleNamespace(id="teacher-test")))
        app.include_router(slide_audio.build_router(lambda: None, lambda: None, lambda *args, **kwargs: None, lambda file: None, lambda lesson: lesson))
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_missing_key_is_reported_without_calling_google(self):
        with patch.object(ai_text.httpx, "post") as post:
            self.assertEqual(self.client.get("/api/ai/status").json(), {"real": False, "model": None})
            response = self.client.post("/api/ai/quiz", data={"lesson": json.dumps({
                "segments": [{"slideTitle": "Kiến thức", "bullets": ["Nội dung bài học"]}],
            })})
            self.assertEqual(response.status_code, 503)
            post.assert_not_called()

    def test_status_detects_google_key_and_configuration_changes(self):
        self.assertFalse(self.client.get("/api/ai/status").json()["real"])
        ai_text.os.environ["GOOGLE_API_KEY"] = "google-test-key"
        self.assertTrue(self.client.get("/api/ai/status").json()["real"])
        ai_text.os.environ["GOOGLE_API_KEY"] = ""
        self.assertFalse(self.client.get("/api/ai/status").json()["real"])

    def test_gemini_key_takes_precedence_and_whitespace_falls_back(self):
        ai_text.os.environ.update(GEMINI_API_KEY=" gemini-test-key ", GOOGLE_API_KEY=" google-test-key ")
        self.assertEqual(ai_text.key(), "gemini-test-key")
        ai_text.os.environ["GEMINI_API_KEY"] = "   "
        self.assertEqual(ai_text.key(), "google-test-key")

    def test_model_uses_current_default_or_normalizes_explicit_override(self):
        self.assertEqual(ai_text.model(), "gemini-3.5-flash-lite")
        ai_text.os.environ["GEMINI_MODEL"] = "   "
        self.assertEqual(ai_text.model(), "gemini-3.5-flash-lite")
        ai_text.os.environ["GEMINI_MODEL"] = " models/gemini-3.8-flash "
        self.assertEqual(ai_text.model(), "gemini-3.8-flash")
        ai_text.os.environ["GEMINI_MODEL"] = "gemini-2.5-flash"
        self.assertEqual(ai_text.model(), "gemini-2.5-flash")

    def test_model_404_explains_configuration_without_exposing_google_response(self):
        ai_text.os.environ.update(GEMINI_API_KEY="secret-test-key", GEMINI_MODEL="gemini-2.5-flash")
        failure = httpx.Response(404, request=httpx.Request("POST", "https://example.test/quiz"),
                                json={"error": {"message": "private provider response secret-test-key"}})
        with patch.object(ai_text.httpx, "post", return_value=failure):
            response = self.client.post("/api/ai/quiz", data={"lesson": json.dumps({
                "segments": [{"slideTitle": "Kiến thức", "bullets": ["Nội dung bài học"]}],
            })})
        self.assertEqual(response.status_code, 503)
        detail = response.json()["detail"]
        self.assertIn("gemini-2.5-flash", detail)
        self.assertIn("GEMINI_MODEL", detail)
        self.assertIn("gemini-3.5-flash-lite", detail)
        self.assertNotIn("secret-test-key", detail)
        self.assertNotIn("private provider response", detail)

    def test_quiz_keeps_using_the_existing_google_key(self):
        ai_text.os.environ["GOOGLE_API_KEY"] = "shared-test-key"
        quiz = {"quiz": [{"question": "Nội dung nào có trong bài?", "options": ["A", "B", "C", "D"],
                          "answer": 0, "outcomeId": "KQ1", "bloom": "Hiểu"}]}
        quiz_response = httpx.Response(200, request=httpx.Request("POST", "https://example.test/quiz"),
                                       json={"candidates": [{"content": {"parts": [{"text": json.dumps(quiz)}]}}]})
        with patch.object(ai_text.httpx, "post", return_value=quiz_response) as post:
            response = self.client.post("/api/ai/quiz", data={"count": "1"}, files={
                "file": ("bai-hoc.txt", ("Nội dung bài học dùng để kiểm tra việc tạo câu hỏi. " * 3).encode(), "text/plain"),
            })
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json(), quiz)
            self.assertEqual(post.call_args.kwargs["headers"]["x-goog-api-key"], "shared-test-key")
            self.assertEqual(post.call_args.args[0], ai_text.API.format(model="gemini-3.5-flash-lite"))
            self.assertEqual(post.call_args.kwargs["json"]["generationConfig"], {
                "responseMimeType": "application/json", "thinkingConfig": {"thinkingLevel": "minimal"},
            })

    def test_audio_routes_do_not_expose_external_ai_generation(self):
        ai_text.os.environ["GEMINI_API_KEY"] = "configured-for-quiz-only"
        paths = self.client.get("/openapi.json").json()["paths"]
        base = "/api/lessons/{lid}/slides/{sid}/audio"
        self.assertIn(base, paths)
        self.assertIn(base + "/subtitles", paths)
        self.assertIn("/api/ai/quiz", paths)
        for removed in ("/api/slide-audio/status", base + "/tts", base + "/subtitles/suggest"):
            self.assertNotIn(removed, paths)
        with patch.object(ai_text.httpx, "post") as post:
            for endpoint in ("tts", "subtitles/suggest"):
                response = self.client.post("/api/lessons/lesson/slides/slide/audio/" + endpoint, json={})
                self.assertIn(response.status_code, (404, 405))
            post.assert_not_called()


if __name__ == "__main__":
    unittest.main()

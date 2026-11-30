import threading
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from app import ai_text


def question(text):
    return dict(question=text, options=["A", "B", "C", "D"], answer=0, outcomeId="KQ1", bloom="Hiểu")


class QuizGenerationTest(unittest.TestCase):
    def setUp(self):
        ai_text._calls.clear()

    def test_fifteen_questions_are_generated_in_three_concurrent_batches(self):
        barrier = threading.Barrier(3)
        def answer(prompt, **kwargs):
            barrier.wait(timeout=3)
            group = next(i for i in range(1, 4) if f"nhóm {i}/3" in prompt)
            self.assertTrue(kwargs["fast"])
            self.assertIn(r"\( ... \)", prompt)
            return {"quiz": [question(f"Nhóm {group}, câu {j}") for j in range(5)]}
        with patch.object(ai_text, "ask_json", side_effect=answer) as ask:
            result = ai_text.generate_quiz("teacher", 15, doc_text="Nội dung bài giảng")
        self.assertEqual(len(result), 15)
        self.assertEqual(ask.call_count, 3)
        self.assertEqual(len(ai_text._calls["teacher"]), 3)

    def test_five_questions_use_one_request_and_source_is_not_double_json_encoded(self):
        with patch.object(ai_text, "ask_json", return_value={"quiz": [question("Câu hỏi")]}) as ask:
            ai_text.generate_quiz("teacher", 5, lessons=[{"slides": [{"slideTitle": "Lọc", "bullets": ["RC"]}]}])
        self.assertEqual(ask.call_count, 1)
        prompt = ask.call_args.args[0]
        self.assertIn('"title":"Lọc"', prompt)
        self.assertNotIn(r'\"title\"', prompt)

    def test_parallel_results_discard_duplicate_questions_and_invalid_answers(self):
        duplicate = question("Câu trùng")
        with patch.object(ai_text, "ask_json", return_value={"quiz": [duplicate, {**duplicate, "question": " CÂU   TRÙNG "}, {**duplicate, "answer": True}]}):
            result = ai_text.generate_quiz("teacher", 10, doc_text="Nội dung")
        self.assertEqual(len(result), 1)

    def test_rate_limit_reserves_all_batches_before_any_provider_call(self):
        ai_text._limit("teacher", requests=19)
        with patch.object(ai_text, "ask_json") as ask:
            with self.assertRaises(HTTPException) as caught:
                ai_text.generate_quiz("teacher", 10, doc_text="Nội dung")
        self.assertEqual(caught.exception.status_code, 429)
        self.assertEqual(len(ai_text._calls["teacher"]), 19)
        ask.assert_not_called()

    def test_a_failed_batch_reports_failure_instead_of_returning_a_partial_exam(self):
        def answer(prompt, **kwargs):
            if "nhóm 2/2" in prompt: raise HTTPException(503, "Gemini báo lỗi 429")
            return {"quiz": [question("Câu hỏi")]}
        with patch.object(ai_text, "ask_json", side_effect=answer):
            with self.assertRaises(HTTPException) as caught:
                ai_text.generate_quiz("teacher", 10, doc_text="Nội dung")
        self.assertEqual(caught.exception.status_code, 503)

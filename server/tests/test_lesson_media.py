import unittest

from app import lesson_media, revise


class LessonMediaTest(unittest.TestCase):
    def setUp(self):
        self.first = {"id": "first", "slideTitle": "Thu thập", "transcript": "Thu thập dữ liệu", "start": 0, "end": 20}
        self.second = {"id": "second", "slideTitle": "Kiểm tra", "transcript": "Kiểm tra dữ liệu", "start": 20, "end": 40}
        self.track = {"id": "recording", "kind": "recorded", "durationSec": 3.2, "path": "private.wav",
                      "script": lesson_media.signature(self.first), "cues": [{"start": 0, "end": 3.2, "text": "Thu thập dữ liệu"}]}

    def test_timing_and_private_media_path(self):
        first, second = lesson_media.timing([self.first, self.second], {"first": self.track})
        self.assertEqual((first["end"], second["start"]), (3.2, 3.2))
        self.assertEqual(first["audio"]["id"], "recording")
        self.assertNotIn("path", first["audio"])
        self.assertEqual(lesson_media.timing([self.first, self.second], {}), [self.first, self.second])

    def test_only_transcript_changes_invalidate_narration_and_cues(self):
        layout = {**self.first, "layout": "ly-thuyet"}
        self.assertFalse(lesson_media.timing([layout], {"first": self.track})[0]["audio"]["stale"])
        edited = {**layout, "transcript": "Nội dung khác"}
        draft = lesson_media.timing([edited], {"first": self.track}, expose_stale=True)[0]
        self.assertTrue(draft["audio"]["stale"])
        self.assertNotIn("cues", draft["audio"])
        self.assertNotIn("audio", lesson_media.timing([edited], {"first": self.track})[0])

    def test_duplicate_slide_does_not_inherit_same_id(self):
        first, copied = lesson_media.identify([self.first, self.first])
        self.assertEqual(first["id"], "first")
        self.assertNotEqual(copied["id"], first["id"])

    def test_browser_fallback_publishes_only_current_tracks_without_changing_draft(self):
        stale = {**self.track, "id": "outdated", "script": "old-script"}
        media = {"first": self.track, "second": stale, "deleted": self.track}
        self.assertEqual(lesson_media.current_media([self.first, self.second], media), {"first": self.track})
        self.assertEqual(set(media), {"first", "second", "deleted"})
        self.assertEqual(lesson_media.current_media([self.first], None), {})

    def test_media_only_update_is_visible_in_publication_changes(self):
        old = {"segments": [self.first], "slideMedia": {"first": self.track}}
        new = {**old, "slideMedia": {"first": {**self.track, "id": "new_audio", "cues": []}}}
        self.assertEqual(revise.diff_live(old, new)[0]["fields"], ["audio", "captions"])

    def test_saved_legacy_tts_audio_still_plays_after_removing_generation(self):
        media = {"first": {**self.track, "kind": "tts"}}
        first = lesson_media.timing([self.first], media)[0]
        self.assertEqual(first["audio"]["kind"], "tts")
        self.assertEqual(first["audio"]["id"], "recording")
        self.assertFalse(first["audio"]["stale"])

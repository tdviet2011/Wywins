"""Stable slide identifiers and revision-bound narration for the lesson player."""
from hashlib import sha256
import math
from uuid import uuid4


def identify(segments):
    seen = set()
    result = []
    for segment in segments or []:
        item = dict(segment)
        ident = item.get("id")
        if not isinstance(ident, str) or not ident.isascii() or not ident.isalnum() or len(ident) > 64 or ident in seen:
            ident = uuid4().hex
        seen.add(ident)
        result.append({**item, "id": ident})
    return result


def signature(segment):
    return sha256(str(segment.get("transcript") or "").strip().encode()).hexdigest()


def current_media(segments, media):
    """Only narration that still matches slides in the approved draft can be published."""
    return {s["id"]: media[s["id"]] for s in segments or []
            if s.get("id") in (media or {}) and media[s["id"]]["script"] == signature(s)}


def timing(segments, media, expose_stale=False):
    """Decorate a response without exposing storage references or trusting client audio metadata."""
    result = []
    at = 0.0
    for segment in segments or []:
        item = {key: value for key, value in segment.items() if key != "audio"}
        track = (media or {}).get(item.get("id"))
        current = track and track["script"] == signature(item)
        if track and (current or expose_stale):
            item["audio"] = {key: track[key] for key in ("id", "durationSec", "kind")}
            item["audio"]["stale"] = not current
            if track.get("levels"):
                item["audio"]["levels"] = track["levels"]
            if current and track.get("cues"):
                item["audio"]["cues"] = track["cues"]
        if media:
            duration = track["durationSec"] if current else item.get("estimatedDuration")
            if not isinstance(duration, (float, int)) or not math.isfinite(duration) or not 0 < duration <= 3600:
                duration = max(15, round(len(str(item.get("transcript") or "").strip()) / 14))
            item.update(start=round(at, 3), end=round(at + duration, 3))
            at += duration
        result.append(item)
    return result


def media_paths(draft, live):
    return {t["path"] for t in (draft or {}).values()} | {t["path"] for t in (live or {}).get("slideMedia", {}).values()}

"""Private narration assets. Published lessons resolve tracks from their snapshot."""
from array import array
import io
import os
import shutil
import subprocess
import sys
import wave
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from . import lesson_media, models as m, storage, video_export
from . import access
from .db import get_db

APPROVED = {"da-duyet", "co-video", "da-dang"}
MAX_SECONDS = 600
FORMATS = {"webm": "matroska", "ogg": "ogg", "mp3": "mp3", "m4a": "mov", "mp4": "mov", "wav": "wav"}


class Cue(BaseModel):
    start: float = Field(ge=0)
    end: float = Field(gt=0)
    text: str = Field(min_length=1, max_length=350)


class Captions(BaseModel):
    assetId: str
    cues: list[Cue] = Field(max_length=200)


def measured_wav(data):
    try:
        with wave.open(io.BytesIO(data)) as stream:
            duration = stream.getnframes() / stream.getframerate()
            if not 0.05 <= duration <= MAX_SECONDS:
                raise HTTPException(400, "Bản thu phải dài từ 0,05 giây đến 10 phút")
            if len(stream.readframes(stream.getnframes())) != stream.getnframes() * stream.getsampwidth() * stream.getnchannels():
                raise wave.Error("incomplete audio")
            return round(duration, 3)
    except (wave.Error, EOFError, ZeroDivisionError) as error:
        raise HTTPException(400, "Tệp âm thanh PCM WAV không hợp lệ") from error


def sound_levels(data):
    with wave.open(io.BytesIO(data)) as stream:
        width = stream.getsampwidth()
        window = max(1, stream.getframerate() // 10)
        if width != 2:
            return ""
        levels = []
        while chunk := stream.readframes(window):
            samples = array("h", chunk)
            if sys.byteorder != "little": samples.byteswap()
            rms = (sum(value * value for value in samples) / len(samples)) ** .5 / 32768
            levels.append(str(min(9, round(rms * 90))))
        return "".join(levels)


def normalize(data, extension):
    if extension == "wav":
        return data, measured_wav(data)
    if extension not in FORMATS:
        raise HTTPException(400, "Hãy dùng WAV, MP3, M4A, OGG hoặc WebM")
    ffmpeg = os.getenv("FFMPEG_BINARY") or shutil.which("ffmpeg")
    if not ffmpeg:
        raise HTTPException(503, "Máy chủ chưa có FFmpeg. Bạn có thể tải bản thu dạng PCM WAV")
    # Force the input container and allow only pipes. Embedded media references cannot fetch files or URLs.
    try:
        result = subprocess.run([ffmpeg, "-nostdin", "-v", "error", "-protocol_whitelist", "pipe", "-f", FORMATS[extension],
                                 "-i", "pipe:0", "-map", "0:a:0", "-t", str(MAX_SECONDS + 1), "-ac", "1", "-ar", "24000", "-f", "s16le", "pipe:1"],
                                input=data, capture_output=True, timeout=35, check=True)
    except (OSError, subprocess.SubprocessError) as error:
        raise HTTPException(400, "Không đọc được âm thanh trong tệp này") from error
    wav = io.BytesIO()
    with wave.open(wav, "wb") as stream:
        stream.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
        stream.writeframes(result.stdout)
    output = wav.getvalue()
    return output, measured_wav(output)


def get_slide(lesson, slide_id):
    slide = next((item for item in lesson.segments or [] if item.get("id") == slide_id), None)
    if slide is None:
        raise HTTPException(404, "Không tìm thấy slide")
    return slide


def check_approved(lesson, slide_id, expected):
    slide = get_slide(lesson, slide_id)
    if lesson.state not in APPROVED:
        raise HTTPException(409, "Cần duyệt lại nội dung buổi học trước khi tạo âm thanh")
    if str(slide.get("transcript") or "") != expected:
        raise HTTPException(409, "Lời giảng đã đổi. Hãy tải lại buổi học trước khi lưu bản thu")
    return slide


def build_router(current_user, teacher, own_lesson, upload_size, serialize):
    router = APIRouter(prefix="/api")
    base = "/lessons/{lid}/slides/{sid}/audio"

    def save(lesson, slide, data, duration, kind, db):
        before = lesson_media.media_paths(lesson.slide_media, lesson.live)
        asset_id = uuid4().hex
        path = storage.save(io.BytesIO(data), f"slide-narration-{asset_id}.wav")
        lesson.slide_media = {**(lesson.slide_media or {}), slide["id"]: {
            "id": asset_id, "durationSec": duration, "kind": kind, "path": path, "script": lesson_media.signature(slide),
            "levels": sound_levels(data),
        }}
        try:
            db.commit()
        except Exception:
            db.rollback()
            storage.delete(path)
            raise
        for obsolete in before - lesson_media.media_paths(lesson.slide_media, lesson.live) - video_export.in_use(lesson):
            storage.delete(obsolete)
        return serialize(lesson)

    @router.post(base)
    def upload(lid: str, sid: str, expectedTranscript: str = Form(...), file: UploadFile = File(...), user=Depends(teacher), db: Session = Depends(get_db)):
        lesson = own_lesson(db, lid, user)
        check_approved(lesson, sid, expectedTranscript)
        upload_size(file)
        extension = (file.filename or "").rsplit(".", 1)[-1].lower()
        data, duration = normalize(file.file.read(), extension)
        lesson = own_lesson(db, lid, user, lock=True)
        slide = check_approved(lesson, sid, expectedTranscript)
        return save(lesson, slide, data, duration, "recorded", db)

    @router.get(base + "/{asset_id}")
    def download(lid: str, sid: str, asset_id: str, request: Request, user=Depends(current_user), db: Session = Depends(get_db)):
        lesson = db.get(m.Lesson, lid)
        if not lesson:
            raise HTTPException(404, "Không tìm thấy âm thanh")
        if user.role == "giang-vien" and lesson.course.instructor_id == user.id:
            tracks = lesson.slide_media
        elif user.role == "hoc-vien" and lesson.live and lesson.course.status == "da-xuat-ban":
            access.require_view(db, user, lesson.course, "Không tìm thấy âm thanh")
            tracks = lesson.live.get("slideMedia")
        else:
            tracks = None
        track = (tracks or {}).get(sid)
        if not track or track["id"] != asset_id:
            raise HTTPException(404, "Không tìm thấy âm thanh")
        response = storage.serve(track["path"], media_type="audio/wav", request=request)
        response.headers["Cache-Control"] = "private, no-cache"
        return response

    @router.patch(base + "/subtitles")
    def subtitles(lid: str, sid: str, body: Captions, user=Depends(teacher), db: Session = Depends(get_db)):
        lesson = own_lesson(db, lid, user, lock=True)
        slide = get_slide(lesson, sid)
        track = (lesson.slide_media or {}).get(sid)
        if not track or track["id"] != body.assetId or track["script"] != lesson_media.signature(slide):
            raise HTTPException(409, "Âm thanh đã thay đổi. Hãy kiểm tra bản thu hiện tại trước khi lưu phụ đề.")
        last = 0.0
        for cue in body.cues:
            if last > cue.start or cue.start >= cue.end or cue.end > track["durationSec"] or not cue.text.strip():
                raise HTTPException(400, "Mốc phụ đề phải đúng thứ tự, không chồng nhau và nằm trong bản thu")
            last = cue.end
        lesson.slide_media = {**lesson.slide_media, sid: {**track, "cues": [cue.model_dump() for cue in body.cues]}}
        db.commit()
        return serialize(lesson)

    return router

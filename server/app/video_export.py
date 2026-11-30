"""Render a teacher-approved draft to an MP4 without blocking the editor."""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from PIL import Image, ImageDraw, ImageFont, ImageOps
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import lesson_media, models as m, storage
from . import access
from .db import DATA_DIR, SessionLocal, get_db

WORK = Path(os.getenv("VIDEO_JOB_DIR") or DATA_DIR / "video-jobs").resolve()
POOL = ThreadPoolExecutor(max_workers=1, thread_name_prefix="lesson-video")
APPROVED = {"da-duyet", "co-video", "da-dang"}


class ExportIn(BaseModel):
    avatar: bool = False


def executable():
    return os.getenv("FFMPEG_BINARY") or shutil.which("ffmpeg")


def export_signature(lesson):
    return hashlib.sha256(json.dumps([lesson.segments, lesson.slide_media], ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def public_job(lesson):
    job = lesson.video_job
    if not job: return {"state": "idle"}
    keys = ("id", "state", "done", "total", "error", "avatar")
    return {**{key: job[key] for key in keys if key in job}, "stale": job["signature"] != export_signature(lesson)}


def in_use(lesson):
    job = lesson.video_job or {}
    return set(job.get("inputs", [])) if job.get("state") in {"queued", "running"} else set()


def remove_files(lesson):
    job = lesson.video_job or {}
    paths = set(job.get("inputs", [])) | {job.get("path"), (lesson.live or {}).get("videoPath")}
    for path in paths: storage.delete(path)
    if job.get("id"): shutil.rmtree(WORK / job["id"], ignore_errors=True)


def warnings(lesson, check_frames=False, avatar=False):
    issues = []
    for index, slide in enumerate(lesson.segments or []):
        track = (lesson.slide_media or {}).get(slide.get("id"))
        if not track or track["script"] != lesson_media.signature(slide):
            issues.append({"index": index, "message": "Thiếu âm thanh hoặc cần thu lại"})
        image = slide.get("image")
        if image and slide.get("layout") != "chu" and not image.startswith(("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,")):
            issues.append({"index": index, "message": "Hãy lưu ảnh từ máy vào slide trước khi xuất MP4"})
        elif check_frames:
            try:
                layout_image(slide, index + 1, avatar)
            except RuntimeError as error:
                issues.append({"index": index, "message": str(error).split(": ", 1)[-1]})
        if track and not track.get("cues"):
            issues.append({"index": index, "message": "Chưa có phụ đề căn theo bản thu", "optional": True})
    return issues


@lru_cache(maxsize=12)
def font(size, bold=False):
    custom = os.getenv("VIDEO_FONT_BOLD" if bold else "VIDEO_FONT_REGULAR")
    candidates = [custom, f"C:/Windows/Fonts/{'arialbd' if bold else 'arial'}.ttf",
                  f"/usr/share/fonts/truetype/dejavu/DejaVuSans{'-Bold' if bold else ''}.ttf"]
    for name in candidates:
        if name and Path(name).is_file(): return ImageFont.truetype(name, size)
    raise RuntimeError("Thiếu font hỗ trợ tiếng Việt trên máy chủ")


def wrap(text, face, width):
    lines = []
    for paragraph in str(text).splitlines():
        line = ""
        for word in paragraph.split():
            candidate = f"{line} {word}".strip()
            if face.getlength(candidate) <= width:
                line = candidate
            else:
                if line: lines.append(line)
                while face.getlength(word) > width:
                    cut = 1
                    while cut < len(word) and face.getlength(word[:cut + 1]) <= width: cut += 1
                    lines.append(word[:cut]); word = word[cut:]
                line = word
        if line: lines.append(line)
    return lines


def layout_image(slide, pos, avatar):
    frame = Image.new("RGB", (1280, 720), "#0b1a30")
    draw = ImageDraw.Draw(frame)
    draw.rectangle((0, 0, 1280, 11), fill="#22d3ee")
    draw.text((55, 32), f"MOOCraft AI   ·   SLIDE {pos}", fill="#7ddfed", font=font(23, True))
    x, y, width, bottom = 55, 84, 1150 if not avatar else 1000, 592
    image = slide.get("image")
    layout = slide.get("layout") or ("anh-phai" if image else "chu")
    if image and layout != "chu":
        if len(image) > 600_000: raise RuntimeError(f"Slide {pos}: ảnh quá lớn")
        try:
            raw = base64.b64decode(image.split(",", 1)[1], validate=True)
            with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as source:
                if source.width * source.height > 4_000_000: raise ValueError("large image")
                picture = ImageOps.exif_transpose(source).convert("RGB")
        except (ValueError, OSError, IndexError) as error:
            raise RuntimeError(f"Slide {pos}: ảnh minh họa không đọc được") from error
        if layout in {"anh-phai", "anh-trai"}:
            picture_width = round(width * (slide.get("imageShare") or 42) / 100)
            text_width = width - picture_width - 35
            picture.thumbnail((picture_width, 480))
            px = x if layout == "anh-trai" else x + text_width + 35
            frame.paste(picture, (px, 108))
            if layout == "anh-trai": x += picture_width + 35
            width = text_width
        else:
            picture.thumbnail((width, round(455 * (slide.get("imageShare") or 42) / 100) if layout == "anh-tren" else 260 if layout == "anh-lon" else 190))
            frame.paste(picture, (x + (width - picture.width) // 2, y))
            y += picture.height + 18
    title_font, body = font(40, True), font(29)
    for line in wrap(slide.get("slideTitle", ""), title_font, width):
        draw.text((x, y), line, fill="#ffffff", font=title_font); y += 49
    y += 20
    bullets = [b for b in slide.get("bullets", []) if b]
    if layout in {"so-sanh", "tong-ket"}:
        cell = (width - 16) // 2
        for index in range(0, len(bullets), 2):
            cells = [wrap(b, body, cell - 24) for b in bullets[index:index + 2]]
            height = max(map(len, cells)) * 35 + 24
            if y + height > bottom: raise RuntimeError(f"Slide {pos}: chữ tràn. Hãy rút gọn hoặc tách slide.")
            for column, lines in enumerate(cells):
                cx = x + column * (cell + 16)
                draw.rounded_rectangle((cx, y, cx + cell, y + height), radius=10, outline="#22d3ee", width=2)
                for row, line in enumerate(lines): draw.text((cx + 12, y + 10 + row * 35), line, fill="#e9f5ff", font=body)
            y += height + 10
    else:
        for index, text in enumerate(bullets):
            marker = f"{index + 1}." if layout == "quy-trinh" else "•"
            lines = wrap(text, body, width - 42)
            if y + len(lines) * 36 > bottom: raise RuntimeError(f"Slide {pos}: chữ tràn. Hãy rút gọn hoặc tách slide.")
            draw.text((x, y), marker, fill="#22d3ee", font=body)
            for line in lines:
                draw.text((x + 42, y), line, fill="#e9f5ff", font=body); y += 36
            y += 11
    if y - 20 > bottom: raise RuntimeError(f"Slide {pos}: chữ tràn. Hãy rút gọn hoặc tách slide.")
    if avatar:
        draw.rounded_rectangle((1090, 452, 1243, 591), radius=24, fill="#112641", outline="#22d3ee", width=2)
        draw.ellipse((1134, 463, 1199, 530), fill="#ffd8b6")
        draw.rounded_rectangle((1128, 522, 1204, 583), radius=19, fill="#0891b2")
        draw.polygon([(1115, 476), (1167, 452), (1220, 475), (1167, 489)], fill="#22d3ee")
        for eye in (1152, 1180): draw.ellipse((eye, 489, eye + 5, 494), fill="#0b1a30")
        draw.line((1159, 511, 1174, 511), fill="#823b43", width=3)
    return frame


def timecode(seconds):
    ms = int(round(seconds * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def ffmpeg(args, folder, timeout=180):
    subprocess.run([executable(), "-hide_banner", "-nostdin", "-loglevel", "error", "-y", *args], cwd=folder, capture_output=True, timeout=timeout, check=True)


def render_part(folder, index, slide, track, avatar):
    target = folder / f"part-{index}.mp4"
    if target.is_file(): return
    layout_image(slide, index + 1, avatar).save(folder / "slide.png")
    source = storage.open_local(track["path"])
    if not source: raise RuntimeError(f"Slide {index + 1}: không tìm được bản thu")
    filters = []
    if avatar and track.get("levels"):
        # Enable one fixed mouth shape during groups of non-silent audio samples.
        spans = []
        start = None
        for i, level in enumerate(track["levels"] + "0"):
            if int(level) >= 2 and start is None: start = i
            if int(level) < 2 and start is not None:
                spans.append(f"between(t,{start / 10:.1f},{i / 10:.1f})"); start = None
        if spans: filters.append("drawbox=x=1159:y=507:w=16:h=9:color=0x823b43:t=fill:enable='" + "+".join(spans) + "'")
    if track.get("cues"):
        cues = [f"{i}\n{timecode(c['start'])} --> {timecode(c['end'])}\n{c['text']}" for i, c in enumerate(track["cues"], 1)]
        (folder / "captions.srt").write_text("\n\n".join(cues) + "\n", encoding="utf-8")
        filters.append("subtitles=captions.srt:force_style='FontName=DejaVu Sans,FontSize=16,MarginV=17'")
    filters.extend(["format=yuv420p"])
    ffmpeg(["-loop", "1", "-framerate", "25", "-i", "slide.png", "-i", str(Path(source).resolve()), "-vf", ",".join(filters),
            "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-c:a", "aac", "-ar", "48000", "-ac", "1", "-t", str(track["durationSec"]), "partial.mp4"], folder)
    (folder / "partial.mp4").replace(target)


def run_job(lid, job, slides, tracks):
    folder = WORK / job["id"]
    folder.mkdir(parents=True, exist_ok=True)

    def update(**changes):
        with SessionLocal() as db:
            lesson = db.get(m.Lesson, lid, with_for_update=True)
            if not lesson or (lesson.video_job or {}).get("id") != job["id"]: return False
            lesson.video_job = {**lesson.video_job, **changes}
            db.commit()
            return True

    if not update(state="running"): return
    try:
        for index, slide in enumerate(slides):
            render_part(folder, index, slide, tracks[slide["id"]], job["avatar"])
            if not update(done=index + 1): return
        (folder / "parts.txt").write_text("\n".join(f"file 'part-{i}.mp4'" for i in range(len(slides))), encoding="ascii")
        ffmpeg(["-f", "concat", "-safe", "1", "-i", "parts.txt", "-c", "copy", "-movflags", "+faststart", "video.mp4"], folder, 300)
        with (folder / "video.mp4").open("rb") as data:
            path = storage.save(data, f"lesson-video-{job['id']}.mp4")
        if not update(state="ready", path=path, error=""): storage.delete(path)
        shutil.rmtree(folder, ignore_errors=True)
    except (OSError, subprocess.SubprocessError, RuntimeError, HTTPException, KeyError, ValueError) as error:
        update(state="failed", error=str(error) if isinstance(error, RuntimeError) else "Dựng video bị gián đoạn. Có thể thử lại các đoạn còn lại.")
    finally:
        with SessionLocal() as db:
            lesson = db.get(m.Lesson, lid)
            if lesson and not in_use(lesson):
                for path in set(job.get("inputs", [])) - lesson_media.media_paths(lesson.slide_media, lesson.live):
                    storage.delete(path)


def interrupted(db):
    for lesson in db.scalars(select(m.Lesson).where(m.Lesson.video_job.is_not(None))):
        job = lesson.video_job
        if job and job["state"] in {"queued", "running"}:
            lesson.video_job = {**job, "state": "failed", "error": "Máy chủ đã khởi động lại. Bấm thử lại để tiếp tục."}


def build_router(current_user, teacher, own_lesson):
    router = APIRouter(prefix="/api")

    @router.get("/lessons/{lid}/video-job")
    def status(lid: str, check: bool = False, avatar: bool = False, user=Depends(teacher), db: Session = Depends(get_db)):
        lesson = own_lesson(db, lid, user)
        return {**public_job(lesson), "available": bool(executable()), "warnings": warnings(lesson, check, avatar)}

    @router.post("/lessons/{lid}/video-job")
    def begin(lid: str, body: ExportIn, user=Depends(teacher), db: Session = Depends(get_db)):
        if not executable(): raise HTTPException(503, "Máy chủ chưa cài FFmpeg")
        lesson = own_lesson(db, lid, user, lock=True)
        if lesson.state not in APPROVED or not lesson.segments: raise HTTPException(409, "Cần duyệt nội dung trước khi dựng video")
        issue = next((item for item in warnings(lesson, True, body.avatar) if not item.get("optional")), None)
        if issue: raise HTTPException(409, f"Slide {issue['index'] + 1}: {issue['message']}")
        if sum(t["durationSec"] for t in lesson.slide_media.values()) > 3600:
            raise HTTPException(400, "Bản MP4 hỗ trợ tối đa 60 phút mỗi buổi")
        old = lesson.video_job or {}
        if old.get("state") in {"queued", "running"}: return public_job(lesson)
        signature = export_signature(lesson)
        same = old.get("signature") == signature and old.get("avatar") == body.avatar
        if same and old.get("state") == "ready": return public_job(lesson)
        slides, tracks = lesson.segments, lesson.slide_media
        job = {"id": old["id"] if same else uuid4().hex, "state": "queued", "signature": signature,
               "total": len(slides), "done": old.get("done", 0) if same else 0, "avatar": body.avatar,
               "inputs": [track["path"] for track in tracks.values()]}
        lesson.video_job = job
        db.commit()
        if not same:
            if old.get("path") and old["path"] != (lesson.live or {}).get("videoPath"): storage.delete(old["path"])
            if old.get("id"): shutil.rmtree(WORK / old["id"], ignore_errors=True)
        POOL.submit(run_job, lid, job, slides, tracks)
        return public_job(lesson)

    @router.get("/lessons/{lid}/video-job/{job_id}/file")
    def file(lid: str, job_id: str, request: Request, user=Depends(teacher), db: Session = Depends(get_db)):
        lesson = own_lesson(db, lid, user)
        job = lesson.video_job or {}
        if job.get("id") != job_id or job.get("state") != "ready": raise HTTPException(404, "Chưa có video để xem")
        response = storage.serve(job["path"], media_type="video/mp4", request=request)
        response.headers["Cache-Control"] = "private, no-cache"
        return response

    @router.get("/lessons/{lid}/published-video")
    def published(lid: str, request: Request, user=Depends(current_user), db: Session = Depends(get_db)):
        lesson = db.get(m.Lesson, lid)
        if not lesson or not lesson.live or lesson.course.status != "da-xuat-ban":
            raise HTTPException(404, "Chưa có video đã xuất bản")
        if user.role != "hoc-vien" and lesson.course.instructor_id != user.id:
            raise HTTPException(404, "Chưa có video đã xuất bản")
        access.require_view(db, user, lesson.course, "Chưa có video đã xuất bản")
        response = storage.serve(lesson.live.get("videoPath"), media_type="video/mp4", request=request)
        response.headers["Cache-Control"] = "private, no-cache"
        return response

    return router

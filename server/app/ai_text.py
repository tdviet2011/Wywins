"""
AI THẬT cho các nút "AI viết lại" và "AI chia slide" ở trang Soạn bài (2026-11-28).
Gọi Google Gemini qua REST bằng khóa GEMINI_API_KEY đặt trên Render (không lưu khóa trong code).
Chưa có khóa hoặc Gemini lỗi: trả 503, giao diện tự dùng bản quy tắc (web/src/services/ai/mock.ts).
"""
import json
import os
import tempfile
import time
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Lock

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

API = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
DEFAULT_MODEL = "gemini-3.5-flash-lite"
PER_MIN = 20  # mỗi giảng viên tối đa 20 lần gọi/phút để giữ hạn mức gói miễn phí
MODES = {
    "gon": "Viết GỌN HƠN: bỏ ý thừa, giữ đủ ý chính, câu ngắn.",
    "de-hieu": "Viết DỄ HIỂU HƠN cho sinh viên năm nhất: câu ngắn, từ ngữ đời thường, thêm một ví dụ gần gũi nếu hợp.",
    "chi-tiet": "Viết CHI TIẾT HƠN: giải thích rõ hơn, thêm ví dụ hoặc lưu ý, không bịa số liệu.",
}
_calls: dict[str, deque] = defaultdict(deque)
_calls_lock = Lock()


def key() -> str:
    # AI văn bản; hỗ trợ tên biến của Google SDK.
    return (os.getenv("GEMINI_API_KEY") or "").strip() or (os.getenv("GOOGLE_API_KEY") or "").strip()
def model() -> str:
    # AI Studio và Models API có thể hiển thị tên kèm tiền tố models/.
    name = (os.getenv("GEMINI_MODEL") or "").strip().removeprefix("models/")
    return name or DEFAULT_MODEL


def _limit(uid: str, requests: int = 1):
    with _calls_lock:
        q, now = _calls[uid], time.time()
        while q and now - q[0] > 60: q.popleft()
        if len(q) + requests > PER_MIN: raise HTTPException(429, "Bạn gọi AI quá nhanh, hãy chờ một phút rồi thử lại")
        q.extend([now] * requests)


def ask_json(prompt: str, extra_parts=(), timeout: float = 40, *, fast: bool = False):
    """Gửi prompt, yêu cầu Gemini trả JSON; lỗi gì cũng quy về 503 để giao diện dùng bản quy tắc."""
    if not key(): raise HTTPException(503, "Chưa cấu hình GEMINI_API_KEY")
    selected_model = model()
    config = {"responseMimeType": "application/json"}
    if fast and selected_model.startswith(("gemini-3.", "gemini-4-")):
        level = "minimal" if selected_model in {"gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash"} else "low"
        config["thinkingConfig"] = {"thinkingLevel": level}
    try:
        r = httpx.post(API.format(model=selected_model), headers={"x-goog-api-key": key()}, timeout=timeout, json={
            "contents": [{"role": "user", "parts": [{"text": prompt}, *extra_parts]}],
            "generationConfig": config,
        })
        r.raise_for_status()
        text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(text)
    except HTTPException: raise
    except httpx.HTTPStatusError as e:  # 400 khóa sai, 403 chưa bật API, 404 sai tên mô hình, 429 hết hạn mức
        if e.response.status_code == 404:
            raise HTTPException(503, f"Gemini không tìm thấy hoặc chưa cho phép dùng mô hình {selected_model} (404). "
                                f"Kiểm tra GEMINI_MODEL trên máy chủ; có thể đặt {DEFAULT_MODEL}, triển khai lại rồi thử lại.")
        raise HTTPException(503, f"Gemini báo lỗi {e.response.status_code}")
    except Exception as e:  # không đưa khóa hay nội dung phản hồi ra ngoài
        raise HTTPException(503, f"AI tạm thời không trả lời được ({type(e).__name__})")


class RewriteIn(BaseModel):
    kind: str  # "bullets" | "transcript"
    mode: str = "gon"
    title: str = ""
    bullets: list[str] = []
    text: str = ""


class SplitIn(BaseModel):
    slideTitle: str
    bullets: list[str] = []
    transcript: str = ""


class SlideSourceIn(BaseModel):
    title: str = ""
    bullets: list[str] = []
    transcript: str = ""
    requirement: str = ""
    target: str = "both"
    hasImage: bool = False


BASE = "Bạn là trợ lý soạn bài giảng đại học bằng tiếng Việt. Giữ đúng nội dung chuyên môn, không bịa thông tin, không thêm tên người. "


def build_router(teacher) -> APIRouter:
    r = APIRouter(prefix="/api/ai")

    @r.get("/status")
    def status(user=Depends(teacher)):
        return {"real": bool(key()), "model": model() if key() else None}

    @r.post("/rewrite")
    def rewrite(body: RewriteIn, user=Depends(teacher)):
        if body.mode not in MODES or body.kind not in ("bullets", "transcript"): raise HTTPException(400, "Yêu cầu không hợp lệ")
        src = [b.strip() for b in body.bullets if b.strip()] if body.kind == "bullets" else body.text.strip()
        if not src: raise HTTPException(400, "Chưa có nội dung để viết lại")
        # Quá dài thì từ chối (giao diện dùng bản quy tắc) thay vì cắt bớt rồi làm mất nội dung của giảng viên
        if (body.kind == "bullets" and (len(src) > 12 or sum(map(len, src)) > 3000)) or (body.kind == "transcript" and len(src) > 4000):
            raise HTTPException(400, "Nội dung quá dài để AI viết lại")
        _limit(user.id)
        if body.kind == "bullets":
            out = ask_json(BASE + MODES[body.mode] + f"\nViết lại các ý trên slide \"{body.title[:200]}\". Mỗi ý tối đa 15 từ, 2-6 ý."
                           f"\nCác ý hiện có: {json.dumps(src, ensure_ascii=False)}\nTrả về JSON: {{\"bullets\": [\"...\"]}}")
            res = [str(x).strip() for x in (out.get("bullets") or []) if str(x).strip()][:8] if isinstance(out, dict) else []
            if not res: raise HTTPException(503, "AI trả về kết quả rỗng")
            return {"bullets": res}
        out = ask_json(BASE + MODES[body.mode] + f"\nĐây là lời giảng (để đọc thành tiếng) cho slide \"{body.title[:200]}\". Viết lại thành văn nói tự nhiên, không dùng ký hiệu đầu dòng."
                       f"\nLời giảng hiện có: {json.dumps(src, ensure_ascii=False)}\nTrả về JSON: {{\"text\": \"...\"}}")
        res = str(out.get("text") or "").strip() if isinstance(out, dict) else ""
        if not res: raise HTTPException(503, "AI trả về kết quả rỗng")
        return {"text": res[:6000]}

    @r.post("/split")
    def split(body: SplitIn, user=Depends(teacher)):
        bl = [b for b in body.bullets if b.strip()]
        if len(bl) > 20 or len(body.transcript) > 6000: raise HTTPException(400, "Slide quá dài để AI chia")
        _limit(user.id)
        seg = {"slideTitle": body.slideTitle[:200], "bullets": bl, "transcript": body.transcript}
        out = ask_json(BASE + "Slide dưới đây có thể quá dài. Nếu cần, chia thành 2-4 slide nối tiếp, mỗi slide 2-4 ý và lời giảng tương ứng (chia lại lời giảng gốc, không viết mới). "
                       "Nếu slide đã gọn thì trả lại đúng 1 slide như cũ.\n" + json.dumps(seg, ensure_ascii=False)
                       + "\nTrả về JSON: {\"slides\": [{\"slideTitle\": \"...\", \"bullets\": [\"...\"], \"transcript\": \"...\"}]}")
        slides = out.get("slides") if isinstance(out, dict) else None
        clean = [{"slideTitle": str(s.get("slideTitle") or body.slideTitle)[:200], "bullets": [str(b) for b in (s.get("bullets") or [])][:12], "transcript": str(s.get("transcript") or "")[:6000]}
                 for s in (slides or []) if isinstance(s, dict)][:4]
        if not clean: raise HTTPException(503, "AI trả về kết quả rỗng")
        if sum(len(x["transcript"]) for x in clean) < len(body.transcript.strip()) * 0.6: raise HTTPException(503, "AI làm mất nhiều lời giảng khi chia")  # tránh mất nội dung
        return {"slides": clean}

    @r.post("/rewrite-slide")
    def rewrite_slide(body: SlideSourceIn, user=Depends(teacher)):
        if body.target not in {"bullets", "transcript", "both"} or len(body.requirement) > 500:
            raise HTTPException(400, "Yêu cầu không hợp lệ")
        _limit(user.id)
        data = dict(title=body.title[:200], bullets=body.bullets[:20], transcript=body.transcript[:5000])
        output = ask_json(BASE + "Viết lại trường được yêu cầu, giữ riêng ý trên slide và lời nói. Nếu thêm ví dụ, ghi rõ đó là ví dụ giả định, không thêm số liệu hay khẳng định mới. "
                          "Trả JSON {bullets:string[],transcript:string}. " + json.dumps({"fields": body.target, "requirement": body.requirement, "slide": data}, ensure_ascii=False)[:14000])
        if not isinstance(output, dict): raise HTTPException(502, "Không có đề xuất phù hợp")
        bullets, transcript = output.get("bullets"), output.get("transcript")
        if body.target != "transcript" and (not isinstance(bullets, list) or not any(str(x).strip() for x in bullets)):
            raise HTTPException(502, "AI chưa trả nội dung slide phù hợp")
        if body.target != "bullets" and (not isinstance(transcript, str) or not transcript.strip()):
            raise HTTPException(502, "AI chưa trả lời giảng phù hợp")
        return {"bullets": body.bullets if body.target == "transcript" else [str(b)[:300] for b in bullets[:12]],
                "transcript": body.transcript if body.target == "bullets" else transcript[:6000]}

    @r.post("/illustration")
    def illustration(body: SlideSourceIn, user=Depends(teacher)):
        _limit(user.id)
        output = ask_json(BASE + "Gợi ý sơ đồ minh họa tiếng Việt chỉ dựa trên các ý đã cho. Không tự tạo số liệu hoặc quan hệ nhân quả. "
                          "Trả JSON {description:string,labels:string[],sequence:boolean}. Nhãn ngắn, 2–4 khái niệm; chỉ đặt sequence=true nếu nguồn có trình tự rõ. "
                          + json.dumps({"title": body.title[:200], "bullets": body.bullets[:12], "transcript": body.transcript[:4000]}, ensure_ascii=False)[:10000])
        if not isinstance(output, dict) or not isinstance(output.get("labels"), list):
            raise HTTPException(502, "Không có sơ đồ phù hợp")
        labels = [str(item).strip()[:80] for item in output["labels"] if str(item).strip()][:4]
        if len(labels) < 2: raise HTTPException(502, "Không đủ ý để tạo sơ đồ")
        return {"description": str(output.get("description", "Sơ đồ minh họa"))[:220], "labels": labels, "sequence": output.get("sequence") is True}

    @r.post("/layout-suggestions")
    def layout_suggestions(body: SlideSourceIn, user=Depends(teacher)):
        _limit(user.id)
        allowed = ["chu", "ly-thuyet", "so-sanh", "quy-trinh", "vi-du", "tong-ket"]
        if body.hasImage:
            allowed += ["anh-phai", "anh-trai", "anh-tren", "anh-lon"]
        data = dict(title=body.title[:200], bullets=[line[:200] for line in body.bullets[:12]], hasImage=body.hasImage, options=allowed)
        output = ask_json(BASE + "Chọn 5 bố cục phù hợp nhất theo thứ tự, cân nhắc loại nội dung, số ý và ảnh. "
                          "Chỉ lấy mã trong options. Trả JSON {layouts:string[]}. " + json.dumps(data, ensure_ascii=False))
        values = output.get("layouts") if isinstance(output, dict) else None
        if not isinstance(values, list): raise HTTPException(502, "Không có đề xuất bố cục")
        valid = list(dict.fromkeys(item for item in values if isinstance(item, str) and item in allowed))
        if len(valid) < 4: raise HTTPException(502, "Chưa đủ đề xuất bố cục")
        return {"layouts": valid[:5]}

    # AI tạo quiz (2026-11-29): từ nội dung buổi học và/hoặc một tệp tài liệu tải lên (tối đa 10 MB).
    # Tệp chỉ được đọc chữ rồi bỏ đi, không lưu lại. Kết quả là bản nháp: giảng viên duyệt, sửa rồi mới Lưu.
    @r.post("/quiz")
    def quiz(lesson: str = Form("{}"), count: int = Form(5), file: UploadFile | None = File(None), user=Depends(teacher)):
        try: info = json.loads(lesson)
        except ValueError: raise HTTPException(400, "Dữ liệu buổi học không hợp lệ")
        if not isinstance(info, dict): raise HTTPException(400, "Dữ liệu buổi học không hợp lệ")
        outcomes = [o for o in (info.get("outcomes") or [])[:20] if isinstance(o, dict)]
        slides = [s for s in (info.get("segments") or [])[:60] if isinstance(s, dict)]
        doc_text = quiz_file_text(file) if file is not None and file.filename else ""
        return {"quiz": generate_quiz(user.id, count, title=str(info.get("title") or ""), outcomes=outcomes,
                                      preferred=[str(x) for x in (info.get("outcomeIds") or [])], lessons=[dict(title="", slides=slides)], doc_text=doc_text)}

    return r


QUIZ_MAX_MB = 10
QUIZ_MAX_COUNT = 15
QUIZ_MAX_CHARS = 30000  # chữ tối đa gửi cho AI mỗi phần (bài giảng / tài liệu)
QUIZ_KINDS = {".pdf": "pdf", ".docx": "docx", ".pptx": "pptx", ".txt": "txt"}
BLOOM = ["Nhớ", "Hiểu", "Vận dụng", "Phân tích", "Đánh giá"]


def quiz_file_text(file: UploadFile) -> str:
    """Đọc chữ trong tệp tải lên để tạo quiz. Từ chối tệp quá 10 MB hoặc sai định dạng."""
    ext = Path(file.filename or "").suffix.lower()
    kind = QUIZ_KINDS.get(ext)
    if not kind: raise HTTPException(400, "Chỉ nhận tệp PDF, Word (.docx), PowerPoint (.pptx) hoặc .txt")
    data = file.file.read(QUIZ_MAX_MB * 1024 * 1024 + 1)
    if len(data) > QUIZ_MAX_MB * 1024 * 1024: raise HTTPException(413, f"Tệp quá lớn (tối đa {QUIZ_MAX_MB} MB)")
    if not data: raise HTTPException(400, "Tệp trống")
    if kind == "txt":
        text = data.decode("utf-8", errors="ignore")
    else:
        from . import slides as sl  # dùng chung bộ đọc PDF/Word/PowerPoint của phần gợi ý slide
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / f"tai-lieu{ext}"
            path.write_bytes(data)
            try: units = sl.extract_units(str(path), kind)
            except Exception: raise HTTPException(400, "Không đọc được tệp. Hãy kiểm tra tệp có bị hỏng hoặc đặt mật khẩu không")
        text = "\n".join(f"[{label}] " + " ".join(lines) for label, lines in units)
    text = " ".join(text.split())
    if len(text) < 50: raise HTTPException(400, "Không đọc được chữ trong tệp. Tệp PDF dạng ảnh scan cần OCR, chưa hỗ trợ ở bản này")
    return text[:QUIZ_MAX_CHARS]



def _slide_view(s: dict) -> dict:
    return dict(title=str(s.get("slideTitle") or "")[:200], bullets=[str(b)[:300] for b in (s.get("bullets") or [])[:12]], transcript=str(s.get("transcript") or "")[:3000])


def generate_quiz(uid: str, count: int, *, title: str = "", outcomes=(), preferred=(), lessons=(), existing=(), doc_text: str = "") -> list[dict]:
    """Nhờ Gemini soạn câu trắc nghiệm 4 phương án từ bài giảng (lessons: [{title, slides}]), câu có sẵn (existing) và chữ của tệp.
    Trả về [{question, options[4], answer, outcomeId, bloom}] đã lọc; câu AI trả sai khuôn bị bỏ. Dùng cho trang Soạn bài và bàn học nhóm."""
    count = max(1, min(QUIZ_MAX_COUNT, int(count)))
    outcomes = [dict(id=str(o.get("id"))[:20], text=str(o.get("text") or "")[:300]) for o in outcomes if isinstance(o, dict) and o.get("id")]
    outcome_ids = [o["id"] for o in outcomes]
    default_outcome = ([x for x in preferred if x in outcome_ids] or outcome_ids or ["KQ1"])[0]
    lesson_view = []
    for l in lessons:
        slides = [_slide_view(s) for s in (l.get("slides") or []) if isinstance(s, dict)]
        slides = [s for s in slides if s["title"] or s["bullets"] or s["transcript"]]
        if slides: lesson_view.append(dict(title=str(l.get("title") or "")[:200], slides=slides))
    lesson_text = json.dumps(lesson_view, ensure_ascii=False, separators=(",", ":"))[:QUIZ_MAX_CHARS] if lesson_view else ""
    existing = [dict(question=str(q.get("question") or "")[:500], options=[str(o)[:300] for o in (q.get("options") or [])[:6]])
                for q in existing if isinstance(q, dict) and q.get("question")][:40]
    if not lesson_text and not doc_text and not existing:
        raise HTTPException(400, "Chưa có nội dung để tạo quiz: hãy soạn bài giảng hoặc tải lên một tệp tài liệu")
    batches = [min(5, count - start) for start in range(0, count, 5)]
    _limit(uid, requests=len(batches))
    instructions = (BASE + "Soạn câu hỏi trắc nghiệm để sinh viên tự kiểm tra. Mỗi câu có đúng 4 phương án, chỉ 1 phương án đúng, "
              "các phương án sai phải hợp lý nhưng sai rõ ràng. Chỉ hỏi về kiến thức có trong nội dung được cung cấp, không hỏi tên người, số trang hay chi tiết vụn vặt. "
              "Nếu document đã có sẵn câu hỏi trắc nghiệm kèm đáp án thì ưu tiên lấy đúng các câu đó, giữ nguyên nội dung, chỉ sửa lỗi chính tả. "
              "existingQuiz là các câu giảng viên đã soạn cho khóa học: được dùng lại hoặc diễn đạt khác, nhưng không lặp một câu hai lần. "
              "Trải đều các mức Bloom phù hợp. answer là chỉ số (0-3) của phương án đúng; vị trí đáp án đúng nên thay đổi giữa các câu. "
              f"outcomeId chọn trong {json.dumps(outcome_ids or ['KQ1'], ensure_ascii=False)}; bloom chọn trong {json.dumps(BLOOM, ensure_ascii=False)}. "
              r"Công thức toán trong câu hỏi và đáp án dùng LaTeX, đặt trong \( ... \); escape dấu gạch chéo ngược đúng chuẩn chuỗi JSON. "
              "Trả JSON {quiz:[{question:string,options:string[],answer:number,outcomeId:string,bloom:string}]}. "
              + json.dumps({"title": title[:200], "outcomes": outcomes, "existingQuiz": existing, "document": doc_text}, ensure_ascii=False, separators=(",", ":"))
              + "\nNội dung bài giảng (JSON):\n" + lesson_text)

    def batch(task):
        index, size = task
        scope = "" if len(batches) == 1 else f" Đây là nhóm {index + 1}/{len(batches)}; ưu tiên phần thứ {index + 1} trong {len(batches)} phần của nguồn, dùng chủ đề và ví dụ riêng cho phần này."
        output = ask_json(f"Tạo đúng {size} câu.{scope}\n" + instructions, timeout=90, fast=True)
        items = output.get("quiz") if isinstance(output, dict) else None
        if not isinstance(items, list): raise HTTPException(502, "AI chưa trả về câu hỏi phù hợp")
        return items[:size]

    if len(batches) == 1:
        items = batch((0, batches[0]))
    else:
        # At most three provider calls, charged separately against the per-teacher limit.
        with ThreadPoolExecutor(max_workers=3) as pool:
            items = [q for group in pool.map(batch, enumerate(batches)) for q in group]
    clean, seen = [], set()
    for q in items:
        if not isinstance(q, dict): continue
        question = str(q.get("question") or "").strip()[:500]
        options = [str(o).strip()[:300] for o in (q.get("options") or []) if str(o).strip()] if isinstance(q.get("options"), list) else []
        answer = q.get("answer")
        if not question or len(options) != 4 or not isinstance(answer, int) or isinstance(answer, bool) or not 0 <= answer < 4: continue
        identity = " ".join(question.casefold().split())
        if identity in seen: continue
        seen.add(identity)
        outcome, bloom = str(q.get("outcomeId") or ""), str(q.get("bloom") or "")
        clean.append(dict(question=question, options=options, answer=answer,
                          outcomeId=outcome if outcome in outcome_ids else default_outcome, bloom=bloom if bloom in BLOOM else "Hiểu"))
    if not clean: raise HTTPException(502, "AI chưa trả về câu hỏi hợp lệ")
    return clean[:count]

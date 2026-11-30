"""SƠ ĐỒ KIẾN THỨC của mỗi buổi học (tính năng 5).
Sơ đồ = nodes {id, label, explain, examples[], segIdx, quizIdx[]} + edges {from, to, label}.
- Bản giảng viên đang soạn lưu ở cột lessons.concept_map.
- Bản học viên xem nằm trong bản chụp lessons.live["conceptMap"] (chụp lúc xuất bản, xem snapshot() ở main.py),
  nên học viên không bao giờ thấy sơ đồ nháp.
- "AI soạn nháp" hiện là luật đơn giản trong draft_map(); sau này thay bằng mô hình thật mà không đổi API."""
import re
import uuid
from collections import Counter, defaultdict
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from . import models as m
from . import access
from .db import get_db

MAX_NODES = 40
MAX_EDGES = 80

# Từ hư / từ quá chung: không dùng làm khái niệm, không đứng đầu hoặc cuối cụm từ.
STOP = set("""và hoặc của các những là thì khi có không cho được trong với để một này đó nào gì như về từ tới đến
theo bởi vì nên mà nếu sẽ đã đang cũng rất nhiều ít hơn nhất mỗi mọi cả bị do tại trên dưới ra vào lại
giữa sau trước thế bao làm thấy giúp cần phải hay các học buổi bài slide câu hỏi đọc thêm ôn tập tóm tắt mục tiêu
hiểu biết phân biệt xác định khái niệm ví dụ chẳng hạn tăng giảm cao thấp đổi khác yếu tố""".split())
# Tiêu đề slide mang tính thủ tục, không phải khái niệm.
GENERIC_TITLE = re.compile(r"mục tiêu|tóm tắt|câu hỏi|ôn tập|giới thiệu|kết luận|tổng kết|đọc thêm|nội dung", re.I)
# Từ đầu cụm (lượng, đường, điểm...) chỉ có nghĩa khi đi kèm từ sau, không đứng một mình làm khái niệm.
HEAD_ONLY = set("lượng đường điểm mức quy luật trạng thái sự việc người hàng hóa chi phí".split())
CAUSAL = re.compile(r"dẫn (đến|tới)|làm cho|gây ra|quyết định|ảnh hưởng|tạo ra|làm", re.I)


def _clean(s: str) -> str:
    s = re.sub(r"\*\*|__|`", "", s or "")
    s = re.sub(r"\([^)]*\)", "", s)  # bỏ phần trong ngoặc
    return " ".join(s.split()).strip(" .,;:-–")


def _has(text: str, phrase: str) -> bool:
    """Cụm từ xuất hiện trọn vẹn (không dính chữ khác) trong câu, không phân biệt hoa thường."""
    return bool(re.search(rf"(?<!\w){re.escape(phrase)}(?!\w)", text, re.I))


def _sentences(text: str) -> list[str]:
    return [x.strip() for x in re.split(r"(?<=[.!?;])\s+|\n+", text or "") if x.strip()]


def _cap(s: str) -> str:
    return s[:1].upper() + s[1:]


def draft_map(segments: list, quiz: list, max_nodes: int = 8) -> dict:
    """AI SOẠN NHÁP (rule-based): lấy khái niệm từ tiêu đề và ý trên slide, nối cạnh khi hai khái niệm cùng xuất hiện.
    Điểm ưu tiên: cụm in đậm (5) > cụm trước dấu ":" (4) > tiêu đề slide (3) > cụm từ lặp ở nhiều chỗ (số lần lặp)."""
    slides = []  # mỗi slide: danh sách câu (tiêu đề, từng ý, từng câu lời giảng)
    for s in segments or []:
        lines = [s.get("slideTitle", "")] + list(s.get("bullets") or []) + _sentences(s.get("transcript", ""))
        slides.append([x for x in lines if x and x.strip()])

    score: Counter = Counter()
    explain_hint: dict[str, str] = {}
    for i, s in enumerate(segments or []):
        title = _clean(s.get("slideTitle", ""))
        if title and not GENERIC_TITLE.search(title) and len(title.split()) <= 6: score[title.lower()] += 3
        for b in s.get("bullets") or []:
            for bold in re.findall(r"\*\*(.+?)\*\*|__(.+?)__", b):
                p = _clean(bold[0] or bold[1])
                if p: score[p.lower()] += 5
            if ":" in b:
                head, tail = b.split(":", 1)
                head = _clean(head)
                if head and len(head.split()) <= 5 and not GENERIC_TITLE.search(head):
                    score[head.lower()] += 4
                    explain_hint.setdefault(head.lower(), _cap(_clean(tail)))
    # Cụm 1-3 âm tiết lặp lại ở ít nhất 2 câu khác nhau (danh từ lặp nhiều).
    seen: Counter = Counter()
    for lines in slides:
        for line in lines:
            words = re.findall(r"\w+", _clean(line).lower())
            grams = set()
            for n in (1, 2, 3):
                for k in range(len(words) - n + 1):
                    g = words[k:k + n]
                    if g[0] in STOP or g[-1] in STOP or any(w.isdigit() for w in g): continue
                    if n == 1 and (len(g[0]) < 3 or g[0] in HEAD_ONLY): continue
                    grams.add(" ".join(g))
            seen.update(grams)
    for g, c in seen.items():
        if c >= 2: score[g] += c * (1 + 0.5 * (len(g.split()) - 1))

    # Chọn khái niệm điểm cao, bỏ cụm nằm gọn trong cụm đã chọn mà ít điểm hơn hẳn.
    chosen: list[str] = []
    for p, sc in score.most_common():
        if len(chosen) >= max_nodes: break
        if sc < 2 or len(p) < 3: continue
        if any(_has(c, p) and score[c] >= sc * 0.6 for c in chosen): continue  # đã có cụm dài hơn chứa nó
        chosen.append(p)

    generic = [bool(GENERIC_TITLE.search(x.get("slideTitle", ""))) for x in segments or []]

    def first_seg(p):
        """Slide đầu tiên nhắc tới khái niệm; ưu tiên slide nội dung (bỏ qua slide "Mục tiêu", "Tóm tắt" nếu còn slide khác)."""
        hits = [i for i, lines in enumerate(slides) if any(_has(x, p) for x in lines)]
        return next((i for i in hits if not generic[i]), hits[0] if hits else None)

    def explain_of(p):
        """Câu giải thích: ưu tiên câu định nghĩa ("X là...", "X nói rằng..."), rồi lời giảng, rồi ý trên slide."""
        best, best_sc = "", -1
        for i, lines in enumerate(slides):
            if generic[i]: continue
            for k, x in enumerate(lines):
                c = _clean(x)
                if not _has(c, p) or c.lower() == p or len(c.split()) < 4 or re.match(r"chào", c, re.I): continue
                sc = (3 if re.search(rf"{re.escape(p)}\s+(là|nói rằng|cho biết|nghĩa là)", c, re.I) else 0) + (1 if k > len(segments[i].get("bullets") or []) else 0)
                if sc > best_sc: best, best_sc = _cap(c), sc
        return best

    nodes = []
    for p in sorted(chosen, key=lambda x: (first_seg(x) if first_seg(x) is not None else 99)):
        seg = first_seg(p)
        explain = explain_hint.get(p) or explain_of(p)
        mentions = [_cap(_clean(x)) for i, lines in enumerate(slides) if not generic[i] for x in lines[1:] if _has(x, p) and _clean(x).lower() != p]
        examples = [x for x in mentions if re.search(r"ví dụ|chẳng hạn", x, re.I)]
        examples += [x for x in mentions if x not in examples and x != explain and not re.match(r"chào", x, re.I)]
        quiz_idx = [k for k, q in enumerate(quiz or []) if _has(" ".join([q.get("question", "")] + list(q.get("options") or [])), p)]
        nodes.append(dict(id="k" + uuid.uuid4().hex[:6], label=_cap(p), explain=explain, examples=examples[:2], segIdx=seg, quizIdx=quiz_idx[:3]))

    # Nối cạnh: cùng một câu nặng 2 điểm, cùng một slide 1 điểm; giữ cạnh từ 2 điểm. Hướng: khái niệm nhắc trước -> nhắc sau.
    weight: Counter = Counter()
    causal: dict[tuple, bool] = defaultdict(bool)
    for lines in slides:
        in_slide = [n for n in nodes if any(_has(x, n["label"]) for x in lines)]
        for a in range(len(in_slide)):
            for b in range(a + 1, len(in_slide)):
                weight[(in_slide[a]["id"], in_slide[b]["id"])] += 1
        for line in lines:
            in_line = [n for n in nodes if _has(line, n["label"])]
            for a in range(len(in_line)):
                for b in range(a + 1, len(in_line)):
                    weight[(in_line[a]["id"], in_line[b]["id"])] += 1
                    if CAUSAL.search(line): causal[(in_line[a]["id"], in_line[b]["id"])] = True
    order = {n["id"]: (n["segIdx"] if n["segIdx"] is not None else 99, i) for i, n in enumerate(nodes)}
    edges, degree = [], Counter()
    for (a, b), w in weight.most_common():
        if w < 2 or len(edges) >= max_nodes * 2: continue
        if degree[a] >= 4 or degree[b] >= 4: continue
        x, y = (a, b) if order[a] <= order[b] else (b, a)
        edges.append({"from": x, "to": y, "label": "dẫn tới" if causal[(a, b)] else "liên quan"})
        degree[a] += 1; degree[b] += 1
    return dict(nodes=nodes, edges=edges, aiGenerated=True, updatedAt=datetime.now().strftime("%Y-%m-%d %H:%M"))


def normalize(raw: dict | None, n_segments: int, n_quiz: int) -> dict:
    """Kiểm tra và làm sạch sơ đồ giảng viên gửi lên: cắt độ dài, bỏ chỉ số slide/quiz sai, bỏ cạnh trỏ tới khái niệm không có."""
    raw = raw or {}
    nodes, ids = [], set()
    for n in (raw.get("nodes") or [])[:MAX_NODES]:
        if not isinstance(n, dict): continue
        nid = re.sub(r"[^A-Za-z0-9_-]", "", str(n.get("id") or ""))[:24] or "k" + uuid.uuid4().hex[:6]
        label = " ".join(str(n.get("label") or "").split())[:60]
        if not label or nid in ids: continue
        seg = n.get("segIdx")
        seg = seg if isinstance(seg, int) and 0 <= seg < n_segments else None
        quiz_idx = sorted({q for q in (n.get("quizIdx") or []) if isinstance(q, int) and 0 <= q < n_quiz})
        examples = [str(x).strip()[:400] for x in (n.get("examples") or []) if str(x).strip()][:8]
        nodes.append(dict(id=nid, label=label, explain=str(n.get("explain") or "").strip()[:2000], examples=examples, segIdx=seg, quizIdx=quiz_idx))
        ids.add(nid)
    edges, pairs = [], set()
    for e in (raw.get("edges") or [])[:MAX_EDGES]:
        if not isinstance(e, dict): continue
        a, b = e.get("from"), e.get("to")
        if a not in ids or b not in ids or a == b or (a, b) in pairs: continue
        pairs.add((a, b))
        edges.append({"from": a, "to": b, "label": " ".join(str(e.get("label") or "").split())[:40]})
    return dict(nodes=nodes, edges=edges, aiGenerated=bool(raw.get("aiGenerated")), updatedAt=datetime.now().strftime("%Y-%m-%d %H:%M"))


def _same(a: dict | None, b: dict | None) -> bool:
    strip = lambda x: {k: v for k, v in (x or {}).items() if k != "updatedAt"} if x else None
    return strip(a) == strip(b)


class MapIn(BaseModel):
    map: dict | None = None


def build_router(current_user, own_lesson) -> APIRouter:
    """API sơ đồ kiến thức. own_lesson(db, lid, user) lấy từ main.py (kiểm tra giảng viên sở hữu buổi)."""
    r = APIRouter(prefix="/api/lessons")

    def teacher(user: m.User = Depends(current_user)) -> m.User:
        if user.role != "giang-vien": raise HTTPException(403, "Chỉ giảng viên mới soạn được sơ đồ kiến thức")
        return user

    # XEM SƠ ĐỒ: giảng viên chủ khóa nhận bản đang soạn (map) và bản đã đăng (liveMap); học viên chỉ nhận bản đã đăng.
    @r.get("/{lid}/concept-map")
    def get_map(lid: str, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        if user.role == "giang-vien":
            l = own_lesson(db, lid, user)
            return dict(map=l.concept_map, liveMap=(l.live or {}).get("conceptMap"), state=l.state)
        l = db.get(m.Lesson, lid)
        if not l or l.live is None or l.course.status != "da-xuat-ban": raise HTTPException(404, "Không tìm thấy buổi học")
        access.require_view(db, user, l.course, "Không tìm thấy buổi học")
        return dict(map=l.live.get("conceptMap"))

    # LƯU SƠ ĐỒ (bản nháp của giảng viên). Buổi đã đăng mà sơ đồ đổi thì về "Bản nháp" để duyệt và đăng lại, như sửa slide.
    @r.put("/{lid}/concept-map")
    def save_map(lid: str, body: MapIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        l = own_lesson(db, lid, user)
        new = normalize(body.map, len(l.segments or []), len(l.quiz or [])) if body.map else None
        if new is not None and not new["nodes"]: new = None
        if not _same(new, l.concept_map):
            l.concept_map = new
            if l.state == "da-dang": l.state = "ban-nhap"
            l.course.updated_at = datetime.now().strftime("%Y-%m-%d")
        db.commit()
        return dict(map=l.concept_map, liveMap=(l.live or {}).get("conceptMap"), state=l.state)

    # AI SOẠN NHÁP: trả về sơ đồ gợi ý từ slide và quiz đã lưu; KHÔNG tự lưu, giảng viên xem, sửa rồi mới bấm Lưu.
    @r.post("/{lid}/concept-map/draft")
    def draft(lid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        l = own_lesson(db, lid, user)
        if not l.segments: raise HTTPException(400, "Buổi này chưa có slide để soạn sơ đồ")
        return dict(map=draft_map(l.segments, l.quiz))

    return r


def remap(cmap: dict | None, old_segs: list, new_segs: list, old_quiz: list, new_quiz: list) -> dict | None:
    """Giảng viên sửa/xóa/sắp lại slide hoặc câu quiz: dời segIdx/quizIdx của sơ đồ theo vị trí mới.
    Slide khớp theo tên slide (slideTitle), câu quiz khớp theo id (không có id thì theo nội dung câu hỏi).
    Không tìm thấy nữa thì bỏ liên kết, để học viên không bị tua tới slide hay câu luyện tập sai."""
    if not cmap or not cmap.get("nodes"): return cmap
    def seg_key(s): return (s or {}).get("id") or " ".join(str((s or {}).get("slideTitle") or "").split()).lower()
    def quiz_key(q): return (q or {}).get("id") or " ".join(str((q or {}).get("question") or "").split()).lower()
    def new_pos(items, key):
        pos = {}
        for i, x in enumerate(items or []): pos.setdefault(key(x), i)
        return pos
    seg_pos, quiz_pos = new_pos(new_segs, seg_key), new_pos(new_quiz, quiz_key)
    old_segs, old_quiz = old_segs or [], old_quiz or []
    nodes = []
    for n in cmap["nodes"]:
        n = dict(n)
        s = n.get("segIdx")
        n["segIdx"] = seg_pos.get(seg_key(old_segs[s])) if isinstance(s, int) and 0 <= s < len(old_segs) else None
        n["quizIdx"] = sorted({quiz_pos[quiz_key(old_quiz[q])] for q in (n.get("quizIdx") or [])
                               if isinstance(q, int) and 0 <= q < len(old_quiz) and quiz_key(old_quiz[q]) in quiz_pos})
        nodes.append(n)
    return {**cmap, "nodes": nodes}

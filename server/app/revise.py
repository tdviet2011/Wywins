"""Cập nhật giáo trình và thông báo cập nhật học liệu (tính năng 3 và 4).

- Phiên bản tài liệu: giảng viên "Thay bằng bản mới" cho một tài liệu đã có. Dòng Document giữ nguyên id (để các buổi
  vẫn trỏ đúng), bản cũ được chép sang bảng doc_versions (v1, v2...), Document mang tệp mới và số phiên bản mới.
- Rà soát: so chữ bản cũ với bản mới, tìm slide / lời giảng / câu hỏi có thể cần sửa, tạo ĐỀ XUẤT (bảng revisions).
  Phần "AI" hiện là luật đơn giản trong hàm propose_revisions(); sau này thay bằng mô hình thật là xong.
  Giảng viên duyệt từng đề xuất thì mới sửa nội dung buổi (bản nháp); buổi đã đăng chỉ tới tay học viên khi đăng lại.
- Thông báo cập nhật: lúc đăng lại một buổi đã đăng, so bản live cũ và mới (diff_live), lưu mô tả vào bảng live_changes
  và gửi thông báo riêng cho từng học viên kèm liên kết tới đúng slide đã sửa.
"""
import copy
import re
import uuid
from datetime import datetime
from difflib import SequenceMatcher
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import JSON, Integer, String, Text, func, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from . import models as m
from . import access
from . import slides as sl
from . import storage
from .db import Base, get_db

now = lambda: datetime.now().strftime("%Y-%m-%d %H:%M")
today = lambda: datetime.now().strftime("%Y-%m-%d")


# ---------- Bảng mới (tạo bằng create_all, không cần migrate) ----------
class DocVersion(Base):
    """Một phiên bản CŨ của tài liệu. Bản hiện hành nằm ở bảng documents; version của nó = số bản cũ + 1."""
    __tablename__ = "doc_versions"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    doc_id: Mapped[str] = mapped_column(String, index=True)
    version: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String)
    kind: Mapped[str] = mapped_column(String)
    size_kb: Mapped[int] = mapped_column(Integer, default=0)
    path: Mapped[str | None] = mapped_column(String, nullable=True)
    uploaded_at: Mapped[str] = mapped_column(String, default="")
    replaced_at: Mapped[str] = mapped_column(String, default="")


class Revision(Base):
    """Một lần rà soát học liệu sau khi thay tài liệu: danh sách đề xuất (items) kèm trạng thái từng đề xuất."""
    __tablename__ = "revisions"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    course_id: Mapped[str] = mapped_column(String, index=True)
    doc_id: Mapped[str] = mapped_column(String)
    old_name: Mapped[str] = mapped_column(String, default="")
    new_name: Mapped[str] = mapped_column(String, default="")
    from_version: Mapped[int] = mapped_column(Integer, default=1)
    to_version: Mapped[int] = mapped_column(Integer, default=2)
    mode: Mapped[str] = mapped_column(String, default="so-sanh")  # so-sanh: có chữ bản cũ | doi-chieu: bản cũ không có tệp
    changed: Mapped[int] = mapped_column(Integer, default=0)  # số đoạn đã đổi tìm thấy giữa hai bản
    created_at: Mapped[str] = mapped_column(String)
    items: Mapped[list] = mapped_column(JSON, default=list)


class LiveChange(Base):
    """Mô tả thay đổi giữa bản live cũ và bản live mới của một buổi (ghi lúc đăng lại)."""
    __tablename__ = "live_changes"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    lesson_id: Mapped[str] = mapped_column(String, index=True)
    course_id: Mapped[str] = mapped_column(String)
    at: Mapped[str] = mapped_column(String)
    summary: Mapped[str] = mapped_column(Text, default="")
    changes: Mapped[list] = mapped_column(JSON, default=list)


# ---------- Xử lý chữ ----------
TOKEN_RE = re.compile(r"\w+|[^\w\s]", re.UNICODE)


def toks(s: str) -> list[str]:
    return TOKEN_RE.findall(s or "")


def words(s: str) -> list[str]:
    """Các từ (bỏ dấu câu), chữ thường: dùng để so khớp."""
    return [t.lower() for t in toks(s) if re.match(r"\w", t)]


def detok(ts: list[str]) -> str:
    s = " ".join(ts)
    s = re.sub(r"\s+([,.;:!?)\]…])", r"\1", s)
    return re.sub(r"([(\[])\s+", r"\1", s).strip()


def covered(a: list[str], b: list[str]) -> float:
    """Tỉ lệ từ của a xuất hiện (theo thứ tự) trong b."""
    if not a: return 0.0
    return sum(x.size for x in SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks()) / len(a)


def sentences_of(units: list[tuple[str, list[str]]]) -> list[tuple[str, str]]:
    """[(nhãn trang/mục, câu)] của cả tài liệu."""
    out = []
    for label, lines in units:
        for line in lines:
            for part in re.split(r"(?<=[.!?;])\s+", line):
                part = part.strip()
                if len(words(part)) >= 3: out.append((label, part))
    return out


def doc_units(path: str | None, kind: str) -> list[tuple[str, list[str]]]:
    """Đọc chữ theo trang/mục (dùng lại hàm của slides.py, giống suggest_slides). Không có tệp thì trả []."""
    local = storage.open_local(path) if path else None
    if not local: return []
    try: return sl.extract_units(local, kind)
    except Exception: return []  # tệp hỏng: coi như không đọc được


def changed_pairs(old: list[tuple[str, str]], new: list[tuple[str, str]]) -> list[dict]:
    """So hai bản theo câu: trả về các cặp (câu cũ -> câu mới tương ứng) ở những chỗ đã đổi."""
    a = [" ".join(words(s)) for _, s in old]
    b = [" ".join(words(s)) for _, s in new]
    pairs = []
    for tag, i1, i2, j1, j2 in SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag != "replace": continue  # chỉ xét đoạn bị viết lại (đoạn thêm mới / bị bỏ hẳn: chưa đề xuất ở bản này)
        used = set()
        for i in range(i1, i2):
            best, bj = 0.0, None
            for j in range(j1, j2):
                if j in used: continue
                r = SequenceMatcher(None, a[i].split(), b[j].split(), autojunk=False).ratio()
                if r > best: best, bj = r, j
            if bj is not None and best >= 0.4:
                used.add(bj)
                pairs.append(dict(old=old[i][1], new=new[bj][1], oldLabel=old[i][0], newLabel=new[bj][0]))
    return pairs


def word_edits(o: str, n: str) -> list[dict]:
    """Các chỗ sửa ở mức từ giữa câu cũ o và câu mới n (kèm 2 từ ngữ cảnh trái/phải để đặt đúng chỗ)."""
    ot, nt = toks(o), toks(n)
    ol, nl = [x.lower() for x in ot], [x.lower() for x in nt]
    # Gộp hai chỗ sửa chỉ cách nhau 1 từ giống nhau thành một (ví dụ "số lượng người mua" -> "quy mô dân số").
    ops: list[list] = []
    for op in SequenceMatcher(None, ol, nl, autojunk=False).get_opcodes():
        op = list(op)
        if op[0] != "equal" and len(ops) >= 2 and ops[-1][0] == "equal" and ops[-1][2] - ops[-1][1] <= 1 and ops[-2][0] != "equal":
            ops.pop(); prev = ops.pop()
            op = ["replace", prev[1], op[2], prev[3], op[4]]
        ops.append(op)
    out = []
    for tag, i1, i2, j1, j2 in ops:
        if tag == "equal": continue
        if not any(re.match(r"\w", x) for x in ol[i1:i2] + nl[j1:j2]): continue  # chỉ khác dấu câu
        out.append(dict(old=ol[i1:i2], new=nt[j1:j2], left=[x for x in ol[max(0, i1 - 2):i1]], right=[x for x in ol[i2:i2 + 2]]))
    return out


def _find(hay: list[str], needle: list[str]) -> int:
    if not needle: return -1
    for i in range(len(hay) - len(needle) + 1):
        if hay[i:i + len(needle)] == needle: return i
    return -1


def apply_edits(text: str, edits: list[dict]) -> str:
    """Áp các chỗ sửa vào một câu của học liệu (slide, lời giảng, câu hỏi). Chỗ nào không tìm thấy thì bỏ qua."""
    t = toks(text)
    for e in edits:
        low = [x.lower() for x in t]
        if e["old"]:
            pos = -1
            if e["left"]:
                p = _find(low, e["left"] + e["old"])
                if p >= 0: pos = p + len(e["left"])
            if pos < 0 and e["right"]:
                pos = _find(low, e["old"] + e["right"])
            if pos < 0: pos = _find(low, e["old"])
            if pos < 0: continue
            new = list(e["new"])
            if pos == 0 and new and t[0][:1].isupper(): new[0] = new[0][:1].upper() + new[0][1:]
            t = t[:pos] + new + t[pos + len(e["old"]):]
        else:  # chỉ chèn thêm: đặt sau ngữ cảnh trái, hoặc trước ngữ cảnh phải
            left = [x for x in e["left"] if re.match(r"\w", x)]
            p = _find(low, left) if left else -1
            if p >= 0:
                q = p + len(left); t = t[:q] + e["new"] + t[q:]; continue
            right = [x for x in e["right"] if re.match(r"\w", x)]
            p = _find(low, right) if right else -1
            if p >= 0: t = t[:p] + e["new"] + t[p:]
    return detok(t)


def align_rewrite(text: str, src: str) -> str:
    """Khi bản cũ không có tệp để so: căn câu học liệu với câu gần nhất của bản mới, chỉ lấy các chỗ THAY từ (không lấy chỗ chèn/bỏ)."""
    t, s = toks(text), toks(src)
    tl, sl_ = [x.lower() for x in t], [x.lower() for x in s]
    out = []
    for tag, i1, i2, j1, j2 in SequenceMatcher(None, tl, sl_, autojunk=False).get_opcodes():
        if tag == "replace" and i2 - i1 <= 4 and j2 - j1 <= 4 and any(re.match(r"\w", x) for x in sl_[j1:j2]) and any(re.match(r"\w", x) for x in tl[i1:i2]) \
                and 0 < i1 and i2 < len(tl):  # chỉ thay ở giữa câu, đầu/cuối câu thường chỉ là cách diễn đạt khác
            out += s[j1:j2]
        else:
            out += t[i1:i2]
    return detok(out)


def same(a: str, b: str) -> bool:
    return words(a) == words(b)


# ---------- "AI" đề xuất sửa học liệu (luật đơn giản) ----------
def _fields(l) -> list[tuple[str, dict, str, str]]:
    """Mọi chỗ chữ trong một buổi: (loại, đích, nhãn hiển thị, nội dung)."""
    out = []
    for i, s in enumerate(l.segments or []):
        n = f"Slide {i + 1:02d}"
        out.append(("slide", dict(seg=i, field="slideTitle"), f"{n} · tiêu đề", s.get("slideTitle") or ""))
        for j, b in enumerate(s.get("bullets") or []):
            out.append(("slide", dict(seg=i, field="bullets", idx=j), f"{n} · ý {j + 1}", b))
        out.append(("transcript", dict(seg=i, field="transcript"), f"Lời giảng {n.lower()}", s.get("transcript") or ""))
    for i, q in enumerate(l.quiz or []):
        out.append(("quiz", dict(quiz=i, field="question"), f"Câu hỏi {i + 1} · đề", q.get("question") or ""))
        for j, o in enumerate(q.get("options") or []):
            out.append(("quiz", dict(quiz=i, field="options", idx=j), f"Câu hỏi {i + 1} · phương án {'ABCDEFGH'[j] if j < 8 else j + 1}", o))
    return out


def _cites(l, doc_name: str) -> bool:
    """Buổi có dẫn nguồn tới tài liệu này không (so tên tệp với sourceRefs và nguồn từng slide)."""
    stem = re.sub(r"[_\-]+", " ", Path(doc_name).stem).lower().strip()
    refs = [*(l.source_refs or []), *[(s.get("source") or s.get("sourceRef") or "") for s in (l.segments or [])]]
    return any(stem and (stem in re.sub(r"[_\-]+", " ", r).lower() or doc_name.lower() in r.lower()) for r in refs)


def _parts(text: str) -> list[str]:
    return [p for p in re.split(r"(?<=[.!?])\s+", text or "") if p.strip()]


def propose_revisions(lessons, doc_name: str, new_name: str, pairs: list[dict], new_sents: list[tuple[str, str]]) -> list[dict]:
    """HÀM "AI" ĐỀ XUẤT (rule-based). pairs: các cặp câu cũ->mới (khi có chữ bản cũ); rỗng thì đối chiếu thẳng với new_sents.
    Trả về danh sách đề xuất {buổi, loại, nội dung cũ, đề xuất mới, lý do, nguồn}. Sau này thay hàm này bằng mô hình thật."""
    items = []
    for l in lessons:
        if not l.segments and not l.quiz: continue
        cited = _cites(l, doc_name) or _cites(l, new_name)
        for kind, target, label, text in _fields(l):
            if not text.strip(): continue
            parts = _parts(text) if kind == "transcript" else [text]
            new_parts, notes, src = [], [], ""
            for p in parts:
                pw, cur = words(p), p
                if len(pw) < 2:
                    new_parts.append(cur); continue
                if pairs:
                    for c in pairs:
                        ow = words(c["old"])
                        # câu học liệu phải "nói về" đúng câu nguồn đã đổi: trùng phần lớn từ khóa theo thứ tự
                        if covered(pw, ow) < 0.6 and covered(ow, pw) < 0.6: continue
                        nxt = apply_edits(cur, word_edits(c["old"], c["new"]))
                        if not same(nxt, cur):
                            cur = nxt; src = src or c["newLabel"]
                            notes.append(f"{c['oldLabel']}: “{c['old']}” → {c['newLabel']}: “{c['new']}”")
                elif len(pw) >= 6:  # đối chiếu thẳng dễ nhầm với câu ngắn, nên chỉ xét câu đủ dài (lời giảng, đề câu hỏi)
                    best, bs = 0.0, None
                    for lb, s in new_sents:
                        cv = covered(pw, words(s))
                        if cv > best: best, bs = cv, (lb, s)
                    if bs and 0.75 <= best < 0.999:
                        nxt = align_rewrite(cur, bs[1])
                        if not same(nxt, cur):
                            cur = nxt; src = src or bs[0]
                            notes.append(f"{bs[0]}: “{bs[1]}”")
                new_parts.append(cur)
            proposed = " ".join(new_parts)
            if not notes or same(proposed, text): continue
            why = ("Đoạn nguồn đã đổi giữa hai phiên bản. " if pairs else "Bản cũ không có tệp để so; đối chiếu trực tiếp với bản mới. ") + \
                  ("Buổi này dẫn nguồn tài liệu. " if cited else "Trùng từ khóa với đoạn đã đổi. ") + " · ".join(notes[:2])
            items.append(dict(id=uuid.uuid4().hex[:8], lessonId=l.id, week=l.week, lessonTitle=l.title, kind=kind, target=target, label=label,
                              old=text, proposed=proposed, reason=why, source=f"{new_name} {src}".strip(), cited=cited, status="cho", final=None))
    return items


def run_review(db: Session, course: m.Course, doc: m.Document, old: DocVersion) -> "Revision":
    """Đọc chữ bản cũ + bản mới, tìm chỗ đổi, sinh đề xuất cho mọi buổi của khóa có dùng tài liệu."""
    old_sents = sentences_of(doc_units(old.path, old.kind))
    new_sents = sentences_of(doc_units(doc.path, doc.kind))
    pairs = changed_pairs(old_sents, new_sents) if old_sents and new_sents else []
    mode = "so-sanh" if old_sents else "doi-chieu"
    items = propose_revisions(course.lessons, old.name, doc.name, pairs, [] if old_sents else new_sents) if new_sents else []
    rv = Revision(id="rv" + uuid.uuid4().hex[:8], course_id=course.id, doc_id=doc.id, old_name=old.name, new_name=doc.name,
                  from_version=old.version, to_version=old.version + 1, mode=mode, changed=len(pairs), created_at=now(), items=items)
    db.add(rv)
    return rv


def current_value(l, target: dict):
    try:
        if "seg" in target:
            v = l.segments[target["seg"]][target["field"]]
        else:
            v = l.quiz[target["quiz"]][target["field"]]
        return v[target["idx"]] if "idx" in target else v
    except (IndexError, KeyError, TypeError):
        return None


def set_value(l, target: dict, value: str):
    """Ghi nội dung đã duyệt vào bản nháp của buổi (gán list mới để SQLAlchemy biết cột JSON đã đổi)."""
    key = "segments" if "seg" in target else "quiz"
    data = copy.deepcopy(getattr(l, key) or [])
    row = data[target["seg"] if key == "segments" else target["quiz"]]
    if "idx" in target: row[target["field"]][target["idx"]] = value
    else: row[target["field"]] = value
    setattr(l, key, data)


# ---------- So sánh bản live cũ / mới để thông báo ----------
def diff_live(old: dict, new: dict) -> list[dict]:
    """Slide nào sửa/thêm/bớt, câu hỏi nào đổi giữa hai bản live. index tính từ 1 theo bản mới (bớt: theo bản cũ)."""
    out = []
    so, sn = old.get("segments") or [], new.get("segments") or []
    titles = SequenceMatcher(None, [s.get("id") or s.get("slideTitle") for s in so], [s.get("id") or s.get("slideTitle") for s in sn], autojunk=False)
    old_media, new_media = old.get("slideMedia", {}), new.get("slideMedia", {})
    for tag, i1, i2, j1, j2 in titles.get_opcodes():
        k = min(i2 - i1, j2 - j1) if tag in ("equal", "replace") else 0
        for d in range(k):
            a, b = so[i1 + d], sn[j1 + d]
            fields = [field for field in ("slideTitle", "bullets", "transcript", "layout", "imageShare", "image", "avatar") if a.get(field) != b.get(field)]
            track_a = old_media.get(a.get("id"), {})
            track_b = new_media.get(b.get("id"), {})
            if track_a.get("id") != track_b.get("id"): fields.append("audio")
            if track_a.get("cues") != track_b.get("cues"): fields.append("captions")
            if fields:
                out.append(dict(type="slide", action="sua", index=j1 + d + 1, title=b.get("slideTitle") or "", start=b.get("start", 0), fields=fields))
        for j in range(j1 + k, j2):
            out.append(dict(type="slide", action="them", index=j + 1, title=sn[j].get("slideTitle") or "", start=sn[j].get("start", 0), fields=[]))
        for i in range(i1 + k, i2):
            out.append(dict(type="slide", action="bot", index=i + 1, title=so[i].get("slideTitle") or "", start=None, fields=[]))
    qo, qn = old.get("quiz") or [], new.get("quiz") or []
    by_id = {q.get("id"): q for q in qo if q.get("id")}
    seen = set()
    for i, q in enumerate(qn):
        p = by_id.get(q.get("id")) if q.get("id") in by_id else (qo[i] if i < len(qo) and not qo[i].get("id") else None)
        if p is None: out.append(dict(type="quiz", action="them", index=i + 1, title=q.get("question") or "")); continue
        seen.add(id(p))
        if (p.get("question"), p.get("options"), p.get("answer")) != (q.get("question"), q.get("options"), q.get("answer")):
            out.append(dict(type="quiz", action="sua", index=i + 1, title=q.get("question") or ""))
    for i, p in enumerate(qo):
        if id(p) not in seen: out.append(dict(type="quiz", action="bot", index=i + 1, title=p.get("question") or ""))
    if (old.get("title") or "") != (new.get("title") or ""):
        out.append(dict(type="title", action="sua", index=0, title=new.get("title") or ""))
    # Sơ đồ kiến thức (concepts.py) cũng nằm trong bản live: đổi sơ đồ thì báo cho học viên (bỏ qua mốc updatedAt).
    strip = lambda x: {k: v for k, v in (x or {}).items() if k != "updatedAt"}
    if strip(old.get("conceptMap")) != strip(new.get("conceptMap")):
        act = "them" if not old.get("conceptMap") else "bot" if not new.get("conceptMap") else "sua"
        out.append(dict(type="map", action=act, index=0, title="Sơ đồ kiến thức"))
    return out


def summarize(week: int, changes: list[dict]) -> str:
    """Ví dụ: "Buổi 03: đã sửa slide 08; thêm slide 09; đổi câu hỏi 2"."""
    def nums(t, a): return ", ".join(f"{c['index']:02d}" for c in changes if c["type"] == t and c["action"] == a)
    bits = []
    for a, verb in (("sua", "đã sửa"), ("them", "thêm"), ("bot", "bỏ")):
        if nums("slide", a): bits.append(f"{verb} slide {nums('slide', a)}")
    for a, verb in (("sua", "đổi"), ("them", "thêm"), ("bot", "bỏ")):
        q = ", ".join(str(c["index"]) for c in changes if c["type"] == "quiz" and c["action"] == a)
        if q: bits.append(f"{verb} câu hỏi {q}")
    if any(c["type"] == "title" for c in changes): bits.append("đổi tên buổi")
    for c in changes:
        if c["type"] == "map": bits.append({"them": "thêm", "bot": "bỏ"}.get(c["action"], "cập nhật") + " sơ đồ kiến thức")
    return f"Buổi {week:02d}: " + "; ".join(bits)


def after_publish(db: Session, lesson, old_live: dict | None):
    """Gọi trong publish() sau khi chụp bản live mới. Buổi đăng lần đầu thì thôi; có thay đổi thì lưu mô tả và báo từng học viên."""
    if not old_live or not lesson.live: return
    changes = diff_live(old_live, lesson.live)
    if not changes: return
    text_ = summarize(lesson.week, changes)
    db.add(LiveChange(lesson_id=lesson.id, course_id=lesson.course_id, at=now(), summary=text_, changes=changes))
    first = next((c for c in changes if c["type"] == "slide" and c["action"] != "bot"), None)
    only_map = all(c["type"] == "map" for c in changes)  # chỉ đổi sơ đồ: mở thẳng tab Sơ đồ kiến thức
    link = f"/hoc/{lesson.course_id}/{lesson.id}?" + (f"t={int(first['start'] or 0)}&" if first else "") + ("tab=so-do&" if only_map else "") + "sua=1"
    # Chỉ gửi cho học viên đang được xem khóa (access.py); mỗi người một bản ghi riêng (user_id) để đánh dấu đã xem riêng.
    for uid in access.viewer_ids(db, lesson.course):
        db.add(m.Notification(id="n" + uuid.uuid4().hex[:8], for_role="hoc-vien", user_id=uid, text=f"Cập nhật học liệu · {text_}", link=link, at=now()))


# ---------- Định dạng JSON ----------
def version_of(db: Session, did: str) -> int:
    return 1 + (db.scalar(select(func.count()).select_from(DocVersion).where(DocVersion.doc_id == did)) or 0)


def s_rev(r: Revision) -> dict:
    return dict(id=r.id, courseId=r.course_id, docId=r.doc_id, oldName=r.old_name, newName=r.new_name, fromVersion=r.from_version,
                toVersion=r.to_version, mode=r.mode, changed=r.changed, createdAt=r.created_at, items=r.items or [])


def s_change(c: LiveChange) -> dict:
    return dict(id=c.id, lessonId=c.lesson_id, at=c.at, summary=c.summary, changes=c.changes or [])


def cleanup(db: Session, course_ids: list[str] | None = None, doc_ids: list[str] | None = None):
    """Gọi khi xóa khóa học hoặc tài liệu: xóa phiên bản cũ (và tệp của chúng nếu không còn ai dùng), lần rà soát, mô tả thay đổi."""
    from sqlalchemy import delete as sa_delete
    doc_ids = list(doc_ids or [])
    if course_ids:
        doc_ids += list(db.scalars(select(m.Document.id).where(m.Document.course_id.in_(course_ids))))
        db.execute(sa_delete(Revision).where(Revision.course_id.in_(course_ids)))
        db.execute(sa_delete(LiveChange).where(LiveChange.course_id.in_(course_ids)))
    if doc_ids:
        for v in db.scalars(select(DocVersion).where(DocVersion.doc_id.in_(doc_ids))).all():
            in_use = v.path and (db.scalar(select(m.Document.id).where(m.Document.path == v.path).limit(1))
                                 or db.scalar(select(DocVersion.id).where(DocVersion.path == v.path, DocVersion.doc_id.notin_(doc_ids)).limit(1)))
            if v.path and not in_use: storage.delete(v.path)
            db.delete(v)
        db.execute(sa_delete(Revision).where(Revision.doc_id.in_(doc_ids)))


class ApplyIn(BaseModel):
    text: str | None = None


class ApplyManyIn(BaseModel):
    items: list[dict]  # [{id, text}]


def build_router(current_user, teacher, own_course, own_lesson, upload_size, s_doc, s_lesson) -> APIRouter:
    """Các API của tính năng. Nhận lại các hàm kiểm tra quyền của main.py để không lặp code."""
    r = APIRouter(prefix="/api")

    def own_doc(db: Session, did: str, user: m.User) -> m.Document:
        d = db.get(m.Document, did)
        if not d or d.course.instructor_id != user.id: raise HTTPException(404, "Không tìm thấy tài liệu")
        return d

    # THAY BẰNG BẢN MỚI: bản hiện hành chép sang doc_versions, Document nhận tệp mới, rồi chạy rà soát học liệu.
    @r.post("/documents/{did}/replace")
    def replace_document(did: str, file: UploadFile = File(...), rights: bool = Form(False), user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        d = own_doc(db, did, user)
        ext = Path(file.filename or "").suffix.lower().lstrip(".")
        if ext not in ("pdf", "docx", "pptx"): raise HTTPException(400, "Chỉ nhận PDF, Word (.docx), PowerPoint (.pptx)")
        if not rights: raise HTTPException(400, "Hãy xác nhận bạn có quyền sử dụng tài liệu mới")
        size = upload_size(file)
        v = version_of(db, d.id)
        old = DocVersion(id=uuid.uuid4().hex[:10], doc_id=d.id, version=v, name=d.name, kind=d.kind, size_kb=d.size_kb, path=d.path, uploaded_at=d.uploaded_at, replaced_at=now())
        db.add(old)
        d.path = storage.save(file.file, f"{uuid.uuid4().hex[:10]}.{ext}")
        d.name, d.kind, d.size_kb, d.uploaded_at, d.rights_confirmed = file.filename, ext, max(1, size // 1024), today(), True
        db.flush()
        rv = run_review(db, d.course, d, old)
        d.course.updated_at = today()
        db.commit()
        return dict(document=s_doc(d), version=v + 1, revision=s_rev(rv))

    @r.get("/documents/{did}/versions")
    def doc_versions(did: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        d = own_doc(db, did, user)
        old = db.scalars(select(DocVersion).where(DocVersion.doc_id == d.id).order_by(DocVersion.version)).all()
        return [*[dict(version=x.version, name=x.name, uploadedAt=x.uploaded_at, replacedAt=x.replaced_at, current=False) for x in old],
                dict(version=len(old) + 1, name=d.name, uploadedAt=d.uploaded_at, replacedAt="", current=True)]

    # Bảng số phiên bản cho mọi tài liệu (chỉ tài liệu đã thay ít nhất một lần): {docId: {version, prevName}}
    @r.get("/doc-versions")
    def all_versions(user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        q = select(DocVersion).join(m.Document, m.Document.id == DocVersion.doc_id).join(m.Course, m.Course.id == m.Document.course_id) \
            .where(m.Course.instructor_id == user.id).order_by(DocVersion.version)
        out: dict = {}
        for x in db.scalars(q): out[x.doc_id] = dict(version=x.version + 1, prevName=x.name)
        return out

    @r.get("/courses/{cid}/revisions")
    def course_revisions(cid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        own_course(db, cid, user)
        return [s_rev(x) for x in db.scalars(select(Revision).where(Revision.course_id == cid).order_by(Revision.created_at.desc(), Revision.id.desc()))]

    def _apply(db: Session, rv: Revision, iid: str, text_: str | None, user: m.User):
        items = copy.deepcopy(rv.items or [])
        it = next((x for x in items if x["id"] == iid), None)
        if not it: raise HTTPException(404, "Không tìm thấy đề xuất")
        if it["status"] != "cho": raise HTTPException(400, "Đề xuất này đã xử lý")
        l = own_lesson(db, it["lessonId"], user)
        if current_value(l, it["target"]) != it["old"]: raise HTTPException(409, f"Buổi {l.week:02d} · {it['label']}: nội dung đã đổi sau lần rà soát, hãy sửa trực tiếp ở bước Soạn thảo")
        val = (text_ if text_ is not None else it["proposed"]).strip()
        if not val: raise HTTPException(400, "Nội dung mới không được để trống")
        set_value(l, it["target"], val)
        # Nội dung đổi thì buổi về "Bản nháp" để giảng viên duyệt lại (cả buổi đã duyệt / đã thu âm, vì bản thu có thể không còn khớp);
        # học viên vẫn xem bản live cũ tới khi duyệt và đăng lại (giống patch_lesson).
        if l.state in ("da-dang", "da-duyet", "co-video"): l.state = "ban-nhap"
        l.ai_generated = True
        l.course.updated_at = today()
        it.update(status="duyet", final=val)
        rv.items = items
        return l

    @r.post("/revisions/{rid}/items/{iid}/apply")
    def apply_item(rid: str, iid: str, body: ApplyIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        rv = db.get(Revision, rid)
        if not rv: raise HTTPException(404, "Không tìm thấy lần rà soát")
        own_course(db, rv.course_id, user)
        _apply(db, rv, iid, body.text, user); db.commit()
        return s_rev(rv)

    @r.post("/revisions/{rid}/apply-many")
    def apply_many(rid: str, body: ApplyManyIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        rv = db.get(Revision, rid)
        if not rv: raise HTTPException(404, "Không tìm thấy lần rà soát")
        own_course(db, rv.course_id, user)
        errors = []
        for x in body.items:
            try: _apply(db, rv, str(x.get("id")), x.get("text"), user)
            except HTTPException as e: errors.append(e.detail)
        db.commit()
        return dict(revision=s_rev(rv), errors=errors)

    @r.post("/revisions/{rid}/items/{iid}/skip")
    def skip_item(rid: str, iid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        rv = db.get(Revision, rid)
        if not rv: raise HTTPException(404, "Không tìm thấy lần rà soát")
        own_course(db, rv.course_id, user)
        items = copy.deepcopy(rv.items or [])
        for x in items:
            if x["id"] == iid and x["status"] == "cho": x["status"] = "bo-qua"
        rv.items = items; db.commit()
        return s_rev(rv)

    # Thay đổi của bản đang đăng (cho khung "Thông báo cập nhật học liệu" ở trình phát). Học viên chỉ xem buổi đã đăng của khóa đã xuất bản.
    @r.get("/lessons/{lid}/live-changes")
    def live_changes(lid: str, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        if user.role == "giang-vien": l = own_lesson(db, lid, user)
        else:
            l = db.get(m.Lesson, lid)
            if not l or l.live is None or l.course.status != "da-xuat-ban": raise HTTPException(404, "Không tìm thấy buổi học")
            access.require_view(db, user, l.course, "Không tìm thấy buổi học")
        return [s_change(x) for x in db.scalars(select(LiveChange).where(LiveChange.lesson_id == l.id).order_by(LiveChange.id.desc()).limit(5))]

    return r

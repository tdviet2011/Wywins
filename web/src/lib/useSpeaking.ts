// Đo âm lượng mic của từng người để biết ai đang nói (hiện vòng sáng trên ghế).
import { useEffect, useRef, useState } from 'react';

interface Src { id: string; stream: MediaStream | null }
interface Node { ctx: AudioContext; analyser: AnalyserNode; src: MediaStreamAudioSourceNode; trackId: string; last: number }

/** Ai đang nói: đo mức âm thanh từng luồng, trả về {mã người: đang nói?}. Dùng để làm khung nhấp nháy. */
export function useSpeaking(sources: Src[], threshold = 0.025) {
  const [speaking, setSpeaking] = useState<Record<string, boolean>>({});
  const nodes = useRef(new Map<string, Node>());
  const ctx = useRef<AudioContext | null>(null);
  const srcRef = useRef(sources);
  srcRef.current = sources;
  const sig = sources.map((s) => `${s.id}:${s.stream?.getAudioTracks().map((t) => t.id).join('+') ?? ''}`).join('|');

  useEffect(() => {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    ctx.current ??= new Ctx();
    const c = ctx.current;
    if (c.state === 'suspended') void c.resume().catch(() => undefined);
    const want = new Map<string, MediaStreamTrack>();
    for (const s of srcRef.current) { const t = s.stream?.getAudioTracks()[0]; if (t && t.readyState === 'live') want.set(s.id, t); }
    for (const [id, n] of [...nodes.current]) {
      if (!want.has(id) || want.get(id)!.id !== n.trackId) { try { n.src.disconnect(); } catch { /* bỏ qua */ } nodes.current.delete(id); }
    }
    for (const [id, t] of want) {
      if (nodes.current.has(id)) continue;
      const analyser = c.createAnalyser(); analyser.fftSize = 512;
      const src = c.createMediaStreamSource(new MediaStream([t])); src.connect(analyser);
      nodes.current.set(id, { ctx: c, analyser, src, trackId: t.id, last: 0 });
    }
  }, [sig]);

  useEffect(() => {
    const buf = new Uint8Array(512);
    const timer = setInterval(() => {
      const now = Date.now(); const next: Record<string, boolean> = {}; let changed = false;
      for (const [id, n] of nodes.current) {
        n.analyser.getByteTimeDomainData(buf);
        let sum = 0; for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
        if (Math.sqrt(sum / buf.length) > threshold) n.last = now;
        next[id] = now - n.last < 450; // giữ 0,45 giây để khung không chớp loạn
      }
      setSpeaking((prev) => {
        for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) if (!!prev[k] !== !!next[k]) changed = true;
        return changed ? next : prev;
      });
    }, 100);
    return () => clearInterval(timer);
  }, [threshold]);

  useEffect(() => () => { for (const n of nodes.current.values()) { try { n.src.disconnect(); } catch { /* bỏ qua */ } } nodes.current.clear(); void ctx.current?.close().catch(() => undefined); ctx.current = null; }, []);
  return speaking;
}

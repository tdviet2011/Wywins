// Giọng đọc tiếng Việt miễn phí của trình duyệt (Web Speech API) và tùy chọn avatar lưu trên máy người xem.
import { useCallback, useEffect, useRef, useState } from 'react';

export const speechSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Chia lời giảng dài để trình duyệt không phải đọc một lượt quá lớn. */
export function speechChunks(text: string): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > 200) {
    const head = rest.slice(0, 200);
    const sentences = [...head.matchAll(/[.!?…;:]\s+|\n+/g)];
    const sentence = sentences.at(-1);
    const whitespace = head.search(/\s+\S*$/);
    const end = sentence ? sentence.index + sentence[0].length : whitespace > 0 ? whitespace : 200;
    chunks.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** Giọng trình duyệt không có mốc thu âm. Bắt đầu từ câu hoặc từ gần mốc ước tính. */
export function speechTextAt(text: string, fraction: number): string {
  const script = text.trim();
  if (!script || !Number.isFinite(fraction) || fraction <= 0) return script;
  const offset = Math.min(script.length - 1, Math.floor(script.length * fraction));
  let sentence = 0;
  for (const match of script.matchAll(/[.!?…]+\s+|\n+/g)) {
    const next = match.index + match[0].length;
    if (next > offset) break;
    sentence = next;
  }
  if (offset - sentence <= 120) return script.slice(sentence);
  const whitespace = script.slice(0, offset).search(/\s+\S*$/);
  return script.slice(whitespace >= sentence ? whitespace + 1 : sentence).trimStart();
}

export const speechVoiceId = (voice: SpeechSynthesisVoice) => voice.voiceURI || `${voice.lang}:${voice.name}`;
const VOICE_KEY = 'browser-speech-settings';
interface SpeechSettings { voiceURI: string; pitch: number }
function loadSpeechSettings(): SpeechSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(VOICE_KEY) || '{}');
    return { voiceURI: typeof saved?.voiceURI === 'string' ? saved.voiceURI : '', pitch: [0.8, 1, 1.2].includes(saved?.pitch) ? saved.pitch : 1 };
  } catch { return { voiceURI: '', pitch: 1 }; }
}

export function useSpeech() {
  const [speaking, setSpeaking] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [settings, setSettings] = useState(loadSpeechSettings);
  const hasVoice = voices.some((voice) => /^vi/i.test(voice.lang));
  const voiceURI = voices.some((voice) => speechVoiceId(voice) === settings.voiceURI) ? settings.voiceURI : '';
  const [error, setError] = useState('');
  const id = useRef(0);
  const utterance = useRef<SpeechSynthesisUtterance>();
  useEffect(() => {
    if (!speechSupported()) return;
    const upd = () => setVoices(window.speechSynthesis.getVoices());
    upd(); window.speechSynthesis.addEventListener?.('voiceschanged', upd);
    return () => { id.current++; utterance.current = undefined; window.speechSynthesis.removeEventListener?.('voiceschanged', upd); window.speechSynthesis.cancel(); };
  }, []);
  const stop = useCallback(() => { id.current++; utterance.current = undefined; if (speechSupported()) window.speechSynthesis.cancel(); setSpeaking(false); }, []);
  const changeSettings = (patch: Partial<SpeechSettings>) => {
    stop(); setError('');
    const next = { ...settings, ...patch };
    setSettings(next);
    try { localStorage.setItem(VOICE_KEY, JSON.stringify(next)); } catch { /* lựa chọn vẫn dùng trong phiên */ }
  };
  const speak = useCallback((text: string, rate = 1) => {
    stop();
    setError('');
    if (!speechSupported() || !text.trim()) return;
    const my = id.current;
    const chunks = speechChunks(text);
    const available = window.speechSynthesis.getVoices();
    const voice = available.find((item) => speechVoiceId(item) === settings.voiceURI) ?? available.find((item) => /^vi/i.test(item.lang));
    const next = (index: number) => {
      if (id.current !== my) return;
      if (index >= chunks.length) { utterance.current = undefined; setSpeaking(false); return; }
      const u = new SpeechSynthesisUtterance(chunks[index]);
      utterance.current = u;
      u.lang = voice?.lang ?? 'vi-VN'; u.rate = rate; u.pitch = settings.pitch; if (voice) u.voice = voice;
      u.onend = () => next(index + 1);
      u.onerror = (event) => {
        if (id.current !== my) return;
        id.current++; utterance.current = undefined; setSpeaking(false);
        if (event.error !== 'canceled' && event.error !== 'interrupted') {
          setError('Không phát được giọng đọc. Hãy kiểm tra giọng tiếng Việt trên thiết bị rồi bấm nghe lại.');
        }
      };
      try { window.speechSynthesis.speak(u); }
      catch { id.current++; utterance.current = undefined; setSpeaking(false); setError('Không phát được giọng đọc trên trình duyệt này. Hãy thử Chrome hoặc Edge.'); }
    };
    setSpeaking(true);
    next(0);
  }, [stop, settings.voiceURI, settings.pitch]);
  return { speak, stop, speaking, hasVoice, error, voices, voiceURI, pitch: settings.pitch,
    setVoiceURI: (value: string) => changeSettings({ voiceURI: value }),
    setPitch: (value: number) => changeSettings({ pitch: [0.8, 1, 1.2].includes(value) ? value : 1 }) };
}

export type AvatarSize = 'nho' | 'vua' | 'lon';
export interface PlayerPrefs { avatar: boolean; size: AvatarSize; voice: boolean }
const KEY = 'player-prefs';
const DEFAULT: PlayerPrefs = { avatar: true, size: 'vua', voice: true };
export function loadPrefs(): PlayerPrefs {
  try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return DEFAULT; }
}
export function savePrefs(p: PlayerPrefs) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* bỏ qua */ } }

// Nút "Đăng nhập bằng Google" (Google Identity Services). Server chưa có GOOGLE_CLIENT_ID thì nút báo chưa bật.
import { useEffect, useRef, useState } from 'react';
import { api } from '@/services/api';

interface Gsi { accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void } } }
declare global { interface Window { google?: Gsi } }

let clientIdP: Promise<string | null> | null = null;
const getClientId = () => (clientIdP ??= api.authConfig().then((r) => r.googleClientId).catch(() => null));
let scriptP: Promise<void> | null = null;
const loadGsi = () => (scriptP ??= new Promise<void>((ok, fail) => {
  if (window.google?.accounts) return ok();
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = () => ok(); s.onerror = () => { scriptP = null; fail(new Error('Không tải được Google')); };
  document.head.appendChild(s);
}));

const GLogo = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
);

/** onCredential nhận ID token Google; mode quyết định chữ trên nút (đăng nhập / đăng ký). */
export function GoogleButton({ mode, onCredential, onError }: { mode: 'login' | 'register'; onCredential: (credential: string) => void; onError: (msg: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential); cb.current = onCredential;
  const [state, setState] = useState<'loading' | 'ready' | 'off'>('loading');
  const label = mode === 'login' ? 'Đăng nhập bằng Google' : 'Đăng ký bằng Google';

  useEffect(() => {
    let alive = true;
    (async () => {
      const id = await getClientId();
      if (!alive) return;
      if (!id) { setState('off'); return; }
      try { await loadGsi(); } catch { if (alive) setState('off'); return; }
      if (!alive || !box.current || !window.google) return;
      window.google.accounts.id.initialize({ client_id: id, callback: (r: { credential?: string }) => r.credential && cb.current(r.credential), ux_mode: 'popup' });
      const w = Math.min(400, Math.max(220, box.current.parentElement?.clientWidth ?? 320));
      window.google.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', shape: 'pill', text: mode === 'login' ? 'signin_with' : 'signup_with', locale: 'vi', width: w, logo_alignment: 'center' });
      setState('ready');
    })();
    return () => { alive = false; };
  }, [mode]);

  return (
    <div className="gbtn-wrap">
      {/* Nút giữ chỗ (đẹp như nút thật) khi đang tải hoặc server chưa bật Google */}
      {state !== 'ready' && (
        <button type="button" className="gbtn" disabled={state === 'loading'} onClick={() => onError('Đăng nhập Google chưa được bật trên máy chủ (thiếu GOOGLE_CLIENT_ID). Tạm dùng số điện thoại / email và mật khẩu.')}>
          <GLogo />{label}
        </button>
      )}
      <div ref={box} className="gbtn-real" style={state === 'ready' ? undefined : { display: 'none' }} />
    </div>
  );
}

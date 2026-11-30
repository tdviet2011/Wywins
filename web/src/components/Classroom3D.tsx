/**
 * Lớp học 3D (Three.js): giảng đường bậc thang, bục giảng, màn chiếu; nhân vật khối vuông hiện tên, mic, camera.
 * Học viên đổi ghế bằng nhãn "Ngồi đây"; giảng viên đi lại bằng W A S D.
 * Góc camera (2026-11-29): ngoài góc của tôi / thứ ba / toàn cảnh còn có
 *  - camView="board": CẬN BẢNG, camera đặt thẳng trước màn chiếu, bảng vừa khít khung (vẽ bảng nét gấp đôi), cuộn để phóng to, kéo để dời;
 *  - camView="lecturer": GÓC GIẢNG VIÊN, camera trên bục giảng nhìn xuống lớp, kéo để nhìn quanh, cuộn để thu phóng.
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { PresentState } from '@/lib/useTableCall';
import { withToken } from '@/services/api';

export interface Seat3D { userId: string; name: string; role: string; me: boolean; online: boolean; mic: boolean; cam: boolean; speaking: boolean; stream: MediaStream | null }
interface Props { seats: Seat3D[]; capacity: number; tableName: string; present: PresentState | null; showAvatars: boolean; avatarScale: number; firstPerson: boolean; thirdPerson?: boolean; myGesture?: 'none' | 'raise' | 'wave' | 'hit'; throwEvent?: { n: number; from: string; to: string } | null; posRef?: { current: Record<string, { x: number; z: number; ry: number; at: number }> }; onMove?: (x: number, z: number, ry: number) => void; hideScreens?: boolean; gestures?: Record<string, 'none' | 'raise' | 'wave' | 'hit'>; onLost?: () => void; seatMap?: Record<string, number>; onPickSeat?: (slot: number) => void; screenStream?: MediaStream | null; hideNames?: boolean; camView?: 'board' | 'lecturer' }

const SKIN = ['#f6d3b3', '#f1c29b', '#e0a87c', '#c98f66', '#fbe0c8'];
const HAIR = ['#2b1d16', '#4a2f1d', '#1c1c24', '#7a4a21', '#a0522d', '#3a2a5a', '#14406b'];
const SHIRT = ['#e86a8a', '#4f8cf0', '#47b881', '#f2a23a', '#9a6af0', '#35b6c8', '#e0594f', '#6b7cf2'];
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
const pick = <T,>(a: T[], s: string, salt: number) => a[(hash(s) + salt * 7919) % a.length];

function labelTexture(name: string, mic: boolean, gv: boolean, speaking: boolean) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = speaking ? 'rgba(16,185,129,.95)' : 'rgba(8,24,52,.82)';
  const r = 40; g.beginPath(); g.roundRect(4, 14, 376, 68, r); g.fill();
  g.strokeStyle = gv ? '#f59e0b' : 'rgba(120,200,255,.6)'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#fff'; g.font = '600 34px "Be Vietnam Pro", system-ui, sans-serif'; g.textBaseline = 'middle';
  const text = (gv ? 'GV · ' : '') + name.split(' ').slice(-2).join(' ');
  g.fillText(text.length > 16 ? text.slice(0, 15) + '…' : text, 24, 49);
  g.fillStyle = mic ? '#34d399' : '#94a3b8';
  g.beginPath(); g.arc(348, 48, 16, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#0b1a30'; g.fillRect(343, 38, 10, 14); g.fillRect(341, 54, 14, 2.5);
  if (!mic) { g.strokeStyle = '#0b1a30'; g.lineWidth = 3; g.beginPath(); g.moveTo(337, 62); g.lineTo(359, 34); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Ảnh trang slide tải từ tệp của người trình chiếu (nhớ lại để khỏi tải lại mỗi lần lật). */
const DECK_IMGS = new Map<string, HTMLImageElement>();
function deckImage(url: string, onLoad: () => void): HTMLImageElement | null {
  const hit = DECK_IMGS.get(url);
  if (hit) return hit.complete && hit.naturalWidth > 0 ? hit : null;
  const im = new Image(); im.onload = onLoad; im.src = withToken(url); DECK_IMGS.set(url, im);
  if (DECK_IMGS.size > 40) { const first = DECK_IMGS.keys().next().value as string; DECK_IMGS.delete(first); }
  return null;
}

function boardTexture(tableName: string, present: PresentState | null, onImg: () => void = () => undefined, hd = false) {
  const k = hd ? 2 : 1; // chế độ Cận bảng: vẽ nét gấp đôi (2048x1152) để chữ trên slide không mờ khi phóng to
  const c = document.createElement('canvas'); c.width = 1024 * k; c.height = 576 * k;
  const g = c.getContext('2d')!; g.scale(k, k);
  if (!present) {
    g.fillStyle = '#f4fbff'; g.fillRect(0, 0, 1024, 576);
    const gr = g.createLinearGradient(0, 0, 1024, 576); gr.addColorStop(0, '#dff1ff'); gr.addColorStop(1, '#fff'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 576);
    g.fillStyle = '#0b4a73'; g.font = '700 56px "Be Vietnam Pro", system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(tableName.slice(0, 28), 512, 250);
    g.fillStyle = '#202020'; g.font = '30px "Be Vietnam Pro", system-ui, sans-serif'; g.fillText('Bấm "Trình chiếu" để chiếu slide lên bảng', 512, 330);
  } else {
    const s = present.deck.slides[present.index];
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1024, 576);
    const im = s?.image ? deckImage(s.image, onImg) : null;
    const pic = !!s?.image;
    if (pic) { // trang có ảnh (PDF, hoặc slide PowerPoint có hình): ảnh to bên trái/giữa, chữ nếu có thì ở dải dưới
      g.fillStyle = '#eef3f8'; g.fillRect(0, 0, 1024, 576);
      if (im) { const hasText = (s?.bullets.length ?? 0) > 0; const maxH = hasText ? 360 : 576, sc = Math.min(1024 / im.naturalWidth, maxH / im.naturalHeight); const w = im.naturalWidth * sc, h = im.naturalHeight * sc; g.drawImage(im, (1024 - w) / 2, hasText ? 10 : (576 - h) / 2, w, h); }
      else { g.fillStyle = '#202020'; g.font = '30px "Be Vietnam Pro", system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('Đang tải trang…', 512, 290); }
    }
    g.fillStyle = '#0e7fa3'; g.fillRect(0, 0, 1024, 14);
    g.fillStyle = '#0b1a30'; g.textAlign = 'left'; g.font = '700 50px "Be Vietnam Pro", system-ui, sans-serif';
    if (!pic) wrap(g, s?.title ?? '', 48, 100, 930, 58, 2);
    g.fillStyle = '#202020'; g.font = '34px "Be Vietnam Pro", system-ui, sans-serif';
    let y = pic ? 400 : 230;
    for (const b of (s?.bullets ?? []).slice(0, pic ? 3 : 6)) { g.fillStyle = '#0e9fb5'; g.fillText('•', 48, y); g.fillStyle = '#202020'; y = wrap(g, b, 84, y, 890, 44, 2) + 14; if (y > 540) break; }
    g.fillStyle = '#343434'; g.font = '24px "Be Vietnam Pro", system-ui, sans-serif'; g.textAlign = 'right'; g.fillText(`${present.index + 1}/${present.deck.slides.length}`, 1000, 556);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = hd ? 8 : 4; return t;
}
function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number, maxLines: number) {
  const words = text.split(' '); let line = ''; let lines = 0;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y); y += lh; line = w; if (++lines >= maxLines) return y; } else line = test;
  }
  g.fillText(line, x, y); return y + lh;
}

const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

interface AvatarRig { group: THREE.Group; mouth: THREE.Mesh; label: THREE.Sprite; labelKey: string; ring: THREE.Mesh; screen: THREE.Mesh | null; video: HTMLVideoElement | null; streamId: string; armL: THREE.Group; armR: THREE.Group; me?: boolean; fpMe?: boolean; walk?: { x: number; z: number; ry: number; moving: number }; throwAt?: number; bonkAt?: number; base: THREE.Vector3; standing: boolean; sitting: boolean; slot?: number; slotPos?: { x: number; z: number }; slotY?: number; body: THREE.Group; speaking?: boolean; eyes: THREE.Group[]; blinkAt: number }

const bmat = (color: string, o: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color, ...o });

/** Nhân vật kiểu khối vuông (giống Minecraft): đầu hộp, mặt phẳng, thân và tay hình hộp. Màu tóc, da, áo, kiểu tóc theo mã người dùng. */
function buildAvatar(id: string, standing: boolean): { rig: Omit<AvatarRig, 'label' | 'labelKey' | 'screen' | 'video' | 'streamId' | 'base' | 'standing' | 'sitting' | 'speaking' | 'blinkAt'> } {
  const group = new THREE.Group(); const body = new THREE.Group(); group.add(body);
  const skin = pick(SKIN, id, 1), hair = pick(HAIR, id, 2), shirt = pick(SHIRT, id, 3);
  const style = hash(id + 'st') % 4;            // 0 ngắn, 1 dài, 2 hai búi, 3 đuôi ngựa
  const skirt = hash(id + 'sk') % 2 === 0 && !standing;
  const cube = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = body) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); to.add(o); return o; };
  const HY = 1.1, HS = 0.5, F = HS / 2 + 0.003;   // tâm đầu, cạnh đầu, mặt trước
  // thân: áo màu, cổ áo trắng, cà vạt; dưới là quần hoặc váy
  cube(0.42, 0.44, 0.24, mat(shirt), 0, 0.63, 0);
  cube(0.16, 0.08, 0.01, bmat('#ffffff'), 0, 0.81, 0.125);
  cube(0.05, 0.16, 0.01, bmat(skirt ? '#c0392b' : '#27408b'), 0, 0.7, 0.127);
  cube(skirt ? 0.46 : 0.42, 0.2, skirt ? 0.28 : 0.24, mat(skirt ? pick(['#8b2e3c', '#2c4a8b', '#4c6b3a', '#6a4a8b'], id, 5) : '#3a4560'), 0, 0.31, 0);
  // đầu hộp
  cube(HS, HS, HS, mat(skin, { roughness: 0.7 }), 0, HY, 0);
  // tóc: lớp trên, sau, hai bên, mái ngắn (không che mắt)
  const hm = mat(hair, { roughness: 0.7 });
  cube(HS + 0.04, 0.1, HS + 0.04, hm, 0, HY + HS / 2 + 0.01, 0);
  cube(HS + 0.04, style === 1 ? 0.62 : 0.4, 0.06, hm, 0, HY + (style === 1 ? -0.07 : 0.05), -HS / 2 - 0.01);
  for (const sx of [-1, 1]) cube(0.05, 0.22, HS + 0.04, hm, sx * (HS / 2 + 0.01), HY + 0.14, 0);
  cube(HS + 0.04, 0.08, 0.05, hm, 0, HY + 0.2, HS / 2 + 0.005);
  if (style === 2) for (const sx of [-1, 1]) cube(0.13, 0.13, 0.13, hm, sx * 0.2, HY + 0.33, -0.08);
  if (style === 3) cube(0.1, 0.32, 0.1, hm, 0, HY - 0.05, -HS / 2 - 0.08);
  // mặt phẳng: mắt 2 ô (trắng + đen), miệng thanh ngang
  const eyes: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const e = new THREE.Group(); e.position.set(sx * 0.11, HY + 0.02, F); body.add(e);
    e.add(new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.06), bmat('#ffffff')));
    const pupil = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.06), bmat('#1b2a4a')); pupil.position.set(-sx * 0.025, 0, 0.002); e.add(pupil);
    eyes.push(e);
  }
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.035), bmat('#7a3b2e')); mouth.position.set(0, HY - 0.11, F); body.add(mouth);
  // tay: vai là điểm xoay, ống tay áo + bàn tay hình hộp
  const arms: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(sx * 0.27, 0.82, 0.02);
    const sleeve = cube(0.13, 0.3, 0.13, mat(shirt), 0, -0.13, 0, arm); sleeve.castShadow = true;
    cube(0.12, 0.1, 0.12, mat(skin), 0, -0.33, 0, arm);
    arm.userData.sx = sx; group.add(arm); arms.push(arm);
  }
  const armL = arms[0], armR = arms[1];
  if (standing) { // giảng viên cầm cây thước gỗ ở tay phải, có vạch chia
    const ruler = new THREE.Group(); ruler.position.set(0, -0.35, 0.05); ruler.rotation.x = 0.35; armR.add(ruler); armR.userData.ruler = ruler;
    cube(0.05, 0.014, 0.6, mat('#e2b35a', { roughness: 0.6 }), 0, 0, 0.27, ruler);
    for (let i = 0; i < 11; i++) cube(i % 5 === 0 ? 0.03 : 0.018, 0.002, 0.006, bmat('#3b2a14'), 0.012 - (i % 5 === 0 ? 0.006 : 0), 0.008, 0.02 + i * 0.05, ruler);
  }
  for (const sx of [-1, 1]) { // chân: chỉ hiện khi đứng hoặc đi lại (ngồi thì giấu)
    const leg = cube(0.17, 0.3, 0.2, mat('#3a4560'), sx * 0.1, 0.17, 0, group); leg.castShadow = true;
    const shoe = cube(0.17, 0.06, 0.24, mat('#3b2b22'), sx * 0.1, 0.03, 0.02, group);
    (group.userData.legs ??= []).push(leg, shoe);
  }
  if (!standing) {
    // cặp sách sau lưng
    cube(0.34, 0.4, 0.14, mat(pick(['#2f6fb8', '#1f9d6b', '#c0392b', '#e08a2a', '#7a52c7'], id, 7)), 0, 0.64, -0.19);
    for (const sx of [-1, 1]) cube(0.04, 0.4, 0.01, bmat('#1d2a44'), sx * 0.13, 0.66, 0.126);
  } else {
    // giảng viên: kính vuông, chân, giày
    for (const sx of [-1, 1]) {
      const gm = bmat('#1a1a1a');
      cube(0.13, 0.015, 0.01, gm, sx * 0.11, HY + 0.06, F + 0.006); cube(0.13, 0.015, 0.01, gm, sx * 0.11, HY - 0.02, F + 0.006);
      cube(0.015, 0.08, 0.01, gm, sx * 0.175, HY + 0.02, F + 0.006); cube(0.015, 0.08, 0.01, gm, sx * 0.045, HY + 0.02, F + 0.006);
    }
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.035, 8, 40), new THREE.MeshBasicMaterial({ color: '#22c55e' }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; ring.visible = false; group.add(ring);
  return { rig: { group, mouth, ring, armL, armR, body, eyes } };
}

/** Lớp học 3D: bảng ở giữa, giảng viên đứng cạnh bảng, học viên ngồi bàn. Dựng bằng three.js, không dùng ảnh ngoài. */
export default function Classroom3D(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef(props); live.current = props;
  const api = useRef<{ sync: () => void } | null>(null);

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); // màn hình nét cao vẽ tối đa 1,5x cho nhẹ máy
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    // máy tạm mất đồ họa (card đồ họa reset, máy ngủ dậy...) thì báo ra ngoài để dựng lại cảnh, tránh khung trống
    let lostTimer = 0;
    const lost = (e: Event) => { e.preventDefault(); window.clearTimeout(lostTimer); lostTimer = window.setTimeout(() => live.current.onLost?.(), 400); };
    const restored = () => window.clearTimeout(lostTimer); // máy khôi phục được đồ họa thì khỏi dựng lại cảnh
    renderer.domElement.addEventListener('webglcontextlost', lost); renderer.domElement.addEventListener('webglcontextrestored', restored);
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;border-radius:inherit;touch-action:none';

    const scene = new THREE.Scene(); scene.background = new THREE.Color('#bfe3f7'); scene.fog = new THREE.Fog('#bfe3f7', 30, 60);
    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 80); camera.position.set(0, 9.5, 19);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.3, 6.6); controls.enablePan = false; controls.enableDamping = true;
    controls.minDistance = 3.5; controls.maxDistance = 20; controls.minPolarAngle = 0.55; controls.maxPolarAngle = 1.5;
    controls.minAzimuthAngle = -1.0; controls.maxAzimuthAngle = 1.0; controls.update();

    scene.add(new THREE.HemisphereLight('#ffffff', '#c9b79c', 0.95));
    const sun = new THREE.DirectionalLight('#fff6e6', 1.3); sun.position.set(-4, 10, 9); sun.target.position.set(0, 0, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 14, bottom: -14, near: 1, far: 34 }); scene.add(sun, sun.target); // phủ cả 4 dãy ghế

    // Giảng đường đại học: bục giảng và màn chiếu phía trước, các dãy bàn dài bậc thang cao dần về cuối phòng
    const W = 12, D = 10, H = 4.8, BZ = -D / 2, ZF = 16, L = ZF - BZ, ZC = (ZF + BZ) / 2;
    const box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, shadow = false) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color)); m.position.set(x, y, z);
      if (shadow) { m.castShadow = true; m.receiveShadow = true; } scene.add(m); return m;
    };
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, L), mat('#4c5a68')); floor.rotation.x = -Math.PI / 2; floor.position.z = ZC; floor.receiveShadow = true; scene.add(floor);
    const stage = box(W, 0.06, 4.3, '#9a7350', 0, 0.03, BZ + 2.15); stage.receiveShadow = true; // sàn gỗ khu bục giảng
    const UP = '#ece6da', PANEL = '#7b5638';
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat('#ddd3c2')); back.position.set(0, H / 2, BZ); back.receiveShadow = true; scene.add(back);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(L, H), mat(UP)); left.rotation.y = Math.PI / 2; left.position.set(-W / 2, H / 2, ZC); scene.add(left);
    const right = new THREE.Mesh(new THREE.PlaneGeometry(L, H), mat(UP)); right.rotation.y = -Math.PI / 2; right.position.set(W / 2, H / 2, ZC); scene.add(right);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat(UP)); front.rotation.y = Math.PI; front.position.set(0, H / 2, ZF); scene.add(front);
    // ốp gỗ chân tường
    box(W, 1.1, 0.05, PANEL, 0, 0.55, BZ + 0.03); box(0.05, 1.1, L, PANEL, -W / 2 + 0.03, 0.55, ZC); box(0.05, 1.1, L, PANEL, W / 2 - 0.03, 0.55, ZC); box(W, 1.1, 0.05, PANEL, 0, 0.55, ZF - 0.03);
    for (const sx of [-1, 1]) for (let z = BZ + 1; z < ZF; z += 1.6) box(0.04, 2.4, 0.9, sx < 0 ? '#d9cfbd' : '#5f6f7f', sx * (W / 2 - 0.05), 2.5, z); // tấm tiêu âm bên phải, khung bên trái
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshBasicMaterial({ color: '#f3f0ea' })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, ZC); scene.add(ceil);
    const lamps: THREE.Mesh[] = [];
    for (const lx of [-3.5, 0, 3.5]) for (const lz of [-3, 0.5, 4, 7.5, 11, 14.5]) { const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 0.6), new THREE.MeshBasicMaterial({ color: '#fffdf2' })); lamp.position.set(lx, H - 0.03, lz); scene.add(lamp); lamps.push(lamp); }
    // cửa sổ cao bên trái
    for (const z of [-2.6, 1.2, 5, 8.8, 12.6]) {
      const g = new THREE.Group();
      g.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 0.06), mat('#f4f1ea'))));
      const sky = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 2.02), new THREE.MeshBasicMaterial({ color: '#9bd3f0' })); sky.position.z = 0.035; g.add(sky);
      const trees = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.55), new THREE.MeshBasicMaterial({ color: '#5a9a55' })); trees.position.set(0, -0.73, 0.04); g.add(trees);
      for (const [w, h] of [[1.36, 0.05], [0.05, 2.06]]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), mat('#f4f1ea')); bar.position.z = 0.05; g.add(bar); }
      g.position.set(-W / 2 + 0.06, 2.35, z); g.rotation.y = Math.PI / 2; scene.add(g);
    }
    // cửa ra vào + biển lối thoát
    box(1.3, 2.4, 0.08, '#6b4a33', 4.4, 1.2, BZ + 0.05); box(0.06, 0.06, 0.04, '#e8c15a', 3.9, 1.15, BZ + 0.1);
    box(0.5, 0.2, 0.04, '#16a34a', 4.4, 2.65, BZ + 0.06);
    box(1.3, 2.4, 0.08, '#6b4a33', -4.6, 1.2, ZF - 0.05); box(0.5, 0.2, 0.04, '#16a34a', -4.6, 2.65, ZF - 0.06);
    // màn chiếu lớn ở giữa (hiện slide) và hai bảng trắng hai bên
    box(6.1, 3.35, 0.08, '#1f2933', 0, 2.35, BZ + 0.05);
    const slideMat = new THREE.MeshBasicMaterial({ map: boardTexture('', null) });
    let screenVideo: HTMLVideoElement | null = null;
    const slide = new THREE.Mesh(new THREE.PlaneGeometry(5.85, 3.2), slideMat); slide.position.set(0, 2.35, BZ + 0.1); scene.add(slide);
    for (const sx of [-1, 1]) { box(1.9, 1.3, 0.05, '#9aa5b1', sx * 4.25, 1.95, BZ + 0.04); box(1.8, 1.2, 0.03, '#fbfcfd', sx * 4.25, 1.95, BZ + 0.08); box(1.8, 0.05, 0.1, '#9aa5b1', sx * 4.25, 1.32, BZ + 0.1); }
    const chalk = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), mat('#000')); chalk.visible = false; scene.add(chalk);
    const clock = new THREE.Mesh(new THREE.CircleGeometry(0.24, 24), mat('#ffffff')); clock.position.set(0, 3.9, BZ + 0.03); scene.add(clock);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.01), mat('#222')); hand.position.set(0, 3.95, BZ + 0.04); scene.add(hand);
    // bục giảng và bàn giảng viên dài
    box(0.75, 1.1, 0.55, '#6e4a2f', 3.4, 0.6, BZ + 1.25, true); box(0.85, 0.06, 0.62, '#4f3420', 3.4, 1.17, BZ + 1.25);
    box(0.25, 0.02, 0.18, '#2b3748', 3.4, 1.21, BZ + 1.25); // micro / máy tính bảng trên bục
    box(2.6, 0.08, 0.8, '#7a5236', -3.0, 0.8, BZ + 1.3, true); box(2.6, 0.72, 0.05, '#6b4630', -3.0, 0.4, BZ + 1.68);
    box(0.42, 0.02, 0.3, '#2b3748', -3.0, 0.85, BZ + 1.3); box(0.3, 0.03, 0.22, '#c0392b', -2.4, 0.85, BZ + 1.3);

    // ghế của giảng viên sau bàn giảng: bấm E ở gần để ngồi / đứng dậy
    const CX = -3.0, CZ = BZ + 0.6;
    box(0.5, 0.08, 0.5, '#8a2f2f', CX, 0.46, CZ, true); box(0.5, 0.62, 0.07, '#8a2f2f', CX, 0.82, CZ - 0.27, true);
    box(0.06, 0.42, 0.06, '#3a3f47', CX, 0.21, CZ); box(0.5, 0.04, 0.06, '#3a3f47', CX, 0.03, CZ); box(0.06, 0.04, 0.5, '#3a3f47', CX, 0.03, CZ);
    const seated = (x: number, z: number) => Math.hypot(x - CX, z - CZ) < 0.05;
    // Các dãy bàn bậc thang: 4 dãy, mỗi dãy cao hơn dãy trước 0,35 m; học viên ngồi 3 chỗ giữa ở 2 dãy đầu
    const ROWZ = Array.from({ length: 8 }, (_, r) => 0.4 + r * 1.9), STEP = 0.25, HALF = 4.3;
    const NC = 7, NSEAT = ROWZ.length * NC; // 4 dãy x 7 ghế, đánh số 1..28
    const seatSlots: THREE.Vector3[] = [];
    ROWZ.forEach((z, r) => {
      const y = r * STEP;
      if (r > 0) { const tier = box(HALF * 2, y, ZF - (z - 0.75), '#3e4a57', 0, y / 2, (z - 0.75 + ZF) / 2); tier.receiveShadow = true; box(HALF * 2, 0.03, 0.06, '#e2b33c', 0, y + 0.015, z - 0.72); } // bậc + mép vàng
      box(8.4, 0.06, 0.55, '#8a5a3c', 0, y + 0.76, z, true);           // bàn dài liền
      box(8.4, 0.7, 0.04, '#6f4a31', 0, y + 0.38, z - 0.27);              // tấm chắn trước bàn
      for (let x = -3.75; x <= 3.76; x += 1.25) {
        box(0.5, 0.08, 0.45, '#2f5d8a', x, y + 0.46, z + 0.78, true);     // đệm ghế
        box(0.5, 0.6, 0.06, '#2f5d8a', x, y + 0.8, z + 1.03);             // lưng ghế
        box(0.06, 0.42, 0.06, '#5b6672', x, y + 0.21, z + 0.78);          // chân ghế
      }
    });
    ROWZ.forEach((z, r) => { for (let c = 0; c < NC; c++) {
      const x = -3.75 + c * 1.25, y = r * STEP;
      seatSlots.push(new THREE.Vector3(x, y, z));
      const bk = pick(['#2f6fb8', '#e8564a', '#3fa56a', '#f0b84a'], String(x) + z, 8);
      const book = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.25), mat(bk)); book.position.set(x - 0.2, y + 0.802, z + 0.02); book.rotation.y = 0.08; scene.add(book);
      const pages = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.02, 0.22), mat('#ffffff')); pages.position.set(x - 0.2, y + 0.82, z + 0.02); pages.rotation.y = 0.08; scene.add(pages);
    } });
    // số thứ tự ghế (chỉ hiện ở góc toàn cảnh cho học viên, bấm vào để chuyển chỗ)
    const markers: THREE.Sprite[] = [];
    seatSlots.forEach((v, i) => {
      const cvs = document.createElement('canvas'); cvs.width = 320; cvs.height = 96; const g = cvs.getContext('2d')!;
      g.fillStyle = 'rgba(8,24,52,.9)'; g.beginPath(); g.roundRect(6, 10, 308, 76, 38); g.fill(); g.strokeStyle = '#5eead4'; g.lineWidth = 5; g.stroke();
      g.fillStyle = '#5eead4'; g.beginPath(); g.roundRect(30, 28, 22, 22, 4); g.fill(); g.fillRect(30, 52, 22, 5); g.fillRect(32, 57, 4, 12); g.fillRect(46, 57, 4, 12); // biểu tượng cái ghế
      g.fillStyle = '#fff'; g.font = '700 38px "Be Vietnam Pro", system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(`#${i + 1} Ngồi đây`, 68, 50);
      const tx = new THREE.CanvasTexture(cvs); tx.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthTest: false })); sp.scale.set(0.9, 0.27, 1); sp.position.set(v.x, v.y + 0.8, v.z + 0.78); sp.renderOrder = 6; sp.userData.slot = i; sp.visible = false; scene.add(sp); markers.push(sp);
    });
    const occ = new Set<number>();
    const DEFAULT_SLOTS = [1, 3, 5, 8, 10, 12, ...Array.from({ length: NSEAT }, (_, i) => i).filter((i) => ![1, 3, 5, 8, 10, 12].includes(i))];
    const tcPos = new THREE.Vector3(2.3, 0, BZ + 1.4);

    const rigs = new Map<string, AvatarRig>();
    const roomPos = (idx: number, standing: boolean, tIdx: number) => {
      if (standing) return new THREE.Vector3(tcPos.x - tIdx * 1.0, 0, tcPos.z);
      const d = seatSlots[Math.max(0, Math.min(NSEAT - 1, idx))]; return new THREE.Vector3(d.x, 0.3 + d.y, d.z + 0.78);
    };

    const groundY = (x: number, z: number) => { if (Math.abs(x) >= HALF) return 0; let y = 0; ROWZ.forEach((rz, r) => { if (z >= rz - 0.75) y = r * STEP; }); return y; }; // sàn bậc thang dưới chân
    const refreshSit = (rig: AvatarRig) => {
      const w = rig.walk;
      rig.sitting = rig.standing ? !!w && seated(w.x, w.z) : !w || (!!rig.slotPos && Math.hypot(w.x - rig.slotPos.x, w.z - rig.slotPos.z) < 0.06);
    };
    /** Đặt nhân vật theo trạng thái: ngồi ở ghế, hoặc đứng/đi ở vị trí walk. */
    const place = (rig: AvatarRig) => {
      refreshSit(rig); const w = rig.walk;
      if (rig.standing) { if (w) rig.base.set(w.x, rig.sitting ? 0.3 : 0, w.z); }
      else if (rig.sitting || !w) rig.base.set(rig.slotPos!.x, 0.3 + (rig.slotY ?? 0), rig.slotPos!.z);
      else rig.base.set(w.x, groundY(w.x, w.z), w.z);
      rig.group.position.copy(rig.base);
      rig.group.rotation.y = rig.standing ? (w ? w.ry : -0.35) : rig.sitting || !w ? Math.PI : w.ry;
    };

    const sync = () => {
      const p = live.current; const seen = new Set<string>();
      let ti = 0;
      const taken = new Set<number>(), chosen = new Map<string, number>();
      for (const s of p.seats) { if (s.role === 'giang-vien') continue; const c = p.seatMap?.[s.userId]; if (typeof c === 'number' && c >= 0 && c < NSEAT && !taken.has(c)) { chosen.set(s.userId, c); taken.add(c); } }
      let di = 0; occ.clear();
      for (const s of p.seats) {
        const standing = s.role === 'giang-vien';
        let rig = rigs.get(s.userId);
        if (rig && rig.standing !== standing) { rig.armL.removeFromParent(); rig.armR.removeFromParent(); scene.remove(rig.group); rigs.delete(s.userId); rig = undefined; }
        if (!rig) {
          const { rig: r } = buildAvatar(s.userId, standing);
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); sprite.scale.set(1.5, 0.375, 1); sprite.position.set(0, 1.95, 0); r.group.add(sprite);
          rig = { ...r, blinkAt: 2 + (hash(s.userId) % 30) / 10, label: sprite, labelKey: '', screen: null, video: null, streamId: '', base: new THREE.Vector3(), standing, sitting: !standing };
          r.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
          scene.add(rig.group); rigs.set(s.userId, rig);
        }
        seen.add(s.userId);
        let slot = -1;
        if (!standing) { const c = chosen.get(s.userId); if (c !== undefined) slot = c; else { let k = di; while (k < DEFAULT_SLOTS.length - 1 && taken.has(DEFAULT_SLOTS[k])) k++; slot = DEFAULT_SLOTS[k]; taken.add(slot); } occ.add(slot); di++; }
        if (standing) {
          if (rig.walk) place(rig); else { rig.base.copy(roomPos(ti, true, ti)); rig.group.position.copy(rig.base); rig.group.rotation.y = -0.35; rig.sitting = false; }
          ti++;
        } else {
          const d = seatSlots[Math.max(0, Math.min(NSEAT - 1, slot))];
          rig.slot = slot; rig.slotPos = { x: d.x, z: d.z + 0.78 }; rig.slotY = d.y; place(rig);
        }
        rig.group.scale.setScalar(p.avatarScale);
        rig.group.userData.vis = p.showAvatars || (s.cam && !p.hideScreens); rig.group.visible = rig.group.userData.vis as boolean;
        rig.body.visible = p.showAvatars && !(p.firstPerson && s.me);
        // nhãn
        const key = `${s.name}|${s.mic}|${s.role}|${s.speaking}|${s.online}`;
        if (key !== rig.labelKey) {
          rig.labelKey = key; const old = (rig.label.material as THREE.SpriteMaterial).map; (rig.label.material as THREE.SpriteMaterial).map = labelTexture(s.name + (s.me ? ' (bạn)' : ''), s.mic, standing, s.speaking); (rig.label.material as THREE.SpriteMaterial).needsUpdate = true; old?.dispose();
        }
        (rig.label.material as THREE.SpriteMaterial).opacity = s.online ? 1 : 0.5;
        rig.label.visible = !(p.firstPerson && s.me) && !p.hideNames && p.camView !== 'board'; // Cận bảng: ẩn tên để không che chữ trên bảng
        // camera
        const sid = s.cam && s.stream ? s.stream.id : '';
        if (sid !== rig.streamId) {
          rig.streamId = sid;
          if (rig.screen) { rig.group.remove(rig.screen); (rig.screen.material as THREE.MeshBasicMaterial).map?.dispose(); rig.screen = null; }
          if (rig.video) { rig.video.srcObject = null; rig.video = null; }
          if (sid && s.stream) {
            const v = document.createElement('video'); v.srcObject = s.stream; v.muted = true; v.playsInline = true; void v.play().catch(() => undefined);
            const tex = new THREE.VideoTexture(v); tex.colorSpace = THREE.SRGBColorSpace;
            const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.71), new THREE.MeshBasicMaterial({ map: tex })); scr.position.set(0, 2.7, 0); scr.rotation.y = standing ? 0 : Math.PI;
            const frame = new THREE.Mesh(new THREE.PlaneGeometry(1.01, 0.77), new THREE.MeshBasicMaterial({ color: '#0b1a30' })); frame.position.z = -0.003; scr.add(frame);
            rig.group.add(scr); rig.screen = scr; rig.video = v;
          }
        }
        if (rig.screen) rig.screen.position.y = p.showAvatars ? 2.7 : 1.4;
        rig.ring.visible = s.speaking && !(p.firstPerson && s.me);
        if (rig.screen) rig.screen.visible = !(p.firstPerson && s.me) && !p.hideScreens;
        rig.speaking = s.speaking; rig.me = s.me; rig.fpMe = p.firstPerson && s.me; rig.armL.visible = rig.armR.visible = p.showAvatars;
      }
      for (const [id, rig] of rigs) if (!seen.has(id)) { rig.armL.removeFromParent(); rig.armR.removeFromParent(); scene.remove(rig.group); rigs.delete(id); }
      // bảng
      const scr = p.screenStream ?? null;
      const hd = p.camView === 'board';
      const sig = scr ? `screen:${scr.id}` : (p.present ? `${p.present.deck.title}#${p.present.index}` : `none|${p.tableName}`) + (hd ? '|hd' : '');
      if ((slideMat as unknown as { sig?: string }).sig !== sig) {
        (slideMat as unknown as { sig?: string }).sig = sig; slideMat.map?.dispose();
        if (screenVideo) { screenVideo.srcObject = null; screenVideo = null; }
        if (scr) { // màn hình chia sẻ từ máy của một người hiện trên màn chiếu
          const v = document.createElement('video'); v.srcObject = scr; v.muted = true; v.playsInline = true; void v.play().catch(() => undefined); screenVideo = v;
          const tex = new THREE.VideoTexture(v); tex.colorSpace = THREE.SRGBColorSpace; slideMat.map = tex;
        } else slideMat.map = boardTexture(p.tableName, p.present, () => { (slideMat as unknown as { sig?: string }).sig = ''; api.current?.sync(); }, hd);
        slideMat.needsUpdate = true;
      }
    };
    api.current = { sync };
    sync();

    const resize = () => { const w = el.clientWidth || 600, h = el.clientHeight || 400; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    // Góc nhìn thứ nhất: kéo chuột hoặc ngón tay để quay đầu, cuộn để thu phóng
    const look = { yaw: 0, pitch: -0.08, fov: 58, drag: false, x: 0, y: 0 };
    // Cận bảng: màn chiếu (giữa 0, cao 2,35 m, rộng 5,85 x 3,2); zoom 1 = vừa khít, kéo để dời khi phóng to. Góc giảng viên: đứng giữa bục nhìn xuống lớp.
    const BOARD = { x: 0, y: 2.35, z: BZ + 0.1, w: 5.85, h: 3.2 }, BOARD_FOV = 40, BOARD_MAX = 6.5;
    const LECT = new THREE.Vector3(0, 2.6, BZ + 1.6);
    const bv = { zoom: 1, px: 0, py: 0, dist: 4, drag: false, x: 0, y: 0 };
    const lv = { yaw: 0, pitch: -0.22, fov: 62, drag: false, x: 0, y: 0 };
    const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
    const cv = renderer.domElement;
    // Bấm vào khung 3D (góc nhìn của tôi / thứ ba) để khóa chuột: di chuột là quay góc nhìn, Esc để thoát
    const locked = () => document.pointerLockElement === cv;
    const lockMove = (e: MouseEvent) => {
      if (!locked()) return;
      const p = live.current;
      if (p.firstPerson) { look.yaw -= e.movementX * 0.0025; look.pitch = Math.max(-0.9, Math.min(0.8, look.pitch - e.movementY * 0.002)); }
      else if (p.thirdPerson) {
        const off = camera.position.clone().sub(controls.target); const sph = new THREE.Spherical().setFromVector3(off);
        sph.theta -= e.movementX * 0.004; sph.phi = Math.max(0.25, Math.min(1.6, sph.phi + e.movementY * 0.003));
        off.setFromSpherical(sph); camera.position.copy(controls.target).add(off);
      }
    };
    const noMenu = (e: Event) => e.preventDefault();
    document.addEventListener('mousemove', lockMove); cv.addEventListener('contextmenu', noMenu);
    const click = { x: 0, y: 0, t: 0 }; const ray = new THREE.Raycaster();
    const pickAt = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera); const hit = ray.intersectObjects(markers.filter((m) => m.visible), false)[0]; return hit ? (hit.object.userData.slot as number) : -1; };
    const down = (e: PointerEvent) => {
      const p = live.current; click.x = e.clientX; click.y = e.clientY; click.t = performance.now();
      if (p.camView && e.button === 0) { const d = p.camView === 'board' ? bv : lv; d.drag = true; d.x = e.clientX; d.y = e.clientY; try { cv.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ } cv.style.cursor = 'grabbing'; return; }
      if (e.button === 0 && (p.firstPerson || p.thirdPerson) && !locked()) { try { const r = cv.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => undefined); } catch { /* trình duyệt không cho khóa chuột thì vẫn kéo để xoay */ } }
      if (!p.firstPerson || locked()) return; look.drag = true; look.x = e.clientX; look.y = e.clientY; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; };
    const move = (e: PointerEvent) => {
      if (bv.drag) { // dời khung nhìn trên bảng: nội dung đi theo tay
        const wpp = (2 * bv.dist * Math.tan(THREE.MathUtils.degToRad(BOARD_FOV / 2))) / Math.max(1, cv.clientHeight);
        bv.px -= (e.clientX - bv.x) * wpp; bv.py += (e.clientY - bv.y) * wpp; bv.x = e.clientX; bv.y = e.clientY; return;
      }
      if (lv.drag) { lv.yaw = clamp(lv.yaw + (e.clientX - lv.x) * 0.0045, -0.95, 0.95); lv.pitch = clamp(lv.pitch + (e.clientY - lv.y) * 0.0035, -0.75, 0.25); lv.x = e.clientX; lv.y = e.clientY; return; }
      if (mode === 'all' && live.current.onPickSeat && e.buttons === 0) cv.style.cursor = pickAt(e) >= 0 ? 'pointer' : 'default'; if (!look.drag) return; look.yaw += (e.clientX - look.x) * 0.0045; look.pitch += (e.clientY - look.y) * 0.0035; look.x = e.clientX; look.y = e.clientY; look.pitch = Math.max(-0.9, Math.min(0.8, look.pitch)); };
    const up = (e: PointerEvent) => { if (mode === 'all' && live.current.onPickSeat && e.button === 0 && Math.hypot(e.clientX - click.x, e.clientY - click.y) < 6) { const sl = pickAt(e); if (sl >= 0) { live.current.onPickSeat(sl); const ms = live.current.seats.find((x) => x.me), mr = ms && rigs.get(ms.userId), d = seatSlots[sl]; if (mr && d) { mr.walk = { x: d.x, z: d.z + 0.78, ry: Math.PI, moving: 0 }; place(mr); live.current.onMove?.(d.x, d.z + 0.78, Math.PI); } } } look.drag = false; bv.drag = false; lv.drag = false; cv.style.cursor = live.current.firstPerson || live.current.camView === 'lecturer' ? 'grab' : live.current.camView === 'board' && bv.zoom > 1.01 ? 'grab' : 'default'; try { cv.releasePointerCapture(e.pointerId); } catch { /* đã nhả */ } };
    const wheel = (e: WheelEvent) => {
      const cvw = live.current.camView;
      if (cvw === 'board') { e.preventDefault(); bv.zoom = clamp(bv.zoom * Math.exp(-e.deltaY * 0.0015), 1, 3); cv.style.cursor = bv.zoom > 1.01 ? 'grab' : 'default'; return; }
      if (cvw === 'lecturer') { e.preventDefault(); lv.fov = clamp(lv.fov + e.deltaY * 0.03, 35, 75); return; }
      if (!live.current.firstPerson) return; e.preventDefault(); look.fov = Math.max(28, Math.min(75, look.fov + e.deltaY * 0.03)); };
    const dbl = () => { if (live.current.camView === 'board') { bv.zoom = 1; bv.px = 0; bv.py = 0; cv.style.cursor = 'default'; } };
    cv.addEventListener('dblclick', dbl);
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', wheel, { passive: false });
    let wasFp: boolean | null = null; let mode = '';
    // tay của mình ở góc nhìn thứ nhất gắn vào camera nên quay theo hướng nhìn
    const holder = new THREE.Group(); holder.rotation.y = Math.PI; camera.add(holder); scene.add(camera);
    // Trò vui: ném cục tẩy
    const flying: { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t0: number; toId: string; hit: boolean; end: number }[] = [];
    let lastThrow = live.current.throwEvent?.n ?? 0;
    const eraserGeo = new THREE.BoxGeometry(0.14, 0.06, 0.08);
    const eraserMat = mat('#f4f1ea'), eraserBand = mat('#3b86d8');
    const spawnEraser = (fromId: string, toId: string, now: number) => {
      const a = rigs.get(fromId), b = rigs.get(toId); if (!a || !b) return;
      const sc = live.current.avatarScale;
      const from = a.base.clone(); from.y += (a.standing ? 0.95 : 0.95) * sc;
      const to = b.base.clone(); to.y += 1.1 * sc;
      const mesh = new THREE.Mesh(eraserGeo, eraserMat); const band = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.062, 0.03), eraserBand); mesh.add(band); mesh.castShadow = true; mesh.position.copy(from); scene.add(mesh);
      a.throwAt = now; flying.push({ mesh, from, to, t0: now, toId, hit: false, end: 0 });
    };

    // Giảng viên đi lại bằng W A S D (theo hướng camera); người khác thấy qua WebSocket
    const keys = new Map<string, number>(); // mã phím -> lần nhận keydown gần nhất; phím giữ thì keydown lặp liên tục
    const typing = () => { const a = document.activeElement as HTMLElement | null; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable); };
    let sitToggle = false;
    const kd = (e: KeyboardEvent) => { if (typing()) { keys.clear(); return; } if (e.ctrlKey || e.metaKey || e.altKey) { keys.clear(); return; } if (e.code === 'KeyG' && !e.repeat) { // G: hiện lại con trỏ chuột (bấm lần nữa để khóa lại)
        const p = live.current;
        if (locked()) document.exitPointerLock();
        else if (p.firstPerson || p.thirdPerson) { try { const r = cv.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => undefined); } catch { /* bỏ qua */ } }
        return;
      }
      if (e.code === 'KeyE' && !e.repeat) { sitToggle = true; return; }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) { keys.set(e.code, performance.now()); e.preventDefault(); } };
    const ku = (e: KeyboardEvent) => { keys.delete(e.code); };
    const clearKeys = () => keys.clear();
    document.addEventListener('focusout', clearKeys); document.addEventListener('contextmenu', clearKeys);
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', clearKeys); document.addEventListener('visibilitychange', clearKeys);
    const blocked = (x: number, z: number) => {
      if (x < -W / 2 + 0.5 || x > W / 2 - 0.5 || z < BZ + 0.45 || z > ZF - 0.5) return true;
      if (x > -4.35 && x < -1.65 && z > BZ + 0.85 && z < BZ + 1.75) return true; // bàn giảng viên (phía sau bàn đi được để tới ghế)
      if (Math.abs(x - 3.4) < 0.6 && Math.abs(z - (BZ + 1.25)) < 0.5) return true; // bục giảng
      for (const rz of ROWZ) if (Math.abs(x) < 4.25 && Math.abs(z - rz) < 0.33) return true; // bàn dài từng dãy: đi vòng qua lối hai bên hoặc giữa các dãy
      return false;
    };
    let lastT = 0, lastSend = 0, dirty = false;
    const walkStep = (t: number) => {
      const dt = Math.min(0.05, t - lastT); lastT = t;
      for (const [id, rig] of rigs) {
        if (rig.me) {
          const nowMs = performance.now();
          const held = (c: string) => { const at = keys.get(c); if (at === undefined) return false; if (nowMs - at > 1300) { keys.delete(c); return false; } return true; }; // quá 1,3 giây không còn keydown lặp = đã nhả mà không báo (tránh kẹt hướng)
          if (sitToggle && rig.standing) {
            sitToggle = false;
            const w0 = rig.walk ?? { x: rig.base.x, z: rig.base.z, ry: -0.35, moving: 0 };
            if (seated(w0.x, w0.z)) { w0.x = CX + 0.55; w0.ry = 0; w0.moving = 0; rig.walk = w0; dirty = true; }
            else if (Math.hypot(w0.x - CX, w0.z - CZ) < 1.8) { w0.x = CX; w0.z = CZ; w0.ry = 0; w0.moving = 0; rig.walk = w0; dirty = true; }
            place(rig);
            if (rig.walk) { live.current.onMove?.(rig.walk.x, rig.walk.z, rig.walk.ry); lastSend = t; dirty = false; }
          }
          const f = (held('KeyW') ? 1 : 0) - (held('KeyS') ? 1 : 0), r = (held('KeyD') ? 1 : 0) - (held('KeyA') ? 1 : 0);
          if ((f || r) && rig.standing) { // chỉ giảng viên đi lại; học viên chỉ đổi ghế giữa các hàng
            const dir = new THREE.Vector3(); camera.getWorldDirection(dir); dir.y = 0; if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1); dir.normalize();
            const mx = dir.x * f - dir.z * r, mz = dir.z * f + dir.x * r, len = Math.hypot(mx, mz) || 1;
            const vx = (mx / len) * 2.2 * dt, vz = (mz / len) * 2.2 * dt;
            const w = rig.walk ?? { x: rig.base.x, z: rig.base.z, ry: -0.35, moving: 0 };
            if (!blocked(w.x + vx, w.z)) w.x += vx;
            if (!blocked(w.x, w.z + vz)) w.z += vz;
            w.ry = Math.atan2(vx, vz); w.moving = t; rig.walk = w; dirty = true; place(rig);
          }
          if (rig.walk && ((dirty && t - lastSend > 0.1) || t - lastSend > 2)) { live.current.onMove?.(rig.walk.x, rig.walk.z, rig.walk.ry); lastSend = t; dirty = false; }
        } else {
          const rp = live.current.posRef?.current[id];
          if (rp && Date.now() - rp.at < 15000) {
            const w = rig.walk ?? { x: rp.x, z: rp.z, ry: rp.ry, moving: 0 };
            if (Math.hypot(rp.x - w.x, rp.z - w.z) > 0.01) w.moving = t;
            w.x += (rp.x - w.x) * 0.25; w.z += (rp.z - w.z) * 0.25; w.ry = rp.ry; rig.walk = w; place(rig);
          }
        }
      }
      sitToggle = false; // phím E chỉ có hiệu lực ở khung hình kế tiếp, tránh dồn lại cho người không phải giảng viên
    };

    let raf = 0; const t0 = performance.now(); let prevSit = true;
    // Đổi góc nhìn thì camera bay mượt từ chỗ cũ sang chỗ mới (~0,55 giây) thay vì nhảy cụt.
    const shown = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov };
    let tw: { t0: number; pos: THREE.Vector3; quat: THREE.Quaternion; fov: number; endPos: THREE.Vector3; endQuat: THREE.Quaternion; endFov: number; orbit: boolean } | null = null;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const t = (performance.now() - t0) / 1000;
      walkStep(t);
      { const under = camera.position.y < H - 0.1; for (const l of lamps) l.visible = under; } // nhìn từ trên xuống thì ẩn đèn trần cho khỏi che
      { const show = mode === 'all' && !!live.current.onPickSeat && live.current.showAvatars; for (const mk of markers) mk.visible = show && !occ.has(mk.userData.slot as number); }
      for (const [rid, rig] of rigs) {
        const sp = rig.speaking;
        rig.mouth.scale.y = sp ? 0.5 + Math.abs(Math.sin(t * 14)) * 1.2 : 0.6;
        if (t > rig.blinkAt) { const k = (t - rig.blinkAt) / 0.14; const sy = k < 1 ? Math.max(0.08, Math.abs(1 - k * 2)) : 1; for (const e of rig.eyes) e.scale.y = sy; if (k >= 1) { rig.blinkAt = t + 2.5 + ((hash(String(Math.floor(t))) % 30) / 10); for (const e of rig.eyes) e.scale.y = 1; } }
        const ru = rig.armR.userData.ruler as THREE.Object3D | undefined; if (ru) ru.scale.setScalar(rig.fpMe ? 0.25 : 1); // góc nhìn thứ nhất: thước nhỏ lại để khỏi che màn hình
        const legs = rig.group.userData.legs as THREE.Object3D[] | undefined; if (legs) { for (const l of legs) l.visible = !rig.sitting; } // ngồi thì giấu chân
        rig.body.position.y = sp ? Math.abs(Math.sin(t * 9)) * 0.03 : Math.sin(t * 1.6 + rig.base.x) * 0.006;
        const ph = rig.base.x * 1.7 + rig.base.z;
        const g = rig.me ? live.current.myGesture ?? 'none' : live.current.gestures?.[rid] ?? 'none';
        const amp = sp ? 2 : 1;
        let lx: number, lz: number, rx: number, rz: number;
        if (rig.standing || !rig.sitting) {
          lx = Math.sin(t * 1.5 + ph) * 0.15 * amp; lz = -0.15 + Math.sin(t * 1.2 + ph) * 0.1 * amp;
          rx = -1.15 + Math.sin(t * 1.1) * 0.18 * amp; rz = 0.35 + Math.sin(t * 1.7) * 0.5 * amp; // tay phải quơ qua quơ lại chỉ lên bảng
        } else {
          lx = -1.05 + Math.sin(t * 1.3 + ph) * 0.05 * amp; lz = -0.12 + Math.sin(t * 0.9 + ph) * 0.04 * amp;
          rx = -1.05 + Math.sin(t * 1.1 + ph) * 0.05 * amp; rz = 0.12 + Math.sin(t * 0.8 + ph) * 0.04 * amp;
          if (sp) { rx += Math.sin(t * 5) * 0.12; lx += Math.sin(t * 4.3) * 0.12; }
        }
        if (g === 'raise') { rx = -2.9; rz = 0.4; }
        if (g === 'wave') { rx = -2.8; rz = 0.45 + Math.sin(t * 10) * 0.4; }
        if (g === 'hit') { rx = -1.5 + Math.sin(t * 13) * 1.2; rz = 0.1; } // vụt thước: vung tay lên xuống liên tục
        // góc nhìn thứ nhất: đưa tay lên trước mặt để thấy tay mình cử động
        if (rig.fpMe) {
          if (g === 'none') { rx = -1.45 + Math.sin(t * 1.3) * 0.08 * amp; lx = -1.45 + Math.sin(t * 1.1 + 1) * 0.08 * amp; }
          else if (g === 'hit') { rx = -1.5 + Math.sin(t * 13) * 1.1; rz = 0; }
          else { rx = g === 'raise' ? -2.75 : -2.6; rz = g === 'wave' ? Math.sin(t * 10) * 0.45 : 0; } // tay giơ lên ở mép phải, không che màn hình
        }
        const mv = !!rig.walk && t - rig.walk.moving < 0.25;
        if (mv) { rig.body.position.y = Math.abs(Math.sin(t * 10)) * 0.04; if (g === 'none') { lx = Math.sin(t * 10) * 0.7; rx = -Math.sin(t * 10) * 0.7; lz = -0.15; rz = 0.15; } }
        if (rig.throwAt !== undefined && t - rig.throwAt < 0.45) { const q = (t - rig.throwAt) / 0.45; rx = -2.7 + q * 2.1; rz = 0.15; }
        if (rig.bonkAt !== undefined && t - rig.bonkAt < 0.6) { const q = (t - rig.bonkAt) / 0.6; rig.body.rotation.z = Math.sin(q * 26) * 0.22 * (1 - q); } else rig.body.rotation.z = 0;
        for (const a of [rig.armL, rig.armR]) { const sx = a.userData.sx as number; const want: THREE.Object3D = rig.fpMe ? holder : rig.group; if (a.parent !== want) want.add(a);
          if (rig.fpMe) { const up = a === rig.armR && g !== 'none'; a.scale.setScalar(up ? 0.75 : 0.9); a.position.set(up ? -0.42 : -sx * 0.22, up ? -0.32 : -0.1, up ? 0.45 : 0.15); } else { a.scale.setScalar(1); a.position.set(sx * 0.25, 0.78, 0.04); if (a === rig.armR && g !== 'none') { a.scale.y = 2.2; a.position.set(0.3, 0.95, 0.04); } } } // giơ tay thì tay dài ra để thò lên khỏi cái đầu to
        rig.armL.rotation.x += (lx - rig.armL.rotation.x) * 0.2; rig.armL.rotation.z += (lz - rig.armL.rotation.z) * 0.2;
        rig.armR.rotation.x += (rx - rig.armR.rotation.x) * 0.25; rig.armR.rotation.z += (rz - rig.armR.rotation.z) * 0.25;
        if (rig.ring.visible) rig.ring.scale.setScalar(1 + Math.sin(t * 8) * 0.08);
      }
      const ev = live.current.throwEvent;
      if (ev && ev.n !== lastThrow) { lastThrow = ev.n; spawnEraser(ev.from, ev.to, t); }
      for (let i = flying.length - 1; i >= 0; i--) {
        const f = flying[i]; const k = (t - f.t0) / 0.8;
        if (k < 1) { f.mesh.position.lerpVectors(f.from, f.to, k); f.mesh.position.y += Math.sin(k * Math.PI) * 0.8; f.mesh.rotation.set(t * 14, t * 11, t * 7); }
        else {
          if (!f.hit) { f.hit = true; f.end = t + 2.5; const r = rigs.get(f.toId); if (r) r.bonkAt = t; }
          f.mesh.position.y = Math.max(0.03, f.mesh.position.y - 0.06); f.mesh.position.x += (f.to.x - f.mesh.position.x) * 0.02;
          if (t > f.end) { scene.remove(f.mesh); flying.splice(i, 1); }
        }
      }
      hand.rotation.z = -t * 0.1;
      const fp = live.current.firstPerson; const meSeat = live.current.seats.find((x) => x.me); const meRig = meSeat ? rigs.get(meSeat.userId) : undefined;
      const prevMode = mode; const camView = live.current.camView;
      if (camView === 'board') {
        // CẬN BẢNG: nhìn thẳng vào màn chiếu, khoảng cách vừa đủ cho bảng khít khung hình (không lùi quá xa để bàn ghế không che)
        if (mode !== 'board') { bv.zoom = 1; bv.px = 0; bv.py = 0; controls.enabled = false; cv.style.cursor = 'default'; }
        if (camera.fov !== BOARD_FOV) { camera.fov = BOARD_FOV; camera.updateProjectionMatrix(); }
        const th = Math.tan(THREE.MathUtils.degToRad(BOARD_FOV / 2));
        const fit = Math.min(BOARD_MAX, Math.max(BOARD.h / 2 / th, BOARD.w / 2 / (th * camera.aspect)) * 1.2); // chừa lề cho thanh nút trên/dưới khung
        bv.dist = fit / bv.zoom;
        const mx = Math.max(0, BOARD.w / 2 - bv.dist * th * camera.aspect), my = Math.max(0, BOARD.h / 2 - bv.dist * th); // chỉ dời được khi bảng lớn hơn khung
        bv.px = clamp(bv.px, -mx, mx); bv.py = clamp(bv.py, -my, my);
        const lift = bv.dist * th * 0.07; // hạ camera một chút cho bảng nhích lên: phía dưới khung có hàng nút góc nhìn và dòng gợi ý
        camera.position.set(BOARD.x + bv.px, BOARD.y + bv.py - lift, BOARD.z + bv.dist); camera.rotation.set(0, 0, 0);
        wasFp = null; mode = 'board';
      } else if (camView === 'lecturer') {
        // GÓC GIẢNG VIÊN: đứng giữa bục giảng, nhìn xuống các dãy bàn; kéo để nhìn quanh (giới hạn, không quay ra sau)
        if (mode !== 'lecturer') { lv.yaw = 0; lv.pitch = -0.22; lv.fov = 62; controls.enabled = false; cv.style.cursor = 'grab'; }
        camera.position.copy(LECT); camera.rotation.order = 'YXZ'; camera.rotation.set(lv.pitch, Math.PI + lv.yaw, 0);
        if (camera.fov !== lv.fov) { camera.fov = lv.fov; camera.updateProjectionMatrix(); }
        wasFp = null; mode = 'lecturer';
      } else if (fp && meRig) {
        if (wasFp !== true) { look.yaw = 0; look.pitch = -0.08; cv.style.cursor = 'grab'; }
        controls.enabled = false;
        const eye = meRig.base.clone(); eye.y += 1.13 * live.current.avatarScale; eye.z += meRig.sitting && !meRig.standing ? -0.02 : 0;
        if (!meRig.standing) { if (prevSit && !meRig.sitting && meRig.slotPos) look.yaw += Math.atan2(meRig.slotPos.x, meRig.slotPos.z + 4.9); else if (!prevSit && meRig.sitting) look.yaw = 0; prevSit = meRig.sitting; } // đứng dậy thì giữ nguyên hướng nhìn đang có
        camera.position.copy(eye); camera.rotation.order = 'YXZ';
        camera.rotation.y = (meRig.standing ? Math.PI - 0.35 : meRig.sitting ? Math.atan2(meRig.base.x, meRig.base.z + 4.9) : 0) + look.yaw; camera.rotation.x = look.pitch; camera.rotation.z = 0;
        if (camera.fov !== look.fov) { camera.fov = look.fov; camera.updateProjectionMatrix(); }
        wasFp = true; mode = 'fp';
      } else if (live.current.thirdPerson && meRig) {
        // góc nhìn thứ ba: camera bay quanh nhân vật của mình, luôn nằm trong phòng
        const b = meRig.base; const head = new THREE.Vector3(b.x, b.y + 1.0 * live.current.avatarScale, b.z);
        if (mode !== 'tp') {
          camera.fov = 48; camera.updateProjectionMatrix(); camera.rotation.set(0, 0, 0); camera.position.set(b.x, 2.0, b.z + 2.8);
          controls.target.copy(head); controls.minDistance = 1.3; controls.maxDistance = 4.5; controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.6;
          controls.minAzimuthAngle = -Infinity; controls.maxAzimuthAngle = Infinity; cv.style.cursor = 'default';
        }
        controls.target.lerp(head, 0.25); controls.enabled = true; controls.update();
        camera.position.set(Math.max(-W / 2 + 0.3, Math.min(W / 2 - 0.3, camera.position.x)), Math.max(0.4, Math.min(H - 0.2, camera.position.y)), Math.max(BZ + 0.4, Math.min(ZF - 0.3, camera.position.z)));
        wasFp = false; mode = 'tp';
      } else {
        if (mode !== 'all') { controls.minDistance = 3.5; controls.maxDistance = 20; controls.minPolarAngle = 0.55; controls.maxPolarAngle = 1.5; controls.minAzimuthAngle = -1.0; controls.maxAzimuthAngle = 1.0; mode = 'all'; }
        if (wasFp !== false) { camera.fov = 58; camera.updateProjectionMatrix(); camera.position.set(0, 9.5, 19); camera.rotation.set(0, 0, 0); controls.target.set(0, 0.3, 6.6); cv.style.cursor = 'default'; }
        controls.enabled = true; controls.update(); wasFp = false;
      }
      // bay mượt khi vừa đổi góc nhìn: trộn từ khung hình đang hiện sang vị trí mới
      if (prevMode && mode !== prevMode) tw = { t0: performance.now(), pos: shown.pos.clone(), quat: shown.quat.clone(), fov: shown.fov, endPos: camera.position.clone(), endQuat: camera.quaternion.clone(), endFov: camera.fov, orbit: mode === 'all' || mode === 'tp' };
      if (tw) {
        const k = Math.min(1, (performance.now() - tw.t0) / 550), e = k * k * (3 - 2 * k);
        const ep = tw.orbit ? tw.endPos : camera.position.clone(), eq = tw.orbit ? tw.endQuat : camera.quaternion.clone(); // góc xoay quanh (orbit) lấy vị trí đích lúc vào chế độ
        camera.position.lerpVectors(tw.pos, ep, e); camera.quaternion.slerpQuaternions(tw.quat, eq, e);
        const f = tw.fov + (tw.endFov - tw.fov) * e; if (camera.fov !== f) { camera.fov = f; camera.updateProjectionMatrix(); }
        if (k >= 1) tw = null;
      }
      shown.pos.copy(camera.position); shown.quat.copy(camera.quaternion); shown.fov = camera.fov;
      // ẩn nhân vật đứng chắn camera: Cận bảng ẩn người ở giữa camera và bảng; Góc giảng viên ẩn người đứng trên bục cạnh camera
      // (đang đứng ở chỗ giảng viên thì không thấy chính giảng viên chắn ngay bên cạnh; học viên ngồi dưới lớp vẫn hiện)
      for (const rig of rigs.values()) {
        const vis = rig.group.userData.vis !== false;
        const block = mode === 'board' ? rig.base.z < camera.position.z - 0.3 : mode === 'lecturer' ? rig.base.z < LECT.z + 1.4 : false;
        rig.group.visible = vis && !block;
      }
      // camera lỗi vị trí (NaN) thì đặt lại, tránh khung chỉ còn màu nền
      if (!Number.isFinite(camera.position.x + camera.position.y + camera.position.z + camera.rotation.x + camera.rotation.y) || !Number.isFinite(controls.target.x + controls.target.y + controls.target.z)) {
        camera.position.set(0, 9.5, 19); camera.rotation.set(0, 0, 0); controls.target.set(0, 0.3, 6.6); look.yaw = 0; look.pitch = -0.08; mode = ''; wasFp = null;
      }
      if (!document.hidden) renderer.render(scene, camera); // tab ẩn thì không vẽ
    };
    loop();

    return () => {
      document.removeEventListener('mousemove', lockMove); cv.removeEventListener('contextmenu', noMenu); if (locked()) document.exitPointerLock();
      cv.removeEventListener('dblclick', dbl); cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); cv.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', clearKeys); document.removeEventListener('visibilitychange', clearKeys); document.removeEventListener('focusout', clearKeys); document.removeEventListener('contextmenu', clearKeys);
      for (const f of flying) scene.remove(f.mesh);
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); api.current = null;
      for (const rig of rigs.values()) { if (rig.video) rig.video.srcObject = null; }
      scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); const mm = m.material as THREE.Material | THREE.Material[] | undefined; if (mm) (Array.isArray(mm) ? mm : [mm]).forEach((x) => { (x as THREE.MeshBasicMaterial).map?.dispose(); x.dispose(); }); });
      window.clearTimeout(lostTimer); renderer.domElement.removeEventListener('webglcontextlost', lost); renderer.domElement.removeEventListener('webglcontextrestored', restored);
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    };
  }, []);

  useEffect(() => { api.current?.sync(); });

  return <div ref={host} className="class3d" />;
}

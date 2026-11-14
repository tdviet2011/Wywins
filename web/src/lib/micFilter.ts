/** Lọc tiếng mic: cắt tiếng ù thấp và cổng hạ tiếng ồn nền khi không nói (mở/đóng mềm để không rè). */
export interface CleanMic { track: MediaStreamTrack; stop: () => void }

export const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: {
    channelCount: 1,
    echoCancellation: { ideal: true },
    noiseSuppression: { ideal: true },
    autoGainControl: { ideal: true },
  },
};

export function cleanMic(raw: MediaStream): CleanMic {
  const rawTrack = raw.getAudioTracks()[0];
  let cleanup = () => undefined as void;
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    // cùng tần số lấy mẫu với mic để không phải đổi mẫu (đổi mẫu dễ gây rè trên một số máy Windows)
    const rate = rawTrack.getSettings().sampleRate;
    let ctx: AudioContext;
    try { ctx = new Ctx({ latencyHint: 'interactive', ...(rate ? { sampleRate: rate } : {}) }); } catch { ctx = new Ctx({ latencyHint: 'interactive' }); }
    cleanup = () => { void ctx.close().catch(() => undefined); };
    void ctx.resume();
    const src = ctx.createMediaStreamSource(raw);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 120; hp.Q.value = 0.7;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7800;
    const gate = ctx.createGain(); gate.gain.value = 1;
    const an = ctx.createAnalyser(); an.fftSize = 1024;
    const dest = ctx.createMediaStreamDestination();
    src.connect(hp); hp.connect(lp); lp.connect(an); lp.connect(gate); gate.connect(dest); // bỏ bộ nén: trình duyệt đã tự cân âm lượng, nén thêm làm tiếng bị rè
    const buf = new Float32Array(an.fftSize);
    let floor = 0.004, holdUntil = 0;
    let timer = 0;
    cleanup = () => { clearInterval(timer); void ctx.close().catch(() => undefined); };
    timer = window.setInterval(() => {
      an.getFloatTimeDomainData(buf);
      let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      // mức ồn nền: giảm nhanh, tăng rất chậm, có trần để không nuốt tiếng nói nhỏ
      floor = rms < floor ? rms * 0.6 + floor * 0.4 : Math.min(0.008, floor + (rms - floor) * 0.002);
      floor = Math.max(0.0008, floor);
      const now = performance.now();
      if (rms > Math.max(0.01, floor * 2.2)) holdUntil = now + 450;
      const open = now < holdUntil;
      gate.gain.setTargetAtTime(open ? 1 : 0.12, ctx.currentTime, open ? 0.025 : 0.15); // mở/đóng mềm để không nghe tiếng lách tách
    }, 20);
    const track = dest.stream.getAudioTracks()[0];
    return { track, stop: () => { clearInterval(timer); rawTrack.stop(); void ctx.close().catch(() => undefined); } };
  } catch {
    cleanup(); // lỗi giữa chừng: đóng AudioContext đã tạo để khỏi rò rỉ
    return { track: rawTrack, stop: () => rawTrack.stop() };
  }
}

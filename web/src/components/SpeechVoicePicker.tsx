import { speechVoiceId, type useSpeech } from '@/lib/speech';

type VoiceControls = Pick<ReturnType<typeof useSpeech>, 'voices' | 'voiceURI' | 'pitch' | 'setVoiceURI' | 'setPitch'>;

export function SpeechVoicePicker({ speech, disabled = false }: { speech: VoiceControls; disabled?: boolean }) {
  const vietnamese = speech.voices.filter((voice) => /^vi/i.test(voice.lang));
  const other = speech.voices.filter((voice) => !/^vi/i.test(voice.lang));
  const options = (voices: SpeechSynthesisVoice[]) => voices.map((voice) => <option key={speechVoiceId(voice)} value={speechVoiceId(voice)}>{voice.name} · {voice.lang}</option>);
  return <div className="speech-voice-settings">
    <div className="speech-voice-picker">
      <label className="field">Giọng đọc<select className="select" aria-label="Giọng đọc" value={speech.voiceURI} disabled={disabled || !speech.voices.length} onChange={(e) => speech.setVoiceURI(e.target.value)}>
        <option value="">Tự động · ưu tiên tiếng Việt</option>
        {!!vietnamese.length && <optgroup label="Tiếng Việt">{options(vietnamese)}</optgroup>}
        {!!other.length && <optgroup label="Ngôn ngữ khác">{options(other)}</optgroup>}
      </select></label>
      <label className="field">Độ trầm cao<select className="select" aria-label="Độ trầm cao" value={speech.pitch} disabled={disabled} onChange={(e) => speech.setPitch(Number(e.target.value))}>
        <option value="0.8">Trầm hơn</option><option value="1">Bình thường</option><option value="1.2">Cao hơn</option>
      </select></label>
    </div>
    <p className="small muted mt-8">{vietnamese.length === 1 ? 'Thiết bị hiện chỉ có một giọng tiếng Việt. Bạn có thể đổi độ trầm cao hoặc cài thêm giọng trên thiết bị.' : 'Danh sách giọng tùy thiết bị và trình duyệt; lựa chọn được nhớ trên máy này.'}{other.length > 0 && ' Giọng ngôn ngữ khác có thể đọc tiếng Việt không chuẩn.'}</p>
  </div>;
}

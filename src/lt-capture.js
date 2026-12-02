/**
 * lt-capture.js — Bắt âm thanh của thẻ <video> (đang ở PiP) bằng video.captureStream() → AudioContext → AudioWorklet
 * → PCM s16le 16 kHz mono, khung 100 ms. Không cần quyền mới (spike S9: YouTube có tiếng cả khi tắt tiếng).
 *
 * AudioContext tạo trong cửa sổ chứa video (cửa sổ PiP vừa nhận cú bấm của người dùng → được phép phát tiếng).
 * Worklet nạp từ tài nguyên extension (web_accessible_resources); trang chặn nạp thì lùi về ScriptProcessor.
 * Không nối ra loa: video vẫn phát bình thường, chỉ lấy một bản sao luồng.
 *
 * YouTube dùng lại cùng một thẻ <video> khi sang video kế: track âm thanh của luồng đã bắt có thể kết thúc hoặc bị thay mà
 * luồng cũ không nhận tiếng nữa (đo trên YouTube thật: sang video kế, luồng đã lấy bắn `addtrack` với track LẠ, có 2 track và
 * có lúc im hẳn — nghi MediaStreamSource chọn nhầm track cũ; luồng lấy lại sau đó luôn có tiếng). Nguồn thu (captureStream + MediaStreamSource) vì
 * vậy được DỰNG LẠI (AudioContext giữ nguyên, không cần cú bấm mới) khi: track `ended` · luồng có `addtrack` track lạ · video đang
 * phát mà không có âm thanh (hoặc im tuyệt đối) quá LT_CAPTURE_STALL_MS.
 */

import { LT_CAPTURE_STALL_MS } from './lt-config.js';
import { ltVideoPlaying } from './lt-gate.js';
import { createLtPcmConverter } from './lt-pcm.js';

const CAPTURE_WORKLET_FILE = 'src/lt-worklet.js';
const CAPTURE_PROCESSOR = 'pb-lt-capture';
const AUDIO_TRACK_WAIT_MS = 2000;
const SCRIPT_BUFFER = 4096;
const REBUILD_DELAY_MS = 300; // gom nhiều sự kiện (ended + addtrack…) thành một lần dựng lại
const WATCHDOG_MS = 1000;

export class LtCaptureError extends Error {
  constructor(code) {
    super(code);
    this.code = code; // no_capture · no_audio · context_blocked
  }
}

/** Chờ luồng có track âm thanh (tối đa AUDIO_TRACK_WAIT_MS). */
function waitForAudioTrack(stream) {
  return new Promise((resolve) => {
    if (stream.getAudioTracks().length) return resolve(true);
    const done = (ok) => { clearTimeout(timer); stream.removeEventListener('addtrack', onAdd); resolve(ok); };
    const onAdd = () => { if (stream.getAudioTracks().length) done(true); };
    const timer = setTimeout(() => done(false), AUDIO_TRACK_WAIT_MS);
    stream.addEventListener('addtrack', onAdd);
  });
}

function stopStream(stream) {
  try { stream.getTracks().forEach((t) => t.stop()); } catch { /* đã dừng */ }
}

async function createWorkletNode(ctx, view, sink, onChannels) {
  await ctx.audioWorklet.addModule(chrome.runtime.getURL(CAPTURE_WORKLET_FILE));
  const node = new view.AudioWorkletNode(ctx, CAPTURE_PROCESSOR);
  node.port.onmessage = (ev) => onChannels(ev.data);
  node.connect(sink);
  return node;
}

function createScriptNode(ctx, sink, onChannels) {
  const node = ctx.createScriptProcessor(SCRIPT_BUFFER, 2, 1);
  node.onaudioprocess = (ev) => {
    const channels = [];
    for (let c = 0; c < ev.inputBuffer.numberOfChannels; c++) channels.push(new Float32Array(ev.inputBuffer.getChannelData(c)));
    onChannels(channels);
  };
  node.connect(sink);
  return node;
}

/** Có mẫu khác 0 không (nguồn chết / track đã kết thúc cho ra im tuyệt đối). */
function hasSound(channels) {
  for (const ch of channels) for (let i = 0; i < ch.length; i++) if (ch[i] !== 0) return true;
  return false;
}

/**
 * Bắt đầu thu. `onFrame(Uint8Array)` nhận từng khung 3200 byte (100 ms).
 * @param {{ stallMs?: number, rebuildDelayMs?: number, watchdogMs?: number }} [opts] chỉ để test chỉnh thời gian
 * @returns {Promise<{ stop: () => void, mode: 'worklet'|'script' }>}
 * @throws {LtCaptureError}
 */
export async function startLtCapture(video, onFrame, opts = {}) {
  const { stallMs = LT_CAPTURE_STALL_MS, rebuildDelayMs = REBUILD_DELAY_MS, watchdogMs = WATCHDOG_MS } = opts;
  if (typeof video.captureStream !== 'function') throw new LtCaptureError('no_capture');
  const view = (video.ownerDocument && video.ownerDocument.defaultView) || window;
  let first;
  try { first = video.captureStream(); } catch { throw new LtCaptureError('no_capture'); }
  if (!(await waitForAudioTrack(first))) { stopStream(first); throw new LtCaptureError('no_audio'); }

  const ctx = new view.AudioContext();
  try { await ctx.resume(); } catch { /* kiểm trạng thái ngay dưới */ }
  if (ctx.state !== 'running') {
    stopStream(first);
    void ctx.close();
    throw new LtCaptureError('context_blocked');
  }
  const converter = createLtPcmConverter(ctx.sampleRate);
  let stopped = false;
  let lastSoundAt = Date.now();
  const onChannels = (channels) => {
    if (stopped) return;
    if (hasSound(channels)) lastSoundAt = Date.now();
    converter.push(channels).forEach(onFrame);
  };
  const sink = ctx.createGain();
  sink.gain.value = 0; // kéo nút chạy nhưng không ra loa
  sink.connect(ctx.destination);

  let node;
  let mode = 'worklet';
  try {
    node = await createWorkletNode(ctx, view, sink, onChannels);
  } catch {
    mode = 'script';
    node = createScriptNode(ctx, sink, onChannels);
  }

  let current = null; // { stream, source, detach }
  let rebuildTimer = null;
  let rebuilding = false;
  let rebuilds = 0; // số lần đã dựng lại nguồn (quan sát được ở data-lt-rebuilds của nút, để đo trên trang thật)

  function release() {
    const cur = current;
    current = null;
    if (!cur) return;
    cur.detach();
    try { cur.source.disconnect(); } catch { /* đã gỡ */ }
    stopStream(cur.stream);
  }

  /** Gắn một luồng đã có track âm thanh làm nguồn; nghe track `ended` + luồng `addtrack` để dựng lại. */
  function attach(stream) {
    release();
    const source = ctx.createMediaStreamSource(new view.MediaStream(stream.getAudioTracks()));
    source.connect(node);
    const tracks = stream.getAudioTracks();
    const known = new Set(tracks);
    const onEnded = () => scheduleRebuild();
    // Mọi captureStream() mới bắn 2 `addtrack` NGAY khi tạo (đo trên YouTube thật, CfT 155): chỉ track LẠ mới là dấu hiệu video đổi.
    // Bỏ qua cũng nghĩa là tránh vòng lặp dựng lại vô tận (lần đo đầu: 43 lần dựng lại trong 16 s).
    const onAdd = () => { if (stream.getAudioTracks().some((t) => !known.has(t))) scheduleRebuild(); };
    stream.addEventListener('addtrack', onAdd);
    for (const t of tracks) t.addEventListener('ended', onEnded);
    current = {
      stream, source,
      detach() {
        stream.removeEventListener('addtrack', onAdd);
        for (const t of tracks) t.removeEventListener('ended', onEnded);
      },
    };
    lastSoundAt = Date.now();
  }

  async function rebuild() {
    if (stopped || rebuilding) return;
    rebuilding = true;
    try {
      const stream = video.captureStream();
      if (stopped) return stopStream(stream);
      if (await waitForAudioTrack(stream) && !stopped) { attach(stream); rebuilds++; }
      else stopStream(stream);
    } catch { /* thử lại ở lượt canh kế tiếp */ } finally { rebuilding = false; }
  }

  function scheduleRebuild(delay = rebuildDelayMs) {
    if (stopped || rebuildTimer) return;
    rebuildTimer = setTimeout(() => { rebuildTimer = null; void rebuild(); }, delay);
  }

  attach(first);
  const watchdog = setInterval(() => {
    if (stopped || !ltVideoPlaying(video) || Date.now() - lastSoundAt <= stallMs) return;
    lastSoundAt = Date.now(); // mỗi lượt dựng lại cách nhau ít nhất `stallMs`
    scheduleRebuild(0);
  }, watchdogMs);

  return {
    mode,
    get rebuilds() { return rebuilds; },
    /** Dựng lại nguồn thu ngay (vd hết quảng cáo YouTube), không đợi ngưỡng im lặng. */
    rebuildNow() { scheduleRebuild(0); },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(watchdog);
      clearTimeout(rebuildTimer);
      release(); // dừng cả track của luồng thu (không để video giữ luồng thừa)
      try { node.disconnect(); sink.disconnect(); } catch { /* đã gỡ */ }
      if (node.port) node.port.onmessage = null;
      if (node.onaudioprocess) node.onaudioprocess = null;
      void ctx.close().catch(() => {});
    },
  };
}

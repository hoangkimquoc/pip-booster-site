/**
 * lt-pcm.js — Đổi âm thanh của trình duyệt (Float32, nhiều kênh, tần số bất kỳ) sang PCM s16le 16 kHz mono,
 * cắt thành khung 100 ms (3200 byte). Hàm thuần, không đụng DOM → test Node được.
 */

import { LT_FRAME_SAMPLES, LT_SAMPLE_RATE } from './lt-config.js';

/** Trộn các kênh thành mono (trung bình). `channels`: mảng Float32Array cùng độ dài. */
export function ltDownmix(channels) {
  const n = channels.length;
  if (n === 0) return new Float32Array(0);
  if (n === 1) return channels[0];
  const len = channels[0].length;
  const out = new Float32Array(len);
  for (let c = 0; c < n; c++) {
    const ch = channels[c];
    for (let i = 0; i < len; i++) out[i] += ch[i];
  }
  for (let i = 0; i < len; i++) out[i] /= n;
  return out;
}

/** Float [-1, 1] → Int16 (kẹp, làm tròn). */
export function ltFloatToS16(input) {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const v = Math.max(-1, Math.min(1, input[i]));
    out[i] = Math.round(v < 0 ? v * 0x8000 : v * 0x7fff);
  }
  return out;
}

const FIR_PHASES = 256; // bảng nhân lọc theo pha lẻ: 256 pha đủ cho tần số vào bất kỳ (44,1 kHz, 22,05 kHz…)
const firCache = new Map();

/**
 * Lọc thông thấp FIR (sinc cửa sổ Blackman) cho bộ đổi tần số: cắt ở 0,8 x tần số Nyquist của đầu ra (6,4 kHz khi ra 16 kHz),
 * dải chuyển tới khoảng 7,8 kHz ⇒ nội dung trên 8 kHz (thứ sẽ gập vào dải tiếng nói nếu chỉ nội suy tuyến tính) bị suy giảm mạnh.
 * Mỗi pha chuẩn hoá tổng = 1 (độ lợi một chiều đúng 1).
 */
function firKernel(step) {
  const hit = firCache.get(step);
  if (hit) return hit;
  const scale = Math.max(1, step);
  const half = Math.ceil(16 * scale);
  const taps = 2 * half + 1;
  const cutoff = 0.4 / scale; // chu kỳ / mẫu đầu vào
  const H = half + 1;
  const table = new Float32Array(FIR_PHASES * taps);
  for (let p = 0; p < FIR_PHASES; p++) {
    let sum = 0;
    for (let k = 0; k < taps; k++) {
      const t = k - half - p / FIR_PHASES;
      const x = 2 * Math.PI * cutoff * t;
      const sinc = x === 0 ? 1 : Math.sin(x) / x;
      const w = 0.42 + 0.5 * Math.cos((Math.PI * t) / H) + 0.08 * Math.cos((2 * Math.PI * t) / H);
      const v = 2 * cutoff * sinc * w;
      table[p * taps + k] = v;
      sum += v;
    }
    for (let k = 0; k < taps; k++) table[p * taps + k] /= sum;
  }
  const kernel = { half, taps, table };
  firCache.set(step, kernel);
  return kernel;
}

/** Đổi tần số có lọc thông thấp (FIR), giữ trạng thái giữa các lần gọi (không lệch pha ở ranh giới khối). Trễ nhóm = half mẫu vào (3 ms ở 48 kHz). */
export class LtResampler {
  constructor(inRate, outRate = LT_SAMPLE_RATE) {
    this.step = inRate / outRate;
    this.kernel = this.step === 1 ? null : firKernel(this.step);
    this.buf = new Float32Array(this.kernel ? this.kernel.half : 0); // lịch sử im lặng trước mẫu đầu tiên
    this.pos = this.buf.length;
  }

  push(input) {
    const k = this.kernel;
    if (!k) return input;
    const merged = new Float32Array(this.buf.length + input.length);
    merged.set(this.buf, 0);
    merged.set(input, this.buf.length);
    const { half, taps, table } = k;
    const out = new Float32Array(Math.max(0, Math.ceil((merged.length - half - this.pos) / this.step) + 1));
    let n = 0;
    while (Math.floor(this.pos) + half < merged.length) {
      let base = Math.floor(this.pos);
      let phase = Math.round((this.pos - base) * FIR_PHASES);
      if (phase === FIR_PHASES) { phase = 0; base += 1; if (base + half >= merged.length) break; }
      const row = phase * taps;
      const start = base - half;
      let acc = 0;
      for (let i = 0; i < taps; i++) acc += table[row + i] * merged[start + i];
      out[n++] = acc;
      this.pos += this.step;
    }
    const drop = Math.max(0, Math.min(Math.floor(this.pos) - half, merged.length));
    this.buf = merged.slice(drop);
    this.pos -= drop;
    return out.subarray(0, n);
  }
}

/** Gom mẫu Int16 thành khung byte little-endian đúng LT_FRAME_SAMPLES mẫu. */
export class LtFrameChunker {
  constructor(frameSamples = LT_FRAME_SAMPLES) {
    this.size = frameSamples;
    this.acc = new Int16Array(frameSamples);
    this.filled = 0;
  }

  push(samples) {
    const frames = [];
    let i = 0;
    while (i < samples.length) {
      const take = Math.min(this.size - this.filled, samples.length - i);
      this.acc.set(samples.subarray(i, i + take), this.filled);
      this.filled += take;
      i += take;
      if (this.filled === this.size) {
        frames.push(ltS16ToBytes(this.acc));
        this.filled = 0;
      }
    }
    return frames;
  }
}

/** Int16Array → Uint8Array little-endian (độc lập thứ tự byte của máy). */
export function ltS16ToBytes(samples) {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) view.setInt16(i * 2, samples[i], true);
  return bytes;
}

/**
 * Bộ đổi hoàn chỉnh: `push(channels)` nhận khối Float32 từng kênh ở tần số `inRate`,
 * trả mảng khung 3200 byte đã sẵn sàng gửi.
 */
export function createLtPcmConverter(inRate) {
  const resampler = new LtResampler(inRate);
  const chunker = new LtFrameChunker();
  return {
    push(channels) {
      const mono = resampler.push(ltDownmix(channels));
      return chunker.push(ltFloatToS16(mono));
    },
  };
}

/** Byte ↔ base64 (cổng chrome.runtime chỉ chuyển JSON). Khối nhỏ nên String.fromCharCode đủ nhanh. */
export function ltBytesToBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

/** Base64 → byte; chuỗi hỏng (không phải base64 hợp lệ) trả null — khung đó bị bỏ, không làm sập service worker. */
export function ltBase64ToBytes(b64) {
  let s;
  try { s = atob(b64); } catch { return null; }
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

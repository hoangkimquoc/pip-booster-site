/**
 * toolbar-volume-control.js — Nút tắt/bật tiếng + slider âm lượng của toolbar PiP/Cinema.
 *
 * Nhớ mức người dùng đã chỉnh trong trang: feed dọc (Reels, TikTok, Threads…) mỗi bài là một
 * thẻ <video> MỚI với âm lượng mặc định của trang → khi sang bài kế, áp lại mức đã chỉnh
 * (lúc dựng toolbar + lần `playing` đầu, vì trang hay tự đặt lại âm lượng khi video bắt đầu phát).
 * Tiền tố vc / VC_ cho tên top-level (bundle IIFE).
 */

import { icons } from './icons.js';
import { t } from './i18n.js';
import { makeBtn } from './toolbar-dom-helpers.js';

const VC_UNMUTE_DEFAULT_VOLUME = 0.5;

/** Mức người dùng chỉnh gần nhất trong trang: { volume, muted } hoặc null (chưa chỉnh → để trang quyết). */
let vcRemembered = null;

function vcApply(video) {
  if (!vcRemembered) return;
  if (video.volume !== vcRemembered.volume) video.volume = vcRemembered.volume;
  if (video.muted !== vcRemembered.muted) video.muted = vcRemembered.muted;
}

/** Nút tắt/bật tiếng + slider âm lượng. */
export function buildVolumeControl(doc, video, listen) {
  const wrap = doc.createElement('div');
  wrap.className = 'vol-wrap';
  const btn = makeBtn(doc, video.muted ? icons.speakerSlash() : icons.speakerHigh(), t('volume'));
  const slider = doc.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '1';
  slider.step = '0.05';
  slider.className = 'vol-slider';

  const sync = () => {
    const silent = video.muted || video.volume === 0;
    btn.innerHTML = silent ? icons.speakerSlash() : icons.speakerHigh();
    slider.value = String(video.muted ? 0 : video.volume);
  };
  const remember = () => { vcRemembered = { volume: video.volume, muted: video.muted }; };

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    video.muted = !video.muted;
    if (!video.muted && video.volume === 0) video.volume = VC_UNMUTE_DEFAULT_VOLUME;
    remember();
    sync();
  });
  slider.addEventListener('input', () => {
    const v = parseFloat(slider.value);
    video.volume = v;
    video.muted = v === 0;
    remember();
    sync();
  });
  listen(video, 'volumechange', sync);

  vcApply(video);
  listen(video, 'playing', () => vcApply(video), { once: true });
  sync();

  wrap.append(btn, slider);
  return wrap;
}

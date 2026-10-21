/**
 * page-pause-guard.js — Chống trang chính tự pause video khi video đang ở PiP / Cinema.
 *
 * Trên Threads / X, khi user cuộn trang chính, IntersectionObserver của trang gọi
 * video.pause() vì khung gốc đã rời viewport → video trong PiP bị đứng hình.
 * Guard nghe sự kiện pause trên video và tự play() lại khi xác định pause do trang
 * cuộn / đổi visibility (không phải do user bấm pause hay phím media).
 */

import { platformSupports } from './platform.js';

const PPG_USER_PAUSE_MS = 1000;
const PPG_ACTIVITY_MS = 2000;
const PPG_WINDOW_MS = 10000;
const PPG_MAX_RESUMES = 3;

const ppgUserPauseMap = new WeakMap();

/** Ghi thời điểm user chủ động bấm pause (toolbar / chạm vào video). */
export function markUserPause(video) {
  if (video && typeof video === 'object') {
    ppgUserPauseMap.set(video, Date.now());
  }
}

/**
 * Bật bảo vệ chống trang tự pause cho `video`.
 * @param {HTMLVideoElement} video
 * @returns {() => void} hàm huỷ (gỡ toàn bộ listener)
 */
export function guardPagePause(video) {
  if (!video || typeof video.addEventListener !== 'function') return () => {};

  let disposed = false;
  let lastActivityAt = 0;
  let resumeTimes = [];

  const onActivity = () => {
    lastActivityAt = Date.now();
  };

  const onPause = () => {
    if (disposed) return;
    if (!platformSupports('resistPagePause')) return;
    if (video.ended) return;

    const now = Date.now();
    const userPauseAt = ppgUserPauseMap.get(video) || 0;
    if (userPauseAt > 0 && now - userPauseAt <= PPG_USER_PAUSE_MS) return;
    if (!lastActivityAt || now - lastActivityAt > PPG_ACTIVITY_MS) return;

    resumeTimes = resumeTimes.filter((ts) => now - ts < PPG_WINDOW_MS);
    if (resumeTimes.length >= PPG_MAX_RESUMES) return;
    resumeTimes.push(now);

    try {
      const p = video.play?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* noop */ }
  };

  const targets = [];
  if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
    targets.push(document);
  }
  if (typeof window !== 'undefined' && window && window !== targets[0] && typeof window.addEventListener === 'function') {
    targets.push(window);
  }

  for (const tgt of targets) {
    tgt.addEventListener('scroll', onActivity, true);
    tgt.addEventListener('visibilitychange', onActivity, true);
  }
  video.addEventListener('pause', onPause);
  // Báo cho page-pause-shield.js (MAIN world) bỏ qua pause() do trang gọi lên video này
  const shield = platformSupports('resistPagePause') && typeof video.setAttribute === 'function';
  if (shield) video.setAttribute('data-pb-shield', '');

  return () => {
    if (disposed) return;
    disposed = true;
    if (shield) video.removeAttribute?.('data-pb-shield');
    video.removeEventListener?.('pause', onPause);
    for (const tgt of targets) {
      tgt.removeEventListener?.('scroll', onActivity, true);
      tgt.removeEventListener?.('visibilitychange', onActivity, true);
    }
  };
}

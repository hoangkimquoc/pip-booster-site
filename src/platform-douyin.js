/**
 * platform-douyin.js — Hợp đồng nền tảng cho Douyin web (www.douyin.com).
 *
 * Cấu trúc DOM thật (2026-10-15, chưa đăng nhập, IP VN — modal `/jingxuan?modal_id=<id>`):
 *   [data-e2e="modal-video-container"]
 *     [data-e2e="slideList"]
 *       div[data-e2e="feed-item"]                       ← 1 bài (swiper dọc, mỗi slide cao = màn hình)
 *         div[data-e2e="feed-video"]#sliderVideo
 *           … div.playerContainer > div.basePlayerContainer > xg-video-container > video   (blob)
 *       bài đang xem: CÙNG phần tử đó nhưng data-e2e="feed-active-video" (thay cho feed-video)
 *   Nút chuyển: [data-e2e="video-switch-next-arrow"] · [data-e2e="video-switch-prev-arrow"]
 *   Số liệu (cột phải trong feed-item): [data-e2e="video-player-digg"] (thích) · [data-e2e="feed-comment-icon"] ·
 *     [data-e2e="video-player-collect"] · [data-e2e="video-player-share"] — số là innerText ("7938.5K", "257", "1.2万")
 *
 * Ghi chú chưa chắc:
 *   - Trang `/video/<id>` và trang chủ khi đã đăng nhập chưa dò được → dùng chung selector `data-e2e` ở trên.
 *   - Chưa thấy quảng cáo khi chưa đăng nhập → `findVisibleAd: () => null`, `skipAds: false`.
 *   - Swiper Douyin kẹt nếu `<video>` đã dời sang PiP/Cinema lúc bấm next/prev → bật `features.restoreBeforeNav: true`.
 */

import { parseVnNumber } from './fb-adapter.js';
import { elInViewport } from './reel-nav.js';
import { TT_SCORE_PROFILE } from './platform-tiktok.js';

const DY_FEED_ITEM_SEL = '[data-e2e="feed-item"]';
// Slide đang xem đổi CHÍNH thuộc tính đó thành feed-active-video (dò 2026-10-15) → bắt cả hai
const DY_FEED_VIDEO_SEL = '[data-e2e="feed-video"], [data-e2e="feed-active-video"]';
const DY_NEXT_SELECTORS = ['[data-e2e="video-switch-next-arrow"]'];
const DY_PREV_SELECTORS = ['[data-e2e="video-switch-prev-arrow"]'];

/**
 * Parse chuỗi số Douyin: hỗ trợ "1.2万" (= 12 000), "3.4亿" (= 340 000 000),
 * còn lại dùng `parseVnNumber` ("7938.5K", "257", "1.2M"…).
 */
export function dyParseCount(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/\s/g, '');
  if (!s) return null;
  if (/万$/.test(s)) {
    const n = parseFloat(s.slice(0, -1).replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n * 10_000) : null;
  }
  if (/亿$/.test(s)) {
    const n = parseFloat(s.slice(0, -1).replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n * 100_000_000) : null;
  }
  const v = parseVnNumber(s);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function dyFindContainers() {
  const out = [];
  for (const el of document.querySelectorAll(DY_FEED_VIDEO_SEL)) {
    if (el.querySelector('video')) out.push(el);
  }
  return out;
}

function dyFindVideo(c) {
  if (!c || typeof c.querySelector !== 'function') return null;
  return c.querySelector('video');
}

function dyReadCount(item, e2e) {
  if (!item || typeof item.querySelector !== 'function') return null;
  const el = item.querySelector(`[data-e2e="${e2e}"]`);
  if (!el) return null;
  return dyParseCount(el.textContent || '');
}

function dyGetStats(c) {
  const item = c && typeof c.closest === 'function' ? c.closest(DY_FEED_ITEM_SEL) : null;
  if (!item) return { views: null, likes: null, comments: null, shares: null, saves: null };
  const likes = dyReadCount(item, 'video-player-digg');
  const comments = dyReadCount(item, 'feed-comment-icon');
  const saves = dyReadCount(item, 'video-player-collect');
  const shares = dyReadCount(item, 'video-player-share');
  return { views: null, likes, comments, shares, saves };
}

function dyHasVisibleNavBtn(dir) {
  const sels = dir === 'next' ? DY_NEXT_SELECTORS : DY_PREV_SELECTORS;
  for (const sel of sels) {
    for (const b of document.querySelectorAll(sel)) {
      if (elInViewport(b)) return true;
    }
  }
  return false;
}

/**
 * Trong modal luôn có nút `video-switch-next/prev-arrow` → nhường cho `nextSelectors`/`prevSelectors`.
 * Nếu nút không thấy (trang lẻ / ẩn nút) → gửi phím ArrowDown/ArrowUp vào `document` và trả `'scrolled'`.
 */
function dyNavigate(dir) {
  if (dyHasVisibleNavBtn(dir)) return false;
  const key = dir === 'next' ? 'ArrowDown' : 'ArrowUp';
  const keyCode = dir === 'next' ? 40 : 38;
  try {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key,
      code: key,
      keyCode,
      which: keyCode,
      bubbles: true,
      cancelable: true,
    }));
    return 'scrolled';
  } catch {
    return false;
  }
}

// Hồ sơ điểm: dùng chung TikTok (cùng ByteDance; chưa thu được mẫu Douyin vì bắt đăng nhập sau 2 video).

export const douyinPlatform = {
  id: 'douyin',
  matches: (host) => /(^|\.)douyin\.com$/.test(host),
  findContainers: dyFindContainers,
  findVideo: dyFindVideo,
  getStats: dyGetStats,
  scoreProfile: TT_SCORE_PROFILE,
  nextSelectors: DY_NEXT_SELECTORS,
  prevSelectors: DY_PREV_SELECTORS,
  navigate: dyNavigate,
  findVisibleAd: () => null,
  subtitles: null,
  features: {
    score: true,
    autoNext: true,
    restoreBeforeNav: true,
    skipAds: false,
    skipBoring: false,
    reelActions: false,
    movieLookup: false,
    partLinks: false,
    wheelNav: true,
  },
};

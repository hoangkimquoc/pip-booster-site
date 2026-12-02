/**
 * toolbar-wheel-hint.js — Gợi ý động "Cuộn xuống để lướt" khi mở PiP/Cinema trên feed dọc
 * (Reels, TikTok, Douyin, Threads, X, YouTube Shorts) để người dùng biết có tính năng cuộn = chuyển video.
 *
 * Hiện tối đa WH_MAX_SHOWS lần (mỗi trang 1 lần); người dùng đã cuộn chuột trong PiP/Cinema → không hiện nữa.
 * Tự ẩn sau WH_VISIBLE_MS, hoặc ngay khi cuộn / bấm. CSS: `.wheel-hint` trong pip-styles.js.
 * Tiền tố wh / WH_ cho tên top-level (bundle IIFE).
 */

import { t } from './i18n.js';
import { STORAGE_KEYS } from './storage-keys.js';

const WH_MAX_SHOWS = 3;
const WH_DELAY_MS = 800;
const WH_VISIBLE_MS = 4200;
const WH_FADE_MS = 300;
const WH_CHEVRON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

// Toolbar dựng lại mỗi lần chuyển reel → chỉ hiện 1 lần cho mỗi trang
let whShownThisPage = false;

function whReadCount(key, cb) {
  try {
    chrome.storage.local.get(key, (res) => cb(Number(res?.[key]) || 0));
  } catch {
    cb(0); // ngoài extension context (harness) → coi như chưa xem
  }
}

function whSaveCount(key, n) {
  try { chrome.storage.local.set({ [key]: n }); } catch { /* noop */ }
}

function whBuild(doc) {
  const el = doc.createElement('div');
  el.className = 'wheel-hint';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <div class="wh-mouse"><span class="wh-dot"></span></div>
    <div class="wh-chevrons">${WH_CHEVRON}${WH_CHEVRON}</div>
    <div class="wh-label"></div>`;
  el.querySelector('.wh-label').textContent = t('wheel_hint');
  return el;
}

/**
 * Hiện gợi ý trên wrapper PiP/Cinema nếu người dùng chưa quen tính năng.
 * @param {HTMLElement} wrapper
 * @param {{ listen: Function, isEnabled: () => boolean }} opts
 */
export function maybeShowWheelHint(wrapper, { listen, isEnabled }) {
  if (whShownThisPage || !wrapper) return;
  whShownThisPage = true;
  const key = STORAGE_KEYS.wheelNavHint;

  whReadCount(key, (count) => {
    if (count >= WH_MAX_SHOWS) return;
    const doc = wrapper.ownerDocument;
    const win = doc?.defaultView;
    if (!win) return; // DOM giả (unit test) — không có cửa sổ để hiện
    win.setTimeout(() => {
      if (!wrapper.isConnected || !isEnabled()) return;
      whSaveCount(key, count + 1);
      const hint = whBuild(doc);
      wrapper.appendChild(hint);

      let gone = false;
      const hide = () => {
        if (gone) return;
        gone = true;
        hint.classList.add('hide');
        win.setTimeout(() => hint.remove(), WH_FADE_MS);
      };
      // Đã tự cuộn → biết tính năng rồi, không hiện lại ở các lần sau
      listen(wrapper, 'wheel', () => { whSaveCount(key, WH_MAX_SHOWS); hide(); }, { passive: true });
      listen(wrapper, 'pointerdown', hide);
      win.setTimeout(hide, WH_VISIBLE_MS);
    }, WH_DELAY_MS);
  });
}

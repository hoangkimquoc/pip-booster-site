/**
 * toolbar-wheel-nav.js — Cuộn chuột / vuốt touchpad trong PiP & Cinema để chuyển video
 * (xuống = next, lên = prev), mỗi lần vuốt chuyển đúng 1 video.
 *
 * Dùng tiền tố wn / WN_ cho mọi tên top-level để tránh đụng khi bundle IIFE.
 */

import { getPlatform, platformSupports } from './platform.js';
import { STORAGE_KEYS } from './storage-keys.js';

const WN_THRESHOLD_PX = 50;
const WN_IDLE_MS = 400;
const WN_MIN_GAP_MS = 700;
// 1 dòng ≈ 40 px (Chrome đổi dòng→px ~40); 1 nấc con lăn chế độ dòng = 3 dòng = 120 px > ngưỡng
const WN_LINE_PX = 40;
const WN_PAGE_FALLBACK_PX = 800;
const WN_YT_SHORTS_RE = /^\/shorts\//;

/** Nền tảng hiện tại có cho phép cuộn chuột chuyển video không. */
export function wheelNavAllowedHere() {
  if (platformSupports('wheelNav')) return true;
  if (getPlatform().id === 'youtube') {
    const pathname = typeof location !== 'undefined' ? (location.pathname || '') : '';
    return WN_YT_SHORTS_RE.test(pathname);
  }
  return false;
}

/**
 * Công tắc "Cuộn chuột để chuyển video" (popup). Chưa đặt = BẬT; gạt công tắc có hiệu lực ngay (storage.onChanged).
 * Không có `chrome` (harness test) → luôn bật.
 * @returns {{ isEnabled: () => boolean, dispose: () => void }}
 */
export function watchWheelNavSetting() {
  const key = STORAGE_KEYS.wheelNav;
  let enabled = true;
  let dispose = () => {};
  try {
    chrome.storage.local.get(key, (res) => { if (res && key in res) enabled = res[key] !== false; });
    const onChanged = (changes, area) => {
      if (area === 'local' && changes && key in changes) enabled = changes[key].newValue !== false;
    };
    chrome.storage.onChanged.addListener(onChanged);
    dispose = () => { try { chrome.storage.onChanged.removeListener(onChanged); } catch { /* noop */ } };
  } catch { /* ngoài extension context */ }
  return { isEnabled: () => enabled, dispose };
}

function wnGetOverflowY(el) {
  if (!el) return '';
  if (typeof el.overflowY === 'string' && el.overflowY) return el.overflowY;
  if (el.style && typeof el.style.overflowY === 'string' && el.style.overflowY) return el.style.overflowY;
  try {
    const view = el.ownerDocument?.defaultView || globalThis;
    if (typeof view.getComputedStyle === 'function') {
      return view.getComputedStyle(el)?.overflowY || '';
    }
  } catch { /* bỏ qua phần tử giả trong test */ }
  return '';
}

function wnIsOpenOrInput(el) {
  if (!el) return false;
  if (typeof el.closest === 'function') {
    if (el.closest('.open, input, select, textarea')) return true;
  }
  let cur = el;
  while (cur) {
    if (cur.classList && typeof cur.classList.contains === 'function' && cur.classList.contains('open')) {
      return true;
    }
    const tag = typeof cur.tagName === 'string' ? cur.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      return true;
    }
    cur = cur.parentElement || cur.parentNode || null;
  }
  return false;
}

function wnCanScrollInDirection(el, target, dy) {
  let cur = el;
  while (cur && cur !== target) {
    const sh = Number(cur.scrollHeight) || 0;
    const ch = Number(cur.clientHeight) || 0;
    if (sh > ch && /^(auto|scroll)$/i.test(wnGetOverflowY(cur))) {
      const st = Number(cur.scrollTop) || 0;
      if (dy > 0 && st + ch < sh) return true;
      if (dy < 0 && st > 0) return true;
    }
    cur = cur.parentElement || cur.parentNode || null;
  }
  return false;
}

function wnNormalizeDeltaY(e, target) {
  let dy = Number(e.deltaY) || 0;
  if (e.deltaMode === 1) {
    dy *= WN_LINE_PX;
  } else if (e.deltaMode === 2) {
    const win = target?.ownerDocument?.defaultView || globalThis;
    const pageH = (win && Number(win.innerHeight) > 0) ? Number(win.innerHeight) : WN_PAGE_FALLBACK_PX;
    dy *= pageH;
  }
  return dy;
}

/**
 * Gắn xử lý wheel lên wrapper PiP/Cinema.
 * @param {EventTarget} target - wrapper PiP/Cinema
 * @param {(dir: 'next'|'prev') => void} nav - hàm chuyển bài
 * @param {{ listen: Function, isEnabled: () => boolean }} opts
 */
export function enableWheelNav(target, nav, { listen, isEnabled } = {}) {
  if (!target || typeof nav !== 'function') return;
  const addListener = typeof listen === 'function'
    ? listen
    : (el, type, fn, opts) => el.addEventListener(type, fn, opts);
  const checkEnabled = typeof isEnabled === 'function' ? isEnabled : () => true;

  let acc = 0;
  let locked = false;
  let lastWheelAt = 0;
  let lastNavAt = 0;

  addListener(target, 'wheel', (e) => {
    if (!checkEnabled()) return;
    if (e.ctrlKey) return;
    const rawDx = Number(e.deltaX) || 0;
    const rawDy = Number(e.deltaY) || 0;
    if (Math.abs(rawDx) > Math.abs(rawDy)) return;
    if (wnIsOpenOrInput(e.target)) return;
    if (wnCanScrollInDirection(e.target, target, rawDy)) return;

    const dy = wnNormalizeDeltaY(e, target);
    if (dy === 0) return;

    const now = Date.now();
    if (lastWheelAt > 0 && (now - lastWheelAt) >= WN_IDLE_MS) {
      acc = 0;
      if (locked && (now - lastNavAt) >= WN_MIN_GAP_MS) {
        locked = false;
      }
    }
    lastWheelAt = now;

    if (typeof e.preventDefault === 'function') e.preventDefault();
    if (locked) return;

    acc += dy;
    if (Math.abs(acc) >= WN_THRESHOLD_PX) {
      const dir = acc > 0 ? 'next' : 'prev';
      acc = 0;
      locked = true;
      lastNavAt = now;
      nav(dir);
    }
  }, { passive: false });
}

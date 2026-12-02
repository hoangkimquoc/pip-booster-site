/**
 * lt-settings.js — Cài đặt + đồng ý gửi âm thanh của Live Translate (chrome.storage.local).
 * Dùng chung content bundle, service worker và popup.
 */

import { STORAGE_KEYS } from './storage-keys.js';
import { LT_CONSENT_VERSION, LT_SOURCE_CODES, LT_TARGET_CODES, LT_TEXT_SIZES } from './lt-config.js';

/** Ngôn ngữ đích mặc định theo ngôn ngữ trình duyệt (không hỗ trợ → English). */
export function ltDefaultTarget(browserLang) {
  const code = String(browserLang || '').slice(0, 2).toLowerCase();
  return LT_TARGET_CODES.includes(code) ? code : 'en';
}

/** Ghép cài đặt đã lưu với mặc định, bỏ giá trị lạ. Nguồn và đích không được trùng (relay từ chối). */
export function ltNormalizeSettings(saved, browserLang) {
  const s = saved && typeof saved === 'object' ? saved : {};
  const target = LT_TARGET_CODES.includes(s.target) ? s.target : ltDefaultTarget(browserLang);
  let source = LT_SOURCE_CODES.includes(s.source) ? s.source : 'auto';
  if (source === target) source = 'auto';
  return {
    source,
    target,
    size: LT_TEXT_SIZES.includes(s.size) ? s.size : 'M',
    showOriginal: s.showOriginal !== false,
  };
}

export async function getLtSettings() {
  const raw = (await chrome.storage.local.get(STORAGE_KEYS.ltSettings))[STORAGE_KEYS.ltSettings];
  const lang = typeof navigator !== 'undefined' ? navigator.language : 'en';
  return ltNormalizeSettings(raw, lang);
}

export async function saveLtSettings(patch) {
  const next = { ...(await getLtSettings()), ...patch };
  const lang = typeof navigator !== 'undefined' ? navigator.language : 'en';
  const clean = ltNormalizeSettings(next, lang);
  await chrome.storage.local.set({ [STORAGE_KEYS.ltSettings]: clean });
  return clean;
}

/** Đã đồng ý gửi âm thanh (đúng phiên bản chữ đồng ý hiện hành). */
export async function getLtConsent() {
  const raw = (await chrome.storage.local.get(STORAGE_KEYS.ltConsent))[STORAGE_KEYS.ltConsent];
  return !!raw && raw.v === LT_CONSENT_VERSION && Number.isFinite(raw.at);
}

/** { v, at } của lần đồng ý hiện hành (gửi kèm POST /v1/session làm bằng chứng), hoặc null khi chưa đồng ý / bản ghi cũ hoặc hỏng. */
export async function getLtConsentRecord() {
  const raw = (await chrome.storage.local.get(STORAGE_KEYS.ltConsent))[STORAGE_KEYS.ltConsent];
  return raw && raw.v === LT_CONSENT_VERSION && Number.isFinite(raw.at) ? { v: raw.v, at: raw.at } : null;
}

export async function setLtConsent(agreed) {
  if (agreed) await chrome.storage.local.set({ [STORAGE_KEYS.ltConsent]: { at: Date.now(), v: LT_CONSENT_VERSION } });
  else await chrome.storage.local.remove(STORAGE_KEYS.ltConsent);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * ID của bản cài cho lần dùng thử 5 phút: UUID ngẫu nhiên, sinh một lần rồi lưu. Xoá dữ liệu extension thì ra ID mới, nhưng relay còn giới hạn
 * một lần thử mỗi địa chỉ mạng trong 30 ngày. Null khi không lưu được (không có ID ổn định thì không xin thử, tránh mỗi lần một ID).
 */
export async function getLtInstallId() {
  try {
    const raw = (await chrome.storage.local.get(STORAGE_KEYS.ltInstallId))[STORAGE_KEYS.ltInstallId];
    if (typeof raw === 'string' && UUID_RE.test(raw)) return raw;
    const id = crypto.randomUUID();
    await chrome.storage.local.set({ [STORAGE_KEYS.ltInstallId]: id });
    return id;
  } catch {
    return null;
  }
}

/** Gọi `cb` khi consent / cài đặt / license đổi (từ popup hoặc tab khác). Trả hàm gỡ. */
export function watchLtStorage(cb) {
  const keys = new Set([STORAGE_KEYS.ltConsent, STORAGE_KEYS.ltSettings, STORAGE_KEYS.license, STORAGE_KEYS.translateKey]);
  const handler = (changes, area) => {
    if (area === 'local' && Object.keys(changes).some((k) => keys.has(k))) cb();
  };
  try {
    chrome.storage.onChanged.addListener(handler);
    return () => chrome.storage.onChanged.removeListener(handler);
  } catch {
    return () => {};
  }
}

/**
 * license.js — License PRO qua Polar.sh (dùng chung content, popup, background).
 *
 * Polar là merchant of record: bán + cấp key + thu thuế. Extension gọi các
 * endpoint public `/v1/customer-portal/license-keys/*` (không cần secret):
 *  - activate: gắn key với bản cài này (Polar giới hạn số máy / key)
 *  - validate: kiểm tra lại định kỳ (key bị thu hồi / hết hạn → về Free)
 *  - deactivate: nhả slot máy khi user bấm Deactivate
 *
 * Offline: vẫn giữ PRO tới OFFLINE_GRACE_MS kể từ lần validate thành công cuối.
 * Content script chỉ đọc getLicenseState() — không gọi mạng.
 */

import { STORAGE_KEYS } from './storage-keys.js';
import { PRODUCT_CONFIG } from './product-config.js';
import { getTrialState } from './trial.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const REVALIDATE_EVERY_MS = DAY_MS;
export const OFFLINE_GRACE_MS = 7 * DAY_MS;
const LICENSE_PATH = '/v1/customer-portal/license-keys/';

const FREE_STATE = Object.freeze({
  plan: 'free', key: null, activationId: null, expiresAt: null, lastValidatedAt: null,
});

/**
 * Loại key (Live Translate): 'pack' = gói thêm (tiền tố PIPT hoặc benefit_id gói) chỉ cho dịch, KHÔNG mở PRO;
 * 'plus' = thuê bao Plus (benefit_id Plus) mở PRO + giờ dịch; 'pro' = key PRO cũ (tặng) mở PRO, server cấp 0 giờ dịch.
 */
export function classifyLicenseKey(key, benefitId) {
  const prefix = PRODUCT_CONFIG.translatePackKeyPrefix;
  if (prefix && typeof key === 'string' && key.trim().toUpperCase().startsWith(prefix)) return 'pack';
  if ((PRODUCT_CONFIG.translatePackBenefitIds || []).includes(benefitId)) return 'pack';
  if ((PRODUCT_CONFIG.plusBenefitIds || []).includes(benefitId)) return 'plus';
  return 'pro';
}

/** Key còn dùng được: đã kích hoạt, chưa hết hạn, lần validate thành công gần nhất còn trong ân hạn offline. */
function keyUsable(state, now) {
  if (!state || state.plan !== 'pro' || !state.key) return false;
  if (state.expiresAt && Date.parse(state.expiresAt) <= now) return false;
  return !!state.lastValidatedAt && now - state.lastValidatedAt <= OFFLINE_GRACE_MS;
}

/**
 * Plan thực tế tại thời điểm now: PRO chỉ khi key còn dùng được và KHÔNG phải key gói thêm
 * (gói thêm chỉ cho dịch, không mở tính năng PRO).
 */
export function effectivePlan(state, now = Date.now()) {
  if (!keyUsable(state, now) || state.kind === 'pack') return 'free';
  return 'pro';
}

/** Ô chính còn là PRO cũ (không có giờ dịch): chỉ khi đó key gói riêng mới có nghĩa. Plus / gói / Free / không có ô chính ⇒ không. */
function mainIsOldPro(main) {
  return !!main && main.plan === 'pro' && !!main.key && main.kind !== 'plus' && main.kind !== 'pack';
}

/**
 * Key để mở phiên dịch, hoặc null. Relay tính giờ theo khách Polar của CHÍNH key này: key gói riêng (PIPT mua bằng email khác,
 * lưu khi key chính là PRO cũ) chỉ được ưu tiên KHI ô chính còn là PRO cũ; ô chính là Plus / gói thì dùng key chính (giờ của Plus tính
 * theo khách của Plus). Ô riêng còn sót lại khi ô chính đã đổi sẽ bị dọn ở lần kiểm lại (revalidateLicense), không được dùng.
 */
export async function getTranslateKey(now = Date.now()) {
  const raw = (await chrome.storage.local.get(STORAGE_KEYS.license))[STORAGE_KEYS.license];
  if (mainIsOldPro(raw)) {
    const own = (await chrome.storage.local.get(STORAGE_KEYS.translateKey))[STORAGE_KEYS.translateKey];
    if (keyUsable(own, now)) return own.key;
  }
  return keyUsable(raw, now) ? raw.key : null;
}

/** Key gói dịch lưu riêng (hoặc null) — popup hiện và cho gỡ. */
export async function getSeparateTranslateKey() {
  const own = (await chrome.storage.local.get(STORAGE_KEYS.translateKey))[STORAGE_KEYS.translateKey];
  return own && own.key ? own : null;
}

/**
 * Quyền hiện tại: license đã mua, nếu không thì dùng thử 24h.
 * `trial` khác null nghĩa là đang ở chế độ dùng thử (hoặc vừa hết hạn).
 * @returns {Promise<{ plan: 'free'|'pro', key: string|null, activationId: string|null, expiresAt: string|null, lastValidatedAt: number|null, trial: { active: boolean, endsAt: number|null }|null }>}
 */
export async function getLicenseState() {
  const raw = (await chrome.storage.local.get(STORAGE_KEYS.license))[STORAGE_KEYS.license] || FREE_STATE;
  if (effectivePlan(raw) === 'pro') return { ...raw, plan: 'pro', trial: null };
  const trial = await getTrialState();
  return { ...raw, plan: trial.active ? 'pro' : 'free', trial };
}

async function saveState(state) {
  await chrome.storage.local.set({ [STORAGE_KEYS.license]: state });
  return state;
}

/** ID bản cài (tạo 1 lần) — làm nhãn thiết bị khi kích hoạt. */
export async function getInstallId() {
  const got = (await chrome.storage.local.get(STORAGE_KEYS.installId))[STORAGE_KEYS.installId];
  if (got) return got;
  const id = crypto.randomUUID();
  await chrome.storage.local.set({ [STORAGE_KEYS.installId]: id });
  return id;
}

export function isLicensingConfigured() {
  return !!PRODUCT_CONFIG.polarOrganizationId;
}

/** POST tới Polar. Không throw: trả { ok, status, data } (status 0 = lỗi mạng). */
async function callPolar(action, body) {
  try {
    const res = await fetch(PRODUCT_CONFIG.polarApiBase + LICENSE_PATH + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, organization_id: PRODUCT_CONFIG.polarOrganizationId }),
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    // CSP connect-src / mạng / CORS — ghi lý do thật để debug (popup: chuột phải → Inspect)
    console.warn('[PiP Booster] Polar ' + action + ' lỗi:', err);
    return { ok: false, status: 0, data: null };
  }
}

/** Mã lỗi HTTP của Polar → key i18n để hiện cho user. */
function reasonFromStatus(status) {
  if (status === 0) return 'lic_err_network';
  if (status === 403) return 'lic_err_limit';
  if (status === 404) return 'lic_err_not_found';
  if (status === 429) return 'lic_err_rate';
  return 'lic_err_generic';
}

/**
 * Kích hoạt key trên bản cài này.
 * @returns {Promise<{ ok: boolean, reasonKey: string, state?: object }>}
 */
export async function activateLicense(rawKey) {
  const key = (rawKey || '').trim();
  if (!key) return { ok: false, reasonKey: 'msg_enter_key' };
  if (!isLicensingConfigured()) return { ok: false, reasonKey: 'lic_err_not_configured' };

  // Key Plus / PRO đang dùng được thì KHÔNG để key gói thêm (PIPT) đè lên: đè sẽ mất PRO.
  //  - Plus: đã có giờ cùng khách, không cần key gói ⇒ chặn.
  //  - PRO cũ (không giờ dịch): gói mua bằng email khác thuộc khách khác ⇒ lưu key gói RIÊNG để dịch, PRO giữ nguyên.
  const current = (await chrome.storage.local.get(STORAGE_KEYS.license))[STORAGE_KEYS.license];
  const keepsCurrent = keyUsable(current, Date.now()) && current.kind !== 'pack';
  const currentIsPlus = keepsCurrent && current.kind === 'plus';
  if (currentIsPlus && classifyLicenseKey(key) === 'pack') return { ok: false, reasonKey: 'lic_keep_plus' };

  const label = 'Chrome ' + (await getInstallId()).slice(0, 8);
  const res = await callPolar('activate', { key, label });
  if (!res.ok) return { ok: false, reasonKey: reasonFromStatus(res.status) };

  const lk = (res.data && res.data.license_key) || {};
  if (lk.status && lk.status !== 'granted') return { ok: false, reasonKey: 'lic_err_revoked' };

  const kind = classifyLicenseKey(key, lk.benefit_id);
  if (currentIsPlus && kind === 'pack') { // nhận ra gói thêm theo benefit_id (key không mang tiền tố PIPT): nhả chỗ vừa chiếm rồi giữ key cũ
    await callPolar('deactivate', { key, activation_id: res.data.id });
    return { ok: false, reasonKey: 'lic_keep_plus' };
  }
  if (keepsCurrent && kind === 'pack') { // PRO cũ + gói dịch: giữ PRO, key gói để riêng
    await releaseTranslateKey(); // thay key gói riêng trước đó (nếu có)
    await chrome.storage.local.set({ [STORAGE_KEYS.translateKey]: {
      plan: 'pro', kind, key, activationId: res.data.id, expiresAt: lk.expires_at || null, lastValidatedAt: Date.now(),
    } });
    return { ok: true, reasonKey: 'msg_success', state: current };
  }

  if (kind === 'plus' || kind === 'pack') await releaseTranslateKey(); // ô chính thôi là PRO cũ: key gói riêng đi theo (M1 Pha 6)
  const state = await saveState({
    plan: 'pro',
    kind,
    key,
    activationId: res.data.id,
    expiresAt: lk.expires_at || null,
    lastValidatedAt: Date.now(),
  });
  return { ok: true, reasonKey: 'msg_success', state };
}

/**
 * Kiểm tra lại với Polar nếu đã tới hạn (hoặc force). Key bị thu hồi / không
 * còn tồn tại → về Free. Lỗi mạng → giữ nguyên (ân hạn offline lo phần còn lại).
 */
export async function revalidateLicense({ force = false } = {}) {
  await revalidateSlot(STORAGE_KEYS.license, force);
  await revalidateSlot(STORAGE_KEYS.translateKey, force);
  // Key gói riêng chỉ sống cùng PRO cũ: ô chính đã thành Plus / gói / Free (bị thu hồi) ⇒ xoá, nhả chỗ máy (M1 Pha 6)
  const main = (await chrome.storage.local.get(STORAGE_KEYS.license))[STORAGE_KEYS.license];
  if (!mainIsOldPro(main)) await releaseTranslateKey();
}

/** Kiểm lại một ô key (key chính hoặc key gói riêng). Key chính hỏng → Free; key gói riêng hỏng → bỏ ô. */
async function revalidateSlot(storageKey, force) {
  const raw = (await chrome.storage.local.get(storageKey))[storageKey];
  if (!raw || raw.plan !== 'pro' || !raw.key || !isLicensingConfigured()) return;
  if (!force && raw.lastValidatedAt && Date.now() - raw.lastValidatedAt < REVALIDATE_EVERY_MS) return;

  const res = await callPolar('validate', { key: raw.key, activation_id: raw.activationId });
  if (res.status === 0 || res.status === 429 || res.status >= 500) return; // tạm thời — thử lại sau

  if (res.ok && res.data && res.data.status === 'granted') {
    await chrome.storage.local.set({ [storageKey]: { ...raw, expiresAt: res.data.expires_at || null, lastValidatedAt: Date.now() } });
  } else if (storageKey === STORAGE_KEYS.license) {
    await saveState(FREE_STATE); // revoked / disabled / 404 / activation bị gỡ
  } else {
    await chrome.storage.local.remove(storageKey);
  }
}

/** Nhả slot máy của key gói riêng (best-effort) rồi xoá ô. */
async function releaseTranslateKey() {
  const own = await getSeparateTranslateKey();
  if (!own) return;
  if (own.activationId && isLicensingConfigured()) {
    await callPolar('deactivate', { key: own.key, activation_id: own.activationId });
  }
  await chrome.storage.local.remove(STORAGE_KEYS.translateKey);
}

/** Gỡ key dịch riêng (key PRO chính còn nguyên). */
export const deactivateTranslateKey = releaseTranslateKey;

/** Nhả slot máy trên Polar (best-effort) rồi về Free; gỡ cả key dịch riêng. */
export async function deactivateLicense() {
  const raw = (await chrome.storage.local.get(STORAGE_KEYS.license))[STORAGE_KEYS.license];
  if (raw && raw.key && raw.activationId && isLicensingConfigured()) {
    await callPolar('deactivate', { key: raw.key, activation_id: raw.activationId });
  }
  await releaseTranslateKey();
  return saveState(FREE_STATE);
}

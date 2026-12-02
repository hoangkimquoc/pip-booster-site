/**
 * trial.js — Dùng thử PRO 24 giờ kể từ lần đầu dùng extension (không cần đăng ký).
 *
 * Chống gian lận (không cần máy chủ):
 *  - Mốc bắt đầu lưu ở CẢ chrome.storage.sync (theo tài khoản Google → còn sau khi
 *    gỡ/cài lại) lẫn storage.local; luôn lấy mốc SỚM NHẤT → xoá 1 nơi không reset.
 *  - Ghi thời điểm lớn nhất từng thấy; đồng hồ bị lùi quá CLOCK_SKEW_MS → coi như hết hạn.
 * Giới hạn còn lại: profile Chrome mới không đăng nhập Google (chấp nhận được).
 */

import { STORAGE_KEYS } from './storage-keys.js';

export const TRIAL_MS = 24 * 60 * 60 * 1000;
/** Cho phép lệch đồng hồ nhỏ (đồng bộ NTP, múi giờ) trước khi coi là gian lận. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** chrome.storage.sync có thể không có (bị tắt / môi trường test) → bỏ qua lớp đó. */
function areas() {
  const list = [chrome.storage.local];
  if (chrome.storage.sync) list.push(chrome.storage.sync);
  return list;
}

async function readRecords() {
  const records = await Promise.all(areas().map((a) =>
    a.get(STORAGE_KEYS.trial).then((r) => r[STORAGE_KEYS.trial]).catch(() => null)));
  return records.filter((r) => r && Number.isFinite(r.startedAt));
}

async function writeRecord(record) {
  await Promise.all(areas().map((a) => a.set({ [STORAGE_KEYS.trial]: record }).catch(() => {})));
}

/**
 * Trạng thái dùng thử tại `now`.
 * @returns {{ active: boolean, endsAt: number|null, tampered: boolean }}
 */
export function evaluateTrial(record, now = Date.now()) {
  if (!record) return { active: false, endsAt: null, tampered: false };
  const endsAt = record.startedAt + TRIAL_MS;
  const tampered = record.maxSeenAt != null && now + CLOCK_SKEW_MS < record.maxSeenAt;
  return { active: !tampered && now < endsAt, endsAt, tampered };
}

/**
 * Đọc dùng thử; lần đầu (chưa có mốc nào) thì bắt đầu tính giờ.
 * Gộp các bản ghi: startedAt sớm nhất, maxSeenAt lớn nhất.
 */
export async function getTrialState(now = Date.now()) {
  const records = await readRecords();
  const merged = records.length
    ? {
        startedAt: Math.min(...records.map((r) => r.startedAt)),
        maxSeenAt: Math.max(...records.map((r) => r.maxSeenAt || r.startedAt)),
      }
    : { startedAt: now, maxSeenAt: now, isNew: true };

  const state = evaluateTrial(merged, now);
  // Lưu lại (đồng bộ 2 nơi + nâng maxSeenAt) — không lưu khi phát hiện lùi giờ
  if (!state.tampered) {
    await writeRecord({ startedAt: merged.startedAt, maxSeenAt: Math.max(merged.maxSeenAt, now) });
  }
  return { ...state, isNew: !!merged.isNew };
}

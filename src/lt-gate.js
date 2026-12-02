/**
 * lt-gate.js — Khi nào ĐƯỢC gửi âm thanh đi dịch. Một chỗ duy nhất quyết định, hàm thuần.
 *
 * Lý do trả về (null = được gửi), theo thứ tự ưu tiên:
 *  unsupported (không bắt được âm thanh) · no_key · no_consent · no_balance · speed (> 1,25x) · ad (YouTube đang chạy quảng cáo)
 *  · not_playing
 */

import { LT_MAX_RATE } from './lt-config.js';

/** Dung sai số thực (YouTube đặt 1.25 chính xác, nhưng nền tảng khác có thể cho 1.2500001). */
const GATE_RATE_EPSILON = 1e-3;

/** Tốc độ phát này còn dịch được không. */
export function ltRateAllowed(rate) {
  return !(rate > LT_MAX_RATE + GATE_RATE_EPSILON);
}

/**
 * @param {{ supported?: boolean, hasKey: boolean, consent: boolean, balanceS: number|null,
 *           rate: number, playing: boolean, adPlaying?: boolean }} s balanceS null = chưa biết số dư
 * @returns {string|null}
 */
export function ltGateReason(s) {
  if (s.supported === false) return 'unsupported';
  if (!s.hasKey) return 'no_key';
  if (!s.consent) return 'no_consent';
  if (s.balanceS !== null && s.balanceS !== undefined && s.balanceS <= 0) return 'no_balance';
  if (!ltRateAllowed(s.rate)) return 'speed';
  if (s.adPlaying) return 'ad'; // khách không bị trừ giờ cho quảng cáo
  if (!s.playing) return 'not_playing';
  return null;
}

/** Lý do tạm dừng (không phải lỗi): luồng sẽ tự chạy lại khi hết lý do. */
export function ltIsTemporaryReason(reason) {
  return reason === 'speed' || reason === 'ad' || reason === 'not_playing';
}

/** Video đang thực sự phát tiếng (không dừng, không hết, đủ dữ liệu). */
export function ltVideoPlaying(video) {
  return !!video && !video.paused && !video.ended && video.readyState >= 2;
}

/** YouTube đang chạy quảng cáo (class `ad-showing` trên player ở trang; video có thể đang nằm trong cửa sổ PiP nên không tìm từ thẻ video). */
export function ltAdShowing(doc = typeof document !== 'undefined' ? document : null) {
  try {
    return !!doc && !!doc.querySelector('#movie_player.ad-showing, .html5-video-player.ad-showing');
  } catch {
    return false;
  }
}

/**
 * lt-config.js — Hằng số Live Translate dùng chung content bundle, service worker và popup.
 * Không phụ thuộc DOM / chrome.* để chạy được ở mọi nơi (và trong test Node).
 */

import { PRODUCT_CONFIG } from './product-config.js';

/** Âm thanh gửi đi: PCM s16le 16 kHz mono, khung 100 ms (đúng cách relay / Soniox đếm "message"). */
export const LT_SAMPLE_RATE = 16000;
export const LT_FRAME_SAMPLES = 1600;
export const LT_FRAME_BYTES = LT_FRAME_SAMPLES * 2;
export const LT_BYTES_PER_SEC = LT_SAMPLE_RATE * 2;
export const LT_FRAME_MS = 100;

/** Tốc độ phát tối đa còn dịch (chi phí Soniox tăng theo tốc độ — plan "UX tốc độ phát"). */
export const LT_MAX_RATE = 1.25;
/** Còn ngần này giây thì báo "sắp hết" (≤ 10 phút). */
export const LT_LOW_BALANCE_S = 600;
/** Dùng thử 5 phút: chip giờ chuyển màu cảnh báo khi còn ngần này giây (không có banner "còn 10 phút": cả lần thử chỉ dài 5 phút). */
export const LT_TRIAL_LOW_S = 60;
/**
 * Video dừng / tua ngắn: giữ luồng tối đa ngần này ms rồi ĐÓNG (relay tính tiền theo max(giây âm thanh, giây luồng mở),
 * nên ngừng gửi mà giữ luồng vẫn trừ giờ). Tốc độ > 1,25x và người dùng tắt dịch thì đóng ngay, không chờ.
 */
export const LT_IDLE_CLOSE_MS = 1000;
/**
 * Sau khi báo hết âm thanh (khung rỗng), relay / Soniox cần chút thời gian trả token cuối rồi tự đóng (mã 1000). Quá hạn này
 * mà chưa đóng thì giao diện coi như đã dừng (tổng từ lúc dừng ≤ 3 s) nhưng KHÔNG đóng ngang: client đóng trước sẽ làm relay
 * giữ luồng chờ nối lại ~22 s (vẫn tính giờ). Chỉ đóng cứng sau LT_END_HARD_MS.
 */
export const LT_END_GRACE_MS = 2000;
export const LT_END_HARD_MS = 8000;
/** Sau khi phiên đóng, hỏi lại số dư sau ngần này ms (relay chốt trừ giờ ngay sau khi đóng luồng). */
export const LT_BALANCE_REFRESH_MS = 1500;
/** Phiên bị relay đóng vì không có âm thanh (4408) liên tiếp quá ngần này lần mà không gửi được khung nào ⇒ dừng dịch, báo người dùng. */
export const LT_IDLE_STRIKES_MAX = 2;
/** Video đang phát mà không có âm thanh (hoặc im tuyệt đối) quá ngần này ms ⇒ dựng lại nguồn thu âm (YouTube dùng lại thẻ video). */
export const LT_CAPTURE_STALL_MS = 8000;
/** Xoá phụ đề sau ngần này ms không có chữ mới. */
export const LT_CAPTION_TTL_MS = 6000;

/** Tên cổng chrome.runtime giữa content script và service worker. */
export const LT_PORT_NAME = 'pb-live-translate';
/** Chủ đề đồng ý gửi âm thanh: tăng khi chữ đồng ý đổi nội dung thật (cần hỏi lại). */
// 3 (02/12/2026): thêm câu yêu cầu bắt đầu ngay + hoàn phần giờ chưa dùng nếu rút trong 14 ngày.
// 4 (02/12/2026): chữ nêu rõ âm thanh đi tới máy chủ của PiP Booster VÀ Soniox (bên xử lý, không lưu, không huấn luyện AI). Đồng ý ở bản cũ phải được hỏi lại.
export const LT_CONSENT_VERSION = 4;

/** Ngôn ngữ relay nhận (ISO 639-1), khớp SOURCE_LANGUAGES / TARGET_LANGUAGES của relay/src/config.js. */
export const LT_LANGUAGE_NAMES = {
  en: 'English', vi: 'Tiếng Việt', ja: '日本語', ko: '한국어', zh: '中文', es: 'Español', fr: 'Français',
  de: 'Deutsch', pt: 'Português', ru: 'Русский', id: 'Bahasa Indonesia', th: 'ไทย', it: 'Italiano',
  hi: 'हिन्दी', ar: 'العربية', tr: 'Türkçe',
};
export const LT_TARGET_CODES = Object.keys(LT_LANGUAGE_NAMES);
export const LT_SOURCE_CODES = ['auto', ...LT_TARGET_CODES];

export const LT_TEXT_SIZES = ['S', 'M', 'L'];

/** URL relay (không có dấu / cuối). Rỗng = tính năng tắt (bản phát hành chưa có relay production). */
export function ltRelayUrl() {
  return String(PRODUCT_CONFIG.translateRelayUrl || '').replace(/\/+$/, '');
}

/** Tính năng có trong bản build này không. */
export function ltAvailable() {
  return ltRelayUrl() !== '';
}

/** Link mua theo gói: 'plusMonthly' | 'plusYearly' | 'pack'. */
export function ltCheckoutUrl(plan) {
  return (PRODUCT_CONFIG.translateCheckout || {})[plan] || '';
}

/** Trang chính sách riêng tư (hộp đồng ý dẫn tới). Pha 5 cập nhật nội dung trang. */
export const LT_PRIVACY_URL = 'https://hoangkimquoc.github.io/pip-booster-site/privacy/';

/**
 * storage-keys.js — Nguồn duy nhất cho key chrome.storage.local.
 * Dùng chung content bundle + popup + background (import trực tiếp ES module).
 */

export const STORAGE_KEYS = {
  license: 'pip_booster_license',
  /** Key gói dịch (PIPT) giữ riêng khi key chính là PRO cũ không có giờ dịch (xem license.js) */
  translateKey: 'pip_booster_translate_key',
  locale:'pip_booster_locale',
  skipAds: 'pip_booster_skip_ads',
  autoNext: 'pip_booster_auto_next',
  skipBoring: 'pip_booster_skip_boring',
  /** ID ngẫu nhiên của bản cài — nhãn thiết bị khi kích hoạt key + distinct_id ẩn danh */
  installId: 'pip_booster_install_id',
  analyticsOptOut: 'pip_booster_analytics_opt_out',
  /** Dùng thử PRO 24h — lưu cả local + sync (xem trial.js) */
  trial: 'pip_booster_trial',
  /** Mời đánh giá store: { uses, asks, nextAskAt, done } (xem review-prompt.js) */
  reviewPrompt: 'pip_booster_review_prompt',
  /** PRO: tự bỏ qua đoạn tài trợ YouTube (SponsorBlock). Chưa đặt = BẬT */
  ytSkipSponsors: 'pip_booster_yt_skip_sponsors',
  /** PRO: tốc độ phát nhớ theo kênh YouTube { [channel]: rate } */
  ytChannelSpeed: 'pip_booster_yt_channel_speed',
  /** PRO: Netflix tự bỏ intro/recap + tự sang tập kế. Chưa đặt = BẬT */
  nfAutoSkip: 'pip_booster_nf_auto_skip',
  /** PRO: kích thước cửa sổ PiP đã nhớ { "youtube:landscape": {width,height} } */
  pipSizes: 'pip_booster_pip_sizes',
  /** PRO (beta): tự mở PiP khi chuyển tab. Mặc định TẮT */
  autoPip: 'pip_booster_auto_pip',
  /** FREE: cuộn chuột để chuyển video trong PiP/Cinema. Chưa đặt = BẬT */
  wheelNav: 'pip_booster_wheel_nav',
  /** Số lần đã hiện gợi ý "cuộn xuống để lướt" (tối đa 3; đã tự cuộn → đặt 3) */
  wheelNavHint: 'pip_booster_wheel_nav_hint',
  /** Live Translate: đồng ý gửi âm thanh tab tới máy chủ dịch { at, v } (xem lt-settings.js) */
  ltConsent: 'pip_booster_lt_consent',
  /** Live Translate: ngôn ngữ nguồn / đích, cỡ chữ, hiện dòng gốc */
  ltSettings: 'pip_booster_lt_settings',
  /** Live Translate: ID ngẫu nhiên riêng cho lần dùng thử 5 phút (KHÔNG dùng lại installId của phân tích; relay chỉ lưu bản băm) */
  ltInstallId: 'pip_booster_lt_install_id',
};

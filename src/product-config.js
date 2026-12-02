/**
 * product-config.js — Thông số bán hàng + thống kê (KHÔNG phải secret: đều là
 * giá trị public, dùng được từ client).
 *
 * `node build.js`           → Polar SANDBOX (tiền giả, test)
 * `node build.js --release` → build tự đổi USE_PRODUCTION = true (bán thật)
 * Popup/background đọc file này trực tiếp (không qua bundle) nên bản zip phát
 * hành phải lấy từ thư mục release — xem docs/polar-posthog-setup-guide.md.
 */

const USE_PRODUCTION = false;
const LT_PRICING_PAGE = 'https://hoangkimquoc.github.io/pip-booster-site/#pricing';

const POLAR_SANDBOX = {
  polarApiBase: 'https://sandbox-api.polar.sh',
  polarOrganizationId: 'ec1dddf4-5f4c-43c6-b563-1de7ef97d852',
  polarCheckoutUrl: 'https://sandbox-api.polar.sh/v1/checkout-links/polar_cl_HqArm6LVoNJ9fOcwraAiwkCgnGFhNzw0mVS0U0Ci1c6/redirect',
  // Live Translate (dev): relay Cloudflare, bản dev dùng Polar sandbox. Link mua dùng tạm trang giá của landing
  // tới khi có link checkout Polar của sản phẩm Plus / gói thêm (Pha 5-6).
  translateRelayUrl: 'https://pip-relay.soniox-relay-spike.workers.dev',
  translateCheckout: {
    plusMonthly: LT_PRICING_PAGE, plusYearly: LT_PRICING_PAGE, pack: LT_PRICING_PAGE,
  },
};

const POLAR_PRODUCTION = {
  polarApiBase: 'https://api.polar.sh',
  polarOrganizationId: '8384ae98-5b72-4c8c-8a96-9c140f5c284b',
  // Nút mua của popup → Plus tháng (gói PRO trả một lần đã bỏ; key PRO cũ đã tặng vẫn dùng được).
  polarCheckoutUrl: 'https://buy.polar.sh/polar_cl_t1AKPWGA1prLUj9D0BY3PZ0f3A66QwPWlFnjt3hqlEm',
  // Live Translate production (gói ra mắt 02/12/2026). Trống `translateRelayUrl` = tính năng TẮT.
  translateRelayUrl: 'https://pip-relay-prod.soniox-relay-spike.workers.dev',
  translateCheckout: {
    plusMonthly: 'https://buy.polar.sh/polar_cl_t1AKPWGA1prLUj9D0BY3PZ0f3A66QwPWlFnjt3hqlEm',
    plusYearly: 'https://buy.polar.sh/polar_cl_7yZ2YUgBjpxQnBolxOqt5anfY9GwdQJSTaebJ4QEsLz',
    pack: 'https://buy.polar.sh/polar_cl_SoMHTrPnTG55we6r1CfnHuWNDm3JXhfvtrZCg4KbmWm',
  },
};

/**
 * Tải video: TẮT (rủi ro chính sách bản quyền của Chrome Web Store).
 * Bản release còn loại hẳn code tải khỏi bundle (build.js RELEASE_EXCLUDE).
 */
const ENABLE_DOWNLOAD = false;

export const PRODUCT_CONFIG = {
  ...(USE_PRODUCTION ? POLAR_PRODUCTION : POLAR_SANDBOX),
  features: { download: ENABLE_DOWNLOAD },

  /**
   * Live Translate: key gói thêm (chỉ dịch, không mở PRO) nhận ra theo tiền tố PIPT hoặc benefit_id trong danh sách này;
   * key Plus nhận ra theo benefit_id trong `plusBenefitIds` (mở PRO + giờ dịch). Key khác = PRO cũ (mở PRO, server cấp 0 giờ).
   * benefit_id của Polar PRODUCTION (gói ra mắt 02/12/2026): Plus = PRO + giờ dịch; gói 10 giờ = chỉ giờ dịch.
   * Dùng chung cho mọi bản (sandbox có benefit_id khác nên bản dev không nhận ra Plus / gói thêm theo id, như trước đây).
   * Build release chặn nếu danh sách rỗng khi Live Translate bật (build.js assertReleaseConfig).
   */
  translatePackKeyPrefix: 'PIPT',
  translatePackBenefitIds: ['26aab4e0-b28d-4bc3-bf2a-dcc70c0ac1d0'],
  plusBenefitIds: ['65f7bfdd-4b97-431e-9e51-c6ff10a02c6a'],

  /** Trang đánh giá trên Chrome Web Store + nơi user báo lỗi / góp ý. */
  storeReviewUrl: 'https://chromewebstore.google.com/detail/hfclcndligllaglnlbhophplnppjcgnl/reviews',
  feedbackUrl: 'https://github.com/hoangkimquoc/pip-booster-site/issues/new/choose',

  /**
   * PostHog (project "PiP Booster", US, ẩn IP) → Project API key (public, chỉ ghi event). Trống = tắt thống kê.
   * Chỉ bản cài từ store mới gửi (analytics.sendEvent kiểm update_url).
   */
  posthogProjectKey: 'phc_A7hmLreVV6Eca2xLCYTK3uRcc6vhXgYn3i6pGWFmd58z',
  /** https://us.i.posthog.com hoặc https://eu.i.posthog.com (theo region project) */
  posthogHost: 'https://us.i.posthog.com',
};

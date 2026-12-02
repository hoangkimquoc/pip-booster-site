/**
 * lt-ui-parts.js — Mảnh giao diện Live Translate trong cửa sổ PiP (thẻ, hộp thoại, banner), dựng bằng DOM API
 * (textContent, không innerHTML với dữ liệu: YouTube dùng Trusted Types). Theo mockup `design/` đã duyệt.
 */

import { icons } from './icons.js';
import { t } from './i18n.js';

/** Tạo phần tử: `el(doc, 'div', 'lt-card', 'chữ')`. */
export function ltEl(doc, tag, cls, text) {
  const node = doc.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

const ltAssetCache = new Map(); // tên → Promise<blob: URL | null>

/**
 * Graphic của extension (assets/live-translate/) → blob: URL, tải bằng fetch của content script (thuộc nguồn của trang nên
 * khớp web_accessible_resources). Cửa sổ Document PiP là about:blank: <img src="chrome-extension://…"> trực tiếp không nạp được.
 */
function ltLoadAsset(name) {
  if (!ltAssetCache.has(name)) {
    ltAssetCache.set(name, fetch(chrome.runtime.getURL(`assets/live-translate/${name}.png`))
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => (blob ? URL.createObjectURL(blob) : null))
      .catch(() => null));
  }
  return ltAssetCache.get(name);
}

/** <img> graphic, cao `h` px, rộng tự động. Nạp xong mới hiện (không có ảnh thì không để lại khung trống). */
export function ltImg(doc, name, h) {
  const img = doc.createElement('img');
  img.alt = '';
  img.style.cssText = `height:${h}px;width:auto;display:none;flex-shrink:0`;
  void ltLoadAsset(name).then((url) => {
    if (!url) return;
    img.addEventListener('load', () => { img.style.display = 'block'; }, { once: true });
    img.src = url;
  });
  return img;
}

export function ltIcon(doc, svg) {
  const span = ltEl(doc, 'span');
  span.style.display = 'inline-flex';
  span.innerHTML = svg; // SVG tĩnh từ icons.js, không có dữ liệu ngoài
  return span;
}

/**
 * Chỉ nhận cú bấm THẬT của người dùng. Giao diện nằm trong DOM cửa sổ PiP cùng nguồn với trang nên script của trang gọi được
 * `.click()` / `dispatchEvent`; sự kiện tổng hợp có `isTrusted === false` ⇒ bỏ (không ghi đồng ý, không bật dịch, không mở link mua).
 */
export function ltIsTrusted(e) {
  return !!e && e.isTrusted === true;
}

/** Bọc handler `click`: chặn lan lên toolbar, rồi chỉ chạy `onClick` khi là cú bấm thật. */
export function ltOnTrustedClick(el, onClick) {
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (ltIsTrusted(e)) onClick(e);
  });
}

function ltButton(doc, cls, label, onClick) {
  const b = ltEl(doc, 'button', cls, label);
  b.type = 'button';
  ltOnTrustedClick(b, () => onClick());
  return b;
}

/** Khối chữ: tiêu đề + các dòng phụ. */
function ltTextBlock(doc, title, lines) {
  const box = ltEl(doc, 'div', 'lt-tx');
  box.appendChild(ltEl(doc, 'h4', '', title));
  for (const line of lines.filter(Boolean)) box.appendChild(ltEl(doc, 'p', '', line));
  return box;
}

/** Thẻ "Dịch tạm dừng ở 1.5x" + nút Về 1x. */
export function ltPausedCard(doc, rate, onBack) {
  const card = ltEl(doc, 'div', 'lt-card');
  const ic = ltEl(doc, 'div', 'lt-ic');
  ic.appendChild(ltIcon(doc, icons.pause(14)));
  card.append(ic, ltTextBlock(doc, t('lt_paused_title', { rate }), [t('lt_paused_sub')]), ltButton(doc, 'lt-btn-pri', t('lt_back_1x'), onBack));
  return card;
}

/** Thẻ hết giờ (có ngày cấp lại giờ tháng nếu biết) + nút Mua thêm giờ. `trial`: hết 5 phút dùng thử ⇒ chữ riêng, nút dẫn tới mua. */
export function ltOutCard(doc, renewText, onBuy, trial = false) {
  const card = ltEl(doc, 'div', 'lt-card');
  card.style.alignItems = 'flex-start';
  const glass = ltEl(doc, 'div');
  glass.style.cssText = 'flex-shrink:0;padding-top:1px';
  glass.appendChild(ltImg(doc, 'hourglass-88', 40));
  const lines = trial ? [t('lt_trial_out_sub')] : [t('lt_out_sub'), renewText];
  card.append(glass, ltTextBlock(doc, t(trial ? 'lt_trial_out_title' : 'lt_out_title'), lines),
    ltButton(doc, 'lt-btn-pri', t(trial ? 'lt_trial_out_buy' : 'lt_buy_hours'), onBuy));
  return card;
}

/** Thẻ mất kết nối, đang nối lại. */
export function ltErrorCard(doc) {
  const card = ltEl(doc, 'div', 'lt-card lt-narrow');
  card.append(ltEl(doc, 'div', 'lt-spin lt-warn'), ltTextBlock(doc, t('lt_err_title'), [t('lt_err_sub')]));
  return card;
}

/** Thẻ báo một lần (phiên chuyển cửa sổ, máy chủ bận, key sai, không bắt được tiếng) + nút Đóng. */
export function ltNoticeCard(doc, kind, onClose) {
  const card = ltEl(doc, 'div', 'lt-card');
  const ic = ltEl(doc, 'div', 'lt-ic');
  ic.appendChild(ltIcon(doc, icons.translate(16)));
  card.append(ic, ltTextBlock(doc, t(`lt_notice_${kind}`), []), ltButton(doc, 'lt-btn-sec', t('close'), onClose));
  return card;
}

/** Viên "Đang kết nối…". */
export function ltConnectingPill(doc) {
  const pill = ltEl(doc, 'div', 'lt-cpill');
  pill.append(ltEl(doc, 'div', 'lt-spin'), ltEl(doc, 'span', '', t('lt_connecting')));
  return pill;
}

/** Viên "Dịch tạm dừng trong lúc chạy quảng cáo". */
export function ltAdPill(doc) {
  const pill = ltEl(doc, 'div', 'lt-cpill');
  pill.appendChild(ltEl(doc, 'span', '', t('lt_ad_paused')));
  return pill;
}

/** Banner "Còn 10 phút dịch" + Mua thêm + đóng. */
export function ltLowBanner(doc, onBuy, onDismiss) {
  const banner = ltEl(doc, 'div', 'lt-banner');
  const x = ltButton(doc, 'lt-x', '', onDismiss);
  x.innerHTML = icons.x(14); // SVG tĩnh
  x.setAttribute('aria-label', t('close'));
  banner.append(ltEl(doc, 'i', 'lt-d'), ltEl(doc, 'span', '', t('lt_low_text')), ltButton(doc, 'lt-btn-pri', t('lt_get_more'), onBuy), x);
  return banner;
}

function ltDialog(doc, titleNode, body, buttons) {
  const wrap = ltEl(doc, 'div');
  wrap.style.display = 'contents';
  const dlg = ltEl(doc, 'div', 'lt-dlg');
  dlg.append(titleNode, ...body);
  const row = ltEl(doc, 'div', 'lt-btns');
  row.append(...buttons);
  dlg.appendChild(row);
  wrap.append(ltEl(doc, 'div', 'lt-scrim'), dlg);
  return wrap;
}

/** Hộp "Đặt về 1x để dịch?". */
export function ltSpeedDialog(doc, rate, onOk, onCancel) {
  const title = ltEl(doc, 'h3', '', t('lt_speed_dlg_title'));
  return ltDialog(doc, title, [ltEl(doc, 'p', '', t('lt_speed_dlg_body', { rate }))], [
    ltButton(doc, 'lt-btn-sec', t('lt_cancel'), onCancel),
    ltButton(doc, 'lt-btn-pri', t('lt_speed_dlg_ok'), onOk),
  ]);
}

/** Hộp đồng ý gửi âm thanh (lần đầu). Chữ nháp, Pha 5 chốt. */
export function ltConsentDialog(doc, { onAgree, onCancel, privacyUrl }) {
  const title = ltEl(doc, 'h3');
  title.append(ltImg(doc, 'emblem-48', 24), ltEl(doc, 'span', '', t('lt_consent_title')));
  const flow = ltEl(doc, 'div', 'lt-flow');
  flow.appendChild(ltImg(doc, 'flow-320', 30));
  const body = ltEl(doc, 'p', '', `${t('lt_consent_body')} `);
  const link = ltEl(doc, 'a', '', t('lt_privacy'));
  ltOnTrustedClick(link, () => { if (privacyUrl) window.open(privacyUrl, '_blank', 'noopener'); });
  body.appendChild(link);
  // Bấm "Đồng ý" = yêu cầu bắt đầu dịch ngay (quyền hoàn phần giờ chưa dùng trong 14 ngày); câu này nằm ngay trên nút.
  const withdraw = ltEl(doc, 'p', 'lt-fine', t('lt_consent_withdraw'));
  return ltDialog(doc, title, [flow, body, withdraw], [
    ltButton(doc, 'lt-btn-sec', t('lt_not_now'), onCancel),
    ltButton(doc, 'lt-btn-pri', t('lt_consent_ok'), onAgree),
  ]);
}

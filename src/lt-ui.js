/**
 * lt-ui.js — Giao diện Live Translate trong PiP: nút + chip giờ trên toolbar, phụ đề 2 dòng, menu cài đặt,
 * thẻ / hộp thoại / bán gói. Lắp theo mẫu của bộ công cụ nền tảng: { button, menus, attach(wrapper), dispose }.
 * Trạng thái do lt-controller.js quyết; file này chỉ vẽ theo `view` (bám mockup owner duyệt 01/12/2026).
 */

import { icons } from './icons.js';
import { t, getLocale } from './i18n.js';
import { LT_PRIVACY_URL, LT_MAX_RATE } from './lt-config.js';
import { createLtController } from './lt-controller.js';
import { ltFormatDate, ltFormatDuration } from './lt-format.js';
import { makeBtn } from './toolbar-dom-helpers.js';
import {
  ltAdPill, ltConnectingPill, ltConsentDialog, ltEl, ltErrorCard, ltIcon, ltLowBanner, ltNoticeCard, ltOutCard, ltOnTrustedClick, ltPausedCard, ltSpeedDialog,
} from './lt-ui-parts.js';
import { ltOpenCheckout, buildLtUpsell } from './lt-ui-upsell.js';
import { buildLtMenu } from './lt-ui-menu.js';
import { getLtSettings } from './lt-settings.js';

const LT_SIZE_SCALE = { S: 0.85, M: 1, L: 1.25 };
const LT_DOT_BY_STATE = { live: '', low: '', connecting: 'lt-dot-idle', paused: 'lt-dot-warn', ad: 'lt-dot-warn', error: 'lt-dot-warn' };

/** Khoá của lớp phủ chính: đổi khoá mới dựng lại DOM (không dựng lại mỗi giây khi chỉ đồng hồ đổi). */
function ltOverlayKey(v) {
  if (v.dialog) return v.dialog === 'speed' ? `speed:${v.rate}` : v.dialog === 'upsell' && v.trialAvail ? 'upsell:trial' : v.dialog;
  if (v.notice) return `notice:${v.notice}`;
  if (v.state === 'out') return v.trial ? 'out:trial' : 'out';
  if (v.state === 'paused') return `paused:${v.rate}`;
  if (v.state === 'error' || v.state === 'connecting' || v.state === 'ad') return v.state;
  return '';
}

/**
 * @param {Document} doc
 * @param {{ video: HTMLVideoElement, toggleMenu: (menu: Element, btn: Element) => void, speedMenu?: Element }} ctx
 */
export function buildLiveTranslate(doc, ctx) {
  const { video, toggleMenu, speedMenu } = ctx;
  const button = makeBtn(doc, icons.translate(18), t('lt_tip'));
  button.classList.add('lt-btn');
  const dot = ltEl(doc, 'i', 'lt-dot');
  const lock = ltEl(doc, 'span', 'lt-lock');
  lock.appendChild(ltIcon(doc, icons.lockSimple(9)));
  const time = ltEl(doc, 'span', 'lt-time');
  button.append(dot, lock, time);

  const subs = ltEl(doc, 'div', 'lt-subs');
  subs.hidden = true;
  const srcLine = ltEl(doc, 'div', 'lt-src');
  const dstLine = ltEl(doc, 'div', 'lt-dst');
  const dstBox = ltEl(doc, 'span'); // một nền đen ôm cả phần đã chốt và phần chưa chốt
  const dstSolid = doc.createTextNode('');
  const dstPend = ltEl(doc, 'span', 'lt-pend');
  dstPend.style.cssText = 'padding:0;background:none';
  dstBox.append(dstSolid, dstPend);
  dstLine.append(dstBox);
  subs.append(srcLine, dstLine);

  const layer = ltEl(doc, 'div', 'lt-layer');
  let wrapper = null;
  let overlayKey = null;
  let bannerNode = null;

  const ctl = createLtController({ video, onView: (v) => render(v), onCaption: (c) => paintCaption(c) });
  const { menu, update: updateMenu } = buildLtMenu(doc, { onStop: () => { if (ctl.getState().wanted) ctl.toggle(); } });

  // Chỉ cú bấm thật: script của trang không bật dịch / ghi đồng ý thay người dùng được (xem ltIsTrusted)
  ltOnTrustedClick(button, () => {
    if (ctl.getState().wanted) toggleMenu(menu, button);
    else ctl.toggle();
  });

  function paintCaption(c) {
    if (!c) {
      subs.hidden = true;
      srcLine.textContent = '';
      dstSolid.data = '';
      dstPend.textContent = '';
      return;
    }
    srcLine.textContent = c.src;
    dstSolid.data = c.dstFinal;
    dstPend.textContent = c.dstPending;
    subs.hidden = !(c.src || c.dstFinal || c.dstPending);
  }

  const renewText = (buckets) => {
    const plus = (buckets || []).find((b) => b.source === 'plus_month' && b.expires_at > Date.now());
    return plus ? t('lt_out_note', { date: ltFormatDate(plus.expires_at, getLocale()) }) : '';
  };

  function buildOverlay(v) {
    const buy = () => ltOpenCheckout(v.trial ? 'plusMonthly' : 'pack', 'translate_out'); // hết lần thử: gói chính, không phải gói thêm
    if (v.dialog === 'upsell') {
      return buildLtUpsell(doc, { onClose: ctl.closeDialog, onHaveKey: ctl.openPopup, onTrial: ctl.startTrial, trialAvail: v.trialAvail });
    }
    if (v.dialog === 'consent') return ltConsentDialog(doc, { onAgree: () => { void ctl.agree(); }, onCancel: ctl.closeDialog, privacyUrl: LT_PRIVACY_URL });
    if (v.dialog === 'speed') return ltSpeedDialog(doc, v.rate, ctl.setSpeedTo1AndStart, ctl.closeDialog);
    if (v.notice) return ltNoticeCard(doc, v.notice, ctl.closeDialog);
    if (v.state === 'out') return ltOutCard(doc, v.trial ? '' : renewText(v.buckets), buy, v.trial);
    if (v.state === 'paused') return ltPausedCard(doc, v.rate, ctl.backTo1x);
    if (v.state === 'error') return ltErrorCard(doc);
    if (v.state === 'connecting') return ltConnectingPill(doc);
    if (v.state === 'ad') return ltAdPill(doc);
    return null;
  }

  function render(v) {
    const on = v.wanted;
    button.classList.toggle('lt-on', on && v.state !== 'out');
    button.classList.toggle('lt-dim', on && v.state === 'out');
    button.classList.toggle('lt-locked', v.state === 'locked');
    dot.className = 'lt-dot' + (on && v.state !== 'out' ? ` lt-dot-on ${LT_DOT_BY_STATE[v.state] || ''}` : '');
    time.textContent = on && v.remainingS !== null ? ltFormatDuration(v.remainingS, t('lt_min')) : '';
    time.classList.toggle('lt-low', v.state === 'low' || v.state === 'out');
    button.dataset.ltState = v.state; // quan sát được từ test / gỡ lỗi (không chứa dữ liệu người dùng)
    button.dataset.ltCapture = v.captureMode || '';
    button.dataset.ltRebuilds = String(v.captureRebuilds || 0);
    if (v.settings) {
      updateMenu(v.settings);
      subs.style.setProperty('--lt-scale', String(LT_SIZE_SCALE[v.settings.size] || 1));
      subs.classList.toggle('lt-no-src', !v.settings.showOriginal);
    }
    if (wrapper) wrapper.classList.toggle('pb-lt-on', on && v.state !== 'out');
    if (!on) subs.hidden = true;

    const key = ltOverlayKey(v);
    if (key !== overlayKey) {
      overlayKey = key;
      layer.querySelector(':scope > .lt-main')?.remove();
      const node = key ? buildOverlay(v) : null;
      if (node) {
        node.classList.add('lt-main');
        layer.appendChild(node);
      }
    }
    if (v.banner && !bannerNode) {
      bannerNode = ltLowBanner(doc, () => ltOpenCheckout('pack', 'translate_low'), ctl.dismissLow);
      layer.appendChild(bannerNode);
    } else if (!v.banner && bannerNode) {
      bannerNode.remove();
      bannerNode = null;
    }
  }

  void getLtSettings().then(updateMenu);

  return {
    button,
    menus: [menu],
    /** Gắn phần nằm trong khung PiP (phụ đề + lớp thẻ) và nhãn "Dịch tạm dừng" cho menu tốc độ. */
    attach(wrap) {
      wrapper = wrap;
      wrap.append(subs, layer);
      for (const opt of speedMenu ? speedMenu.querySelectorAll('.speed-opt') : []) {
        if (Number(opt.dataset.rate) <= LT_MAX_RATE) continue;
        opt.classList.add('lt-fast');
        opt.appendChild(ltEl(doc, 'span', 'lt-sp-tag', t('lt_speed_tag')));
      }
    },
    dispose() {
      ctl.dispose();
      subs.remove();
      layer.remove();
      if (wrapper) wrapper.classList.remove('pb-lt-on');
    },
  };
}

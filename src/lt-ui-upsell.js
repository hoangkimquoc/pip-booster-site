/**
 * lt-ui-upsell.js — Màn giới thiệu + 3 gói (Plus tháng, Plus năm, gói 10 giờ) phủ cửa sổ PiP khi chưa mua.
 * Bấm gói = mở link checkout Polar (lt-config.js ltCheckoutUrl) ở tab mới. Chữ bán hàng là bản nháp (Pha 5 chốt).
 */

import { icons } from './icons.js';
import { t } from './i18n.js';
import { ltCheckoutUrl } from './lt-config.js';
import { ltEl, ltIcon, ltImg, ltOnTrustedClick } from './lt-ui-parts.js';
import { track } from './analytics.js';

const LT_PLANS = [{ n: 1, key: 'plusMonthly' }, { n: 2, key: 'plusYearly' }, { n: 3, key: 'pack' }];

/** Mở link mua một gói (dùng chung với nút "Mua thêm giờ"). */
export function ltOpenCheckout(plan, surface) {
  track('upgrade_clicked', { surface, feature: 'translate' });
  const url = ltCheckoutUrl(plan);
  if (url) window.open(url, '_blank', 'noopener');
}

/**
 * @param {{ onClose: () => void, onHaveKey: () => void, onTrial?: () => void, trialAvail?: boolean }} handlers
 *   trialAvail: relay nói còn thử được ⇒ thêm nút "Dùng thử 5 phút" vào hàng chân (không đổi bố cục 3 gói)
 */
export function buildLtUpsell(doc, { onClose, onHaveKey, onTrial = () => {}, trialAvail = false }) {
  const up = ltEl(doc, 'div', 'lt-up');

  const eye = ltEl(doc, 'div', 'lt-eye');
  const close = ltEl(doc, 'button', 'lt-xx');
  close.type = 'button';
  close.setAttribute('aria-label', t('close'));
  close.appendChild(ltIcon(doc, icons.x(16)));
  close.addEventListener('click', (e) => { e.stopPropagation(); onClose(); });
  eye.append(ltImg(doc, 'emblem-48', 24), ltEl(doc, 'span', '', `[ ${t('lt_up_eye')} ]`), close);

  const top = ltEl(doc, 'div', 'lt-top');
  const h2 = ltEl(doc, 'h2', '', t('lt_up_h1'));
  h2.appendChild(ltEl(doc, 'em', '', t('lt_up_h2')));
  const hero = ltEl(doc, 'div', 'lt-hero');
  hero.appendChild(ltImg(doc, 'hero-340', 84));
  top.append(h2, hero);

  const plans = ltEl(doc, 'div', 'lt-plans');
  for (const { n, key } of LT_PLANS) {
    const card = ltEl(doc, 'button', n === 1 ? 'lt-plan lt-main' : 'lt-plan');
    card.type = 'button';
    if (n === 2) {
      const badge = ltEl(doc, 'div', 'lt-bv');
      badge.append(ltImg(doc, 'badge-best-value-48', 16), ltEl(doc, 'span', '', t('lt_best')));
      card.appendChild(badge);
    }
    const price = ltEl(doc, 'div', 'lt-pr', `${t(`lt_p${n}_price`)} `);
    price.appendChild(ltEl(doc, 'small', '', t(`lt_p${n}_unit`)));
    card.append(ltEl(doc, 'div', 'lt-n', t(`lt_p${n}_name`)), price, ltEl(doc, 'div', 'lt-ds', t(`lt_p${n}_desc`)));
    ltOnTrustedClick(card, () => ltOpenCheckout(key, 'translate_upsell'));
    plans.appendChild(card);
  }

  const foot = ltEl(doc, 'div', 'lt-foot');
  const haveKey = ltEl(doc, 'button', '', t('lt_have_key'));
  haveKey.type = 'button';
  ltOnTrustedClick(haveKey, () => {
    haveKey.textContent = t('lt_key_hint');
    haveKey.className = 'lt-hint';
    onHaveKey();
  });
  const later = ltEl(doc, 'button', 'lt-later', t('lt_not_now'));
  later.type = 'button';
  later.addEventListener('click', (e) => { e.stopPropagation(); onClose(); });
  foot.appendChild(haveKey);
  if (trialAvail) {
    const trial = ltEl(doc, 'button', 'lt-btn-sec lt-trial', t('lt_trial_btn'));
    trial.type = 'button';
    ltOnTrustedClick(trial, onTrial);
    foot.appendChild(trial);
  }
  foot.appendChild(later);

  up.append(eye, top, plans, foot);
  return up;
}

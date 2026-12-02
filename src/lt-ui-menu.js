/**
 * lt-ui-menu.js — Menu cài đặt dịch trong toolbar PiP: ngôn ngữ nói, dịch sang, cỡ chữ, hiện dòng gốc (+ nút dừng dịch).
 * Lưu qua lt-settings.js; controller nghe storage nên đổi ngôn ngữ giữa chừng tự mở lại phiên với ngôn ngữ mới.
 */

import { icons } from './icons.js';
import { t } from './i18n.js';
import { LT_LANGUAGE_NAMES, LT_SOURCE_CODES, LT_TARGET_CODES, LT_TEXT_SIZES } from './lt-config.js';
import { saveLtSettings } from './lt-settings.js';
import { ltEl } from './lt-ui-parts.js';

function ltSelectRow(doc, label, onPick) {
  const row = ltEl(doc, 'div', 'lt-mrow');
  const wrap = ltEl(doc, 'span', 'lt-selwrap');
  const select = ltEl(doc, 'select', 'lt-sel');
  const caret = ltEl(doc, 'span');
  caret.style.display = 'inline-flex';
  caret.innerHTML = icons.caretDown(12); // SVG tĩnh
  select.addEventListener('change', () => onPick(select.value));
  select.addEventListener('click', (e) => e.stopPropagation());
  wrap.append(select, caret);
  row.append(ltEl(doc, 'span', '', label), wrap);
  return { row, select };
}

function ltFillSelect(select, codes, current, nameOf) {
  select.textContent = '';
  for (const code of codes) {
    const opt = select.ownerDocument.createElement('option');
    opt.value = code;
    opt.textContent = nameOf(code);
    opt.selected = code === current;
    select.appendChild(opt);
  }
}

/**
 * @param {Document} doc
 * @param {{ onStop: () => void }} handlers
 * @returns {{ menu: HTMLElement, update: (settings: object) => void }}
 */
export function buildLtMenu(doc, { onStop }) {
  const menu = ltEl(doc, 'div', 'pb-menu lt-menu');
  menu.id = 'lt-menu';
  menu.addEventListener('click', (e) => e.stopPropagation());

  const spoken = ltSelectRow(doc, t('lt_spoken'), (source) => { void saveLtSettings({ source }); });
  const target = ltSelectRow(doc, t('lt_target'), (value) => { void saveLtSettings({ target: value }); });

  const sizeRow = ltEl(doc, 'div', 'lt-mrow');
  const seg = ltEl(doc, 'span', 'lt-seg');
  const segButtons = LT_TEXT_SIZES.map((size) => {
    const b = ltEl(doc, 'button', '', size);
    b.type = 'button';
    b.addEventListener('click', () => { void saveLtSettings({ size }); });
    seg.appendChild(b);
    return b;
  });
  sizeRow.append(ltEl(doc, 'span', '', t('lt_size')), seg);

  const origRow = ltEl(doc, 'div', 'lt-mrow');
  const sw = ltEl(doc, 'button', 'lt-sw');
  sw.type = 'button';
  sw.setAttribute('role', 'switch');
  origRow.append(ltEl(doc, 'span', '', t('lt_orig')), sw);

  const stopRow = ltEl(doc, 'div', 'lt-mrow');
  const stop = ltEl(doc, 'button', 'lt-btn-sec', t('lt_stop'));
  stop.type = 'button';
  stop.style.width = '100%';
  stop.addEventListener('click', () => { menu.classList.remove('open'); onStop(); });
  stopRow.appendChild(stop);
  stopRow.style.cssText = 'height:auto;padding:4px 4px 2px';

  let current = null;
  sw.addEventListener('click', () => { void saveLtSettings({ showOriginal: !(current && current.showOriginal) }); });
  menu.append(spoken.row, target.row, sizeRow, origRow, stopRow);

  return {
    menu,
    update(settings) {
      current = settings;
      ltFillSelect(spoken.select, LT_SOURCE_CODES.filter((c) => c !== settings.target), settings.source,
        (c) => (c === 'auto' ? t('lt_auto') : LT_LANGUAGE_NAMES[c]));
      ltFillSelect(target.select, LT_TARGET_CODES.filter((c) => c !== settings.source), settings.target, (c) => LT_LANGUAGE_NAMES[c]);
      segButtons.forEach((b) => b.classList.toggle('lt-act', b.textContent === settings.size));
      sw.classList.toggle('lt-act', settings.showOriginal);
      sw.setAttribute('aria-checked', String(settings.showOriginal));
    },
  };
}

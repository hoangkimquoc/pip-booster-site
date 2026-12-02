/**
 * pip-toolbar.js — Lắp toolbar điều khiển cho PiP window và Cinema.
 *
 * Hàng 1 (phát):      [prev] -10s · play · +10s [next] · · · volume · đóng
 * Hàng 2 (hành động): tốc độ [size] · phụ đề · quan tâm/không · · · score · [tải] · tra phim
 * Container query (pip-styles.js) thu gọn khi hẹp, gộp 1 hàng khi rộng (cinema).
 *
 * Vòng đời: listener gắn lên video/document dùng chung một AbortController.
 * Luôn gắn/gỡ qua attachToolbar() → hàm gỡ trả về sẽ dispose (gỡ listener, dừng
 * bản ghi download) — bắt buộc khi chuyển reel hoặc đóng, tránh rò listener.
 */

import { icons } from './icons.js';
import { t } from './i18n.js';
import { anchorMenu, makeBtn } from './toolbar-dom-helpers.js';
import { PRODUCT_CONFIG } from './product-config.js';
import { buildProgressBar } from './toolbar-progress-bar.js';
import { buildScoreBadge } from './toolbar-score-badge.js';
import { buildMovieLookup } from './toolbar-movie-panel.js';
import { buildReelActionControls } from './toolbar-reel-actions.js';
import { buildYoutubeTools } from './toolbar-youtube-tools.js';
import { buildNetflixTools } from './toolbar-netflix-tools.js';
import { enableTapToToggle } from './toolbar-tap-toggle.js';
import { enableWheelNav, watchWheelNavSetting, wheelNavAllowedHere } from './toolbar-wheel-nav.js';
import { maybeShowWheelHint } from './toolbar-wheel-hint.js';
import { buildVolumeControl } from './toolbar-volume-control.js';
import { buildDownloadButton } from './toolbar-download-button.js';
import { track } from './analytics.js';
import { platformSupports } from './platform.js';
import { markUserPause } from './page-pause-guard.js';
import { seekVideo, setVideoRate } from './video-control.js';
import { buildLiveTranslate } from './lt-ui.js';
import { ltAvailable } from './lt-config.js';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const SEEK_STEP_S = 10;

/** Preset tỉ lệ/size cửa sổ — bấm để resizeTo nhanh (khỏi kéo góc). */
const SIZE_PRESETS = [
  { key: 'size_portrait', w: 360, h: 640 },
  { key: 'size_square', w: 440, h: 440 },
  { key: 'size_landscape', w: 560, h: 315 },
];

/**
 * Tạo toolbar. Gắn vào khung bằng attachToolbar().
 * @param {HTMLVideoElement} video - video gốc từ Facebook
 * @param {{ document: Document, close: Function, resizeTo?: Function }} host - PiP window (hoặc giả lập của Cinema)
 * @param {{ isPro?: boolean, reelContainer?: Element, showSize?: boolean, onNav?: Function|null }} opts
 */
export function buildToolbar(video, host, opts = {}) {
  const { isPro = false, reelContainer = document.body, showSize = true, onNav = null, liveTranslate = false } = opts;
  const doc = host.document;
  const lifetime = new AbortController();
  const listen = (target, type, fn, opts) => target.addEventListener(type, fn, { ...opts, signal: lifetime.signal });

  const toolbar = doc.createElement('div');
  toolbar.id = 'pip-toolbar';
  toolbar.appendChild(buildProgressBar(doc, video, listen));

  // --- Menu nổi: mở cái này thì đóng các cái khác ---
  const menus = [];
  const closeMenus = (except) => menus.forEach((m) => { if (m && m !== except) m.classList.remove('open'); });
  const toggleMenu = (menu, btn) => {
    const willOpen = !menu.classList.contains('open');
    closeMenus();
    if (willOpen) {
      menu.classList.add('open');
      anchorMenu(menu, btn);
    }
  };
  const bindMenu = (btn, menu) => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu(menu, btn);
  });

  const nav = typeof onNav === 'function' ? (direction) => {
    track('reel_navigated', { direction });
    onNav(direction);
  } : null;

  const playback = buildPlaybackButtons(doc, video, nav, listen);
  const volume = buildVolumeControl(doc, video, listen);
  const speed = buildSpeedControl(doc, video, listen);
  const size = showSize ? buildSizeControl(doc, host) : null;
  const score = platformSupports('score') ? buildScoreBadge(doc, reelContainer) : null;
  // Bản Chrome Web Store: không có tải video (module bị loại khỏi bundle →
  // chỉ tham chiếu buildDownloadButton khi cờ bật).
  const download = PRODUCT_CONFIG.features.download ? buildDownloadButton(doc, video) : null;
  const movie = platformSupports('movieLookup') ? buildMovieLookup(doc, { isPro, reelContainer }) : null;
  const reelActions = platformSupports('reelActions') ? buildReelActionControls(doc, { video, onNav, closeMenus }) : null;
  // Công cụ riêng theo nền tảng (YouTube / Netflix): { buttons, menus, overlays? }
  const siteTools = platformSupports('youtubeTools') ? buildYoutubeTools(doc, { video, closeMenus, listen, isPro })
    : platformSupports('netflixTools') ? buildNetflixTools(doc, { video, closeMenus, listen })
    : null;
  // Live Translate: chỉ trong cửa sổ PiP, nền tảng đã đo bắt được âm thanh, bản build có relay
  const lt = liveTranslate && platformSupports('liveTranslate') && ltAvailable()
    ? buildLiveTranslate(doc, { video, toggleMenu, speedMenu: speed.menu }) : null;

  menus.push(speed.menu, ...(lt ? lt.menus : []), score && score.breakdownEl, reelActions && reelActions.ccMenu, ...(siteTools ? siteTools.menus : []));
  bindMenu(speed.button, speed.menu);
  if (size) {
    menus.push(size.menu);
    bindMenu(size.button, size.menu);
  }
  // Chi tiết điểm (số liệu tạo nên điểm) — miễn phí cho mọi người
  if (score) bindMenu(score.badge, score.breakdownEl);

  const btnClose = makeBtn(doc, icons.x(), t('close'));
  btnClose.classList.add('tb-close');
  btnClose.addEventListener('click', () => host.close());

  const row1 = makeRow(doc, [...playback, spacer(doc), volume, btnClose]);
  const row2 = makeRow(doc, [
    ...placeAfterCaptions([speed.button, size && size.button, ...(reelActions ? reelActions.buttons : []), ...(siteTools ? siteTools.buttons : [])], lt && lt.button),
    spacer(doc), score && score.badge, download && download.button, movie && movie.button,
  ]);

  // 2 hàng trong 1 khung → CSS gộp thành 1 hàng khi toolbar rộng
  const rows = doc.createElement('div');
  rows.className = 'toolbar-rows';
  rows.append(row1, row2);
  toolbar.appendChild(rows);

  listen(doc, 'click', () => closeMenus());

  const closeOpenMenus = () => {
    const anyOpen = menus.some((m) => m && m.classList.contains('open'));
    closeMenus();
    return anyOpen;
  };
  const tapFlash = enableTapToToggle(doc, video, listen, closeOpenMenus);

  // Cuộn chuột = chuyển video (feed dọc) — chỉ khi có nav + nền tảng cho phép; công tắc trong popup
  const wheelSetting = nav && wheelNavAllowedHere() ? watchWheelNavSetting() : null;
  if (wheelSetting) {
    toolbar._attachWheel = (wrapper) => {
      enableWheelNav(wrapper, nav, { listen, isEnabled: wheelSetting.isEnabled });
      maybeShowWheelHint(wrapper, { listen, isEnabled: wheelSetting.isEnabled });
    };
  }

  // Panel/menu nổi nằm ngoài toolbar (con trực tiếp của wrapper) để định vị tự do
  toolbar._overlays = [...menus, movie && movie.panel, tapFlash, ...(siteTools?.overlays || [])].filter(Boolean);
  if (lt) toolbar._attachLt = (wrapper) => lt.attach(wrapper);
  toolbar._dispose = () => {
    lt?.dispose();
    lifetime.abort();
    wheelSetting?.dispose();
    download?.stop();
  };
  return toolbar;
}

/**
 * Gắn toolbar + các panel nổi vào wrapper.
 * @returns {() => void} hàm gỡ: dispose + xoá khỏi DOM
 */
export function attachToolbar(wrapper, toolbar) {
  wrapper.appendChild(toolbar);
  toolbar._overlays.forEach((el) => wrapper.appendChild(el));
  toolbar._attachWheel?.(wrapper);
  toolbar._attachLt?.(wrapper);
  return () => {
    toolbar._dispose();
    [toolbar, ...toolbar._overlays].forEach((el) => el.remove());
  };
}

// ---------------------------------------------------------------------------
// Các cụm điều khiển
// ---------------------------------------------------------------------------

function spacer(doc) {
  const el = doc.createElement('div');
  el.className = 'spacer';
  return el;
}

/** Nút dịch đứng ngay sau nút phụ đề (.yt-cc) như mockup; không có nút phụ đề thì xuống cuối hàng. */
function placeAfterCaptions(buttons, ltButton) {
  if (!ltButton) return buttons;
  const at = buttons.findIndex((b) => b && b.classList && b.classList.contains('yt-cc'));
  const out = [...buttons];
  out.splice(at < 0 ? out.length : at + 1, 0, ltButton);
  return out;
}

function makeRow(doc, kids) {
  const row = doc.createElement('div');
  row.className = 'toolbar-row';
  row.append(...kids.filter(Boolean));
  return row;
}

/** [prev] · -10s · play/pause · +10s · [next] — prev/next chỉ khi có nav. */
function buildPlaybackButtons(doc, video, nav, listen) {
  const btnPlayPause = makeBtn(doc, video.paused ? icons.play() : icons.pause(), t('play_pause'));
  btnPlayPause.id = 'btn-playpause';
  btnPlayPause.addEventListener('click', () => {
    if (video.paused) video.play().catch(() => {});
    else {
      markUserPause(video);
      video.pause();
    }
  });
  listen(video, 'play', () => { btnPlayPause.innerHTML = icons.pause(); });
  listen(video, 'pause', () => { btnPlayPause.innerHTML = icons.play(); });

  const btnRewind = makeBtn(doc, icons.arrowCounterClockwise(), t('rewind'));
  btnRewind.addEventListener('click', () => {
    seekVideo(video, video.currentTime - SEEK_STEP_S);
  });

  const btnForward = makeBtn(doc, icons.arrowClockwise(), t('forward'));
  btnForward.addEventListener('click', () => {
    seekVideo(video, video.currentTime + SEEK_STEP_S);
  });

  if (typeof nav !== 'function') return [btnRewind, btnPlayPause, btnForward];

  const btnPrev = makeBtn(doc, icons.skipBack(), t('prev_video'));
  btnPrev.addEventListener('click', () => nav('prev'));
  const btnNext = makeBtn(doc, icons.skipForward(), t('next_video'));
  btnNext.addEventListener('click', () => nav('next'));
  return [btnPrev, btnRewind, btnPlayPause, btnForward, btnNext];
}

/** Nút tốc độ (kèm nhãn tốc độ hiện tại) + menu chọn. */
function buildSpeedControl(doc, video, listen) {
  const button = makeBtn(doc, icons.gauge() + '<span class="speed-label">1x</span>', t('speed'));
  button.id = 'btn-speed';

  const menu = doc.createElement('div');
  menu.id = 'speed-menu';
  // Đồng bộ nhãn + mục đang chọn theo tốc độ thật (đổi từ menu, phím tắt trang, nhớ theo kênh…)
  const sync = () => {
    const s = video.playbackRate;
    menu.querySelectorAll('.speed-opt').forEach((o) => o.classList.toggle('active', o.dataset.rate === String(s)));
    button.dataset.tip = `${t('speed')}: ${s}x`;
    const lbl = button.querySelector('.speed-label');
    if (lbl) lbl.textContent = `${s}x`;
  };
  for (const s of SPEEDS) {
    const opt = doc.createElement('button');
    opt.className = 'speed-opt';
    opt.dataset.rate = String(s);
    opt.textContent = `${s}x`;
    opt.addEventListener('click', () => {
      setVideoRate(video, s);
      menu.classList.remove('open');
      sync();
    });
    menu.appendChild(opt);
  }
  listen(video, 'ratechange', sync);
  sync();
  return { button, menu };
}

/** Preset kích thước cửa sổ PiP (Cinema không dùng — overlay full màn hình). */
function buildSizeControl(doc, host) {
  const button = makeBtn(doc, icons.frameCorners(), t('size'));
  button.classList.add('tb-size');

  const menu = doc.createElement('div');
  menu.id = 'size-menu';
  for (const p of SIZE_PRESETS) {
    const opt = doc.createElement('button');
    opt.className = 'size-opt';
    opt.textContent = t(p.key);
    opt.addEventListener('click', () => {
      try { host.resizeTo(p.w, p.h); } catch { /* noop */ }
      menu.querySelectorAll('.size-opt').forEach((o) => o.classList.remove('active'));
      opt.classList.add('active');
      menu.classList.remove('open');
    });
    menu.appendChild(opt);
  }
  return { button, menu };
}

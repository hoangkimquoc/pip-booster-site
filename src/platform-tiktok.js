/**
 * platform-tiktok.js — Hợp đồng nền tảng cho TikTok web (www.tiktok.com).
 *
 * Cấu trúc DOM thật (For You `/foryou`, `/` và trang 1 video `/@user/video/<id>`):
 *   article[data-e2e="recommend-list-item-container"]#one-column-item-<n>
 *     section[data-e2e="feed-video"]#media-card-<n>
 *       div.xgplayer-container.tiktok-web-player#xgwrapper-0-<videoId> > div > video
 *     [data-e2e="like-count"] · [data-e2e="comment-count"]
 *     [data-e2e="favorite-count"] · [data-e2e="share-count"]
 *     [data-e2e="sponsored-tag"] (chỉ bài quảng cáo)
 *   Nút chuyển bài: [data-e2e="feed-navigation-next"], [data-e2e="feed-navigation-prev"]
 */

import { parseVnNumber } from './fb-adapter.js';
import { elInViewport } from './reel-nav.js';

const TT_ARTICLE_SEL = 'article[data-e2e="recommend-list-item-container"], article';
const TT_FEED_VIDEO_SEL = 'section[data-e2e="feed-video"]';
const TT_AD_SEL = '[data-e2e="sponsored-tag"]';
const TT_NEXT_SELECTORS = ['[data-e2e="feed-navigation-next"]'];
const TT_PREV_SELECTORS = ['[data-e2e="feed-navigation-prev"]'];

/** Lưu id khung xgwrapper-0-<videoId> lên thẻ <video> trước khi video bị dời sang PiP/Cinema. */
function ttTagVideoWrapper(container, video) {
  if (!video || !container || typeof container.querySelector !== 'function') return;
  const wrap = video.closest?.('[id^="xgwrapper-"]') || container.querySelector('[id^="xgwrapper-"]');
  if (wrap && wrap.id) video.__ttWrapperId = wrap.id;
}

function ttFindContainers() {
  const out = [];
  for (const sec of document.querySelectorAll(TT_FEED_VIDEO_SEL)) {
    const v = sec.querySelector('video');
    if (v) {
      ttTagVideoWrapper(sec, v);
      out.push(sec);
    }
  }
  return out;
}

function ttFindVideo(c) {
  if (!c || typeof c.querySelector !== 'function') return null;
  const v = c.querySelector('video');
  if (v) ttTagVideoWrapper(c, v);
  return v;
}

function ttReadCount(article, e2e) {
  if (!article || typeof article.querySelector !== 'function') return null;
  const el = article.querySelector(`[data-e2e="${e2e}"]`);
  if (!el) return null;
  const n = parseVnNumber((el.textContent || '').trim());
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

function ttGetStats(c) {
  const article = c && typeof c.closest === 'function' ? c.closest('article') : null;
  if (!article) return { views: null, likes: null, comments: null, shares: null, saves: null };
  const likes = ttReadCount(article, 'like-count');
  const comments = ttReadCount(article, 'comment-count');
  const saves = ttReadCount(article, 'favorite-count');
  const shares = ttReadCount(article, 'share-count');
  return { views: null, likes, comments, shares, saves };
}

/** Xác định article hiện tại: từ video trong DOM, theo id xgwrapper-0-<id> khi video ở PiP, hoặc bài đang hiển thị. */
function ttFindCurrentArticle(video) {
  if (video && typeof video.closest === 'function') {
    const direct = video.closest('article');
    if (direct) return direct;
  }
  if (video && video.__ttWrapperId) {
    const wrap = document.getElementById(video.__ttWrapperId);
    const byId = wrap && wrap.closest('article');
    if (byId) return byId;
  }
  // Khi video đã dời sang PiP mà chưa gắn __ttWrapperId: khung xgwrapper-0-<id> trong trang bị rỗng <video>
  for (const wrap of document.querySelectorAll('[id^="xgwrapper-"]')) {
    if (!wrap.querySelector('video')) {
      const art = wrap.closest('article');
      if (art) return art;
    }
  }
  for (const art of document.querySelectorAll(TT_ARTICLE_SEL)) {
    if (elInViewport(art)) return art;
  }
  return null;
}

function ttHasVisibleNavBtn(dir) {
  const sels = dir === 'next' ? TT_NEXT_SELECTORS : TT_PREV_SELECTORS;
  for (const sel of sels) {
    for (const b of document.querySelectorAll(sel)) {
      if (elInViewport(b)) return true;
    }
  }
  return false;
}

/**
 * Khi nút feed-navigation-next/prev bị ẩn (lúc video ở PiP/Cinema hoặc trang không hiện nút),
 * cuộn article kế/trước vào giữa màn hình. Nếu nút đang hiển thị thì nhường cho nextSelectors/prevSelectors
 * để swapToAdjacentReel bấm nút và swap thẻ <video> mới vào PiP/Cinema.
 */
function ttNavigate(dir, video) {
  if (ttHasVisibleNavBtn(dir)) return false;
  const articles = [...document.querySelectorAll(TT_ARTICLE_SEL)];
  if (!articles.length) return false;
  const current = ttFindCurrentArticle(video);
  const idx = current ? articles.indexOf(current) : -1;
  if (idx < 0) return false;
  const target = articles[idx + (dir === 'next' ? 1 : -1)];
  if (!target || typeof target.scrollIntoView !== 'function') return false;
  target.scrollIntoView({ block: 'center' });
  return 'scrolled';
}

function ttFindVisibleAd() {
  for (const el of document.querySelectorAll(TT_AD_SEL)) {
    if (elInViewport(el)) return el;
  }
  return null;
}

/** Hồ sơ điểm neo TikTok (mốc [p10, p50, p90] đo từ test/fixtures/score-samples/tiktok.json). */
const TT_SCORE_SIGNALS = [
  { key: 'likes', weight: 0.35, value: (s) => s.likes, anchors: [2556, 48500, 548600] },
  {
    key: 'sharePerLike',
    weight: 0.30,
    value: (s) => (s.likes > 0 && s.shares != null ? s.shares / s.likes : null),
    anchors: [0.0738, 0.1879, 0.8095],
  },
  {
    key: 'savePerLike',
    weight: 0.20,
    value: (s) => (s.likes > 0 && s.saves != null ? s.saves / s.likes : null),
    anchors: [0.0439, 0.0795, 0.1604],
  },
  {
    key: 'commentPerLike',
    weight: 0.15,
    value: (s) => (s.likes > 0 && s.comments != null ? s.comments / s.likes : null),
    anchors: [0.0029, 0.0098, 0.0228],
  },
];
// 4 tín hiệu nghịch tương quan co điểm mạnh hơn → giãn 1.75 (đo trên fixtures: p90 ≈ 7.5–8, trung vị ≈ 5).
export const TT_SCORE_PROFILE = { signals: TT_SCORE_SIGNALS, spread: 1.75 };

export const tiktokPlatform = {
  id: 'tiktok',
  matches: (host) => /(^|\.)tiktok\.com$/.test(host),
  findContainers: ttFindContainers,
  findVideo: ttFindVideo,
  getStats: ttGetStats,
  scoreProfile: TT_SCORE_PROFILE,
  nextSelectors: TT_NEXT_SELECTORS,
  prevSelectors: TT_PREV_SELECTORS,
  navigate: ttNavigate,
  findVisibleAd: ttFindVisibleAd,
  subtitles: null,
  features: {
    score: true,
    autoNext: true,
    skipAds: true,
    skipBoring: false,
    reelActions: false,
    movieLookup: false,
    partLinks: false,
    wheelNav: true,
  },
};

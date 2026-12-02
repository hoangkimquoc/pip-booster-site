/**
 * platform-x.js — Hợp đồng nền tảng cho X / Twitter (x.com, twitter.com).
 *
 * X có 2 giao diện DOM thật, hỗ trợ đồng thời cả hai:
 * 1) Chưa đăng nhập (giao diện mới 2026, Tailwind/atomic, KHÔNG có data-testid):
 *    ul > li > div[role=link] > article
 *      … div 568x479 > div 520x479 > div×5 520x293 > video (blob MSE)
 *      a[href*="/status/<id>"]
 *      nút có aria-label + innerText số: [aria-label="Reply"] "108" · [aria-label="Repost"] "173"
 *        · [aria-label="Like"] "1K" · [aria-label="View count"] "<số>"
 * 2) Đã đăng nhập (có data-testid):
 *    article[data-testid="tweet"] … [data-testid="videoPlayer"] > [data-testid="videoComponent"] > div > div > video
 *    số liệu: [data-testid="reply|retweet|like|unlike"] aria-label "7222 Likes. Like" / "12 Replies. Reply"
 *    lượt xem: a[href$="/analytics"] aria-label "1084183 views. View post analytics"
 *    quảng cáo: span textContent đúng "Ad" / "Promoted" / "Quảng cáo" trong article
 *
 * Ghi chú:
 *  - Cuộn trang khi video ở PiP → X tự pause video → bật `features.resistPagePause` + `page-pause-shield.js` (MAIN world).
 *  - Một vài video có `textTracks` (phụ đề native) — chưa làm ở phase này, `subtitles: null`.
 */

import { parseVnNumber } from './fb-adapter.js';
import { outermostSameSizeFrame } from './video-frame.js';
import { elInViewport } from './reel-nav.js';

const XP_AD_RE = /^(ad|promoted|quảng cáo)$/i;
const XP_REPLY_RE = /^(?:reply|replies|trả lời|bình luận)$/i;
const XP_REPOST_RE = /^(?:repost|reposts|retweet|retweets|đăng lại)$/i;
const XP_LIKE_RE = /^(?:like|likes|unlike|thích|lượt thích)$/i;
const XP_VIEW_RE = /^(?:view count|views|lượt xem)$/i;

/** Lấy các thẻ <video> thuộc trực tiếp `article` này (không lấy video của quote article lồng bên trong). */
function xpOwnVideos(article) {
  if (!article || typeof article.querySelectorAll !== 'function') return [];
  return [...article.querySelectorAll('video')].filter((v) => {
    const owner = typeof v.closest === 'function' ? v.closest('article') : null;
    return !owner || owner === article;
  });
}

/** Đọc status id (hoặc href) từ a[href*="/status/"] thuộc `article`. */
function xpExtractStatusId(article) {
  if (!article || typeof article.querySelectorAll !== 'function') return null;
  for (const a of article.querySelectorAll('a[href*="/status/"]')) {
    if (a.closest?.('article') && a.closest('article') !== article) continue;
    const href = a.getAttribute('href') || '';
    const m = href.match(/\/status\/(\d+)/);
    if (m) return m[1];
    if (href) return href;
  }
  return null;
}

/** Lưu tham chiếu article + status id lên video và khung trước khi video dời sang PiP/Cinema. */
function xpTagArticle(article, frame, video) {
  const statusId = xpExtractStatusId(article);
  if (video) {
    if (article) video.__xpArticle = article;
    if (statusId) video.__xpStatusId = statusId;
  }
  if (frame) {
    if (article) frame.__xpArticle = article;
    if (statusId) frame.__xpStatusId = statusId;
  }
}

/**
 * Tìm khung video của `video` trong `article`:
 *  - Nếu có `[data-testid="videoPlayer"]` thuộc `article` → ưu tiên lấy nó (hoặc tổ tiên ngoài cùng cùng cỡ
 *    nếu bên ngoài còn wrapper `relative; z-index:0` + lớp phủ bấm-mở bài).
 *  - Không có `data-testid` → tổ tiên ngoài cùng của `video` (trong `article`) có kích thước ≈ `video`
 *    (cùng cách Threads `thFindVideoFrame` để nút PiP nổi trên lớp phủ media).
 */
function xpFindVideoFrame(article, video) {
  if (!video) return null;
  const player = typeof video.closest === 'function' ? video.closest('[data-testid="videoPlayer"]') : null;
  const validPlayer = player && (!article || typeof article.contains !== 'function' || article.contains(player))
    ? player
    : null;
  return outermostSameSizeFrame(video, article, validPlayer || video.parentElement)
    || validPlayer
    || ((video.parentElement && video.parentElement !== article) ? video.parentElement : article);
}

function xpFindContainers() {
  const out = [];
  for (const article of document.querySelectorAll('article')) {
    const videos = xpOwnVideos(article);
    if (videos.length !== 1) continue; // bỏ bài không có video hoặc bài nhiều video
    const video = videos[0];
    const frame = xpFindVideoFrame(article, video);
    if (frame) {
      xpTagArticle(article, frame, video);
      out.push(frame);
    }
  }
  return out;
}

function xpFindVideo(c) {
  if (!c || typeof c.querySelector !== 'function') return null;
  const v = c.querySelector('video');
  if (v) {
    const article = (typeof v.closest === 'function' && v.closest('article'))
      || (typeof c.closest === 'function' && c.closest('article'))
      || c.__xpArticle
      || null;
    xpTagArticle(article, c, v);
  }
  return v;
}

/**
 * Parse chuỗi số X ("1K", "1.2M", "7,222", "1084183", "1,2Tr") về số nguyên.
 * Lưu ý: khi không có hậu tố K/M/Tr/N, dấu phẩy/chấm trước đúng 3 chữ số ("7,222", "1,084,183")
 * là dấu phân cách nghìn → bỏ trước khi gọi `parseVnNumber` để "7,222" → 7222 (không thành 7.222).
 */
export function xpParseCount(raw) {
  if (typeof raw !== 'string') return null;
  const m = raw.trim().match(/(\d[\d.,]*\s*(?:Tr|K|M|N)?)/i);
  if (!m) return null;
  let token = m[1].replace(/\s/g, '');
  if (/[KMTrN]$/i.test(token)) {
    token = token.replace(/,(?=\d{3}[.,])/g, '');
  } else {
    token = token.replace(/[.,](?=\d{3}(?:\D|$))/g, '');
  }
  const n = parseVnNumber(token);
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/** Đọc số đứng đầu aria-label (vd "7222 Likes. Like", "7,222 Likes. Like", "1084183 views. View post analytics"). */
function xpLeadingAriaNumber(label) {
  if (typeof label !== 'string') return null;
  const m = label.trim().match(/^(\d[\d.,]*\s*(?:Tr|K|M|N)?)\b/i);
  return m ? xpParseCount(m[1]) : null;
}

/** Đọc số từ innerText/textContent của nút. */
function xpElementNumber(el) {
  if (!el) return null;
  const raw = (typeof el.innerText === 'string' && el.innerText.trim())
    ? el.innerText.trim()
    : (el.textContent || '').trim();
  if (!raw) return null;
  return xpParseCount(raw);
}

function xpReadBySelector(article, selector) {
  for (const el of article.querySelectorAll(selector)) {
    if (el.closest?.('.pipbooster-group')) continue;
    if (el.closest?.('article') && el.closest('article') !== article) continue;
    const aria = typeof el.getAttribute === 'function' ? el.getAttribute('aria-label') : '';
    const fromAria = xpLeadingAriaNumber(aria);
    if (fromAria != null) return fromAria;
    const fromText = xpElementNumber(el);
    if (fromText != null) return fromText;
  }
  return null;
}

function xpGetStats(c) {
  const article = (c && typeof c.closest === 'function' && c.closest('article')) || c?.__xpArticle || null;
  if (!article || typeof article.querySelectorAll !== 'function') {
    return { views: null, likes: null, comments: null, shares: null };
  }

  // 1) Ưu tiên giao diện có data-testid + link analytics (đọc số đầu aria-label trước, fallback innerText)
  let comments = xpReadBySelector(article, '[data-testid="reply"]');
  let shares = xpReadBySelector(article, '[data-testid="retweet"], [data-testid="unretweet"]');
  let likes = xpReadBySelector(article, '[data-testid="like"], [data-testid="unlike"]');
  let views = xpReadBySelector(article, 'a[href$="/analytics"]');

  // 2) Fallback giao diện mới không có data-testid: nút theo aria-label Reply|Repost|Like|View count (+ tiếng Việt)
  if (comments == null || shares == null || likes == null || views == null) {
    for (const el of article.querySelectorAll('[aria-label]')) {
      if (el.closest?.('.pipbooster-group')) continue;
      if (el.closest?.('article') && el.closest('article') !== article) continue;
      const label = (el.getAttribute('aria-label') || '').trim();
      if (!label) continue;
      const num = xpElementNumber(el) ?? xpLeadingAriaNumber(label);
      if (num == null) continue;
      if (comments == null && XP_REPLY_RE.test(label)) comments = num;
      else if (shares == null && XP_REPOST_RE.test(label)) shares = num;
      else if (likes == null && XP_LIKE_RE.test(label)) likes = num;
      else if (views == null && XP_VIEW_RE.test(label)) views = num;
    }
  }

  return { views, likes, comments, shares };
}

function xpFindCurrentArticle(video) {
  if (video && typeof video.closest === 'function') {
    const direct = video.closest('article');
    if (direct) return direct;
  }
  if (video && video.__xpStatusId) {
    for (const art of document.querySelectorAll('article')) {
      if (xpExtractStatusId(art) === video.__xpStatusId) return art;
    }
  }
  if (video && video.__xpArticle && video.__xpArticle.isConnected !== false) {
    return video.__xpArticle;
  }
  // Khi video đang ở PiP: khung đã chèn nút trong article tạm không còn <video>
  for (const art of document.querySelectorAll('article')) {
    if (art.querySelector('[data-pipbooster-injected]') && xpOwnVideos(art).length === 0) {
      return art;
    }
  }
  for (const art of document.querySelectorAll('article')) {
    if (xpOwnVideos(art).length === 1 && elInViewport(art)) {
      return art;
    }
  }
  return null;
}

function xpNavigate(dir, video) {
  const current = xpFindCurrentArticle(video);
  const videoArticles = [...document.querySelectorAll('article')].filter(
    (art) => art === current || xpOwnVideos(art).length === 1,
  );
  if (!videoArticles.length) return false;
  const idx = current ? videoArticles.indexOf(current) : -1;
  if (idx < 0) return false;
  const target = videoArticles[idx + (dir === 'next' ? 1 : -1)];
  if (!target || typeof target.scrollIntoView !== 'function') return false;
  const nextVideos = xpOwnVideos(target);
  if (nextVideos.length === 1) xpTagArticle(target, null, nextVideos[0]);
  target.scrollIntoView({ block: 'center' });
  return 'scrolled';
}

function xpFindVisibleAd() {
  for (const article of document.querySelectorAll('article')) {
    if (!elInViewport(article)) continue;
    for (const span of article.querySelectorAll('span')) {
      if (span.closest?.('.pipbooster-group')) continue;
      if (span.closest?.('article') && span.closest('article') !== article) continue;
      const text = (span.textContent || '').trim();
      if (XP_AD_RE.test(text)) return span;
    }
  }
  return null;
}

/**
 * Hồ sơ điểm neo X (mốc [p10, p50, p90] đo từ test/fixtures/score-samples/x.json).
 * Có views → reach=views + like/view + repost/view + reply/view.
 * Không có views → reach=likes + comment/like + share/like.
 * (X: comments = replies, shares = reposts.)
 */
export const XP_SCORE_PROFILE = [
  { key: 'views', weight: 0.35, value: (s) => (s.views > 0 ? s.views : null), anchors: [22000, 264000, 2300000] },
  {
    key: 'likePerView',
    weight: 0.25,
    value: (s) => (s.views > 0 && s.likes != null ? s.likes / s.views : null),
    anchors: [0.0005, 0.0024, 0.0169],
  },
  {
    key: 'repostPerView',
    weight: 0.25,
    value: (s) => {
      const sh = s.shares ?? s.reposts;
      return s.views > 0 && sh != null ? sh / s.views : null;
    },
    anchors: [0.0001, 0.0003, 0.0013],
  },
  {
    key: 'replyPerView',
    weight: 0.15,
    value: (s) => {
      const cm = s.comments ?? s.replies;
      return s.views > 0 && cm != null ? cm / s.views : null;
    },
    anchors: [0.0001, 0.0002, 0.0008],
  },
  // Fallback khi bài không có views
  { key: 'likesNoView', weight: 0.45, value: (s) => (!(s.views > 0) && s.likes > 0 ? s.likes : null), anchors: [13, 771, 22000] },
  {
    key: 'commentPerLike',
    weight: 0.25,
    value: (s) => {
      const cm = s.comments ?? s.replies;
      return !(s.views > 0) && s.likes > 0 && cm != null ? cm / s.likes : null;
    },
    anchors: [0.0208, 0.0805, 0.5437],
  },
  {
    key: 'sharePerLike',
    weight: 0.30,
    value: (s) => {
      const sh = s.shares ?? s.reposts;
      return !(s.views > 0) && s.likes > 0 && sh != null ? sh / s.likes : null;
    },
    anchors: [0.05, 0.122, 0.3333],
  },
];

export const xPlatform = {
  id: 'x',
  matches: (host) => /(^|\.)(x|twitter)\.com$/.test(host),
  findContainers: xpFindContainers,
  findVideo: xpFindVideo,
  getStats: xpGetStats,
  scoreProfile: XP_SCORE_PROFILE,
  nextSelectors: [],
  prevSelectors: [],
  navigate: xpNavigate,
  findVisibleAd: xpFindVisibleAd,
  subtitles: null,
  features: {
    score: true,
    autoNext: true,
    skipAds: true,
    resistPagePause: true,
    skipBoring: false,
    reelActions: false,
    movieLookup: false,
    partLinks: false,
    wheelNav: true,
  },
};

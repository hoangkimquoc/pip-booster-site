/**
 * platform-threads.js — Hợp đồng nền tảng cho Threads web (www.threads.com, www.threads.net).
 *
 * Cấu trúc DOM thật (2026-10-14, trang hồ sơ + feed):
 *   div[data-pagelet=threads_profile_posts_timeline] / feed
 *     div[data-virtualized=false]
 *       … div[data-pressable-container=true]          ← 1 bài
 *           … ~18 lớp div class atomic (x1n2onr6…) … video   ← MP4 trực tiếp (fbcdn), muted+paused mặc định
 *           a[href*="/post/"]                              ← link bài
 *           4 div[role=button] cuối bài: Like / Comment(Reply) / Repost / Share, innerText = số ("35","4","1","1"),
 *             nhãn nằm trong <svg> (aria-label hoặc <title>, có thể là tiếng Việt: Thích/Trả lời/Đăng lại/Chia sẻ)
 */

import { parseVnNumber } from './fb-adapter.js';
import { outermostSameSizeFrame } from './video-frame.js';
import { elInViewport } from './reel-nav.js';

const TH_POST_SEL = '[data-pressable-container]';
const TH_LIKE_RE = /like|thích/i;
const TH_COMMENT_RE = /comment|reply|trả lời|bình luận/i;
const TH_REPOST_RE = /repost|đăng lại/i;
const TH_SHARE_RE = /share|chia sẻ/i;

/** Lưu tham chiếu bài chứa video trước khi video dời sang PiP/Cinema. */
function thTagPost(post, frame, video) {
  if (post && video) video.__thPost = post;
  if (post && frame) frame.__thPost = post;
}

/**
 * Tìm phần tử cha NGOÀI CÙNG của `video` (bên trong `post`) còn kích thước ≈ `video`
 * để nút PiP bám trên khung video thay vì toàn bộ bài viết.
 * Phải là ngoài cùng: Threads lồng nhiều lớp `relative; z-index:0` (mỗi lớp = 1 stacking context) và đặt lớp phủ
 * bấm-mở-media (role=presentation) ở tầng trên → nút chèn ở khung trong cùng bị lớp phủ đè, bấm không được.
 */
function thFindVideoFrame(post, video) {
  if (!video) return null;
  return outermostSameSizeFrame(video, post)
    || ((video.parentElement && video.parentElement !== post) ? video.parentElement : post);
}

function thFindContainers() {
  const out = [];
  for (const post of document.querySelectorAll(TH_POST_SEL)) {
    const videos = post.querySelectorAll('video');
    if (videos.length !== 1) continue; // bỏ bài không có video hoặc bài nhiều video (carousel)
    const video = videos[0];
    const frame = thFindVideoFrame(post, video);
    if (frame) {
      thTagPost(post, frame, video);
      out.push(frame);
    }
  }
  return out;
}

function thFindVideo(c) {
  if (!c || typeof c.querySelector !== 'function') return null;
  const v = c.querySelector('video');
  if (v) {
    const post = (typeof c.closest === 'function' && c.closest(TH_POST_SEL)) || c.__thPost || null;
    thTagPost(post, c, v);
  }
  return v;
}

function thSvgLabel(btn) {
  if (!btn || typeof btn.querySelector !== 'function') return '';
  const svg = btn.querySelector('svg');
  const aria = svg ? svg.getAttribute('aria-label') : '';
  const titleEl = svg ? svg.querySelector('title') : null;
  const title = titleEl ? titleEl.textContent : '';
  const btnAria = typeof btn.getAttribute === 'function' ? btn.getAttribute('aria-label') : '';
  return [aria, title, btnAria].filter(Boolean).join(' ').trim();
}

function thButtonNumber(btn) {
  if (!btn) return null;
  // Ưu tiên innerText; loại bỏ nhãn <title> trong <svg> nếu innerText/textContent dính chữ ("Like35")
  const raw = (typeof btn.innerText === 'string' && btn.innerText.trim())
    ? btn.innerText.trim()
    : (btn.textContent || '').trim();
  if (!raw) return null;
  const m = raw.match(/(\d[\d.,]*\s*(?:Tr|K|M|N)?)\s*$/i) || raw.match(/(\d[\d.,]*\s*(?:Tr|K|M|N)?)/i);
  if (!m) return null;
  const n = parseVnNumber(m[1]);
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

function thGetStats(c) {
  const post = (c && typeof c.closest === 'function' && c.closest(TH_POST_SEL)) || c?.__thPost || null;
  if (!post || typeof post.querySelectorAll !== 'function') {
    return { views: null, likes: null, comments: null, shares: null };
  }

  let likes = null;
  let comments = null;
  let repost = null;
  let share = null;
  let matchedLabel = false;
  const numericBtns = [];

  for (const btn of post.querySelectorAll('[role="button"]')) {
    if (btn.closest?.('.pipbooster-group')) continue;
    const label = thSvgLabel(btn);
    const num = thButtonNumber(btn);
    if (num != null) numericBtns.push(num);

    if (!label) continue;
    if (likes == null && TH_LIKE_RE.test(label)) {
      likes = num;
      matchedLabel = true;
    } else if (comments == null && TH_COMMENT_RE.test(label)) {
      comments = num;
      matchedLabel = true;
    } else if (repost == null && TH_REPOST_RE.test(label)) {
      repost = num;
      matchedLabel = true;
    } else if (share == null && TH_SHARE_RE.test(label)) {
      share = num;
      matchedLabel = true;
    }
  }

  if (!matchedLabel && numericBtns.length > 0) {
    const tail = numericBtns.slice(-4);
    likes = tail[0] ?? null;
    comments = tail[1] ?? null;
    repost = tail[2] ?? null;
    share = tail[3] ?? null;
  }

  const shares = (repost != null || share != null) ? (repost || 0) + (share || 0) : null;
  return { views: null, likes, comments, shares };
}

function thFindCurrentPost(video) {
  if (video && typeof video.closest === 'function') {
    const direct = video.closest(TH_POST_SEL);
    if (direct) return direct;
  }
  if (video && video.__thPost && video.__thPost.isConnected !== false) {
    return video.__thPost;
  }
  // Khi video đang ở PiP: khung đã chèn nút trong trang sẽ tạm không còn <video>
  for (const post of document.querySelectorAll(TH_POST_SEL)) {
    if (post.querySelector('[data-pipbooster-injected]') && post.querySelectorAll('video').length === 0) {
      return post;
    }
  }
  for (const post of document.querySelectorAll(TH_POST_SEL)) {
    if (post.querySelectorAll('video').length === 1 && elInViewport(post)) {
      return post;
    }
  }
  return null;
}

function thNavigate(dir, video) {
  const current = thFindCurrentPost(video);
  const videoPosts = [...document.querySelectorAll(TH_POST_SEL)].filter(
    (p) => p === current || p.querySelectorAll('video').length === 1,
  );
  if (!videoPosts.length) return false;
  const idx = current ? videoPosts.indexOf(current) : -1;
  if (idx < 0) return false;
  const target = videoPosts[idx + (dir === 'next' ? 1 : -1)];
  if (!target || typeof target.scrollIntoView !== 'function') return false;
  target.scrollIntoView({ block: 'center' });
  return 'scrolled';
}

/**
 * Hồ sơ điểm neo Threads (mốc [p10, p50, p90] đo từ test/fixtures/score-samples/threads.json).
 * (Threads: shares = repost + share như thGetStats trả.)
 */
export const TH_SCORE_PROFILE = [
  { key: 'likes', weight: 0.45, value: (s) => s.likes, anchors: [98, 556, 3600] },
  {
    key: 'commentPerLike',
    weight: 0.25,
    value: (s) => (s.likes > 0 && s.comments != null ? s.comments / s.likes : null),
    anchors: [0.0255, 0.0927, 0.3207],
  },
  {
    key: 'sharePerLike',
    weight: 0.30,
    value: (s) => {
      const sh = s.reposts != null ? (s.reposts || 0) + (s.shares || 0) : s.shares;
      return s.likes > 0 && sh != null ? sh / s.likes : null;
    },
    anchors: [0.0393, 0.0958, 0.2255],
  },
];

export const threadsPlatform = {
  id: 'threads',
  matches: (host) => /(^|\.)threads\.(com|net)$/.test(host),
  findContainers: thFindContainers,
  findVideo: thFindVideo,
  getStats: thGetStats,
  scoreProfile: TH_SCORE_PROFILE,
  nextSelectors: [],
  prevSelectors: [],
  navigate: thNavigate,
  findVisibleAd: () => null,
  subtitles: null,
  features: {
    score: true,
    autoNext: true,
    resistPagePause: true,
    skipAds: false,
    skipBoring: false,
    reelActions: false,
    movieLookup: false,
    partLinks: false,
    wheelNav: true,
  },
};

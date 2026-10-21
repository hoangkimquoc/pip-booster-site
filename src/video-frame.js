/**
 * video-frame.js — Chọn khung chèn nút PiP cho feed có lớp phủ (Threads, X).
 *
 * Phải là tổ tiên NGOÀI CÙNG còn cùng cỡ video: các feed này lồng nhiều lớp `relative; z-index:0`
 * (mỗi lớp = 1 stacking context) và đặt lớp phủ bấm-mở-bài ở tầng trên → nút chèn ở khung trong cùng bị đè.
 */

const VF_SIZE_TOLERANCE_PX = 24;

/**
 * Tổ tiên ngoài cùng (dừng trước `stopAt`) có kích thước ≈ `video`, leo từ `startEl` (mặc định cha của video).
 * `startEl` luôn được tính là khung (vd `[data-testid=videoPlayer]` của X). Video chưa có layout → `startEl` hoặc null.
 */
export function outermostSameSizeFrame(video, stopAt, startEl = video?.parentElement) {
  if (!video || typeof video.getBoundingClientRect !== 'function') return null;
  const vr = video.getBoundingClientRect();
  if (!(vr.width > 0 && vr.height > 0)) return null;
  let outermost = startEl && startEl !== video.parentElement ? startEl : null;
  for (let el = startEl; el && el !== stopAt; el = el.parentElement) {
    const r = el.getBoundingClientRect();
    const same = Math.abs(r.width - vr.width) <= VF_SIZE_TOLERANCE_PX && Math.abs(r.height - vr.height) <= VF_SIZE_TOLERANCE_PX;
    if (same) outermost = el;
    else if (outermost) break; // đã ra khỏi chuỗi khung cùng cỡ
  }
  return outermost;
}

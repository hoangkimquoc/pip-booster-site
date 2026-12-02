/**
 * lt-format.js — Định dạng giờ còn lại / ngày cho giao diện Live Translate (hàm thuần, dùng ở PiP và popup).
 */

/** Giây → "13h 52m" (từ 1 giờ), "10 min" (dưới 1 giờ, làm tròn lên), "0 min". `minLabel` là chữ "min"/"phút". */
export function ltFormatDuration(seconds, minLabel = 'min') {
  const s = Math.max(0, Math.floor(seconds || 0));
  if (s >= 3600) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h}h ${m}m`;
  }
  return `${Math.ceil(s / 60)} ${minLabel}`;
}

/** Giờ gọn cho "of 12h": 43200 → "12h". */
export function ltFormatHours(seconds) {
  return `${Math.round((seconds || 0) / 3600)}h`;
}

/** Ngày hết hạn: "Jan 3" / "03/01" (thêm năm khi `withYear`). */
export function ltFormatDate(ms, locale, withYear = false) {
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return '';
  if (locale === 'vi') {
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return withYear ? `${day}/${month}/${d.getFullYear()}` : `${day}/${month}`;
  }
  return d.toLocaleDateString('en-US', withYear ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' });
}

/** Sức chứa mỗi loại ngăn để vẽ thanh (relay chỉ trả phần còn lại). */
const LT_BUCKET_CAPACITY_S = { plus_month: 12 * 3600, pack: 10 * 3600 };

export function ltBucketCapacity(bucket) {
  return Math.max(LT_BUCKET_CAPACITY_S[bucket.source] || 0, bucket.remaining_seconds);
}

/** Ngăn dùng trước = hết hạn sớm nhất (cùng quy tắc trừ giờ của relay). */
export function ltFirstBucket(buckets) {
  const live = (buckets || []).filter((b) => b.remaining_seconds > 0);
  return live.reduce((a, b) => (!a || b.expires_at < a.expires_at ? b : a), null);
}

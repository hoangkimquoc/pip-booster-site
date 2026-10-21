/**
 * score-profile.js — Tính điểm viral (0–10) theo hồ sơ phân vị của từng nền tảng.
 *
 * Thuần logic (không phụ thuộc DOM):
 *  - Mỗi tín hiệu: { key, weight, value: (stats) => number|null, anchors: [p10, p50, p90] }
 *  - Nội suy theo log giữa các mốc:
 *      value <= 0 hoặc null → bỏ tín hiệu
 *      p10/10 → 0 · p10 → 1 · p50 → 5 · p90 → 9 · p90×4 → 10 (kẹp [0, 10])
 *  - Điểm tổng = trung bình có trọng số các tín hiệu có mặt (chia lại trọng số), làm tròn 1 chữ số thập phân.
 *  - Không tín hiệu nào có giá trị → { score: null, parts: [] }.
 */

/** Hệ số giãn điểm tổng mặc định khi có ≥ 3 tín hiệu; hồ sơ ghi đè bằng `profile.spread` (xem calcProfileScore). */
const PROFILE_SPREAD = 1.35;

/**
 * Nội suy điểm (0–10) của 1 tín hiệu theo thang log giữa các mốc [p10, p50, p90].
 * @param {number|null|undefined} value
 * @param {[number, number, number]} anchors
 * @returns {number|null}
 */
export function interpolateSignalScore(value, anchors) {
  if (value == null || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  if (!Array.isArray(anchors) || anchors.length < 3) return null;
  const [p10, p50, p90] = anchors;
  if (!(p10 > 0 && p50 > p10 && p90 > p50)) return null;

  const low = p10 / 10;
  const high = p90 * 4;

  if (value <= low) return 0;
  if (value >= high) return 10;

  const lv = Math.log(value);
  let pts;
  if (value <= p10) {
    pts = (lv - Math.log(low)) / (Math.log(p10) - Math.log(low));
  } else if (value <= p50) {
    pts = 1 + 4 * ((lv - Math.log(p10)) / (Math.log(p50) - Math.log(p10)));
  } else if (value <= p90) {
    pts = 5 + 4 * ((lv - Math.log(p50)) / (Math.log(p90) - Math.log(p50)));
  } else {
    pts = 9 + (lv - Math.log(p90)) / (Math.log(high) - Math.log(p90));
  }

  return Math.max(0, Math.min(10, pts));
}

/**
 * Tính điểm tổng theo hồ sơ nền tảng.
 * @param {object} stats
 * @param {Array<{ key: string, weight: number, value: (stats: object) => number|null, anchors: [number, number, number] }>|{ signals: Array }} profile
 * @returns {{ score: number|null, parts: Array<{ key: string, value: number, points: number }> }}
 */
export function calcProfileScore(stats, profile) {
  const signals = Array.isArray(profile)
    ? profile
    : (profile && Array.isArray(profile.signals) ? profile.signals : []);
  if (!stats || !signals.length) return { score: null, parts: [] };

  const parts = [];
  let weightedSum = 0;
  let totalWeight = 0;

  for (const sig of signals) {
    if (!sig || typeof sig.value !== 'function') continue;
    const val = sig.value(stats);
    if (val == null || typeof val !== 'number' || !Number.isFinite(val) || val <= 0) continue;
    const pts = interpolateSignalScore(val, sig.anchors);
    if (pts == null) continue;
    const w = typeof sig.weight === 'number' && sig.weight > 0 ? sig.weight : 0;
    if (w <= 0) continue;
    weightedSum += pts * w;
    totalWeight += w;
    parts.push({
      key: sig.key,
      value: val,
      points: Math.round(pts * 100) / 100,
    });
  }

  if (totalWeight <= 0 || parts.length === 0) {
    return { score: null, parts: [] };
  }

  // Trung bình ≥ 3 tín hiệu nghịch tương quan (reach nằm ở mẫu số các tỉ lệ) bị co về quanh 5 → giãn độ lệch quanh 5
  // (đo trên fixtures: TikTok max 7.8 → không bài nào "Viral"; ×1.35 → p90 TikTok ~7.6, X ~8.2, trung vị giữ 5).
  const avg = weightedSum / totalWeight;
  const spread = (profile && !Array.isArray(profile) && profile.spread > 0) ? profile.spread : PROFILE_SPREAD;
  const stretched = parts.length >= 3 ? 5 + (avg - 5) * spread : avg;
  const raw = Math.max(0, Math.min(10, stretched));
  const score = Math.round(raw * 10) / 10;
  return { score, parts };
}

/**
 * lt-captions.js — Gom token Soniox thành hai dòng phụ đề: dòng gốc (nhỏ) + dòng dịch (nổi bật).
 *
 * Soniox: token `is_final` chỉ gửi MỘT lần; token chưa chốt được gửi lại đủ bộ ở mỗi phản hồi và thay bộ trước.
 * `translation_status`: "original" (chữ nhận dạng), "translation" (bản dịch), "none" (đã đúng ngôn ngữ đích → đi thẳng).
 * Chuỗi hiển thị chỉ giữ phần cuối vừa đủ hai dòng, cắt ở ranh giới từ.
 */

const CAPTION_KEEP_FACTOR = 3;

/** Token đặc biệt kiểu <end> / <fin> của Soniox: không hiển thị. */
const MARKER_RE = /^<[a-z_]+>$/i;

/** Cắt `text` còn ≤ max ký tự cuối, bắt đầu ở đầu một từ (chữ CJK không có khoảng trắng thì cắt thẳng). */
export function ltTailText(text, max) {
  const clean = text.replace(/\s+/g, ' ').trimStart();
  if (clean.length <= max) return clean;
  const cut = clean.slice(clean.length - max);
  const space = cut.indexOf(' ');
  return (space > 0 && space < max / 2 ? cut.slice(space + 1) : cut).trimStart();
}

export class LtCaptions {
  constructor(maxChars = { src: 90, dst: 90 }) {
    this.max = maxChars;
    this.clear();
  }

  clear() {
    this.srcFinal = '';
    this.dstFinal = '';
    this.srcPend = '';
    this.dstPend = '';
  }

  /** Áp một phản hồi Soniox. Trả true nếu chữ hiển thị đổi. */
  apply(message) {
    const tokens = message && Array.isArray(message.tokens) ? message.tokens : null;
    if (!tokens || tokens.length === 0) return false;
    let srcPend = '';
    let dstPend = '';
    let changed = false;
    for (const tok of tokens) {
      if (typeof tok.text !== 'string' || MARKER_RE.test(tok.text.trim())) continue;
      const isDst = tok.translation_status === 'translation' || tok.translation_status === 'none';
      if (tok.is_final) {
        if (isDst) this.dstFinal += tok.text;
        else this.srcFinal += tok.text;
        changed = true;
      } else if (isDst) dstPend += tok.text;
      else srcPend += tok.text;
    }
    if (srcPend !== this.srcPend || dstPend !== this.dstPend) changed = true;
    this.srcPend = srcPend;
    this.dstPend = dstPend;
    this.srcFinal = this.bound(this.srcFinal, this.max.src);
    this.dstFinal = this.bound(this.dstFinal, this.max.dst);
    return changed;
  }

  bound(text, max) {
    const limit = max * CAPTION_KEEP_FACTOR;
    return text.length > limit ? text.slice(text.length - limit) : text;
  }

  /** Dữ liệu vẽ: `dstFinal` rõ, `dstPend` mờ (chưa chốt). Rỗng cả hai = không có phụ đề. */
  view() {
    const src = ltTailText(this.srcFinal + this.srcPend, this.max.src);
    const dstAll = this.dstFinal + this.dstPend;
    const dst = ltTailText(dstAll, this.max.dst);
    const dropped = dstAll.replace(/\s+/g, ' ').trimStart().length - dst.length;
    const pendLen = Math.min(this.dstPend.replace(/\s+/g, ' ').length, dst.length);
    const solid = dst.slice(0, Math.max(0, dst.length - pendLen));
    return { src, dstFinal: solid, dstPending: dst.slice(solid.length), trimmed: dropped > 0 };
  }

  isEmpty() {
    const v = this.view();
    return !v.src && !v.dstFinal && !v.dstPending;
  }
}

/**
 * lt-styles.js — CSS của Live Translate trong cửa sổ PiP (nối vào PIP_STYLES). Token lấy từ pip-styles.js / popup.css;
 * chỗ mới (theo mockup owner duyệt 01/12/2026): --lt-warn (cảnh báo), --lt-btn (nút tím đặc #6d5dfc, chữ trắng 4.5:1).
 * Dữ liệu tĩnh — không đụng document lúc import.
 */

export const LT_STYLES = `
    #pip-wrapper {
      --lt-warn: #fbbf24; --lt-btn: #6d5dfc; --lt-pill: rgba(8,8,8,0.78); --lt-panel: #1a1a2e;
      --lt-line: rgba(124,108,255,0.3); --lt-accent: #7c6cff; --lt-accent2: #a78bfa; --lt-live: #4ade80;
      --lt-muted: #9ca3af; --lt-text: #e5e7eb; --lt-text2: #d1d5db;
    }
    /* Đang dịch: ẩn phụ đề CC của nền tảng chép sang (tránh hai lớp chữ chồng nhau) */
    #pip-wrapper.pb-lt-on .pb-subs { display: none; }

    /* Phụ đề 2 dòng: gốc (nhỏ) + dịch (nổi bật). Trượt lên khi toolbar hiện. */
    .lt-subs {
      position: absolute; left: 4%; right: 4%; bottom: 14%; z-index: 15; display: flex; flex-direction: column;
      align-items: center; gap: 3px; text-align: center; pointer-events: none; transition: bottom 0.2s ease;
    }
    #pip-wrapper:hover .lt-subs, #pip-wrapper.panel-open .lt-subs { bottom: 116px; }
    .lt-subs[hidden] { display: none; }
    .lt-src {
      max-width: 100%; font-size: calc(clamp(12px, 3.2vw, 18px) * var(--lt-scale, 1)); font-weight: 500; line-height: 1.4;
      color: rgba(255,255,255,0.78); background: var(--lt-pill); padding: 0.08em 0.45em; border-radius: 4px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-shadow: 0 1px 2px rgba(0,0,0,0.6);
    }
    .lt-subs.lt-no-src .lt-src, .lt-src:empty { display: none; }
    .lt-dst {
      font-size: calc(clamp(14px, 3.7vw, 24px) * var(--lt-scale, 1));
      font-weight: 600;
      line-height: 1.5;
      color: #fff;
      text-shadow: 0 1px 2px rgba(0,0,0,0.6);
    }
    .lt-dst > span { background: var(--lt-pill); padding: 0.1em 0.45em; border-radius: 4px; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
    .lt-dst > span:empty { display: none; }
    .lt-pend { color: rgba(255,255,255,0.62); }

    /* Nút dịch trên toolbar: icon + chip giờ còn lại (chỉ hiện khi đang dịch) */
    .pip-btn.lt-btn { height: 28px; margin: 0 3px; padding: 0 6px; border-radius: 14px; gap: 5px; border: 1px solid transparent; position: relative; }
    .lt-btn.lt-on { color: var(--lt-accent2); background: rgba(124,108,255,0.15); border-color: rgba(124,108,255,0.3); padding-right: 9px; }
    .lt-btn.lt-dim { color: var(--lt-muted); }
    .lt-time { font-size: 12px; font-weight: 600; color: var(--lt-muted); white-space: nowrap; }
    .lt-time.lt-low { color: var(--lt-warn); }
    .lt-time:empty { display: none; }
    .lt-dot {
      position: absolute;
      left: 19px;
      top: 3px;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--lt-live);
      box-shadow: 0 0 0 2px #14121f;
      display: none;
    }
    .lt-dot.lt-dot-on { display: block; }
    .lt-dot.lt-dot-warn { background: var(--lt-warn); }
    .lt-dot.lt-dot-idle { background: transparent; border: 2px solid var(--lt-muted); box-shadow: none; width: 9px; height: 9px; left: 18px; top: 2px; }
    .lt-lock {
      position: absolute;
      left: 17px;
      bottom: 2px;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: #14121f;
      color: var(--lt-accent2);
      display: none;
      align-items: center;
      justify-content: center;
    }
    .lt-btn.lt-locked .lt-lock { display: flex; }
    @container (max-width: 300px) { .lt-time { display: none; } }

    /* Menu cài đặt dịch */
    .lt-menu { width: 236px; padding: 4px; }
    .lt-mrow {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      height: 28px;
      padding: 0 6px 0 8px;
      font-size: 12px;
      color: var(--lt-text2);
      white-space: nowrap;
    }
    .lt-selwrap { position: relative; display: inline-flex; align-items: center; }
    .lt-selwrap svg { position: absolute; right: 6px; pointer-events: none; color: var(--lt-muted); }
    .lt-sel {
      appearance: none;
      -webkit-appearance: none;
      height: 22px;
      max-width: 128px;
      padding: 0 20px 0 8px;
      border-radius: 6px;
      background: rgba(255,255,255,0.06);
      border: 1px solid var(--lt-line);
      font: inherit;
      font-size: 12px;
      color: var(--lt-text);
      cursor: pointer;
    }
    .lt-sel option { background: var(--lt-panel); color: var(--lt-text); }
    .lt-seg { display: inline-flex; border: 1px solid var(--lt-line); border-radius: 6px; overflow: hidden; }
    .lt-seg button { width: 26px; height: 22px; background: none; border: 0; font-size: 12px; color: var(--lt-muted); cursor: pointer; }
    .lt-seg button.lt-act { background: rgba(124,108,255,0.25); color: #fff; font-weight: 700; }
    .lt-sw { position: relative; width: 34px; height: 20px; border-radius: 20px; background: #3a3a4e; border: 0; flex-shrink: 0; cursor: pointer; }
    .lt-sw::before {
      content: '';
      position: absolute;
      left: 3px;
      top: 3px;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #fff;
      transition: transform 0.15s;
    }
    .lt-sw.lt-act { background: var(--lt-accent); }
    .lt-sw.lt-act::before { transform: translateX(14px); }

    /* Nhãn trên mục tốc độ > 1,25x khi đang dịch */
    .lt-sp-tag { display: none; font-size: 12px; font-weight: 500; color: var(--lt-muted); }
    #pip-wrapper.pb-lt-on .speed-opt.lt-fast { display: flex; justify-content: space-between; gap: 14px; min-width: 196px; }
    #pip-wrapper.pb-lt-on .lt-sp-tag { display: inline; }

    /* Lớp thẻ / hộp thoại / bán gói */
    .lt-layer { position: absolute; inset: 0; z-index: 16; pointer-events: none; container-type: inline-size; }
    .lt-layer > * { pointer-events: auto; }
    .lt-scrim { position: absolute; inset: 0; background: rgba(8,8,12,0.7); backdrop-filter: blur(3px); z-index: 30; }
    .lt-card {
      position: absolute;
      z-index: 16;
      left: 50%;
      bottom: 116px;
      transform: translateX(-50%);
      width: min(400px, calc(100% - 28px));
      background: rgba(26,26,46,0.95);
      border: 1px solid var(--lt-line);
      border-radius: 10px;
      padding: 10px 12px;
      display: flex;
      gap: 10px;
      align-items: center;
      box-shadow: 0 6px 20px rgba(0,0,0,0.5);
    }
    .lt-card.lt-narrow { width: min(340px, calc(100% - 28px)); }
    .lt-card .lt-ic {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: rgba(251,191,36,0.14);
      color: var(--lt-warn);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .lt-tx { flex: 1; min-width: 0; }
    .lt-tx h4 { font-size: 13px; font-weight: 600; color: #fff; line-height: 1.3; }
    .lt-tx p { font-size: 12px; color: var(--lt-muted); line-height: 1.35; margin-top: 2px; }
    .lt-btn-pri, .lt-btn-sec {
      height: 28px;
      padding: 0 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      cursor: pointer;
      font-family: inherit;
    }
    .lt-btn-pri { background: var(--lt-btn); color: #fff; border: 0; }
    .lt-btn-sec { background: none; color: var(--lt-text2); border: 1px solid rgba(255,255,255,0.18); padding: 0 10px; }
    .lt-spin {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 2px solid rgba(255,255,255,0.25);
      border-top-color: var(--lt-accent2);
      flex-shrink: 0;
      animation: ltSpin 0.9s linear infinite;
    }
    .lt-spin.lt-warn { border-top-color: var(--lt-warn); }
    @keyframes ltSpin { to { transform: rotate(360deg); } }
    .lt-cpill {
      position: absolute;
      z-index: 16;
      left: 50%;
      bottom: 116px;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 8px;
      background: var(--lt-pill);
      border-radius: 999px;
      padding: 7px 14px;
      font-size: 14px;
      font-weight: 600;
      color: #fff;
      white-space: nowrap;
    }
    .lt-dlg {
      position: absolute;
      z-index: 31;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      width: min(380px, calc(100% - 28px));
      background: var(--lt-panel);
      border: 1px solid var(--lt-line);
      border-radius: 12px;
      padding: 14px 16px;
      box-shadow: 0 10px 32px rgba(0,0,0,0.6);
    }
    .lt-dlg h3 { display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700; color: #fff; line-height: 1.3; letter-spacing: -0.01em; }
    .lt-dlg p { font-size: 12px; color: var(--lt-text2); line-height: 1.45; margin-top: 6px; }
    .lt-dlg p a { color: var(--lt-accent2); text-decoration: underline; text-underline-offset: 2px; white-space: nowrap; cursor: pointer; }
    .lt-dlg .lt-flow { display: flex; justify-content: center; margin-top: 8px; }
    .lt-dlg p.lt-fine { font-size: 11px; color: var(--lt-text2); opacity: 0.9; margin-top: 5px; }
    .lt-btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; }
    .lt-banner {
      position: absolute;
      z-index: 17;
      left: 50%;
      top: 14px;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 10px;
      background: rgba(15,15,25,0.92);
      border: 1px solid rgba(251,191,36,0.35);
      border-radius: 8px;
      padding: 5px 6px 5px 12px;
      font-size: 13px;
      font-weight: 600;
      color: #fff;
      white-space: nowrap;
    }
    .lt-banner .lt-d { width: 8px; height: 8px; border-radius: 50%; background: var(--lt-warn); }
    .lt-banner .lt-x {
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--lt-muted);
      background: none;
      border: 0;
      cursor: pointer;
    }
    .lt-banner .lt-btn-pri { height: 24px; }

    /* Màn bán gói: 3 thẻ */
    .lt-up {
      position: absolute;
      inset: 0;
      z-index: 30;
      background: rgba(8,8,12,0.86);
      backdrop-filter: blur(4px);
      padding: 20px 26px 16px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      overflow: auto;
    }
    .lt-up .lt-eye {
      display: flex;
      align-items: center;
      gap: 6px;
      font: 500 12px ui-monospace, Consolas, monospace;
      color: var(--lt-accent2);
      letter-spacing: 0.02em;
    }
    .lt-up .lt-xx { margin-left: auto; color: var(--lt-muted); display: flex; background: none; border: 0; cursor: pointer; }
    .lt-up .lt-top { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
    .lt-up h2 { flex: 1; font-size: 21px; font-weight: 700; letter-spacing: -0.02em; color: #fff; line-height: 1.25; margin: 8px 0 14px; max-width: 520px; }
    .lt-up h2 em { font-style: normal; color: var(--lt-accent2); }
    .lt-plans { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 8px; }
    .lt-plan {
      position: relative;
      text-align: left;
      font-family: inherit;
      cursor: pointer;
      border: 1px solid rgba(255,255,255,0.16);
      background: rgba(26,26,46,0.9);
      color: inherit;
      border-radius: 10px;
      padding: 10px 12px 11px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .lt-plan.lt-main { border-color: var(--lt-accent2); background: linear-gradient(180deg, rgba(124,108,255,0.28), rgba(26,26,46,0.92) 70%); }
    .lt-plan .lt-n { font-size: 13px; font-weight: 700; color: #fff; }
    .lt-plan .lt-pr { font-size: 19px; font-weight: 700; color: #fff; letter-spacing: -0.02em; line-height: 1.2; }
    .lt-plan .lt-pr small { font-size: 12px; font-weight: 500; color: var(--lt-muted); letter-spacing: 0; }
    .lt-plan .lt-ds { font-size: 12px; color: var(--lt-text2); line-height: 1.35; margin-top: 3px; }
    .lt-bv {
      position: absolute;
      top: -11px;
      right: 8px;
      display: flex;
      align-items: center;
      gap: 3px;
      background: var(--lt-btn);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      line-height: 1;
      padding: 2px 8px 2px 3px;
      border-radius: 999px;
      border: 1px solid var(--lt-panel);
      white-space: nowrap;
    }
    .lt-foot { margin-top: 16px; display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--lt-muted); }
    .lt-foot a, .lt-foot button {
      color: var(--lt-accent2);
      text-decoration: underline;
      text-underline-offset: 2px;
      background: none;
      border: 0;
      cursor: pointer;
      font: inherit;
    }
    .lt-foot .lt-hint { color: var(--lt-text2); }
    .lt-foot .lt-trial { color: var(--lt-text2); text-decoration: none; border: 1px solid rgba(255,255,255,0.18); padding: 0 10px; }
    .lt-foot .lt-later { color: var(--lt-muted); text-decoration: none; }
    @container (max-width: 480px) {
      .lt-up { padding: 30px 14px 10px; justify-content: flex-end; }
      .lt-up h2 { font-size: 15px; margin: 6px 0 9px; }
      .lt-up .lt-hero { display: none; }
      .lt-up .lt-eye { position: absolute; left: 14px; right: 14px; top: 12px; }
      .lt-plans { gap: 6px; margin-top: 10px; }
      .lt-plan { padding: 7px 8px 8px; }
      .lt-plan .lt-n { font-size: 12px; }
      .lt-plan .lt-pr { font-size: 15px; }
      .lt-plan .lt-ds { margin-top: 2px; }
      .lt-foot { margin-top: 0; padding-top: 4px; }
      /* Nút "Dùng thử 5 phút" thêm vào hàng chân: thấp hơn và nhường đáy để không đẩy tiêu đề lên đè nhãn [ Live Translate ] */
      .lt-up:has(.lt-trial) { padding-bottom: 5px; }
      .lt-foot .lt-trial { height: 20px; padding: 0 8px; border-radius: 7px; }
    }
    @media (max-width: 480px) { .lt-card { padding: 8px 10px; gap: 8px; } .lt-banner { font-size: 12px; } }
  `;

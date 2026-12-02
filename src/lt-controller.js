/**
 * lt-controller.js — Điều phối Live Translate trong một cửa sổ PiP (không đụng DOM; giao diện nghe `onView` / `onCaption`).
 *
 * Quyết định gửi âm thanh ở MỘT chỗ (`sync` + lt-gate.js): có key · đã đồng ý · còn giờ · tốc độ ≤ 1,25x · video đang phát.
 * Tạm dừng (tốc độ cao, video dừng, người dùng tắt) ⇒ ĐÓNG phiên relay (relay tính tiền cả lúc luồng mở nhàn rỗi);
 * hết lý do tạm dừng ⇒ mở phiên mới. Phiên mới nhất của người dùng được giữ khi PiP đổi video (carry).
 */

import { LT_BALANCE_REFRESH_MS, LT_CAPTION_TTL_MS, LT_IDLE_CLOSE_MS, LT_IDLE_STRIKES_MAX, LT_LOW_BALANCE_S, LT_TRIAL_LOW_S } from './lt-config.js';
import { LtCaptions } from './lt-captions.js';
import { startLtCapture } from './lt-capture.js';
import { ltAdShowing, ltGateReason, ltRateAllowed, ltVideoPlaying } from './lt-gate.js';
import { createLtLink } from './lt-link.js';
import { getLtConsent, getLtSettings, setLtConsent, watchLtStorage } from './lt-settings.js';
import { getTranslateKey } from './license.js';
import { setVideoRate } from './video-control.js';
import { track } from './analytics.js';

const LT_REOPEN_COOLDOWN_MS = 2000;
const LT_TICK_MS = 1000;
/** Lý do kết thúc phiên mà không cần hỏi lại số dư (không có gì mới để đọc). */
const LT_TRIAL_REFUSALS = ['trial_off', 'trial_cap_reached', 'trial_network_used', 'trial_unavailable', 'trial_busy'];
const LT_QUIET_REASONS = ['network', 'no_key', 'no_consent', 'invalid_key', 'replaced', 'update_required', 'trial_used', ...LT_TRIAL_REFUSALS];
/**
 * Lý do kết thúc phiên mà người dùng cần được báo (và dịch dừng hẳn). Dùng thử bị từ chối: mỗi lý do một câu riêng
 * (tắt / hết lượt hôm nay / mạng này đã dùng hết lượt); `trial_unavailable` = relay cũ hoặc không có ID bản cài, nói chung là "không dùng thử được".
 */
const LT_NOTICE_BY_REASON = {
  replaced: 'replaced', overloaded: 'busy', pacing: 'failed', protocol: 'failed', network: 'failed', invalid_key: 'key', update_required: 'update',
  trial_off: 'trial_off', trial_unavailable: 'trial_off', trial_cap_reached: 'trial_cap', trial_network_used: 'trial_network', trial_busy: 'trial_busy',
};

/** Ý "đang bật dịch" giữ qua lần dựng lại toolbar (đổi video / chuyển reel); xoá khi đóng PiP. */
let ltCarry = null;
export function clearLtCarry() { ltCarry = null; }

/**
 * @param {{ video: HTMLVideoElement, onView: (v: object) => void, onCaption: (v: object|null) => void,
 *           startCapture?: typeof startLtCapture, isAdPlaying?: () => boolean, reopenCooldownMs?: number }} deps
 *   startCapture / isAdPlaying / reopenCooldownMs chỉ để test thay AudioContext, trang YouTube và thời gian chờ
 */
export function createLtController({
  video, onView, onCaption, startCapture = startLtCapture, isAdPlaying = ltAdShowing, reopenCooldownMs = LT_REOPEN_COOLDOWN_MS,
}) {
  const c = {
    wanted: false, hasKey: false, consent: false, settings: null, supported: true,
    link: 'closed', readyAt: 0, balanceAtReady: null, knownTotalS: null, buckets: [],
    outOfHours: false, lowDismissed: false, dialog: null, notice: null, reopenAt: 0, lastTokenAt: 0,
    ad: false, framesSent: 0, idleStrikes: 0,
    trialMode: false, // đang dùng thử 5 phút (chưa có key): phiên mở bằng ID bản cài; chỉ đặt khi người dùng bấm nút thử
    trialAvail: null, // relay nói còn thử được không (null = chưa biết ⇒ màn mua không hiện nút thử)
  };
  const captions = new LtCaptions();
  let capture = null;
  let capGen = 0; // "đời" của lần dựng thu âm: lần dựng đã bị huỷ (tắt / dispose / dựng lại) tự dừng thu âm của nó
  let capturing = null;
  let idleTimer = null;
  let balanceTimer = null;
  let disposed = false;
  const link = createLtLink((ev) => onLinkEvent(ev));

  const remainingS = () => {
    if (c.link === 'live' && c.balanceAtReady !== null) return Math.max(0, c.balanceAtReady - (Date.now() - c.readyAt) / 1000);
    return c.knownTotalS;
  };
  const gate = () => ltGateReason({
    supported: c.supported, hasKey: c.hasKey || c.trialMode, consent: c.consent, balanceS: c.outOfHours ? 0 : null,
    rate: video.playbackRate, playing: ltVideoPlaying(video), adPlaying: c.ad,
  });

  function viewState() {
    if (!c.wanted) return c.hasKey ? 'off' : 'locked';
    if (c.outOfHours) return 'out';
    if (!ltRateAllowed(video.playbackRate)) return 'paused';
    if (c.ad) return 'ad';
    if (c.link === 'reconnecting') return 'error';
    if (c.link === 'connecting') return 'connecting';
    const left = remainingS();
    return left !== null && left <= (c.trialMode ? LT_TRIAL_LOW_S : LT_LOW_BALANCE_S) ? 'low' : 'live';
  }

  function render() {
    if (disposed) return;
    const state = viewState();
    onView({
      state, remainingS: remainingS(), rate: video.playbackRate, dialog: c.dialog, notice: c.notice,
      settings: c.settings, buckets: c.buckets, banner: state === 'low' && !c.lowDismissed && !c.trialMode, wanted: c.wanted,
      trial: c.trialMode, trialAvail: c.trialAvail === true,
      captureMode: capture ? capture.mode : null, captureRebuilds: capture ? capture.rebuilds || 0 : 0,
    });
  }

  function onFrame(frame) {
    if (isAdPlaying() !== c.ad) sync(); // quảng cáo vừa bắt đầu / kết thúc: không đợi nhịp 1 s (sync cập nhật c.ad)
    if (c.link !== 'closed' && gate() === null) {
      c.framesSent++;
      link.frame(frame);
    }
  }

  /** Dựng thu âm (một lần một lúc). Lần dựng bị huỷ giữa chừng thì thu âm vừa dựng xong bị dừng ngay, không rò. */
  function ensureCapture() {
    if (capture || !c.wanted || disposed) return Promise.resolve();
    if (capturing) return capturing;
    const gen = ++capGen;
    const p = (async () => {
      let cap;
      try {
        cap = await startCapture(video, onFrame);
      } catch {
        if (gen === capGen && !disposed) { c.supported = false; c.notice = 'unsupported'; stop(); }
        return;
      }
      if (gen !== capGen || !c.wanted || disposed) { cap.stop(); return; }
      capture = cap;
    })().finally(() => { if (capturing === p) capturing = null; });
    capturing = p;
    return p;
  }

  function stopCapture() {
    capGen++; // huỷ lần dựng đang chạy dở (nếu có)
    capturing = null;
    const cap = capture;
    capture = null;
    if (cap) cap.stop();
  }

  function openLink() {
    c.link = 'connecting';
    link.open({ source: c.settings.source, target: c.settings.target }, c.trialMode);
  }

  /** Đối chiếu trạng thái mong muốn với thực tế: mở / đóng phiên relay đúng lúc. */
  function sync() {
    if (disposed) return;
    if (c.wanted) {
      const ad = isAdPlaying();
      // Hết quảng cáo: nguồn thu thường đã chết (YouTube đổi luồng) ⇒ dựng lại ngay, không đợi tới ngưỡng im lặng
      if (c.ad && !ad && capture && capture.rebuildNow) capture.rebuildNow();
      c.ad = ad;
      const reason = gate();
      if (reason === null) {
        clearTimeout(idleTimer);
        idleTimer = null;
        if (!capture) void ensureCapture().then(sync); // vd: thu âm đã dừng lúc hết giờ, nay còn giờ lại — không mở phiên khi chưa có thu âm
        else if (c.link === 'closed' && Date.now() >= c.reopenAt) openLink();
      } else if (reason === 'speed' || reason === 'ad') {
        captions.clear(); // thẻ "tạm dừng" thế chỗ phụ đề (như mockup), chữ cũ không còn đúng với hình
        clearTimeout(idleTimer);
        idleTimer = null;
        onCaption(null);
        if (c.link !== 'closed') link.end();
      } else if (reason === 'not_playing' && c.link !== 'closed' && !idleTimer) {
        idleTimer = setTimeout(() => {
          idleTimer = null;
          if (c.wanted && gate() === 'not_playing' && c.link !== 'closed') link.end();
        }, LT_IDLE_CLOSE_MS);
      }
    }
    render();
  }

  function onLinkEvent(ev) {
    if (disposed) return;
    switch (ev.t) {
      case 'connecting': c.link = 'connecting'; break;
      case 'reconnecting': c.link = 'reconnecting'; break;
      case 'ready':
        c.link = 'live';
        c.readyAt = Date.now();
        c.balanceAtReady = Number.isFinite(ev.balance_seconds) ? ev.balance_seconds : c.knownTotalS;
        c.framesSent = 0;
        break;
      case 'resumed': c.link = 'live'; break;
      case 'tokens':
        // Token cuối của phiên đang đóng (tắt dịch / tốc độ cao): không hiện lại phụ đề (thẻ "tạm dừng" đang chiếm chỗ)
        if (!c.wanted || !ltRateAllowed(video.playbackRate) || c.ad) return;
        if (captions.apply({ tokens: ev.tokens })) {
          c.lastTokenAt = Date.now();
          onCaption(captions.view());
        }
        return;
      case 'balance':
        c.knownTotalS = ev.total_seconds;
        c.buckets = ev.buckets || [];
        if (ev.total_seconds > 0) c.outOfHours = false;
        break;
      case 'trial': c.trialAvail = ev.available === true; break;
      case 'ended': onEnded(ev.reason); break;
      default: return;
    }
    sync();
  }

  function onEnded(reason) {
    // Cổng bị ngắt (service worker nghỉ / nạp lại) lúc KHÔNG có phiên: không có gì mất, lần mở phiên sau tự nối lại cổng.
    if (reason === 'network' && c.link === 'closed') return;
    c.link = 'closed';
    c.balanceAtReady = null;
    // Phiên bị relay đóng vì không có âm thanh (4408) mà không gửi được khung nào: đếm liên tiếp, quá hạn thì dừng (không vòng lặp tính giờ)
    if (c.framesSent > 0) c.idleStrikes = 0;
    else if (reason === 'idle') c.idleStrikes++;
    if (reason === 'balance_exhausted' || reason === 'trial_used') {
      c.outOfHours = true;
      c.knownTotalS = 0;
      if (c.trialMode) c.trialAvail = false; // 5 phút thử đã hết: màn hết giờ hướng tới mua, không còn nút thử
      stopCapture();
      if (reason === 'balance_exhausted') link.balance(c.trialMode); // số dư mới (ngày cấp lại giờ tháng)
    } else if (LT_TRIAL_REFUSALS.includes(reason)) { // relay không cho thử: báo đúng lý do, ẩn nút thử (màn mua về lại 3 gói)
      c.trialAvail = false;
      c.notice = LT_NOTICE_BY_REASON[reason];
      stop();
    } else if (reason === 'no_key') { c.hasKey = false; stop(); }
    else if (reason === 'no_consent') { c.consent = false; stop(); }
    else if (LT_NOTICE_BY_REASON[reason]) { c.notice = LT_NOTICE_BY_REASON[reason]; stop(); }
    else if (reason === 'idle' && c.idleStrikes > LT_IDLE_STRIKES_MAX) { c.notice = 'idle'; stop(); }
    else c.reopenAt = Date.now() + (reason === 'stopped' ? 0 : reopenCooldownMs); // stopped / idle / finished
    if (reason === 'idle' || reason === 'finished') setTimeout(sync, reopenCooldownMs);
    if (reason !== 'balance_exhausted' && !LT_QUIET_REASONS.includes(reason)) refreshBalanceSoon();
  }

  /** Giờ còn lại ở chip theo số dư lúc mở phiên; sau khi phiên đóng, relay chốt trừ giờ nên hỏi lại số dư thật. */
  function refreshBalanceSoon() {
    clearTimeout(balanceTimer);
    balanceTimer = setTimeout(() => { balanceTimer = null; if (!disposed) link.balance(c.trialMode); }, LT_BALANCE_REFRESH_MS);
  }

  function start() {
    c.wanted = true;
    c.dialog = null;
    c.notice = null;
    c.outOfHours = false;
    c.lowDismissed = false;
    c.supported = true;
    c.idleStrikes = 0;
    void ensureCapture().then(sync);
    sync();
  }

  function stop() {
    c.wanted = false;
    c.trialMode = false;
    clearTimeout(idleTimer);
    idleTimer = null;
    if (c.link !== 'closed') link.end();
    stopCapture();
    captions.clear();
    onCaption(null);
    render();
  }

  async function refresh() {
    const [key, consent, settings] = await Promise.all([getTranslateKey(), getLtConsent(), getLtSettings()]);
    if (disposed) return;
    const langChanged = c.settings && (c.settings.source !== settings.source || c.settings.target !== settings.target);
    c.hasKey = !!key;
    if (c.hasKey) c.trialMode = false; // có key thì dịch bằng key, không còn là lần thử
    c.consent = consent;
    c.settings = settings;
    if (c.wanted && ((!c.hasKey && !c.trialMode) || !c.consent)) return stop();
    if (c.wanted && langChanged && c.link !== 'closed') link.end(); // mở lại với ngôn ngữ mới khi phiên cũ đóng
    sync();
  }

  const stopWatch = watchLtStorage(() => { void refresh(); });
  const rateListener = () => sync();
  for (const ev of ['ratechange', 'play', 'pause', 'ended', 'waiting', 'playing']) video.addEventListener(ev, rateListener);
  const tick = setInterval(() => {
    if (c.wanted && isAdPlaying() !== c.ad) sync(); // quảng cáo bắt đầu / hết
    if (c.lastTokenAt && Date.now() - c.lastTokenAt > LT_CAPTION_TTL_MS) { c.lastTokenAt = 0; captions.clear(); onCaption(null); }
    if (c.wanted && c.link === 'live') render(); // đồng hồ giờ còn lại
  }, LT_TICK_MS);

  void refresh().then(() => {
    if (!ltCarry || !c.consent || !(c.hasKey || ltCarry.trial)) return;
    c.trialMode = !c.hasKey; // lần thử đang dịch dở qua video kế: giữ chế độ thử
    ltCarry = null;
    start();
  });

  return {
    /** Bấm nút dịch: tắt / mở (qua upsell, đồng ý, hỏi tốc độ khi cần). */
    toggle() {
      if (c.wanted) return stop();
      if (!c.hasKey) {
        c.dialog = 'upsell';
        track('paywall_viewed', { feature: 'translate' });
        link.trialStatus(); // còn thử được không ⇒ màn mua hiện nút "Dùng thử 5 phút" khi tin trả lời tới
        return render();
      }
      if (!c.consent) { c.dialog = 'consent'; return render(); }
      if (!ltRateAllowed(video.playbackRate)) { c.dialog = 'speed'; return render(); }
      start();
    },
    /** Nút "Dùng thử 5 phút" ở màn mua: vẫn qua hộp đồng ý (chưa đồng ý) và hộp tốc độ (đang > 1,25x) như dịch bằng key. */
    startTrial() {
      if (c.hasKey || c.trialAvail !== true) return;
      c.trialMode = true;
      track('trial_started', { feature: 'translate' });
      if (!c.consent) { c.dialog = 'consent'; return render(); }
      c.dialog = null;
      if (ltRateAllowed(video.playbackRate)) return start();
      c.dialog = 'speed';
      render();
    },
    /** "Đồng ý và bắt đầu": lưu đồng ý rồi dịch (đang ở tốc độ cao thì hỏi về 1x trước). */
    async agree() {
      await setLtConsent(true);
      c.consent = true;
      c.dialog = null;
      if (ltRateAllowed(video.playbackRate)) return start();
      c.dialog = 'speed';
      render();
    },
    setSpeedTo1AndStart() { setVideoRate(video, 1); c.dialog = null; start(); },
    backTo1x() { setVideoRate(video, 1); },
    closeDialog() { c.dialog = null; c.notice = null; if (!c.wanted) c.trialMode = false; render(); },
    dismissLow() { c.lowDismissed = true; render(); },
    openPopup: () => link.openPopup(),
    getState: () => ({ ...c }),
    refresh,
    dispose() {
      if (disposed) return;
      ltCarry = c.wanted ? { wanted: true, trial: c.trialMode } : null;
      disposed = true;
      stopWatch();
      clearInterval(tick);
      clearTimeout(idleTimer);
      clearTimeout(balanceTimer);
      for (const ev of ['ratechange', 'play', 'pause', 'ended', 'waiting', 'playing']) video.removeEventListener(ev, rateListener);
      if (c.link !== 'closed') link.end();
      stopCapture();
      link.dispose();
    },
  };
}

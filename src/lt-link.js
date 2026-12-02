/**
 * lt-link.js — Cổng content script ↔ service worker của Live Translate (WebSocket nằm ở service worker, xem lt-bg.js).
 * Mất cổng (service worker bị tắt, extension nạp lại) = báo `ended: network` để controller xử lý như mất kết nối.
 */

import { LT_PORT_NAME } from './lt-config.js';
import { ltBytesToBase64 } from './lt-pcm.js';

/** @param {(event: object) => void} onEvent sự kiện từ service worker (connecting, ready, tokens, ended, balance…) */
export function createLtLink(onEvent) {
  let port = null;

  const ensure = () => {
    if (port) return port;
    const p = chrome.runtime.connect({ name: LT_PORT_NAME });
    p.onMessage.addListener(onEvent);
    p.onDisconnect.addListener(() => {
      if (port === p) port = null;
      onEvent({ t: 'ended', reason: 'network' });
    });
    port = p;
    return p;
  };

  const send = (msg, { connect = false } = {}) => {
    try {
      const p = connect ? ensure() : port;
      if (p) p.postMessage(msg);
    } catch {
      port = null;
      onEvent({ t: 'ended', reason: 'network' }); // extension nạp lại / service worker không còn
    }
  };

  return {
    open: (lang, trial = false) => send({ t: 'open', lang, trial }, { connect: true }),
    frame: (bytes) => send({ t: 'frame', b: ltBytesToBase64(bytes) }),
    end: () => send({ t: 'end' }),
    close: () => send({ t: 'close' }),
    balance: (trial = false) => send({ t: 'balance', trial }, { connect: true }),
    trialStatus: () => send({ t: 'trial_status' }, { connect: true }),
    openPopup: () => send({ t: 'popup' }, { connect: true }),
    dispose() {
      const p = port;
      port = null;
      try { if (p) p.disconnect(); } catch { /* đã đóng */ }
    },
  };
}

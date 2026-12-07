// CrazyGames SDK v3 wrapper. Every call is guarded so the game runs identically
// on localhost / other hosts where the SDK is missing or disabled.
import { G } from './ctx.js';

class CrazySDK {
  constructor() {
    this.sdk = null;
    this.ready = false;
    this.environment = 'none';
    this.inGameplay = false;
    this.adPlaying = false;
    this.sdkMuted = false;
    this.lastMidgame = -1e9;
    this.muteListeners = new Set();
  }

  async init() {
    try {
      const sdkGlobal = await this._waitForGlobal(4000);
      if (!sdkGlobal) { console.info('[SDK] CrazyGames SDK not present - running standalone'); return; }
      this.sdk = sdkGlobal;
      await this.sdk.init();
      this.environment = this.sdk.environment || 'unknown';
      this.ready = this.environment !== 'disabled';
      console.info('[SDK] CrazyGames SDK ready, environment =', this.environment);
      try {
        this.sdkMuted = !!this.sdk.game?.settings?.muteAudio;
        this.sdk.game?.addSettingsChangeListener?.((settings) => {
          this.sdkMuted = !!settings?.muteAudio;
          this._notifyMute();
        });
      } catch (e) { /* optional */ }
    } catch (e) {
      console.warn('[SDK] init failed, continuing without SDK', e);
      this.sdk = null; this.ready = false;
    }
  }

  _waitForGlobal(ms) {
    return new Promise((resolve) => {
      const t0 = performance.now();
      // No SDK script on the page (or it failed to load): don't wait for it.
      const tag = document.querySelector('script[src*="crazygames-sdk"]');
      if (!tag) return resolve(window.CrazyGames?.SDK || null);
      let failed = false; tag.addEventListener('error', () => { failed = true; });
      const tick = () => {
        const s = window.CrazyGames && window.CrazyGames.SDK;
        if (s) return resolve(s);
        if (failed || window.__cgSdkFailed || performance.now() - t0 > ms) return resolve(null);
        setTimeout(tick, 50);
      };
      tick();
    });
  }

  _call(path, ...args) {
    if (!this.ready || !this.sdk) return undefined;
    try {
      const parts = path.split('.');
      let obj = this.sdk;
      for (let i = 0; i < parts.length - 1; i++) obj = obj?.[parts[i]];
      const fn = obj?.[parts[parts.length - 1]];
      if (typeof fn === 'function') return fn.apply(obj, args);
    } catch (e) { console.warn('[SDK] call failed', path, e); }
    return undefined;
  }

  loadingStart() { this._call('game.loadingStart'); }
  loadingStop() { this._call('game.loadingStop'); }

  gameplayStart() {
    if (this.inGameplay || this.adPlaying) return;
    this.inGameplay = true;
    this._call('game.gameplayStart');
  }
  gameplayStop() {
    if (!this.inGameplay) return;
    this.inGameplay = false;
    this._call('game.gameplayStop');
  }
  happytime() { this._call('game.happytime'); }

  get muted() { return this.sdkMuted || this.adPlaying; }
  onMuteChange(fn) { this.muteListeners.add(fn); }
  _notifyMute() { for (const fn of this.muteListeners) fn(this.muted); }

  // Midgame ads only at natural breaks (mission complete, respawn).
  // Resolves true when an ad was actually shown.
  midgameAd() {
    return this._requestAd('midgame');
  }
  rewardedAd() {
    return this._requestAd('rewarded');
  }
  _requestAd(type) {
    return new Promise((resolve) => {
      if (!this.ready || !this.sdk?.ad?.requestAd) {
        // Standalone: rewarded ads grant the reward so the feature is testable.
        resolve(type === 'rewarded' ? 'nosdk' : false);
        return;
      }
      if (type === 'midgame' && performance.now() - this.lastMidgame < 120000) { resolve(false); return; }
      const wasGameplay = this.inGameplay;
      let done = false;
      const finish = (ok) => {
        if (done) return; done = true;
        this.adPlaying = false;
        this._notifyMute();
        G.events.emit('ad:end', type, ok);
        if (wasGameplay && !G.inMenu) this.gameplayStart();
        resolve(ok);
      };
      try {
        this.sdk.ad.requestAd(type, {
          adStarted: () => {
            this.adPlaying = true;
            if (type === 'midgame') this.lastMidgame = performance.now();
            if (this.inGameplay) { this.inGameplay = false; this._call('game.gameplayStop'); }
            this._notifyMute();
            G.events.emit('ad:start', type);
          },
          adFinished: () => finish(true),
          adError: (err) => { console.info('[SDK] ad error', err); finish(false); },
        });
      } catch (e) { finish(false); }
      // Safety: never hang the game if callbacks never arrive.
      setTimeout(() => { if (!done && !this.adPlaying) finish(false); }, 8000);
    });
  }

  async hasAdblock() {
    try { return !!(await this._call('ad.hasAdblock')); } catch { return false; }
  }

  // ---- Data module (cloud save) with localStorage fallback ----
  getItem(key) {
    try {
      if (this.ready && this.sdk?.data?.getItem) {
        const v = this.sdk.data.getItem(key);
        if (v !== null && v !== undefined) return v;
      }
    } catch (e) { /* fall through */ }
    try { return window.localStorage.getItem(key); } catch { return null; }
  }
  setItem(key, value) {
    try { if (this.ready && this.sdk?.data?.setItem) this.sdk.data.setItem(key, value); } catch (e) { /* ignore */ }
    try { window.localStorage.setItem(key, value); } catch { /* ignore */ }
  }
  removeItem(key) {
    try { if (this.ready && this.sdk?.data?.removeItem) this.sdk.data.removeItem(key); } catch (e) { /* ignore */ }
    try { window.localStorage.removeItem(key); } catch { /* ignore */ }
  }
}

export const sdk = new CrazySDK();

// Procedural audio (WebAudio, no samples): layered gunshots with room/valley
// reverb, mechanical reload foley, explosions & fireworks, footsteps per surface,
// vehicle engines, ambience (wind, surf, birds, crickets, rain, thunder, town),
// gibberish dialogue voices and an adaptive Latin soundtrack (son / bolero for
// exploring, tense pulse when spotted, salsa-mambo for combat) plus car radio.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { clamp, lerp, mulberry32 } from '../core/math.js';

const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3();
const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Audio {
  constructor() {
    this.ctx = null; this.ready = false;
    this.muted = false; this.duck = 1;
    G.events.on('input:gesture', () => this.start());
    G.sdk?.onMuteChange?.(() => this.applyVolumes());
    G.events.on('ad:start', () => { this.adMute = true; this.applyVolumes(); });
    G.events.on('ad:end', () => { this.adMute = false; this.applyVolumes(); });
    document.addEventListener('visibilitychange', () => this.applyVolumes());
    this.mode = 'explore'; this.intensity = 0;
    this.stationOn = 0;
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC({ latencyHint: 'interactive' });
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master = ctx.createGain(); this.master.connect(comp); comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.connect(this.master);
    this.amb = ctx.createGain(); this.amb.connect(this.master);
    this.voiceBus = ctx.createGain(); this.voiceBus.connect(this.master);
    // reverb send (generated impulse, open-air valley slap)
    this.verb = ctx.createConvolver(); this.verb.buffer = this._impulse(2.2, 2.6);
    this.verbIn = ctx.createGain(); this.verbIn.gain.value = 0.5; this.verbIn.connect(this.verb); this.verb.connect(this.sfx);
    // music reverb (smaller room)
    this.mverb = ctx.createConvolver(); this.mverb.buffer = this._impulse(1.4, 3);
    this.mverbIn = ctx.createGain(); this.mverbIn.gain.value = 0.25; this.mverbIn.connect(this.mverb); this.mverb.connect(this.music);
    // noise buffers
    const n = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, n, ctx.sampleRate);
    const b = this.brown.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = l * 3.5; }
    this.ready = true;
    this.applyVolumes();
    this._initAmbience();
    this._initMusic();
  }
  _impulse(dur, decay) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // early reflections + diffuse tail
        const er = (i % Math.floor(ctx.sampleRate * (0.031 + c * 0.007)) < 30) ? 0.6 * (1 - t) : 0;
        d[i] = ((Math.random() * 2 - 1) * Math.pow(1 - t, decay) + er) * 0.6;
      }
    }
    return buf;
  }
  applyVolumes() {
    if (!this.ready) return;
    const S = G.settings, muted = G.sdk?.sdkMuted || this.adMute || document.hidden;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(muted ? 0 : S.master, t, 0.05);
    this.sfx.gain.setTargetAtTime(S.sfx, t, 0.05);
    this.music.gain.setTargetAtTime(S.music * 0.55, t, 0.2);
    this.amb.gain.setTargetAtTime(S.sfx * 0.8, t, 0.2);
    this.voiceBus.gain.setTargetAtTime(S.sfx * 0.7, t, 0.1);
  }

  // ---------------------------------------------------------------- helpers
  _out(opts = {}) {
    // returns a node to connect sources to (gain -> panner -> bus), with distance model
    const ctx = this.ctx;
    const g = ctx.createGain();
    let vol = opts.vol ?? 1, pan = 0, dist = 0;
    if (opts.pos && !opts.player) {
      const cam = G.camera;
      _v.copy(opts.pos).sub(cam.position);
      dist = _v.length();
      const ref = opts.ref ?? 8, max = opts.max ?? 250;
      if (dist > max) return null;
      vol *= ref / Math.max(ref, dist) * clamp(1 - dist / max, 0, 1) ** 0.5;
      cam.getWorldDirection(_f); _r.crossVectors(_f, cam.up).normalize();
      pan = clamp(_v.dot(_r) / Math.max(1, dist), -1, 1) * 0.85;
    }
    if (vol < 0.004) return null;
    g.gain.value = vol;
    let node = g;
    const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p);
    // air absorption: far sounds lose their highs
    if (dist > 30) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = clamp(18000 - dist * 70, 900, 18000); p.connect(lp); lp.connect(opts.bus || this.sfx); if (opts.verb) { const s = ctx.createGain(); s.gain.value = opts.verb * Math.min(1.5, 0.5 + dist / 80); lp.connect(s); s.connect(this.verbIn); } }
    else { p.connect(opts.bus || this.sfx); if (opts.verb) { const s = ctx.createGain(); s.gain.value = opts.verb; p.connect(s); s.connect(this.verbIn); } }
    node.dist = dist;
    return node;
  }
  _noise(out, t, dur, { type = 'bandpass', f = 1000, f1 = null, q = 1, a = 0.001, vol = 1, brown = false, decay = null, rate = 1 } = {}) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource(); s.buffer = brown ? this.brown : this.noise; s.playbackRate.value = rate;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (f1) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a);
    if (decay) g.gain.setTargetAtTime(0, t + a, decay); else g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(out);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + (decay ? decay * 6 : 0.05));
    return { s, fl, g };
  }
  _tone(out, t, dur, { type = 'sine', f = 440, f1 = null, a = 0.002, vol = 1, decay = null, curve = 'exp', detune = 0 } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    if (f1) { if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur); else o.frequency.linearRampToValueAtTime(f1, t + dur); }
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a);
    if (decay) g.gain.setTargetAtTime(0, t + a, decay); else g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + (decay ? decay * 6 : 0.05));
    return { o, g };
  }

  // ---------------------------------------------------------------- one-shots
  play(name, opts = {}) {
    if (!this.ready) return;
    const fn = SFX[name];
    if (!fn) return;
    const isGun = GUNS[name];
    const out = this._out({ ...opts, verb: isGun ? 0.55 : opts.verb, max: isGun ? 600 : name === 'explosion' || name === 'fireworkBoom' ? 900 : opts.max });
    if (!out) return;
    try { fn.call(this, out, this.ctx.currentTime + 0.005, opts, out.dist || 0); } catch (e) { /* ignore */ }
  }

  // footsteps chosen by surface
  step(surface, vol = 0.5) { this.play('step', { vol, surface, player: true }); }

  // ---------------------------------------------------------------- dialogue voices
  // cut the current line short (dialogue skipped)
  stopVoice() {
    if (!this._vOut || !this.ctx) return;
    try { this._vOut.gain.cancelScheduledValues(this.ctx.currentTime); this._vOut.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015); } catch (e) { /* ignore */ }
    this._vOut = null;
  }
  voice(who, text) {
    if (!this.ready || !who || !text) return;
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02;
    const female = /Rosa|Lucia|Maria|Carmen|Isabella|Nonna|Sofia|Elena|woman/i.test(who);
    const base = female ? 205 : /Sal|Don|Marchetti|Enzo/i.test(who) ? 105 : 125;
    const R = mulberry32([...who].reduce((a, c) => a + c.charCodeAt(0), 0) * 13 + text.length);
    const words = Math.min(14, Math.ceil(text.split(/\s+/).length * 0.8));
    this.stopVoice();
    const out = ctx.createGain(); out.gain.value = 0.22; out.connect(this.voiceBus); this._vOut = out;
    const VOW = [[800, 1200], [400, 2000], [300, 2300], [450, 800], [350, 700], [600, 1000]];
    let t = t0;
    for (let w = 0; w < words; w++) {
      const syl = 1 + Math.floor(R() * 3);
      for (let s = 0; s < syl; s++) {
        const dur = 0.07 + R() * 0.09, v = VOW[Math.floor(R() * VOW.length)];
        const pitch = base * (1 + (R() - 0.5) * 0.25) * (w === words - 1 && s === syl - 1 && /\?$/.test(text) ? 1.25 : 1);
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(pitch, t); o.frequency.linearRampToValueAtTime(pitch * (0.9 + R() * 0.2), t + dur);
        const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.015); g.gain.setTargetAtTime(0, t + dur * 0.7, 0.02);
        const mix = ctx.createGain(); mix.gain.value = 1;
        for (const [fq, k] of [[v[0], 1], [v[1], 0.5], [2600, 0.2]]) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fq * (female ? 1.15 : 1); bp.Q.value = 9; const gg = ctx.createGain(); gg.gain.value = k * 3; o.connect(bp); bp.connect(gg); gg.connect(g); }
        g.connect(out); o.start(t); o.stop(t + dur + 0.1);
        if (R() < 0.4) this._noise(out, t, 0.04, { type: 'highpass', f: 3500, vol: 0.25 });
        t += dur + 0.015;
      }
      t += 0.05 + R() * 0.07;
    }
  }

  // ---------------------------------------------------------------- engine
  engine(v) {
    if (!this.ready) return;
    if (this.eng) { const e = this.eng; e.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1); setTimeout(() => { e.o1.stop(); e.o2.stop(); e.n.stop(); }, 600); this.eng = null; }
    if (!v) return;
    const ctx = this.ctx;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
    const o2 = ctx.createOscillator(); o2.type = 'square';
    const n = ctx.createBufferSource(); n.buffer = this.brown; n.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = 0;
    const g2 = ctx.createGain(); g2.gain.value = 0.3; o2.connect(g2);
    const gn = ctx.createGain(); gn.gain.value = 0.6; n.connect(gn);
    o1.connect(lp); g2.connect(lp); gn.connect(lp); lp.connect(g); g.connect(this.sfx);
    // tyre screech layer
    const sc = ctx.createBufferSource(); sc.buffer = this.noise; sc.loop = true;
    const sbp = ctx.createBiquadFilter(); sbp.type = 'bandpass'; sbp.frequency.value = 2300; sbp.Q.value = 6;
    const sg = ctx.createGain(); sg.gain.value = 0; sc.connect(sbp); sbp.connect(sg); sg.connect(this.sfx);
    o1.start(); o2.start(); n.start(); sc.start();
    this.eng = { o1, o2, n, lp, g, sg, sc, v, gear: 1, rpm: 0 };
    g.gain.setTargetAtTime(0.18, ctx.currentTime, 0.3);
  }
  _engineUpdate(dt) {
    const e = this.eng; if (!e) return;
    const v = e.v, ctx = this.ctx, t = ctx.currentTime;
    const sp = Math.abs(v.speed), max = v.S.maxV;
    // fake 4-speed gearbox
    const gears = [0, 0.22, 0.45, 0.7, 1.1];
    let gear = 1; while (gear < 4 && sp / max > gears[gear]) gear++;
    if (gear !== e.gear) { e.gear = gear; if (gear > 1) this.play('shift', { player: true, vol: 0.4 }); }
    const lo = gears[gear - 1], hi = gears[gear];
    const rpm = clamp((sp / max - lo) / (hi - lo), 0, 1) * 0.75 + Math.abs(v.throttle) * 0.25;
    e.rpm += (rpm - e.rpm) * Math.min(1, dt * 8);
    const base = v.S.military ? 32 : 38;
    const f = base + e.rpm * (v.S.military ? 70 : 95);
    e.o1.frequency.setTargetAtTime(f, t, 0.04); e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.04);
    e.lp.frequency.setTargetAtTime(300 + e.rpm * 1400 + Math.abs(v.throttle) * 500, t, 0.05);
    e.g.gain.setTargetAtTime(v.dead ? 0 : 0.12 + Math.abs(v.throttle) * 0.1, t, 0.08);
    const scr = v.grounded ? clamp((v.drift - 3) / 6, 0, 1) * (sp > 5 ? 1 : 0) : 0;
    e.sg.gain.setTargetAtTime(scr * 0.18, t, 0.05);
  }

  // ---------------------------------------------------------------- ambience
  _initAmbience() {
    const ctx = this.ctx;
    const loop = (buf, type, f, q, vol) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = 0.5 + Math.random() * 0.1;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = ctx.createGain(); g.gain.value = vol;
      s.connect(fl); fl.connect(g); g.connect(this.amb); s.start();
      return { s, fl, g };
    };
    this.ambWind = loop(this.noise, 'lowpass', 420, 0.7, 0.0);
    this.ambSurf = loop(this.brown, 'lowpass', 700, 0.5, 0.0);
    this.ambRain = loop(this.noise, 'highpass', 2500, 0.3, 0.0);
    this.ambTown = loop(this.brown, 'bandpass', 500, 1.2, 0.0);
    this.ambUnder = loop(this.brown, 'lowpass', 220, 1, 0.0);
    this.birdT = 1; this.cricketT = 0; this.surfPhase = 0; this.coast = 0; this._coastT = 0; this.thunderT = 0; this.heartT = 0;
  }
  _ambUpdate(dt) {
    const ctx = this.ctx, t = ctx.currentTime, P = G.player, sky = G.sky;
    if (!P || !sky) return;
    const night = sky.nightFactor, rain = sky.rain, under = P.underwater;
    const h = P.camPos.y;
    // coast proximity (sampled a few times per second)
    this._coastT -= dt;
    if (this._coastT <= 0) {
      this._coastT = 0.5; let w = 0;
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; if (G.hm.heightAt(P.pos.x + Math.cos(a) * 45, P.pos.z + Math.sin(a) * 45) < 0) w++; }
      this.coast = w / 12;
      const town = Math.hypot(P.pos.x + 440, P.pos.z - 340);
      this.townK = clamp(1 - (town - 60) / 120, 0, 1);
    }
    this.surfPhase += dt * 0.11;
    const swell = 0.55 + 0.45 * Math.sin(this.surfPhase * 6.28) ** 2;
    const inCar = !!P.inVehicle;
    const dampK = under ? 0.15 : inCar ? 0.45 : 1;
    this.ambWind.g.gain.setTargetAtTime((0.05 + clamp(h / 120, 0, 0.12) + rain * 0.08) * dampK, t, 0.5);
    this.ambWind.fl.frequency.setTargetAtTime(300 + Math.sin(G.time * 0.3) * 120 + rain * 300, t, 0.5);
    this.ambSurf.g.gain.setTargetAtTime(this.coast * 0.35 * swell * dampK, t, 0.3);
    this.ambRain.g.gain.setTargetAtTime(rain * 0.12 * (under ? 0 : 1), t, 0.5);
    this.ambTown.g.gain.setTargetAtTime((this.townK || 0) * 0.05 * (1 - night * 0.6) * dampK, t, 0.8);
    this.ambUnder.g.gain.setTargetAtTime(under ? 0.5 : 0, t, 0.1);
    // birds by day, crickets & frogs at night
    if (!under) {
      this.birdT -= dt;
      if (this.birdT <= 0) {
        this.birdT = 0.6 + Math.random() * 3;
        if (night < 0.4 && rain < 0.4) this._bird();
        if (night > 0.3) this._cricket();
      }
    }
    // thunder follows lightning flashes
    if (sky.lightning > 0.5 && this.thunderT <= 0) { this.thunderT = 3; setTimeout(() => this.play('thunder', { player: true, vol: 0.9 }), 600 + Math.random() * 2500); }
    this.thunderT -= dt;
    // heartbeat at low health
    if (!P.dead && P.health < 35) { this.heartT -= dt; if (this.heartT <= 0) { this.heartT = 0.75; this.play('heart', { player: true, vol: 0.6 * (1 - P.health / 35) + 0.2 }); } }
  }
  _bird() {
    const ctx = this.ctx, t = ctx.currentTime;
    const out = ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8;
    out.gain.value = 0.03 + Math.random() * 0.04; out.connect(p); p.connect(this.amb);
    const kind = Math.random();
    const n = kind < 0.5 ? 2 + Math.floor(Math.random() * 4) : 1;
    const f = 2200 + Math.random() * 2400;
    for (let i = 0; i < n; i++) {
      const tt = t + i * (0.09 + Math.random() * 0.05);
      if (kind < 0.5) this._tone(out, tt, 0.07, { f: f * (1 + i * 0.06), f1: f * 1.4, vol: 1 });
      else if (kind < 0.8) { this._tone(out, tt, 0.35, { f: f * 0.6, f1: f * 0.9, vol: 0.8 }); this._tone(out, tt + 0.3, 0.3, { f: f * 0.9, f1: f * 0.5, vol: 0.7 }); }
      else { // parrot squawk
        this._noise(out, tt, 0.18, { type: 'bandpass', f: 1800, f1: 1400, q: 4, vol: 0.9 }); this._tone(out, tt, 0.18, { type: 'sawtooth', f: 900, f1: 700, vol: 0.2 });
      }
    }
  }
  _cricket() {
    const ctx = this.ctx, t = ctx.currentTime;
    const out = ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8;
    out.gain.value = 0.015 + Math.random() * 0.015; out.connect(p); p.connect(this.amb);
    const f = 4200 + Math.random() * 900, reps = 3 + Math.floor(Math.random() * 5);
    for (let i = 0; i < reps; i++) this._tone(out, t + i * 0.12, 0.06, { f, vol: 1, type: 'triangle' });
    if (Math.random() < 0.3) for (let i = 0; i < 2; i++) this._tone(out, t + 0.5 + i * 0.25, 0.12, { f: 380, f1: 300, vol: 1.6, type: 'triangle' }); // tree frog
  }

  // ---------------------------------------------------------------- music
  _initMusic() {
    this.bpm = 96; this.step = 0; this.nextT = this.ctx.currentTime + 0.3; this.bar = 0;
    this.layers = { explore: 0, tension: 0, combat: 0, radio: 0 };
    this.lvl = { explore: 1, tension: 0, combat: 0, radio: 0 };
    this.melSeed = 1;
    this.mgain = {};
    for (const k in this.layers) { const g = this.ctx.createGain(); g.gain.value = 0; g.connect(this.music); g.connect(this.mverbIn); this.mgain[k] = g; }
    this.chordI = 0;
    setInterval(() => this._schedule(), 30);
  }
  musicSting(kind) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.05;
    const out = ctx.createGain(); out.gain.value = 0.5; out.connect(this.music); out.connect(this.mverbIn);
    if (kind === 'victory') {
      const seq = [[67, 0, 0.18], [72, 0.18, 0.18], [76, 0.36, 0.18], [79, 0.54, 0.7], [76, 0.95, 0.15], [79, 1.1, 1.2]];
      for (const [m, dt, d] of seq) this._brass(out, t + dt, NOTE(m), d, 0.6);
      for (const m of [48, 55, 64]) this._brass(out, t + 1.1, NOTE(m), 1.2, 0.3);
      this._timbales(out, t + 0.9, 6);
    } else if (kind === 'mission') {
      const seq = [[69, 0, 0.3], [72, 0.3, 0.3], [76, 0.6, 1.4]];
      for (const [m, dt, d] of seq) this._guitar(out, t + dt, NOTE(m), d, 0.6);
      for (const m of [57, 64, 69, 72]) this._guitar(out, t + 0.6 + (m - 57) * 0.004, NOTE(m), 1.6, 0.3);
    } else if (kind === 'fail') {
      for (const [m, dt] of [[64, 0], [63, 0.35], [62, 0.7], [61, 1.05]]) this._brass(out, t + dt, NOTE(m), 0.4, 0.5);
    } else if (kind === 'spotted') {
      this._brass(out, t, NOTE(62), 0.15, 0.6); this._brass(out, t + 0.15, NOTE(63), 0.5, 0.6); this._noise(out, t, 0.6, { type: 'bandpass', f: 4000, q: 0.5, vol: 0.2 });
    }
  }
  setRadio(station) { this.stationOn = station; }
  radio(station, off) { this.stationOn = off ? 0 : station; }

  _modeTargets() {
    const P = G.player, N = G.npcs;
    const T = { explore: 0, tension: 0, combat: 0, radio: 0 };
    if (!P) return T;
    if (P.inVehicle && this.stationOn > 0 && this.stationOn < 3 + 1 && P.inVehicle.radioName) { T.radio = 1; return T; }
    const combat = (N?.combatCount || 0) > 0 || (N?.heat || 0) >= 2;
    const tension = (N?.detectMax || 0) > 0.15 || (N?.heat || 0) > 0;
    if (combat) T.combat = 1; else if (tension) T.tension = 1; else T.explore = G.inMenu ? 0.6 : 0.75;
    return T;
  }

  _schedule() {
    if (!this.ready || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const T = this._modeTargets();
    for (const k in T) { this.lvl[k] += (T[k] - this.lvl[k]) * 0.04; this.mgain[k].gain.setTargetAtTime(this.lvl[k] * (k === 'explore' ? 0.9 : 1), ctx.currentTime, 0.3); }
    const tempo = this.lvl.combat > 0.5 ? 190 : this.lvl.radio > 0.5 ? [0, 104, 78, 172][this.stationOn] || 100 : this.lvl.tension > 0.5 ? 104 : (G.sky?.isNight ? 78 : 96);
    this.bpm += (tempo - this.bpm) * 0.08;
    const spb = 60 / this.bpm / 4; // 16ths
    while (this.nextT < ctx.currentTime + 0.12) {
      this._step(this.nextT, this.step, spb);
      this.nextT += spb; this.step = (this.step + 1) % 32;
      if (this.step === 0) { this.bar++; if (this.bar % 2 === 0) this.chordI = (this.chordI + 1) % 4; }
    }
    if (this.eng) this._engineUpdate(0.03);
  }

  _step(t, s, spb) {
    const L = this.lvl, s16 = s % 16;
    const night = G.sky?.isNight;
    // progression: minor noir Am-Dm-E7-Am / major son C-F-G7-C
    const minor = L.combat > 0.3 || L.tension > 0.3 || night;
    const PROG = minor ? [[57, 60, 64], [62, 65, 69], [64, 68, 71, 74], [57, 60, 64]] : [[60, 64, 67], [65, 69, 72], [67, 71, 74, 77], [60, 64, 67]];
    const ch = PROG[this.chordI];
    const root = ch[0] - 24;
    // ---- explore: son / bolero — guitar arpeggio, tumbao bass, clave, shaker, occasional melody
    if (L.explore > 0.02) {
      const g = this.mgain.explore;
      const CLAVE = [0, 3, 6, 10, 12]; // 3-2 son clave in 16ths over 1 bar
      if (CLAVE.includes(s16)) this._clave(g, t, 0.25);
      if (s % 2 === 0) this._shaker(g, t, s % 4 === 0 ? 0.05 : 0.03);
      const arp = [0, 1, 2, 1, 2, 1, 0, 2];
      if (s % 2 === 0) this._guitar(g, t, NOTE(ch[arp[(s / 2) % 8] % ch.length] + (s % 8 === 0 ? -12 : 0)), spb * 3, 0.22);
      if (s16 === 6 || s16 === 12 || (s16 === 0 && s === 0)) this._bass(g, t, NOTE(s16 === 12 ? root + 7 : root), spb * 4, 0.45);
      if (s16 === 14 && Math.random() < 0.5) this._bongo(g, t, 0.15, 1);
      this._melody(g, t, s, ch, spb, 0.16, night ? 'flute' : 'trumpetMute');
    }
    // ---- tension: heartbeat pulse, muted strings, ticking guiro
    if (L.tension > 0.02) {
      const g = this.mgain.tension;
      if (s16 === 0 || s16 === 3) this._bass(g, t, NOTE(root), spb * 2, 0.5);
      if (s % 4 === 2) this._guiro(g, t, 0.06);
      if (s16 === 0) this._pad(g, t, ch.map(NOTE), spb * 16, 0.06);
      if (s16 % 8 === 4) this._noise(g, t, 0.05, { type: 'highpass', f: 6000, vol: 0.06 });
    }
    // ---- combat: salsa / mambo — piano montuno, tumbao, congas, cowbell, brass stabs
    if (L.combat > 0.02) {
      const g = this.mgain.combat;
      const CLAVE = [0, 3, 6, 10, 12];
      if (CLAVE.includes(s16)) this._clave(g, t, 0.25);
      if (s % 4 === 0) this._cowbell(g, t, s16 === 0 ? 0.25 : 0.15);
      const CONGA = { 2: 1, 3: 1, 6: 2, 7: 2, 10: 1, 11: 1, 14: 2, 15: 2 };
      if (CONGA[s16]) this._conga(g, t, 0.35, CONGA[s16]);
      // tumbao: anticipated bass on the "and" of 2 and on 4
      if (s16 === 6 || s16 === 12) this._bass(g, t, NOTE(s16 === 6 ? root + 7 : root + 12), spb * 5, 0.6);
      // montuno: syncopated piano pattern
      const MONT = [0, 2, 3, 5, 6, 8, 10, 11, 13, 14];
      if (MONT.includes(s16)) { const n = ch[(MONT.indexOf(s16)) % ch.length] + 12; this._piano(g, t, NOTE(n), spb * 1.5, 0.22); if (s16 % 4 === 0) this._piano(g, t, NOTE(n - 12), spb * 1.5, 0.14); }
      // brass stabs at heat >= 2
      if ((G.npcs?.heat || 0) >= 1 && (s === 14 || s === 15 || s === 30)) for (const n of ch) this._brass(g, t, NOTE(n + 12), spb * (s === 15 ? 2.5 : 1), 0.18);
      if (s16 === 15 && Math.random() < 0.4) this._timbales(g, t, 3);
    }
    // ---- radio: three styles of full "songs"
    if (L.radio > 0.02) {
      const g = this.mgain.radio, st = this.stationOn;
      if (st === 1) { // son clásico
        if ([0, 3, 6, 10, 12].includes(s16)) this._clave(g, t, 0.2);
        if (s % 2 === 0) this._guitar(g, t, NOTE(ch[(s / 2) % ch.length] + 12), spb * 2, 0.18);
        if (s16 === 6 || s16 === 12) this._bass(g, t, NOTE(s16 === 6 ? root + 7 : root + 12), spb * 4, 0.5);
        if (s % 4 === 2) this._shaker(g, t, 0.05);
        if ([2, 3, 10, 11].includes(s16)) this._bongo(g, t, 0.18, s16 % 2 + 1);
        this._melody(g, t, s, ch, spb, 0.2, 'trumpetMute');
      } else if (st === 2) { // bolero
        if (s16 === 0 || s16 === 6 || s16 === 8 || s16 === 12) this._bongo(g, t, 0.12, s16 === 0 ? 1 : 2);
        if (s % 2 === 0) this._shaker(g, t, 0.03);
        if (s % 4 === 0) this._guitar(g, t, NOTE(ch[(s / 4) % ch.length]), spb * 4, 0.2);
        if (s16 === 0 || s16 === 8) this._bass(g, t, NOTE(root + (s16 === 8 ? 7 : 0)), spb * 7, 0.45);
        if (s16 === 0) this._pad(g, t, ch.map(n => NOTE(n)), spb * 16, 0.05);
        this._melody(g, t, s, ch, spb * 1.6, 0.2, 'flute');
      } else if (st === 3) { // mambo
        if (s % 4 === 0) this._cowbell(g, t, 0.18);
        if ([2, 3, 6, 7, 10, 11, 14, 15].includes(s16)) this._conga(g, t, 0.3, s16 % 2 + 1);
        if (s16 === 6 || s16 === 12) this._bass(g, t, NOTE(s16 === 6 ? root + 7 : root + 12), spb * 5, 0.55);
        if ([0, 2, 3, 5, 6, 8, 10, 11, 13, 14].includes(s16)) this._piano(g, t, NOTE(ch[s16 % ch.length] + 12), spb * 1.5, 0.18);
        if (s === 6 || s === 7 || s === 22 || s === 23) for (const n of ch) this._brass(g, t, NOTE(n + 12), spb, 0.15);
        this._melody(g, t, s, ch, spb, 0.18, 'sax');
      }
    }
  }
  _melody(out, t, s, ch, spb, vol, inst) {
    // phrase-based random walk on the scale, re-seeded per 4 bars so phrases repeat
    if (s % 2 !== 0) return;
    const R = mulberry32(this.bar * 7 + Math.floor(s / 8) * 13 + (this.bar % 4 === 2 ? 0 : 1));
    if (R() < 0.42) return;
    const minorScale = [57, 59, 60, 62, 64, 65, 68, 69, 71, 72, 74, 76];
    const majorScale = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79];
    const sc = ch[0] % 12 === 9 || ch[0] % 12 === 2 || ch[1] - ch[0] === 3 ? minorScale : majorScale;
    let idx = Math.floor(R() * sc.length);
    if (R() < 0.5) { const tones = sc.filter(n => ch.some(c => (c - n) % 12 === 0)); idx = sc.indexOf(tones[Math.floor(R() * tones.length)] ?? sc[0]); }
    const note = sc[clamp(idx, 0, sc.length - 1)] + 12;
    const dur = spb * (R() < 0.3 ? 4 : 2);
    if (inst === 'flute') this._flute(out, t, NOTE(note), dur, vol);
    else if (inst === 'sax') this._brass(out, t, NOTE(note - 12), dur, vol * 0.9, true);
    else this._brass(out, t, NOTE(note), dur, vol * 0.8, true);
  }

  // ---- instruments
  _guitar(out, t, f, dur, vol) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = f * 1.002;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1; lp.frequency.setValueAtTime(Math.min(8000, f * 8), t); lp.frequency.exponentialRampToValueAtTime(Math.max(200, f * 1.5), t + 0.3);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.setTargetAtTime(0, t + 0.01, Math.max(0.12, dur * 0.6));
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(out);
    o.start(t); o2.start(t); o.stop(t + dur * 4 + 0.5); o2.stop(t + dur * 4 + 0.5);
  }
  _piano(out, t, f, dur, vol) {
    const ctx = this.ctx;
    for (const [m, k] of [[1, 1], [2, 0.35], [3, 0.12]]) {
      const o = ctx.createOscillator(); o.type = m === 1 ? 'triangle' : 'sine'; o.frequency.value = f * m;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * k, t + 0.003); g.gain.setTargetAtTime(0, t + 0.01, dur * 0.8 / m);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + dur * 5);
    }
  }
  _bass(out, t, f, dur, vol) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.setTargetAtTime(0, t + dur * 0.5, dur * 0.3);
    const g2 = ctx.createGain(); g2.gain.value = 0.4; o2.connect(g2); g2.connect(g);
    o.connect(g); g.connect(out); o.start(t); o2.start(t); o.stop(t + dur * 2); o2.stop(t + dur * 2);
  }
  _brass(out, t, f, dur, vol, legato) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(f * 1.5, t); lp.frequency.linearRampToValueAtTime(f * (legato ? 4 : 7), t + 0.05); lp.frequency.setTargetAtTime(f * 3, t + 0.06, 0.1);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + (legato ? 0.04 : 0.015)); g.gain.setValueAtTime(vol * 0.8, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur + 0.06);
    for (const d of [-7, 0, 7]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; // vibrato
      const lfo = ctx.createOscillator(); lfo.frequency.value = 5.5; const lg = ctx.createGain(); lg.gain.value = legato ? 6 : 0; lfo.connect(lg); lg.connect(o.detune); lfo.start(t); lfo.stop(t + dur + 0.2);
      o.connect(lp); o.start(t); o.stop(t + dur + 0.2); }
    const gg = ctx.createGain(); gg.gain.value = 0.25; lp.connect(gg); gg.connect(g); g.connect(out);
  }
  _flute(out, t, f, dur, vol) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5; const lg = ctx.createGain(); lg.gain.value = f * 0.006; lfo.connect(lg); lg.connect(o.frequency);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.06); g.gain.setValueAtTime(vol * 0.85, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.1);
    o.connect(g); g.connect(out); o.start(t); lfo.start(t); o.stop(t + dur + 0.2); lfo.stop(t + dur + 0.2);
    this._noise(out, t, dur, { type: 'bandpass', f: f * 2, q: 8, vol: vol * 0.15, a: 0.05 });
  }
  _pad(out, t, fs, dur, vol) {
    const ctx = this.ctx;
    for (const f of fs) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.1); }
  }
  _clave(out, t, vol) { this._tone(out, t, 0.06, { f: 2500, vol, type: 'sine' }); this._tone(out, t, 0.03, { f: 5000, vol: vol * 0.3 }); }
  _shaker(out, t, vol) { this._noise(out, t, 0.05, { type: 'highpass', f: 7000, vol, a: 0.01 }); }
  _guiro(out, t, vol) { for (let i = 0; i < 5; i++) this._noise(out, t + i * 0.015, 0.012, { type: 'bandpass', f: 3500, q: 3, vol }); }
  _bongo(out, t, vol, hi) { this._tone(out, t, 0.12, { f: hi === 1 ? 420 : 320, f1: hi === 1 ? 360 : 260, vol }); this._noise(out, t, 0.02, { type: 'bandpass', f: 2000, vol: vol * 0.3 }); }
  _conga(out, t, vol, k) { this._tone(out, t, 0.18, { f: k === 1 ? 260 : 200, f1: k === 1 ? 220 : 170, vol }); this._noise(out, t, 0.03, { type: 'bandpass', f: 1200, vol: vol * 0.25 }); }
  _cowbell(out, t, vol) { const ctx = this.ctx; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 800; bp.Q.value = 3; bp.connect(out); this._tone(bp, t, 0.25, { type: 'square', f: 540, vol }); this._tone(bp, t, 0.25, { type: 'square', f: 800, vol: vol * 0.7 }); }
  _timbales(out, t, n) { for (let i = 0; i < n; i++) { this._tone(out, t + i * 0.06, 0.15, { f: 600 - i * 40, f1: 520 - i * 40, vol: 0.25 }); this._noise(out, t + i * 0.06, 0.08, { type: 'bandpass', f: 3000, vol: 0.12 }); } }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    if (!this.ready) return;
    this._ambUpdate(dt);
  }
}

// ======================================================================
// one-shot sound designs. `this` = Audio, out = destination node, t = start
// ======================================================================
const GUNS = { pistol: 1, revolver: 1, shotgun: 1, smg: 1, rifle: 1, sniper: 1, npcRifle: 1, npcPistol: 1, npcShotgun: 1, launcher: 1, explosion: 1 };
function gunshot(A, out, t, { crack = 3000, body = 900, thump = 110, len = 0.25, vol = 1, tail = 0.4, dist = 0 }) {
  const far = clamp(dist / 120, 0, 1);
  A._noise(out, t, 0.012, { type: 'highpass', f: crack, vol: vol * (1 - far * 0.8) });                       // transient
  A._noise(out, t, len, { type: 'lowpass', f: body * 3, f1: body * 0.5, q: 0.8, vol: vol * 0.9, decay: len * 0.25 }); // body
  A._tone(out, t, len * 0.8, { f: thump, f1: thump * 0.35, vol: vol * 0.9 });                                  // low punch
  A._noise(out, t + 0.02, tail, { type: 'bandpass', f: 600, q: 0.5, vol: vol * 0.25, decay: tail * 0.3, brown: true }); // tail
}
const SFX = {
  pistol(out, t, o, d) { gunshot(this, out, t, { crack: 3500, body: 1200, thump: 140, len: 0.22, vol: 0.9, dist: d }); this._noise(out, t + 0.03, 0.03, { type: 'bandpass', f: 4200, q: 4, vol: 0.15 }); },
  revolver(out, t, o, d) { gunshot(this, out, t, { crack: 2800, body: 900, thump: 100, len: 0.35, vol: 1.1, tail: 0.7, dist: d }); },
  shotgun(out, t, o, d) { gunshot(this, out, t, { crack: 2200, body: 700, thump: 75, len: 0.45, vol: 1.25, tail: 0.9, dist: d }); },
  smg(out, t, o, d) { gunshot(this, out, t, { crack: 3800, body: 1400, thump: 150, len: 0.14, vol: 0.75, tail: 0.25, dist: d }); },
  rifle(out, t, o, d) { gunshot(this, out, t, { crack: 4200, body: 1100, thump: 110, len: 0.3, vol: 1.05, tail: 0.8, dist: d }); },
  sniper(out, t, o, d) { gunshot(this, out, t, { crack: 5000, body: 900, thump: 70, len: 0.5, vol: 1.3, tail: 1.5, dist: d }); },
  npcRifle(out, t, o, d) { gunshot(this, out, t, { crack: 3600, body: 1000, thump: 120, len: 0.2, vol: 0.8, tail: 0.5, dist: d }); },
  npcPistol(out, t, o, d) { gunshot(this, out, t, { crack: 3300, body: 1300, thump: 140, len: 0.18, vol: 0.7, tail: 0.4, dist: d }); },
  npcShotgun(out, t, o, d) { gunshot(this, out, t, { crack: 2000, body: 650, thump: 80, len: 0.4, vol: 1.0, tail: 0.8, dist: d }); },
  crossbow(out, t) { this._tone(out, t, 0.18, { type: 'triangle', f: 180, f1: 90, vol: 0.6 }); this._noise(out, t, 0.12, { type: 'bandpass', f: 1500, f1: 600, q: 2, vol: 0.4 }); this._noise(out, t + 0.02, 0.25, { type: 'highpass', f: 3000, vol: 0.15 }); },
  launcher(out, t) { this._noise(out, t, 0.9, { type: 'bandpass', f: 600, f1: 3000, q: 0.7, vol: 0.9 }); this._tone(out, t, 0.2, { f: 90, f1: 40, vol: 0.8 }); this._noise(out, t, 0.04, { type: 'highpass', f: 2000, vol: 0.6 }); },
  fwLaunch(out, t) { this._noise(out, t, 1.1, { type: 'bandpass', f: 1200, f1: 5000, q: 2, vol: 0.5 }); this._tone(out, t, 1.0, { f: 900, f1: 2600, vol: 0.12, type: 'sine' }); },
  fireworkBoom(out, t, o, d) {
    this._tone(out, t, 0.6, { f: 90, f1: 30, vol: 1.1 }); this._noise(out, t, 0.9, { type: 'lowpass', f: 2500, f1: 200, vol: 1, decay: 0.2, brown: false });
    for (let i = 0; i < 18; i++) this._noise(out, t + 0.25 + Math.random() * 1.4, 0.03, { type: 'highpass', f: 3000 + Math.random() * 3000, vol: 0.25 * Math.random() }); // crackle
  },
  explosion(out, t, o, d) {
    this._noise(out, t, 0.02, { type: 'highpass', f: 1500, vol: 1 });
    this._tone(out, t, 1.2, { f: 70, f1: 22, vol: 1.4 });
    this._noise(out, t, 2.2, { type: 'lowpass', f: 1800, f1: 120, vol: 1.3, decay: 0.45, brown: true });
    this._noise(out, t + 0.05, 1.4, { type: 'bandpass', f: 400, q: 0.4, vol: 0.6, decay: 0.4 });
    for (let i = 0; i < 10; i++) this._noise(out, t + 0.3 + Math.random() * 1.5, 0.05, { type: 'bandpass', f: 2000 + Math.random() * 2000, q: 2, vol: 0.15 }); // debris
  },
  firecracker(out, t) { for (let i = 0; i < 9; i++) { const tt = t + i * 0.07 + Math.random() * 0.04; this._noise(out, tt, 0.06, { type: 'highpass', f: 1500, vol: 0.9 }); this._tone(out, tt, 0.06, { f: 220, f1: 90, vol: 0.5 }); } this._tone(out, t, 0.6, { f: 80, f1: 30, vol: 0.9 }); },
  thunder(out, t) { this._noise(out, t, 5, { type: 'lowpass', f: 300, f1: 60, vol: 1.2, a: 0.3, decay: 1.2, brown: true }); this._noise(out, t, 0.4, { type: 'lowpass', f: 1200, vol: 0.4 }); },
  dry(out, t) { this._noise(out, t, 0.02, { type: 'bandpass', f: 3500, q: 6, vol: 0.4 }); },
  click(out, t, o) { this._noise(out, t, 0.02, { type: 'bandpass', f: 3000, q: 5, vol: 0.5 * (o.vol ?? 1) }); },
  magOut(out, t) { this._noise(out, t, 0.04, { type: 'bandpass', f: 1800, q: 4, vol: 0.5 }); this._noise(out, t + 0.05, 0.08, { type: 'bandpass', f: 900, q: 3, vol: 0.4 }); },
  magIn(out, t) { this._noise(out, t, 0.03, { type: 'bandpass', f: 1200, q: 3, vol: 0.5 }); this._noise(out, t + 0.04, 0.03, { type: 'bandpass', f: 2600, q: 6, vol: 0.6 }); this._tone(out, t + 0.04, 0.05, { f: 300, f1: 200, vol: 0.2 }); },
  slideRack(out, t) { this._noise(out, t, 0.06, { type: 'bandpass', f: 2200, f1: 1400, q: 3, vol: 0.5 }); this._noise(out, t + 0.07, 0.03, { type: 'bandpass', f: 3200, q: 6, vol: 0.6 }); },
  bolt(out, t) { this._noise(out, t, 0.05, { type: 'bandpass', f: 1600, q: 4, vol: 0.5 }); this._noise(out, t + 0.03, 0.06, { type: 'bandpass', f: 2600, f1: 1800, q: 3, vol: 0.4 }); },
  lever(out, t) { this._noise(out, t, 0.04, { type: 'bandpass', f: 1400, q: 5, vol: 0.5 }); this._noise(out, t + 0.05, 0.04, { type: 'bandpass', f: 2400, q: 5, vol: 0.4 }); },
  craneOpen(out, t) { this._noise(out, t, 0.05, { type: 'bandpass', f: 2000, q: 6, vol: 0.4 }); this._tone(out, t, 0.1, { f: 1800, f1: 1500, vol: 0.05 }); },
  craneClose(out, t) { this._noise(out, t, 0.03, { type: 'bandpass', f: 2600, q: 6, vol: 0.6 }); this._noise(out, t + 0.12, 0.25, { type: 'bandpass', f: 4000, q: 10, vol: 0.12 }); },
  breakOpen(out, t) { this._noise(out, t, 0.06, { type: 'bandpass', f: 900, q: 3, vol: 0.6 }); },
  breakClose(out, t) { this._noise(out, t, 0.04, { type: 'bandpass', f: 1400, q: 3, vol: 0.8 }); this._tone(out, t, 0.08, { f: 200, f1: 120, vol: 0.3 }); },
  shellIn(out, t, o) { this._noise(out, t, 0.04, { type: 'bandpass', f: 1100, q: 3, vol: 0.5 * (o.vol ?? 1) }); },
  shellsDrop(out, t) { for (let i = 0; i < 6; i++) this._tone(out, t + 0.2 + i * 0.05 + Math.random() * 0.04, 0.12, { f: 3200 + Math.random() * 1500, vol: 0.05 }); },
  shell(out, t) { this._tone(out, t, 0.1, { f: 3500 + Math.random() * 1000, vol: 0.05 }); this._tone(out, t + 0.12, 0.08, { f: 3000 + Math.random() * 1000, vol: 0.03 }); },
  equip(out, t) { this._noise(out, t, 0.12, { type: 'bandpass', f: 800, q: 1, vol: 0.25 }); this._noise(out, t + 0.1, 0.03, { type: 'bandpass', f: 2600, q: 5, vol: 0.3 }); },
  swoosh(out, t) { this._noise(out, t, 0.25, { type: 'bandpass', f: 600, f1: 1800, q: 1.2, vol: 0.4, a: 0.08 }); },
  punch(out, t, o) { this._tone(out, t, 0.12, { f: 140, f1: 50, vol: 0.9 * (o.vol ?? 1) }); this._noise(out, t, 0.06, { type: 'lowpass', f: 1500, vol: 0.7 }); this._noise(out, t, 0.25, { type: 'bandpass', f: 500, f1: 1500, q: 1, vol: 0.2, a: 0.05 }); },
  thump(out, t) { this._tone(out, t, 0.15, { f: 100, f1: 45, vol: 0.9 }); this._noise(out, t, 0.08, { type: 'lowpass', f: 900, vol: 0.6 }); },
  hit(out, t, o) { this._tone(out, t, 0.04, { f: 1800, vol: 0.25 * (o.vol ?? 1) / 0.45, type: 'triangle' }); },
  hitKO(out, t) { this._tone(out, t, 0.05, { f: 1500, vol: 0.3, type: 'triangle' }); this._tone(out, t + 0.05, 0.12, { f: 2000, f1: 2600, vol: 0.2, type: 'triangle' }); },
  hurtNpc(out, t) { this._noise(out, t, 0.05, { type: 'bandpass', f: 600, q: 1, vol: 0.4 }); },
  ricochet(out, t) { this._tone(out, t, 0.35, { f: 3200 + Math.random() * 1500, f1: 1200, vol: 0.12, type: 'sine' }); },
  whizz(out, t) { this._noise(out, t, 0.18, { type: 'bandpass', f: 2500, f1: 1200, q: 4, vol: 0.5, a: 0.06 }); },
  step(out, t, o) {
    const s = o.surface || 'dirt', v = o.vol ?? 0.5;
    if (s === 'water') { this._noise(out, t, 0.25, { type: 'bandpass', f: 900, f1: 500, q: 1, vol: v * 0.8 }); return; }
    if (s === 'wood') { this._tone(out, t, 0.08, { f: 180, f1: 120, vol: v * 0.7 }); this._noise(out, t, 0.05, { type: 'bandpass', f: 700, q: 2, vol: v * 0.4 }); return; }
    if (s === 'metal') { this._noise(out, t, 0.06, { type: 'bandpass', f: 2000, q: 5, vol: v * 0.5 }); this._tone(out, t, 0.15, { f: 900, vol: v * 0.05 }); return; }
    if (s === 'concrete') { this._noise(out, t, 0.05, { type: 'bandpass', f: 1600, q: 1.5, vol: v * 0.6 }); return; }
    if (s === 'grass') { this._noise(out, t, 0.12, { type: 'highpass', f: 2500, vol: v * 0.3, a: 0.02 }); this._noise(out, t, 0.06, { type: 'lowpass', f: 500, vol: v * 0.4 }); return; }
    if (s === 'sand') { this._noise(out, t, 0.14, { type: 'bandpass', f: 1200, q: 0.6, vol: v * 0.35, a: 0.03 }); return; }
    this._noise(out, t, 0.08, { type: 'bandpass', f: 800, q: 0.8, vol: v * 0.6 }); this._noise(out, t, 0.05, { type: 'highpass', f: 4000, vol: v * 0.1 });
  },
  jump(out, t) { this._noise(out, t, 0.12, { type: 'bandpass', f: 700, q: 1, vol: 0.3 }); },
  land(out, t, o) { this._tone(out, t, 0.12, { f: 90, f1: 50, vol: 0.6 * (o.vol ?? 1) }); this._noise(out, t, 0.1, { type: 'lowpass', f: 800, vol: 0.5 * (o.vol ?? 1) }); },
  slide(out, t) { this._noise(out, t, 0.7, { type: 'bandpass', f: 600, f1: 300, q: 0.7, vol: 0.4, a: 0.03 }); },
  mantle(out, t) { this._noise(out, t, 0.2, { type: 'bandpass', f: 500, q: 1, vol: 0.3 }); this._tone(out, t + 0.1, 0.1, { f: 120, f1: 80, vol: 0.3 }); },
  ladder(out, t) { this._noise(out, t, 0.06, { type: 'bandpass', f: 1500, q: 4, vol: 0.3 }); },
  swim(out, t) { this._noise(out, t, 0.4, { type: 'bandpass', f: 700, f1: 400, q: 0.8, vol: 0.3, a: 0.1 }); },
  splash(out, t, o) { this._noise(out, t, 0.6, { type: 'lowpass', f: 2500, f1: 500, vol: 0.8 * (o.vol ?? 1) }); for (let i = 0; i < 6; i++) this._tone(out, t + 0.05 + Math.random() * 0.4, 0.05, { f: 800 + Math.random() * 1500, vol: 0.05 }); },
  grunt(out, t) { this._tone(out, t, 0.25, { type: 'sawtooth', f: 130, f1: 95, vol: 0.15 }); this._noise(out, t, 0.2, { type: 'bandpass', f: 500, q: 2, vol: 0.2 }); },
  dartOut(out, t) { this._noise(out, t, 0.05, { type: 'bandpass', f: 2500, q: 5, vol: 0.3 }); },
  pop(out, t) { this._tone(out, t, 0.04, { f: 600, f1: 200, vol: 0.6 }); this._noise(out, t, 0.03, { type: 'bandpass', f: 1500, q: 3, vol: 0.5 }); },
  bandage(out, t) { this._noise(out, t, 0.8, { type: 'bandpass', f: 1800, q: 1, vol: 0.15, a: 0.2 }); },
  cloth(out, t, o) { this._noise(out, t, 0.18, { type: 'bandpass', f: 1300, q: 0.8, vol: 0.2 * (o.vol ?? 1), a: 0.05 }); },
  healDone(out, t) { this._tone(out, t, 0.3, { f: 660, vol: 0.08 }); this._tone(out, t + 0.1, 0.4, { f: 990, vol: 0.06 }); },
  fuse(out, t) { this._noise(out, t, 0.9, { type: 'highpass', f: 4000, vol: 0.18, a: 0.05 }); },
  heart(out, t, o) { this._tone(out, t, 0.12, { f: 55, f1: 40, vol: o.vol }); this._tone(out, t + 0.18, 0.1, { f: 50, f1: 38, vol: o.vol * 0.7 }); },
  cash(out, t) { this._tone(out, t, 0.08, { f: 2093, vol: 0.12, type: 'triangle' }); this._tone(out, t + 0.06, 0.2, { f: 2637, vol: 0.1, type: 'triangle' }); this._noise(out, t, 0.08, { type: 'highpass', f: 5000, vol: 0.1 }); },
  ammo(out, t) { this._noise(out, t, 0.05, { type: 'bandpass', f: 1500, q: 3, vol: 0.4 }); this._noise(out, t + 0.06, 0.05, { type: 'bandpass', f: 2200, q: 3, vol: 0.3 }); },
  buy(out, t) { this._tone(out, t, 0.1, { f: 1568, vol: 0.12, type: 'triangle' }); this._tone(out, t + 0.08, 0.1, { f: 2093, vol: 0.12, type: 'triangle' }); this._tone(out, t + 0.16, 0.3, { f: 2637, vol: 0.12, type: 'triangle' }); },
  levelup(out, t) { [523, 659, 784, 1047].forEach((f, i) => this._tone(out, t + i * 0.08, 0.4, { f, vol: 0.12, type: 'triangle' })); },
  promotion(out, t) { [392, 523, 659, 784, 1047].forEach((f, i) => { this._tone(out, t + i * 0.12, 0.6, { f, vol: 0.12, type: 'sawtooth' }); this._tone(out, t + i * 0.12, 0.6, { f: f * 1.5, vol: 0.05, type: 'triangle' }); }); },
  relic(out, t) { [784, 988, 1175, 1568, 1976].forEach((f, i) => this._tone(out, t + i * 0.09, 1.2, { f, vol: 0.08, type: 'sine', decay: 0.4 })); },
  liberated(out, t) { [523, 659, 784].forEach((f, i) => this._tone(out, t + i * 0.15, 0.9, { f, vol: 0.1, type: 'triangle' })); },
  tag(out, t) { this._tone(out, t, 0.06, { f: 1800, vol: 0.12, type: 'square' }); this._tone(out, t + 0.08, 0.08, { f: 2400, vol: 0.1, type: 'square' }); this._noise(out, t, 0.03, { type: 'highpass', f: 6000, vol: 0.2 }); },
  vendetta(out, t) { this._tone(out, t, 1.2, { f: 60, f1: 120, vol: 0.6, type: 'sawtooth' }); this._noise(out, t, 1.0, { type: 'bandpass', f: 300, f1: 3000, q: 1, vol: 0.4, a: 0.3 }); [440, 554, 659].forEach((f) => this._tone(out, t + 0.6, 1.0, { f, vol: 0.06, type: 'sawtooth' })); },
  alert(out, t) { this._tone(out, t, 0.25, { type: 'sawtooth', f: 210, f1: 260, vol: 0.12 }); this._noise(out, t, 0.25, { type: 'bandpass', f: 900, q: 3, vol: 0.2 }); },
  huh(out, t) { this._tone(out, t, 0.25, { type: 'sawtooth', f: 140, f1: 190, vol: 0.08, curve: 'lin' }); },
  surrender(out, t) { this._tone(out, t, 0.4, { type: 'sawtooth', f: 200, f1: 130, vol: 0.08 }); },
  scream(out, t) { this._tone(out, t, 0.5, { type: 'sawtooth', f: 520, f1: 380, vol: 0.05 }); this._noise(out, t, 0.4, { type: 'bandpass', f: 1500, q: 3, vol: 0.06 }); },
  whistle(out, t) { this._tone(out, t, 0.2, { f: 1800, f1: 2400, vol: 0.12 }); this._tone(out, t + 0.25, 0.3, { f: 2400, f1: 1600, vol: 0.12 }); },
  siren(out, t) { this._tone(out, t, 2.1, { type: 'sawtooth', f: 500, f1: 900, vol: 0.12, curve: 'lin', a: 0.05 }); },
  sabotage(out, t) { this._noise(out, t, 0.3, { type: 'bandpass', f: 3000, q: 2, vol: 0.3 }); this._tone(out, t + 0.1, 0.3, { f: 800, f1: 200, vol: 0.15, type: 'square' }); },
  horn(out, t) { this._tone(out, t, 0.5, { type: 'sawtooth', f: 392, vol: 0.12 }); this._tone(out, t, 0.5, { type: 'sawtooth', f: 494, vol: 0.1 }); },
  crash(out, t) { this._noise(out, t, 0.5, { type: 'lowpass', f: 3000, f1: 300, vol: 0.9, decay: 0.12 }); this._tone(out, t, 0.2, { f: 90, f1: 40, vol: 0.7 }); for (let i = 0; i < 5; i++) this._tone(out, t + Math.random() * 0.3, 0.2, { f: 1200 + Math.random() * 3000, vol: 0.04 }); },
  doorOpen(out, t) { this._noise(out, t, 0.1, { type: 'bandpass', f: 1100, q: 3, vol: 0.4 }); },
  doorClose(out, t) { this._tone(out, t, 0.15, { f: 110, f1: 60, vol: 0.5 }); this._noise(out, t, 0.08, { type: 'lowpass', f: 1500, vol: 0.5 }); },
  engineRev(out, t) { this._tone(out, t, 1.0, { type: 'sawtooth', f: 50, f1: 140, vol: 0.2 }); },
  shift(out, t) { this._noise(out, t, 0.05, { type: 'bandpass', f: 900, q: 3, vol: 0.2 }); },
  thunk(out, t) { this._tone(out, t, 0.1, { f: 160, f1: 80, vol: 0.4 }); this._noise(out, t, 0.04, { type: 'bandpass', f: 1200, q: 2, vol: 0.3 }); },
};

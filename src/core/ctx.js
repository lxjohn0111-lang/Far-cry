// Global game context. Every system registers itself here so modules can talk
// to each other without deep import chains.
export class EventBus {
  constructor() { this.map = new Map(); }
  on(name, fn) {
    if (!this.map.has(name)) this.map.set(name, new Set());
    this.map.get(name).add(fn);
    return () => this.map.get(name).delete(fn);
  }
  emit(name, ...args) {
    const s = this.map.get(name);
    if (s) for (const fn of [...s]) { try { fn(...args); } catch (e) { console.error('[event ' + name + ']', e); } }
  }
}

export const G = {
  events: new EventBus(),
  time: 0,          // game time (seconds, scaled)
  realTime: 0,      // wall time
  dt: 0,            // scaled delta
  rawDt: 0,         // unscaled delta
  timeScale: 1,     // slow-motion support
  frame: 0,
  paused: false,
  started: false,
  inMenu: false,
  renderer: null,
  scene: null,
  camera: null,
  vmScene: null,
  vmCamera: null,
  world: null,
  player: null,
  npcs: null,
  vehicles: null,
  fx: null,
  audio: null,
  ui: null,
  missions: null,
  sdk: null,
  save: null,
  input: null,
  quality: 'high',
  settings: {
    sensitivity: 1.0,
    fov: 78,
    invertY: false,
    master: 0.9,
    music: 0.55,
    sfx: 0.9,
    quality: 'auto',
    subtitles: true,
    headBob: 1.0,
    motionBlur: true,
    aimAssist: true,   // touch only
  },
  debug: { noAI: false },
};

export function lerp(a, b, t) { return a + (b - a) * t; }

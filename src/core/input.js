// Keyboard / mouse / pointer-lock / touch input.
import { G } from './ctx.js';

const BIND = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], crouch: ['KeyC', 'ControlLeft'], jump: ['Space'],
  reload: ['KeyR'], interact: ['KeyE'], melee: ['KeyF'], grenade: ['KeyG'], heal: ['KeyH'],
  tag: ['KeyQ'], special: ['KeyX'], map: ['KeyM'], missions: ['Tab', 'KeyJ'], holster: ['KeyT'],
  camera: ['KeyV'], handbrake: ['Space'], horn: ['KeyB'], inspect: ['KeyI'],
  slot1: ['Digit1'], slot2: ['Digit2'], slot3: ['Digit3'], slot4: ['Digit4'],
  pause: ['Escape', 'KeyP'], skip: ['Enter', 'NumpadEnter', 'Backspace'],
};

// Phones and tablets (a finger is the main pointer). ?touch=1 / ?touch=0 force it for testing.
let _touch = null;
export function isTouchDevice() {
  if (_touch !== null) return _touch;
  const q = new URLSearchParams(location.search).get('touch');
  _touch = q === '1' ? true : q === '0' ? false
    : ('ontouchstart' in window) && (navigator.maxTouchPoints > 0) && !window.matchMedia('(pointer:fine)').matches;
  return _touch;
}

// Key hints written for a keyboard, reworded for the touch buttons.
const TOUCH_TEXT = [
  [/Press \[1\] to draw it, aim with the right mouse button\./, 'Tap FIRE to draw it, then AIM to look down the sights.'],
  [/Press \[E\] near a car to drive\. \[V\] switches the camera\./, 'Tap the prompt next to a car to drive. VIEW switches the camera.'],
  [/ — slot \[\d\]/, ' — tap your ammo counter to switch'],
  [/Walk up and \[E\] to/, 'Walk up and tap the prompt to'],
  [/press \[Q\] to tag/i, 'tap TAG to tag'],
  [/takedown \[F\]/, 'the TAKEDOWN button'],
  [/Hold \[H\]/, 'Tap HEAL'],
  [/press \[X\]/, 'tap VENDETTA'],
  [/\[TAB\]/g, 'the ☰ menu'],
  [/\s*\[T\]/g, ''],
  [/\bClick\b/g, 'Tap'], [/\bclick\b/g, 'tap'],
];
const TOUCH_KEY = { E: 'USE', Q: 'TAG', F: 'TAKEDOWN', G: 'PETARDO', H: 'HEAL', X: 'VENDETTA', V: 'VIEW', R: 'RELOAD', C: 'CROUCH', M: 'MAP' };
export function touchText(s) {
  if (!s || typeof s !== 'string' || !isTouchDevice()) return s;
  for (const [re, r] of TOUCH_TEXT) s = s.replace(re, r);
  return s.replace(/\[([A-Z])\]/g, (m, k) => TOUCH_KEY[k] ? '(' + TOUCH_KEY[k] + ')' : m);
}

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();   // edge-triggered this frame
    this.released = new Set();
    this.mouse = { dx: 0, dy: 0, left: false, right: false, leftPressed: false, rightPressed: false, wheel: 0 };
    this.locked = false;
    this.wantLock = false;
    // Fallback when the page may not lock the pointer (sandboxed frames):
    // look with plain mouse movement, keep turning near the frame edges.
    this.freeLook = false; this.everLocked = false; this.mx = 0.5; this.my = 0.5;
    this.lastUnlock = 0;
    this.touch = null;
    this.gesture = false;
    this.listeners = [];

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code === 'Escape' && this.freeLook && this.locked) this._setFree(false);
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      this._gesture();
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); this.released.add(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });

    canvas.addEventListener('mousedown', (e) => {
      this._gesture();
      if (!this.locked && !G.inMenu && !this.isTouch) { this.requestLock(); }
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
      if (e.button === 2) { this.mouse.right = true; this.mouse.rightPressed = true; }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      this.mx = e.clientX / Math.max(1, window.innerWidth); this.my = e.clientY / Math.max(1, window.innerHeight);
      if (this.locked) {
        // Clamp crazy spikes some browsers emit on lock.
        const mx = Math.max(-300, Math.min(300, e.movementX || 0));
        const my = Math.max(-300, Math.min(300, e.movementY || 0));
        this.mouse.dx += mx; this.mouse.dy += my;
      }
    });
    window.addEventListener('wheel', (e) => { if (this.locked) this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('mouseleave', () => { this.mx = 0.5; this.my = 0.5; });
    document.addEventListener('pointerlockerror', () => this._lockRefused());
    document.addEventListener('pointerlockchange', () => {
      if (this.freeLook) return;
      const was = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (this.locked) this.everLocked = true;
      if (was && !this.locked) { this.lastUnlock = performance.now(); G.events.emit('input:unlock'); }
      if (this.locked) G.events.emit('input:lock');
    });
    this.isTouch = isTouchDevice();
  }

  _gesture() {
    if (!this.gesture) { this.gesture = true; G.events.emit('input:gesture'); }
  }

  _lockRefused() {
    // A refusal before the first successful lock means this page can't lock at all.
    if (this.everLocked || this.freeLook) return;
    this.freeLook = true;
    this._setFree(true);
  }
  _setFree(on) {
    const was = this.locked;
    this.locked = on;
    this.canvas.style.cursor = on ? 'none' : '';
    if (on && !was) G.events.emit('input:lock');
    if (!on && was) { this.lastUnlock = performance.now(); G.events.emit('input:unlock'); }
  }
  requestLock() {
    if (this.freeLook) { if (!this.locked && !this.isTouch) this._setFree(true); return; }
    if (this.locked || this.isTouch) return;
    // Browsers refuse re-lock for ~1s after an Esc unlock.
    if (performance.now() - this.lastUnlock < 1100) return;
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: false });
      if (p && p.catch) p.catch(() => this._lockRefused());
    } catch (e) { this._lockRefused(); }
  }
  exitLock() { if (this.freeLook) { if (this.locked) this._setFree(false); return; } if (document.pointerLockElement) document.exitPointerLock(); }

  down(action) { const b = BIND[action]; if (!b) return false; for (const k of b) if (this.keys.has(k)) return true; return this.touch?.down(action) || false; }
  hit(action) { const b = BIND[action]; if (!b) return false; for (const k of b) if (this.pressed.has(k)) return true; return this.touch?.hit(action) || false; }
  up(action) { const b = BIND[action]; if (!b) return false; for (const k of b) if (this.released.has(k)) return true; return false; }
  axis() {
    let x = 0, y = 0;
    if (this.down('forward')) y += 1; if (this.down('back')) y -= 1;
    if (this.down('right')) x += 1; if (this.down('left')) x -= 1;
    if (this.touch) { const t = this.touch.move; x += t.x; y += t.y; }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  fire() { return this.mouse.left || (this.touch?.fire ?? false); }
  firePressed() { return this.mouse.leftPressed || (this.touch?.firePressed ?? false); }
  aim() { return this.mouse.right || (this.touch?.aim ?? false); }
  look() {
    let dx = this.mouse.dx, dy = this.mouse.dy;
    if (this.touch) { dx += this.touch.look.x; dy += this.touch.look.y; }
    return { dx, dy };
  }
  endFrame() {
    this.pressed.clear(); this.released.clear();
    this.mouse.dx = 0; this.mouse.dy = 0; this.mouse.wheel = 0;
    if (this.freeLook && this.locked && !G.inMenu) { // edge turning
      const e = 0.08, ex = this.mx < e ? (this.mx - e) / e : this.mx > 1 - e ? (this.mx - 1 + e) / e : 0;
      const ey = this.my < e ? (this.my - e) / e : this.my > 1 - e ? (this.my - 1 + e) / e : 0;
      this.mouse.dx += ex * 16; this.mouse.dy += ey * 9;
    }
    this.mouse.leftPressed = false; this.mouse.rightPressed = false;
    if (this.touch) this.touch.endFrame();
  }
}

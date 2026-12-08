// Mission engine + the story of OMERTÀ: Isla Paraíso (10 story missions) and
// repeatable side contracts (non-lethal hits, street races, delivery runs,
// sabotage). Steps are small objects: start / update -> done / end, with
// checkpoints, dialogue scenes (cinematic bars, speaking gestures), scripted
// NPCs and vehicles, timers and fail states.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { clamp, fmtMoney, angleDiff } from '../core/math.js';
import { LOC } from '../world/layout.js';

const V = (x, z, y) => new THREE.Vector3(x, y ?? 0, z);

// ------------------------------------------------------------------ step helpers
// Story characters always look the same: a seed from their name + designed outfits.
const LOOKS = {
  'Zio Sal': { skin: 0xc69472, hair: 0x9a948c, jacket: 0x3a3028, shirt: 0xf2efe8, tie: 0x8a1424, stripe: true, moustache: true, hat: 'fedora', glasses: false, bald: false },
  'Don Aurelio Marchetti': { skin: 0xe0b89a, hair: 0x141414, jacket: 0xf0ece2, shirt: 0x141414, pants: 0xf0ece2, shoes: 0xd8d0c0, tie: 0x2a6a3a, moustache: true, hat: 'panama', glasses: true },
  'Capitán Vargas': { skin: 0xa87252, hair: 0x1a1410, moustache: true, glasses: true },
  'Collector Brava': { skin: 0xc69472, hair: 0x2a1c12, moustache: false, hat: 'panama', glasses: true },
  'Enzo "il Topo"': { skin: 0xd8a888, hair: 0x3a2a1a, jacket: 0x6a6a5a, shirt: 0xe8e0d0, tie: 0x5a4a38, moustache: false, hat: 'none', glasses: false },
};
function hashStr(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 1e6; }
function namedLook(label) { return label ? { seed: hashStr(label), look: LOOKS[label] } : {}; }

const S = {
  // reach a position (on foot or in a car)
  goto: (text, pos, r = 7, opts = {}) => ({ text, pos, label: opts.label, checkpoint: opts.checkpoint,
    start(R) { this.p = typeof pos === 'function' ? pos(R) : pos; this.pos = this.p; },
    update(R) { const P = G.player.pos; if (opts.car && !G.player.inVehicle) return false; return Math.hypot(P.x - this.p.x, P.z - this.p.z) < r; } }),
  // dialogue: [who, text, dur?]; approach = npc key to walk up to first ("Talk")
  talk: (lines, opts = {}) => ({ text: opts.text || (opts.npc ? 'Talk to ' + (opts.name || opts.npc) : 'Listen'), checkpoint: opts.checkpoint,
    start(R) {
      this.npc = opts.npc ? R.npcs[opts.npc] : null; this.began = !this.npc; this.t = 0;
      this.pos = this.npc ? this.npc.pos : null; this.label = opts.name;
      if (this.npc) {
        this.it = { x: this.npc.pos.x, y: this.npc.pos.y + 1.5, z: this.npc.pos.z, r: 3.6, text: 'Talk to ' + (opts.name || opts.npc), fn: () => { this.began = true; this.it.enabled = false; this.beginTalk(R); } };
        G.interactables.push(this.it); R.items.push(this.it);
      } else this.beginTalk(R);
    },
    beginTalk(R) {
      this.total = 0; G.ui.clearSubs();
      this.tag = { talk: true }; // unique group: the player can skip line by line or all at once
      for (const [who, txt, d] of lines) { const dur = d ?? Math.max(2.2, txt.length * 0.055); G.ui.say(who, txt, dur, this.tag); this.total += dur; }
      if (opts.cine !== false && this.npc) { G.cine = { look: this.npc }; G.ui.cinematic(true); }
      this.t = 0;
    },
    update(R, dt) {
      if (this.it && this.npc) { this.it.x = this.npc.pos.x; this.it.z = this.npc.pos.z; this.it.y = this.npc.pos.y + 1.5; }
      if (!this.began) return false;
      this.t += dt;
      // speaking gestures
      if (this.npc && Math.floor(this.t / 2.4) !== this._g) { this._g = Math.floor(this.t / 2.4); this.npc.char.play(Math.random() < 0.6 ? 'agree' : 'shake'); }
      // done once every line has been shown or skipped (fallback: generous timeout)
      return (this.t > 0.15 && !G.ui.groupActive(this.tag)) || this.t >= this.total * 1.5 + 6;
    },
    end() { if (G.cine) { G.cine = null; G.ui.cinematic(false); } if (this.npc) this.npc.char.play('idle'); if (this.it) this.it.enabled = false; } }),
  // radio / phone chatter while playing (no freeze)
  say: (lines) => ({ instant: true, start() { const tag = { say: true }; for (const [who, txt, d] of lines) G.ui.say(who, txt, d, tag); } }),
  run: (fn) => ({ instant: true, start(R) { fn(R); } }),
  wait: (sec, text) => ({ text, start() { this.t = 0; }, update(R, dt) { return (this.t += dt) >= sec; } }),
  // knock out a group of NPC keys (or all NPCs flagged with a group tag)
  ko: (text, keys, opts = {}) => ({ text, checkpoint: opts.checkpoint, label: opts.label,
    start(R) { this.list = keys.map(k => R.npcs[k]).filter(Boolean); for (const n of this.list) R.markNpc(n, opts.markLabel || 'Target'); },
    update(R) {
      const alive = this.list.filter(n => !n.ko && G.npcs.list.includes(n) && !n.surrendered);
      this.pos = alive[0]?.pos; this.sub = `${this.list.length - alive.length} / ${this.list.length}`;
      return alive.length === 0;
    } }),
  liberate: (text, id, opts = {}) => ({ text, checkpoint: true,
    start() { const o = G.world.outposts[id]; this.pos = V(o.x, o.z); this.label = o.name; },
    update() { return G.outposts.isLiberated(id); } }),
  interact: (text, posFn, prompt, opts = {}) => ({ text, label: opts.label, checkpoint: opts.checkpoint,
    start(R) { const p = typeof posFn === 'function' ? posFn(R) : posFn; this.pos = p; this.done = false;
      this.it = { x: p.x, y: (p.y || G.hm.heightAt(p.x, p.z)) + (opts.h ?? 1.0), z: p.z, r: opts.r ?? 2.6, text: prompt, fn: () => { this.done = true; this.it.enabled = false; opts.fn?.(R); G.audio?.play('cloth'); } };
      G.interactables.push(this.it); R.items.push(this.it); },
    update() { return this.done; }, end() { if (this.it) this.it.enabled = false; } }),
  enterCar: (text, key) => ({ text, start(R) { this.v = R.veh[key]; this.pos = this.v.pos; this.label = this.v.name; }, update() { if (this.v.dead) return 'fail:The car was destroyed.'; return G.player.inVehicle === this.v; } }),
  destroy: (text, keys, opts = {}) => ({ text, checkpoint: opts.checkpoint,
    start(R) { this.list = keys.map(k => R.targets[k] || R.veh[k]).filter(Boolean); },
    update() { const alive = this.list.filter(t => !t.dead); this.pos = alive[0]?.pos || alive[0]?.mesh?.position; this.sub = `${this.list.length - alive.length} / ${this.list.length}`; return alive.length === 0; } }),
  // survive / defend a spot for N seconds while waves come
  defend: (text, pos, secs, opts = {}) => ({ text, checkpoint: true,
    start(R) { this.pos = pos; this.t = secs; this.waveT = 2; },
    update(R, dt) {
      this.t -= dt; this.waveT -= dt;
      this.sub = Math.ceil(this.t) + 's';
      if (this.waveT <= 0) { this.waveT = opts.every ?? 14; this.spawnWave(R); }
      const P = G.player.pos;
      if (Math.hypot(P.x - pos.x, P.z - pos.z) > (opts.leash ?? 70)) return 'fail:You abandoned the position.';
      return this.t <= 0;
    },
    spawnWave(R) {
      const k = opts.size ?? 3;
      if (opts.vehicles && Math.random() < 0.5) { const v = G.vehicles.spawnPursuit(3, { x: pos.x, z: pos.z }); if (v) { R.extraVeh.push(v); return; } }
      const a = Math.random() * 6.28, r = 50 + Math.random() * 15;
      for (let i = 0; i < k; i++) {
        let x = pos.x + Math.cos(a) * r + i * 1.4, z = pos.z + Math.sin(a) * r;
        if (!G.world.col.navFree(x, z)) { x = pos.x + Math.cos(a + 0.6) * r; z = pos.z + Math.sin(a + 0.6) * r; }
        const n = G.npcs.spawn(Math.random() < 0.25 ? 'shotgunner' : 'militia', x, z, { mission: R.def.id });
        n.lastKnown.copy(G.player.pos); G.npcs.enterCombat(n); R.temp.push(n);
      }
    } }),
  // chase a fleeing NPC and take them down
  chase: (text, key, opts = {}) => ({ text, label: opts.label,
    start(R) { this.n = R.npcs[key]; R.markNpc(this.n, opts.label || 'Target'); this.n.scriptRun = true; this.leg = 0; this.route = opts.route; this.next(R); },
    next(R) { const p = this.route[this.leg % this.route.length]; this.n.scriptGoal = V(p[0], p[1]); this.n.onArrive = () => { this.leg++; this.next(R); }; },
    update(R) { const n = this.n; this.pos = n.pos;
      if (n.ko) return true;
      if (n.pos.distanceTo(G.player.pos) > (opts.lose ?? 140)) return 'fail:' + (opts.name || 'The target') + ' got away.';
      return false; } }),
  // timed driving checkpoints (races / delivery)
  race: (text, points, secs, opts = {}) => ({ text,
    start(R) { this.i = 0; this.t = secs; this.rings = points.map((p, i) => R.ring(p[0], p[1], i === points.length - 1)); this.pos = V(points[0][0], points[0][1]); },
    update(R, dt) {
      if (opts.car && !G.player.inVehicle) { this.sub = 'Get back in a car!'; }
      this.t -= dt; this.sub = `${this.t.toFixed(1)}s  ·  ${this.i} / ${points.length}`;
      if (this.t <= 0) return 'fail:Out of time.';
      const p = points[this.i], P = G.player.pos;
      this.rings.forEach((r, k) => { r.visible = k >= this.i && k <= this.i + 1; r.material.opacity = k === this.i ? 0.85 : 0.3; r.rotation.y += dt; });
      if (Math.hypot(P.x - p[0], P.z - p[1]) < (opts.r ?? 9)) { this.i++; G.audio?.play('tag'); R.raceTime = secs - this.t; if (this.i >= points.length) { this.timeLeft = this.t; R.timeLeft = this.t; return true; } this.pos = V(points[this.i][0], points[this.i][1]); }
      return false;
    } }),
};

// ------------------------------------------------------------------ helpers to place things
function shopDoor(k) { const s = G.world.shops[k]; return s ? s.door : { x: LOC.plaza.x, z: LOC.plaza.z }; }
function villa() { const s = G.world.safehouses[0]; return { x: s.spawn[0] ?? s.spawn.x, z: s.spawn[2] ?? s.spawn.z, y: s.y }; }
function roadPoint(id, frac) { const r = G.hm.roads.find(q => q.id === id); const p = r.pts[Math.floor(clamp(frac, 0, 0.999) * r.pts.length)]; return p; }
function offsetFrom(p, dx, dz) { return { x: p.x + dx, z: p.z + dz }; }

// ------------------------------------------------------------------ story
export const STORY = [
  {
    id: 'homecoming', name: 'Homecoming', who: 'Zio Sal', reward: { cash: 500, xp: 300 },
    brief: 'Ten years in Palermo. The island you left is now ruled by a man they call the Serpent.',
    setup(R) {
      const pr = G.world.pier;
      R.spawnNpc('sal', 'don', -438.5, pr.z0 + 12, { yaw: Math.PI, label: 'Zio Sal', y: 1.6 });
      const m = G.world.market;
      R.spawnNpc('thug1', 'militia', m.x - 3, m.z + 2, { yaw: 0.5 });
      R.spawnNpc('thug2', 'militia', m.x + 2, m.z - 1, { yaw: -2 });
      R.spawnNpc('thug3', 'shotgunner', m.x + 6, m.z + 5, { yaw: 2.5 });
      R.spawnNpc('vendor', 'civilian', m.x, m.z + 1.5, { state: 'cower' });
      const rp = G.hm.nearestRoadPoint(-430, pr.z0 - 10).p;
      R.spawnVeh('car', 'convertible', rp.x + 4, rp.z, -Math.PI / 2, { color: 0xb02a30, color2: 0xf2ead8, name: "Sal's Riviera" });
    },
    steps: [
      S.say([['Zio Sal', 'Luca! Over here, at the end of the pier. Move those legs, ragazzo!', 4]]),
      S.goto('Meet Zio Sal on the pier', (R) => R.npcs.sal.pos.clone(), 4, { label: 'Zio Sal' }),
      S.talk([
        ['Zio Sal', 'Look at you. You left a boy and came back with your grandfather\'s jaw.'],
        ['Luca', 'Ten years, Zio. The island looks... smaller.'],
        ['Zio Sal', 'The island is the same. It\'s the Serpent that got bigger. Marchetti\'s militia runs every street now.'],
        ['Zio Sal', 'Speaking of which — his collectors are squeezing the fish market right now. Nonna would want us to say hello.'],
        ['Zio Sal', 'Your father\'s Colomba is in your holster. Press [1] to draw it, aim with the right mouse button. Nobody gets hurt for real — we send them to sleep.'],
      ], { npc: 'sal', name: 'Zio Sal', checkpoint: true }),
      S.run((R) => { G.ui.toast('Tip: press [Q] to tag enemies through your camera. Tagged enemies show through walls.', 'info'); R.npcs.sal.scriptGoal = V(-438, G.world.pier.z0 - 6); }),
      S.ko('Knock out the Serpent\'s collectors at the market', ['thug1', 'thug2', 'thug3'], { checkpoint: true, markLabel: 'Collector' }),
      S.say([['Zio Sal', 'Bellissimo! Like your father used to do it. Now, the car — Nonna is waiting at the villa.', 4], ['Zio Sal', 'Press [E] near a car to drive. [V] switches the camera.', 4]]),
      S.enterCar('Get in Sal\'s car', 'car'),
      S.goto('Drive to Villa Valenti', () => V(G.world.villaGate?.x ?? villa().x, G.world.villaGate?.z ?? villa().z), 12, { label: 'Villa Valenti', car: false }),
      S.run((R) => { const v = villa(); R.spawnNpc('rosa', 'don', v.x + 1.5, v.z - 3, { char: 'woman', label: 'Donna Rosa', yaw: 0 }); }),
      S.goto('Find Donna Rosa at the villa', (R) => R.npcs.rosa.pos.clone(), 4, { label: 'Donna Rosa' }),
      S.talk([
        ['Donna Rosa', 'Come here, tesoro. Let me look at you. Too thin. Palermo doesn\'t feed its boys.'],
        ['Donna Rosa', 'Your father built this family on one rule: we protect the island, the island protects us.'],
        ['Donna Rosa', 'Aurelio Marchetti forgot that rule. He took the mill, the docks, the radio. He calls himself the Serpent now.'],
        ['Luca', 'Then we take it all back. One outpost at a time.'],
        ['Donna Rosa', 'Bravo. But remember — the Valenti don\'t make widows. We make them sleep, and we make them leave.'],
        ['Donna Rosa', 'Lucia keeps the guns in the workshop. Sal will tell you where to start.'],
      ], { npc: 'rosa', name: 'Donna Rosa' }),
    ],
  },
  {
    id: 'protection', name: 'Protection Money', who: 'Zio Sal', reward: { cash: 900, xp: 450 }, giver: 'sal',
    brief: 'The Serpent\'s men are "collecting" from the shops of Puerto Paraíso. Return the money to its owners.',
    setup(R) {
      for (const [k, sk] of [['a', 'bakery'], ['b', 'tailor'], ['c', 'barber']]) {
        const d = shopDoor(sk);
        R.spawnNpc('s' + k, 'civilian', d.x, d.z, { state: 'cower' });
        R.spawnNpc(k + '1', 'militia', d.x + 2, d.z + 1.5, { yaw: Math.atan2(-2, -1.5) });
        R.spawnNpc(k + '2', k === 'c' ? 'shotgunner' : 'militia', d.x - 2, d.z + 2, { yaw: Math.atan2(2, -2) });
      }
      const pl = G.world.plaza;
      R.spawnNpc('boss', 'officer', pl.x + 4, pl.z - 6, { label: 'Collector Brava', hpMul: 1.4 });
      R.spawnNpc('bg1', 'militia', pl.x + 7, pl.z - 4, {}); R.spawnNpc('bg2', 'militia', pl.x + 1, pl.z - 8, {});
    },
    steps: [
      S.talk([
        ['Zio Sal', 'Three shops paid the Serpent this morning: the bakery, the tailor, the barber.'],
        ['Zio Sal', 'Go get their money back. And make it loud enough that the whole town hears the Valenti are home.'],
      ], { npc: 'sal', name: 'Zio Sal' }),
      S.goto('Go to Puerto Paraíso', () => V(LOC.plaza.x, LOC.plaza.z), 60, { label: 'Puerto Paraíso' }),
      S.ko('Free the bakery — Panadería Lucía', ['a1', 'a2'], { checkpoint: true, markLabel: 'Collector' }),
      S.interact('Return the money to the baker', (R) => R.npcs.sa.pos.clone(), 'Return the money', { fn: () => G.ui.say('Baker', 'Grazie, grazie! Take some bread for Donna Rosa!', 3) }),
      S.ko('Free the tailor — Sastrería Rossi', ['b1', 'b2'], { markLabel: 'Collector' }),
      S.interact('Return the money to the tailor', (R) => R.npcs.sb.pos.clone(), 'Return the money', { fn: () => G.ui.say('Tailor', 'Your father had his suits made here. Come back, I\'ll measure you myself.', 3.5) }),
      S.ko('Free the barber — Barbería Tito', ['c1', 'c2'], { markLabel: 'Collector' }),
      S.interact('Return the money to the barber', (R) => R.npcs.sc.pos.clone(), 'Return the money', { fn: () => G.ui.say('Tito', 'Free shave for life, Luca. For life!', 3) }),
      S.say([['Zio Sal', 'Word travels fast. Collector Brava is on the plaza with the bag. Take it from him — he\'s a coward, he\'ll fold if you push.', 5]]),
      S.ko('Deal with Collector Brava on the plaza', ['boss', 'bg1', 'bg2'], { checkpoint: true, markLabel: 'Brava\'s crew' }),
    ],
  },
  {
    id: 'sugar', name: 'Sugar & Steel', who: 'Lucia', reward: { cash: 1400, xp: 700, weapon: 'crossbow' }, giver: 'lucia',
    brief: 'Ingenio La Dulce fed half the island before the Serpent turned it into a barracks.',
    steps: [
      S.talk([
        ['Lucia', 'So you\'re the famous cousin. I\'m Lucia. I fix cars and I fix problems.'],
        ['Lucia', 'Take this — Silenzio. A crossbow I built from a piano wire and a grudge. Silent. Bolts can be picked up again.'],
        ['Lucia', 'The sugar mill, Ingenio La Dulce. Tag the guards first, take them quietly, and stay away from the alarm box.'],
        ['Lucia', 'If you get spotted, someone will run for the alarm. Stop them, or sabotage the alarm before the party starts.'],
      ], { npc: 'lucia', name: 'Lucia' }),
      S.run(() => { G.weapons.give('crossbow'); G.ui.toast('New weapon: Silenzio crossbow — slot [3]', 'xp'); }),
      S.liberate('Liberate Ingenio La Dulce (sugar mill)', 'sugarMill'),
      S.say([['Donna Rosa', 'I can see our flag from the terrace, Luca. Your grandfather would be weeping into his espresso.', 5]]),
    ],
  },
  {
    id: 'radio', name: 'Radio Silence', who: 'Donna Rosa', reward: { cash: 1800, xp: 900 }, giver: 'rosa',
    brief: 'Radio Paraíso only plays the Serpent\'s speeches. Time for a new program.',
    setup(R) {},
    steps: [
      S.talk([
        ['Donna Rosa', 'Every morning that snake talks to my island through Radio Paraíso. Every morning people believe him a little more.'],
        ['Donna Rosa', 'Take the tower. Put my message on the air. Then hold it until the broadcast ends — he will send everything he has.'],
      ], { npc: 'rosa', name: 'Donna Rosa' }),
      S.liberate('Liberate Radio Paraíso Tower', 'radio'),
      S.interact('Start the broadcast at the transmitter', () => { const o = G.world.outposts.radio; return V(o.x + 3, o.z + 2); }, 'Play Donna Rosa\'s message', { label: 'Transmitter', h: 1.2 }),
      S.run((R) => { const o = G.world.outposts.radio; R.targets.tx = G.targets.add('transmitter', o.x + 3, o.z + 2, 0, { marker: false, hp: 1e9 }); }),
      S.say([['Donna Rosa', '(on the radio) People of Isla Paraíso. This is Rosa Valenti. Some of you knew my husband. All of you know my bread.', 7],
        ['Donna Rosa', '(on the radio) The Serpent says he keeps you safe. Ask yourself — safe from whom?', 6],
        ['Donna Rosa', '(on the radio) The Valenti are home. Close your shutters tonight. Open them tomorrow to a free island.', 7]]),
      S.defend('Defend the transmitter until the broadcast ends', (() => { const o = LOC.radio; return V(o.x, o.z); })(), 75, { every: 15, size: 3, vehicles: true }),
      S.say([['Zio Sal', 'Ha! Half the island heard that. The other half will hear about it from the first half.', 5]]),
    ],
  },
  {
    id: 'fireworks', name: 'The Fireworks Factory', who: 'Lucia', reward: { cash: 2500, xp: 1100, weapon: 'launcher' }, giver: 'lucia',
    brief: 'The Serpent seized the rockets for the Festa di San Marco. Lucia has… ideas.',
    steps: [
      S.talk([
        ['Lucia', 'Every year the island lights up for the Festa. This year Marchetti locked the rockets in his depot.'],
        ['Lucia', 'I welded a launch tube for them. Pointed in the right direction, a festival rocket is a very convincing argument.'],
        ['Lucia', 'Take the depot, grab the crate. Then show his supply trucks what a celebration looks like.'],
      ], { npc: 'lucia', name: 'Lucia' }),
      S.liberate('Liberate Depósito Marchetti', 'depot'),
      S.interact('Open the festival crate', () => { const o = G.world.outposts.depot; return V(o.x - 4, o.z + 3); }, 'Take the Festa launcher', { label: 'Festival crate', fn: () => { G.weapons.give('launcher'); G.weapons.equip('launcher'); G.ui.toast('New weapon: Festa firework launcher — slot [4]', 'xp'); } }),
      S.run((R) => {
        const o = G.world.outposts.depot;
        for (let i = 0; i < 2; i++) { const v = G.vehicles.spawnPursuit(3, { x: o.x, z: o.z }); if (v) { R.veh['truck' + i] = v; v.crew = 3; R.extraVeh.push(v); } }
        G.ui.say('Lucia', 'Two supply trucks coming up the road. Light them up!', 3.5);
      }),
      S.destroy('Destroy the Serpent\'s supply convoy', ['truck0', 'truck1'], { checkpoint: true }),
    ],
  },
  {
    id: 'rat', name: 'The Rat', who: 'Zio Sal', reward: { cash: 2200, xp: 1200 }, giver: 'sal',
    brief: 'Somebody inside the family is talking to the Serpent. Sal thinks he knows who.',
    setup(R) {
      const o = G.world.outposts.lighthouse;
      R.spawnNpc('enzo', 'civilian', o.x + 8, o.z + 10, { label: 'Enzo "il Topo"', yaw: 0, char: 'family', hpMul: 2.5 });
      R.npcs.enzo.faction = 'civil';
      R.spawnNpc('lt', 'officer', o.x + 9, o.z + 12, { yaw: Math.PI, label: 'Lieutenant' });
    },
    steps: [
      S.talk([
        ['Zio Sal', 'Enzo Ferri. Il Topo. Played cards with your father for twenty years. Lately he\'s been buying new shoes.'],
        ['Zio Sal', 'He\'s meeting a Serpent lieutenant at Faro del Rey, the old lighthouse. Get close. Listen. Don\'t be seen.'],
      ], { npc: 'sal', name: 'Zio Sal' }),
      S.goto('Sneak close to the meeting at the lighthouse', (R) => R.npcs.enzo.pos.clone(), 16, { label: 'Enzo', checkpoint: true }),
      S.say([['Lieutenant', 'The gold moves on Thursday. North road, past Checkpoint Corona.', 4], ['Enzo', 'And my cut? I gave you the Valenti\'s safehouses, their boats, everything.', 4.5], ['Lieutenant', 'Your cut is that the Serpent forgets your name. Be grateful.', 4]]),
      S.wait(12.5, 'Listen to the conversation'),
      S.run((R) => { G.ui.say('Enzo', 'Is someone there? ...Valenti! VALENTI!', 3); }),
      S.chase('Catch Enzo before he escapes (takedown [F] or knock him out)', 'enzo', { label: 'Enzo', name: 'Enzo', route: [[-260, -680], [-380, -560], [-470, -420], [-540, -290]] }),
      S.run((R) => { R.npcs.enzo.ko = false; R.npcs.enzo.char.reviveFromKO(); R.npcs.enzo.state = 'surrender'; R.npcs.enzo.scriptGoal = null; R.npcs.enzo.char.surrenderW = 1; }),
      S.interact('Interrogate Enzo', (R) => R.npcs.enzo.pos.clone(), 'Interrogate', { label: 'Enzo' }),
      S.talk([
        ['Enzo', 'Luca, please! He had my boat, my house — what was I supposed to do?'],
        ['Luca', 'Come to us. Like everybody else on this island.'],
        ['Enzo', 'The gold — the Serpent\'s gold. A truck, two escorts, the north road. That\'s how he pays the militia.'],
        ['Luca', 'Get off this island, Enzo. Take a boat. Don\'t come back.'],
      ], { cine: false }),
    ],
  },
  {
    id: 'gold', name: 'Gold Convoy', who: 'Zio Sal', reward: { cash: 4000, xp: 1500 }, giver: 'sal',
    brief: 'No gold, no militia. Intercept the Serpent\'s payroll on the north road.',
    steps: [
      S.talk([
        ['Zio Sal', 'The payroll truck runs the north road with two jeeps. Stop the truck, take the gold, and the militia stops getting paid.'],
        ['Zio Sal', 'Take a car. Something fast. And try not to scratch it, it was your uncle Pino\'s.'],
      ], { npc: 'sal', name: 'Zio Sal' }),
      S.goto('Go to the north road near Checkpoint Corona', () => { const p = roadPoint('north', 0.45); return V(p.x, p.z); }, 40, { label: 'Ambush point' }),
      S.run((R) => {
        const road = G.hm.roads.find(r => r.id === 'north');
        const k0 = Math.floor(road.pts.length * 0.1);
        const mk = (kind, k) => { const p = road.pts[k], n = road.pts[k + 1]; const v = G.vehicles.spawn(kind, p.x, p.z, Math.atan2(-(n.x - p.x), -(n.z - p.z)), {}); v.ai = { mode: 'road', road, k, dir: 1, speed: 13 }; v.driver = 'ai'; G.vehicles._seatDriver(v, 'militia'); v.crew = 2; R.extraVeh.push(v); return v; };
        R.veh.j1 = mk('jeep', k0 + 14); R.veh.gold = mk('truck', k0 + 6); R.veh.j2 = mk('jeep', k0);
        R.veh.gold.crew = 1; R.veh.gold.ai.speed = 11; R.veh.gold.health = 3; R.veh.gold.S = { ...R.veh.gold.S, hp: 6 };
        G.ui.say('Zio Sal', 'Here they come! Shoot the truck\'s driver or wreck the escort — but don\'t blow up my gold!', 5);
      }),
      ({ text: 'Stop the gold truck', label: 'Gold truck',
        start(R) { this.v = R.veh.gold; R.markVeh(this.v, 'GOLD'); },
        update(R) { this.pos = this.v.pos; if (this.v.dead) return 'fail:The gold went up in smoke.'; const stopped = !this.v.driver || this.v.ai?.mode === 'chase' && Math.abs(this.v.speed) < 0.5 && !this.v.driverNpc; return !this.v.driverNpc || stopped; } }),
      S.run((R) => { const v = R.veh.gold; v.driver = null; v.ai = null; v.dismount(); }),
      S.ko('Knock out the convoy guards', [], {}),
      S.interact('Unload the gold', (R) => { const v = R.veh.gold; return V(v.pos.x, v.pos.z).addScaledVector(v.fwd, -3.4); }, 'Take the gold', { label: 'Gold truck', fn: () => { G.ui.banner('PAYDAY', 'THE SERPENT\'S GOLD', '+$4,000 straight into the family coffers', 4); } }),
    ],
  },
  {
    id: 'wings', name: 'Clipped Wings', who: 'Lucia', reward: { cash: 3500, xp: 1600, weapon: 'sniper' }, giver: 'lucia',
    brief: 'Marchetti flies his militia in from the mainland. Ground his planes for good.',
    setup(R) {
      const o = G.world.outposts.airfield;
      (o.planes || []).forEach((p, i) => { R.targets['plane' + i] = G.targets.add('plane', p.x, p.z, p.ry, { label: 'Cargo plane' }); });
      R.targets.plane2 = G.targets.add('plane', o.x + 160, o.z + 18, Math.PI / 2, { label: 'Cargo plane', color: 0x6a7a8a });
    },
    steps: [
      S.talk([
        ['Lucia', 'Santa Clara airfield. Three cargo planes, full of fresh militia every week.'],
        ['Lucia', 'Here — the Falco. My grandfather\'s long rifle, re-barrelled. Hold your breath, squeeze, don\'t pull.'],
        ['Lucia', 'Burn the planes. Fuel tanks, rockets, petardos — whatever works. They\'re empty, nobody gets hurt.'],
      ], { npc: 'lucia', name: 'Lucia' }),
      S.run(() => { G.weapons.give('sniper'); G.ui.toast('New weapon: Falco long rifle — slot [3]', 'xp'); }),
      S.destroy('Destroy the cargo planes at Santa Clara', ['plane0', 'plane1', 'plane2'], { checkpoint: true }),
      S.liberate('Liberate Aeródromo Santa Clara', 'airfield'),
    ],
  },
  {
    id: 'fortress', name: 'Fortress', who: 'Donna Rosa', reward: { cash: 5000, xp: 2200 }, giver: 'rosa',
    brief: 'Fuerte San Marco has guarded the island for three centuries. Today it guards the Serpent\'s army.',
    steps: [
      S.talk([
        ['Donna Rosa', 'The fort is the last thing between us and Marchetti\'s villa. Captain Vargas commands it — a hard man.'],
        ['Donna Rosa', 'This time you will not go alone. Every Valenti who can hold a rifle will be at the gates with you.'],
      ], { npc: 'rosa', name: 'Donna Rosa' }),
      S.goto('Meet the family at the road to the fort', () => { const p = roadPoint('to_fort', 0.55); return V(p.x, p.z); }, 14, { label: 'Rally point' }),
      S.run((R) => {
        const p = roadPoint('to_fort', 0.55);
        for (let i = 0; i < 6; i++) { const n = G.npcs.spawn('ally', p.x + (i % 3) * 1.5 - 1.5, p.z + Math.floor(i / 3) * 1.5 + 3, { follow: true, mission: 'fortress' }); n.follow = true; R.temp.push(n); }
        G.ui.say('Zio Sal', 'Six of our best. They\'ll follow your lead — you go in, they go in.', 4);
        const o = G.world.outposts.fort;
        R.spawnNpc('vargas', 'heavy', o.x, o.z + 4, { label: 'Capitán Vargas', hpMul: 3.5, boss: true });
      }),
      S.ko('Defeat Capitán Vargas', ['vargas'], { checkpoint: true, markLabel: 'Capitán Vargas' }),
      S.liberate('Liberate Fuerte San Marco', 'fort'),
    ],
  },
  {
    id: 'omerta', name: 'Omertà', who: 'Donna Rosa', reward: { cash: 10000, xp: 4000 }, giver: 'rosa',
    brief: 'The Serpent has nowhere left to hide but his villa on the cape.',
    steps: [
      S.talk([
        ['Donna Rosa', 'Aurelio and your grandfather were brothers in everything but blood. Then he chose gold over people.'],
        ['Donna Rosa', 'Bring him to me. Alive. He will sign a confession in front of the whole island, and then he will sail away forever.'],
        ['Luca', 'And if he doesn\'t want to sign?'],
        ['Donna Rosa', 'Everyone signs for me, tesoro. Eventually.'],
      ], { npc: 'rosa', name: 'Donna Rosa' }),
      S.liberate('Storm Villa Marchetti', 'villaMarchetti'),
      S.run((R) => {
        const o = G.world.outposts.villaMarchetti; const b = o.boss || { x: o.x, z: o.z + 4 };
        R.spawnNpc('don', 'officer', b.x, b.z, { label: 'Don Aurelio Marchetti', hpMul: 4, boss: true, char: 'officer' });
        for (let i = 0; i < 4; i++) { const n = G.npcs.spawn(i < 2 ? 'heavy' : 'shotgunner', b.x + Math.cos(i * 1.6) * 6, b.z + Math.sin(i * 1.6) * 6, { mission: 'omerta' }); n.lastKnown.copy(G.player.pos); G.npcs.enterCombat(n); R.temp.push(n); }
        G.ui.say('Marchetti', 'Rosa\'s little grandson! Your father begged too, you know. Guards!', 4);
      }),
      ({ text: 'Bring down the Serpent — make him surrender', label: 'Marchetti', checkpoint: true,
        start(R) { this.n = R.npcs.don; R.markNpc(this.n, 'The Serpent'); this.n.T = { ...this.n.T, surrender: true }; },
        update(R) { this.pos = this.n.pos; if (this.n.ko) { this.n.ko = false; this.n.char.reviveFromKO(); this.n.state = 'surrender'; this.n.surrendered = true; } return this.n.surrendered; } }),
      S.run((R) => { const n = R.npcs.don; n.interact = null; n.state = 'surrender'; n.surrendered = true; for (const m of G.npcs.list) if (m.faction === 'serpent' && m !== n && !m.ko && m.dist2(n.pos) < 80 * 80) G.npcs.knockOut(m, null, 'intimidate'); }),
      S.interact('Make the Serpent sign his confession', (R) => R.npcs.don.pos.clone(), 'Hand him the pen', { label: 'Marchetti' }),
      S.talk([
        ['Marchetti', 'You think this paper changes anything? The island will forget you in a year.'],
        ['Luca', 'The island never forgets. That\'s the point.'],
        ['Marchetti', '...Give me the pen.'],
        ['Donna Rosa', '(on the radio) Luca. Come home. The whole town is in the plaza. They\'re waiting for you.'],
      ], { cine: false }),
      S.goto('Return to the plaza in Puerto Paraíso', () => V(LOC.plaza.x, LOC.plaza.z), 18, { label: 'Plaza de la Rosa' }),
      S.run(() => {
        G.ui.banner('ISLA PARAÍSO IS FREE', 'OMERTÀ', 'Thank you for playing. The island is yours — finish the outposts, find the relics, take contracts.', 9);
        const pl = G.world.plaza;
        for (let i = 0; i < 40; i++) setTimeout(() => { const a = Math.random() * 6.28, r = Math.random() * 25; G.fx.firework(V(pl.x + Math.cos(a) * r, pl.z + Math.sin(a) * r, pl.y + 1), { dir: new THREE.Vector3((Math.random() - 0.5) * 0.3, 1, (Math.random() - 0.5) * 0.3).normalize(), speed: 34 + Math.random() * 16, fuse: 1.3 + Math.random() * 0.6, big: true, color: [0xff3040, 0xffd060, 0x40ff80, 0x60a0ff, 0xff70ff, 0xffffff][i % 6], style: i % 4 }); G.audio?.play('fwLaunch', { pos: G.player.pos, vol: 0.5 }); }, i * 380);
        G.audio?.musicSting('victory');
      }),
      S.wait(6, 'Celebrate with the island'),
    ],
  },
];
const STORY_BY_ID = Object.fromEntries(STORY.map(m => [m.id, m]));

// ------------------------------------------------------------------ side contracts
const CONTRACTS = {
  hit: {
    title: (c) => 'Contract: ' + c.target, desc: 'A Serpent lieutenant is hiding out. Knock him out — no witnesses needed, no funerals either.',
    make(rng) {
      const roads = G.hm.roads; let p = null;
      for (let i = 0; i < 40 && !p; i++) { const r = roads[Math.floor(rng() * roads.length)], q = r.pts[Math.floor(rng() * r.pts.length)]; const off = { x: q.x + 14, z: q.z + 10 }; if (G.world.col.navFree(off.x, off.z) && G.hm.heightAt(off.x, off.z) > 1 && Math.hypot(off.x - LOC.town.x, off.z - LOC.town.z) > 180) p = off; }
      const names = ['Teniente Robles', 'Sargento Ortega', 'Capitán Ibarra', 'El Cuervo', 'Mano Lenta', 'Teniente Salas'];
      return { kind: 'hit', target: names[Math.floor(rng() * names.length)], x: p.x, z: p.z, reward: 900 + Math.floor(rng() * 6) * 100, xp: 400 };
    },
    def(c) {
      return { id: 'contract', name: c.title, contract: true, reward: { cash: c.reward, xp: c.xp },
        setup(R) { R.spawnNpc('t', 'officer', c.x, c.z, { label: c.target, hpMul: 1.6 }); for (let i = 0; i < 3; i++) R.spawnNpc('g' + i, i === 2 ? 'shotgunner' : 'militia', c.x + Math.cos(i * 2) * 5, c.z + Math.sin(i * 2) * 5, {}); },
        steps: [S.goto('Find ' + c.target, () => V(c.x, c.z), 45, { label: c.target }), S.ko('Knock out ' + c.target, ['t'], { markLabel: c.target })] };
    },
  },
  race: {
    title: (c) => 'Street race: ' + c.name, desc: 'Lucia bet your car against a mechanic from San Lucas. Hit every checkpoint before the clock runs out.',
    make(rng) {
      const roads = G.hm.roads.filter(r => r.type === 'paved' && r.pts.length > 80);
      const r = roads[Math.floor(rng() * roads.length)];
      const dir = rng() < 0.5 ? 1 : -1, n = r.pts.length, k0 = dir > 0 ? 4 : n - 5;
      const pts = []; for (let i = 0; i < 8; i++) { const k = clamp(k0 + dir * Math.floor(i * (n - 10) / 7), 0, n - 1); pts.push([r.pts[k].x, r.pts[k].z]); }
      const len = pts.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
      const names = ['Carrera del Sol', 'La Serpentina', 'Vuelta del Faro', 'Corsa Valenti', 'Ruta del Azúcar'];
      return { kind: 'race', name: names[Math.floor(rng() * names.length)], pts, secs: Math.round(len / 24 + 12), reward: 700 + Math.round(len / 2), xp: 300 };
    },
    def(c) {
      return { id: 'contract', name: c.title, contract: true, reward: { cash: c.reward, xp: c.xp },
        setup(R) { const p = c.pts[0], n = c.pts[1]; R.spawnVeh('car', 'convertible', p[0], p[1], Math.atan2(-(n[0] - p[0]), -(n[1] - p[1])), { color: 0xf0c040, color2: 0x202020, name: 'Race car' }); },
        steps: [S.goto('Go to the starting line', () => V(c.pts[0][0], c.pts[0][1]), 12, { label: 'Start' }), S.enterCar('Get in the race car', 'car'),
          S.run(() => { G.ui.banner('', '3 · 2 · 1 · VIA!', c.name, 2); G.audio?.play('whistle', { player: true }); }),
          S.race('Hit every checkpoint', c.pts.slice(1), c.secs, { car: true })],
        bonus(R) { const t = R.timeLeft || 0; return t > c.secs * 0.3 ? Math.round(c.reward * 0.5) : 0; } };
    },
  },
  sabotage: {
    title: (c) => 'Sabotage: ' + c.name, desc: 'The Serpent stockpiles ammunition in crates across the island. Blow them sky high.',
    make(rng) {
      const ids = Object.keys(G.world.outposts).filter(id => G.world.outposts[id].checkpoint);
      const o = G.world.outposts[ids[Math.floor(rng() * ids.length)]];
      return { kind: 'sabotage', name: o.name, oid: o.id, x: o.x + 6, z: o.z - 5, reward: 800, xp: 350 };
    },
    def(c) {
      return { id: 'contract', name: c.title, contract: true, reward: { cash: c.reward, xp: c.xp },
        setup(R) { for (let i = 0; i < 3; i++) R.targets['c' + i] = G.targets.add('crate', c.x + i * 2.4, c.z + (i % 2) * 2, 0.3 * i, { label: 'Ammo crate', hp: 120 }); },
        steps: [S.goto('Go to ' + c.name, () => V(c.x, c.z), 60, { label: c.name }), S.destroy('Destroy the ammunition crates', ['c0', 'c1', 'c2'])] };
    },
  },
  delivery: {
    title: (c) => 'Delivery: ' + c.cargo, desc: 'Fresh goods for a family friend across the island. Fast and in one piece.',
    make(rng) {
      const shopKeys = Object.keys(G.world.shops);
      const sk = shopKeys[Math.floor(rng() * shopKeys.length)];
      const dests = Object.values(G.world.outposts).filter(o => !o.checkpoint);
      const d = dests[Math.floor(rng() * dests.length)];
      const cargo = ['Cannoli for San Lucas', 'Coffee beans', 'Wedding cake', 'Fresh fish', 'Church candles', 'A very nervous parrot'][Math.floor(rng() * 6)];
      const s = G.world.shops[sk].door;
      const dist = Math.hypot(d.x - s.x, d.z - s.z);
      return { kind: 'delivery', cargo, sx: s.x, sz: s.z, dx: d.x + 30, dz: d.z + 30, dname: d.name, secs: Math.round(dist / 16 + 25), reward: 500 + Math.round(dist), xp: 250 };
    },
    def(c) {
      return { id: 'contract', name: c.title, contract: true, reward: { cash: c.reward, xp: c.xp },
        setup(R) { const rp = G.hm.nearestRoadPoint(c.sx, c.sz).p; R.spawnVeh('car', 'pickup', rp.x, rp.z, 0, { name: 'Delivery pickup' }); },
        steps: [S.enterCar('Get in the delivery pickup', 'car'), S.race('Deliver to ' + c.dname, [[c.dx, c.dz]], c.secs, { r: 14, car: true })] };
    },
  },
};

// ------------------------------------------------------------------ runtime
class Run {
  constructor(def) { this.def = def; this.i = -1; this.npcs = {}; this.veh = {}; this.targets = {}; this.items = []; this.temp = []; this.extraVeh = []; this.rings = []; this.marks = []; this.timeLeft = 0; }
  spawnNpc(key, type, x, z, opts = {}) {
    const n = G.npcs.spawn(type, x, z, { mission: this.def.id, ...namedLook(opts.label), ...opts });
    if (opts.state === 'cower') { n.state = 'cower'; n.cowerT = 1e9; }
    if (opts.label) n.label = opts.label;
    // street crews outside outposts don't scan the horizon: they notice you up close
    if (n.faction === 'serpent' && !n.outpost) n.passiveR = opts.passiveR ?? 24;
    this.npcs[key] = n;
    if (n.faction === 'valenti' && opts.label) this.markNpc(n, opts.label, '#7bd0ff', 50);
    return n;
  }
  spawnVeh(key, kind, x, z, yaw, opts) { const v = G.vehicles.spawn(kind, x, z, yaw, opts); this.veh[key] = v; v.persistent = true; v.missionCar = true; return v; }
  markNpc(n, label, color = '#ff5a4a', range = 300) { const m = { x: 0, y: 0, z: 0, label, color, range, npc: n }; this.marks.push(m); G.worldMarkers.push(m); }
  markVeh(v, label) { const m = { x: 0, y: 0, z: 0, label, color: '#e8c27a', range: 400, veh: v }; this.marks.push(m); G.worldMarkers.push(m); }
  ring(x, z, last) {
    const y = G.hm.heightAt(x, z);
    const m = new THREE.Mesh(new THREE.TorusGeometry(6, 0.35, 8, 40), new THREE.MeshBasicMaterial({ color: last ? 0xffd060 : 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false }));
    m.position.set(x, y + 5, z); G.scene.add(m); this.rings.push(m); return m;
  }
  updateMarks() {
    for (const m of this.marks) {
      if (m.npc) { m.hidden = m.npc.ko && m.color !== '#7bd0ff' || !G.npcs.list.includes(m.npc); m.x = m.npc.pos.x; m.y = m.npc.pos.y + 2.3; m.z = m.npc.pos.z; }
      if (m.veh) { m.hidden = m.veh.dead; m.x = m.veh.pos.x; m.y = m.veh.pos.y + 3.5; m.z = m.veh.pos.z; }
    }
  }
  cleanup(full) {
    for (const it of this.items) { it.enabled = false; const i = G.interactables.indexOf(it); if (i >= 0) G.interactables.splice(i, 1); }
    for (const m of this.marks) { const i = G.worldMarkers.indexOf(m); if (i >= 0) G.worldMarkers.splice(i, 1); }
    for (const r of this.rings) { G.scene.remove(r); r.geometry.dispose(); }
    // NPCs: knocked-out ones fade on their own; scripted ones leave
    for (const k in this.npcs) { const n = this.npcs[k]; if (!n.ko && G.npcs.list.includes(n) && (full || n.faction !== 'serpent')) { if (n.faction === 'serpent' && !full) continue; G.npcs.remove(n); } }
    for (const n of this.temp) if (G.npcs.list.includes(n) && (full || n.faction === 'valenti')) G.npcs.remove(n);
    for (const k in this.veh) { const v = this.veh[k]; v.missionCar = false; v.persistent = false; }
    for (const k in this.targets) { const t = this.targets[k]; if (full || t.dead) setTimeout(() => G.targets.remove(t), full ? 0 : 30000); }
  }
}

export class Missions {
  constructor() {
    this.done = new Set(); this.run = null; this.contracts = []; this.contractsDone = 0;
    this.rng = Math.random;
    this.family = {}; this.familyGiver = null;
    G.events.on('player:ko', () => { G.ui.clearSubs(); if (G.cine) { G.cine = null; G.ui.cinematic(false); } });
  }
  serialize() { return { done: [...this.done], contractsDone: this.contractsDone }; }
  load(d) { if (!d) return; for (const id of d.done || []) this.done.add(id); this.contractsDone = d.contractsDone || 0; }
  get nextStory() { return STORY.find(m => !this.done.has(m.id)) || null; }
  get progress() { return this.done.size / STORY.length; }

  init(isNew) {
    this.refreshContracts();
    if (isNew) setTimeout(() => this.start(STORY[0]), 1200);
  }
  refreshContracts() {
    const kinds = Object.keys(CONTRACTS);
    this.contracts = [];
    for (let i = 0; i < 4; i++) {
      const kind = kinds[(i + this.contractsDone) % kinds.length];
      const c = CONTRACTS[kind].make(Math.random);
      c.title = CONTRACTS[kind].title(c); c.desc = CONTRACTS[kind].desc;
      this.contracts.push(c);
    }
  }

  // ------------------------------------------------------------ flow
  start(def) {
    if (this.run) this.abandon(true);
    const R = this.run = new Run(def);
    R.def.setup?.(R);
    G.ui.banner(def.contract ? 'CONTRACT' : 'MISSION ' + (STORY.indexOf(def) + 1) + ' / ' + STORY.length, def.name.toUpperCase(), def.brief || '', 4.5);
    G.audio?.musicSting('mission');
    this.next();
  }
  startContract(i) {
    const c = this.contracts[i]; if (!c) return;
    const def = CONTRACTS[c.kind].def(c); def.contractIdx = i;
    this.start(def);
  }
  startStory(id) { const d = STORY_BY_ID[id]; if (d && !this.done.has(id)) this.start(d); }
  next() {
    const R = this.run; if (!R) return;
    const cur = R.def.steps[R.i];
    if (cur?.end) cur.end(R);
    R.i++;
    if (R.i >= R.def.steps.length) { this.complete(); return; }
    const s = R.def.steps[R.i];
    if (s.checkpoint) R.checkpoint = R.i;
    s.start?.(R);
    if (s.instant) { this.next(); return; }
    this._objective();
  }
  _objective() {
    const R = this.run, s = R?.def.steps[R.i];
    if (!s) { G.ui.setObjective(this._idleObjective()); return; }
    const pos = s.pos ? { x: s.pos.x, z: s.pos.z, y: s.pos.y || undefined } : null;
    if (pos && !pos.y) delete pos.y;
    G.ui.setObjective({ mission: R.def.name, text: s.text + (s.sub ? '  —  ' + s.sub : ''), pos, label: s.label });
  }
  _idleObjective() {
    const n = this.nextStory;
    if (!n) return { mission: 'FREE ROAM', text: `Liberate outposts (${G.outposts.count}/${G.outposts.total}) · Relics (${G.collectibles.foundIds.size}/${G.collectibles.total}) · Contracts in [TAB]` };
    const g = this.family[n.giver || 'rosa'];
    return { mission: 'NEXT: ' + n.name.toUpperCase(), text: `Talk to ${n.who} at Villa Valenti`, pos: g ? { x: g.pos.x, z: g.pos.z } : villa(), label: n.who };
  }
  complete() {
    const R = this.run; this.run = null;
    const def = R.def;
    let cash = def.reward?.cash || 0;
    const bonus = def.bonus?.(R) || 0;
    cash += bonus;
    G.economy.addCash(cash, null, true); G.economy.addXP(def.reward?.xp || 0, def.contract ? 'Contract' : 'Mission');
    if (def.reward?.weapon) G.weapons.give(def.reward.weapon);
    G.ui.banner(def.contract ? 'CONTRACT COMPLETE' : 'MISSION COMPLETE', def.name.toUpperCase(), fmtMoney(cash) + (bonus ? ' (incl. speed bonus)' : '') + '   ·   ' + (def.reward?.xp || 0) + ' respect', 5);
    G.audio?.musicSting('victory');
    G.sdk?.happytime();
    if (def.contract) { this.contractsDone++; this.contracts.splice(def.contractIdx, 1); if (this.contracts.length < 2) this.refreshContracts(); }
    else this.done.add(def.id);
    R.cleanup(false);
    G.npcs.clearHeat();
    G.ui.setObjective(this._idleObjective());
    G.save?.dirty(); G.save?.write();
    G.events.emit('mission:complete', def.id);
    // natural break: midgame ad after the banner (rate-limited by the SDK wrapper)
    if (!def.contract || this.contractsDone % 3 === 0) setTimeout(() => { if (!this.run && !G.player.dead) G.game?.midgameBreak(); }, 5500);
  }
  fail(reason) {
    const R = this.run; if (!R) return;
    this.run = null;
    R.def.steps[R.i]?.end?.(R);
    G.ui.banner('MISSION FAILED', R.def.name.toUpperCase(), reason + '   ·   Restart it from [TAB]', 4.5);
    G.audio?.musicSting('fail');
    R.cleanup(true);
    for (const v of R.extraVeh) if (G.vehicles.list.includes(v) && !v.dead && G.player.inVehicle !== v) G.vehicles.remove(v);
    G.ui.setObjective(this._idleObjective());
    this.lastFailed = R.def;
  }
  abandon(silent) { const R = this.run; if (!R) return; this.run = null; R.def.steps[R.i]?.end?.(R); R.cleanup(true); if (!silent) G.ui.toast('Mission abandoned', 'warn'); G.ui.setObjective(this._idleObjective()); }

  // ------------------------------------------------------------ the family at the villa
  updateFamily() {
    const P = G.player.pos, v = villa();
    const near = Math.hypot(P.x - v.x, P.z - v.z) < 160;
    const busy = this.run && !this.run.def.contract;
    const want = near && !busy && this.done.has('homecoming');
    if (want && !this.family.rosa) {
      const mk = (k, type, char, dx, dz, label) => { const n = G.npcs.spawn(type, v.x + dx, v.z + dz, { char, label, yaw: Math.PI * 0.2, ...namedLook(label) }); n.familyKey = k; this.family[k] = n; return n; };
      mk('rosa', 'don', 'woman', 1.5, -3, 'Donna Rosa');
      mk('sal', 'don', 'family', -2.5, -1.5, 'Zio Sal');
      const bench = G.world.safehouses[0].bench;
      mk('lucia', 'don', 'woman', bench.x + 1.2 - v.x, bench.z + 1.5 - v.z, 'Lucia');
      this.familyIt = [];
      for (const k of ['rosa', 'sal', 'lucia']) {
        const n = this.family[k];
        const it = { x: n.pos.x, y: n.pos.y + 1.5, z: n.pos.z, r: 2.8, text: '', fn: () => this.familyTalk(k) };
        G.interactables.push(it); this.familyIt.push(it); n._it = it;
        const m = { x: n.pos.x, y: n.pos.y + 2.3, z: n.pos.z, label: n.label, color: '#7bd0ff', range: 40 }; G.worldMarkers.push(m); n._mk = m;
      }
      // the gunsmith bench
      this.benchIt = { x: bench.x, y: bench.y, z: bench.z, r: 2.6, text: 'Workbench — weapons & upgrades', fn: () => G.menu?.open('arsenal') };
      G.interactables.push(this.benchIt);
    } else if (!want && this.family.rosa) {
      for (const k in this.family) { const n = this.family[k]; G.npcs.remove(n); const i = G.interactables.indexOf(n._it); if (i >= 0) G.interactables.splice(i, 1); const j = G.worldMarkers.indexOf(n._mk); if (j >= 0) G.worldMarkers.splice(j, 1); }
      this.family = {};
      const i = G.interactables.indexOf(this.benchIt); if (i >= 0) G.interactables.splice(i, 1);
    }
    // prompts
    const nx = this.nextStory;
    for (const k in this.family) {
      const n = this.family[k];
      n._it.x = n.pos.x; n._it.z = n.pos.z;
      const giver = nx && (nx.giver || 'rosa') === k;
      n._it.text = giver ? `Start mission: ${nx.name}` : 'Talk to ' + n.label;
      n._mk.label = giver ? '★ ' + n.label + ' — ' + nx.name : n.label;
      n._mk.color = giver ? '#f5d79b' : '#7bd0ff'; n._mk.range = giver ? 2000 : 40;
    }
  }
  familyTalk(k) {
    const nx = this.nextStory;
    const n = this.family[k];
    if (nx && (nx.giver || 'rosa') === k && !this.run) {
      // the mission's first talk step needs its NPC: hand over the family member
      const R = new Run(nx); this.run = R;
      R.npcs[k] = n;
      n.mission = nx.id;
      R.def.setup?.(R);
      G.ui.banner('MISSION ' + (STORY.indexOf(nx) + 1) + ' / ' + STORY.length, nx.name.toUpperCase(), nx.brief || '', 4.5);
      G.audio?.musicSting('mission');
      this.next();
      // auto-begin the talk (player already pressed E)
      const s = R.def.steps[R.i]; if (s.it && !s.began) s.it.fn();
      return;
    }
    const idle = {
      rosa: ['Eat something, tesoro. You can\'t free an island on an empty stomach.', 'Your grandfather planted those palms. Every one of them.', 'Be home before the street lamps come on. I don\'t care how old you are.'],
      sal: ['When I was your age I could drive that Riviera on two wheels. Ask anyone. Don\'t ask your grandmother.', 'Outposts, my boy. Every flag you raise, more people on our side.', 'If the heat gets too much, lose them in the cane fields.'],
      lucia: ['The workbench is open. Bring cash, leave with something beautiful.', 'Did you scratch the Riviera? Don\'t lie to me, I can hear it.', 'Headshots wake them up with a bigger headache. Just saying.'],
    };
    const lines = idle[k]; G.ui.say(n.label, lines[Math.floor(Math.random() * lines.length)], 3.5);
    if (k === 'lucia') setTimeout(() => G.menu?.open('arsenal'), 1500);
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    if (!G.player) return;
    this.updateFamily();
    if (G.player.dead) return; // the mission waits while Luca is knocked out
    const R = this.run;
    if (!R) { if ((this._objT = (this._objT || 0) - dt) <= 0) { this._objT = 1; G.ui.setObjective(this._idleObjective()); } return; }
    R.updateMarks();
    const s = R.def.steps[R.i];
    if (!s) return;
    const r = s.update ? s.update(R, dt) : true;
    if (typeof r === 'string' && r.startsWith('fail:')) { this.fail(r.slice(5)); return; }
    this._objective();
    if (r === true) this.next();
    // ko step with an empty key list = "all mission hostiles nearby"
    if (s.list && s.list.length === 0 && s.text.includes('guards')) { s.list = G.npcs.list.filter(n => n.faction === 'serpent' && !n.ko && n.dist2(G.player.pos) < 70 * 70); s.list.forEach(n => R.markNpc(n, 'Guard')); }
  }
}

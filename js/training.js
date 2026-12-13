// Training game: drumming with the avatar's drumsticks.
// A drum kit stands in front of the avatar (the table is hidden meanwhile). One drum or cymbal lights up;
// hit it with the tip of either of the avatar's sticks. Every hit plays a synthesised drum sound and
// vibrates the controller that drove the stick. Hits on the lit drum score; it then goes dark and another
// one lights up. A lit drum that is not hit within TRAINING.targetTimeoutMs counts as a miss.
import * as THREE from 'three';
import { TRAINING } from './config.js';

const UP = new THREE.Vector3(0, 1, 0);

// Kit layout in the avatar's frame, from its shoulder centre (metres): forward, lateral (+ = its right), up.
// Right-handed layout: hi-hat and crash on its left, floor tom and ride on its right. tilt = head tilted
// toward the avatar (degrees).
const KIT = [
  { id: 'hihat', kind: 'hihat', fw: 0.40, lat: -0.34, up: -0.30, r: 0.16, tilt: 0, color: 0xc9a227 },
  { id: 'snare', kind: 'snare', fw: 0.40, lat: -0.06, up: -0.42, r: 0.17, tilt: 8, depth: 0.14, color: 0xb0b6bf },
  { id: 'tom1', kind: 'tom', fw: 0.58, lat: -0.15, up: -0.24, r: 0.13, tilt: 25, depth: 0.2, color: 0x9b1d20, f0: 230 },
  { id: 'tom2', kind: 'tom', fw: 0.58, lat: 0.16, up: -0.24, r: 0.14, tilt: 25, depth: 0.22, color: 0x9b1d20, f0: 175 },
  { id: 'floor', kind: 'tom', fw: 0.42, lat: 0.37, up: -0.45, r: 0.19, tilt: 5, depth: 0.3, color: 0x9b1d20, f0: 110 },
  { id: 'crash', kind: 'crash', fw: 0.66, lat: -0.36, up: -0.02, r: 0.22, tilt: 15, color: 0xc9a227 },
  { id: 'ride', kind: 'ride', fw: 0.62, lat: 0.42, up: -0.10, r: 0.24, tilt: 15, color: 0xc9a227 },
];
const CYMBAL = (k) => k === 'hihat' || k === 'crash' || k === 'ride';

export class DrumGame {
  constructor(exp, map, inputDev) {
    this.exp = exp;
    this.map = map;
    this.inputDev = inputDev;
    this.group = new THREE.Group();
    this.group.visible = false;
    exp.root.add(this.group);
    this.drums = [];
    this.events = [];
    this.ctx = null;
  }

  // Must be called from a user gesture (button click) so audio may start.
  initAudio() {
    try {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const len = this.ctx.sampleRate;
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.8;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state !== 'running') this.ctx.resume();
    } catch (e) { this.ctx = null; }
  }

  _sound(drum, vel) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime, amp = 0.25 + 0.75 * Math.min(1, vel / 2.5);
    const env = (dur, peak) => { const g = ctx.createGain(); g.gain.setValueAtTime(peak * amp, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); g.connect(this.master); return g; };
    const noise = (dur, filterType, freq, q, peak) => {
      const src = ctx.createBufferSource(); src.buffer = this.noise;
      const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
      src.connect(f).connect(env(dur, peak)); src.start(t); src.stop(t + dur + 0.05);
    };
    const tone = (dur, f0, f1, type, peak) => {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      o.connect(env(dur, peak)); o.start(t); o.stop(t + dur + 0.05);
    };
    switch (drum.kind) {
      case 'snare': noise(0.2, 'bandpass', 1900, 0.7, 0.9); tone(0.1, 200, 150, 'triangle', 0.5); break;
      case 'tom': tone(0.4, drum.f0, drum.f0 * 0.6, 'sine', 0.9); noise(0.05, 'lowpass', 1500, 0.7, 0.15); break;
      case 'hihat': noise(0.07, 'highpass', 7000, 0.8, 0.5); break;
      case 'crash': noise(1.3, 'highpass', 4000, 0.6, 0.55); break;
      case 'ride': noise(0.8, 'bandpass', 5200, 2, 0.5); tone(0.6, 2900, 2800, 'sine', 0.06); break;
      default: break;
    }
  }

  _frame() {
    const rootQinv = this.exp.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    const av = this.exp.avatar;
    const f = av.forward().applyQuaternion(rootQinv); f.y = 0; f.normalize();
    const r = av.right().applyQuaternion(rootQinv); r.y = 0; r.normalize();
    const sc = this.exp.root.worldToLocal(av.shoulderCentre());
    return { f, r, sc };
  }

  // (Re)build the kit in front of the avatar, wherever it sits now.
  _build() {
    for (const d of this.drums) this.group.remove(d.obj);
    this.drums = [];
    const { f, r, sc } = this._frame();
    const floorY = this.exp.avatar.group.position.y;   // avatar's floor
    for (const k of KIT) {
      const centre = sc.clone().addScaledVector(f, k.fw).addScaledVector(r, k.lat).addScaledVector(UP, k.up);
      const tilt = THREE.MathUtils.degToRad(k.tilt);
      const n = UP.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(f, -Math.sin(tilt)).normalize();
      const obj = new THREE.Group();
      const body = new THREE.Group();
      body.quaternion.setFromUnitVectors(UP, n);
      body.position.copy(centre);
      obj.add(body);
      const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.7, roughness: 0.3 });
      let headMat;
      if (CYMBAL(k.kind)) {
        headMat = new THREE.MeshStandardMaterial({ color: k.color, metalness: 0.75, roughness: 0.3 });
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(k.r, k.r * 0.98, 0.006, 40), headMat);
        body.add(plate);
        const bell = new THREE.Mesh(new THREE.SphereGeometry(k.r * 0.18, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), headMat);
        body.add(bell);
        if (k.kind === 'hihat') { const low = plate.clone(); low.position.y = -0.02; body.add(low); }
      } else {
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(k.r, k.r, k.depth, 40, 1, true), new THREE.MeshStandardMaterial({ color: k.color, roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide }));
        shell.position.y = -k.depth / 2;
        body.add(shell);
        headMat = new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.6 });
        const head = new THREE.Mesh(new THREE.CylinderGeometry(k.r, k.r, 0.004, 40), headMat);
        body.add(head);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(k.r, 0.006, 8, 40), metal);
        rim.rotation.x = Math.PI / 2;
        body.add(rim);
      }
      // Glow ring shown on the lit drum
      const glow = new THREE.Mesh(new THREE.TorusGeometry(k.r * 1.04, 0.01, 8, 48), new THREE.MeshBasicMaterial({ color: 0x33ddff, transparent: true, opacity: 0.9 }));
      glow.rotation.x = Math.PI / 2; glow.position.y = 0.01; glow.visible = false;
      body.add(glow);
      // Stand down to the floor
      const bottom = CYMBAL(k.kind) ? centre.clone() : centre.clone().addScaledVector(n, -(k.depth || 0));
      const standH = Math.max(0.05, bottom.y - floorY);
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, standH, 8), metal);
      stand.position.set(bottom.x, floorY + standH / 2, bottom.z);
      obj.add(stand);
      this.group.add(obj);
      this.drums.push({ ...k, obj, centre, n, headMat, baseEmissive: headMat.emissive.getHex(), glow, prevH: { left: null, right: null }, armed: { left: true, right: true }, flashUntil: 0 });
    }
  }

  start(seconds, now, label) {
    this.label = label;
    this.endTime = now + seconds * 1000;
    this.hits = 0; this.misses = 0; this.others = 0;
    this._build();
    this.group.visible = true;
    this.exp.table.visible = false;         // the kit takes the table's place
    this.map.useTableLimit = false;
    this.target = null;
    this.nextAt = now + 600;
    this.prevTip = { left: null, right: null };
    this._log(now, 'start', { seconds });
  }

  stop(now) {
    this.group.visible = false;
    this.exp.table.visible = true;
    this.map.useTableLimit = true;
    this._setTarget(null, now);
    this._log(now, 'stop', { hits: this.hits, misses: this.misses, others: this.others });
    this.exp.hideHud();
  }

  _setTarget(drum, now) {
    if (this.target) this.target.glow.visible = false;
    this.target = drum;
    if (drum) { drum.glow.visible = true; this.targetT = now; this._log(now, 'target', { drum: drum.id }); }
  }

  _pickTarget(now) {
    const options = this.drums.filter((d) => d !== this.lastTarget);
    const d = options[Math.floor(Math.random() * options.length)];
    this.lastTarget = d;
    this._setTarget(d, now);
  }

  update(now, input) {
    if (!this.group.visible) return false;
    const dt = this._lastT ? Math.max(1, now - this._lastT) : 16; this._lastT = now;
    const root = this.exp.root;

    if (!this.target && this.nextAt && now >= this.nextAt) { this.nextAt = null; this._pickTarget(now); }
    if (this.target && now - this.targetT > TRAINING.targetTimeoutMs) {
      this.misses++;
      this._log(now, 'timeout', { drum: this.target.id });
      this._setTarget(null, now);
      this.nextAt = now + TRAINING.nextTargetMs;
    }

    for (const hand of ['left', 'right']) {
      const tipInfo = this.map.tips[hand];
      if (!tipInfo || !input[hand] || !input[hand].present) { this.prevTip[hand] = null; continue; }
      const tip = root.worldToLocal(tipInfo.pos.clone());
      const prev = this.prevTip[hand];
      for (const d of this.drums) {
        const rel = tip.clone().sub(d.centre);
        const h = rel.dot(d.n);
        const radial = rel.addScaledVector(d.n, -h).length();
        const ph = d.prevH[hand];
        if (h > TRAINING.rearmHeight) d.armed[hand] = true;
        if (ph !== null && ph > 0 && h <= 0 && radial <= d.r * 1.08 && d.armed[hand]) {
          d.armed[hand] = false;
          const vel = prev ? Math.max(0, prev.clone().sub(tip).dot(d.n)) / (dt / 1000) : 1;
          this._onHit(d, hand, vel, now);
        }
        d.prevH[hand] = h;
      }
      this.prevTip[hand] = tip;
    }

    for (const d of this.drums) {
      const flash = Math.max(0, (d.flashUntil - now) / 150);
      d.headMat.emissive.setRGB(flash * 0.9, flash * 0.9, flash * 0.8);
      if (d === this.target) d.glow.material.opacity = 0.55 + 0.4 * Math.sin(now / 120);
    }
    const left = Math.max(0, Math.ceil((this.endTime - now) / 1000));
    this.exp.setHudThrottled(`פגיעות: ${this.hits}   ·   ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    return now >= this.endTime;
  }

  _onHit(d, hand, vel, now) {
    this._sound(d, vel);
    d.flashUntil = now + 150;
    if (this.inputDev) this.inputDev.pulse(hand, Math.min(1, 0.3 + vel / 3), 35);
    if (d === this.target) {
      this.hits++;
      this._log(now, 'hit', { drum: d.id, hand, latencyMs: Math.round(now - this.targetT), vel: +vel.toFixed(2) });
      this._setTarget(null, now);
      this.nextAt = now + TRAINING.nextTargetMs;
    } else {
      this.others++;
      this._log(now, 'other', { drum: d.id, hand, vel: +vel.toFixed(2) });
    }
  }

  _log(now, event, data) {
    this.events.push({ tMs: Math.round(now), label: this.label, event, data: JSON.stringify(data) });
  }
}

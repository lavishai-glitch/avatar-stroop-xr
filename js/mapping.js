// Maps the participant's controllers and head onto the avatar; the avatar holds drumsticks.
//
// Hand position (relative): at calibration (block start, or a grip press) the controller position is tied
// to the avatar's resting hand; movement from there is applied 1:1 (x gain) in the avatar's frame.
// Controller orientation: the participant's controller orientation rotated into the avatar's frame
// (mirror mode: reflected across the participant's sagittal plane first). It aims the avatar's
// stick and turns the avatar's hand.
// anatomical: right controller -> avatar's right hand.  mirror: right controller -> avatar's left hand.
// static: avatar rests, holding its sticks.
import * as THREE from 'three';
import { MAPPING, TRAINING } from './config.js';

const Y180 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, -1);
const REST_PITCH = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.3, 0, 0)); // stick tilted down at rest

// Drumstick held in the fist. Local frame: the stick points along -Z from the palm centre (origin).
function makeStick() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xd9b382, roughness: 0.55 });
  const L = TRAINING.stickLength, back = 0.06;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0075, L + back, 12), wood);
  shaft.rotation.x = Math.PI / 2;               // cylinder Y -> Z
  shaft.position.z = -(L - back) / 2;
  g.add(shaft);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), wood);
  tip.position.z = -L;
  g.add(tip);
  g.userData.tip = new THREE.Vector3(0, 0, -L);
  return g;
}

export class BodyMap {
  constructor(exp) {
    this.exp = exp;
    this.mode = 'static';
    this.useTableLimit = true;   // keep wrists above the table (off while the table is hidden)
    this.zero = { left: null, right: null };
    this.sticks = { Left: makeStick(), Right: makeStick() };
    for (const side of ['Left', 'Right']) {
      this.sticks[side].visible = false;
      exp.root.add(this.sticks[side]);
    }
    this.tips = { left: null, right: null }; // per participant hand: { pos (world), dir (world), side }
  }

  avatarSideFor(hand) {
    const same = hand === 'right' ? 'Right' : 'Left';
    const other = hand === 'right' ? 'Left' : 'Right';
    return this.mode === 'mirror' ? other : same;
  }

  _rest(side) {
    const sc = this.exp.avatar.shoulderCentre();
    return { fw: 0.32, lat: (side === 'Right' ? 1 : -1) * 0.17, up: (this.exp.tableY + 0.11) - sc.y };
  }

  calibrate(input, hands = ['left', 'right']) {
    for (const hand of hands) {
      const s = input[hand];
      this.zero[hand] = s && s.present ? this.exp.root.worldToLocal(s.pos.clone()) : null;
    }
  }

  _constrain(side, c, sc) {
    const s = side === 'Right' ? 1 : -1;
    c.fw = Math.max(c.fw, MAPPING.minForward);
    const cross = c.fw < MAPPING.nearBodyForward
      ? -MAPPING.nearBodySide
      : Math.min(MAPPING.maxCrossFar, MAPPING.maxCross + (c.fw - MAPPING.nearBodyForward) * 2);
    if (c.lat * s < -cross) c.lat = -cross * s;
    const minUp = this.useTableLimit ? (this.exp.tableY + MAPPING.aboveTable) - sc.y : MAPPING.minUpNoTable;
    c.up = Math.min(Math.max(c.up, minUp), MAPPING.maxUp);
    return c;
  }

  // Rotation (scene frame) that turns the participant's forward (-Z) into the avatar's forward.
  _frameRot(rootQinv) {
    const f = this.exp.avatar.forward().applyQuaternion(rootQinv);
    f.y = 0; f.normalize();
    return new THREE.Quaternion().setFromUnitVectors(FWD, f);
  }

  // Place one avatar hand + stick: wrist target (world), stick orientation (world). Returns the stick tip.
  _pose(side, target, qWorld, rootQinv) {
    const av = this.exp.avatar;
    av.reach(side, target);
    const dir = FWD.clone().applyQuaternion(qWorld);
    const palm = av.gripHand(side, qWorld);       // hand closed around the stick; palm centre
    const stick = this.sticks[side];
    stick.visible = true;
    stick.position.copy(this.exp.root.worldToLocal(palm));
    stick.quaternion.copy(rootQinv.clone().multiply(qWorld));
    stick.updateMatrixWorld(true);
    return { pos: stick.localToWorld(stick.userData.tip.clone()), dir, side };
  }

  update(input, headQuat) {
    const exp = this.exp, av = exp.avatar;
    if (!av.ready) return;
    av.group.updateMatrixWorld(true);
    const root = exp.root;
    const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
    const rootQinv = rootQ.clone().invert();
    const Qmap = this._frameRot(rootQinv);
    const sc = av.shoulderCentre(), f = av.forward(), r = av.right();
    const toWorld = (c) => sc.clone().addScaledVector(f, c.fw).addScaledVector(r, c.lat).addScaledVector(UP, c.up);
    const restQ = rootQ.clone().multiply(Qmap).multiply(REST_PITCH);
    this.tips = { left: null, right: null };

    if (this.mode === 'static') {
      for (const side of ['Left', 'Right']) this._pose(side, toWorld(this._rest(side)), restQ, rootQinv);
      av.setHead(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.45, 0, 0)));
      return;
    }

    const lateralSign = this.mode === 'mirror' ? -1 : 1;
    for (const hand of ['left', 'right']) {
      const side = this.avatarSideFor(hand);
      const s = input[hand];
      if (!s || !s.present) { this._pose(side, toWorld(this._rest(side)), restQ, rootQinv); continue; }
      if (s.gripDown || !this.zero[hand]) this.calibrate(input, [hand]);
      const d = root.worldToLocal(s.pos.clone()).sub(this.zero[hand]);
      const rest = this._rest(side), g = MAPPING.gain;
      const c = this._constrain(side, { fw: rest.fw - g * d.z, lat: rest.lat + lateralSign * g * d.x, up: rest.up + g * d.y }, sc);
      // Controller orientation in the scene frame, mirrored if needed, rotated into the avatar's frame.
      let qLocal = rootQinv.clone().multiply(s.rayQuat || s.quat || new THREE.Quaternion());
      if (this.mode === 'mirror') qLocal = new THREE.Quaternion(qLocal.x, -qLocal.y, -qLocal.z, qLocal.w);
      const qWorld = rootQ.clone().multiply(Qmap).multiply(qLocal);
      this.tips[hand] = this._pose(side, toWorld(c), qWorld, rootQinv);
    }

    const rel = rootQinv.clone().multiply(headQuat.clone());
    let q = Y180.clone().multiply(rel).multiply(Y180.clone().invert());
    if (this.mode === 'mirror') q = new THREE.Quaternion(q.x, -q.y, -q.z, q.w);
    av.setHead(q);
  }
}

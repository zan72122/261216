import * as THREE from 'three';
import { SHAPES, ORDER, getGeoms, bucketHandle, forkGeom } from './shapes.js';
import { makeSandMaterial, withDapple } from './shaders.js';
import * as T from './terrain.js';
import * as B from './buildings.js';
import * as PT from './particles.js';
import { BOX } from './config.js';

export const LEDGE_Y = BOX.top + 0.006;
export const LEDGE_Z = BOX.z1 + BOX.beam / 2;
const SLOT_X = { pudding: -0.262, jelly: -0.135, bowl: 0.012, bucket: 0.165, fork: 0.292 };
const SLOT_YAW = { pudding: 0.3, jelly: 0.1, bowl: 0, bucket: Math.PI + 0.35, fork: Math.PI / 2 + 0.12 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - (1 - t) * (1 - t);

let scene, hooks = {};
export const list = [];
export let fork = null;

function shellMat(type) {
  if (type === 'pudding') {
    return withDapple(new THREE.MeshStandardMaterial({ color: 0xfff9f0, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.30, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 }), 'cup');
  }
  if (type === 'jelly') return withDapple(new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.26, metalness: 1.0, side: THREE.DoubleSide, envMapIntensity: 1.3 }), 'alu');
  if (type === 'bowl') return withDapple(new THREE.MeshPhysicalMaterial({ color: 0xb8352a, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15, side: THREE.DoubleSide }), 'urushi');
  return withDapple(new THREE.MeshStandardMaterial({ color: 0x3b9fe6, roughness: 0.38, side: THREE.DoubleSide }), 'pail');
}

export class Cont {
  constructor(type) {
    this.type = type;
    this.sh = SHAPES[type];
    const g = getGeoms(type);
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.shell = new THREE.Mesh(g.shell, shellMat(type));
    this.shell.castShadow = type !== 'pudding';
    this.shell.receiveShadow = true;
    if (type === 'pudding') this.shell.renderOrder = 2;
    this.body.add(this.shell);
    this.restH = this.sh.H + this.sh.thick + (type === 'bowl' ? 0.0075 : 0);
    if (type === 'bucket') {
      this.hpiv = new THREE.Group();
      this.hpiv.position.y = 0.010;
      const hm = new THREE.Mesh(bucketHandle(), new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.4 }));
      hm.castShadow = true;
      this.hpiv.add(hm);
      this.body.add(this.hpiv);
      this.phi = 1.6;
    }
    // 当たり判定（大きめ、見えない）
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(this.sh.R0 * 1.35, this.sh.R0 * 1.35, this.sh.H * 1.9, 12), new THREE.MeshBasicMaterial());
    hit.visible = false;
    hit.position.y = this.sh.H * 0.45;
    hit.userData.cont = this;
    this.hit = hit;
    this.root.add(hit);
    this.fill = null;
    this.newFill();
    this.slot = new THREE.Vector3(SLOT_X[type], LEDGE_Y + this.restH, LEDGE_Z);
    this.slotYaw = SLOT_YAW[type];
    this.pos = this.slot.clone();
    this.flip = Math.PI; this.yaw = this.slotYaw;
    this.state = 'tray';
    this.t = 0; this.hint = 0;
    this.p = 0; this.pTarget = 0;
    this.applyPose();
    scene.add(this.root);
  }
  newFill() {
    const g = getGeoms(this.type);
    const m = new THREE.Mesh(g.sand, makeSandMaterial({ wet: 1.0 }));
    m.castShadow = true; m.receiveShadow = true;
    this.fill = m;
    this.body.add(m);
  }
  applyPose() {
    this.root.position.copy(this.pos);
    this.root.rotation.set(this.flip, this.yaw, 0, 'YXZ');
  }
  get available() { return this.state === 'tray'; }
  get pullable() { return this.state === 'wait' || this.state === 'pull' || this.state === 'pullAuto'; }

  // ---- トレイから ----
  startCarry() {
    this.state = 'carry';
    this.carryTo = null;
    hooks.lift && hooks.lift(this);
  }
  carry(x, z) { this.carryTo = { x, z }; }
  endCarry(ok) {
    if (ok && this.carryTo) {
      const spot = B.nearestFree(this.carryTo.x, this.carryTo.z, this.sh.R0) || B.autoSpot(this.sh.R0);
      if (spot) { this.placeAt(spot.x, spot.z, 0.5); return true; }
    }
    this.goHome();
    return false;
  }
  autoPlace(spot) {
    const s = spot || B.autoSpot(this.sh.R0);
    if (!s) return false;
    hooks.lift && hooks.lift(this);
    this.placeAt(s.x, s.z, 1.05);
    return true;
  }
  placeAt(x, z, dur) {
    this.target = { x, z };
    this.res = B.reserve(x, z, this.sh.R0);
    const yawT = this.type === 'bucket' ? (Math.random() - 0.5) * 0.5 : Math.random() * Math.PI * 2;
    this.tw = { from: this.pos.clone(), fromFlip: this.flip, fromYaw: this.yaw,
      to: new THREE.Vector3(x, T.heightAt(x, z) + 0.03, z), toFlip: 0, toYaw: yawT, dur, t: 0, arc: 0.07 };
    this.state = 'fly';
  }
  // 低い目線のとき：空から降ってくる
  skyDrop(x, z) {
    this.target = { x, z };
    this.res = B.reserve(x, z, this.sh.R0);
    this.flip = 0;
    this.yaw = this.type === 'bucket' ? (Math.random() - 0.5) * 0.5 : Math.random() * Math.PI * 2;
    this.pos.set(x, T.heightAt(x, z) + 0.32, z);
    this.vy = 0;
    this.state = 'fall';
    this.applyPose();
  }
  goHome() {
    this.tw = { from: this.pos.clone(), fromFlip: this.flip, fromYaw: this.yaw, to: this.slot.clone(), toFlip: Math.PI, toYaw: this.slotYaw, dur: 0.9, t: 0, arc: 0.06 };
    this.state = 'home';
  }

  impact() {
    const { x, z } = this.target;
    const R = this.sh.R0 + this.sh.thick;
    const level = T.press(x, z, R);
    this.baseY = level - 0.0016;
    this.pos.set(x, this.baseY, z);
    this.applyPose();
    // 中の砂を建物として地面に残す
    this.root.updateMatrixWorld(true);
    const fill = this.fill;
    fill.updateMatrixWorld(true);
    const mw = fill.matrixWorld.clone();
    this.body.remove(fill);
    scene.add(fill);
    mw.decompose(fill.position, fill.quaternion, fill.scale);
    fill.scale.set(1, 1, 1);
    this.fill = null;
    this.building = B.add(this.type, fill, x, this.baseY, z, this.yaw);
    B.release(this.res); this.res = null;
    PT.burstAround(x, level + 0.002, z, R + 0.003, 10, 0.25);
    this.squash = 1;
    this.state = 'wait';
    this.t = 0;
    this.p = 0; this.pTarget = 0;
    hooks.thunk && hooks.thunk(this);
  }

  // ---- 引き抜き ----
  beginPull() {
    if (this.state === 'wait' || this.state === 'pullAuto') this.state = 'pull';
    hooks.pullStart && hooks.pullStart(this);
  }
  pullTo(p) { if (this.state === 'pull') this.pTarget = Math.max(this.pTarget, clamp(p, 0, 1)); }
  endPull() { if (this.state === 'pull') { this.state = 'pullAuto'; this.autoDelay = 0.45; } }
  autoPull() { if (this.state === 'wait') { this.state = 'pullAuto'; this.autoDelay = 0; } }

  update(dt, time) {
    this.t += dt;
    const sh = this.sh;
    switch (this.state) {
      case 'tray': {
        this.pos.copy(this.slot);
        let bob = 0;
        if (this.hint > 0) {
          const ph = (time * 1.3) % 2.2;
          bob = ph < 0.5 ? Math.sin(ph / 0.5 * Math.PI) * 0.018 : 0;
        }
        this.body.position.y = 0; this.pos.y = this.slot.y + bob;
        this.flip = Math.PI; this.yaw = this.slotYaw;
        break;
      }
      case 'carry': {
        if (this.carryTo) {
          const ty = T.heightAt(this.carryTo.x, this.carryTo.z) + 0.045;
          const k = 1 - Math.exp(-dt * 14);
          this.pos.x += (this.carryTo.x - this.pos.x) * k;
          this.pos.z += (this.carryTo.z - this.pos.z) * k;
          this.pos.y += (ty - this.pos.y) * k;
        } else {
          this.pos.y += (this.slot.y + 0.05 - this.pos.y) * (1 - Math.exp(-dt * 10));
        }
        this.flip += (0 - this.flip) * (1 - Math.exp(-dt * 9));
        break;
      }
      case 'fly': case 'home': {
        const tw = this.tw;
        tw.t += dt / tw.dur;
        const t = ease(Math.min(1, tw.t));
        this.pos.lerpVectors(tw.from, tw.to, t);
        this.pos.y += Math.sin(Math.PI * t) * tw.arc;
        this.flip = tw.fromFlip + (tw.toFlip - tw.fromFlip) * ease(clamp(tw.t * 1.25, 0, 1));
        this.yaw = tw.fromYaw + (tw.toYaw - tw.fromYaw) * t;
        if (tw.t >= 1) {
          if (this.state === 'fly') { this.state = 'drop'; this.vy = -0.2; }
          else { this.state = 'refill'; this.t = 0; this.newFill(); this.fill.scale.y = 0.01; hooks.home && hooks.home(this); }
        }
        break;
      }
      case 'drop': case 'fall': {
        this.vy -= (this.state === 'fall' ? 3.2 : 5.5) * dt;
        this.pos.y += this.vy * dt;
        const gy = T.heightAt(this.target.x, this.target.z);
        if (this.pos.y <= gy) { this.impact(); }
        break;
      }
      case 'wait': {
        // 「ひっぱって」のゆれ
        const ph = (this.t % 1.7);
        const hop = this.t > 1.2 && ph < 0.35 ? Math.sin(ph / 0.35 * Math.PI) * 0.0035 : 0;
        this.pos.y = this.baseY + hop;
        if (this.t > (this.autoAfter || 7.5)) this.autoPull();
        break;
      }
      case 'pull': case 'pullAuto': {
        if (this.state === 'pullAuto') {
          if (this.autoDelay > 0) this.autoDelay -= dt;
          else this.pTarget = Math.min(1, this.pTarget + dt * 0.42);
        }
        const prev = this.p;
        this.p += (this.pTarget - this.p) * (1 - Math.exp(-dt * 10));
        if (this.pTarget >= 1 && this.p > 0.985) this.p = 1;
        const lift = easeOut(this.p) * (sh.H + 0.035);
        this.pos.y = this.baseY + lift;
        const w = Math.sin(this.t * 11) * 0.03 * Math.min(1, this.p * 4) * (1 - this.p);
        this.body.rotation.z = w; this.body.rotation.x = w * 0.6;
        // 砂がぽろぽろ
        const b = this.building;
        if (b && this.p > 0.04 && this.p < 0.95 && Math.random() < (this.p - prev) * 60) {
          B.crumbs(b, 1 + Math.floor(Math.random() * 2), Math.max(0, this.p * 0.85 - 0.08), Math.min(1, this.p * 0.85), 6.3);
        }
        hooks.pulling && hooks.pulling(this, (this.p - prev) / Math.max(dt, 1e-3));
        if (this.p >= 1) {
          this.body.rotation.set(0, 0, 0);
          hooks.complete && hooks.complete(this, this.building);
          if (b) B.spillBase(b, 14);
          this.building = null;
          this.goHome();
          this.tw.dur = 1.15; this.tw.arc = 0.1;
        }
        break;
      }
      case 'refill': {
        const k = Math.min(1, this.t / 0.8);
        const s = ease(k);
        if (this.fill) { this.fill.scale.y = Math.max(0.01, s); this.fill.position.y = sh.H * (1 - s); }
        if (k >= 1) { this.state = 'tray'; if (this.fill) this.fill.position.y = 0; }
        break;
      }
    }
    // 押しつけたときのつぶれ
    if (this.squash > 0) {
      this.squash = Math.max(0, this.squash - dt * 4);
      const s = Math.sin(this.squash * Math.PI) * 0.05;
      this.body.scale.set(1 + s * 0.4, 1 - s, 1 + s * 0.4);
    } else this.body.scale.set(1, 1, 1);
    // バケツの持ち手は下に垂れる
    if (this.hpiv) {
      let target;
      if (this.state === 'wait' || this.state === 'pull' || this.state === 'pullAuto' || this.state === 'drop') target = 1.62;
      else {
        this.root.updateMatrixWorld();
        const qinv = this.root.getWorldQuaternion(new THREE.Quaternion()).invert();
        const gl = new THREE.Vector3(0, -1, 0).applyQuaternion(qinv);
        target = clamp(Math.atan2(-gl.z, -gl.y), -1.75, 1.75);
      }
      this.phi += (target - this.phi) * (1 - Math.exp(-dt * 6));
      this.hpiv.rotation.x = this.phi;
    }
    this.applyPose();
  }
}

// ---- フォーク ----
export class Fork {
  constructor() {
    const g = forkGeom();
    g.translate(-0.032, 0, 0); // 歯の先を原点に
    this.mesh = new THREE.Mesh(g, withDapple(new THREE.MeshStandardMaterial({ color: 0xf6bfd0, roughness: 0.35 }), 'fork'));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.root = new THREE.Group();
    this.root.add(this.mesh);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.05), new THREE.MeshBasicMaterial());
    hit.visible = false; hit.position.x = -0.055; hit.userData.fork = this;
    this.hit = hit;
    this.root.add(hit);
    this.slot = new THREE.Vector3(SLOT_X.fork + 0.0, LEDGE_Y + 0.0012, LEDGE_Z - 0.06);
    this.state = 'tray';
    this.pos = this.slot.clone();
    this.yaw = SLOT_YAW.fork; this.pitch = 0;
    this.idle = 0;
    scene.add(this.root);
    this.apply();
  }
  apply() {
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.yaw, this.pitch, 'YXZ');
  }
  use(x, z, dirx, dirz) {
    this.state = 'use';
    this.idle = 0;
    this.tx = x; this.tz = z;
    if (dirx !== undefined && Math.hypot(dirx, dirz) > 1e-6) this.tyaw = Math.atan2(-dirz, dirx);
  }
  release() { if (this.state === 'use') { this.state = 'linger'; this.idle = 0; } }
  update(dt) {
    if (this.state === 'use' || this.state === 'linger') {
      const k = 1 - Math.exp(-dt * 22);
      const gy = T.heightAt(this.tx, this.tz) - 0.0018 + (this.state === 'linger' ? 0.012 : 0);
      this.pos.x += (this.tx - this.pos.x) * k;
      this.pos.z += (this.tz - this.pos.z) * k;
      this.pos.y += (gy - this.pos.y) * k;
      if (this.tyaw !== undefined) {
        let d = this.tyaw - this.yaw;
        while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        this.yaw += d * (1 - Math.exp(-dt * 10));
      }
      this.pitch += (-0.95 - this.pitch) * (1 - Math.exp(-dt * 10));
      if (this.state === 'linger') { this.idle += dt; if (this.idle > 1.0) { this.state = 'home'; this.hf = { from: this.pos.clone(), fy: this.yaw, fp: this.pitch, t: 0 }; } }
    } else if (this.state === 'home') {
      const h = this.hf;
      h.t += dt / 0.8;
      const t = ease(Math.min(1, h.t));
      this.pos.lerpVectors(h.from, this.slot, t);
      this.pos.y += Math.sin(Math.PI * t) * 0.05;
      let d = SLOT_YAW.fork - h.fy; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      this.yaw = h.fy + d * t;
      this.pitch = h.fp * (1 - t);
      if (h.t >= 1) this.state = 'tray';
    } else {
      this.pos.copy(this.slot); this.yaw = SLOT_YAW.fork; this.pitch = 0;
    }
    this.apply();
  }
}

export function init(sc, h) {
  scene = sc; hooks = h || {};
  for (const t of ORDER) list.push(new Cont(t));
  fork = new Fork();
}

export function update(dt, time) {
  for (const c of list) c.update(dt, time);
  fork.update(dt);
}

export function hitProxies() { return [...list.map((c) => c.hit), fork.hit]; }
export function nextAvailable(pref) {
  const av = list.filter((c) => c.available);
  if (!av.length) return null;
  if (pref) { const c = av.find((c) => c.type === pref); if (c) return c; }
  return av[Math.floor(Math.random() * av.length)];
}
export function busy() { return list.some((c) => !c.available); }
export function anyPulling() { return list.some((c) => c.state === 'pull' || c.state === 'carry'); }

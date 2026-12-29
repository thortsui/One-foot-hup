// 骨架動作：全部由程式控制。右腳站著、左腳彎起，所以沒有支撐的左邊會倒
// 骨頭自己的座標：前方 +Z、左邊 +X。大腿往前＝x 負；小腿往後彎＝x 正；手往外抬＝左 z 正、右 z 負
import * as THREE from 'three';
import { person } from './assets.js';
import { RULE as R } from './config.js';
import { STAND, HOP, DOWN, FLY, leanOf, chargeOf } from './rules.js';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k, smooth = k => (k = clamp(k), k * k * (3 - 2 * k)), PI = Math.PI;
const NAMES = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'lowerArmL', 'handL', 'upperArmR', 'lowerArmR', 'handR', 'upperLegL', 'lowerLegL', 'footL', 'upperLegR', 'lowerLegR', 'footR'];
const UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3();
class Body {
  constructor(name) {
    this.root = new THREE.Group(); this.tilt = new THREE.Group(); this.turn = new THREE.Group(); this.roll = new THREE.Group(); this.body = person(name); this.root.add(this.tilt); this.tilt.add(this.turn); this.turn.add(this.roll); this.roll.add(this.body); this.B = {}; this.body.traverse(o => { if (o.isBone) this.B[o.name.replace(/\./g, '')] = o; if (o.isMesh) o.castShadow = true; });
    this.ok = NAMES.every(n => this.B[n]); if (this.ok) { this.L1 = this.B.lowerLegR.position.length(); this.L2 = this.B.footR.position.length(); this.side = Math.abs(this.B.upperLegR.position.x) + Math.abs(this.B.lowerLegR.position.x); }
  }
  set(n, x = 0, y = 0, z = 0) { const b = this.B[n]; if (b) b.rotation.set(x, y, z); }
  /** 站立腳：骨盆降低 D 公尺，腳還是平貼在原地 */
  leg(side, D, toe = 0) { const { L1, L2 } = this, r = clamp(L1 + L2 - D, Math.abs(L1 - L2) + .06, L1 + L2 - .0005), a = Math.acos(clamp((L1 * L1 + r * r - L2 * L2) / (2 * L1 * r), -1, 1)), g = Math.acos(clamp((L2 * L2 + r * r - L1 * L1) / (2 * L2 * r), -1, 1)); this.set('upperLeg' + side, -a); this.set('lowerLeg' + side, a + g); this.set('foot' + side, -g + toe); return L1 + L2 - r; }
}

export class Student extends Body {
  constructor(color) {
    super('student_a'); this.mats = []; this.body.traverse(o => { if (o.isMesh && /uniform/i.test(o.material.name)) { o.material = o.material.clone(); o.material.color.set(color); this.mats.push(o.material); } }); this.yaw = 0; this.sq = 0; this.last = null; this.D = .03; this.stars = stars(); this.root.add(this.stars); this.seed = Math.random() * 9;
  }
  paint(c) { for (const m of this.mats) m.color.set(c); }
  /** st 狀態、s 第幾步（小數）、p 腳的位置、hold {p 按下的步,h 方向} 或 null、fin 到終點了 */
  pose(st, s, p, hold, fin, dt, idle) {
    const t = Math.max(0, s - st.n), w = s / R.hz + this.seed; this.root.position.set(p.x, p.y, -p.d); this.stars.visible = false; this.root.visible = !(st.k === STAND && st.im > s && st.im > R.immune && Math.floor(s / 5) % 2); if (!this.ok) { this.roll.rotation.z = leanOf(st, s) * .5 + (st.k === DOWN ? 1.2 : 0); return; }
    let D = .025, toe = 0, roll = 0, spX = .06, spZ = 0, hd = 0, aL = [.1, 0, .55], aR = [.1, 0, -.55], eL = -.35, eR = -.35, fL = [-.45, 0, .1], kL = 1.75, th = 0, face = this.yaw, pv = 0, lift = 0, dir = -PI / 2, both = false, rate = 14;
    if (st.k === STAND) {
      const L = idle || fin ? 0 : leanOf(st, s), c = hold && !fin ? chargeOf(st, hold.p, s) : 0, land = Math.exp(-t / 5.5) * Math.cos(t / 5) * (st.n > 0 ? .13 : 0), e = 1 - (1 - c) * (1 - c), wild = smooth((L - .3) / .7);
      if (hold && !fin) face = facing(hold.h); D += Math.max(-.02, land) + e * .25; spX += e * .55 + Math.max(0, land) * 1.6; hd = -spX * .7; const sway = Math.sin(w * 2.6) * .018; roll = sway * (1 - L); th = Math.pow(L, 1.7) * .56; spZ = th * .6 * Math.cos(this.yaw) - sway * 2; const wave = Math.sin(w * (7 + wild * 9));
      aL = [.1 + e * 1.15 + wave * .5 * wild, 0, .6 + L * .85 + wave * .3 * wild + .05 * Math.sin(w * 3)]; aR = [.1 + e * 1.15 - wave * .5 * wild, 0, -.6 - L * .35 + wave * .45 * wild - .05 * Math.sin(w * 3 + 1)]; eL = -.3 - e * .2; eR = -.3 - e * .2; fL = [-.45 - e * .25 - L * .15, 0, .1 + wild * .55 + wave * .12 * wild]; kL = 1.75 - wild * .6; if (c > .98) D += Math.sin(s * 1.6) * .006; rate = t < 3 ? 60 : 26;
      if (fin && t > 6) { both = true; const j = Math.abs(Math.sin(w * 5)); lift = j * .16; D = .02 + (1 - j) * .1; aL = [0, 0, 2.6 + Math.sin(w * 9) * .25]; aR = [0, 0, -2.6 + Math.sin(w * 9) * .25]; eL = eR = -.15; spX = -.08; hd = -.1; roll = 0; spZ = Math.sin(w * 5) * .08; }
    } else if (st.k === HOP) {
      const u = clamp(t / st.T), k = st.c, up = Math.sin(PI * u); face = facing(st.h); const back = Math.cos(st.h) < -.3 ? -1 : 1; D = u < .22 ? mix(.12, .0, smooth(u / .22)) : u < .8 ? .15 * Math.sin((u - .22) / .58 * PI) * (.4 + k * .6) : .02; toe = u < .5 ? .75 * smooth(u / .15) * (1 - u) : u < .85 ? .1 : 0; spX = (.08 + .32 * k * Math.cos(u * PI)) * back; hd = -spX * .5; const g = smooth(u / .4) * (1 - smooth((u - .65) / .35)); aL = [mix(.6, -1.1, smooth(u * 2)) * (.4 + k * .6) + smooth((u - .6) / .4) * .7, 0, .75 + g * (.5 + k * .5)]; aR = [aL[0], 0, -aL[2]]; eL = eR = -.35 - .3 * up; fL = [mix(-.35, -1.0, up * (.4 + k * .6)) * back, 0, .08]; kL = 1.75 - .5 * up; rate = 40;
    } else {
      const F = FLY[st.c] || 22, u = clamp(t / F), g = clamp((t - (R.down - 72)) / 66), rise = 1 - smooth((g - .12) / .62), lie = 1.5, bend = Math.sin(PI * smooth((g - .1) / .9)); let fall = Math.min(1, u * u * 1.15); if (u >= 1) fall = 1 - Math.sin(clamp((t - F) / 14) * PI) * .05; dir = st.a ?? st.h; const flail = (1 - u) * Math.sin(s * .9), rest = Math.sin(w * 3) * .05, back = st.c === 'slip' || st.c === 'car';
      th = fall * lie * rise; lift = .15 * Math.sin(Math.min(PI / 2, th)); aL = [mix(-.3 + flail, back ? -.25 : -.9, u) + rest, 0, mix(2, 1.25, u)]; aR = [mix(-.3 - flail, back ? -.25 : -.9, u) - rest, 0, -mix(2, 1.05, u)]; eL = eR = -.5; fL = [mix(-.8, -.35, u), 0, .25]; kL = 1.0; D = .07; spX = back ? .25 : -.12; hd = back ? .25 : -.25; roll = 0;
      if (st.c === 'tip') { th = mix(.56, lie, Math.min(1, u * u * 1.1)) * rise; lift = .15 * Math.sin(th); } // 從歪著的角度接下去
      if (st.c === 'slip') { const q = Math.sin(PI * clamp(t / 24)); lift += q * .42; th = Math.min(1, t / 19) * lie * rise; fL = [mix(-.5, -1.5, q) - .1, 0, .2]; kL = mix(.9, .25, q); this.kick = q; D = .03; spX = .3 + q * .25; aL = [-.6 + Math.sin(s * .8) * .5 * (1 - u), 0, 1.7]; aR = [-.6 - Math.sin(s * .8) * .5 * (1 - u), 0, -1.7]; } else this.kick = 0;
      if (st.c === 'car') { pv = .8; th = u < 1 ? u * (2 * PI + lie) : lie * rise; lift = u < 1 ? -.65 * u : -.65 * Math.sin(th); aL = [Math.sin(s * .5) * .8 * (1 - u), 0, mix(2.2, 1.3, u)]; aR = [-Math.sin(s * .5) * .8 * (1 - u), 0, -mix(2.2, 1.3, u)]; fL = [-.6, 0, .6]; }
      if (g > 0) { const k = smooth((g - .55) / .45); D = mix(D, .27, bend); spX = mix(spX, .55, bend * .9); aL = aL.map((v, i) => mix(v, [.1, 0, .6][i], smooth(g))); aR = aR.map((v, i) => mix(v, [.1, 0, -.6][i], smooth(g))); fL = [mix(fL[0], -.42 - bend * .5, smooth(g)), 0, mix(fL[2], .06, k)]; kL = mix(kL, 1.25 + bend * .3, smooth(g)); }
      if (t > F && g < .3) { this.stars.visible = true; const m = st.c === 'car' ? .75 : 1.42; this.stars.position.set(Math.sin(dir) * m, .55, -Math.cos(dir) * m); this.stars.rotation.y = w * 3.2; } rate = 60; face = this.yaw;
    }
    if (!(st.k === DOWN)) { let q = face - this.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); this.yaw += q * Math.min(1, dt * (st.k === HOP ? 22 : 14)); }
    const K = Math.min(1, dt * rate), V = this.v ||= {}, f = (n, v) => V[n] = V[n] == null ? v : V[n] + (v - V[n]) * K;
    D = st.k === STAND || st.k === HOP ? f('D', D) : (V.D = D); spX = f('spX', spX); hd = f('hd', hd); const A = [0, 1, 2].map(i => f('aL' + i, aL[i])), C = [0, 1, 2].map(i => f('aR' + i, aR[i])), G = [0, 1, 2].map(i => f('fL' + i, fL[i])); kL = f('kL', kL); eL = f('eL', eL); eR = f('eR', eR); roll = f('roll', roll); if (st.k === DOWN || (st.k === STAND && t > 12)) V.th = th; else th = f('th', th); if (th < .002) th = 0;
    const drop = this.leg('R', D, toe); if (st.k === DOWN && this.kick > .01) { this.set('upperLegR', -1.25 * this.kick); this.set('lowerLegR', .3 * this.kick); this.set('footR', 0); }
    if (both) this.leg('L', D); else { this.set('upperLegL', G[0], 0, G[2]); this.set('lowerLegL', kL); this.set('footL', .35); }
    this.set('hips'); this.set('spine', spX * .55, 0, spZ * .5); this.set('chest', spX * .45, 0, spZ * .4); this.set('neck', hd * .4, 0, spZ * .3); this.set('head', hd * .6, 0, spZ * .35); this.set('upperArmL', ...A); this.set('upperArmR', ...C); this.set('lowerArmL', eL); this.set('lowerArmR', eR); this.set('handL'); this.set('handR');
    this.body.position.set(both ? 0 : -this.side * .92, -drop + lift, 0); if (th) { AX.set(-Math.cos(dir), 0, -Math.sin(dir)); this.tilt.quaternion.setFromAxisAngle(AX, th); } else this.tilt.quaternion.identity(); this.tilt.position.y = pv; this.turn.position.y = -pv; if (pv || th) { this.tilt.position.y += lift; this.body.position.y -= lift; } this.turn.rotation.y = -this.yaw; this.mid = th * (pv ? 0 : .8) / 1.5; this.dir = dir; this.roll.rotation.z = roll;
  }
}
/** 往後跳時不轉身，倒著跳 */
const facing = h => { h = Math.atan2(Math.sin(h), Math.cos(h)); return Math.abs(h) > 1.95 ? h - Math.sign(h) * PI : h; };
let starG, starM; function stars() { if (!starG) { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2 + PI / 2, r = i % 2 ? .04 : .095; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } starG = new THREE.ShapeGeometry(s); starM = new THREE.MeshBasicMaterial({ color: 0xffd62e, side: THREE.DoubleSide }); } const g = new THREE.Group(); for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(starG, starM), a = i / 4 * PI * 2; m.position.set(Math.cos(a) * .3, 0, Math.sin(a) * .3); m.rotation.y = -a + PI / 2; g.add(m); } g.visible = false; return g; }

export class Walker extends Body {
  constructor(name) { super(name); this.hit = null; }
  /** q：pedPos 的結果；now：第幾步；被玩家撞到時踉蹌一下、回頭看 */
  pose(q, now) {
    this.root.position.set(q.x, 0, -q.d); this.turn.rotation.y = -q.h; const a = q.s / .62 * PI, s = Math.sin(a), c = Math.cos(a); let look = 0, wob = 0; if (this.hit) { const t = (now - this.hit.n) / R.hz; if (t < 0 || t > 3) this.hit = null; else { wob = Math.exp(-t * 2.2) * Math.sin(t * 13); const k = smooth(t / .3) * (1 - smooth((t - 2.2) / .8)); let g = Math.atan2(this.hit.x - q.x, this.hit.d - q.d) - q.h; g = Math.atan2(Math.sin(g), Math.cos(g)); look = clamp(g, -1.9, 1.9) * k; } } this.roll.rotation.z = wob * .22; if (!this.ok) return;
    this.set('upperLegL', -s * .5 - .05); this.set('upperLegR', s * .5 - .05); this.set('lowerLegL', Math.max(0, c) * .8 + .08 + Math.max(0, -s) * .15); this.set('lowerLegR', Math.max(0, -c) * .8 + .08 + Math.max(0, s) * .15); this.set('footL', -.05 + s * .15); this.set('footR', -.05 - s * .15); const w = Math.abs(wob); this.set('upperArmL', s * .42 - w * .8, 0, .1 + w * 1.3); this.set('upperArmR', -s * .42 - w * .8, 0, -.1 - w * 1.3); this.set('lowerArmL', -.3); this.set('lowerArmR', -.3); this.set('spine', .04 + wob * .2, -look * .25); this.set('chest', 0, -look * .2 - s * .06); this.set('neck', 0, -look * .25); this.set('head', 0, -look * .3); this.body.position.y = -.028 + Math.abs(c) * .018;
  }
}

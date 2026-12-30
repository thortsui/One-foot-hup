// 骨架動作：全部由程式控制。右腳站著、左腳彎起，所以沒有支撐的左邊會倒
// 骨頭自己的座標：前方 +Z、左邊 +X。大腿往前＝x 負；小腿往後彎＝x 正；手往外抬＝左 z 正、右 z 負
import * as THREE from 'three';
import { person } from './assets.js';
import { RULE as R, DOG } from './config.js';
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

/* ---------- 受傷的左腳：白色紗布 ---------- */
/** 一圈圈往下纏的管子。rows：每一段的 [中心 y, 中心 z, 半寬 x, 半徑（另一個方向）]；along：'y' 沿小腿、'z' 沿腳掌；wraps 纏幾圈 */
function wrap(rows, along, wraps, cx = 0) {
  const N = 22, M = wraps * 7, p = [], c = [], ix = [], at = t => { const k = clamp(t) * (rows.length - 1), i = Math.min(rows.length - 2, Math.floor(k)); return rows[i].map((v, j) => mix(v, rows[i + 1][j], k - i)); };
  for (let i = 0; i <= M; i++) { const [y, z, a, b] = at(i / M); for (let j = 0; j <= N; j++) { const g = j / N * PI * 2, f = ((i / M * wraps + j / N) % 1 + 1) % 1, r = 1 + (f - .5) * .1, dark = f < .2 ? .42 : f > .85 ? .8 : 1; p.push(cx + Math.cos(g) * a * r, along === 'y' ? y : y + Math.sin(g) * b * r, along === 'y' ? z + Math.sin(g) * b * r : z); c.push(dark, dark, dark * 1.01); } } // 每一圈的邊緣突起、壓在下面的地方比較暗，遠看也有層次
  for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { const k = i * (N + 1) + j; ix.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
let gauze; const shoeless = new Map();
/** 包住小腿下半、腳踝、整個腳掌；尺寸比原本的鞋子大一圈（單位是骨頭自己的公尺） */
function makeGauze() {
  const foot = []; for (let i = 0; i <= 12; i++) { const u = i / 12, e = Math.pow(Math.sin(PI * (u * .94 + .03)), .45); foot.push([-.036 - .012 * u, mix(-.096, .182, u), mix(.082, .1, u) * e, mix(.086, .07, u) * e]); } foot[0][2] = foot[0][3] = foot[12][2] = foot[12][3] = .001;
  const shin = [[-.112, 0, .06, .06], [-.116, 0, .079, .079], [-.16, 0, .08, .08], [-.2, 0, .078, .079], [-.24, 0, .08, .084], [-.27, .004, .07, .075], [-.285, .004, .03, .03]], tail = new THREE.PlaneGeometry(.036, .12, 1, 4), q = tail.attributes.position; for (let i = 0; i < q.count; i++) { const y = .06 - q.getY(i); q.setZ(i, Math.sin(y * 26) * .012); } tail.computeVertexNormals(); tail.setAttribute('color', new THREE.Float32BufferAttribute(new Array(q.count * 3).fill(.96), 3));
  return { foot: wrap(foot, 'z', 6, .017), shin: wrap(shin, 'y', 5), tail, mat: new THREE.MeshStandardMaterial({ color: 0xf6f6f4, vertexColors: true, roughness: .95, metalness: 0, emissive: 0xffffff, emissiveIntensity: .06, envMapIntensity: .5, side: THREE.DoubleSide }) };
}
/** 拿掉左腳的鞋子（主要跟著 footL 動的三角形），才不會從紗布裡穿出來 */
function dropShoe(m) {
  let g = shoeless.get(m.geometry); if (!g) { const s = m.geometry, b = m.skeleton.bones.findIndex(o => o.name.replace(/\./g, '') === 'footL'), I = s.attributes.skinIndex, W = s.attributes.skinWeight, on = i => { let w = 0; for (let k = 0; k < 4; k++) if (I.getComponent(i, k) === b) w += W.getComponent(i, k); return w > .5; }, x = s.index.array, keep = []; for (let i = 0; i < x.length; i += 3) if (!(on(x[i]) || on(x[i + 1]) || on(x[i + 2]))) keep.push(x[i], x[i + 1], x[i + 2]); g = s.clone(); g.setIndex(keep); shoeless.set(s, g); } m.geometry = g;
}

/** 抬著的左腿 [大腿往前, 0, 大腿往外]、膝蓋彎多少、腳掌角度。sq：蹲多低 0～1；t：往左歪多少（弧度） */
function lifted(sq, t = 0) { return { f: [mix(.08, .85, sq) + t * .75, 0, mix(.06, .16, sq) - t * .25], k: mix(2.42, 2.3, sq) }; }

export class Student extends Body {
  constructor(color) {
    super('student_a'); this.wrapped(); this.mats = []; this.body.traverse(o => { if (o.isMesh && /uniform/i.test(o.material.name)) { o.material = o.material.clone(); o.material.color.set(color); this.mats.push(o.material); } }); this.yaw = 0; this.sq = 0; this.last = null; this.D = .03; this.stars = stars(); this.root.add(this.stars); this.seed = Math.random() * 9;
  }
  wrapped() {
    if (!this.ok) return; gauze ||= makeGauze(); this.body.traverse(o => { if (o.isSkinnedMesh && /shoes|trim/i.test(o.material.name)) dropShoe(o); }); const add = (g, b) => { const m = new THREE.Mesh(g, gauze.mat); m.castShadow = m.receiveShadow = true; this.B[b].add(m); return m; };
    this.gauze = [add(gauze.foot, 'footL'), add(gauze.shin, 'lowerLegL')]; for (const [z, r] of [[.012, .35], [-.03, -.15]]) { const m = add(gauze.tail, 'lowerLegL'); m.position.set(.084, -.17, z); m.rotation.set(r, PI / 2, 0); m.castShadow = false; } // 末端留兩截布條
  }
  paint(c) { for (const m of this.mats) m.color.set(c); }
  /** st 狀態、s 第幾步（小數）、p 腳的位置、hold {p 按下的步,h 方向} 或 null、fin 到終點了 */
  pose(st, s, p, hold, fin, dt, idle, side) {
    const t = Math.max(0, s - st.n), w = s / R.hz + this.seed; this.root.position.set(p.x, p.y, -p.d); this.stars.visible = false; this.root.visible = !(st.k === STAND && st.im > s && st.im > R.immune && Math.floor(s / 5) % 2); if (!this.ok) { this.roll.rotation.z = leanOf(st, s) * .5 + (st.k === DOWN ? 1.2 : 0); return; }
    let D = .025, toe = 0, roll = 0, spX = .06, spZ = 0, hd = 0, aL = [.1, 0, .55], aR = [.1, 0, -.55], eL = -.35, eR = -.35, { f: fL, k: kL } = lifted(0), th = 0, face = this.yaw, pv = 0, lift = 0, dir = -PI / 2, rate = 14;
    if (st.k === STAND) {
      const L = idle || fin ? 0 : leanOf(st, s), c = hold && !fin ? chargeOf(st, hold.p, s) : 0, land = Math.exp(-t / 5.5) * Math.cos(t / 5) * (st.n > 0 ? .13 : 0), e = 1 - (1 - c) * (1 - c), wild = smooth((L - .3) / .7);
      if (side) face = 1.35; // 開始畫面側身站，看得到包紗布的腳
      if (hold && !fin) face = facing(hold.h); D += Math.max(-.02, land) + e * .25; spX += e * .55 + Math.max(0, land) * 1.6; hd = -spX * .7; const sway = Math.sin(w * 2.6) * .018; roll = sway * (1 - L); th = Math.pow(L, 1.7) * .56; spZ = th * .6 * Math.cos(this.yaw) - sway * 2; const wave = Math.sin(w * (7 + wild * 9));
      aL = [.1 + e * 1.15 + wave * .5 * wild, 0, .6 + L * .85 + wave * .3 * wild + .05 * Math.sin(w * 3)]; aR = [.1 + e * 1.15 - wave * .5 * wild, 0, -.6 - L * .35 + wave * .45 * wild - .05 * Math.sin(w * 3 + 1)]; eL = -.3 - e * .2; eR = -.3 - e * .2; ({ f: fL, k: kL } = lifted(clamp((D - .025) / .25), th)); fL[2] += wave * .06 * wild; if (c > .98) D += Math.sin(s * 1.6) * .006; rate = t < 3 ? 60 : 26;
      if (fin && t > 6) { const j = Math.abs(Math.sin(w * 5)); lift = j * .16; D = .02 + (1 - j) * .1; ({ f: fL, k: kL } = lifted((1 - j) * .4)); aL = [0, 0, 2.6 + Math.sin(w * 9) * .25]; aR = [0, 0, -2.6 + Math.sin(w * 9) * .25]; eL = eR = -.15; spX = -.08; hd = -.1; roll = 0; spZ = Math.sin(w * 5) * .08; }
    } else if (st.k === HOP) {
      const u = clamp(t / st.T), k = st.c, up = Math.sin(PI * u); face = facing(st.h); const back = Math.cos(st.h) < -.3 ? -1 : 1; D = u < .22 ? mix(.12, .0, smooth(u / .22)) : u < .8 ? .15 * Math.sin((u - .22) / .58 * PI) * (.4 + k * .6) : .02; toe = u < .5 ? .75 * smooth(u / .15) * (1 - u) : u < .85 ? .1 : 0; spX = (.08 + .32 * k * Math.cos(u * PI)) * back; hd = -spX * .5; const g = smooth(u / .4) * (1 - smooth((u - .65) / .35)); aL = [mix(.6, -1.1, smooth(u * 2)) * (.4 + k * .6) + smooth((u - .6) / .4) * .7, 0, .75 + g * (.5 + k * .5)]; aR = [aL[0], 0, -aL[2]]; eL = eR = -.35 - .3 * up; ({ f: fL, k: kL } = lifted(clamp((D - .025) / .25))); fL[0] -= .18 * up * k; rate = 40;
    } else {
      const F = FLY[st.c] || 22, u = clamp(t / F), g = clamp((t - (R.down - 72)) / 66), rise = 1 - smooth((g - .12) / .62), lie = 1.5, bend = Math.sin(PI * smooth((g - .1) / .9)); let fall = Math.min(1, u * u * 1.15); if (u >= 1) fall = 1 - Math.sin(clamp((t - F) / 14) * PI) * .05; dir = st.a ?? st.h; const flail = (1 - u) * Math.sin(s * .9), rest = Math.sin(w * 3) * .05, back = st.c === 'slip' || st.c === 'car';
      th = fall * lie * rise; lift = .15 * Math.sin(Math.min(PI / 2, th)); aL = [mix(-.3 + flail, back ? -.25 : -.9, u) + rest, 0, mix(2, 1.25, u)]; aR = [mix(-.3 - flail, back ? -.25 : -.9, u) - rest, 0, -mix(2, 1.05, u)]; eL = eR = -.5; fL = [mix(-.4, -.1, u), 0, .2]; kL = mix(2.3, 1.9, u); D = .07; spX = back ? .25 : -.12; hd = back ? .25 : -.25; roll = 0;
      if (st.c === 'tip') { th = mix(.56, lie, Math.min(1, u * u * 1.1)) * rise; lift = .15 * Math.sin(th); } // 從歪著的角度接下去
      if (st.c === 'slip') { const q = Math.sin(PI * clamp(t / 24)); lift += q * .42; th = Math.min(1, t / 19) * lie * rise; fL = [mix(-.5, -1.5, q) - .1, 0, .2]; kL = mix(.9, .25, q); this.kick = q; D = .03; spX = .3 + q * .25; aL = [-.6 + Math.sin(s * .8) * .5 * (1 - u), 0, 1.7]; aR = [-.6 - Math.sin(s * .8) * .5 * (1 - u), 0, -1.7]; } else this.kick = 0;
      if (st.c === 'car') { pv = .8; th = u < 1 ? u * (2 * PI + lie) : lie * rise; lift = u < 1 ? -.65 * u : -.65 * Math.sin(th); aL = [Math.sin(s * .5) * .8 * (1 - u), 0, mix(2.2, 1.3, u)]; aR = [-Math.sin(s * .5) * .8 * (1 - u), 0, -mix(2.2, 1.3, u)]; fL = [-.6, 0, .6]; }
      if (g > 0) { const k = smooth((g - .55) / .45); D = mix(D, .27, bend); spX = mix(spX, .55, bend * .9); aL = aL.map((v, i) => mix(v, [.1, 0, .6][i], smooth(g))); aR = aR.map((v, i) => mix(v, [.1, 0, -.6][i], smooth(g))); const q = lifted(clamp((D - .025) / .25), th * .4), e = smooth(g * 1.6); fL = fL.map((v, i) => mix(v, q.f[i], e)); kL = mix(kL, q.k, e); }
      if (t > F && g < .3) { this.stars.visible = true; const m = st.c === 'car' ? .75 : 1.42; this.stars.position.set(Math.sin(dir) * m, .55, -Math.cos(dir) * m); this.stars.rotation.y = w * 3.2; } rate = 60; face = this.yaw;
    }
    if (!(st.k === DOWN)) { let q = face - this.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); this.yaw += q * Math.min(1, dt * (st.k === HOP ? 22 : 14)); }
    const K = Math.min(1, dt * rate), V = this.v ||= {}, f = (n, v) => V[n] = V[n] == null ? v : V[n] + (v - V[n]) * K;
    D = st.k === STAND || st.k === HOP ? f('D', D) : (V.D = D); spX = f('spX', spX); hd = f('hd', hd); const A = [0, 1, 2].map(i => f('aL' + i, aL[i])), C = [0, 1, 2].map(i => f('aR' + i, aR[i])), G = [0, 1, 2].map(i => f('fL' + i, fL[i])); kL = f('kL', kL); eL = f('eL', eL); eR = f('eR', eR); roll = f('roll', roll); if (st.k === DOWN || (st.k === STAND && t > 12)) V.th = th; else th = f('th', th); if (th < .002) th = 0;
    const drop = this.leg('R', D, toe); if (st.k === DOWN && this.kick > .01) { this.set('upperLegR', -1.25 * this.kick); this.set('lowerLegR', .3 * this.kick); this.set('footR', 0); }
    this.set('upperLegL', G[0], 0, G[2]); this.set('lowerLegL', kL); this.set('footL', .15 + Math.sin(w * 2.6 + 1) * .03);
    this.set('hips'); this.set('spine', spX * .55, 0, spZ * .5); this.set('chest', spX * .45, 0, spZ * .4); this.set('neck', hd * .4, 0, spZ * .3); this.set('head', hd * .6, 0, spZ * .35); this.set('upperArmL', ...A); this.set('upperArmR', ...C); this.set('lowerArmL', eL); this.set('lowerArmR', eR); this.set('handL'); this.set('handR');
    this.body.position.set(-this.side * .92, -drop + lift, 0); if (th) { AX.set(-Math.cos(dir), 0, -Math.sin(dir)); this.tilt.quaternion.setFromAxisAngle(AX, th); } else this.tilt.quaternion.identity(); this.tilt.position.y = pv; this.turn.position.y = -pv; if (pv || th) { this.tilt.position.y += lift; this.body.position.y -= lift; } this.turn.rotation.y = -this.yaw; this.mid = th * (pv ? 0 : .8) / 1.5; this.dir = dir; this.roll.rotation.z = roll;
  }
}
/** 往後跳時不轉身，倒著跳 */
const facing = h => { h = Math.atan2(Math.sin(h), Math.cos(h)); return Math.abs(h) > 1.95 ? h - Math.sign(h) * PI : h; };
let starG, starM; function stars() { if (!starG) { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2 + PI / 2, r = i % 2 ? .04 : .095; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } starG = new THREE.ShapeGeometry(s); starM = new THREE.MeshBasicMaterial({ color: 0xffd62e, side: THREE.DoubleSide }); } const g = new THREE.Group(); for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(starG, starM), a = i / 4 * PI * 2; m.position.set(Math.cos(a) * .3, 0, Math.sin(a) * .3); m.rotation.y = -a + PI / 2; g.add(m); } g.visible = false; return g; }

export class Walker extends Body {
  constructor(name) { super(name); this.hit = null; this.skin = []; this.body.traverse(o => { if (o.isMesh) this.skin.push(o); }); }
  shadow(v) { for (const m of this.skin) m.castShadow = v; }
  /** 遛狗：右手往前拿著牽繩；pull 被狗拉得多用力 0～1。要在 pose 之後呼叫 */
  hold(pull) { this.set('upperArmR', -.35 - pull * .85, 0, -.12); this.set('lowerArmR', -.75 + pull * .6); this.set('spine', .04 - pull * .16); this.root.updateMatrixWorld(true); }
  /** q：pedPos 的結果；now：第幾步；被玩家撞到時踉蹌一下、回頭看 */
  pose(q, now) {
    this.root.position.set(q.x, 0, -q.d); this.turn.rotation.y = -q.h; const a = q.s / .62 * PI, s = Math.sin(a), c = Math.cos(a); let look = 0, wob = 0; if (this.hit) { const t = (now - this.hit.n) / R.hz; if (t < 0 || t > 3) this.hit = null; else { wob = Math.exp(-t * 2.2) * Math.sin(t * 13); const k = smooth(t / .3) * (1 - smooth((t - 2.2) / .8)); let g = Math.atan2(this.hit.x - q.x, this.hit.d - q.d) - q.h; g = Math.atan2(Math.sin(g), Math.cos(g)); look = clamp(g, -1.9, 1.9) * k; } } this.roll.rotation.z = wob * .22; if (!this.ok) return;
    this.set('upperLegL', -s * .5 - .05); this.set('upperLegR', s * .5 - .05); this.set('lowerLegL', Math.max(0, c) * .8 + .08 + Math.max(0, -s) * .15); this.set('lowerLegR', Math.max(0, -c) * .8 + .08 + Math.max(0, s) * .15); this.set('footL', -.05 + s * .15); this.set('footR', -.05 - s * .15); const w = Math.abs(wob); this.set('upperArmL', s * .42 - w * .8, 0, .1 + w * 1.3); this.set('upperArmR', -s * .42 - w * .8, 0, -.1 - w * 1.3); this.set('lowerArmL', -.3); this.set('lowerArmR', -.3); this.set('spine', .04 + wob * .2, -look * .25); this.set('chest', 0, -look * .2 - s * .06); this.set('neck', 0, -look * .25); this.set('head', 0, -look * .3); this.body.position.y = -.028 + Math.abs(c) * .018;
  }
}

/* ---------- 柴犬 ---------- */
const RED = new THREE.MeshLambertMaterial({ color: 0xd8322c }), LINKS = 9; let ropeG, ringG, markG, markM;
export class Shiba {
  constructor(black) {
    this.root = new THREE.Group(); this.body = person(black ? 'dog_black' : 'dog_orange'); this.root.add(this.body); this.B = {}; this.skin = []; this.body.traverse(o => { if (o.isBone) this.B[o.name.replace(/\./g, '')] = o; if (o.isMesh) { o.castShadow = true; this.skin.push(o); } }); this.ok = !!(this.B.neck && this.B.hips && this.B.jaw); this.base = this.ok ? this.B.hips.position.y : 0; this.yaw = null; this.v = {};
    // 項圈、牽繩（一節一節的細圓柱，手機上也看得到）、頭上的驚嘆號
    ropeG ||= new THREE.CylinderGeometry(.013, .013, 1, 5, 1, true); ringG ||= new THREE.TorusGeometry(.078, .014, 6, 14); this.rope = new THREE.InstancedMesh(ropeG, RED, LINKS); this.rope.frustumCulled = false; this.ring = new THREE.Mesh(ringG, RED); if (this.ok) { this.ring.position.set(0, .035, .022); this.ring.rotation.x = -.95; this.B.neck.add(this.ring); }
    if (!markG) { const s = new THREE.Shape(), c = new THREE.Shape(); s.moveTo(-.055, .36); s.lineTo(.055, .36); s.lineTo(.032, .12); s.lineTo(-.032, .12); c.absarc(0, .045, .042, 0, PI * 2); markG = new THREE.ShapeGeometry([s, c]); markM = new THREE.MeshBasicMaterial({ color: 0xe8261c, side: THREE.DoubleSide, depthTest: false }); } this.mark = new THREE.Mesh(markG, markM); this.mark.renderOrder = 5; this.mark.visible = false;
  }
  add(world) { world.add(this.root, this.rope, this.mark); } remove(world) { world.remove(this.root, this.rope, this.mark); this.rope.dispose(); }
  show(v) { this.root.visible = this.rope.visible = v; if (!v) { this.mark.visible = false; this.yaw = null; } }
  shadow(v) { for (const m of this.skin) m.castShadow = v; }
  /** q：World.dogPos 的結果；look 叫的時候看著誰 {x,d}；now 第幾步；hand 主人的手（世界座標）；cam 鏡頭 */
  pose(q, look, now, dt, hand, cam) {
    const act = q.act, a = q.s / .3 * PI, t = now / R.hz; let h = q.h; if (act === 'warn' && look) h = Math.atan2(look.x - q.x, look.d - q.d); if (this.yaw == null) { this.yaw = h; this.px = q.x; this.pd = q.d; } let g = h - this.yaw; g = Math.atan2(Math.sin(g), Math.cos(g)); this.yaw += g * Math.min(1, dt * (act === 'walk' ? 7 : 20));
    this.px += (q.x - this.px) * Math.min(1, dt * 40); this.pd += (q.d - this.pd) * Math.min(1, dt * 40); this.root.position.set(this.px, 0, -this.pd); this.root.rotation.y = -this.yaw;
    // 每個動作的目標姿勢：低身 low、前傾 pitch、抬頭 head、張嘴 jaw、尾巴、四隻腳
    const s = Math.sin(a), c = Math.cos(a), o = { low: 0, pitch: 0, head: 0, jaw: .02, tail: Math.sin(t * 9) * .3, lift: 0, fl: s * .5, fr: -s * .5, bl: -s * .45, br: s * .45, kf: .12, kb: .1, stand: 0 };
    if (act === 'warn') { const w = q.k * DOG.warn, yap = Math.max(Math.sin(clamp(w / 9) * PI), Math.sin(clamp((w - 12) / 9) * PI)); Object.assign(o, { low: .055, pitch: .2, head: -.32 - yap * .28, jaw: .08 + yap * .55, tail: Math.sin(t * 26) * .12, fl: -.5, fr: -.42, bl: .3, br: .38, kf: .3, kb: .3, lift: yap * .02 }); } // 前身壓低、對著你叫兩聲
    if (act === 'rush') { const j = Math.sin(q.k * PI); Object.assign(o, { pitch: -.32 * (1 - q.k) + .1 * q.k, head: .05, jaw: .7, lift: j * .16, fl: -1.15, fr: -1, bl: .95, br: .8, kf: .1, kb: .1, tail: 0 }); } // 整隻伸長撲出去
    if (act === 'hold') { const w = Math.sin(now * 1.15); Object.assign(o, { pitch: .08, head: .1, jaw: q.k < .2 ? .6 : .12, tail: w * .4, fl: -.45, fr: -.3, bl: .45, br: .3, shake: w * .4 }); } // 咬住甩頭
    if (act === 'back') { const w = Math.sin(now * .55); Object.assign(o, { fl: w * .5, fr: -w * .5, bl: -w * .5, br: w * .5, tail: Math.sin(t * 14) * .4 }); }
    if (this.ok) {
      const K = Math.min(1, dt * (act === 'walk' || act === 'back' ? 14 : 30)), V = this.v, B = this.B; for (const k in o) if (k !== 'stand') V[k] = V[k] == null ? o[k] : V[k] + (o[k] - V[k]) * K; if (!o.shake) V.shake = (V.shake || 0) * (1 - K); B.hips.position.y = this.base - V.low * .3 + V.lift + (act === 'walk' ? Math.abs(c) * .008 : 0);
      B.hips.rotation.set(V.pitch, 0, 0); B.neck.rotation.set(-V.pitch * .5 + V.head * .4, V.shake * .4, 0); B.head.rotation.set(-V.pitch * .5 + V.head * .6, V.shake * .6, 0); B.jaw.rotation.x = V.jaw; B.tail_0.rotation.z = V.tail; for (const [n, x, k] of [['frontUpperL', V.fl, V.kf], ['frontUpperR', V.fr, V.kf], ['backUpperL', V.bl, V.kb], ['backUpperR', V.br, V.kb]]) { B[n].rotation.x = x - V.pitch; B[n.replace('Upper', 'Lower')].rotation.x = n[0] === 'f' ? k + Math.max(0, -x) * .25 : -k * .5 + Math.max(0, x) * .3; }
    } this.root.updateMatrixWorld(true);
    // 牽繩：鬆的時候往下垂，拉緊就變直
    const p = this.p ||= new THREE.Vector3(); this.ok ? this.ring.getWorldPosition(p) : p.set(q.x, .4, -q.d); p.y += .07; const l = p.distanceTo(hand), sag = Math.max(.02, .34 * (1 - clamp((l - .8) / 1.2))); let x0 = hand.x, y0 = hand.y, z0 = hand.z; for (let i = 1; i <= LINKS; i++) { const u = i / LINKS, x = mix(hand.x, p.x, u), y = Math.max(.03, mix(hand.y, p.y, u) - 4 * sag * u * (1 - u)), z = mix(hand.z, p.z, u); D1.set(x - x0, y - y0, z - z0); const n = D1.length() || 1e-3; QT.setFromUnitVectors(UP, D1.divideScalar(n)); MT.compose(P1.set((x + x0) / 2, (y + y0) / 2, (z + z0) / 2), QT, S1.set(1, n * 1.04, 1)); this.rope.setMatrixAt(i - 1, MT); x0 = x; y0 = y; z0 = z; } this.rope.instanceMatrix.needsUpdate = true;
    this.mark.visible = act === 'warn' || act === 'rush'; if (this.mark.visible) { const k = act === 'warn' ? smooth(q.k * 5) : 1; this.mark.position.set(this.px, .78 + Math.sin(now * .5) * .025, -this.pd); this.mark.quaternion.copy(cam.quaternion); this.mark.scale.setScalar(Math.max(.01, k * 1.15)); }
  }
}
const D1 = new THREE.Vector3(), P1 = new THREE.Vector3(), S1 = new THREE.Vector3(), QT = new THREE.Quaternion(), MT = new THREE.Matrix4();

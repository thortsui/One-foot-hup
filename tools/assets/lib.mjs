// 模型整理共用函式：讀取（含 Draco 解碼）、拆成單純的三角網資料、減面、量化輸出 GLB
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
await MeshoptSimplifier.ready;
MeshoptSimplifier.useExperimentalFeatures = true;

// ---------- 讀取 ----------
// 回傳 { bones:[{name,parent,t,w,r}], parts:[{mat, n, pos, nor, uv, col, jnt, wgt, idx}] }
export async function load(file) {
  const doc = await io.read(file);
  const parts = [];
  let bones = null;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const skin = node.getSkin();
    if (skin) {
      const js = skin.listJoints();
      bones = js.map(j => ({ name: j.getName(), parent: js.indexOf(j.getParentNode()), t: j.getTranslation(), w: j.getWorldTranslation(), r: j.getRotation() }));
    }
    const m = skin ? null : node.getWorldMatrix();
    for (const p of mesh.listPrimitives()) {
      const g = n => p.getAttribute(n);
      const n = g('POSITION').getCount();
      const o = { mat: p.getMaterial(), n };
      const read = (a, k, d) => {
        const out = new Float32Array(n * k).fill(d);
        if (!a) return out;
        const e = [];
        for (let i = 0; i < n; i++) { a.getElement(i, e); for (let c = 0; c < k; c++) out[i * k + c] = e[c] ?? d; }
        return out;
      };
      o.pos = read(g('POSITION'), 3, 0); o.nor = read(g('NORMAL'), 3, 0); o.uv = read(g('TEXCOORD_0'), 2, 0); o.col = read(g('COLOR_0'), 4, 1);
      if (skin) { o.jnt = read(g('JOINTS_0'), 4, 0); o.wgt = read(g('WEIGHTS_0'), 4, 0); }
      const I = p.getIndices();
      o.idx = I ? Uint32Array.from(I.getArray()) : Uint32Array.from({ length: n }, (_, i) => i);
      if (m) for (let i = 0; i < n; i++) {
        const v = xf(m, o.pos[i * 3], o.pos[i * 3 + 1], o.pos[i * 3 + 2], 1), w = xf(m, o.nor[i * 3], o.nor[i * 3 + 1], o.nor[i * 3 + 2], 0), l = Math.hypot(...w) || 1;
        o.pos.set(v, i * 3); o.nor.set(w.map(x => x / l), i * 3);
      }
      parts.push(o);
    }
  }
  return { bones, parts };
}
export const xf = (m, x, y, z, w) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];

// ---------- 幾何 ----------
const KEYS = [['pos', 3], ['nor', 3], ['uv', 2], ['col', 4], ['jnt', 4], ['wgt', 4]];
// 只留下 idx 用到的頂點
export function compact(p) {
  const map = new Int32Array(p.n).fill(-1); let n = 0;
  const idx = new Uint32Array(p.idx.length);
  for (let i = 0; i < p.idx.length; i++) { const v = p.idx[i]; if (map[v] < 0) map[v] = n++; idx[i] = map[v]; }
  const o = { ...p, n, idx };
  for (const [k, s] of KEYS) if (p[k]) { o[k] = new Float32Array(n * s); for (let v = 0; v < p.n; v++) if (map[v] >= 0) for (let c = 0; c < s; c++) o[k][map[v] * s + c] = p[k][v * s + c]; }
  return o;
}
// 依遮罩（每個三角形 0/1）留下三角形
export function byMask(p, m) { let t = 0; return filterTris(p, () => m[t++]); }
export function filterTris(p, keep) {
  const out = [];
  for (let t = 0; t < p.idx.length; t += 3) if (keep(p.idx[t], p.idx[t + 1], p.idx[t + 2])) out.push(p.idx[t], p.idx[t + 1], p.idx[t + 2]);
  return compact({ ...p, idx: Uint32Array.from(out) });
}
export function merge(list) {
  if (list.length === 1) return list[0];
  const n = list.reduce((a, p) => a + p.n, 0), o = { ...list[0], n };
  for (const [k, s] of KEYS) if (list[0][k]) { o[k] = new Float32Array(n * s); let q = 0; for (const p of list) { o[k].set(p[k], q); q += p.n * s; } }
  o.idx = new Uint32Array(list.reduce((a, p) => a + p.idx.length, 0));
  let q = 0, b = 0; for (const p of list) { for (const i of p.idx) o.idx[q++] = i + b; b += p.n; }
  return o;
}
// 依位置相連分塊；回傳每個頂點的塊號和各塊資訊
export function islands(p) {
  const key = new Map(), f = new Int32Array(p.n);
  for (let i = 0; i < p.n; i++) { const k = [0, 1, 2].map(c => Math.round(p.pos[i * 3 + c] * 1e4)).join(); if (!key.has(k)) key.set(k, i); f[i] = key.get(k); }
  const find = a => { while (f[a] !== a) a = f[a] = f[f[a]]; return a; };
  for (let t = 0; t < p.idx.length; t += 3) { const a = find(p.idx[t]), b = find(p.idx[t + 1]); f[b] = a; const c = find(p.idx[t + 2]); f[c] = a; }
  const ids = new Map(), id = new Int32Array(p.n), info = [];
  for (let i = 0; i < p.n; i++) {
    const r = find(i); if (!ids.has(r)) { ids.set(r, ids.size); info.push({ v: 0, tris: 0, min: [9e9, 9e9, 9e9], max: [-9e9, -9e9, -9e9], col: [0, 0, 0], j: {} }); }
    const k = id[i] = ids.get(r), o = info[k]; o.v++;
    for (let c = 0; c < 3; c++) { o.min[c] = Math.min(o.min[c], p.pos[i * 3 + c]); o.max[c] = Math.max(o.max[c], p.pos[i * 3 + c]); o.col[c] += p.col[i * 4 + c]; }
    if (p.jnt) for (let c = 0; c < 4; c++) if (p.wgt[i * 4 + c] > 0) o.j[p.jnt[i * 4 + c]] = (o.j[p.jnt[i * 4 + c]] || 0) + p.wgt[i * 4 + c];
  }
  for (let t = 0; t < p.idx.length; t += 3) info[id[p.idx[t]]].tris++;
  info.forEach(o => { o.col = o.col.map(c => c / o.v); });
  return { id, info };
}
export function simplify(p, tris, maxErr = 0.03, flags = ['Prune']) {
  if (p.idx.length / 3 <= tris) return p;
  p = compact(p);
  const st = 6, at = new Float32Array(p.n * st);
  for (let i = 0; i < p.n; i++) for (let c = 0; c < 3; c++) { at[i * st + c] = p.nor[i * 3 + c]; at[i * st + 3 + c] = p.col[i * 4 + c]; }
  const idx = MeshoptSimplifier.simplifyWithAttributes(p.idx, p.pos, 3, at, st, [0.3, 0.3, 0.3, 1, 1, 1], null, Math.floor(tris) * 3, maxErr, flags)[0];
  return compact({ ...p, idx });
}
// 合併同位置、顏色接近、法線夾角小的頂點（不用貼圖的部分才用，UV 會丟掉）
export function weld(p, deg = 40) {
  const cs = Math.cos(deg * Math.PI / 180), cell = new Map(), to = new Int32Array(p.n), sum = [];
  for (let i = 0; i < p.n; i++) {
    const k = [0, 1, 2].map(c => Math.round(p.pos[i * 3 + c] * 4e3)).join(), n = [p.nor[i * 3], p.nor[i * 3 + 1], p.nor[i * 3 + 2]];
    if (!cell.has(k)) cell.set(k, []);
    const l = cell.get(k); let hit = -1;
    for (const j of l) if (n[0] * p.nor[j * 3] + n[1] * p.nor[j * 3 + 1] + n[2] * p.nor[j * 3 + 2] > cs && [0, 1, 2].every(c => Math.abs(p.col[i * 4 + c] - p.col[j * 4 + c]) < 0.03)) { hit = j; break; }
    if (hit < 0) { l.push(i); to[i] = i; sum[i] = n; } else { to[i] = hit; for (let c = 0; c < 3; c++) sum[hit][c] += n[c]; }
  }
  const nor = new Float32Array(p.nor), idx = [];
  sum.forEach((v, i) => { const l = Math.hypot(...v) || 1; nor.set(v.map(x => x / l), i * 3); });
  for (let t = 0; t < p.idx.length; t += 3) { const a = to[p.idx[t]], b = to[p.idx[t + 1]], c = to[p.idx[t + 2]]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
  return compact({ ...p, nor, idx: Uint32Array.from(idx) });
}
export function bounds(parts) {
  const a = [9e9, 9e9, 9e9], b = [-9e9, -9e9, -9e9];
  for (const p of parts) for (const i of p.idx) for (let c = 0; c < 3; c++) { const v = p.pos[i * 3 + c]; if (v < a[c]) a[c] = v; if (v > b[c]) b[c] = v; }
  return { min: a, max: b, size: b.map((v, c) => v - a[c]) };
}
// 直接改頂點：縮放、繞 Y 轉 ry 度、平移
export function transform(p, { ry = 0, s = 1, t = [0, 0, 0] }) {
  const c = Math.cos(ry * Math.PI / 180), n = Math.sin(ry * Math.PI / 180), S = Array.isArray(s) ? s : [s, s, s];
  const pos = new Float32Array(p.pos), nor = new Float32Array(p.nor);
  for (let i = 0; i < p.n; i++) {
    const x = p.pos[i * 3] * S[0], y = p.pos[i * 3 + 1] * S[1], z = p.pos[i * 3 + 2] * S[2], [a, b, d] = [p.nor[i * 3], p.nor[i * 3 + 1], p.nor[i * 3 + 2]];
    pos.set([x * c + z * n + t[0], y + t[1], -x * n + z * c + t[2]], i * 3); nor.set([a * c + d * n, b, -a * n + d * c], i * 3);
  }
  return { ...p, pos, nor };
}

// 只留從外面看得到的面：從多個方向畫 ID 圖；dirs 是「從哪個方向看過來」
export function cullHidden(parts, dirs, { R = 700, maskOnly = false } = {}) {
  const all = merge(parts.map(p => ({ n: p.n, pos: p.pos, idx: p.idx }))), B = bounds([all]), c = B.min.map((v, k) => v + B.size[k] / 2), rad = Math.hypot(...B.size) / 2, nt = all.idx.length / 3, seen = new Uint8Array(nt);
  const X = new Float32Array(all.n), Y = new Float32Array(all.n), Z = new Float32Array(all.n), zb = new Float32Array(R * R), ib = new Int32Array(R * R);
  for (const d0 of dirs) {
    const l = Math.hypot(...d0), d = d0.map(v => v / l), up = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    let u = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]]; const ul = Math.hypot(...u); u = u.map(v => v / ul);
    const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], k = R / 2 / rad;
    for (let i = 0; i < all.n; i++) { const p = [0, 1, 2].map(a => all.pos[i * 3 + a] - c[a]); X[i] = (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) * k + R / 2; Y[i] = (p[0] * w[0] + p[1] * w[1] + p[2] * w[2]) * k + R / 2; Z[i] = p[0] * d[0] + p[1] * d[1] + p[2] * d[2]; }
    zb.fill(-1e9); ib.fill(-1);
    for (let t = 0; t < nt; t++) {
      const [a, b, e] = [all.idx[t * 3], all.idx[t * 3 + 1], all.idx[t * 3 + 2]], ar = (X[b] - X[a]) * (Y[e] - Y[a]) - (X[e] - X[a]) * (Y[b] - Y[a]); if (Math.abs(ar) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(X[a], X[b], X[e]))), x1 = Math.min(R - 1, Math.ceil(Math.max(X[a], X[b], X[e]))), y0 = Math.max(0, Math.floor(Math.min(Y[a], Y[b], Y[e]))), y1 = Math.min(R - 1, Math.ceil(Math.max(Y[a], Y[b], Y[e])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5, wb = ((px - X[a]) * (Y[e] - Y[a]) - (X[e] - X[a]) * (py - Y[a])) / ar, wc = ((X[b] - X[a]) * (py - Y[a]) - (px - X[a]) * (Y[b] - Y[a])) / ar;
        if (wb < 0 || wc < 0 || wb + wc > 1) continue; const z = Z[a] + wb * (Z[b] - Z[a]) + wc * (Z[e] - Z[a]), q = y * R + x; if (z > zb[q]) { zb[q] = z; ib[q] = t; }
      }
    }
    for (let q = 0; q < R * R; q++) if (ib[q] >= 0) seen[ib[q]] = 1;
  }
  // 往外多留一圈，避免太小的三角形沒畫到而破洞
  const key = new Map(), rep = new Int32Array(all.n);
  for (let i = 0; i < all.n; i++) { const s = Math.round(all.pos[i * 3] * 5e3) + ',' + Math.round(all.pos[i * 3 + 1] * 5e3) + ',' + Math.round(all.pos[i * 3 + 2] * 5e3); if (!key.has(s)) key.set(s, i); rep[i] = key.get(s); }
  const hot = new Uint8Array(all.n); for (let t = 0; t < nt; t++) if (seen[t]) for (let k = 0; k < 3; k++) hot[rep[all.idx[t * 3 + k]]] = 1;
  let t = 0; if (maskOnly) return parts.map(p => { const m = new Uint8Array(p.idx.length / 3); for (let k = 0; k < m.length; k++, t++) m[k] = seen[t]; return m; });
  return parts.map(p => filterTris(p, () => { const r = seen[t] || (hot[rep[all.idx[t * 3]]] && hot[rep[all.idx[t * 3 + 1]]] && hot[rep[all.idx[t * 3 + 2]]]); t++; return r; }));
}

// 換姿勢並重新綁定：turn(bone, 骨頭位置表) 回傳世界旋轉矩陣（3x3，列優先）；回傳後骨頭全部是零旋轉
export function rebind(m, turn) {
  const { bones } = m, by = Object.fromEntries(bones.map(b => [b.name, b])), R = [], W = [];
  const rot = (r, v) => [r[0] * v[0] + r[1] * v[1] + r[2] * v[2], r[3] * v[0] + r[4] * v[1] + r[5] * v[2], r[6] * v[0] + r[7] * v[1] + r[8] * v[2]];
  const doBone = i => { if (W[i]) return; const b = bones[i], p = b.parent; if (p >= 0) doBone(p); R[i] = turn(b, by) || (p >= 0 ? R[p] : [1, 0, 0, 0, 1, 0, 0, 0, 1]); W[i] = p < 0 ? b.w : rot(R[p], b.w.map((v, c) => v - bones[p].w[c])).map((v, c) => v + W[p][c]); };
  bones.forEach((_, i) => doBone(i));
  const parts = m.parts.map(p => {
    const pos = new Float32Array(p.n * 3), nor = new Float32Array(p.n * 3);
    for (let i = 0; i < p.n; i++) {
      const v = [0, 1, 2].map(c => p.pos[i * 3 + c]), n = [0, 1, 2].map(c => p.nor[i * 3 + c]), a = [0, 0, 0], e = [0, 0, 0];
      for (let k = 0; k < 4; k++) { const w = p.wgt[i * 4 + k]; if (!w) continue; const j = p.jnt[i * 4 + k], q = rot(R[j], v.map((x, c) => x - bones[j].w[c])), s = rot(R[j], n); for (let c = 0; c < 3; c++) { a[c] += w * (q[c] + W[j][c]); e[c] += w * s[c]; } }
      const l = Math.hypot(...e) || 1; pos.set(a, i * 3); nor.set(e.map(x => x / l), i * 3);
    }
    return { ...p, pos, nor };
  });
  // 落地、左右前後以骨盆為中心
  const B = bounds(parts), h = W[bones.findIndex(b => b.name === 'hips')], off = [-h[0], -B.min[1], -h[2]];
  for (const p of parts) for (let i = 0; i < p.n * 3; i++) p.pos[i] += off[i % 3];
  const nw = W.map(w => w.map((v, c) => v + off[c]));
  return { parts, bones: bones.map((b, i) => ({ ...b, w: nw[i], t: b.parent < 0 ? nw[i] : nw[i].map((v, c) => v - nw[b.parent][c]) })) };
}
// 把方向 a 轉到方向 b 的最小旋轉
export function align(a, b) {
  const n = v => { const l = Math.hypot(...v); return v.map(x => x / l); }; a = n(a); b = n(b);
  const v = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], k = 1 / (1 + c);
  return [v[0] * v[0] * k + c, v[0] * v[1] * k - v[2], v[0] * v[2] * k + v[1], v[1] * v[0] * k + v[2], v[1] * v[1] * k + c, v[1] * v[2] * k - v[0], v[2] * v[0] * k - v[1], v[2] * v[1] * k + v[0], v[2] * v[2] * k + c];
}
export const mul3 = (a, b) => [0, 1, 2].flatMap(i => [0, 1, 2].map(j => a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]));
export const rotY = d => { const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180); return [c, 0, s, 0, 1, 0, -s, 0, c]; };

// ---------- 輸出 ----------
// 貼圖不塞進 GLB，改放共用資料夾 assets/tex，依內容去重複
const texSeen = new Map();
export function texURI(tex, dir) {
  if (!tex) return null;
  const buf = Buffer.from(tex.getImage()), h = crypto.createHash('md5').update(buf).digest('hex').slice(0, 6);
  if (!texSeen.has(h)) {
    const f = `${(tex.getName() || 'tex').replace(/[^a-z0-9_]/gi, '') || 'tex'}_${h}.webp`;
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, f), buf); texSeen.set(h, f);
  }
  return texSeen.get(h);
}
// groups: [{part, mat:{name, base, normal, nscale, rough, metal, emissive, factor, alpha, double}}]
export function writeGLB(file, name, groups, { bones = null, rootRy = 0, wrapScale = 1 } = {}) {
  const used = groups.filter(g => g.part.idx.length), mats = used.map(g => g.mat);
  const bufs = [], views = [], accs = []; let off = 0;
  const view = (arr, target, stride) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (b.length % 4)) % 4; views.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(target && { target }), ...(stride && { byteStride: stride }) }); bufs.push(b, Buffer.alloc(pad)); off += b.length + pad; return views.length - 1; };
  const acc = o => (accs.push(o), accs.length - 1);
  const B = bounds(used.map(g => g.part)), half = Math.max(...B.size) / 2, cen = B.min.map((v, c) => v + B.size[c] / 2);
  const q = v => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
  const textures = [], images = [], tk = new Map();
  const tex = u => { if (!u) return undefined; if (!tk.has(u)) { images.push({ uri: '../tex/' + u, mimeType: 'image/webp' }); textures.push({ sampler: 0, extensions: { EXT_texture_webp: { source: images.length - 1 } } }); tk.set(u, textures.length - 1); } return tk.get(u); };
  const materials = mats.map(m => {
    const r = { name: m.name, pbrMetallicRoughness: { roughnessFactor: m.rough ?? 0.8, metallicFactor: m.metal ?? 0 } }, b = tex(m.base), n = tex(m.normal);
    if (m.factor) r.pbrMetallicRoughness.baseColorFactor = m.factor;
    if (b != null) r.pbrMetallicRoughness.baseColorTexture = { index: b };
    if (n != null) r.normalTexture = { index: n, scale: m.nscale ?? 0.4 };
    if (m.emissive) r.emissiveFactor = m.emissive;
    if (m.alpha) r.alphaMode = m.alpha;
    if (m.double) r.doubleSided = true;
    return r;
  });
  const primitives = used.map(({ part: p }, mi) => {
    const n = p.n, P = new Int16Array(n * 4), N = new Int8Array(n * 4), C = new Uint16Array(n * 4), at = {}, mn = [9e9, 9e9, 9e9], mx = [-9e9, -9e9, -9e9];
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) { const v = q((p.pos[i * 3 + c] - cen[c]) / half); P[i * 4 + c] = v; mn[c] = Math.min(mn[c], v); mx[c] = Math.max(mx[c], v); N[i * 4 + c] = Math.round(p.nor[i * 3 + c] * 127); }
      for (let c = 0; c < 4; c++) C[i * 4 + c] = Math.round(Math.max(0, Math.min(1, p.col[i * 4 + c])) * 65535);
    }
    at.POSITION = acc({ bufferView: view(P, 34962, 8), componentType: 5122, normalized: true, count: n, type: 'VEC3', min: mn, max: mx });
    at.NORMAL = acc({ bufferView: view(N, 34962, 4), componentType: 5120, normalized: true, count: n, type: 'VEC3' });
    if (mats[mi].base || mats[mi].normal) at.TEXCOORD_0 = acc({ bufferView: view(p.uv, 34962), componentType: 5126, count: n, type: 'VEC2' });
    at.COLOR_0 = acc({ bufferView: view(C, 34962, 8), componentType: 5123, normalized: true, count: n, type: 'VEC4' });
    if (bones) {
      const J = Uint8Array.from(p.jnt), W = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) { let s = 0, bi = 0; for (let c = 0; c < 4; c++) { const w = Math.round(p.wgt[i * 4 + c] * 255); W[i * 4 + c] = w; s += w; if (w > W[i * 4 + bi]) bi = c; } W[i * 4 + bi] += 255 - s; for (let c = 0; c < 4; c++) if (!W[i * 4 + c]) J[i * 4 + c] = 0; }
      at.JOINTS_0 = acc({ bufferView: view(J, 34962, 4), componentType: 5121, count: n, type: 'VEC4' });
      at.WEIGHTS_0 = acc({ bufferView: view(W, 34962, 4), componentType: 5121, normalized: true, count: n, type: 'VEC4' });
    }
    const I = n < 65535 ? Uint16Array.from(p.idx) : p.idx;
    return { attributes: at, indices: acc({ bufferView: view(I, 34963), componentType: n < 65535 ? 5123 : 5125, count: I.length, type: 'SCALAR' }), material: mi };
  });
  const nodes = [], ext = ['KHR_mesh_quantization'];
  const gl = { asset: { version: '2.0', generator: 'one-foot-hup tools/assets' }, extensionsUsed: ext, extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: [{ nodes: [0] }], nodes, meshes: [{ name, primitives }], materials, accessors: accs, bufferViews: views };
  if (images.length) { gl.images = images; gl.textures = textures; gl.samplers = [{ wrapS: 10497, wrapT: 10497, magFilter: 9729, minFilter: 9987 }]; ext.push('EXT_texture_webp'); }
  if (!bones) nodes.push({ name, children: [1] }, { name: name + '_mesh', mesh: 0, translation: cen, scale: [half, half, half] });
  else {
    // 0＝外層（轉向、縮放） 1＝網格 2 以後＝骨頭；量化的還原矩陣併進 inverseBindMatrices
    const kids = i => bones.map((c, k) => (c.parent === i ? k + 2 : -1)).filter(k => k > 0);
    nodes.push({ name, children: [2 + bones.length] });
    nodes.push({ name: name + '_mesh', mesh: 0, skin: 0 });
    bones.forEach((b, i) => { const ch = kids(i); nodes.push({ name: b.name, translation: b.t, ...(ch.length && { children: ch }) }); });
    const a = rootRy * Math.PI / 360;
    nodes.push({ name: name + '_facing', rotation: [0, Math.sin(a), 0, Math.cos(a)], scale: [wrapScale, wrapScale, wrapScale], children: [1, ...kids(-1)] });
    const ibm = new Float32Array(bones.length * 16);
    bones.forEach((b, i) => ibm.set([half, 0, 0, 0, 0, half, 0, 0, 0, 0, half, 0, cen[0] - b.w[0], cen[1] - b.w[1], cen[2] - b.w[2], 1], i * 16));
    gl.skins = [{ joints: bones.map((_, i) => i + 2), inverseBindMatrices: acc({ bufferView: view(ibm), componentType: 5126, count: bones.length, type: 'MAT4' }), skeleton: bones.findIndex(b => b.parent < 0) + 2 }];
  }
  gl.buffers = [{ byteLength: off }];
  let js = Buffer.from(JSON.stringify(gl)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]);
  const bin = Buffer.concat(bufs), h = Buffer.alloc(20), h2 = Buffer.alloc(8), total = 28 + js.length + bin.length;
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
  h2.writeUInt32LE(bin.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.concat([h, js, h2, bin]));
  return { bytes: total, tris: used.reduce((a, g) => a + g.part.idx.length / 3, 0), prims: used.length, bounds: B };
}

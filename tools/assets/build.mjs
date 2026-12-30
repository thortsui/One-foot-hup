// 從模型庫（唯讀）挑模型，整理成遊戲用的 GLB。用法：npm install 後 node build.mjs [名稱...]
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as L from './lib.mjs';
import { ITEMS } from './items.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
const LIB = process.env.MODEL_LIB || path.resolve(ROOT, '../3D Model/glb');
const OUT = path.join(ROOT, 'assets'), MOD = path.join(OUT, 'models'), TEX = path.join(OUT, 'tex');
const only = process.argv.slice(2);
const find = id => { for (const d of fs.readdirSync(LIB)) { const f = path.join(LIB, d, id + '.glb'); if (fs.existsSync(f)) return f; } throw new Error('找不到 ' + id); };
const cache = new Map();
const src = async id => { if (!cache.has(id)) cache.set(id, await L.load(find(id))); const m = cache.get(id); return { bones: m.bones, parts: m.parts.map(p => ({ ...p, src: p.mat.getName() })) }; };

const AROUND = []; for (let a = 0; a < 360; a += 30) for (const e of [-0.15, 0.25, 0.9]) AROUND.push([Math.sin(a * Math.PI / 180), e, Math.cos(a * Math.PI / 180)]); AROUND.push([0, 1, 0.01]);
const FRONT = AROUND.filter(d => d[2] > -0.6); // 背景建築：背面看不到
const texOf = t => L.texURI(t, TEX);
const T = {}; // 常用貼圖，由來源模型取得
async function common() {
  const s = await src('ve_sedan'); T.mottle = texOf(s.parts.find(p => p.src === 'paint').mat.getBaseColorTexture()); T.clay = texOf(s.parts.find(p => p.src === 'paint').mat.getNormalTexture());
  const w = (await src('st_bench_street')).parts.find(p => p.src === 'wood').mat; T.wood = texOf(w.getBaseColorTexture()); T.woodn = texOf(w.getNormalTexture());
}
const BODY = r => ({ name: 'body', rough: r }); // 靜態物件只用頂點顏色，不貼圖：檔案小、手機畫得快
const paint = (p, f) => { const col = new Float32Array(p.col); for (let i = 0; i < p.n; i++) { const c = f([col[i * 4], col[i * 4 + 1], col[i * 4 + 2]], i); if (c) col.set(c, i * 4); } return { ...p, col }; };

// ---------- 靜態物件 ----------
// 補一片朝 +Z 的牆：[x0, x1, y0, y1, z, 顏色]
const quad = (x0, x1, y0, y1, z, c) => ({ mat: { getEmissiveFactor: () => [0, 0, 0] }, src: 'concrete', n: 4, pos: Float32Array.of(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z), nor: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1), uv: new Float32Array(8), col: Float32Array.from({ length: 16 }, (_, i) => (i % 4 === 3 ? 1 : c[i % 4])), idx: Uint32Array.of(0, 1, 2, 0, 2, 3) });
async function buildStatic(name, it) {
  let parts = [];
  for (const [fi, s] of it.from.entries()) {
    if (s.wall) { parts.push({ ...quad(...s.wall), fi }); continue; }
    if (s.person) { // 固定姿勢的騎士：先擺好姿勢，再把骨盆移到指定位置
      const m = await posedPerson({ id: s.person, drop: s.drop, hand: s.hand }, s.pose), h = m.bones.find(b => b.name === 'hips').w, k = s.s ?? 1;
      for (const p of m.parts) parts.push(L.transform(p, { s: k, t: s.at.map((v, c) => v - h[c] * k) }));
      continue;
    }
    const m = await src(s.id);
    for (let p of m.parts) {
      if (s.keep) p = keepIslands(p, s.keep);
      if (!p.idx.length) continue;
      parts.push(L.transform(L.compact({ ...p, fi }), { s: s.s ?? 1, ry: s.ry ?? 0, t: s.t ?? [0, 0, 0] }));
    }
  }
  // 玻璃一律變成不透明的深藍灰，裡面看不到的內裝就能刪掉
  parts = parts.map(p => p.src === 'glass' && !it.clearGlass ? { ...paint(p, () => [0.05, 0.085, 0.11]), src: 'gloss' } : p);
  if (it.cut) parts = parts.map(p => L.filterTris(p, (a, b, c) => Math.max(p.pos[a * 3 + 1], p.pos[b * 3 + 1], p.pos[c * 3 + 1]) > it.cut)); // 切掉模組底下的土塊
  parts = L.cullHidden(parts, it.kind === 'building' ? FRONT : AROUND);
  // 各樓層分開減面：一樓（玩家看得最清楚）留多一點，招牌的字才不會消失
  if (it.budget) parts = it.from.map((_, i) => { const l = parts.filter(p => p.fi === i && p.idx.length).map(({ jnt, wgt, ...p }) => p); const m = L.weld(L.merge(l)); return { ...m, src: 'concrete', mat: { getEmissiveFactor: () => [0, 0, 0] } }; }).map((p, i) => L.simplify(p, it.budget[i], i ? 0.04 : 0.02, i && !/sign/.test(it.from[i].id) ? ['Prune'] : []));
  const groups = new Map(), add = (k, mat, p) => { if (!groups.has(k)) groups.set(k, { mat, list: [] }); groups.get(k).list.push(p); };
  for (const p of parts) {
    if (!p.idx.length) continue;
    const e = p.mat.getEmissiveFactor();
    if (it.signal) { const r = it.signal(p, L); if (r) { for (const [k, q, em] of r) k ? add(k, { name: k, rough: 0.6, emissive: em }, q) : add('body', BODY(0.65), q); continue; } }
    if (p.src === 'glow') add('glow', { name: 'glow', rough: 0.6, emissive: e.map(v => v * 0.8) }, p);
    else if (p.src === 'glass') add('glass', { name: 'glass', rough: 0.1, alpha: 'BLEND', factor: [1, 1, 1, 0.32] }, p);
    else if (p.src === 'skin' && it.from.some(f => f.person)) add('skin', FACE(p), p);
    else if (p.src === 'gloss' && it.kind === 'car') add('gloss', { name: 'gloss', rough: 0.25 }, p);
    else if (p.src === 'wood' && it.wood) add('wood', { name: 'wood', base: T.wood, normal: T.woodn, nscale: 0.6, rough: 0.78 }, p);
    else add('body', BODY(it.kind === 'car' ? 0.5 : 0.75), p);
  }
  let G = [...groups.values()].map(g => ({ mat: g.mat, part: L.merge(g.list.map(({ jnt, wgt, ...p }) => p)) })).map(g => (g.mat.base ? g : { ...g, part: L.weld(g.part) }));
  const total = G.reduce((a, g) => a + g.part.idx.length / 3, 0), raw = total;
  if (it.tris && total > it.tris) G = G.map(g => ({ ...g, part: L.simplify(g.part, g.part.idx.length / 3 * it.tris / total, it.err ?? 0.02) }));
  // 正面 +Z 轉成 -Z，中心對齊、落地
  G = G.map(g => ({ ...g, part: L.transform(g.part, { ry: 180 + (it.ry ?? 0) }) }));
  const B = L.bounds(G.map(g => g.part)), t = [-(B.min[0] + B.max[0]) / 2, -B.min[1] - (it.sink ?? 0), -(B.min[2] + B.max[2]) / 2];
  if (it.pivot) { t[0] = 0; t[2] = 0; }
  G = G.map(g => ({ ...g, part: L.transform(g.part, { t }) }));
  return { r: L.writeGLB(path.join(MOD, name + '.glb'), name, G), raw };
}
function keepIslands(p, keep) {
  const I = L.islands(p), ok = I.info.map((o, i) => keep(o, p.src, i));
  return L.filterTris(p, a => ok[I.id[a]]);
}

// ---------- 人物 ----------
const down = { // 自然站立：手垂下、腳伸直（往 +Z 是正面）
  'upperArm.L': [0.24, -1, 0.02], 'lowerArm.L': [0.12, -1, 0.14], 'upperArm.R': [-0.24, -1, 0.02], 'lowerArm.R': [-0.12, -1, 0.14],
  'upperLeg.L': [0.07, -1, 0], 'lowerLeg.L': [0.03, -1, -0.02], 'upperLeg.R': [-0.07, -1, 0], 'lowerLeg.R': [-0.03, -1, -0.02],
};
const SPREAD = { 'upperArm.L': [1, -0.1, 0.1], 'lowerArm.L': [1, 0, 0.2], 'upperArm.R': [-1, -0.1, 0.1], 'lowerArm.R': [-1, 0, 0.2], 'upperLeg.L': [0.45, -1, 0.3], 'lowerLeg.L': [0.3, -1, -0.3], 'upperLeg.R': [-0.45, -1, -0.3], 'lowerLeg.R': [-0.3, -1, -0.6] };
const NEXT = { upperArm: 'lowerArm', lowerArm: 'hand', upperLeg: 'lowerLeg', lowerLeg: 'foot' };
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export async function posedPerson(it, pose = down) {
  const m = await src(it.id);
  m.parts = m.parts.map(p => keepIslands(p, (o, mat, i) => !(it.drop && it.drop(o, mat, i, Object.entries(o.j).sort((a, b) => b[1] - a[1]).map(e => m.bones[e[0]].name)[0]))));
  const memo = {};
  return L.rebind(m, (b, by) => {
    const [k, side] = b.name.split('.');
    if (it.turn && it.turn[b.name]) return it.turn[b.name];
    if (['hips', 'spine', 'chest', 'neck', 'head'].includes(b.name)) return L.rotY(it.yaw?.[b.name] ?? it.yaw?.all ?? 0);
    if (NEXT[k]) return memo[b.name] = L.align(by[NEXT[k] + '.' + side].w.map((v, c) => v - b.w[c]), pose[b.name]);
    if (k === 'foot') return L.rotY(it.footYaw?.[side] ?? (side === 'L' ? 4 : -4));
    if (k === 'hand') return it.hand?.[side] ? L.mul3(it.hand[side], memo['lowerArm.' + side]) : memo['lowerArm.' + side];
    if (/^(prop|grc|bag)/.test(b.name)) return ID;
    return null;
  });
}
const FACE = p => ({ name: 'skin', base: texOf(p.mat.getBaseColorTexture()), rough: 0.8 });
async function buildPerson(name, it) {
  const m = await posedPerson(it);
  if (it.kind === 'pedestrian') { // 刪掉外套裡面看不到的襯衫：站直和手腳張開兩種姿勢都看不到才刪
    const open = await posedPerson(it, SPREAD), low = [[0.5, -0.8, 0.6], [-0.5, -0.8, 0.6], [0.5, -0.8, -0.6], [-0.5, -0.8, -0.6]];
    const k = [m, open].map(q => L.cullHidden(q.parts, [...AROUND, ...low], { maskOnly: true }));
    m.parts = m.parts.map((p, i) => L.byMask(p, k[0][i].map((v, t) => v | k[1][i][t])));
  }
  const groups = new Map(), add = (k, mat, p) => { if (!p.idx.length) return; if (!groups.has(k)) groups.set(k, { mat, list: [] }); groups.get(k).list.push(p); };
  const cn = m.parts.find(p => p.src === 'cloth').mat.getNormalTexture();
  const cloth = it.kind === 'player' ? { base: T.mottle, normal: texOf(cn), nscale: 0.5, rough: 0.9 } : { rough: 0.9 };
  for (const p of m.parts) {
    if (p.src === 'skin') { add('skin', FACE(p), p); continue; }
    if (it.split) { for (const [k, q] of it.split(p, L, keepIslands, it.info)) add(k, { ...cloth, name: k, factor: it.colors?.[k] }, q); } else add('cloth', { ...cloth, name: 'cloth' }, p);
  }
  let G = [...groups.values()].map(g => ({ mat: g.mat, part: L.merge(g.list) })).map(g => (g.mat.base ? g : { ...g, part: L.weld(g.part) }));
  const total = G.reduce((a, g) => a + g.part.idx.length / 3, 0);
  if (total > it.tris) G = G.map(g => ({ ...g, part: L.simplify(g.part, g.part.idx.length / 3 * it.tris / total, 0.02) }));
  const used = new Set(['hips']); // 沒用到的小骨頭刪掉
  for (const g of G) for (let i = 0; i < g.part.n * 4; i++) if (g.part.wgt[i] > 0) used.add(m.bones[g.part.jnt[i]].name);
  const std = /^(hips|spine|chest|neck|head|(shoulder|upperArm|lowerArm|hand|upperLeg|lowerLeg|foot)\.[LR])$/;
  const keep = m.bones.filter(b => std.test(b.name) || used.has(b.name)), map = m.bones.map(b => keep.indexOf(b));
  const bones = keep.map(b => ({ ...b, parent: b.parent < 0 ? -1 : map[b.parent] }));
  if (bones.some((b, i) => b.parent < 0 && b.name !== 'hips')) throw new Error(name + ' 骨頭父層被刪');
  G = G.map(g => ({ ...g, part: { ...g.part, jnt: g.part.jnt.map((j, i) => g.part.wgt[i] > 0 ? map[j] : 0) } }));
  const r = L.writeGLB(path.join(MOD, name + '.glb'), name, G, { bones, rootRy: 180, wrapScale: it.scale ?? 1 });
  r.bounds.size = r.bounds.size.map(v => v * (it.scale ?? 1));
  return { r, raw: total, bones: bones.map(b => b.name), mats: G.map(g => g.mat.name) };
}

// ---------- 狗 ----------
/** 柴犬：頭轉正、減面、合成一種材質（只用頂點顏色，一隻狗畫一次） */
async function buildDog(name, it) {
  const s = await src(it.id), m = L.rebind(s, b => b.name === 'head' ? L.rotY(-17) : null), mid = -0.2; // 原點從骨盆移到身體中間
  for (const p of m.parts) for (let i = 0; i < p.n; i++) p.pos[i * 3 + 2] += mid;
  const bones = m.bones.map(b => ({ ...b, w: [b.w[0], b.w[1], b.w[2] + mid], t: b.parent < 0 ? [b.t[0], b.t[1], b.t[2] + mid] : b.t })), eye = m.parts.filter(p => p.src === 'gloss').flatMap(p => L.islands(p).info).filter(o => o.tris === 168).sort((a, b) => b.max[1] - a.max[1]).slice(0, 2).map(o => [0, 1, 2].map(c => (o.min[c] + o.max[c]) / 2));
  const smooth = k => (k = Math.max(0, Math.min(1, k)), k * k * (3 - 2 * k));
  const parts = m.parts.map(p => it.coat !== 'black' || p.src !== 'fur' ? p : paint(p, ([r, g, b], i) => {
    const k = smooth((r / Math.max(g, 0.001) - 1.35) / 0.45), q = [0, 1, 2].map(c => p.pos[i * 3 + c]), brow = Math.min(...eye.map(e => Math.hypot(q[0] - e[0] * 0.9, q[1] - e[1] - 0.026, (q[2] - e[2]) * 0.5))), t = smooth((0.017 - brow) / 0.007), v = 0.016 + 0.03 * r; // 越橘的地方越黑；眼睛上方各一個淺色眉點
    return [[v, 0.62], [v * 0.93, 0.36], [v * 0.92, 0.16]].map(([d, y], c) => { const a = [r, g, b][c] * (1 - k) + d * k; return a * (1 - t) + y * t; });
  }));
  const all = L.weld(L.merge(parts)), part = L.simplify(all, it.tris, 0.02), r = L.writeGLB(path.join(MOD, name + '.glb'), name, [{ part, mat: { name: 'fur', rough: 0.9 } }], { bones, rootRy: 180, wrapScale: it.scale });
  r.bounds.size = r.bounds.size.map(v => v * it.scale); return { r, raw: all.idx.length / 3, bones: bones.map(b => b.name) };
}

// ---------- 主程式 ----------
if (!only.length) { fs.rmSync(MOD, { recursive: true, force: true }); fs.rmSync(TEX, { recursive: true, force: true }); }
await common();
const IDX = path.join(OUT, 'models.json');
const old = fs.existsSync(IDX) ? JSON.parse(fs.readFileSync(IDX, 'utf8')).models : {};
const models = {};
for (const [name, it] of Object.entries(ITEMS)) {
  if (only.length && !only.includes(name)) { if (old[name]) models[name] = old[name]; continue; }
  const b = it.kind === 'dog' ? await buildDog(name, it) : it.id ? await buildPerson(name, it) : await buildStatic(name, it), s = b.r.bounds.size;
  models[name] = { file: `models/${name}.glb`, kind: it.kind, size: [s[0], s[1], s[2]].map(v => +v.toFixed(2)), note: it.note || '', tris: Math.round(b.r.tris), bytes: b.r.bytes, ...(it.jump != null && { jumpable: it.jump }), ...(b.bones && { bones: b.bones }), ...(it.tint && { tint: it.tint }), ...(it.meta || {}) };
  console.log(name.padEnd(20), `${Math.round(b.raw)} → ${Math.round(b.r.tris)} 面`, `${(b.r.bytes / 1024).toFixed(0)} KB`, models[name].size.join('×'), `材質 ${b.r.prims}`);
}
fs.writeFileSync(IDX, JSON.stringify({ note: '單位公尺、Y 朝上、正面朝 -Z、原點在底部中心。size＝[寬,高,深]。不需要 Draco／Meshopt 解碼器；貼圖在 tex/，由 GLB 自動載入。', compression: 'none (KHR_mesh_quantization)', models }, null, 1));
const kb = Object.values(models).reduce((a, m) => a + m.bytes, 0), tb = fs.readdirSync(TEX).reduce((a, f) => a + fs.statSync(path.join(TEX, f)).size, 0);
console.log(`共 ${Object.keys(models).length} 個，模型 ${(kb / 1048576).toFixed(2)} MB＋貼圖 ${(tb / 1048576).toFixed(2)} MB`);

// 來源對照表：只更新標記之間的表格
const DOC = path.join(ROOT, 'docs/模型來源.md'), A = '<!-- 表格開始（build.mjs 自動產生） -->', Z = '<!-- 表格結束 -->';
if (fs.existsSync(DOC)) {
  const ids = it => it.id ? [it.id] : [...new Set(it.from.map(f => f.id || f.person).filter(Boolean))];
  const rows = Object.entries(models).map(([n, m]) => `| ${n} | ${m.kind} | ${ids(ITEMS[n]).join('、')} | ${m.size.join('×')} | ${m.tris} | ${Math.round(m.bytes / 1024)} | ${m.note} |`);
  const t = fs.readFileSync(DOC, 'utf8'), a = t.indexOf(A), z = t.indexOf(Z);
  if (a >= 0 && z > a) fs.writeFileSync(DOC, t.slice(0, a + A.length) + '\n| 成品 | 種類 | 來源 id | 寬×高×深（公尺） | 面數 | KB | 說明 |\n|---|---|---|---|---|---|---|\n' + rows.join('\n') + '\n' + t.slice(z));
}

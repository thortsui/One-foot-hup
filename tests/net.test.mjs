// 多人連線：用假網路（延遲、忽快忽慢、掉封包）跑完整比賽，比對房主和訪客的結果
import test from 'node:test'; import assert from 'node:assert/strict';
import * as N from '../js/net.js'; import { Party, RULES, input } from '../js/party.js'; import { DOWN, STAND, HOP } from '../js/rules.js'; import { plan } from './bot.mjs'; import { cleanName, RULE } from '../js/config.js';
const w = ms => new Promise(r => setTimeout(r, ms)); let port = 0;
async function team(n, net = {}, seed = 4242, cfg) {
  const name = 'hup-' + process.pid + '-' + ++port, T = [], tr = i => { const t = N.localTransport({ ...net, name, seed: i + 1 }); T.push(t); return t; }, opt = i => ({ version: 't', transport: tr(i), store: null, rules: RULES, input, cfg });
  const h = await N.host(opt(0)), P = [new Party(h, { name: '房主', seed })]; for (let i = 1; i < n; i++) { const p = new Party(await N.join(h.code, opt(i)), { name: '同學' + i }); await p.hello(); P.push(p); }
  const pump = setInterval(() => { for (const p of P) if (!p.stopped) p.tick(); }, 8); return { P, T, h, opt, close: async () => { clearInterval(pump); for (const p of P.slice(1)) p.room.leave(); await w(80); h.leave(); await w(500); T.forEach(t => t.close()); } };
}
/** 讓一個人原地小跳，不要倒 */
const alive = (p, h = Math.PI) => { const s = p.own && p.own.st; if (s && s.k === STAND && p.own.n > 0 && p.own.n - s.n > 40) p.hop(p.own.n, h); };
const until = async (f, ms, each) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; each && each(); await w(10); } return !!f(); };

test('暱稱檢查', () => { assert.equal(cleanName('  小明\u0000\u202e\n '), '小明'); assert.equal([...cleanName('一二三四五六七八九十')].length, 8); assert.equal(cleanName('\u200b\u3164', 'x'), 'x'); assert.equal(cleanName(5, 'x'), 'x'); assert.equal(cleanName('<b>a</b>'), '<b>a</b>'); });
test('開房、加入、開始：種子、起點、時間一致', async () => {
  const T = await team(3, { delay: 60, jitter: 30, loss: .05 }), [h, a, b] = T.P; assert.equal(h.nameOf(2), '同學1'); h.start(); assert.ok(await until(() => a.phase === 'race' && b.phase === 'race', 2000)); await w(2500);
  for (const g of [a, b]) { assert.equal(g.track.seed, h.track.seed); assert.equal(g.track.start, h.track.start); assert.deepEqual(g.track.obs, h.track.obs); assert.ok(Math.abs(g.clock.ms - h.clock.ms) < 45, '時間差 ' + (g.clock.ms - h.clock.ms)); }
  assert.ok(await until(() => h.race.n > 20, 4000)); const p = a.own.n; assert.ok(a.hop(p - 20, 0)); const x = a.own.st; assert.ok(await until(() => h.race.players.get(2).hist.some(s => s.k === HOP && s.n === x.n), 1500), '房主收到'); await w(700);
  assert.ok(b.players.get(2).hist.some(s => s.k === HOP && s.n === x.n), '第三人也看到同一跳'); assert.equal(a.stat.fix, 0); assert.deepEqual([a.own.st.j, h.race.players.get(2).st.j, b.players.get(2).st.j, h.own.st.j], [1, 1, 1, 0], '跳的次數每人各算各的，三邊相同'); await T.close();
});
test('兩人相撞：都倒、只判一次、5 秒後起來', async () => {
  const T = await team(2, { delay: 50, jitter: 20, loss: .05 }), [h, a] = T.P; h.start(); assert.ok(await until(() => h.N > 95 && a.N > 95, 9000, () => { }));
  const A = h.race.players.get(1), B = h.race.players.get(2); assert.ok(h.hop(h.race.n, Math.PI / 2)); assert.ok(await until(() => B.st.k === DOWN && B.st.c === 'hit' && A.st.k === DOWN, 3000, () => alive(h, Math.PI / 2))); assert.equal(h.race.hits, 1); const n = A.st.n; assert.equal(B.st.n, n);
  assert.ok(await until(() => a.own.st.k === DOWN && a.own.st.c === 'hit' && a.own.st.n === n, 800), '訪客也看到自己倒'); assert.ok(await until(() => A.st.k === STAND, 6500)); assert.equal(A.st.n, n + RULE.down); assert.equal(h.race.hits, 1); await w(250); assert.equal(a.own.st.n, n + RULE.down); assert.ok(Math.hypot(A.st.x - B.st.x, A.st.d - B.st.d) > RULE.pair); await T.close();
});
test('不合理的位置、時間、亂送訊息都擋掉', async () => {
  const T = await team(2, { delay: 20 }), [h, a] = T.P; h.start(); assert.ok(await until(() => h.N > 30 && a.phase === 'race', 5000)); const B = h.race.players.get(2), S = B.st, send = o => a.room.send('hop', { q: ++a.q, n: h.race.n - 2, p: h.race.n - 20, h: 0, x: S.x, d: S.d, ...o });
  send({ d: S.d + 5 }); await w(120); assert.equal(B.st.k, STAND); send({ n: h.race.n + 500 }); await w(120); assert.equal(B.st.k, STAND); assert.ok(a.stat.fix >= 2); const bad = h.room.stats.bad; send({ h: 'x' }); a.room.send('go', {}); a.room.send('hop', { q: 1 }); await w(120); assert.ok(h.room.stats.bad >= bad + 3); assert.equal(h.phase, 'race'); await T.close();
});
test('中途加入等下一局、離開、房主暫停、重新連線、房主離開', async () => {
  const T = await team(3, { delay: 30 }, 77, { quiet: 700, ping: 200, redial: 200 }), [h, a, b] = T.P; h.start(); assert.ok(await until(() => h.N > 10 && b.N > 10, 6000)); for (let i = 0; i < 3; i++) { assert.ok(await until(() => a.own.canHop(a.own.n), 2000)); assert.ok(a.hop(a.own.n, i % 2 ? 0 : Math.PI)); } assert.ok(await until(() => h.race.players.get(2).st.j === 3 && h.race.players.get(2).st.k === STAND, 2500)); const c = new Party(await N.join(h.room.code, T.opt(9)), { name: '晚到' }); await c.hello(); assert.equal(c.phase, 'race'); assert.equal(c.own, null, '沒有參加這一局'); assert.equal(c.players.size, 3); T.P.push(c);
  b.room.leave(); assert.ok(await until(() => h.race.players.get(3).gone, 800)); assert.ok(await until(() => a.players.get(3).gone, 800));
  h.room.hide(); await w(150); const n = h.race.n, m = a.clock.ms; await w(500); assert.ok(h.race.n - n <= 1, '暫停時比賽停住'); assert.equal(a.clock.ms, m); assert.equal(a.room.state, 'paused'); h.room.show(); assert.ok(await until(() => a.room.state === 'open', 1000)); await w(500); assert.ok(Math.abs(a.clock.ms - h.clock.ms) < 45);
  T.T[1].down = true; assert.ok(await until(() => a.room.state === 'paused' && !h.room.players.get(2).on, 3000), '訪客斷線'); await w(500); T.T[1].down = false; assert.ok(await until(() => a.room.state === 'open' && h.room.players.get(2).on, 6000), '接回來'); await w(400); assert.equal(a.me, 2); assert.equal(a.phase, 'race'); assert.ok(Math.abs(a.clock.ms - h.clock.ms) < 60); assert.equal(a.own.st.j, 3, '重新連線後跳的次數接回來'); assert.equal(a.own.at(h.race.n - 30).n, h.race.players.get(2).at(h.race.n - 30).n);
  let why = ''; a.room.on('end', x => why = x); h.room.leave(); assert.ok(await until(() => why === 'host-left', 1500)); await T.close();
});
test('整場比賽：三人在延遲和掉封包下跑完，兩邊名次相同，再來一局', { timeout: 200000 }, async () => {
  const T = await team(3, { delay: 70, jitter: 40, loss: .08 }, 31337), [h, a, b] = T.P; h.start(); assert.ok(await until(() => h.N > 0 && a.phase === 'race' && b.phase === 'race', 6000));
  // 直接把三個人放到終點前，跑最後一段
  const G = h.track.goal; for (const p of T.P) for (const [id, P] of p.players) { const s = { k: STAND, n: 0, x: (id - 2) * 1.6, d: G - 1.6 - (id === 3 ? 5 : id), im: 90 }; P.hist = [s]; }
  const next = new Map(), drive = p => { if (p.phase !== 'race' || !p.own || p.own.st.k !== STAND || p.own.fin != null || p.own.n < 1) return; let m = next.get(p); if (!m || m.st !== p.own.st) { m = { st: p.own.st, m: { at: p.own.n + 22, c: .3, h: 0 } }; next.set(p, m); } if (p.own.n >= m.m.at) p.hop(p.own.n - 18, 0); };
  assert.ok(await until(() => h.race.players.get(2).fin != null && h.race.players.get(1).fin != null, 20000, () => { drive(h); drive(a); if (b.own.far < 96) drive(b); else alive(b, Math.PI); })); const f = h.race.first; assert.ok(await until(() => h.phase === 'done', 34000, () => alive(b, b.own.far > 97 ? Math.PI : Math.PI))); assert.ok(h.race.n - f >= RULE.last && h.race.n - f < RULE.last + 5, '第一名後 30 秒結束'); assert.ok(await until(() => a.phase === 'done' && b.phase === 'done', 1500));
  const ids = l => l.map(r => r.id); assert.deepEqual(ids(a.table), ids(h.table)); assert.deepEqual(a.table, b.table); assert.equal(h.table[2].id, 3); assert.equal(h.table[2].fin, null); assert.ok(h.table[2].far > 90); assert.equal(a.stat.drift + b.stat.drift, 0, '沒有對不上'); const s0 = h.track.seed; h.o.seed = undefined; h.start(); assert.ok(await until(() => a.phase === 'race' && a.track.seed === h.track.seed, 1500)); assert.notEqual(h.track.seed, s0); assert.equal(a.players.size, 3); await T.close();
});
test('柴犬：延遲、忽快忽慢、掉封包，三台對「誰、在第幾步被咬」都一致', async () => {
  let bites = 0; for (const seed of [11, 222, 3333]) {
    const T = await team(3, { delay: 80, jitter: 40, loss: .08 }, seed), [h, a, b] = T.P; h.start(); assert.ok(await until(() => h.N > 0 && a.phase === 'race' && b.phase === 'race', 6000)); assert.deepEqual(a.track.dogs, h.track.dogs); assert.deepEqual(b.track.dogs, h.track.dogs);
    const o = h.track.dogs[0], q = h.track.dogAt(o.i, 0); for (const p of T.P) for (const [id, P] of p.players) P.hist = [{ k: STAND, n: 0, x: [-1.9, 0, 1.9][id - 1], d: q.d - 1.4 + id * .3, im: 60, j: 0 }]; // 三個人都放到狗旁邊原地小跳
    const got = T.P.map(() => new Map()), look = () => T.P.forEach((p, i) => { for (const [id, P] of p.players) for (const s of P.hist) if (s.k === DOWN && s.c === 'dog') got[i].set(id + '.' + s.n, s.w); }); await until(() => h.N > 60 * 9, 12000, () => { T.P.forEach((p, i) => alive(p, i % 2 ? 0 : Math.PI)); look(); }); await w(700); look();
    const own = (i, id) => [...got[i]].filter(([k]) => k.startsWith(id + '.') && +k.split('.')[1] < 60 * 8).sort(); for (const [i, id] of [[1, 2], [2, 3]]) { assert.deepEqual(own(i, id), own(0, id), `種子 ${seed} 玩家 ${id}`); bites += own(0, id).length; } for (const id of [1, 2, 3]) assert.deepEqual(own(1, id), own(2, id), '兩位訪客看到的一樣'); bites += own(0, 1).length; assert.equal(a.stat.drift + b.stat.drift, 0, '沒有對不上'); await T.close();
  } assert.ok(bites >= 4, '有咬到 ' + bites + ' 次');
});

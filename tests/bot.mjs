// 模擬玩家：用「之後幾跳都不會倒」的搜尋來玩，用來證明賽道走得完，也給瀏覽器測試用
import { STAND, HOP, DOWN, hopOf, tipOf } from '../js/rules.js';
import { RULE, MAP } from '../js/config.js';
const ANG = [0, .3, -.3, .65, -.65, 1.05, -1.05, 1.57, -1.57, Math.PI], CH = [0, .3, .6, .85, 1];
/** 從 st（站著）在第 n 步按下，試所有方向和蓄力 */
export function moves(w, st, n, ang = ANG, ch = CH, margin = 0) {
  const o = []; for (const c of ch) { const at = Math.max(n, st.n + RULE.land) + Math.round(c * RULE.charge) + margin; if (at >= st.n + tipOf(st.j)) continue; let a = st, dead = false; for (let s = n + 1; s <= at; s++) { const b = w.next(a, s); if (b !== a) { dead = true; break; } } if (dead) continue;
    for (const h of ang) { let q = { k: HOP, n: at, x: st.x, d: st.d, h, c, ...hopOf(c), im: st.im, j: (st.j || 0) + 1 }, s = at; while (q.k === HOP) { const b = w.next(q, ++s); if (b !== q) { q = b; break; } } if (q.k === STAND) o.push({ h, c, at, st: q, n: q.n }); } } return o;
}
/** 光束搜尋：回傳下一跳 {h,c,at}；找不到回傳 null */
export function plan(w, st, n, { depth = w.t.roads.some(r => st.d > r.a - 6 && st.d < r.b) ? 12 : 6, beam = 16, margin = 0, goal = w.t.goal, ch }  = {}) {
  let L = [{ st, n, first: null }], best = null; for (let i = 0; i < depth; i++) {
    const N = []; for (const e of L) for (const m of moves(w, e.st, e.n, ANG, ch || (i ? [0, .6, 1] : CH), margin)) { const f = e.first || m; if (m.st.d >= goal) return f; N.push({ st: m.st, n: m.n, first: f, v: m.st.d - m.n * .012 - Math.abs(m.st.x) * .12 }); } if (!N.length) return best;
    N.sort((a, b) => b.v - a.v); const seen = new Set(), bin = new Map(); L = []; for (const e of N) { const k = Math.round(e.st.x * 2) + ',' + Math.round(e.st.d * 2) + ',' + Math.round(e.n / 30); const j = Math.round(e.st.d / 1.5); if (seen.has(k) || (bin.get(j) || 0) >= 3) continue; seen.add(k); bin.set(j, (bin.get(j) || 0) + 1); L.push(e); if (L.length >= beam) break; } best = L[0].first;
  } return best;
}
/** 一路玩到終點。回傳 {win, steps, falls, hops} */
export function play(w, P, { max = 60 * 400, depth, beam, ch } = {}) {
  let hops = 0, wait = 0; while (P.fin == null && P.n < max) { if (P.st.k !== STAND) { if (P.st.k === DOWN) return { win: false, why: P.st.c, at: P.far, n: P.n, hops }; P.advance(P.n + 1); continue; } const m = plan(w, P.st, P.n, { depth, beam, ch }); if (!m) { wait++; P.advance(P.n + 1); continue; } const p = m.at - Math.round(m.c * RULE.charge); P.advance(m.at); if (!P.hop(m.at, p, m.h)) return { win: false, why: 'hop', at: P.far, n: P.n, hops }; hops++; }
  return { win: P.fin != null, n: P.n, hops, wait, at: P.far, why: 'max' };
}

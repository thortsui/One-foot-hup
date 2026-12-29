// 介面小工具與比賽中的資訊。外部來的文字（暱稱、房號）一律用 textContent
import { MAP, COLORS, RULE as R } from './config.js';
import { ROADS } from './track.js';
import { tipOf } from './rules.js';
const DIAL = 68 / R.tip; // 平衡表：站一步，指針往左幾度。紅區從「真的會倒」的角度開始，所以跳越多次紅區越大
export const $ = id => document.getElementById(id);
export function el(tag, o = {}, ...kids) { const e = document.createElement(tag); for (const k in o) { if (k === 'class') e.className = o[k]; else if (k === 'on') e.addEventListener('click', o[k]); else if (k === 'style') Object.assign(e.style, o[k]); else e[k] = o[k]; } e.append(...kids.flat().filter(x => x != null && x !== false && x !== '')); return e; }
export const btn = (text, on, cls = '') => el('button', { class: 'btn ' + cls, textContent: text, on, type: 'button' });
export const p = (text, cls = '') => el('p', { textContent: text, class: cls }), h2 = t => el('h2', { textContent: t });
const panel = $('panel');
/** 打開面板。title：顯示遊戲名稱（開始畫面用） */
export function show(kids, { title = false, mid = true } = {}) { const t = title && el('h1', {}, '單腳', el('em', { textContent: '跳' }), el('br'), '過街'); panel.className = mid ? 'mid' : ''; panel.replaceChildren(...[t, el('div', { class: 'card' }, kids)].filter(Boolean)); panel.hidden = false; panel.scrollTop = 0; }
export function hide() { panel.hidden = true; panel.replaceChildren(); }
export const open = () => !panel.hidden;
let toastT = 0; export function toast(text, s = 2.2) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastT); if (s) toastT = setTimeout(() => t.classList.remove('on'), s * 1000); }
export const clock = s => s < 60 ? s.toFixed(1) : Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0');
export const ICON = { on: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>', off: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9.5 5 5m0-5-5 5"/></svg>', pause: '<svg viewBox="0 0 24 24"><path d="M8.5 5.5v13M15.5 5.5v13"/></svg>', menu: '<svg viewBox="0 0 24 24"><path d="M5 7h14M5 12h14M5 17h14"/></svg>' };

export class Hud {
  constructor() { this.old = {}; this.dots = new Map(); }
  text(id, v) { if (this.old[id] !== v) { this.old[id] = v; $(id).textContent = v; } }
  start(S, me) {
    const t = S.track; $('marks').replaceChildren(...ROADS.filter(r => r.b > t.start && r.a < t.goal).map(r => el('i', { style: { left: (r.a - t.start) / MAP.race * 100 + '%', width: (r.b - r.a) / MAP.race * 100 + '%' } }))); this.dots.clear(); $('dots').replaceChildren(...[...S.players.keys()].map(id => { const d = el('i', { class: id === me ? 'me' : '' }); d.style.background = COLORS[id]; this.dots.set(id, d); return d; })); $('hud').hidden = false; $('toast').classList.remove('on'); this.sig = null; $('fill').hidden = S.multi; $('nums').className = S.multi ? 'race' : '';
  }
  /** 每一格更新。回傳號誌狀態給音效用 */
  frame(S, who, hold, charge, lean, place) {
    const P = S.players.get(who), t = S.N / R.hz; if (!P) return null; const D = P.fin != null ? MAP.race : P.dist(Math.max(0, S.viewTime(who))); this.text('dist', String(Math.floor(D))); this.text('clock', S.first != null && S.multi && S.phase === 'race' ? `剩 ${Math.max(0, Math.ceil((S.first + R.last - S.N) / R.hz))} 秒` : clock(Math.max(0, P.fin != null ? P.fin / R.hz : t))); $('fill').style.width = D / MAP.race * 100 + '%'; for (const [id, d] of this.dots) { const Q = S.players.get(id); d.hidden = !Q || Q.gone; if (Q) d.style.left = (Q.fin != null ? 100 : Q.dist(Math.max(0, S.viewTime(id))) / MAP.race * 100) + '%'; } $('place').hidden = !place; if (place) this.text('place', `第 ${place} 名`);
    const d = S.track.start + D, r = ROADS.find(r => d > r.a - 15 && d < r.b - .3), g = r && S.N > -30 && S.phase === 'race' ? S.track.signal(Math.max(0, t)) : null, e = $('signal'); e.hidden = !g; if (g) { const c = g.walk ? g.flash ? 'soon' : 'go' : 'no'; if (this.sig !== c) { this.sig = c; e.className = c; } const n = Math.ceil(g.left); this.text2(e.lastElementChild, c === 'no' ? `紅燈，等 ${n} 秒` : c === 'go' ? `綠燈 ${n} 秒` : `快變紅燈 ${n}`); }
    $('ring').style.strokeDashoffset = 339.3 * (1 - charge); $('jump').classList.toggle('full', charge >= 1); const tip = tipOf(P.st.j), a = tip * DIAL; $('needle').style.transform = `rotate(${-lean * a}deg)`; if (this.red !== a) { this.red = a; const k = a * Math.PI / 180; $('red').setAttribute('d', `M10 52A40 40 0 0 1 ${(50 - 40 * Math.sin(k)).toFixed(2)} ${(52 - 40 * Math.cos(k)).toFixed(2)}`); } const k = Math.max(0, (lean - .55) / .45); $('danger').style.opacity = k * .95; $('warn').hidden = lean < .72; return g;
  }
  text2(e, v) { if (e.textContent !== v) e.textContent = v; }
  stop() { $('hud').hidden = true; $('pad').hidden = true; $('warn').hidden = true; $('danger').style.opacity = 0; $('count').hidden = true; }
  count(N) { const c = $('count'), v = N < 0 && N > -181 ? String(Math.ceil(-N / 60)) : N >= 0 && N < 40 ? '跳！' : ''; if (this.cnt === v) return null; this.cnt = v; c.hidden = !v; c.textContent = v; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); return v; }
}

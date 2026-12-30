// 進入點：載入、開始畫面、單人流程、每一格的更新。多人的畫面在 lobby.js（按下多人才下載）
import { VER, RULE as R, MAP } from './config.js';
import { loadAll } from './assets.js';
import { Scene } from './scene.js';
import { Solo } from './session.js';
import { Input } from './input.js';
import { sfx, wake, sleep, mute, isMuted, ambience, probe } from './audio.js';
import { $, el, btn, p, h2, show, hide, open, toast, clock, ICON, Hud } from './ui.js';
import { STAND, HOP, DOWN, leanOf, chargeOf, rank } from './rules.js';

const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const BEST = 'hupBest' + MAP.race; // 距離不同，紀錄分開記
const WHY = { tip: '站太久，往左倒了', trip: '絆到東西了', slip: '踩到積水滑倒了', ped: '撞到路人了', car: '被車撞飛了', hit: '和別人撞在一起了', dog: '被柴犬咬到了' };
const TIP = { tip: '跳一下才會回正。跳越多次，紅區越大，越快倒。', trip: '小箱子要蓄滿一點才跳得過，疊高的東西只能繞。', slip: '亮亮的藍色積水不要踩，可以從上面跳過去。', ped: '路人會一直走，看好方向再跳。', car: '等綠燈再過馬路，也要小心右轉的車。', dog: '聽到狗叫就快跳開，牽繩拉不到的地方最安全。' };
const $v = $('view'), hud = new Hud(); let view, S = null, hold = null, buf = null, idle = true, shown = false, wob = 0, tired = false, lock = null, lobby = null, sigOld = null, full = false, tries = 0;

/* ---------- 操作 ---------- */
const input = new Input({
  down() { wake(); if (!S || idle || !S.own || S.own.fin != null) return; hold = { p: Math.floor(S.N), h: input.dir }; buf = null; full = false; },
  up() { if (!hold) return; const P = S.own, h = input.dir, p = hold.p; hold = null; S.charge(-1, 0); if (!P || S.phase !== 'race') return; if (P.st.k === STAND && P.canHop(P.n)) jump(p, h); else if ((P.st.k === HOP && P.st.n + P.st.T - P.n < 16) || P.st.k === STAND) buf = { p, h, until: P.n + 30 }; }, // 快落地時就按了：落地馬上跳
  cancel() { hold = null; buf = null; if (S) S.charge(-1, 0); },
});
function jump(p, h) { const P = S.own; if (S.hop(p, h)) { sfx.jump(P.st.c); return true; } return false; }

/* ---------- 開始畫面 ---------- */
function menu() {
  if (S && S.leave) S.leave(); idle = true; hud.stop(); input.enable(false); $('stop').hidden = true; $('corner').hidden = false; unlock(); demo(); const b = store.get(BEST) || {};
  show([el('div', { class: 'how' }, el('div', {}, el('b', { textContent: '左手推方向' }), '沒推就往前跳'), el('div', {}, el('b', { textContent: '右手按跳' }), '按越久跳越遠'), el('div', {}, el('b', { textContent: '站著會往左倒' }), '跳越多次，倒得越快'), el('div', {}, el('b', { textContent: `跳滿 ${MAP.race} 公尺` }), '別踩積水、別撞路人')), btn('開始遊戲', () => { wake(); sfx.tap(); solo(true); }, 'main'), btn('和朋友連線', () => { wake(); sfx.tap(); multi(); }), (b.time || b.far) && p(b.time ? `最佳時間 ${clock(b.time)}${b.time < 60 ? ' 秒' : ''}` : `最遠跳了 ${Math.floor(b.far)} 公尺`, 'dim')], { title: true, mid: false });
}
/** 開始畫面後面的街景 */
function demo() { S = new Solo().start(R.count, 20261229); S.clock.set(-500); S.clock.hold(); view.load(S.track, [1], 1, () => ''); hold = null; }

/* ---------- 單人 ---------- */
function solo(first) { S = new Solo().start(first ? R.count : 80); begin(); tries++; }
function begin() { view.load(S.track, [...S.players.keys()], S.me, id => S.multi ? S.nameOf(id) : ''); idle = false; shown = false; hold = buf = null; tired = false; hud.cnt = null; hud.start(S, S.me); hide(); $('pad').hidden = !S.own; input.enable(!!S.own); $('stop').hidden = false; $('stop').innerHTML = S.multi ? ICON.menu : ICON.pause; $('stop').setAttribute('aria-label', S.multi ? '選單' : '暫停'); wakeLock(); view.adaptOn = true; }
function pause() { if (!S || S.multi || idle || S.phase !== 'race' || open()) return; S.pause(); input.enable(false); show([h2('暫停'), btn('繼續', resume, 'main'), btn('重新開始', () => solo(false)), btn('回開始畫面', menu, 'text')]); }
function resume() { hide(); S.resume(); input.enable(true); last = 0; }
function failed() {
  const P = S.own, f = P.far, b = store.get(BEST) || {}, best = f > (b.far || 0); if (best) store.set(BEST, { ...b, far: f }); input.enable(false); sfx.lose(); hud.stop();
  show([h2(WHY[P.st.c]), el('div', { class: 'big' }, f.toFixed(1), el('small', { textContent: ` / ${MAP.race} 公尺` })), best ? p('最遠新紀錄！', 'new') : p(`最遠紀錄 ${(b.far || 0).toFixed(1)} 公尺`, 'dim'), p(TIP[P.st.c], 'dim'), btn('再來一次', () => solo(false), 'main'), btn('回開始畫面', menu, 'text')], { mid: false });
}
function won() {
  const t = S.own.fin / R.hz, b = store.get(BEST) || {}, best = !b.time || t < b.time; store.set(BEST, { far: MAP.race, time: best ? t : b.time }); input.enable(false); hud.stop();
  show([h2('成功過街！'), el('div', { class: 'big' }, clock(t), el('small', { textContent: t < 60 ? ' 秒' : '' })), best ? p('最佳時間新紀錄！', 'new') : p(`最佳時間 ${clock(b.time)}${b.time < 60 ? ' 秒' : ''}`, 'dim'), btn('再跳一次', () => solo(false), 'main'), btn('回開始畫面', menu, 'text')], { mid: false });
}

/* ---------- 多人 ---------- */
async function multi(code) {
  if (!lobby) { show([h2('和朋友連線'), p('準備中…')]); try { lobby = (await import('./lobby.js')).createLobby({ begin(s) { S = s; begin(); if (!s.own) toast('比賽進行中，下一局就能加入', 5); }, menu, stopHud() { idle = true; input.enable(false); hud.stop(); $('stop').hidden = true; }, freeze(v) { hold = buf = null; if (v) input.enable(false); else if (!idle) input.enable(!!(S && S.own)); }, drop(id) { view.remove(id); }, wait() { idle = true; hud.stop(); input.enable(false); $('stop').hidden = true; demo(); }, wakeLock, store }); } catch (e) { console.warn(e); show([h2('連不上'), p('連線程式下載失敗，請確認網路。'), btn('再試一次', () => multi(code), 'main'), btn('返回', menu, 'text')]); return; } }
  lobby.open(code);
}

/* ---------- 每一格 ---------- */
let last = 0, prevMs = 0; const lagLog = [];
function frame(now) {
  requestAnimationFrame(frame); if (document.hidden) return; const dt = Math.min(.05, last ? (now - last) / 1000 : .016); if (last) { const ms = now - last; if (view.adaptOn && ms < 200) view.adapt(ms); lagLog.push(ms); if (lagLog.length > 300) lagLog.shift(); } last = now; if (!S || !S.track) return;
  if (!idle || S.multi) S.tick(); const P = S.own;
  if (!idle && P) {
    if (hold) { hold.h = input.dir; if (P.st.k === DOWN || P.fin != null) { hold = null; S.charge(-1, 0); } else S.charge(hold.p, hold.h); } if (buf) { if (P.canHop(P.n)) { const b = buf; buf = null; jump(P.n, b.h); } else if (P.n > buf.until || P.st.k === DOWN) buf = null; }
  }
  const lead = P ? null : (rank([...S.players.values()])[0] || {}).id, ev = view.frame({ session: S, hold: hold && S.N > 0 ? hold : null, idle, watch: lead, lift: open() && !$('panel').classList.contains('mid') ? idle ? innerHeight < 720 ? .13 : .085 : innerHeight > innerWidth ? .17 : .1 : 0 }, dt); if (idle) return;
  for (const e of ev) { const mine = e.id === S.me, v = mine ? 1 : .35; if (e.st.k === HOP && !mine) sfx.jump(e.st.c, .3); if (e.was && e.st.k === STAND) e.was.k === HOP ? sfx.land(e.was.c, v) : mine && sfx.up(); if (e.st.k === DOWN) { const c = e.st.c; c === 'car' ? (sfx.crash(v), sfx.horn(v * .8)) : c === 'slip' ? sfx.slip(v) : sfx.fall(v); if (c === 'dog') sfx.bite(v); if (mine) { view.shake = c === 'car' ? .35 : .14; try { navigator.vibrate && navigator.userActivation?.hasBeenActive && navigator.vibrate(c === 'car' ? [80, 40, 120] : 60); } catch { } if (S.multi) toast(WHY[c] + '，5 秒後起來', 3); } } }
  for (const b of view.barks) sfx.bark(b.mine ? 1 : .35);
  const c = hud.count(S.N); if (c) sfx.count(c === '跳！'); const lean = P && P.fin == null && S.N > 0 ? leanOf(P.st, S.N) : 0, ch = hold && P && P.st.k === STAND ? chargeOf(P.st, hold.p, S.N) : 0; if (ch >= 1 && !full) { full = true; sfx.full(); } if (ch < 1) full = false;
  if (P && !tired && P.fin == null && P.st.k === STAND && P.st.j >= R.tire * .75) { tired = true; toast(`跳了 ${P.st.j} 次，紅區變大，更快倒！`, 3); }
  if (lean > .5 && now - wob > 330 - lean * 200) { wob = now; sfx.wobble(lean); } const place = S.multi && P ? rank([...S.players.values()]).findIndex(q => q.id === S.me) + 1 : 0, g = hud.frame(S, P ? S.me : lead, hold, ch, lean, place); if (g && P) { const k = g.walk ? 1 : 0, near = Math.floor(g.left); if (sigOld !== k + '.' + near) { sigOld = k + '.' + near; if (g.walk) sfx.walk(); } }
  { const w = P || S.players.get(lead); if (w) { const d = w.pos(w.n ?? S.N).d; let gap = 99; for (const r of S.track.roads) gap = Math.min(gap, d < r.a ? r.a - d : d > r.b ? d - r.b : 0); ambience(Math.max(0, 1 - gap / 12)); } }
  if (P) for (const r of S.track.roads) if (P.pos(P.n).d > r.a - .2 && P.pos(P.n).d < r.b) for (const q of S.track.carsAt(r, S.N / R.hz)) { const x = P.pos(P.n), toward = Math.sin(q.h) * (x.x - q.x); if (Math.abs(q.d - x.d) < 1.6 && toward > 2 && toward < 13 && q.v > 2 && now - (honk.get(q.id) || -9e9) > 4000) { honk.set(q.id, now); sfx.horn(.8); } }
  if (!S.multi && !shown && S.phase !== 'race') { const since = S.N - (S.phase === 'win' ? P.fin : P.st.n); if (S.phase === 'win' && !won.rang) { won.rang = true; sfx.win(); } if (since > (S.phase === 'win' ? 100 : P.st.c === 'car' ? 95 : 62)) { shown = true; won.rang = false; S.phase === 'win' ? won() : failed(); } }
}
const honk = new Map();

/* ---------- 雜事 ---------- */
async function wakeLock() { try { if (!lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch { } } function unlock() { try { lock && lock.release(); } catch { } lock = null; }
const size = () => { const w = innerWidth, h = innerHeight; if (w && h) view.resize(w, h); }; const drawMute = () => { $('mute').innerHTML = isMuted() ? ICON.off : ICON.on; $('mute').setAttribute('aria-label', isMuted() ? '打開聲音' : '關閉聲音'); };
$('mute').addEventListener('click', () => { wake(); mute(!isMuted()); drawMute(); if (!isMuted()) sfx.tap(); }); $('stop').addEventListener('click', () => S && S.multi ? lobby.menu() : open() ? resume() : pause());
document.addEventListener('visibilitychange', () => { if (document.hidden) { sleep(); pause(); } else { last = 0; if (probe().C) wake(); if (S && !idle) { wake(); wakeLock(); } } }); for (const t of ['pointerdown', 'touchend']) addEventListener(t, wake, { passive: true, capture: true }); addEventListener('keydown', e => { if (e.code === 'Escape' && S && !idle && !$('stop').hidden) $('stop').click(); });

async function boot() {
  drawMute(); try { view = new Scene($v); } catch (e) { console.error(e); $('note').textContent = '這個瀏覽器不支援 3D 畫面，請更新瀏覽器，或換 Chrome、Safari 再試。'; return; }
  $v.addEventListener('webglcontextlost', e => { e.preventDefault(); $('load').classList.remove('off'); $('note').textContent = '畫面中斷了，請重新整理網頁。'; });
  try { await loadAll(k => { $('bar').style.width = Math.round(k * 100) + '%'; }); view.build(); size(); addEventListener('resize', size); addEventListener('orientationchange', () => setTimeout(size, 200)); menu(); view.r.compile(view.s, view.cam); } catch (e) { console.error(e); $('note').textContent = '載入失敗，請重新整理網頁再試一次。'; return; }
  requestAnimationFrame(frame); requestAnimationFrame(() => requestAnimationFrame(() => $('load').classList.add('off'))); const code = /^\d{6}$/.exec(new URLSearchParams(location.search).get('room') || ''); let back = false; try { const o = JSON.parse(sessionStorage.getItem('hupRoom')); back = o && Date.now() - o.at < 60000; } catch { } if (code || back) multi(code ? code[0] : null);
}
window.hup = { get S() { return S; }, get view() { return view; }, get hold() { return hold; }, get lobby() { return lobby; }, input, lagLog, VER, audio: probe, solo, setSession(s) { S = s; begin(); } }; // 測試用
boot();

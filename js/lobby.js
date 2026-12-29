// 多人的畫面：暱稱、開房、加入、等待室、排名表、斷線等待。按下「和朋友連線」才下載
import * as N from './net.js';
import { Party, RULES, input } from './party.js';
import { drawQR } from './qr.js';
import { VER, COLORS, RULE as R, MAP, cleanName } from './config.js';
import { el, btn, p, h2, show, hide, open, toast, clock } from './ui.js';

export function createLobby(K) {
  const test = window.NETTEST, transport = test ? N.localTransport(test) : undefined; let room = null, P = null, busy = false, redraw = null, timer = 0, qr = null; // NETTEST：測試用的假網路
  const url = q => { try { history.replaceState(null, '', location.pathname + q); } catch { } }, saved = () => cleanName(K.store.get('hupName') || ''), opt = o => ({ version: VER, transport, rules: RULES, input, ...(window.NETCFG ? { cfg: window.NETCFG } : {}), ...o });
  const paint = (kids, o) => { clearInterval(timer); show(kids, o); }, sure = (text, ask, f, cls = 'text') => { let k = 0; const b = btn(text, () => { if (k) return f(); k = 1; b.textContent = ask; setTimeout(() => { k = 0; b.textContent = text; }, 3000); }, cls); return b; };
  const home = () => { redraw = null; url(''); if (room && room.state !== 'closed') room.leave(); room = P = null; K.menu(); };

  /* ---------- 開房、加入 ---------- */
  function first(code = '', note = '') {
    redraw = null; const name = el('input', { type: 'text', maxLength: 16, value: saved(), placeholder: '沒填就叫「玩家 2」', autocomplete: 'off', enterKeyHint: 'done' }), keep = () => { const v = cleanName(name.value); name.value = v; K.store.set('hupName', v); return v; }, trim = () => { const c = [...name.value]; if (c.length > 8) name.value = c.slice(0, 8).join(''); }; name.addEventListener('input', e => { if (!e.isComposing) trim(); }); name.addEventListener('compositionend', trim); name.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) name.blur(); });
    const num = el('input', { class: 'code', type: 'text', inputMode: 'numeric', maxLength: 6, placeholder: '房號', value: code || '', autocomplete: 'off' }), go = btn('加入', () => join(num.value, keep()), code ? 'main' : ''); num.setAttribute('aria-label', '6 位數房號'); const chk = () => { num.value = num.value.replace(/\D/g, '').slice(0, 6); go.disabled = num.value.length < 6; }; num.addEventListener('input', chk); num.addEventListener('keydown', e => { if (e.key === 'Enter' && !go.disabled) go.click(); }); chk();
    paint([h2('和朋友連線'), note && p(note), el('label', {}, '你的暱稱（最多 8 個字）', name), code ? null : btn('開房間', () => make(false, keep()), 'main'), el('div', { class: 'join' }, num, go), code ? btn('改成自己開房間', () => { url(''); first(); }) : p('最多 6 人。開房的人請不要切到別的 App。', 'dim'), btn('返回', home, 'text')]);
  }
  const fail = (e, again) => { const w = N.WHY[e && e.code]; if (!w) console.warn(e); redraw = null; paint([h2('連不上'), p(w || '連線失敗，請再試一次'), e && e.code === 'unreachable' && p('學校、公司、飯店的 Wi-Fi 常常會擋住連線。', 'dim'), btn('再試一次', again, 'main'), btn('返回', () => { url(''); first(); }, 'text')]); };
  async function make(resume, name) { if (busy) return; busy = true; redraw = null; paint([h2('和朋友連線'), p(resume ? '正在回到剛才的房間…' : '正在開房間…')]); try { room = await N.host(opt({ resume })); } catch (e) { busy = false; return fail(e, () => make(resume, name)); } busy = false; url(''); link(name); wait(); }
  async function join(code, name) { if (busy) return; if (!N.okCode(code)) return first('', N.WHY.code); busy = true; redraw = null; paint([h2('和朋友連線'), p(`正在加入房間 ${code}…`)]); url('?room=' + code); try { room = await N.join(code, opt()); } catch (e) { busy = false; return fail(e, () => join(code, name)); } busy = false; if (room.state === 'closed') return; link(name); if (room.state === 'paused') paused(Math.max(0, (room.until || 0) - Date.now())); else { await P.hello(); if (P && P.phase === 'lobby') wait(); } }
  function link(name) {
    P = new Party(room, { name, seed: window.HUPSEED }); const me = P, mine = f => (...a) => { if (P === me) f(...a); }; P.on('list', mine(() => redraw && redraw())); P.on('go', mine(() => { redraw = null; clearInterval(timer); K.begin(P); })); P.on('back', mine(() => { })); P.on('lobby', mine(() => { K.wait(); wait(); })); P.on('over', mine(over));
    const say = t => mine(q => { if (!redraw && P.phase === 'race') toast(P.nameOf(q.id) + t); }); let nm = new Map(); room.on('leave', mine(q => { K.drop(q.id); if (P.phase === 'race') toast((nm.get(q.id) || '玩家 ' + q.id) + ' 離開了'); })); P.on('list', () => { nm = new Map([...me.room.players.keys()].map(i => [i, P ? P.nameOf(i) : ''])); }); room.on('away', say(' 斷線了')); room.on('back', say(' 回來了')); room.on('signal', v => { room.cut = !v; redraw && redraw(); });
    room.on('pause', mine(({ left }) => paused(left))); room.on('resume', mine(() => { clearInterval(timer); K.freeze(false); if (P.phase === 'lobby') wait(); else if (P.phase === 'done') over(); else hide(); })); room.on('end', mine(ended));
  }

  /* ---------- 等待室 ---------- */
  function people(kick) { return el('ul', { class: 'list' }, [...room.players.values()].sort((a, b) => a.id - b.id).map(q => { const dot = el('i'); dot.style.background = COLORS[q.id]; return el('li', { class: (q.id === room.id ? 'me ' : '') + (q.on ? '' : 'off') }, dot, el('span', { textContent: P.nameOf(q.id) }), el('small', { textContent: !q.on ? '斷線中' : q.id === room.id ? '你' : q.id === 1 ? '房主' : '' }), kick && q.id !== 1 && sure('請離開', '確定？', () => room.kick(q.id), 'k')); })); }
  function wait() {
    redraw = wait; if (!room.isHost) return paint([h2('等待室'), p('已加入房間 ' + room.code), people(), p('等房主按「開始比賽」…', 'dim'), btn('離開', home, 'text')]); const n = room.players.size;
    if (!qr || qr.code !== room.code) { qr = { code: room.code, c: el('canvas', { class: 'qr' }) }; qr.c.setAttribute('aria-label', '加入房間的 QR Code'); drawQR(qr.c, N.linkFor(room.code), { size: 480, dark: '#1d2b3a' }); }
    paint([n < 4 ? qr.c : null, el('div', { class: 'num', textContent: room.code }), p(room.cut ? '配對服務暫時斷線，新朋友請等一下再加入' : '用相機掃 QR Code，或輸入房號加入', 'dim'), people(true), btn(n < 2 ? '自己先開始' : '開始比賽', () => P.start(), 'main'), btn('關閉房間', home, 'text')]);
  }

  /* ---------- 排名表 ---------- */
  function over() {
    const T = P.table || []; redraw = null; K.freeze(true); const draw = () => {
      redraw = draw; K.stopHud(); const mine = T.findIndex(r => r.id === room.id); paint([h2(mine === 0 && T.length > 1 ? '你是第一名！' : mine > 0 ? `你是第 ${mine + 1} 名` : '比賽結束'), el('ol', { class: 'list' }, T.map((r, i) => { const dot = el('i'); dot.style.background = COLORS[r.id]; return el('li', { class: r.id === room.id ? 'me' : '' }, el('em', { textContent: i + 1 }), dot, el('span', { textContent: r.nm }), el('small', { textContent: r.fin != null ? clock(r.fin / R.hz) + ' 秒' : r.gone ? '離開' : r.far.toFixed(1) + ' 公尺' })); })), room.isHost ? btn('再來一局', () => P.start(), 'main') : p('等房主決定再來一局…', 'dim'), room.isHost ? btn('回等待室', () => P.toLobby()) : null, sure(room.isHost ? '結束，關閉房間' : '離開', '確定？', home)]);
    }; for (const r of T) r.nm = P.nameOf(r.id); const me = P; setTimeout(() => { if (P === me && me.phase === 'done' && room.state === 'open') draw(); }, 1300);
  }

  /* ---------- 比賽中的選單、斷線 ---------- */
  function menu() { if (!room || room.state !== 'open') return; if (open()) { hide(); return; } paint([h2('房間 ' + room.code), people(room.isHost), btn('繼續比賽', hide, 'main'), room.isHost && sure('停止這一局，回等待室', '大家都會停下來，確定？', () => P.toLobby(), ''), sure(room.isHost ? '關閉房間' : '離開比賽', '確定？', home)]); }
  function paused(left) { redraw = null; K.freeze(true); const n = el('div', { class: 'num' }), t0 = Date.now(), tick = () => { n.textContent = Math.max(0, Math.ceil((left - (Date.now() - t0)) / 1000)); }; paint([h2(room.isHost ? '暫停中' : '等房主回來'), n, p(room.isHost ? '回到這個畫面就會繼續' : '和房主的連線中斷了，正在重新連線。房主回來就會繼續比賽。'), !room.isHost && btn('不等了，離開', home, 'text')]); tick(); timer = setInterval(tick, 250); }
  function ended(why) { const mine = why === 'left'; redraw = null; url(''); if (mine) return; K.freeze(true); K.stopHud(); paint([h2('房間結束了'), p(N.WHY[why] || '連線中斷了'), btn('回開始畫面', () => { room = P = null; K.menu(); }, 'main')]); }
  return { open(code) { let o = null; try { o = JSON.parse(sessionStorage.getItem('hupRoom')); } catch { } if (!code && o && Date.now() - o.at < N.NET.grace) return void make(true, saved()); first(code || ''); }, menu, make, join, N, get room() { return room; }, get party() { return P; }, get transport() { return transport; } };
}

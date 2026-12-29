// 操作：左下搖桿決定方向、右下跳躍鍵；電腦用 WASD／方向鍵和空白鍵。可以兩隻手指同時按
//
// 為什麼不會卡住：手機偶爾會漏送「放開」或「取消」。所以不只等 pointerup，還有三道保險：
//  1. 每次收到觸控事件，都用 e.touches（現在真的還在螢幕上的手指）核對，不在的就歸零
//  2. 新的手指按下來一律接手，不會被舊的紀錄擋住
//  3. 放開和取消在整個視窗聽，不管手指滑到哪裡
// 沒有用「多久沒動就當成放開」，手指按著不動是正常操作
export class Input {
  /** on：{down() 按下跳, up() 放開跳, cancel() 取消（不跳）} */
  constructor(on) {
    this.on = on; this.x = this.y = 0; this.held = false; this.enabled = false; this.keys = new Set();
    // 正在用的手指：{pid 指標編號, tid 觸控編號（滑鼠沒有）, x0, y0 按下的位置, mouse}，沒有就是 null
    this.stick = this.finger = null; this.homes = new Map(); // homes：每根推搖桿的手指，搖桿中心在哪裡
    const $ = id => document.getElementById(id); this.zone = $('zone'); this.base = $('base'); this.knob = $('knob'); this.jump = $('jump');
    const all = { capture: true, passive: false }, inZone = t => this.zone.contains(t), inJump = t => this.jump.contains(t);

    /* ---------- 指標事件（滑鼠、筆，以及觸控的第一手消息） ---------- */
    for (const [box, begin] of [[this.zone, 'grab'], [this.jump, 'push']]) box.addEventListener('pointerdown', e => {
      if (!this.enabled) return; e.preventDefault(); const mouse = e.pointerType === 'mouse'; if (mouse) try { box.setPointerCapture(e.pointerId); } catch { }
      this[begin]({ pid: e.pointerId, tid: null, x0: e.clientX, y0: e.clientY, mouse }, e.clientX, e.clientY);
    });
    addEventListener('pointermove', e => {
      const lost = e.pointerType === 'mouse' && !(e.buttons & 1); // 滑鼠沒按著卻還在拖：剛剛漏掉放開了
      if (this.stick && this.stick.pid === e.pointerId) lost ? this.center() : this.move(e.clientX, e.clientY);
      if (lost && this.finger && this.finger.pid === e.pointerId) this.drop();
    }, all);
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => {
      if (this.stick && this.stick.pid === e.pointerId) this.center();
      if (this.finger && this.finger.pid === e.pointerId) t === 'pointerup' ? this.lift() : this.drop();
    }, all);

    /* ---------- 觸控事件：e.touches 才是真的還按著的手指 ---------- */
    const sync = e => {
      const on = new Set(Array.from(e.touches, t => t.identifier)), ended = e.type === 'touchend' ? Array.from(e.changedTouches, t => t.identifier) : []; for (const k of this.homes.keys()) if (!on.has(k)) this.homes.delete(k);
      const gone = o => o && !o.mouse && (o.tid != null ? !on.has(o.tid) : !on.size); // 還沒對到編號的，要等螢幕上完全沒有手指才算放開
      if (gone(this.stick)) this.center(); if (gone(this.finger)) ended.includes(this.finger.tid) ? this.lift() : this.drop();
    };
    const same = (o, t) => o && !o.mouse && o.tid == null && Math.hypot(o.x0 - t.clientX, o.y0 - t.clientY) < 3; // 和剛才的 pointerdown 是同一次按下
    addEventListener('touchstart', e => {
      sync(e); if (!this.enabled) return; for (const t of e.changedTouches) {
        const z = inZone(t.target), j = inJump(t.target); if (!z && !j) continue; if (e.cancelable) e.preventDefault(); const o = { pid: null, tid: t.identifier, x0: t.clientX, y0: t.clientY };
        if (z) { if (same(this.stick, t)) { this.stick.tid = t.identifier; this.homes.set(t.identifier, this.home); } else this.grab(o, t.clientX, t.clientY); } else if (same(this.finger, t)) this.finger.tid = t.identifier; else this.push(o);
      }
    }, all);
    addEventListener('touchmove', e => {
      sync(e); for (const t of e.changedTouches) {
        if (this.stick && this.stick.tid === t.identifier) this.move(t.clientX, t.clientY);
        // 搖桿沒人推，但有手指還按在搖桿區（跌倒重來、切走又回來、多按的那一指放開）：直接接回，不用重按
        else if (!this.stick && this.enabled && inZone(t.target)) this.grab({ pid: null, tid: t.identifier, x0: t.clientX, y0: t.clientY }, t.clientX, t.clientY, this.homes.get(t.identifier));
      }
    }, all);
    for (const t of ['touchend', 'touchcancel']) addEventListener(t, sync, all);

    /* ---------- 鍵盤 ---------- */
    addEventListener('keydown', e => { if (!this.enabled || e.target.tagName === 'INPUT') return; if (KEY[e.code]) { e.preventDefault(); this.keys.add(e.code); this.steer(); } else if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.press(); } });
    addEventListener('keyup', e => { if (KEY[e.code]) { this.keys.delete(e.code); this.steer(); } else if (e.code === 'Space' && !this.finger) this.release(); });

    /* ---------- 離開畫面、轉向：全部放開 ---------- */
    for (const t of ['blur', 'pagehide', 'orientationchange']) addEventListener(t, () => this.reset()); document.addEventListener('visibilitychange', () => this.reset());
    for (const t of ['contextmenu', 'gesturestart', 'gesturechange', 'dblclick', 'selectstart', 'dragstart']) document.addEventListener(t, e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); }, { passive: false }); document.addEventListener('touchmove', e => { if (e.touches.length > 1 || !e.target.closest || !e.target.closest('#panel')) e.preventDefault(); }, { passive: false });
  }

  /* ---------- 搖桿 ---------- */
  /** 手指 o 開始推搖桿（舊的直接換掉）。home：這根手指之前的搖桿中心 */
  grab(o, x, y, home) {
    this.stick = o; this.base.style.transform = ''; const r = this.base.getBoundingClientRect(), z = this.zone.getBoundingClientRect(), R = this.r = r.width / 2, cx = r.left + R, cy = r.top + R;
    if (!home) { home = [cx, cy]; if (Math.hypot(x - cx, y - cy) > R * 1.15) home = [Math.max(z.left + R + 4, Math.min(z.right - R * .6, x)), Math.max(z.top + R, Math.min(z.bottom - R - 4, y))]; } // 按在別的地方，搖桿會移到手指下面
    this.home = home; if (o.tid != null) this.homes.set(o.tid, home); if (home[0] !== cx || home[1] !== cy) this.base.style.transform = `translate(${home[0] - cx}px,${home[1] - cy}px)`; this.move(x, y);
  }
  move(px, py) { let x = (px - this.home[0]) / this.r, y = (this.home[1] - py) / this.r; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.x = x; this.y = y; this.knob.style.transform = `translate(${x * this.r * .72}px,${-y * this.r * .72}px)`; }
  center() { if (this.stick && Math.hypot(this.x, this.y) >= .28) this.kept = [this.dir, performance.now()]; this.stick = null; this.base.style.transform = ''; this.steer(); }
  steer() { if (this.stick) return; let x = 0, y = 0; for (const k of this.keys) { x += KEY[k][0]; y += KEY[k][1]; } this.x = Math.sign(x); this.y = Math.sign(y); this.knob.style.transform = x || y ? `translate(${this.x * 34}px,${-this.y * 34}px)` : ''; }
  /** 方向：0＝往前，正＝往右；沒推就往前 */
  get dir() { if (Math.hypot(this.x, this.y) >= .28) return Math.atan2(this.x, this.y); return this.kept && performance.now() - this.kept[1] < 140 ? this.kept[0] : 0; } // 兩手同時放開時，搖桿早一點點放也算數

  /* ---------- 跳躍鍵 ---------- */
  /** 手指 o 按下跳躍鍵。舊的還沒放開就當作取消，重新蓄力 */
  push(o) { if (this.finger) this.drop(); this.finger = o; this.press(); }
  /** 手指放開：跳 */
  lift() { this.finger = null; this.release(); }
  /** 手指不見了：取消，不跳 */
  drop() { this.finger = null; this.cancel(); }
  press() { if (this.held) return; this.held = true; this.jump.classList.add('on'); this.on.down(); }
  release() { if (!this.held) return; this.held = false; this.jump.classList.remove('on'); this.on.up(); }
  cancel() { if (!this.held) return; this.held = false; this.jump.classList.remove('on'); this.on.cancel(); }
  reset() { this.keys.clear(); this.drop(); this.center(); this.kept = null; }
  enable(v) { this.enabled = v; if (!v) this.reset(); }
}
const KEY = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

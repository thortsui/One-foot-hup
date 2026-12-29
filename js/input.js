// 操作：左下搖桿決定方向、右下跳躍鍵；電腦用 WASD／方向鍵和空白鍵。可以兩隻手指同時按
export class Input {
  /** on：{down() 按下跳, up() 放開跳, cancel() 取消（不跳）} */
  constructor(on) {
    this.on = on; this.x = this.y = 0; this.held = false; this.keys = new Set(); this.stick = null; this.finger = null; this.enabled = false; const $ = id => document.getElementById(id), zone = $('zone'), base = this.base = $('base'), knob = this.knob = $('knob'), jump = this.jump = $('jump');
    zone.addEventListener('pointerdown', e => { if (!this.enabled || this.stick != null) return; e.preventDefault(); this.stick = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { } const r = base.getBoundingClientRect(), z = zone.getBoundingClientRect(); this.r = r.width / 2; let cx = r.left + this.r, cy = r.top + this.r; if (Math.hypot(e.clientX - cx, e.clientY - cy) > this.r * 1.15) { const nx = Math.max(z.left + this.r + 4, Math.min(z.right - this.r * .6, e.clientX)), ny = Math.max(z.top + this.r, Math.min(z.bottom - this.r - 4, e.clientY)); base.style.transform = `translate(${nx - cx}px,${ny - cy}px)`; cx = nx; cy = ny; } this.c = [cx, cy]; this.move(e); }); // 按在別的地方，搖桿會移到手指下面
    zone.addEventListener('pointermove', e => { if (e.pointerId === this.stick) this.move(e); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(t, e => { if (e.pointerId === this.stick) this.center(); });
    jump.addEventListener('pointerdown', e => { if (!this.enabled || this.finger != null) return; e.preventDefault(); this.finger = e.pointerId; try { jump.setPointerCapture(e.pointerId); } catch { } this.press(); }); jump.addEventListener('pointerup', e => { if (e.pointerId === this.finger) { this.finger = null; this.release(); } }); for (const t of ['pointercancel', 'lostpointercapture']) jump.addEventListener(t, e => { if (e.pointerId === this.finger) { this.finger = null; this.cancel(); } });
    addEventListener('keydown', e => { if (!this.enabled || e.target.tagName === 'INPUT') return; if (KEY[e.code]) { e.preventDefault(); this.keys.add(e.code); this.steer(); } else if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.press(); } }); addEventListener('keyup', e => { if (KEY[e.code]) { this.keys.delete(e.code); this.steer(); } else if (e.code === 'Space' && this.finger == null) this.release(); });
    addEventListener('blur', () => this.reset()); addEventListener('pagehide', () => this.reset()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); });
    for (const t of ['contextmenu', 'gesturestart', 'gesturechange', 'dblclick', 'selectstart', 'dragstart']) document.addEventListener(t, e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); }, { passive: false }); document.addEventListener('touchmove', e => { if (e.touches.length > 1 || !e.target.closest || !e.target.closest('#panel')) e.preventDefault(); }, { passive: false });
  }
  move(e) { let x = (e.clientX - this.c[0]) / this.r, y = (this.c[1] - e.clientY) / this.r; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.x = x; this.y = y; this.knob.style.transform = `translate(${x * this.r * .72}px,${-y * this.r * .72}px)`; }
  center() { if (this.stick != null && Math.hypot(this.x, this.y) >= .28) this.kept = [this.dir, performance.now()]; this.stick = null; this.x = this.y = 0; this.knob.style.transform = this.base.style.transform = ''; this.steer(); }
  steer() { if (this.stick != null) return; let x = 0, y = 0; for (const k of this.keys) { x += KEY[k][0]; y += KEY[k][1]; } this.x = Math.sign(x); this.y = Math.sign(y); this.knob.style.transform = x || y ? `translate(${this.x * 34}px,${-this.y * 34}px)` : ''; }
  /** 方向：0＝往前，正＝往右；沒推就往前 */
  get dir() { if (Math.hypot(this.x, this.y) >= .28) return Math.atan2(this.x, this.y); return this.kept && performance.now() - this.kept[1] < 140 ? this.kept[0] : 0; } // 兩手同時放開時，搖桿早一點點放也算數
  press() { if (this.held) return; this.held = true; this.jump.classList.add('on'); this.on.down(); }
  release() { if (!this.held) return; this.held = false; this.jump.classList.remove('on'); this.on.up(); }
  cancel() { if (!this.held) return; this.held = false; this.jump.classList.remove('on'); this.on.cancel(); }
  reset() { this.stick = this.kept = this.finger = null; this.keys.clear(); this.cancel(); this.center(); }
  enable(v) { this.enabled = v; if (!v) this.reset(); }
}
const KEY = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

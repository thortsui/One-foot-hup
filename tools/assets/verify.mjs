// 驗收：用真正的 GLTFLoader 載入每個成品，檢查尺寸、落地、置中，並拍圖。
// 用法：node verify.mjs [圖片輸出資料夾]；加 --only=a,b 只看幾個
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright-core';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
const args = process.argv.slice(2), only = (args.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean), out = path.resolve(args.find(a => !a.startsWith('--')) || path.join(ROOT, 'docs/images'));
fs.mkdirSync(out, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0, '127.0.0.1');
await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], channel: process.env.PW_CHANNEL || 'chrome' });
const pg = await br.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
pg.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e))); pg.on('requestfailed', r => errs.push('載入失敗 ' + r.url()));
await pg.route('**/favicon.ico', r => r.fulfill({ status: 204 }));
await pg.goto(`http://127.0.0.1:${srv.address().port}/tools/assets/verify.html`); await pg.waitForFunction('window.ready');
const rep = await pg.evaluate(o => window.check(o), only);
let bad = 0; for (const r of rep) { const p = []; if (r.error) p.push(r.error); else { if (Math.abs(r.min[1] + r.sink) > 0.02) p.push('沒落地 ' + r.min[1].toFixed(3)); if (r.sizeDiff > 0.03) p.push('尺寸不符 ' + r.size.map(v => v.toFixed(2))); if (r.off > 0.08) p.push('沒置中 ' + r.off.toFixed(2)); } if (p.length) { bad++; console.log('✗', r.name, p.join('；')); } }
console.log(`檢查 ${rep.length} 個，有問題 ${bad} 個；瀏覽器訊息 ${errs.length} 則`); errs.slice(0, 10).forEach(e => console.log('  ', e));
const shot = async (f, fn, a) => { const s = await pg.evaluate(([k, x]) => window[k](x), [fn, a]); await pg.setViewportSize({ width: s.w, height: s.h }); await pg.screenshot({ path: path.join(out, f), type: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: s.w, height: s.h } }); console.log('圖', path.join(out, f)); };
const has = n => !only.length || only.includes(n);
await shot('assets-overview.jpg', 'overview', only);
if (has('student_a')) { await shot('student_a-views.jpg', 'student', 'views'); await shot('student_a-poses.jpg', 'student', 'poses'); await shot('student_a-colors.jpg', 'student', 'colors'); }
if (rep.some(r => r.kind === 'pedestrian')) await shot('pedestrians-walk.jpg', 'walkers');
await br.close(); srv.close(); process.exit(bad || errs.length ? 1 : 0);

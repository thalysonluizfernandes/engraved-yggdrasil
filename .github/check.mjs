// Uses the plugin inside a running Obsidian, the way a person would.
// Usage: node .github/check.mjs <debug port> <screenshot.png> [vault to open, on a phone]
import fs from 'fs';
import assert from 'assert';
import { execSync } from 'child_process';
const [port, picture, vault] = process.argv.slice(2), sleep = ms => new Promise(r => setTimeout(r, ms));

let page;
for (let i = 0; i < 120 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && t.webSocketDebuggerUrl); } catch {} if (!page) await sleep(500); }
assert(page, 'Obsidian did not open');
const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(); let id = 0;
await new Promise(r => { ws.onopen = r; });
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)(m); waiting.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async code => {
  const { result, error } = await send('Runtime.evaluate', { expression: `(async () => { const view = window.app?.workspace?.getLeavesOfType?.('engraved-yggdrasil')[0]?.view, sleep = ms => new Promise(r => setTimeout(r, ms)); ${code} })()`, awaitPromise: true, returnByValue: true });
  if (error || result.exceptionDetails) throw new Error(error?.message || result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
};
const until = async (code, what, tries = 60) => { for (let i = 0; i < tries; i++) { try { if (await run(`return !!(${code})`)) return; } catch {} await sleep(500); } throw new Error(`Timed out: ${what}`); };

if (vault) {
  await until("document.readyState === 'complete' && window.Capacitor", 'the phone app');
  await run(`const path = ${JSON.stringify(vault)}; localStorage.setItem('mobile-selected-vault', path); await window.Capacitor.Plugins.Preferences?.set({ key: 'mobile-selected-vault', value: path }); setTimeout(() => location.reload(), 100);`);
  await sleep(4000);
  await until(`window.app?.workspace?.layoutReady || [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Open vault' && (b.click(), true))`, 'the phone to open the vault'); // sometimes it asks first
}
await until('window.app?.workspace?.layoutReady && app.vault.getMarkdownFiles().length > 100', 'the vault');
await run(`await app.plugins.setEnable(true); await app.plugins.loadManifests(); await app.plugins.enablePlugin('engraved-yggdrasil'); document.querySelectorAll('.modal-container').forEach(m => m.remove());`);
await run(`app.commands.executeCommandById('engraved-yggdrasil:open')`);
await until('view?.shown || view?.failed', 'the tree');
await until('view.failed || view.tree.wells.map(w => w.count).join() === "19,16,80"', 'the tree to hear that every note was read');
await until('view.failed || view.w && view.now.grow === 1 && !view.frame', 'the tree to grow and rest', 240); // without a graphics card it takes a while

const seen = await run(`
  const gl = view.engraver.gl, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
  view.render(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let lit = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 240) lit++;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return { system: navigator.userAgent, card: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '', failed: !!view.failed, topics: view.tree.themes.length, notes: view.tree.notes.length, roots: view.tree.wells.map(w => w.count).join(), size: [w, h], ink: +(lit / (w * h) * 100).toFixed(1) };`);
console.log(seen);
assert(!seen.failed); assert.equal(seen.topics, 10); assert.equal(seen.notes, 115); assert(seen.ink > 3, 'the tree is not on the screen');
const photo = async name => { await run(`document.querySelectorAll('.modal-container').forEach(m => m.remove())`); await sleep(1500);
  fs.writeFileSync(name, vault ? execSync('adb exec-out screencap -p', { maxBuffer: 1e8 }) : Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
await photo(picture);

const used = await run(`
  const topic = [...view.contentEl.querySelectorAll('.ygg-tag')].find(b => /Garden/.test(b.textContent)); topic.click(); await sleep(400);
  const title = view.panel.querySelector('h2').textContent, branches = view.panel.querySelectorAll('.ygg-topic').length;
  view.panel.querySelector('.ygg-topic').click(); await sleep(300);
  const note = view.panel.querySelector('.ygg-note'), name = note.textContent; note.click(); await sleep(2500);
  return { title, branches, name, open: app.workspace.getActiveFile()?.basename };`);
console.log(used);
if (vault) {
  // On a phone, a finger turns the tree without opening the sidebar, and the floating bar does not cover the window.
  const [x, y] = await run(`app.workspace.setActiveLeaf(view.leaf, { focus: true }); view.shut(); await sleep(1500); const r = view.stage.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`), before = await run('return view.goal.yaw');
  const finger = (type, at) => send('Input.dispatchTouchEvent', { type, touchPoints: at === undefined ? [] : [{ x: x - 80 + at, y }] });
  await finger('touchStart', 0); for (let i = 1; i <= 10; i++) { await finger('touchMove', i * 16); await sleep(16); } await finger('touchEnd'); await sleep(800);
  const phone = await run(`view.show(view.tree.themes[0]); await sleep(1200); const bar = document.querySelector('.mobile-navbar')?.getBoundingClientRect(), box = view.panel.getBoundingClientRect();
    return { turned: +(view.goal.yaw).toFixed(2), sidebar: !app.workspace.leftSplit.collapsed, covered: !!bar && bar.height > 0 && box.bottom > bar.top + 1 };`);
  await photo(picture.replace('.png', '-open.png'));
  console.log(phone, 'turned from', before.toFixed(2));
  assert(!phone.sidebar, 'the sidebar opened'); assert(!phone.covered, 'the bar covers the window');
}
assert.equal(used.title, 'Garden'); assert.equal(used.branches, 4); assert.equal(used.open, used.name);
console.log('It works here.');
process.exit(0);

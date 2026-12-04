const http = require('http'), fs = require('fs'), assert = require('assert');
process.env.SUPABASE_URL = 'http://fake'; process.env.SUPABASE_SERVICE_KEY = 'k'; process.env.ADMIN_PASSWORD = 'secret-pw';
// 偽Supabase（fishing_state 1行）
let row = null;
global.fetch = (realFetch => async (url, init = {}) => {
  if (!String(url).startsWith('http://fake/rest/v1/')) return realFetch(url, init);
  const m = init.method || 'GET', u = new URL(url), body = init.body ? JSON.parse(init.body) : null;
  const J = (st, o) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json' } });
  if (m === 'GET') return J(200, row ? [{ data: row.data, version: row.version }] : []);
  if (m === 'POST') { if (row) return J(409, {}); row = { data: body.data, version: body.version }; return new Response(null, { status: 201 }); }
  if (m === 'PATCH') { const v = Number(u.searchParams.get('version').replace('eq.', '')); if (!row || row.version !== v) return J(200, []); row = { data: body.data, version: body.version }; return J(200, [row]); }
})(global.fetch);
const handler = require('' + __dirname + '/api/state.js');
const html = fs.readFileSync('' + __dirname + '/index.html');
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname !== '/api/state') { res.setHeader('content-type', 'text/html'); return res.end(html); }
  let b = ''; req.on('data', c => b += c); req.on('end', async () => {
    req.query = Object.fromEntries(u.searchParams); try { req.body = b ? JSON.parse(b) : undefined; } catch (e) {}
    res.status = c => { res.statusCode = c; return res; }; res.json = o => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    await handler(req, res);
  });
}).listen(0, async () => {
  const base = 'http://localhost:' + srv.address().port;
  const { chromium } = require('playwright');
  const br = await chromium.launch();
  const errs = [];
  // --- API: 権限
  const put = (pw, data, b) => fetch(base + '/api/state', { method: 'PUT', headers: { 'content-type': 'application/json', ...(pw ? { 'x-admin-password': pw } : {}) }, body: JSON.stringify({ data, base: b }) });
  const d0 = { members: ['A'], seasons: {} };
  assert.strictEqual((await put('', d0, 0)).status, 401);
  assert.strictEqual((await put('wrong', d0, 0)).status, 401);
  assert.strictEqual((await put('secret-pw', { bad: 1 }, 0)).status, 400);
  assert.strictEqual((await fetch(base + '/api/state?check=admin', { headers: { 'x-admin-password': 'secret-pw' } }).then(r => r.json())).admin, true);
  assert.strictEqual(row, null);
  // --- UI: 管理者
  const admin = await (await br.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  admin.on('pageerror', e => errs.push(e.message));
  admin.on('dialog', d => d.accept('secret-pw'));
  await admin.goto(base + '/');
  assert.ok((await admin.innerText('.mode')).includes('閲覧のみ'));
  assert.strictEqual(await admin.locator('#length').isVisible(), false);       // 閲覧者には入力欄なし
  await admin.click('[data-tab=settings]'); await admin.click('[data-act=login]');
  await admin.waitForSelector('.mode.admin');
  await admin.click('[data-tab=month]');
  await admin.selectOption('select[data-change=member]', '角田'); await admin.click('[data-species=chinu]');
  await admin.fill('#length', '50'); await admin.keyboard.press('Enter');
  await admin.waitForFunction(() => document.getElementById('status').textContent.includes('保存しました'));
  assert.strictEqual(row.version, 1);
  // --- UI: 閲覧者（別ブラウザ）には同じデータが見え、編集不可
  const viewer = await (await br.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  viewer.on('pageerror', e => errs.push(e.message));
  await viewer.goto(base + '/');
  assert.ok((await viewer.innerText('.rank')).includes('角田'));
  assert.ok((await viewer.innerText('.rank')).includes('チヌ 50cm'));
  for (const sel of ['#length', '[data-del]', '[data-act=addCatch]']) assert.strictEqual(await viewer.locator(sel).first().isVisible(), false, sel);
  await viewer.click('[data-tab=settings]');
  assert.strictEqual(await viewer.locator('[data-act=addMember]').isVisible(), false);
  assert.ok(await viewer.locator('[data-act=login]').isVisible());
  // --- 管理者が追加 → 閲覧者が再読込で反映
  await admin.fill('#length', '41'); await admin.click('[data-species=kuro]'); await admin.fill('#length', '41'); await admin.keyboard.press('Enter');
  await admin.waitForFunction(() => document.getElementById('status').textContent.includes('保存しました'));
  assert.strictEqual(row.version, 2);
  await viewer.reload(); await viewer.click('[data-tab=month]');
  assert.ok((await viewer.innerText('.rank')).includes('クロ 41cm'));
  // --- 競合：古い version での保存は 409 でサーバーのデータを守る
  assert.strictEqual((await put('secret-pw', d0, 1)).status, 409);
  assert.strictEqual(row.version, 2);
  // --- 管理者の再訪問でパスワード記憶 → 自動で管理者
  await admin.reload(); await admin.waitForSelector('.mode.admin');
  console.log('OK share', errs);
  await br.close(); srv.close();
});

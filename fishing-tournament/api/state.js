// Vercel Serverless Function: 釣り大会データの共有API
//   GET  /api/state               ... 誰でも閲覧可。{ data, version }
//   GET  /api/state?check=admin   ... ヘッダ x-admin-password が正しいか確認 { admin: boolean }
//   PUT  /api/state               ... 管理者のみ。{ data, base } を保存（base は読み込んだ version）
// 環境変数: SUPABASE_URL, SUPABASE_SERVICE_KEY, ADMIN_PASSWORD
const crypto = require('crypto');

const ROW = 'main';
const MAX_BYTES = 1024 * 1024;

function sha(s) { return crypto.createHash('sha256').update(String(s)).digest(); }
function isAdmin(req) {
  const expected = process.env.ADMIN_PASSWORD || '';
  if (!expected) return false;
  const given = req.headers['x-admin-password'] || '';
  return crypto.timingSafeEqual(sha(given), sha(expected));
}
function sb(path, init = {}) {
  const key = process.env.SUPABASE_SERVICE_KEY;
  return fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
}
function validState(d) {
  return d && typeof d === 'object' && Array.isArray(d.members) && d.seasons && typeof d.seasons === 'object' && !Array.isArray(d.seasons);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY || !process.env.ADMIN_PASSWORD) {
    return res.status(500).json({ error: 'server_not_configured' });
  }
  try {
    if (req.method === 'GET') {
      if (req.query && req.query.check === 'admin') {
        if (!isAdmin(req)) { await new Promise(r => setTimeout(r, 500)); }
        return res.status(200).json({ admin: isAdmin(req) });
      }
      const r = await sb(`fishing_state?id=eq.${ROW}&select=data,version`);
      if (!r.ok) return res.status(502).json({ error: 'db_error' });
      const rows = await r.json();
      return res.status(200).json(rows[0] ? { data: rows[0].data, version: rows[0].version } : { data: null, version: 0 });
    }

    if (req.method === 'PUT') {
      if (!isAdmin(req)) { await new Promise(r => setTimeout(r, 500)); return res.status(401).json({ error: 'unauthorized' }); }
      const { data, base } = req.body || {};
      if (!validState(data) || !Number.isInteger(base) || base < 0) return res.status(400).json({ error: 'bad_request' });
      if (Buffer.byteLength(JSON.stringify(data)) > MAX_BYTES) return res.status(413).json({ error: 'too_large' });

      const next = base + 1;
      let r;
      if (base === 0) {
        r = await sb('fishing_state', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ id: ROW, data, version: next }) });
        if (r.status === 409) return res.status(409).json({ error: 'conflict' });
        if (!r.ok) return res.status(502).json({ error: 'db_error' });
      } else {
        // version が一致する場合のみ更新（他端末の更新を上書きしない）
        r = await sb(`fishing_state?id=eq.${ROW}&version=eq.${base}`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ data, version: next, updated_at: new Date().toISOString() }),
        });
        if (!r.ok) return res.status(502).json({ error: 'db_error' });
        const rows = await r.json();
        if (!rows.length) return res.status(409).json({ error: 'conflict' });
      }
      return res.status(200).json({ version: next });
    }

    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'method_not_allowed' });
  } catch (e) {
    return res.status(500).json({ error: 'server_error' });
  }
};

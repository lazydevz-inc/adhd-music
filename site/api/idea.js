// Receives one idea from /ideas and posts it to the Slack channel #proj-adhdmusic (canvas R34).
// SLACK_IDEAS_WEBHOOK (Vercel, production) can post to that one channel and nothing else.
// Nothing is stored here. The sender's IP is only hashed in memory for ten minutes, to stop floods.
const crypto = require('crypto');
const SALT = crypto.randomBytes(16);
const WINDOW = 10 * 60 * 1000, MOST = 5;
const seen = new Map();
const FROM = { 'app-menu': '앱 메뉴', 'app-settings': '앱 설정', 'site-footer': '사이트 맨 아래', 'site-support': '후원 페이지',
  'site-ideas': '아이디어 페이지', youtube: '유튜브', github: 'GitHub', release: '새 판 소개' };

function tooMany(ip) {
  const now = Date.now(), key = crypto.createHash('sha256').update(SALT).update(ip).digest('hex');
  for (const [k, list] of seen) if (now - list[list.length - 1] > WINDOW) seen.delete(k);
  const list = (seen.get(key) || []).filter((t) => now - t < WINDOW);
  if (list.length >= MOST) return true;
  list.push(now); seen.set(key, list);
  return false;
}
const country = (code) => {
  if (!/^[A-Z]{2}$/.test(code || '')) return '';
  try { return new Intl.DisplayNames(['ko'], { type: 'region' }).of(code) || code; } catch (e) { return code; }
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

module.exports = async (req, res) => {
  const reply = (code) => { res.statusCode = code; res.setHeader('Cache-Control', 'no-store'); res.end(); };
  if (req.method !== 'POST') return reply(405);
  let host = ''; try { host = new URL(req.headers.origin || '').host; } catch (e) { /* not a browser page */ }
  if (!host || host !== req.headers.host) return reply(403);
  let b;
  try { b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch (e) { return reply(400); }
  if (!b || typeof b !== 'object' || typeof b.text !== 'string') return reply(400);
  if (b.website) return reply(204);   // the hidden box only a bot fills in: say yes, send nothing
  const text = b.text.trim(), email = typeof b.email === 'string' ? b.email.trim() : '';
  if (text.length < 3 || text.length > 2000) return reply(400);
  if (email && (email.length > 200 || !/^[^\s@<>|]+@[^\s@<>|]+\.[^\s@<>|]+$/.test(email))) return reply(400);
  const url = process.env.SLACK_IDEAS_WEBHOOK;
  if (!url) return reply(503);
  if (tooMany(String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0])) return reply(429);
  const app = /^[0-9][0-9.]{0,15}$/.test(b.app || '') ? b.app : '';
  const meta = [(Object.hasOwn(FROM, b.from) ? FROM[b.from] : '사이트') + '에서', app, country(req.headers['x-vercel-ip-country']),
    email ? '답장: ' + email : '답장 필요 없음'].filter(Boolean).join(' · ');
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(6000),
      body: JSON.stringify({ text: '새 아이디어: ' + esc(text.slice(0, 140)), unfurl_links: false, unfurl_media: false, blocks: [
        { type: 'section', text: { type: 'plain_text', text: '💡 ' + text, emoji: true } },
        { type: 'context', elements: [{ type: 'mrkdwn', text: esc(meta) }] }
      ] }) });
    return reply(r.ok ? 204 : 502);
  } catch (e) { return reply(502); }
};

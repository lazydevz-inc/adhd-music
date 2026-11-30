// Receives the app's daily song report (Sources/App/SongShare.swift) and passes the counts on to PostHog.
const KEY = 'phc_rSmjaBgCTVpeoZ4uNE7SBmyA5mBSHBGUWAxnZKjBFxm3';
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const num = (v, max) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, max) : 0);
const ids = (a) => (Array.isArray(a) ? [...new Set(a.filter((id) => typeof id === 'string' && ID.test(id)))].slice(0, 100) : []);

module.exports = async (req, res) => {
  const reply = (code) => { res.statusCode = code; res.setHeader('Cache-Control', 'no-store'); res.end(); };
  if (req.method !== 'POST') return reply(405);
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { return reply(400); } }
  if (!body || body.v !== 1 || !['web', 'store'].includes(body.build)
      || typeof body.app !== 'string' || !/^[0-9][0-9.]{0,15}$/.test(body.app)) return reply(400);
  const songs = (Array.isArray(body.songs) ? body.songs : []).filter((s) => s && ID.test(s.id)).slice(0, 100);
  const liked = ids(body.liked), hidden = ids(body.hidden);
  const id = 'songs-' + require('crypto').randomUUID();
  const base = { app_version: body.app, build: body.build,
    $process_person_profile: false, $geoip_disable: true, $ip: null, $lib: 'songs-function' };
  const batch = [{ event: 'songs_report', distinct_id: id,
    properties: { ...base, songs: songs.length, liked: liked.length, hidden: hidden.length } }];
  for (const s of songs) {
    batch.push({ event: 'song_listen', distinct_id: id, properties: { ...base, song: s.id,
      minutes: Math.round(num(s.min, 1440) * 10) / 10, plays: Math.round(num(s.plays, 500)),
      skips: Math.round(num(s.skips, 500)), completes: Math.round(num(s.completes, 500)) } });
  }
  for (const song of new Set([...liked, ...hidden])) {
    batch.push({ event: 'song_pref', distinct_id: id,
      properties: { ...base, song, liked: liked.includes(song), hidden: hidden.includes(song) } });
  }
  try {
    const r = await fetch('https://us.i.posthog.com/batch/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: KEY, batch }), signal: AbortSignal.timeout(4000)
    });
    return reply(r.ok ? 204 : 502);
  } catch (e) { return reply(502); }
};

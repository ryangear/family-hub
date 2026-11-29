/* Family Hub: Apple calendar relay (Cloudflare Worker).
 *
 * Google Apps Script can't send the special requests iCloud calendars need
 * (PROPFIND / REPORT), so the hub asks this small relay to send them.
 * - Only the hub can use it: every request must carry the secret RELAY_KEY.
 * - It only talks to Apple's iCloud calendar servers, nothing else.
 * - It keeps nothing: the Apple ID and app password come with each request
 *   from the hub's private settings and are never stored or logged here.
 */
// Apple's front door (caldav.icloud.com) and the numbered servers it hands out (e.g. p52-caldav.icloud.com)
import { anylist } from './anylist.js';

const ALLOWED_HOST = /^(p\d+-)?caldav\.icloud\.com$/i;
const METHODS = ['PROPFIND', 'REPORT'];

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const json = (obj, status) => new Response(JSON.stringify(obj), { status: status || 200, headers: { 'content-type': 'application/json' } });

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return json({ error: 'Not found' }, 404);
    if (!env.RELAY_KEY || !timingSafeEqual(request.headers.get('x-relay-key') || '', env.RELAY_KEY)) return json({ error: 'Not allowed' }, 403);

    let job;
    try { job = await request.json(); } catch (e) { return json({ error: 'Bad request' }, 400); }

    // AnyList grocery list (read-only). The AnyList login is a secret saved on this relay.
    if (new URL(request.url).pathname === '/anylist') {
      try { return json(await anylist(env, job && job.list)); }
      catch (e) { return json({ error: String(e && e.message || e) }, 502); }
    }

    const { url, method, depth, body, user, pass } = job || {};
    let target;
    try { target = new URL(url); } catch (e) { return json({ error: 'Bad url' }, 400); }
    if (target.protocol !== 'https:' || !ALLOWED_HOST.test(target.hostname)) return json({ error: 'Only iCloud calendars' }, 400);
    if (METHODS.indexOf(method) < 0) return json({ error: 'Bad method' }, 400);
    if (!user || !pass) return json({ error: 'Missing Apple ID' }, 400);

    const res = await fetch(target.toString(), {
      method,
      headers: {
        'Authorization': 'Basic ' + btoa(unescape(encodeURIComponent(user + ':' + pass))),
        'Depth': String(depth === 1 ? 1 : 0),
        'Content-Type': 'application/xml; charset=utf-8'
      },
      body: String(body || ''),
      redirect: 'follow'
    });
    const text = await res.text();
    return json({ code: res.status, text: text.length > 4000000 ? '' : text });
  }
};

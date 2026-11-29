/* AnyList grocery lists, read-only.
 * AnyList has no official API. This follows the community connector
 * (github.com/codetheweb/anylist): sign in with email + password, then read the
 * account's data, which comes back in Google's "protocol buffers" binary format.
 * Only the parts the hub needs are decoded: list names and their items.
 */

/* ---------- tiny protocol-buffers reader ---------- */
function readFields(bytes) {
  const out = [];   // [{ n: fieldNumber, w: wireType, v: value (number | Uint8Array) }]
  let i = 0;
  const varint = () => {
    let x = 0, shift = 0, b;
    do { b = bytes[i++]; x += (b & 0x7f) * Math.pow(2, shift); shift += 7; } while (b & 0x80 && i < bytes.length + 1);
    return x;
  };
  while (i < bytes.length) {
    const key = varint(), n = Math.floor(key / 8), w = key & 7;
    if (w === 0) out.push({ n, w, v: varint() });
    else if (w === 1) { out.push({ n, w, v: bytes.subarray(i, i + 8) }); i += 8; }
    else if (w === 2) { const len = varint(); out.push({ n, w, v: bytes.subarray(i, i + len) }); i += len; }
    else if (w === 5) { out.push({ n, w, v: bytes.subarray(i, i + 4) }); i += 4; }
    else throw new Error('Unexpected data from AnyList (wire type ' + w + ')');
  }
  return out;
}
const utf8 = new TextDecoder();
const str = f => (f ? utf8.decode(f.v) : '');
const first = (fields, n) => fields.find(f => f.n === n);
const all = (fields, n) => fields.filter(f => f.n === n);

/** PBUserDataResponse bytes -> [{ name, items: [{ name, details, quantity, checked, category }] }] */
export function decodeLists(bytes) {
  const top = readFields(bytes);
  const resp = first(top, 1);                       // shoppingListsResponse
  if (!resp) return [];
  return all(readFields(resp.v), 1).map(l => {      // newLists (ShoppingList)
    const lf = readFields(l.v);
    return {
      name: str(first(lf, 3)),
      items: all(lf, 4).map(it => {                 // ListItem
        const f = readFields(it.v);
        let qty = str(first(f, 18));                // deprecatedQuantity
        const q = first(f, 21);                     // quantityPb
        if (q) { const qf = readFields(q.v); qty = [str(first(qf, 1)), str(first(qf, 2))].filter(Boolean).join(' ') || qty; }
        const chk = first(f, 6);
        const sort = first(f, 17);
        return { name: str(first(f, 4)), details: str(first(f, 5)), quantity: qty, checked: !!(chk && chk.v), category: str(first(f, 11)),
                 sort: sort ? sort.v : 0 };
      }).filter(x => x.name)
    };
  });
}

/* ---------- talking to AnyList ---------- */
const BASE = 'https://www.anylist.com/';
let tokens = null;        // kept while this copy of the relay stays warm

async function clientId(email) {
  // A steady id per account, shaped like the ids AnyList's apps use
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('family-hub:' + email.toLowerCase())));
  const x = [...h.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
  return x.slice(0, 8) + '-' + x.slice(8, 12) + '-4' + x.slice(13, 16) + '-a' + x.slice(17, 20) + '-' + x.slice(20, 32);
}

async function signIn(env) {
  const form = new FormData();
  form.append('email', env.ANYLIST_EMAIL);
  form.append('password', env.ANYLIST_PASSWORD);
  const r = await fetch(BASE + 'auth/token', { method: 'POST', headers: { 'X-AnyLeaf-API-Version': '3' }, body: form });
  if (r.status === 401 || r.status === 400) throw new Error('AnyList did not accept the email and password.');
  if (!r.ok) throw new Error('AnyList sign-in failed (' + r.status + ').');
  const j = await r.json();
  tokens = { access: j.access_token, refresh: j.refresh_token };
}

async function userData(env, retry) {
  if (!tokens) await signIn(env);
  const r = await fetch(BASE + 'data/user-data/get', {
    method: 'POST',
    headers: { 'X-AnyLeaf-API-Version': '3', 'X-AnyLeaf-Client-Identifier': await clientId(env.ANYLIST_EMAIL), 'Authorization': 'Bearer ' + tokens.access }
  });
  if (r.status === 401 && !retry) { tokens = null; return userData(env, true); }
  if (!r.ok) throw new Error('AnyList answered ' + r.status + '.');
  return new Uint8Array(await r.arrayBuffer());
}

/** { lists: [names], list: { name, items } | null } for the list named `wanted` (or the first list). */
export async function anylist(env, wanted) {
  if (!env.ANYLIST_EMAIL || !env.ANYLIST_PASSWORD) throw new Error('The AnyList login has not been saved on the relay yet.');
  const lists = decodeLists(await userData(env));
  const pick = lists.find(l => l.name.toLowerCase() === String(wanted || '').toLowerCase()) || null;
  if (pick) pick.items.sort((a, b) => (a.checked - b.checked) || (a.sort - b.sort));
  return { lists: lists.map(l => l.name), list: pick };
}

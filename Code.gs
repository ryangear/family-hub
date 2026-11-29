/**
 * FAMILY HUB
 * ------------------------------------------------------------------
 * A calm, touch-friendly family dashboard for a TV, tablet or spare monitor,
 * built on Google Calendar and Google Tasks.
 *
 * It runs entirely inside YOUR OWN Google account with Google Apps Script:
 * no servers, no subscriptions, no outside logins. Your calendar, lists and
 * email never leave Google.
 *
 * What it does
 *   • Calendar: today, tomorrow and the rest of the week (plus any extra calendars you pick)
 *   • Three Google Tasks lists: a parent's list, a kids' list, and a weekly shopping list
 *   • Kids' points game: points per task + a bonus for clearing their list; when a kid
 *     reaches the goal (default 100) you get an email so you can plan a surprise
 *   • Shopping list resets every Sunday: checked items clear, unchecked ones carry over
 *   • Daily morning email to each kid with their open tasks (optional)
 *   • Kids' tasks with a due date go on the calendar so their phones get reminders (optional)
 *   • Grocery budget with a receipt keypad, and optional reading of card-alert emails
 *
 * Setup: see README.md. In short: paste the files into a new Apps Script project,
 * run setup(), deploy as a web app, run showLinks(), open the hub link and fill in
 * the setup screen. You should not need to edit this file.
 */

const PALETTE_KEYS = ['green', 'blue', 'orange', 'purple', 'rose', 'teal', 'gold', 'slate'];
const MAX_KIDS = 4;
const MAX_EXTRA_CALENDARS = 8;
const SCHOOL_RE = /\bschool\b|no school|early release|half day|teacher|parent conference/i;

function defaultSettings_() {
  return {
    title: 'Family Hub',
    parent: { name: 'Mom', color: 'green' },
    titles: { parent: '', kids: 'Kids' },          // card titles ('' = "<parent name>'s list")
    lists: { parent: '', kids: '', shop: '' },     // Google Tasks list IDs
    shopBaseName: '',                              // shopping list name without the weekly date
    kids: [],                                      // [{ id:'k1', name:'Ava', email:'', color:'blue' }]
    kidSeq: 0,                                     // highest kid id ever used (ids are never reused)
    calendars: [],                                 // extra calendars: [{ id, tag:'x1', label, color, strip, hideLocation }]
    schoolTag: true,                               // color school events from your main calendar
    points: { enabled: true, perTask: 10, clearBonus: 25, goal: 100, rewardEmail: '' },
    dailyEmail: { enabled: true, hour: 7 },
    reminders: { enabled: true },
    shopping: { weeklyReset: true, source: 'google', anylistName: '' },
    parentList: { source: 'google', anylistName: '' },    // "Your list" card: Google Tasks or an AnyList list   // source: 'google' (Tasks) or 'anylist'
    weather: { enabled: true, zip: '02176' },          // US ZIP code for the weather in the header
    look: {                                            // background pictures behind glass cards
      backgrounds: ['https://cdn.shopify.com/s/files/1/0653/6842/4648/files/F024.jpg?v=1743418482'],
      rotate: 'day',                                   // with several pictures: 'off', 'hour' or 'day'
      glass: 'clear'                                   // how see-through the cards are: 'clear', 'light' or 'frosted'
    },
    budget: {
      enabled: false, monthly: 1000,
      cardAlerts: false, alertQuery: '',
      storeWords: 'grocery, supermarket, whole foods, trader joe, costco, aldi, kroger, safeway, publix, wegmans, walmart, target, instacart'
    }
  };
}

/* ============================================================
 * SETTINGS
 * ============================================================ */

function getSettings_() {
  const raw = PropertiesService.getScriptProperties().getProperty('SETTINGS');
  if (!raw) return null;
  return merge_(defaultSettings_(), JSON.parse(raw));
}

function merge_(base, over) {
  if (!over || typeof over !== 'object' || Array.isArray(over)) return over === undefined ? base : over;
  const out = Array.isArray(base) ? [] : Object.assign({}, base);
  Object.keys(over).forEach(k => {
    const b = base ? base[k] : undefined;
    out[k] = (b && typeof b === 'object' && !Array.isArray(b)) ? merge_(b, over[k]) : over[k];
  });
  return out;
}

function tz_() { return Session.getScriptTimeZone(); }

function parentListTitle_(s) {
  const own = (s.titles.parent || '').trim();
  if (own) return own;
  if (s.parentList && s.parentList.source === 'anylist' && s.parentList.anylistName) return s.parentList.anylistName;
  return s.parent.name + "'s list";
}

/* ============================================================
 * WEB APP
 * ============================================================ */

function doGet(e) {
  const p = (e && e.parameter) || {};
  const props = PropertiesService.getScriptProperties();
  const hubKey = props.getProperty('HUB_KEY');
  const kidsKey = props.getProperty('KIDS_KEY');
  const page = msg => HtmlService.createHtmlOutput(
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<div style="font-family:system-ui,sans-serif;padding:48px 24px;font-size:20px;line-height:1.5;color:#444;max-width:640px">' + msg + '</div>')
    .setTitle('Family Hub');

  // Data only, for the Samsung TV app (it draws the hub itself, so there is no Google bar). Needs the hub key.
  if (p.api === 'hub') {
    let body;
    try {
      if (!hubKey || p.k !== hubKey) throw new Error('Not authorized');
      body = getHubData(p.k);
    } catch (err) { body = { error: String(err && err.message || err) }; }
    return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
  }

  if (!hubKey) return page('This hub isn\'t set up yet. In the Apps Script editor, run <b>setup</b>, then <b>showLinks</b>.');

  let mode = null;
  if (p.k === hubKey) mode = p.view === 'kids' ? 'kids' : (p.view === 'setup' ? 'setup' : 'hub');
  else if (kidsKey && p.k === kidsKey) mode = 'kids';
  if (!mode) return page('This link is missing its key. In the Apps Script editor, run <b>showLinks</b> to get the right link.');

  const s = getSettings_();
  if (!s && mode === 'hub') mode = 'setup';
  if (!s && mode === 'kids') return page('Almost ready. A grown-up still needs to finish the setup screen.');

  const base = ScriptApp.getService().getUrl();
  // Remember the real published address: run from the editor, Google only reports a test (/dev) link
  if (/\/exec$/.test(base) && props.getProperty('BASE_URL') !== base) props.setProperty('BASE_URL', base);
  const t = HtmlService.createTemplateFromFile(mode === 'setup' ? 'Setup' : 'Index');
  t.mode = mode;
  t.key = p.k;
  t.kidsUrl = base + '?k=' + kidsKey;
  t.hubUrl = mode === 'kids' ? '' : base + '?k=' + hubKey;   // never put the grown-up link in the kids' page
  const title = s ? s.title : 'Family Hub';
  return t.evaluate()
    .setTitle(mode === 'kids' ? (s.titles.kids || 'Kids') : (mode === 'setup' ? 'Family Hub setup' : title))
    .addMetaTag('viewport', 'width=device-width, initial-scale=1' + (mode === 'hub' ? ', maximum-scale=1' : ''))
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Checks the key the page sends. Returns 'hub' or 'kids'. */
function auth_(key) {
  const props = PropertiesService.getScriptProperties();
  if (key && key === props.getProperty('HUB_KEY')) return 'hub';
  if (key && key === props.getProperty('KIDS_KEY')) return 'kids';
  throw new Error('Not authorized');
}

/** What the screen needs to draw names and colors. No email addresses go to the screen. */
function clientConfig_(s) {
  return {
    title: s.title,
    parent: { name: s.parent.name, color: s.parent.color },
    titles: { parent: parentListTitle_(s), kids: s.titles.kids || 'Kids' },
    kids: s.kids.map(k => ({ id: k.id, name: k.name, color: k.color })),
    calendars: s.calendars.map(c => ({ tag: c.tag, label: c.label, color: c.color })),
    schoolTag: !!s.schoolTag,
    points: { enabled: !!s.points.enabled, perTask: s.points.perTask, clearBonus: s.points.clearBonus, goal: s.points.goal },
    budget: !!s.budget.enabled,
    weather: !!s.weather.enabled,
    look: { backgrounds: (s.look.backgrounds || []).slice(0, 20), rotate: s.look.rotate, glass: s.look.glass },
    weeklyReset: !!s.shopping.weeklyReset && s.shopping.source !== 'anylist',
    shopSource: s.shopping.source === 'anylist' ? 'anylist' : 'google',
    parentSource: s.parentList.source === 'anylist' ? 'anylist' : 'google'
  };
}

/** Everything the screen needs, in one call. */
function getHubData(key) {
  const mode = auth_(key);
  const s = getSettings_();
  if (!s) throw new Error('Not set up yet');
  const L = lists_(s);
  const weekStart = startOfWeek_().getTime();
  const kidsAll = L.kids ? allTasks_(L.kids.id) : [];

  const out = {
    mode: mode,
    cfg: clientConfig_(s),
    now: Date.now(),
    points: s.points.enabled ? updatePoints_(kidsAll, s) : null,
    kids: kidsFromAll_(kidsAll, weekStart, s),
    missingLists: L.missing
  };
  if (mode === 'kids') return out;

  out.events = getEvents_(s);
  if (s.parentList.source === 'anylist') {
    const a = anylistItems_(s.parentList.anylistName);
    out.parent = a.items.map(it => ({ id: it.id, text: it.text, done: it.done, due: '' }));
    if (a.error) out.parentError = a.error;
  } else {
    out.parent = L.parent ? simpleTasks_(L.parent.id, startOfDay_(new Date()).getTime()) : [];
  }
  if (s.shopping.source === 'anylist') {
    const a = anylistItems_(s.shopping.anylistName);
    out.shop = a.items;
    out.shopTitle = a.title;
    if (a.error) out.shopError = a.error;
  } else {
    out.shop = L.shop ? shopTasks_(L.shop.id, weekStart) : [];
    out.shopTitle = L.shop ? L.shop.title : '';
  }
  out.budget = s.budget.enabled ? budgetSummary_(s) : null;
  out.weather = s.weather.enabled ? weather_(s.weather.zip) : null;
  return out;
}

/** Check or uncheck a task. The kids' link can only change the kids' list. */
function toggleTask(key, listKey, taskId, done) {
  const mode = auth_(key);
  if (mode === 'kids' && listKey !== 'kids') throw new Error('Not allowed');
  const s = getSettings_();
  if (['parent', 'kids', 'shop'].indexOf(listKey) < 0) throw new Error('Unknown list');
  const L = lists_(s)[listKey];
  if (!L) throw new Error('List not found');
  const patch = done ? { status: 'completed' } : { status: 'needsAction', completed: null };
  Tasks.Tasks.patch(patch, L.id, taskId);
  return getHubData(key);
}

/** "+ Add to list" on the hub: adds an item to the shopping list (shows on phones too). */
function addShopItem(key, text) {
  if (auth_(key) !== 'hub') throw new Error('Not allowed');
  const title = String(text || '').trim().slice(0, 200);
  if (!title) throw new Error('Empty item');
  const L = lists_(getSettings_()).shop;
  if (!L) throw new Error('Shopping list not found');
  const t = Tasks.Tasks.insert({ title: title }, L.id);
  return { id: t.id, text: String(t.title || title).trim(), done: false, carried: false };
}

/** Receipt keypad on the hub. */
function addReceipt(key, amount, note) {
  if (auth_(key) !== 'hub') throw new Error('Not allowed');
  const s = getSettings_();
  const n = Math.round(parseFloat(amount) * 100) / 100;
  if (!(n > 0 && n < 5000)) throw new Error('Amount looks wrong');
  budgetSheet_().appendRow([new Date(), n, note || 'Receipt', 'Hub receipt', '']);
  return budgetSummary_(s);
}

/* ============================================================
 * SETUP SCREEN
 * ============================================================ */

/** Data for the setup screen: current settings, your task lists and your calendars. */
function getSetupData(key) {
  if (auth_(key) !== 'hub') throw new Error('Not allowed');
  const lists = [];
  let pageToken;
  do {
    const r = Tasks.Tasklists.list({ maxResults: 100, pageToken: pageToken });
    (r.items || []).forEach(l => lists.push({ id: l.id, title: l.title }));
    pageToken = r.nextPageToken;
  } while (pageToken);

  const primary = CalendarApp.getDefaultCalendar();
  const calendars = CalendarApp.getAllCalendars()
    .filter(c => c.getId() !== primary.getId())
    .map(c => ({ id: c.getId(), name: c.getName() }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const existing = getSettings_();
  let me = '';
  try { me = Session.getEffectiveUser().getEmail(); } catch (err) { me = ''; }
  const apple = appleStatus_();
  return {
    configured: !!existing,
    settings: existing || defaultSettings_(),
    taskLists: lists,
    calendars: calendars.concat(apple.calendars),
    apple: { connected: apple.connected, user: apple.user, error: apple.error, relay: typeof RELAY_URL !== 'undefined' && !!RELAY_URL },
    primaryName: primary.getName(),
    palette: PALETTE_KEYS,
    myEmail: me,
    timezone: { script: tz_(), calendar: primary.getTimeZone() }
  };
}

/** Saves the setup screen, creates any new task lists, and schedules the automations. */
function saveSettings(key, input) {
  if (auth_(key) !== 'hub') throw new Error('Not allowed');
  const prev = getSettings_() || defaultSettings_();
  const s = defaultSettings_();
  const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 80);
  const color = (v, d) => PALETTE_KEYS.indexOf(v) >= 0 ? v : d;
  const num = (v, d, lo, hi) => { const n = Math.round(Number(v)); return isFinite(n) && n >= lo && n <= hi ? n : d; };
  const email = v => { const e = str(v, 120); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : ''; };

  s.title = str(input.title, 40) || 'Family Hub';
  s.parent = { name: str(input.parent && input.parent.name, 24) || 'Mom', color: color(input.parent && input.parent.color, 'green') };
  s.titles = { parent: str(input.titles && input.titles.parent, 40), kids: str(input.titles && input.titles.kids, 40) || 'Kids' };

  // Kids: keep each kid's id so their points stay with them
  const kidsIn = (input.kids || []).filter(k => str(k.name, 24)).slice(0, MAX_KIDS);
  if (!kidsIn.length) throw new Error('Add at least one kid.');
  // New kids always get a brand-new id, so nobody inherits a removed kid's points
  let seq = prev.kidSeq || 0;
  (prev.kids || []).concat(kidsIn).forEach(k => { const m = /^k(\d+)$/.exec(k.id || ''); if (m) seq = Math.max(seq, +m[1]); });
  const seen = {};
  s.kids = kidsIn.map((k, i) => {
    let id = /^k\d+$/.test(k.id || '') && !seen[k.id] ? k.id : null;
    if (!id) id = 'k' + (++seq);
    seen[id] = true;
    return { id: id, name: str(k.name, 24), email: email(k.email), color: color(k.color, ['blue', 'orange', 'teal', 'rose'][i]) };
  });
  s.kidSeq = seq;
  const names = s.kids.map(k => k.name.toLowerCase());
  if (names.some((n, i) => names.indexOf(n) !== i)) throw new Error('Each kid needs a different name.');

  // Task lists: pick an existing one, or create a new one by name
  const lists = {};
  const fromAnyList = !!(input.shopping && input.shopping.source === 'anylist');
  const parentFromAnyList = !!(input.parentList && input.parentList.source === 'anylist');
  ['parent', 'kids', 'shop'].forEach(k => {
    const v = (input.lists || {})[k] || {};
    if (k === 'shop' && fromAnyList && !v.id && !v.create) { lists[k] = ''; return; }
    if (k === 'parent' && parentFromAnyList && !v.id && !v.create) { lists[k] = ''; return; }
    if (v.create) {
      const name = str(v.create, 60);
      if (!name) throw new Error('Give the new list a name.');
      lists[k] = Tasks.Tasklists.insert({ title: name }).id;
    } else if (v.id) {
      lists[k] = String(v.id);
    } else {
      throw new Error('Pick a Google Tasks list for each card.');
    }
  });
  s.lists = lists;
  try {
    const shopTitle = lists.shop ? (Tasks.Tasklists.get(lists.shop).title || '') : '';
    s.shopBaseName = shopTitle.replace(/\s*·\s*Week of .*$/i, '').trim() || 'Shopping';
  } catch (err) { s.shopBaseName = 'Shopping'; }

  // Extra calendars
  const tagsUsed = {};
  s.calendars = (input.calendars || []).filter(c => c && c.id).slice(0, MAX_EXTRA_CALENDARS).map((c, i) => {
    let tag = /^x\d+$/.test(c.tag || '') && !tagsUsed[c.tag] ? c.tag : 'x' + (i + 1);
    while (tagsUsed[tag]) tag = 'x' + (Number(tag.slice(1)) + 1);
    tagsUsed[tag] = true;
    return { id: String(c.id), tag: tag, label: str(c.label, 20) || 'Calendar', color: color(c.color, 'gold'),
             strip: str(c.strip, 60), hideLocation: !!c.hideLocation };
  });
  s.schoolTag = input.schoolTag !== false;

  const pt = input.points || {};
  s.points = { enabled: pt.enabled !== false, perTask: num(pt.perTask, 10, 1, 100), clearBonus: num(pt.clearBonus, 25, 0, 500),
               goal: num(pt.goal, 100, 10, 10000), rewardEmail: email(pt.rewardEmail) };
  const de = input.dailyEmail || {};
  s.dailyEmail = { enabled: !!de.enabled, hour: num(de.hour, 7, 0, 23) };
  s.reminders = { enabled: !!(input.reminders && input.reminders.enabled) };
  s.shopping = { weeklyReset: !(input.shopping && input.shopping.weeklyReset === false),
                 source: fromAnyList ? 'anylist' : 'google', anylistName: str(input.shopping && input.shopping.anylistName, 80) };
  if (fromAnyList && !s.shopping.anylistName) throw new Error('Pick which AnyList list to show.');
  s.parentList = { source: parentFromAnyList ? 'anylist' : 'google', anylistName: str(input.parentList && input.parentList.anylistName, 80) };
  if (parentFromAnyList && !s.parentList.anylistName) throw new Error('Pick which AnyList list to show as your list.');
  const b = input.budget || {};
  s.budget = { enabled: !!b.enabled, monthly: num(b.monthly, 1000, 1, 1000000),
               cardAlerts: !!b.cardAlerts, alertQuery: str(b.alertQuery, 300), storeWords: str(b.storeWords, 600) || prev.budget.storeWords };
  const w = input.weather || {};
  const zip = str(w.zip, 10).replace(/\D/g, '').slice(0, 5);
  s.weather = { enabled: w.enabled !== false, zip: zip.length === 5 ? zip : (prev.weather.zip || '02176') };
  if (s.weather.enabled && !geocodeZip_(s.weather.zip)) throw new Error('Could not find ZIP code ' + s.weather.zip + ' for the weather.');
  const lk = input.look || {};
  const pics = (Array.isArray(lk.backgrounds) ? lk.backgrounds : String(lk.backgrounds || '').split(/\s+/))
    .map(u => String(u).trim()).filter(Boolean);
  const badPic = pics.find(u => !/^https:\/\/[^\s"'()<>\\]+$/i.test(u) || u.length > 600);
  if (badPic) throw new Error('Each background picture must be a web address starting with https:// (this one isn\'t: ' + badPic.slice(0, 60) + ')');
  s.look = { backgrounds: pics.slice(0, 20), rotate: ['off', 'hour', 'day'].indexOf(lk.rotate) >= 0 ? lk.rotate : 'day',
             glass: ['clear', 'light', 'frosted'].indexOf(lk.glass) >= 0 ? lk.glass : 'clear' };

  PropertiesService.getScriptProperties().setProperty('SETTINGS', JSON.stringify(s));
  CacheService.getScriptCache().remove('lists');
  if (s.budget.enabled) budgetSheet_();
  installTriggers_(s);
  return { ok: true };
}

/* ============================================================
 * GOOGLE TASKS
 * ============================================================ */

/** The three lists from settings, checked to still exist. */
function lists_(s) {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('lists');
  if (cached) return JSON.parse(cached);
  const out = { missing: [] };
  const label = { parent: parentListTitle_(s), kids: s.titles.kids || 'Kids', shop: 'Shopping' };
  ['parent', 'kids', 'shop'].forEach(k => {
    if (k === 'shop' && s.shopping.source === 'anylist') return;
    if (k === 'parent' && s.parentList.source === 'anylist') return;
    const id = s.lists[k];
    try {
      const l = id ? Tasks.Tasklists.get(id) : null;
      if (l) out[k] = { id: l.id, title: l.title };
      else out.missing.push(label[k]);
    } catch (err) { out.missing.push(label[k]); }
  });
  cache.put('lists', JSON.stringify(out), 600);
  return out;
}

function allTasks_(listId) {
  const out = [];
  let pageToken;
  do {
    // showHidden is needed to see tasks checked off in the phone app
    const r = Tasks.Tasks.list(listId, { showCompleted: true, showHidden: true, maxResults: 100, pageToken: pageToken });
    (r.items || []).forEach(t => { if (t.title && t.title.trim()) out.push(t); });
    pageToken = r.nextPageToken;
  } while (pageToken);
  out.sort((a, b) => String(a.position).localeCompare(String(b.position)));
  return out;
}

function doneAt_(t) {
  return (t.status === 'completed' && t.completed) ? new Date(t.completed).getTime() : 0;
}

/** Parent's list: open tasks, plus ones checked off today. */
function simpleTasks_(listId, since) {
  return allTasks_(listId)
    .filter(t => t.status !== 'completed' || doneAt_(t) >= since)
    .map(t => ({ id: t.id, text: t.title.trim(), done: t.status === 'completed', due: dueStr_(t) }));
}

/** Kids' list: open tasks, plus ones checked off this week. */
function kidsFromAll_(all, weekStart, s) {
  return all
    .filter(t => t.status !== 'completed' || doneAt_(t) >= weekStart)
    .map(t => {
      const w = whoOf_(t.title, s.kids);
      return { id: t.id, text: w.text, who: w.who, done: t.status === 'completed', doneAt: doneAt_(t), due: dueStr_(t) };
    });
}

/** Shopping: open items, plus ones checked off this week. */
function shopTasks_(listId, weekStart) {
  const carried = JSON.parse(PropertiesService.getScriptProperties().getProperty('CARRIED_IDS') || '[]');
  return allTasks_(listId)
    .filter(t => t.status !== 'completed' || doneAt_(t) >= weekStart)
    .map(t => ({ id: t.id, text: t.title.trim(), done: t.status === 'completed', carried: carried.indexOf(t.id) >= 0 }));
}

/* ---------- Who is a task or event for? ---------- */

const WORD_ = 'a-z0-9\\u00C0-\\u024F';
function escRe_(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function nameRe_(name, flags) {
  return new RegExp('(^|[^' + WORD_ + '])' + escRe_(String(name).toLowerCase()) + '(?=$|[^' + WORD_ + '])', flags || '');
}

/**
 * "Ava: rake leaves"        -> Ava's task, text "rake leaves"
 * "Ava & Ben: dishes"       -> shared by Ava and Ben
 * "All: clean the garage"   -> shared task (also "Everyone:", "Kids:", "Both:")
 * "Help Ben with homework"  -> Ben's task (only one name mentioned)
 * "Take out trash"          -> shared task (no name)
 */
function whoOf_(title, kids) {
  const raw = String(title).trim();
  const low = raw.toLowerCase();
  const pre = raw.match(/^\s*([^:\-–—]{1,60}?)\s*[:\-–—]\s*(.+)$/);
  if (pre) {
    const head = pre[1].toLowerCase().trim();
    if (/^(all|everyone|everybody|kids|both)$/.test(head)) return { who: 'all', text: pre[2] };
    const inHead = kids.filter(k => nameRe_(k.name).test(head));
    if (inHead.length) {
      let rest = head;
      inHead.forEach(k => { rest = rest.replace(nameRe_(k.name, 'g'), '$1 '); });
      if (!rest.replace(/&|\+|,|\/|\band\b/g, ' ').trim()) {
        const who = inHead.length === kids.length ? 'all' : inHead.map(k => k.id).join(',');
        return { who: who, text: pre[2] };
      }
    }
  }
  const named = kids.filter(k => nameRe_(k.name).test(low));
  if (named.length === 1) return { who: named[0].id, text: raw };
  return { who: 'all', text: raw };
}

/** 'all' -> every kid's id; 'k1,k3' -> ['k1','k3']; 'k2' -> ['k2'] */
function kidsOf_(who, s) {
  if (who === 'all') return s.kids.map(k => k.id);
  return String(who).split(',').filter(id => s.kids.some(k => k.id === id));
}

function dueStr_(t) {
  return t.due ? String(t.due).slice(0, 10) : '';   // 'YYYY-MM-DD'
}

/* ============================================================
 * CALENDAR
 * ============================================================ */

function getEvents_(s) {
  const start = startOfDay_(new Date());
  const end = new Date(start);
  end.setDate(end.getDate() + 7);

  const out = eventsFrom_(CalendarApp.getDefaultCalendar(), start, end, null, s);
  s.calendars.forEach(c => {
    if (String(c.id).indexOf(APPLE_PREFIX) === 0) {        // an Apple (iCloud) calendar
      appleEvents_(String(c.id).slice(APPLE_PREFIX.length), start, end).forEach(ev => out.push(extraEvent_(ev, c)));
      return;
    }
    let cal = null;
    try { cal = CalendarApp.getCalendarById(c.id); } catch (err) { cal = null; }
    if (cal) out.push.apply(out, eventsFrom_(cal, start, end, c, s));
  });
  return out.sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start));
}

/** Events from one calendar. Extra calendars color every event with that calendar's tag. */
/** Applies an extra calendar's label, color and title clean-up to one event. */
function extraEvent_(ev, extra) {
  let title = ev.title, where = ev.where;
  if (extra.strip) {
    const cut = title.toLowerCase().indexOf(extra.strip.toLowerCase());
    if (cut >= 0) title = (title.slice(0, cut) + title.slice(cut + extra.strip.length)).replace(/^[\s\-–—:·]+|[\s\-–—:·]+$/g, '') || title;
  }
  if (extra.hideLocation) where = '';
  return { title: title, allDay: ev.allDay, start: ev.start, end: ev.end, where: where, who: extra.tag };
}

function eventsFrom_(cal, start, end, extra, s) {
  return cal.getEvents(start, end)
    .filter(ev => {
      try { return ev.getMyStatus() !== CalendarApp.GuestStatus.NO; } catch (err) { return true; }
    })
    .map(ev => {
      let title = ev.getTitle() || '(No title)';
      let where = ev.getLocation() || '';
      let who;
      if (extra) {
        if (extra.strip) {
          const cut = title.toLowerCase().indexOf(extra.strip.toLowerCase());
          if (cut >= 0) title = (title.slice(0, cut) + title.slice(cut + extra.strip.length)).replace(/^[\s\-–—:·]+|[\s\-–—:·]+$/g, '') || title;
        }
        if (extra.hideLocation) where = '';
        who = extra.tag;
      } else {
        const named = s.kids.filter(k => nameRe_(k.name).test(title.toLowerCase()));
        if (named.length === 1) who = named[0].id;
        else if (named.length > 1) who = 'all';
        else if (s.schoolTag && SCHOOL_RE.test(title)) who = 'school';
        else who = 'parent';
      }
      return {
        title: title,
        allDay: ev.isAllDayEvent(),
        start: (ev.isAllDayEvent() ? ev.getAllDayStartDate() : ev.getStartTime()).getTime(),
        end: (ev.isAllDayEvent() ? ev.getAllDayEndDate() : ev.getEndTime()).getTime(),
        where: where,
        who: who
      };
    });
}

/**
 * Every 15 minutes: keeps points counting even when the screen is off, and (if turned on)
 * puts kids' tasks with a due date on your calendar so their phones get a reminder.
 */
function syncKidReminders() {
  const s = getSettings_();
  if (!s) return;
  const L = lists_(s).kids;
  if (!L) return;
  const all = allTasks_(L.id);
  if (s.points.enabled) updatePoints_(all, s);
  if (!s.reminders.enabled) return;

  const props = PropertiesService.getScriptProperties();
  const map = JSON.parse(props.getProperty('TASK_EVENTS') || '{}');
  const cal = CalendarApp.getDefaultCalendar();
  const seen = {};

  all.forEach(t => {
    if (t.status === 'completed' || !t.due) return;
    const w = whoOf_(t.title, s.kids);
    const ids = kidsOf_(w.who, s);
    const kids = s.kids.filter(k => ids.indexOf(k.id) >= 0);
    const names = kids.map(k => k.name).join(' & ');
    const emails = kids.map(k => k.email).filter(Boolean).join(',');
    const title = names + ': ' + w.text;
    const d = String(t.due).slice(0, 10).split('-');
    const day = new Date(+d[0], +d[1] - 1, +d[2]);
    seen[t.id] = true;

    const existing = map[t.id] ? safeEvent_(cal, map[t.id].eventId) : null;
    if (existing && map[t.id].title === title && map[t.id].day === dueStr_(t)) return;
    if (existing) existing.deleteEvent();

    const opts = { description: 'From the ' + s.title + ' task list. Check it off on the hub or your phone.' };
    if (emails) { opts.guests = emails; opts.sendInvites = true; }
    const ev = cal.createAllDayEvent(title, day, opts);
    map[t.id] = { eventId: ev.getId(), title: title, day: dueStr_(t) };
  });

  // Remove events for tasks that are done or gone
  Object.keys(map).forEach(id => {
    if (seen[id]) return;
    const ev = safeEvent_(cal, map[id].eventId);
    if (ev) ev.deleteEvent();
    delete map[id];
  });
  props.setProperty('TASK_EVENTS', JSON.stringify(map));
}

function safeEvent_(cal, id) {
  try { return cal.getEventById(id); } catch (err) { return null; }
}

/* ============================================================
 * SUNDAY RESET + DAILY EMAIL
 * ============================================================ */

/** Sunday just after midnight: carry over unchecked items, clear checked ones, put the week's date on the list. */
function weeklyReset() {
  const s = getSettings_();
  if (!s || !s.shopping.weeklyReset) return;
  const L = lists_(s).shop;
  if (!L) return;
  const open = allTasks_(L.id).filter(t => t.status !== 'completed').map(t => t.id);
  PropertiesService.getScriptProperties().setProperty('CARRIED_IDS', JSON.stringify(open));
  Tasks.Tasks.clear(L.id);
  const label = Utilities.formatDate(new Date(), tz_(), 'MMM d');
  Tasks.Tasklists.patch({ title: (s.shopBaseName || 'Shopping') + ' · Week of ' + label }, L.id);
  CacheService.getScriptCache().remove('lists');
}

/** Each morning: every kid with an email address gets their open tasks (skipped if they have none). */
function dailyKidsEmail() {
  const s = getSettings_();
  if (!s || !s.dailyEmail.enabled) return;
  const L = lists_(s).kids;
  if (!L) return;
  const all = allTasks_(L.id);
  const points = s.points.enabled ? updatePoints_(all, s) : null;
  const tasks = kidsFromAll_(all, startOfWeek_().getTime(), s);
  const kidsUrl = (PropertiesService.getScriptProperties().getProperty('BASE_URL') || ScriptApp.getService().getUrl()) + '?k=' + PropertiesService.getScriptProperties().getProperty('KIDS_KEY');
  const today = Utilities.formatDate(new Date(), tz_(), 'EEEE, MMMM d');

  s.kids.forEach(kid => {
    if (!kid.email) return;
    const open = tasks.filter(t => kidsOf_(t.who, s).indexOf(kid.id) >= 0 && !t.done);
    if (!open.length) return;
    const ptsLine = points && points[kid.id]
      ? ' · You have ' + points[kid.id].pts + ' of ' + s.points.goal + ' points toward your next surprise.' : '';
    const rows = open.map(t =>
      '<li style="margin:0 0 10px">' + esc_(t.text) +
      (t.due ? ' <span style="color:#8A847A">(due ' + esc_(prettyDay_(t.due)) + ')</span>' : '') +
      (kidsOf_(t.who, s).length > 1 ? ' <span style="color:#8A847A">(shared)</span>' : '') + '</li>'
    ).join('');
    const html =
      '<div style="font-family:Arial,sans-serif;font-size:16px;color:#3A3631;max-width:520px">' +
      '<p style="font-size:20px;margin:0 0 6px"><b>Good morning, ' + esc_(kid.name) + '!</b></p>' +
      '<p style="margin:0 0 16px;color:#6B655B">' + today + ptsLine + '</p>' +
      '<ul style="padding-left:20px;margin:0 0 20px">' + rows + '</ul>' +
      '<p><a href="' + kidsUrl + '" style="color:#284E8E;font-weight:bold">Open your list and check things off</a></p>' +
      '</div>';
    MailApp.sendEmail({
      to: kid.email,
      subject: kid.name + "'s tasks for " + today + ' (' + open.length + ')',
      htmlBody: html,
      name: s.title
    });
  });
}

/* ============================================================
 * POINTS
 * Points build up until the goal (default 100). Then you get an email so you can
 * plan a surprise, and that kid's extra points carry into the next round.
 * ============================================================ */

/**
 * Looks at the kids' list and updates each kid's points:
 *   + perTask for each task checked off (shared tasks count for every kid)
 *   - perTask if a task gets unchecked again
 *   + clearBonus once a kid has cleared every task on their list (taken back if a task is unchecked)
 * Safe to call often: each task is only ever counted once.
 */
function updatePoints_(all, s) {
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return pointsSummary_(JSON.parse(props.getProperty('POINTS') || 'null'), s);

  const earned = [];
  let st;
  try {
    st = JSON.parse(props.getProperty('POINTS') || 'null');
    const now = Date.now();
    const kids = s.kids.map(k => k.id);
    const firstRun = !st;
    // First run: this week's checked-off tasks count, older ones don't.
    if (!st) st = { since: startOfWeek_().getTime(), bank: {}, rewards: {}, lastReward: {}, bonus: {}, armedAt: {}, awarded: {} };
    kids.forEach(k => { st.bank[k] = st.bank[k] || 0; st.rewards[k] = st.rewards[k] || 0; });

    const P = s.points.perTask, B = s.points.clearBonus;
    const add = (k, n) => { st.bank[k] = Math.max(0, (st.bank[k] || 0) + n); };
    const open = {};
    kids.forEach(k => { open[k] = 0; });

    all.forEach(t => {
      const ks = kidsOf_(whoOf_(t.title, s.kids).who, s);
      const done = t.status === 'completed';
      if (!done) ks.forEach(k => { open[k]++; });
      const a = st.awarded[t.id];
      if (done && !a && doneAt_(t) >= st.since) {
        ks.forEach(k => add(k, P));
        st.awarded[t.id] = { w: ks, p: P, at: doneAt_(t) };
      } else if (!done && a) {
        a.w.forEach(k => {
          add(k, -(a.p || P));
          if (st.bonus[k] === 'used') { add(k, -B); st.bonus[k] = 'armed'; st.armedAt[k] = now; }
        });
        delete st.awarded[t.id];
      }
    });

    // Clear-your-list bonus: only after checking off at least one task since the list last had open items
    kids.forEach(k => {
      if (open[k] > 0) {
        if (st.bonus[k] !== 'armed') { st.bonus[k] = 'armed'; st.armedAt[k] = now; }
      } else if (st.bonus[k] === 'armed' && !firstRun) {
        const didSome = Object.keys(st.awarded).some(id => st.awarded[id].w.indexOf(k) >= 0 && st.awarded[id].at >= (st.armedAt[k] || 0));
        if (didSome) { add(k, B); st.bonus[k] = 'used'; }
      }
    });

    // Reached the goal: email you, start the next round
    kids.forEach(k => {
      while (st.bank[k] >= s.points.goal) {
        st.bank[k] -= s.points.goal;
        st.rewards[k]++;
        st.lastReward[k] = now;
        earned.push(k);
      }
    });

    // Keep the record small: forget tasks finished more than 2 weeks ago
    const cutoff = now - 14 * 864e5;
    Object.keys(st.awarded).forEach(id => { if (st.awarded[id].at < cutoff) delete st.awarded[id]; });
    if (st.since < cutoff) st.since = cutoff;

    props.setProperty('POINTS', JSON.stringify(st));
  } finally {
    lock.releaseLock();
  }
  earned.forEach(k => {
    try { sendRewardEmail_(k, st, s); } catch (err) { console.error('Reward email failed: ' + err); }
  });
  return pointsSummary_(st, s);
}

function pointsSummary_(st, s) {
  const out = {};
  s.kids.forEach(kid => {
    const k = kid.id;
    const last = st && st.lastReward ? st.lastReward[k] : 0;
    out[k] = {
      pts: st ? (st.bank[k] || 0) : 0,
      goal: s.points.goal,
      rewards: st ? (st.rewards[k] || 0) : 0,
      justEarned: !!(last && Date.now() - last < 24 * 36e5)   // shows "Surprise earned!" for a day
    };
  });
  return out;
}

function sendRewardEmail_(k, st, s) {
  const kid = s.kids.filter(x => x.id === k)[0];
  if (!kid) return;
  const to = s.points.rewardEmail || Session.getEffectiveUser().getEmail();
  const html =
    '<div style="font-family:Arial,sans-serif;font-size:16px;color:#3A3631;max-width:520px">' +
    '<p style="font-size:22px;margin:0 0 10px"><b>' + esc_(kid.name) + ' just reached ' + s.points.goal + ' points!</b></p>' +
    '<p style="margin:0 0 10px">Time to plan a surprise. This is ' + esc_(kid.name) + "'s surprise #" + st.rewards[k] + '.</p>' +
    '<p style="margin:0;color:#6B655B">' + esc_(kid.name) + ' starts the next round with ' + (st.bank[k] || 0) + ' points.</p>' +
    '</div>';
  MailApp.sendEmail({
    to: to,
    subject: kid.name + ' earned ' + s.points.goal + ' points: time for a surprise!',
    htmlBody: html,
    name: s.title
  });
}

/** Run from the editor to see where the points stand. */
function showPoints() {
  const s = getSettings_();
  if (!s) { Logger.log('Finish the setup screen first.'); return; }
  const sum = pointsSummary_(JSON.parse(PropertiesService.getScriptProperties().getProperty('POINTS') || 'null'), s);
  s.kids.forEach(k => Logger.log(k.name + ': ' + sum[k.id].pts + ' / ' + sum[k.id].goal + '  (surprises so far: ' + sum[k.id].rewards + ')'));
}

/** Run from the editor to start everyone's points over at zero. */
function resetPoints() {
  PropertiesService.getScriptProperties().deleteProperty('POINTS');
  Logger.log('Points reset. They start counting again from this week.');
}

/* ============================================================
 * GROCERY BUDGET (optional)
 * ============================================================ */

/** Spending log lives in a Google Sheet in your Drive, so you can fix or delete any line. */
function budgetSheet_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SHEET_ID');
  let ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (err) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('Family Hub – Grocery Spending');
    const sh = ss.getSheets()[0];
    sh.setName('Spending');
    sh.appendRow(['Date', 'Amount', 'Store / note', 'Source', 'Gmail message ID']);
    sh.setFrozenRows(1);
    sh.getRange('B:B').setNumberFormat('$#,##0.00');
    props.setProperty('SHEET_ID', ss.getId());
  }
  return ss.getSheetByName('Spending') || ss.getSheets()[0];
}

function budgetSummary_(s) {
  const sh = budgetSheet_();
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const weeks = new Array(Math.ceil(daysInMonth / 7)).fill(0);
  let spent = 0;

  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(r => {
      const d = r[0] instanceof Date ? r[0] : new Date(r[0]);
      const amt = parseFloat(r[1]);
      if (isNaN(d) || isNaN(amt) || d.getFullYear() !== y || d.getMonth() !== m) return;
      spent += amt;
      weeks[Math.min(weeks.length - 1, Math.floor((d.getDate() - 1) / 7))] += amt;
    });
  }
  const monthly = s.budget.monthly;
  const expected = monthly * now.getDate() / daysInMonth;
  return {
    month: Utilities.formatDate(now, tz_(), 'MMMM'),
    budget: monthly,
    spent: Math.round(spent * 100) / 100,
    weeks: weeks.map(v => Math.round(v * 100) / 100),
    weekPace: Math.round(monthly * 7 / daysInMonth),
    onPace: spent <= expected
  };
}

/**
 * Hourly (if turned on): reads recent card-alert emails and logs purchases at grocery stores.
 * Turn on "email me for every purchase" alerts in your card's app for this to work.
 */
function scanCardAlerts() {
  const s = getSettings_();
  if (!s || !s.budget.enabled || !s.budget.cardAlerts || !s.budget.alertQuery) return;
  const words = s.budget.storeWords.split(',').map(w => w.trim().toLowerCase()).filter(Boolean);
  const skip = /(offer|statement|reward|earn|cash ?back|payment (received|due|scheduled)|autopay|points)/i;
  const sh = budgetSheet_();
  const seen = {};
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 5, sh.getLastRow() - 1, 1).getValues().forEach(r => { if (r[0]) seen[r[0]] = true; });
  }
  GmailApp.search('(' + s.budget.alertQuery + ') newer_than:3d', 0, 50).forEach(thread => {
    thread.getMessages().forEach(msg => {
      const id = msg.getId();
      if (seen[id]) return;
      const subject = msg.getSubject() || '';
      if (skip.test(subject)) return;
      const text = (subject + ' ' + msg.getPlainBody()).replace(/\s+/g, ' ');
      const low = text.toLowerCase();
      const store = words.find(w => low.indexOf(w) >= 0);
      if (!store) return;
      const amt = text.match(/\$\s?(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})/);
      if (!amt) return;
      const amount = parseFloat(amt[1].replace(/,/g, ''));
      if (!(amount > 0 && amount < 2000)) return;
      sh.appendRow([msg.getDate(), amount, titleCase_(store), 'Card alert', id]);
      seen[id] = true;
    });
  });
}

/* ============================================================
 * APPLE (iCLOUD) CALENDARS — read privately over CalDAV with an
 * Apple app-specific password. The password stays in this project's
 * private settings and is never sent to any screen.
 * ============================================================ */

const ICLOUD_ROOT = 'https://caldav.icloud.com/';
const APPLE_PREFIX = 'apple:';

function appleCreds_() {
  const p = PropertiesService.getScriptProperties();
  const user = p.getProperty('APPLE_USER'), pass = p.getProperty('APPLE_PW');
  return user && pass ? { user: user, pass: pass } : null;
}

/* Apps Script can't send PROPFIND/REPORT, so these go through the small Cloudflare relay
   (apple-relay/ in the repo). Its address and key live in Secrets.gs, which is never committed. */
function davMethod_(url, method, depth, body, creds) {
  if (typeof RELAY_URL === 'undefined' || !RELAY_URL) throw new Error('The Apple calendar relay is not set up yet.');
  const res = UrlFetchApp.fetch(RELAY_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-relay-key': RELAY_KEY },
    payload: JSON.stringify({ url: url, method: method, depth: depth, body: body || '', user: creds.user, pass: creds.pass }),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    let why = ''; try { why = JSON.parse(res.getContentText()).error || ''; } catch (err) { why = ''; }
    throw new Error('The Apple calendar relay answered ' + res.getResponseCode() + (why ? ' (' + why + ')' : '') + ' for ' + url.replace(/^https:\/\/([^\/]+).*/, '$1') + '.');
  }
  return JSON.parse(res.getContentText());
}

function xmlUnesc_(s) {
  return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16))).replace(/&amp;/g, '&');
}
/** Inner text of every <tag> (any namespace prefix) in an XML string. */
function xmlAll_(xml, tag) {
  const re = new RegExp('<(?:[\\w-]+:)?' + tag + '\\b[^>]*?(?:/>|>([\\s\\S]*?)</(?:[\\w-]+:)?' + tag + '>)', 'g');
  const out = []; let m;
  while ((m = re.exec(xml))) out.push(m[1] == null ? '' : m[1]);
  return out;
}
function xmlOne_(xml, tag) { const a = xmlAll_(xml, tag); return a.length ? a[0] : null; }
function absUrl_(href, base) {
  href = xmlUnesc_(href.trim());
  if (/^https?:/i.test(href)) return href;
  const m = /^(https?:\/\/[^\/]+)/i.exec(base);
  return m[1] + href;
}

/** Finds the calendars in an iCloud account. Throws a plain-language error if it can't. */
function appleDiscover_(creds) {
  const DAV = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"';
  let r = davMethod_(ICLOUD_ROOT, 'PROPFIND', 0, '<d:propfind ' + DAV + '><d:prop><d:current-user-principal/></d:prop></d:propfind>', creds);
  if (r.code === 401 || r.code === 403) throw new Error('Apple didn\'t accept that Apple ID and app-specific password.');
  if (r.code >= 400) throw new Error('Couldn\'t reach iCloud (error ' + r.code + ').');
  const principalHref = xmlOne_(xmlOne_(r.text, 'current-user-principal') || '', 'href');
  if (!principalHref) throw new Error('iCloud answered in an unexpected way (no account found).');
  const principal = absUrl_(principalHref, ICLOUD_ROOT);

  r = davMethod_(principal, 'PROPFIND', 0, '<d:propfind ' + DAV + '><d:prop><c:calendar-home-set/></d:prop></d:propfind>', creds);
  const homeHref = xmlOne_(xmlOne_(r.text, 'calendar-home-set') || '', 'href');
  if (!homeHref) throw new Error('iCloud answered in an unexpected way (no calendars folder).');
  const home = absUrl_(homeHref, principal);

  r = davMethod_(home, 'PROPFIND', 1, '<d:propfind ' + DAV + ' xmlns:a="http://apple.com/ns/ical/"><d:prop><d:displayname/><d:resourcetype/>' +
    '<c:supported-calendar-component-set/><a:calendar-color/></d:prop></d:propfind>', creds);
  const cals = [];
  xmlAll_(r.text, 'response').forEach(resp => {
    const type = xmlOne_(resp, 'resourcetype') || '';
    if (!/<(?:[\w-]+:)?calendar\b/.test(type)) return;
    const comps = xmlOne_(resp, 'supported-calendar-component-set');
    if (comps != null && comps.indexOf('VEVENT') < 0) return;     // reminders lists, not calendars
    const href = xmlOne_(resp, 'href');
    const name = xmlUnesc_(xmlOne_(resp, 'displayname') || '').trim();
    if (href) cals.push({ url: absUrl_(href, home), name: name || 'Apple calendar' });
  });
  return cals;
}

/* ---------- reading events ---------- */

function icsUnesc_(s) { return String(s).replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim(); }

/** Splits an iCalendar text into VEVENTs: [{ PROP: [{ params, value }] }] */
function icsEvents_(ics) {
  const lines = String(ics).replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const events = []; let cur = null, depth = 0;
  lines.forEach(line => {
    if (/^BEGIN:VEVENT$/i.test(line)) { cur = {}; depth = 0; return; }
    if (!cur) return;
    if (/^BEGIN:/i.test(line)) { depth++; return; }          // VALARM etc.
    if (/^END:VEVENT$/i.test(line)) { events.push(cur); cur = null; return; }
    if (/^END:/i.test(line)) { depth--; return; }
    if (depth > 0) return;
    const m = /^([A-Za-z0-9-]+)((?:;[^:]*)?):(.*)$/.exec(line);
    if (!m) return;
    const params = {};
    (m[2] || '').split(';').slice(1).forEach(p => { const i = p.indexOf('='); if (i > 0) params[p.slice(0, i).toUpperCase()] = p.slice(i + 1).replace(/^"|"$/g, ''); });
    const k = m[1].toUpperCase();
    (cur[k] = cur[k] || []).push({ params: params, value: m[3] });
  });
  return events;
}

/** Wall-clock time in a time zone -> milliseconds. */
function wallMs_(y, mo, d, h, mi, s, tz) {
  const pad = n => (n < 10 ? '0' : '') + n;
  const str = y + '-' + pad(mo) + '-' + pad(d) + ' ' + pad(h) + ':' + pad(mi) + ':' + pad(s);
  try { return Utilities.parseDate(str, tz, 'yyyy-MM-dd HH:mm:ss').getTime(); }
  catch (err) { return Utilities.parseDate(str, tz_(), 'yyyy-MM-dd HH:mm:ss').getTime(); }
}

/** An ICS date value -> { allDay, y, mo, d, h, mi, s, tz } (wall time in tz, or UTC when tz is 'UTC'). */
function icsTime_(p) {
  const v = p.value.trim();
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/.exec(v);
  if (!m) return null;
  const allDay = !m[4] || p.params.VALUE === 'DATE';
  return { allDay: allDay, y: +m[1], mo: +m[2], d: +m[3], h: +(m[4] || 0), mi: +(m[5] || 0), s: +(m[6] || 0),
           tz: allDay ? tz_() : (m[7] ? 'UTC' : (p.params.TZID || tz_())) };
}
function timeMs_(t) {
  return t.tz === 'UTC' ? Date.UTC(t.y, t.mo - 1, t.d, t.h, t.mi, t.s) : wallMs_(t.y, t.mo, t.d, t.h, t.mi, t.s, t.tz);
}
function durationMs_(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v).trim());
  if (!m) return 0;
  const ms = (((+(m[2] || 0) * 7 + +(m[3] || 0)) * 24 + +(m[4] || 0)) * 60 + +(m[5] || 0)) * 60000 + +(m[6] || 0) * 1000;
  return m[1] === '-' ? -ms : ms;
}

const WEEKDAYS_ = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Wall dates (as UTC-midnight day numbers) on which a recurring event happens, from its first day up to lastDay. */
function rruleDays_(rule, first, lastDay) {
  const r = {};
  rule.split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) r[p.slice(0, i).toUpperCase()] = p.slice(i + 1).toUpperCase(); });
  const freq = r.FREQ, interval = Math.max(1, +(r.INTERVAL || 1)), count = r.COUNT ? +r.COUNT : 0;
  let until = Infinity;
  if (r.UNTIL) { const u = /^(\d{4})(\d{2})(\d{2})/.exec(r.UNTIL); if (u) until = Date.UTC(+u[1], +u[2] - 1, +u[3]); }
  const byday = r.BYDAY ? r.BYDAY.split(',').map(x => { const m = /^([+-]?\d+)?([A-Z]{2})$/.exec(x); return m ? { n: m[1] ? +m[1] : 0, wd: WEEKDAYS_.indexOf(m[2]) } : null; }).filter(Boolean) : null;
  const bymonthday = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : null;
  const bymonth = r.BYMONTH ? r.BYMONTH.split(',').map(Number) : null;
  const DAY = 864e5;
  const f = new Date(first);
  const fy = f.getUTCFullYear(), fm = f.getUTCMonth(), fd = f.getUTCDate(), fwd = f.getUTCDay();
  const wkst = WEEKDAYS_.indexOf(r.WKST || 'MO');
  const weekStart = t => t - ((new Date(t).getUTCDay() - wkst + 7) % 7) * DAY;
  const firstWeek = weekStart(first);
  const nthOk = (date, b) => {
    if (date.getUTCDay() !== b.wd) return false;
    if (!b.n) return true;
    const dim = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    const idx = Math.floor((date.getUTCDate() - 1) / 7) + 1, fromEnd = Math.floor((dim - date.getUTCDate()) / 7) + 1;
    return b.n > 0 ? idx === b.n : fromEnd === -b.n;
  };
  const mdOk = (date, list) => {
    const dim = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    return list.some(n => n > 0 ? date.getUTCDate() === n : date.getUTCDate() === dim + n + 1);
  };
  const out = []; let n = 0;
  const stop = Math.min(lastDay, until, first + 30 * 366 * DAY);
  for (let t = first; t <= stop; t += DAY) {
    const date = new Date(t), y = date.getUTCFullYear(), mo = date.getUTCMonth();
    let ok = false;
    if (freq === 'DAILY') ok = Math.round((t - first) / DAY) % interval === 0 && (!byday || byday.some(b => b.wd === date.getUTCDay())) && (!bymonth || bymonth.indexOf(mo + 1) >= 0);
    else if (freq === 'WEEKLY') ok = Math.round((weekStart(t) - firstWeek) / (7 * DAY)) % interval === 0 &&
      (byday ? byday.some(b => b.wd === date.getUTCDay()) : date.getUTCDay() === fwd);
    else if (freq === 'MONTHLY') {
      const months = (y - fy) * 12 + mo - fm;
      ok = months % interval === 0 && (byday ? byday.some(b => nthOk(date, b)) : bymonthday ? mdOk(date, bymonthday) : date.getUTCDate() === fd);
    } else if (freq === 'YEARLY') {
      const inMonth = bymonth ? bymonth.indexOf(mo + 1) >= 0 : mo === fm;
      ok = (y - fy) % interval === 0 && inMonth &&
        (byday ? byday.some(b => nthOk(date, b)) : bymonthday ? mdOk(date, bymonthday) : date.getUTCDate() === fd);
    }
    if (t === first) ok = true;                               // the first date always counts
    if (!ok) continue;
    n++;
    if (count && n > count) break;
    out.push(t);
  }
  return out;
}

/** Events between start and end (Dates) from iCalendar text, in the hub's raw shape. */
function icsToEvents_(ics, start, end) {
  const s0 = start.getTime(), e0 = end.getTime(), DAY = 864e5;
  const vevents = icsEvents_(ics);
  const one = (ev, k) => ev[k] && ev[k][0];
  const overrides = {};      // uid -> { originalStartMs: event }
  const masters = [];
  vevents.forEach(ev => {
    if (one(ev, 'RECURRENCE-ID')) {
      const rid = icsTime_(one(ev, 'RECURRENCE-ID')); const uid = (one(ev, 'UID') || {}).value || '';
      if (rid) (overrides[uid] = overrides[uid] || {})[timeMs_(rid)] = ev;
    } else masters.push(ev);
  });
  const out = [];
  const emit = (ev, startMs, endMs, allDay) => {
    if (/^CANCELLED$/i.test(((one(ev, 'STATUS') || {}).value || '').trim())) return;
    if (startMs < e0 && endMs > s0) {
      out.push({ title: icsUnesc_((one(ev, 'SUMMARY') || {}).value || '') || '(No title)', where: icsUnesc_((one(ev, 'LOCATION') || {}).value || ''),
                 allDay: allDay, start: startMs, end: endMs });
    }
  };
  const lengthOf = (ev, st) => {
    const de = one(ev, 'DTEND'), du = one(ev, 'DURATION');
    if (de) { const t = icsTime_(de); if (t) return timeMs_(t) - timeMs_(st); }
    if (du) return durationMs_(du.value);
    return st.allDay ? DAY : 0;
  };
  const plain = ev => {
    const st = icsTime_(one(ev, 'DTSTART')); if (!st) return;
    const a = timeMs_(st);
    emit(ev, a, a + Math.max(lengthOf(ev, st), 0), st.allDay);
  };
  masters.forEach(ev => {
    const st = icsTime_(one(ev, 'DTSTART') || { value: '', params: {} });
    if (!st) return;
    const uid = (one(ev, 'UID') || {}).value || '';
    const rr = one(ev, 'RRULE');
    if (!rr) { plain(ev); return; }
    const len = Math.max(lengthOf(ev, st), 0);
    const ex = {};
    (ev.EXDATE || []).forEach(p => p.value.split(',').forEach(v => { const t = icsTime_({ value: v, params: p.params }); if (t) ex[timeMs_(t)] = true; }));
    const firstDay = Date.UTC(st.y, st.mo - 1, st.d);
    const lastDay = Math.floor(e0 / DAY) * DAY + 2 * DAY;
    rruleDays_(rr.value, firstDay, lastDay).forEach(day => {
      const d = new Date(day);
      const occ = Object.assign({}, st, { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate() });
      const a = timeMs_(occ);
      if (ex[a]) return;
      const o = overrides[uid] && overrides[uid][a];
      if (o) return;                                          // drawn from its own changed copy below
      emit(ev, a, a + len, st.allDay);
    });
  });
  Object.keys(overrides).forEach(uid => Object.keys(overrides[uid]).forEach(k => plain(overrides[uid][k])));
  return out;
}

/** Events from one Apple calendar for the hub's week. Cached for 10 minutes; never breaks the hub. */
function appleEvents_(url, start, end) {
  const cache = CacheService.getScriptCache();
  const ck = 'ap_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, url + start.getTime()));
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const creds = appleCreds_();
  if (!creds) return [];
  const z = d => Utilities.formatDate(d, 'UTC', "yyyyMMdd'T'HHmmss'Z'");
  const body = '<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data/></d:prop>' +
    '<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="' + z(start) + '" end="' + z(end) + '"/>' +
    '</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>';
  try {
    const r = davMethod_(url, 'REPORT', 1, body, creds);
    const props = PropertiesService.getScriptProperties();
    if (r.code >= 400) { props.setProperty('APPLE_ERR', 'iCloud said ' + r.code + ' on ' + Utilities.formatDate(new Date(), tz_(), 'MMM d h:mm a')); return []; }
    props.deleteProperty('APPLE_ERR');
    let out = [];
    xmlAll_(r.text, 'calendar-data').forEach(ics => { out = out.concat(icsToEvents_(xmlUnesc_(ics), start, end)); });
    const json = JSON.stringify(out);
    if (json.length < 90000) cache.put(ck, json, 600);
    return out;
  } catch (err) { return []; }
}

/* ---------- called from the setup screen ---------- */

/** Saves the Apple ID + app-specific password after checking they work. Returns the Apple calendars. */
function appleConnect(key, user, pass) {
  if (auth_(key) !== 'hub') throw new Error('Not allowed');
  user = String(user || '').trim(); pass = String(pass || '').replace(/\s+/g, '');
  if (!user || !pass) throw new Error('Type your Apple ID and the app-specific password.');
  const cals = appleDiscover_({ user: user, pass: pass });
  const props = PropertiesService.getScriptProperties();
  props.setProperty('APPLE_USER', user);
  props.setProperty('APPLE_PW', pass);
  props.setProperty('APPLE_CALS', JSON.stringify(cals));
  props.deleteProperty('APPLE_ERR');
  return appleCalList_(cals);
}

/** Forgets the Apple password and takes the Apple calendars off the hub. */
function appleDisconnect(key) {
  if (auth_(key) !== 'hub') throw new Error('Not allowed');
  const props = PropertiesService.getScriptProperties();
  ['APPLE_USER', 'APPLE_PW', 'APPLE_CALS', 'APPLE_ERR'].forEach(k => props.deleteProperty(k));
  const s = getSettings_();
  if (s) { s.calendars = s.calendars.filter(c => String(c.id).indexOf(APPLE_PREFIX) !== 0); props.setProperty('SETTINGS', JSON.stringify(s)); }
  return { ok: true };
}

function appleCalList_(cals) { return (cals || []).map(c => ({ id: APPLE_PREFIX + c.url, name: c.name + ' (Apple)', apple: true })); }

/** What the setup screen may know about Apple: never the password. */
function appleStatus_() {
  const p = PropertiesService.getScriptProperties();
  const user = p.getProperty('APPLE_USER');
  let cals = JSON.parse(p.getProperty('APPLE_CALS') || '[]');
  const creds = appleCreds_();
  if (creds) { try { cals = appleDiscover_(creds); p.setProperty('APPLE_CALS', JSON.stringify(cals)); } catch (err) { /* keep the last list */ } }
  return { connected: !!creds, user: user || '', error: p.getProperty('APPLE_ERR') || '', calendars: creds ? appleCalList_(cals) : [] };
}

/* ============================================================
 * ANYLIST — the grocery list can come from the AnyList app (read-only).
 * AnyList has no official API; the Cloudflare relay signs in with the
 * AnyList login saved there (apple-relay/anylist.js) and reads the list.
 * ============================================================ */

function anylistCall_(listName) {
  if (typeof RELAY_URL === 'undefined' || !RELAY_URL) throw new Error('The relay is not set up yet.');
  const res = UrlFetchApp.fetch(RELAY_URL.replace(/\/+$/, '') + '/anylist', {
    method: 'post', contentType: 'application/json', headers: { 'x-relay-key': RELAY_KEY },
    payload: JSON.stringify({ list: listName || '' }), muteHttpExceptions: true
  });
  let body = {};
  try { body = JSON.parse(res.getContentText()); } catch (err) { body = {}; }
  if (res.getResponseCode() !== 200) throw new Error(body.error || ('AnyList relay answered ' + res.getResponseCode()));
  return body;
}

/** An AnyList list as hub items (only what's still open). Cached 3 minutes; on trouble shows the last good copy. */
function anylistItems_(listName) {
  const cache = CacheService.getScriptCache();
  const ck = 'al_' + listName;
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const props = PropertiesService.getScriptProperties();
  try {
    const r = anylistCall_(listName);
    if (!r.list) throw new Error('No AnyList list named "' + listName + '". Lists found: ' + (r.lists || []).join(', '));
    const out = {
      title: r.list.name,
      // AnyList keeps every checked-off item around, so show only what is still to buy
      items: r.list.items.filter(it => !it.checked).map((it, i) => ({
        id: 'al' + i,
        text: it.name + (it.quantity ? ' (' + it.quantity + ')' : '') + (it.details ? ' · ' + it.details : ''),
        done: !!it.checked, carried: false
      }))
    };
    const json = JSON.stringify(out);
    if (json.length < 90000) { cache.put(ck, json, 180); props.setProperty('AL_LAST_' + listName.slice(0, 60), json); }
    return out;
  } catch (err) {
    const last = JSON.parse(props.getProperty('AL_LAST_' + String(listName).slice(0, 60)) || 'null') || { title: listName || 'AnyList', items: [] };
    last.error = String(err && err.message || err);
    return last;
  }
}

/** For the setup screen: the names of your AnyList lists (or why they can't be read). */
function anylistLists(key) {
  if (auth_(key) !== 'hub') throw new Error('Not allowed');
  try { return { lists: anylistCall_('').lists || [] }; }
  catch (err) { return { lists: [], error: String(err && err.message || err) }; }
}

/* ============================================================
 * WEATHER — free, no sign-up: Zippopotam.us finds the ZIP code,
 * Open-Meteo (open-meteo.com) gives the forecast
 * ============================================================ */

/** { name, lat, lon } for a US ZIP code, remembered after the first look-up. */
function geocodeZip_(zip) {
  const props = PropertiesService.getScriptProperties();
  const saved = JSON.parse(props.getProperty('GEO') || '{}');
  if (saved[zip]) return saved[zip];
  try {
    const res = UrlFetchApp.fetch('https://api.zippopotam.us/us/' + encodeURIComponent(zip), { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;
    const place = (JSON.parse(res.getContentText()).places || [])[0];
    if (!place) return null;
    saved[zip] = { name: place['place name'], lat: Number(place.latitude), lon: Number(place.longitude) };
    props.setProperty('GEO', JSON.stringify(saved));
    return saved[zip];
  } catch (err) { return null; }
}

/** Current conditions and the next 7 days. Fetched at most every 15 minutes; a failure never breaks the hub. */
function weather_(zip) {
  const cache = CacheService.getScriptCache();
  const ck = 'wx_' + zip;
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  try {
    const g = geocodeZip_(zip);
    if (!g) return null;
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + g.lat + '&longitude=' + g.lon +
      '&current=temperature_2m,apparent_temperature,weather_code,is_day' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&temperature_unit=fahrenheit&forecast_days=7&timezone=' + encodeURIComponent(tz_());
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;
    const out = weatherFrom_(g.name, JSON.parse(res.getContentText()));
    cache.put(ck, JSON.stringify(out), 900);
    return out;
  } catch (err) { return null; }
}

/** Turns Open-Meteo's answer into what the screen draws. */
function weatherFrom_(place, d) {
  const r = Math.round;
  return {
    place: place,
    now: { temp: r(d.current.temperature_2m), feels: r(d.current.apparent_temperature), code: d.current.weather_code, day: d.current.is_day === 1 },
    days: d.daily.time.map((date, i) => ({
      date: date, code: d.daily.weather_code[i], hi: r(d.daily.temperature_2m_max[i]), lo: r(d.daily.temperature_2m_min[i]),
      rain: d.daily.precipitation_probability_max[i] == null ? null : r(d.daily.precipitation_probability_max[i])
    }))
  };
}

/** Run from the editor to check the weather works. */
function testWeather() {
  const s = getSettings_() || defaultSettings_();
  Logger.log(JSON.stringify(weather_(s.weather.zip), null, 2));
}


/* ============================================================
 * SETUP — run once from the editor
 * ============================================================ */

function setup() {
  if (typeof Tasks === 'undefined') {
    Logger.log('STOP: the Google Tasks service is missing. Paste in appsscript.json from the repo ' +
               '(or click Services + > Google Tasks API > Add), save, and run setup again.');
    return;
  }
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('HUB_KEY')) props.setProperty('HUB_KEY', Utilities.getUuid().replace(/-/g, ''));
  if (!props.getProperty('KIDS_KEY')) props.setProperty('KIDS_KEY', Utilities.getUuid().replace(/-/g, ''));

  // Touch each service once so Google asks for every permission now, not later.
  Tasks.Tasklists.list({ maxResults: 1 });
  CalendarApp.getDefaultCalendar();
  geocodeZip_((getSettings_() || defaultSettings_()).weather.zip);   // asks for the "connect to outside services" permission (weather)
  const myTz = CalendarApp.getDefaultCalendar().getTimeZone();
  if (myTz !== tz_()) {
    Logger.log('NOTE: this project\'s time zone is ' + tz_() + ' but your calendar uses ' + myTz + '. ' +
               'Fix it under Project Settings (gear icon) > Time zone, so the Sunday reset and morning emails run at the right hour.');
  }
  const s = getSettings_();
  if (s) installTriggers_(s);
  Logger.log('Setup done. Next: Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone). Then run showLinks.');
}

/** After deploying, run this to get your links. */
function showLinks() {
  const props = PropertiesService.getScriptProperties();
  const base = props.getProperty('BASE_URL') || ScriptApp.getService().getUrl();
  if (!base) { Logger.log('Deploy the web app first (Deploy > New deployment > Web app).'); return; }
  if (/\/dev$/.test(base)) Logger.log('NOTE: these are test links that only work for you. Open your hub once from its published link, then run showLinks again.');
  if (!props.getProperty('HUB_KEY')) { Logger.log('Run setup first.'); return; }
  Logger.log('HUB LINK (keep private; open it on your TV):  ' + base + '?k=' + props.getProperty('HUB_KEY'));
  Logger.log('KIDS PHONE LINK:                              ' + base + '?k=' + props.getProperty('KIDS_KEY'));
  Logger.log('SETUP SCREEN (change settings later):         ' + base + '?k=' + props.getProperty('HUB_KEY') + '&view=setup');
}

/** Run to send today's kid emails right now, as a test. */
function testKidsEmail() { dailyKidsEmail(); }

function installTriggers_(s) {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  if (s.shopping.weeklyReset) ScriptApp.newTrigger('weeklyReset').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(0).nearMinute(5).create();
  if (s.dailyEmail.enabled && s.kids.some(k => k.email)) ScriptApp.newTrigger('dailyKidsEmail').timeBased().everyDays(1).atHour(s.dailyEmail.hour).create();
  if (s.budget.enabled && s.budget.cardAlerts && s.budget.alertQuery) ScriptApp.newTrigger('scanCardAlerts').timeBased().everyHours(1).create();
  if (s.points.enabled || s.reminders.enabled) ScriptApp.newTrigger('syncKidReminders').timeBased().everyMinutes(15).create();
}

/* ============================================================
 * HELPERS
 * ============================================================ */

function startOfDay_(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

function startOfWeek_() {
  const d = startOfDay_(new Date());
  d.setDate(d.getDate() - d.getDay());   // back to Sunday
  return d;
}

function prettyDay_(ymd) {
  const p = ymd.split('-');
  return Utilities.formatDate(new Date(+p[0], +p[1] - 1, +p[2]), tz_(), 'EEE MMM d');
}

function titleCase_(s) { return s.replace(/\b\w/g, c => c.toUpperCase()); }

function esc_(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

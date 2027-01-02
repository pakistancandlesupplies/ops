// PCS Operations — staff app (raw material department)
{
const CFG = window.PCS_CONFIG;
const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey);

const ROLE_LABEL = { owner: 'Owner', manager: 'Manager', packing: 'Workshop', rider: 'Rider', courier: 'Leopards' };
const ST = { new: 'New order', printed: 'Printed', packed: 'Packed', ready: 'Label on', dispatched: 'Handed over', delivered: 'Delivered', returned: 'Returned', cancelled: 'Cancelled' };
const FLOW = ['new', 'printed', 'packed', 'ready', 'dispatched', 'delivered'];
const CH = { PCS: 'PCS', RB: 'Raheel Bhai', Soyhouse: 'Soyhouse', Daraz: 'Daraz', Client: 'Rameez client', Candle: 'Candle dept (Asif)' };
const RT = { rider: 'Own rider', local: 'Local courier', rickshaw: 'Rickshaw', postex: 'PostEx', leopards: 'Leopards', pickup: 'Customer pickup', daraz: 'Daraz' };
const RIDER_RT = ['rider', 'local', 'rickshaw'];
// Who has the parcel now, in words. A Daraz parcel goes workshop → rider → Daraz, so its last stage means "given to Daraz", not "customer got it".
const HAND = { rider: 'rider', local: 'local courier', rickshaw: 'rickshaw', postex: 'PostEx', leopards: 'Leopards', daraz: 'Daraz', pickup: 'customer' };
const handTo = o => 'Handed over to ' + (HAND[o.route] || 'courier');
const doneName = o => o.channel === 'Daraz' ? 'Handed over to Daraz' : o.route === 'pickup' ? 'Collected by customer' : 'Delivered';
const stName = o => o.stage === 'dispatched' ? handTo(o) : o.stage === 'delivered' ? doneName(o) : ST[o.stage];
const SERVICES = ['Economy', 'Overnight', 'Overland', 'Flex Economy', 'Leopard Box'];
const PLACES = ['Workshop (Saeed)', 'Asif (candle unit)', 'Godown', 'Raheel Bhai ghar (Amynabad)', 'Bank', 'Customer'];
const WAIT_FROM = ['Godown', 'Asif (candle unit)', 'Purchase', 'Other'];
const REASONS = ['Out of stock', 'Wrong or incomplete address', 'Customer not answering phone', 'Payment not confirmed', 'Customer cancelled', 'Other reason'];
const FAIL = ['Customer not available', 'Phone off / not answering', 'Address not found', 'Customer asked for later', 'Customer refused', 'No time left today', 'Other'];
const EXP = ['Petrol', 'Bike repair / puncture', 'Carton / packing material', 'Item bought for workshop', 'Parking / toll', 'Other'];
const TK = { delivery: 'Delivery', pickup: 'Pickup', errand: 'Errand (chakkar)', exchange: 'Exchange / return' };
const PAY = { cash: 'Cash', online: 'Online transfer', cheque: 'Cheque', none: 'No payment' };
const LOGK = { contact: 'Contacted customer', out: 'Duty finished (Out)', arrived: 'In · reached workshop', start_route: 'Round started', delivered: 'Delivered', failed: 'Not delivered', handed: 'Handed over', task_done: 'Done', task_failed: 'Not done', end_route: 'Round finished' };
const LATE = { new: 180, printed: 120, packed: 120, ready: 240 };
const COD_LIMIT = 30000;
const TRACK_URL = 'https://leopardscourier.com/leopards-tracking';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ts = v => new Date(v).getTime();
const ago = v => { const m = Math.round((Date.now() - ts(v)) / 60000); if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; const h = Math.floor(m / 60); return h < 24 ? h + (h > 1 ? ' hrs' : ' hr') + ' ago' : Math.floor(h / 24) + (h >= 48 ? ' days' : ' day') + ' ago'; };
const dur = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' hr ' + (m % 60) + ' min'; };
const clock = v => new Date(v).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const rs = n => 'Rs ' + Number(n || 0).toLocaleString('en-PK');
const amt = o => Number(o.amount) > 0 ? rs(o.amount) : '<span class="warn">Amount pending</span>';
const listAmt = o => { if (!(Number(o.amount) > 0)) return '<span class="mute">—</span>'; const d = typeof dueAmt === 'function' && o.cod ? dueAmt(o) : Number(o.amount);
  return Math.abs(d - Number(o.amount)) >= 1 ? `<b>${rs(d)}</b><div class="meta" style="font-size:11px">of ${rs(o.amount)}</div>` : rs(o.amount); };
const pkDate = v => new Date(v).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
const todayPK = () => pkDate(Date.now());
const dayLabel = d => d === todayPK() ? 'Today' : new Date(d + 'T12:00:00').toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short' });
const hm = v => v ? new Date(v).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' }) : '—';
const today = v => v && pkDate(v) === todayPK();
const isAdmin = () => me && (me.role === 'owner' || me.role === 'manager');
const late = o => LATE[o.stage] && !o.blocked && o.stock_status !== 'short' && (Date.now() - ts(o.stage_at)) / 60000 > LATE[o.stage];
const hot = o => o.blocked || late(o);
const find = id => orders.find(o => o.id === Number(id));
const findT = id => tasks.find(t => t.id === Number(id));
const urgentFirst = (a, b) => (b.urgent - a.urgent) || ts(a.created_at) - ts(b.created_at);
const waNum = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '92' + d.slice(1); else if (d.length === 10 && d.startsWith('3')) d = '92' + d; return d; };
const tkNo = o => o.route === 'leopards' ? String(o.tracking || '').replace(/^\s*KI/i, '') : String(o.tracking || '');
const trackMsg = o => custMsg(o);
// Latest courier tracking, as written on the order (track_state / track_place / track_time)
function trackLine(o) {
  if (!o.track_state) return null;
  const P = esc0(o.track_place || ''), via = P && !(o.city || '').toLowerCase().includes(P.toLowerCase()), t = o.track_time ? ` (${o.track_time})` : '', R = { leopards: 'Leopards Courier', postex: 'PostEx' }[o.route] || 'the courier';
  return {
    booked: [`Your parcel is booked with ${R} and will be picked up by the courier shortly.`, `Aapka parcel ${R} par book ho gaya hai, courier jald pick kar lega.`],
    on_way: [`Your parcel has left Karachi and is on its way ${via ? 'via ' + P : 'to ' + P}${t}.`, `Aapka parcel Karachi se nikal chuka hai aur ${via ? P + ' ke raaste aa raha hai' : P + ' ki taraf raaste mein hai'}${t}.`],
    at_hub: [`Your parcel has reached the ${P} hub${t}.`, `Aapka parcel ${P} hub par pahonch gaya hai${t}.`],
    reached_city: [`Your parcel has reached ${P}${t} and will be out for delivery soon.`, `Aapka parcel ${P} pahonch gaya hai${t}, jald delivery ke liye niklega.`],
    waiting_delivery: [`Your parcel has reached the ${P} hub and is waiting for delivery${t}.`, `Aapka parcel ${P} hub par pahonch gaya hai aur delivery ka intezar hai${t}.`]
  }[o.track_state] || null;
}
const esc0 = v => String(v);
// Latest-status message for the customer (copy → paste in their chat). No customer name, no KI.
function custMsg(o) {
  const C = o.channel === 'PCS' ? '*PAKISTAN CANDLE SUPPLIES* · ' : '', R = { leopards: 'Leopards Courier', postex: 'PostEx', local: 'courier' }, tk = tkNo(o);
  let en, ur;
  if (o.stage === 'cancelled') { en = 'Your order has been cancelled.'; ur = 'Aapka order cancel kar diya gaya hai.'; }
  else if (o.stage === 'returned') { en = 'Your parcel has come back to us. Please reply here so we can arrange delivery again.'; ur = 'Aapka parcel hamein wapas mil gaya hai. Dobara delivery ke liye yahan reply kar dein.'; }
  else if (o.stage === 'delivered') { en = o.route === 'pickup' ? 'Your order has been collected. Thank you for shopping with us!' : 'Your order has been delivered. Thank you for shopping with us!'; ur = o.route === 'pickup' ? 'Aapka order collect ho gaya hai. Hum se khareedari ka shukriya!' : 'Aapka order deliver ho gaya hai. Hum se khareedari ka shukriya!'; }
  else if (o.blocked && /pay|payment|paise|raqam/i.test(o.block_reason || '')) { en = 'Your order is ready, but we have not received the payment yet. Please send the payment and share the screenshot here.'; ur = 'Aapka order tayyar hai, lekin payment abhi tak nahi mili. Meharbani kar ke payment bhej kar screenshot yahan share kar dein.'; }
  else if (o.blocked) { en = 'Your order is on hold for a moment. Our team will update you shortly.'; ur = 'Aapka order thori der ke liye ruka hua hai. Hamari team jald aapko update degi.'; }
  else if (o.stage === 'dispatched') {
    if (RIDER_RT.includes(o.route)) { en = 'Your order is out for delivery and will reach you today.'; ur = 'Aapka order delivery ke liye nikal chuka hai aur aaj aap tak pohanch jayega.'; }
    else if (o.route === 'daraz' || o.channel === 'Daraz') { en = 'Your order has been handed over to Daraz for delivery.'; ur = 'Aapka order delivery ke liye Daraz ke hawale kar diya gaya hai.'; }
    else { const tr = trackLine(o), tl = `\nCourier: ${R[o.route] || 'Courier'}` + (tk ? `\nTracking number: ${tk}` : '');
      en = (tr ? tr[0] : `Your order has been dispatched via ${R[o.route] || 'courier'}.`) + tl + (o.route === 'leopards' && tk ? `\nTrack: ${TRACK_URL}` : '');
      ur = (tr ? tr[1] : `Aapka order ${R[o.route] || 'courier'} se rawana ho gaya hai.`) + tl; }
  }
  else if (o.stage === 'ready' && o.route === 'pickup') { en = 'Your order is packed and ready for collection.'; ur = 'Aapka order pack ho kar collection ke liye tayyar hai.'; }
  else if (['packed', 'ready'].includes(o.stage)) { en = 'Your order is packed and will be dispatched soon.'; ur = 'Aapka order pack ho gaya hai aur jald rawana kar diya jayega.'; }
  else if (o.stock_status === 'short') { en = 'Your order is being prepared. One item is being arranged; we will update you as soon as it is dispatched.'; ur = 'Aapka order tayyar ho raha hai. Ek item ka intezam ho raha hai; rawana hote hi hum aapko update denge.'; }
  else { en = 'We have received your order and it is being prepared.'; ur = 'Aapka order hamein mil gaya hai aur tayyar ho raha hai.'; }
  return `${C}Order ${o.code}\n\n${en}\n\n________________________________\n\n${ur}`;
}

let rplan = null; // rider's round plan: { ids: [order ids in the order he will go], tids: [task ids] }
let rhide = (() => { try { return localStorage.getItem('rhide') === '1'; } catch { return false; } })();
let alerts = [], rscr = 'today', rdt = 'all', rds = 'all';
let me = null, orders = [], cash = [], tasks = [], rlog = [], files = [], pays = [], cp = [], cd = {};
let flashId = 0, wzone = 'all', tab = 'workshop', wtab = 'all', wsrc = 'all', f = { ch: 'all', st: 'all', rt: 'all', q: '' };
let ksub = 'orders', lsub = 'orders', hstep = 'work', msub = 'all';
let ohide = (() => { try { return localStorage.getItem('ohide') === '1'; } catch { return false; } })(), ohideR = (() => { try { return localStorage.getItem('ohideR') === '1'; } catch { return false; } })(), ozone = 'all', otile = 'all', opage = 0, oper = 50, of = { ch: 'all', rt: 'all', q: '' }, holdR = [];
let sec = 'parcels', people = [], att = [], petty = [], rday = todayPK(), rview = 'list', rsub = 'sum', rdays = [];

function toast(msg, undoId) { const t = $('toast'); t.innerHTML = esc(msg) + (undoId ? ` <button class="undob" data-undo="${undoId}">↶ Undo</button>` : ''); t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), undoId ? 10000 : 3500); }

// ---------- Auth ----------
async function start() {
  const { data } = await sb.auth.getSession();
  if (data.session) await enter(); else showLogin();
}
function showLogin() { $('shell').hidden = true; $('login').hidden = false; }
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const u = $('lu').value.trim().toLowerCase(), p = $('lp').value;
  $('lerr').textContent = '';
  const { error } = await sb.auth.signInWithPassword({ email: `${u}@${CFG.loginDomain}`, password: p });
  if (error) { $('lerr').textContent = 'Wrong username or password.'; return; }
  await enter();
});
$('logout').addEventListener('click', async () => { await sb.auth.signOut(); me = null; showLogin(); });
$('refresh').addEventListener('click', () => load());

async function enter() {
  const { data: u } = await sb.auth.getUser();
  const { data, error } = await sb.from('profiles').select('*').eq('id', u.user.id).single();
  if (error || !data || !data.active) { await sb.auth.signOut(); showLogin(); $('lerr').textContent = 'This account is not active.'; return; }
  me = data;
  if (me.role === 'manager') sec = 'orders';
  $('login').hidden = true; $('shell').hidden = false;
  $('whoName').textContent = me.display_name; $('whoRole').textContent = ROLE_LABEL[me.role] || me.role;
  await load();
  const re = () => { clearTimeout(enter.t); enter.t = setTimeout(load, 500); };
  const ch = sb.channel('live');
  ['orders', 'rider_cash', 'attendance', 'petty_cash', 'rider_tasks', 'rider_log', 'print_files', 'order_alerts'].forEach(t => ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, re));
  ch.subscribe();
  setInterval(render, 60000);
  // phone: live link drops when the app is in the background — reload when it comes back, and every 2 minutes
  let lastLoad = Date.now();
  const myV = (document.querySelector('script[src*="app.js"]')?.src.match(/v=([\w]+)/) || [])[1];
  const newVer = async () => { try { const h = await (await fetch('index.html?t=' + Date.now(), { cache: 'no-store' })).text(); const v = (h.match(/app\.js\?v=([\w]+)/) || [])[1];
    if (myV && v && v !== myV && !sheet.classList.contains('on')) { location.reload(); return true; } } catch (_) {} return false; };
  const fresh = async () => { if (document.visibilityState === 'visible' && Date.now() - lastLoad > 15000) { lastLoad = Date.now(); if (!(await newVer())) load(); } };
  document.addEventListener('visibilitychange', fresh); window.addEventListener('focus', fresh); window.addEventListener('online', fresh);
  setInterval(() => { if (document.visibilityState === 'visible') { lastLoad = Date.now(); load(); } }, 120000);
}

async function load() {
  if (me.role === 'courier') {
    const { data, error } = await sb.rpc('courier_parcels');
    if (error) return toast('Could not load parcels. Check internet.');
    cp = data || []; return render();
  }
  const { data, error } = await sb.from('orders').select('*').order('created_at', { ascending: false }).limit(500);
  if (error) { toast('Could not load orders. Check internet.'); return; }
  orders = data;
  const day = isAdmin() ? rday : todayPK();
  const s = new Date(day + 'T00:00:00+05:00'), e = new Date(s.getTime() + 864e5);
  const recent = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 19) + 'Z';
  const q = {
    pp: sb.from('people').select('*').eq('active', true).order('sort'),
    aa: sb.from('attendance').select('*').gte('day', amon + '-01'),
    ap: sb.from('att_punches').select('*').eq('day', todayPK()).order('at'),
    pc: sb.from('petty_cash').select('*').order('created_at', { ascending: false }).limit(1000),
    hr: sb.from('hold_reasons').select('*').eq('active', true).order('sort').order('label'),
    tk: sb.from('rider_tasks').select('*').or(`status.in.(open,onroute),done_at.gte.${recent}`).order('created_at', { ascending: false }).limit(300)
  };
  if (me.role !== 'packing') {
    q.rl = sb.from('rider_log').select('*').eq('day', day).order('created_at');
    q.rc = sb.from('rider_cash').select('*').gte('created_at', s.toISOString()).lt('created_at', e.toISOString()).order('created_at', { ascending: false });
    q.cd = sb.rpc('rider_cash_day', { p_day: day });
  }
  if (me.role !== 'rider') q.pf = sb.from('print_files').select('*').or(`done.eq.false,created_at.gte.${new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19)}Z`).order('created_at', { ascending: false });
  if (isAdmin()) { q.py = sb.from('courier_payments').select('*').order('created_at', { ascending: false }); q.rd = sb.rpc('rider_days', { p_days: 14 }); q.al = sb.from('order_alerts').select('*').eq('status', 'pending').order('created_at'); }
  const keys = Object.keys(q), res = await Promise.all(Object.values(q));
  const r = Object.fromEntries(keys.map((k, i) => [k, res[i].data]));
  people = r.pp || []; att = r.aa || []; punches = r.ap || []; petty = r.pc || []; tasks = r.tk || [];
  rlog = r.rl || []; cash = r.rc || []; cd = r.cd || {}; files = r.pf || []; pays = r.py || []; rdays = r.rd || []; holdR = r.hr || [];
  const prevA = alerts.length; alerts = r.al || [];
  if (alerts.length > prevA && prevA >= 0 && load.done) toast(`⚠ Return customer order held: ${alerts[alerts.length - 1].code}`);
  load.done = true;
  render();
}

async function rpc(fn, args, okMsg) {
  document.body.classList.add('busy');
  const { data, error } = await sb.rpc(fn, args);
  document.body.classList.remove('busy');
  if (error) { toast(error.message); return false; }
  const stepFns = ['move_order', 'stock_check', 'item_arrived', 'qc_items', 'qc_media', 'qc_skip', 'pack_done', 'slip_done', 'postex_handed', 'courier_book'];
  if (okMsg) toast(okMsg, stepFns.includes(fn) && args?.p_order ? Number(args.p_order) : 0);
  close();
  // fast path: one order changed -> fetch just that order, keep the page where it is
  const oid = Number(args?.p_order);
  if (oid && orders.some(o => o.id === oid)) {
    const { data: fresh } = await sb.from('orders').select('*').eq('id', oid).single();
    if (fresh) { orders = orders.map(o => o.id === oid ? fresh : o); flashId = oid; render(); setTimeout(() => { flashId = 0; }, 1500); return data ?? true; }
  }
  await load(); return data ?? true;
}

// ---------- Location, files, images ----------
function getPos() {
  if (!navigator.geolocation) return Promise.resolve({});
  return new Promise(r => navigator.geolocation.getCurrentPosition(
    p => r({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }), () => r({}),
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }));
}
const gp = p => ({ p_lat: p.lat ?? null, p_lng: p.lng ?? null, p_acc: p.acc ?? null });
const mapLink = (lat, lng) => lat ? `<a class="linkb" target="_blank" rel="noopener" href="https://maps.google.com/?q=${lat},${lng}">Map</a>` : '<span class="meta">no location</span>';

function compress(file, max = 1000) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toBlob(b => res(b), 'image/jpeg', 0.75); URL.revokeObjectURL(img.src); };
    img.onerror = () => res(null);
    img.src = URL.createObjectURL(file);
  });
}
// photos are uploaded the moment they are picked (see pickFiles); Save only uses the uploaded paths
const pendWait = async () => { for (let i = 0; i < 600 && pendBusy > 0; i++) await new Promise(r => setTimeout(r, 200)); };
async function uploadAll(inputId, folder) { await pendWait(); const out = (pend[inputId] || []).map(x => x.path).filter(Boolean); pendClear(inputId); return out; }
async function upload(inputId, folder) { await pendWait(); const x = (pend[inputId] || [])[0]; pendClear(inputId); return x?.path || null; }
async function uploadFile(file, folder) {
  if (!file) return null;
  let blob = file, type = file.type || 'application/octet-stream', ext = (file.name.split('.').pop() || 'bin').toLowerCase();
  if (type.startsWith('image/')) { blob = (await compress(file, 1400)) || file; type = 'image/jpeg'; ext = 'jpg'; }
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: type });
  if (error) { toast('Upload failed: ' + error.message); return null; }
  return path;
}
const urlCache = {};
async function hydrate(root = document) {
  const els = [...root.querySelectorAll('[data-img],[data-href]')];
  const need = [...new Set(els.map(e => e.dataset.img || e.dataset.href).filter(p => p && !urlCache[p]))];
  if (need.length) { const { data } = await sb.storage.from('photos').createSignedUrls(need, 3600); (data || []).forEach(d => { if (d.signedUrl) urlCache[d.path] = d.signedUrl; }); }
  els.forEach(e => { const u = urlCache[e.dataset.img || e.dataset.href]; if (!u) return; if (e.dataset.img) e.src = u; else e.href = u; });
}
const isVid = p => /\.(mp4|mov|webm|m4v|3gp|mkv)$/i.test(p || '');
const img = p => !p ? '' : isVid(p) ? `<video class="thumb" data-img="${esc(p)}" data-view="${esc(p)}" muted playsinline preload="metadata"></video><span class="vtag">▶ Video</span>` : `<img class="thumb" data-img="${esc(p)}" data-view="${esc(p)}" alt="Photo">`;
// full-screen viewer: tap a photo / video to open it, then Share (WhatsApp etc.) or Save
async function openViewer(path) {
  if (!urlCache[path]) { const { data } = await sb.storage.from('photos').createSignedUrl(path, 3600); if (data?.signedUrl) urlCache[path] = data.signedUrl; }
  const u = urlCache[path]; if (!u) return toast('Could not open the file');
  const v = $('viewer') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'viewer' }));
  v.innerHTML = `<div class="vw-top"><button class="btn ghost sm" data-vclose>✕ Close</button><span></span>
    <button class="btn sky sm" data-vshare="${esc(path)}">Share</button><a class="btn ghost sm" href="${u}" download target="_blank" rel="noopener">Save</a></div>
    <div class="vw-body">${isVid(path) ? `<video src="${u}" controls autoplay playsinline></video>` : `<img src="${u}" alt="Photo">`}</div>`;
  if (!v.classList.contains('on')) history.pushState({ m: 'viewer' }, '');
  v.classList.add('on');
}
async function shareFile(path) {
  const u = urlCache[path]; if (!u) return;
  try {
    const blob = await fetch(u).then(r => r.blob());
    const name = path.split('/').pop() || (isVid(path) ? 'video.mp4' : 'photo.jpg');
    const file = new File([blob], name, { type: blob.type || (isVid(path) ? 'video/mp4' : 'image/jpeg') });
    if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click();
    toast('Saved — now send it from WhatsApp');
  } catch (e) { if (e?.name !== 'AbortError') window.open(u, '_blank'); }
}
const fileLink = (p, label = 'Open file') => p ? `<a class="linkb" data-href="${esc(p)}" target="_blank" rel="noopener">${label}</a>` : '';
function loadScript(src) { return new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }

// Read tracking number (barcode, then text) and payable amount from a Leopards slip photo
async function scanSlip(file, status) {
  let tracking = null, charge = null;
  try {
    if ('BarcodeDetector' in window) {
      const bd = new BarcodeDetector({ formats: ['code_128', 'code_39', 'qr_code'] });
      const codes = await bd.detect(await createImageBitmap(file));
      const c = codes.map(x => x.rawValue).find(v => /^[A-Z]{2}\d{8,}$/.test(v));
      if (c) { tracking = c; status('Tracking read from barcode. Reading charges…'); }
    }
  } catch (e) { /* barcode reader not available */ }
  try {
    await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
    const big = await compress(file, 1800);
    const { data: { text } } = await window.Tesseract.recognize(big || file, 'eng');
    const t = text.toUpperCase();
    if (!tracking) { const m = t.match(/K\s?[IL1|]\s?((?:\d\s?){10})/); if (m) tracking = 'KI' + m[1].replace(/\s/g, ''); }
    const p = t.match(/PAYABLE\s*AMOUNT\D{0,10}([\d,]{2,7})/); if (p) charge = Number(p[1].replace(/,/g, ''));
  } catch (e) { /* text reader failed: user types it */ }
  return { tracking, charge };
}

// ---------- Cards ----------
function track(o) {
  const i = FLOW.indexOf(o.stage), bad = o.stage === 'returned' || o.stage === 'cancelled';
  return `<div class="trk${bad ? ' bad' : ''}">${FLOW.map((s, k) => `<i class="${bad || k <= i ? 'on' : ''}"></i>`).join('')}<span>${stName(o)}</span></div>`;
}
function card(o, extra = '') {
  return `<div class="card st-${o.stage}${hot(o) ? ' hot' : ''}">
    <button style="all:unset;cursor:pointer;display:grid;gap:6px" data-open="${o.id}" aria-label="${esc(o.code)} details">
    <div class="row"><span class="id">${esc(o.code)}</span><span><b>${esc(o.customer)}</b></span>${o.urgent ? '<span class="pill urg">URGENT</span>' : ''}${isAdmin() ? `<span class="sp amt">${amt(o)}</span>` : ''}</div>
    <div class="tags"><span class="tag ch-${o.channel}">${CH[o.channel] || o.channel}</span>${o.route ? `<span class="tag rt-${o.route}">${RT[o.route]}${o.courier_service ? ' · ' + esc(o.courier_service) : ''}</span>` : ['ready', 'dispatched', 'delivered'].includes(o.stage) ? '<span class="tag rt-none">Medium?</span>' : ''}${isAdmin() ? `<span class="tag ${o.cod ? 'cod' : 'paid'}">${o.cod ? 'COD' : 'Online'}</span>` : ''}${o.slip_on && o.stage === 'ready' ? '<span class="tag paid">Slip on</span>' : ''}</div>
    <div class="stw">${stepper(o)}</div>
    <div class="meta">${esc(o.city)}${o.tracking && isAdmin() ? ' · ' + esc(o.tracking) : ''} · ${ago(o.stage_at)}</div>
    ${['dispatched', 'delivered'].includes(o.stage) && !o.route && isAdmin() ? '<div class="warn">Medium not set (PostEx / Leopards / rider / local?)</div>' : ''}
    ${o.instructions ? `<div class="meta"><b>Note:</b> ${esc(o.instructions)}</div>` : ''}
    ${o.stock_status === 'short' ? `<div class="warn">Waiting for item${o.wait_from ? ' from ' + esc(o.wait_from) : ''}: ${esc(o.wait_note)}</div>` : ''}
    ${o.blocked ? `<div class="warn">${isAdmin() ? 'On hold' : 'Problem'}: ${esc(o.block_reason)}${o.block_note ? ' · ' + esc(o.block_note) : ''}</div>` : late(o) ? `<div class="warn">Delayed: no update for ${ago(o.stage_at).replace(' ago', '')}</div>` : ''}
    </button>${extra}</div>`;
}
const listOf = (arr, fn = o => card(o), empty = 'Nothing here right now') => arr.length ? `<div class="list">${arr.map(fn).join('')}</div>` : `<div class="empty">${empty}</div>`;

function taskCard(t, extra = '') {
  const pay = t.collect === 'cash' ? `Collect ${rs(t.collect_amount)}` : t.collect === 'cheque' ? 'Collect cheque' : '';
  const stt = { open: '', onroute: '<span class="pill st">On route</span>', done: '<span class="pill ok">Done</span>', failed: '<span class="pill cod">Not done</span>', cancelled: '<span class="pill">Cancelled</span>' }[t.status];
  return `<div class="card${t.urgent && ['open', 'onroute'].includes(t.status) ? ' hot' : ''}">
    <div class="row"><b>${esc(t.title)}</b>${t.urgent ? '<span class="pill urg">URGENT</span>' : ''}${stt}<span class="sp amt">${pay}</span></div>
    <div class="meta">${TK[t.kind]}${t.pick_from || t.drop_to ? ' · ' + esc(t.pick_from || '…') + ' → ' + esc(t.drop_to || '…') : ''}${t.when_note ? ' · <b>' + esc(t.when_note) + '</b>' : ''} · ${dayLabel(t.due_day)} · by ${esc(t.created_name || '')}</div>
    ${t.details ? `<div class="meta">${esc(t.details)}</div>` : ''}
    ${t.phone ? `<div class="meta">Phone: <a href="tel:${esc(t.phone)}">${esc(t.phone)}</a></div>` : ''}
    ${t.attach_path ? `<div>${fileLink(t.attach_path, 'Open attachment')}</div>` : ''}
    ${t.status === 'done' || t.status === 'failed' ? `<div class="meta">${hm(t.done_at)} · ${t.status === 'done' ? (t.pay_method && t.pay_method !== 'none' ? PAY[t.pay_method] + (t.collected ? ' ' + rs(t.collected) : '') + ' · ' : '') : ''}${esc(t.result_note || '')}</div>${img(t.photo_path)}` : ''}
    ${extra}</div>`;
}

// ---------- Admin ----------
function renderAdmin() {
  const live = o => !['delivered', 'returned', 'cancelled'].includes(o.stage);
  const held = orders.filter(o => o.blocked && live(o));
  const wait = orders.filter(o => live(o) && !o.blocked && o.stock_status === 'short');
  const slow = orders.filter(o => live(o) && !o.blocked && late(o));
  const noAmt = orders.filter(o => live(o) && !o.blocked && o.cod && !(Number(o.amount) > 0) && !late(o) && o.stock_status !== 'short');
  const noTk = orders.filter(o => needTk(o) && o.stage === 'dispatched');
  const need = [...held, ...wait, ...slow, ...noAmt, ...noTk];
  const btnFor = o => o.blocked ? `<button class="btn sky wide" data-unblock="${o.id}">Release hold</button>` : needTk(o) && o.stage === 'dispatched' && Number(o.amount) > 0 ? `<button class="btn sky wide" data-addtk="${o.id}">Add tracking</button>` : o.cod && !(Number(o.amount) > 0) ? `<button class="btn ghost wide" data-edit="${o.id}">Add amount</button>` : `<button class="btn ghost wide" data-open="${o.id}">Open</button>`;
  const sec_ = (t, sub, l) => l.length ? `<h3 style="margin-top:16px">${t} (${l.length})</h3><p class="sub">${sub}</p>${listOf(l, o => card(o, btnFor(o)))}` : '';
  return `<div class="seg"><button data-tab="workshop" aria-pressed="${tab === 'workshop'}">Workshop</button><button data-tab="action" aria-pressed="${tab === 'action'}">Needs you (${need.length})</button><button data-tab="labels" aria-pressed="${tab === 'labels'}">Label files</button></div>
  ${tab === 'labels' ? labelsPanel() : tab === 'action' ? `<p class="whelp">Only the orders where Saeed cannot move on without you: on hold, waiting for stock, late, no amount yet, or sent without tracking.</p>
    ${sec_('On hold', 'Decide, then release the hold', held)}${sec_('Waiting for stock', 'Arrange the missing item', wait)}${sec_('Late', 'No progress for too long — check with Saeed', slow)}${sec_('No amount yet', 'Add the invoice amount', noAmt)}${sec_('No tracking yet', 'Sent without a tracking number — add it', noTk)}
    ${need.length ? '' : '<div class="empty">Nothing needs you right now. All on track.</div>'}` : `<p class="whelp">This is Saeed's work screen — the same one he sees. Each tab is one step; the buttons move the order to the next step.</p>${renderPacking(true)}`}`;
}
function labelsPanel() {
  return `<p class="sub">Send label PDFs (Daraz, PostEx, Leopards) to Saeed. When he prints them, the linked orders move to Printed.</p>
  <div class="acts" style="margin-bottom:12px"><button class="btn sky" data-addlabel>+ Send labels to Saeed</button></div>
  ${listOf(files, x => `<div class="card"><div class="row"><b>${esc(x.title)}</b>${x.done ? `<span class="pill ok">Printed ${hm(x.done_at)}</span>` : '<span class="pill cod">Not printed yet</span>'}<span class="sp meta">${clock(x.created_at)}</span></div>
    <div class="meta">${x.order_ids.length} orders: ${x.order_ids.map(id => esc(find(id)?.code || '#' + id)).join(', ') || '—'}</div><div>${fileLink(x.path)}</div></div>`, 'No label files sent yet')}`;
}


// Rider dashboard (like the Orders page): every rider parcel and task from 31 Dec
function renderRiderDash() {
  const from = ts(RIDER_FROM + 'T00:00:00+05:00');
  const ro = orders.filter(o => RIDER_RT.includes(o.route) && o.stage !== 'cancelled' && (ts(o.created_at) >= from || ts(o.stage_at) >= from) && !(o.stage === 'delivered' && ts(o.stage_at) < from))
    .filter(o => rds === 'all' || (rds === 'asif' ? o.channel === 'Candle' : o.channel !== 'Candle'));
  const rt = tasks.filter(t => ts(t.created_at) >= from || ['open', 'onroute'].includes(t.status));
  const st = o => o.blocked && o.stage === 'dispatched' ? 'fail' : ['new', 'printed', 'packed'].includes(o.stage) ? 'shop' : o.stage === 'ready' ? 'ready' : o.stage === 'dispatched' ? 'round' : o.stage === 'delivered' ? 'done' : 'other';
  const T = [['all', 'All parcels'], ['shop', 'At workshop'], ['ready', 'Ready for rider'], ['round', 'In round'], ['done', 'Delivered'], ['fail', 'Not delivered'], ['tasks', 'Tasks']];
  const n = k => k === 'all' ? ro.length : k === 'tasks' ? rt.filter(t => ['open', 'onroute'].includes(t.status)).length + '/' + rt.length : ro.filter(o => st(o) === k).length;
  const SL = { shop: 'At workshop', ready: 'Ready for rider', round: 'In round', done: 'Delivered', fail: 'Not delivered', other: '' };
  const list = rdt === 'tasks' ? [] : ro.filter(o => (rdt === 'all' || st(o) === rdt) && !(rhide && rdt !== 'done' && st(o) === 'done')).sort((a, b) => ts(b.stage_at) - ts(a.stage_at));
  const yn = v => v === true ? '<span class="mk y">Yes</span>' : v === false ? '<span class="mk n">No</span>' : '<span class="meta">—</span>';
  const con = o => o.contact_reply ? `<span class="mk ${o.contact_reply === REPLY[0] ? 'y' : o.contact_reply === REPLY[2] ? 'n' : ''}">${o.contact_via === 'whatsapp' ? '💬' : '📞'} ${esc(o.contact_reply)}</span>` : '<span class="meta">—</span>';
  const stCell = o => `<span class="rst rst-${st(o)}">${SL[st(o)]}</span>${o.cond === 'complaint' ? ' <span class="mk n">Complaint</span>' : ''}`;
  const mkTable = list => `<div class="otw wdesk"><table class="otbl rdtbl"><thead><tr><th>From</th><th>Order</th><th>Customer</th><th>Area</th><th>Medium</th><th class="n">Payment</th><th>Contact</th><th>Asked</th><th>Checked</th><th>Status</th><th>Ready at</th><th>Time</th></tr></thead><tbody>
    ${list.map(o => `<tr data-open="${o.id}" class="${zoneCls(o)}"><td>${fromTag(o)}</td><td class="no">${shortNo(o)}</td><td class="cu">${esc(o.customer)}</td><td>${o.area ? esc(o.area) : '<span class="meta">not set</span>'}</td><td><span class="b m">${RTI[o.route] || ''}</span></td>
      <td class="n">${o.cod ? rs(dueAmt(o)) : '<span class="meta">No payment</span>'}</td><td>${con(o)}</td><td>${yn(o.check_asked)}</td><td>${yn(o.check_ok)}</td><td>${stCell(o)}</td><td>${readyAt(o)}</td><td class="meta">${hm(o.stage_at)}</td></tr>`).join('') || '<tr><td colspan="12" class="empty">Nothing here</td></tr>'}</tbody></table></div>
    <div class="mlist">${list.map(o => `<div class="mrow ${zoneCls(o)}"><button class="mr-i" data-open="${o.id}"><span class="mr-1">${fromTag(o)}<b>${shortNo(o)}</b><span class="mr-c">${esc(o.customer)}</span></span>
      <span class="mr-2">${o.area ? '📍 ' + esc(o.area) : '📍 not set'} · ${RTI[o.route] || ''} · ${o.cod ? 'COD ' + rs(dueAmt(o)) : 'No payment'}</span><span class="mks" style="margin-top:4px">${marks(o)}</span></button>
      <div class="mr-a">${stCell(o)}${readyAt(o)}</div></div>`).join('') || '<div class="empty">Nothing here</div>'}</div>`;
  const tlist = `<div class="list">${rt.sort((a, b) => ts(b.created_at) - ts(a.created_at)).map(t => taskCard(t)).join('') || '<div class="empty">No tasks</div>'}</div>`;
  return `<div class="big"><div class="kpi act"><b>${rs(cd.closing)}</b><span>Cash with rider</span></div><div class="kpi"><b>${ro.filter(o => st(o) === 'round').length}</b><span>In round now</span></div><div class="kpi"><b>${ro.filter(o => st(o) === 'done' && today(o.stage_at)).length}</b><span>Delivered today</span></div></div>
  <div class="otiles">${T.map(([k, nm]) => `<button class="tile${rdt === k ? ' on' : ''}${k === 'fail' ? ' warm' : ''}${k === 'done' ? ' outt' : ''}" data-rdt="${k}"><small>${nm}</small><b>${n(k)}</b></button>`).join('')}</div>
  <div class="zbtns"><button class="zb hidet${rhide ? ' on' : ''}" data-rhide>${rhide ? '✓ ' : ''}Hide delivered</button>${[['all', 'All'], ['saeed', 'From Saeed'], ['asif', 'From Asif']].map(([k, nm]) => `<button class="zb zb-${k === 'all' ? 'all' : 'src' + k}${rds === k ? ' on' : ''}" data-rds="${k}">${nm}</button>`).join('')}${isAdmin() ? '<button class="zb" data-addtask style="margin-left:auto">+ Rider task</button>' : ''}</div>
  ${rdt === 'tasks' ? tlist : rds === 'all' ? [['saeed', 'From Saeed · our workshop', o => o.channel !== 'Candle'], ['asif', 'From Asif · candle department', o => o.channel === 'Candle']].map(([k, h, f]) => { const sub = list.filter(f);
      return `<h3 class="rsrc rsrc-${k}">${h} <span class="meta">${sub.length}</span></h3>${mkTable(sub)}`; }).join('') : mkTable(list)}
  <p class="meta">From 31 Dec 2026. Tap any row to open the order.${isAdmin() ? '' : ' Plan your round from <b>My day</b>.'}</p>`;
}

// Rider report for the owner/manager: overview of days, then one day in tabs
function renderRiderAdmin(embed = false) {
  if (rview === 'list') {
    const t = rdays[0] || {}, open = tasks.filter(x => ['open', 'onroute'].includes(x.status));
    const noSlip = rdays.reduce((n, d) => n + (d.no_slip || 0), 0);
    return `${embed ? '' : `<div class="row" style="margin-bottom:12px"><h2>Rider</h2><span class="sp"></span><button class="btn sky" data-addtask>+ Rider task</button></div>
    <div class="big"><div class="kpi"><b>${rs(t.closing)}</b><span>Cash with rider now</span></div>
      <div class="kpi"><b>${t.done || 0} / ${t.not_done || 0}</b><span>Today done / not done</span></div>
      <div class="kpi${open.length ? ' act' : ''}"><b>${open.length}</b><span>Open tasks</span></div></div>`}
    ${noSlip ? `<p class="warn">● ${noSlip} expense(s) without a slip photo (last 14 days)</p>` : ''}
    <p class="sub">👉 Tap any day to see its full details</p>
    <div class="tblw"><table class="tbl days">
      <thead><tr><th>Date</th><th class="n">Cash in</th><th class="n">Spent</th><th class="n">Handed over</th><th class="n">With rider</th></tr></thead>
      <tbody>${rdays.map(d => { const idle = !d.done && !d.not_done && !Number(d.collected) && !Number(d.spent) && !Number(d.handed) && !Number(d.received);
        const cin = Number(d.collected) + Number(d.received), nf = v => Number(v).toLocaleString('en-PK'), dt = new Date(d.day + 'T12:00:00');
        return `<tr class="${idle ? 'idle' : ''}" data-rday="${d.day}"><td><b>${d.day === todayPK() ? 'Today' : dt.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}</b>${d.no_slip ? ' <span class="warn">●</span>' : ''}<div class="meta">${dt.toLocaleDateString('en-PK', { weekday: 'short' })}${idle ? '' : ` · <span class="okc">${d.done}✓</span>${d.not_done ? ` <span class="badc">${d.not_done}✗</span>` : ''}`}</div></td>
        <td class="n plus">${cin ? nf(cin) : '–'}</td><td class="n minus">${Number(d.spent) ? nf(d.spent) : '–'}</td><td class="n minus">${Number(d.handed) ? nf(d.handed) : '–'}</td>
        <td class="n"><b>${nf(d.closing)}</b> <span class="chev">›</span></td></tr>`; }).join('') || '<tr><td colspan="5" class="empty">No days yet</td></tr>'}</tbody>
    </table></div>
    <p class="meta">Amounts in rupees. Cash in = cash from parcels/tasks + cash given to the rider. Handed over = to Raheel Bhai / Rameez. ✓ done, ✗ not done, <span class="warn">●</span> no slip.</p>
    <h2 style="margin-top:22px">Open tasks (${open.length})</h2>
    ${listOf(open.sort((a, b) => a.due_day.localeCompare(b.due_day) || urgentFirst(a, b)), x => taskCard(x, `<div class="acts"><button class="btn ghost" data-canceltask="${x.id}">Cancel task</button></div>`), 'No open tasks')}`;
  }
  const L = rlog, first = k => L.find(l => l.kind === k);
  const arr = first('arrived'), st1 = first('start_route');
  const stops = L.filter(l => ['delivered', 'handed', 'task_done', 'failed', 'task_failed'].includes(l.kind));
  const ok = stops.filter(l => ['delivered', 'handed', 'task_done'].includes(l.kind)), bad = stops.filter(l => ['failed', 'task_failed'].includes(l.kind));
  const doneT = tasks.filter(t => ['done', 'failed'].includes(t.status) && pkDate(t.done_at) === rday);
  const nCash = cash.length;
  const subs = [['sum', 'Summary'], ['stops', `Deliveries (${stops.length})`], ['cash', `Cash (${nCash})`], ['time', 'Timeline']];
  let prev = null, body = '';
  if (rsub === 'sum') body = `<div class="big"><div class="kpi"><b>${arr ? hm(arr.created_at) : '—'}</b><span>Reached workshop</span></div>
      <div class="kpi${arr && st1 && ts(st1.created_at) - ts(arr.created_at) > 45 * 60000 ? ' act' : ''}"><b>${arr && st1 ? dur(ts(st1.created_at) - ts(arr.created_at)) : '—'}</b><span>Workshop wait (before round 1)</span></div>
      <div class="kpi${bad.length ? ' act' : ''}"><b>${ok.length} / ${bad.length}</b><span>Done / not done</span></div></div>${cashSummary()}
      ${bad.length ? `<h2>Not done</h2>${bad.map(l => `<div class="card st-returned"><div class="row"><b>${esc(l.label)}</b><span class="sp meta">${hm(l.created_at)}</span></div><div class="warn">${esc(l.note || '')}</div></div>`).join('')}` : ''}`;
  else if (rsub === 'stops') body = stops.length ? `<div class="list">${stops.map(l => { const good = ['delivered', 'handed', 'task_done'].includes(l.kind);
      const ro = l.ref?.startsWith('O:') ? find(Number(l.ref.slice(2))) : null;
      return `<div class="card ${good ? 'st-delivered' : 'st-returned'}"><div class="row"><span class="tag ${good ? 'paid' : 'cod'}">${good ? '✓' : '✗'} ${LOGK[l.kind]}</span><b>${esc(l.label || '')}</b><span class="sp meta">${hm(l.created_at)}</span></div>${ro ? `<div class="mks">${marks(ro)}${ro.contact_reply ? ` <span class="meta">${ro.contact_via === 'whatsapp' ? '💬' : '📞'} ${esc(ro.contact_reply)} ${hm(ro.contact_at)}</span>` : ''}</div>${ro.cond === 'complaint' ? `<div class="warn">Complaint: ${esc(ro.cond_note || 'see voice note')}</div>` : ''}` : ''}${l.note ? `<div class="meta">${esc(l.note)}</div>` : ''}${l.lat ? `<div>${mapLink(l.lat, l.lng)}</div>` : ''}</div>`; }).join('')}</div>` : '<div class="empty">No deliveries on this day</div>';
  else if (rsub === 'cash') body = `${cashSummary()}${cashRows(true)}<div class="acts" style="margin:10px 0"><button class="btn ghost" data-cash="received">Cash given to rider</button></div>`;
  else body = (L.length ? `<ul class="tl">${L.map(l => { const gap = prev ? dur(ts(l.created_at) - ts(prev.created_at)) : ''; prev = l;
      return `<li class="${['failed', 'task_failed'].includes(l.kind) ? 'hot' : ''}"><b>${hm(l.created_at)} · ${LOGK[l.kind]}${l.kind === 'start_route' ? ' ' + l.trip : ''}</b>${gap ? ` <span class="meta">(+${gap})</span>` : ''}
        <div>${esc(l.label || '')}</div>${l.note ? `<div class="meta" style="white-space:pre-line">${esc(l.note)}</div>` : ''}${l.kind === 'start_route' && (l.wait_min || l.wait_reason) ? `<div class="meta">Workshop wait ${l.wait_min ? fmtM(l.wait_min) : ''}${l.wait_reason ? ' · ' + esc(l.wait_reason) : ''}</div>` : ''}${l.photo_path ? img(l.photo_path) : ''}<div>${mapLink(l.lat, l.lng)}</div></li>`; }).join('')}</ul>${dayMap(L)}` : '<div class="empty">No rider activity on this day</div>')
      + (doneT.some(t => t.status === 'failed') ? `<h2 style="margin-top:18px">Plan again</h2>${listOf(doneT.filter(t => t.status === 'failed'), t => taskCard(t, `<button class="btn sky wide" data-reopen="${t.id}">Plan again for today</button>`))}` : '');
  return `<div class="row" style="margin-bottom:10px"><button class="btn ghost" data-rback>‹ All days</button><h2>${dayLabel(rday)}</h2><input type="date" id="rday" value="${rday}" style="width:auto" aria-label="Day"></div>
  <div class="steps" style="grid-template-columns:repeat(4,minmax(0,1fr))">${subs.map(([k, n], i) => `<button class="s-${['stock', 'slip', 'pack', 'dispatch'][i]}" data-rsub="${k}" aria-pressed="${rsub === k}"><span style="font-size:13px;font-weight:600">${n}</span></button>`).join('')}</div>
  ${body}`;
}
function cashSummary() {
  const r = (l, v, c) => `<tr><td>${l}</td><td class="n ${c}">${c === 'plus' ? '+ ' : c === 'minus' ? '− ' : ''}${rs(v)}</td></tr>`;
  return `<div class="card" style="margin-bottom:16px"><div class="row"><b>Rider cash</b><span class="sp meta">${isAdmin() ? dayLabel(rday) : 'Today'}</span></div>
  <table class="tbl led"><tbody>${r('From before (carried over)', cd.opening, '')}${r('Collected', cd.collected, 'plus')}${r('Received', cd.received, 'plus')}${r('Spent', cd.spent, 'minus')}${r('Given', cd.handed, 'minus')}</tbody>
  <tfoot><tr><td>Cash with rider</td><td class="n">${rs(cd.closing)}</td></tr></tfoot></table></div>`;
}
function cashRows(admin) {
  const del = orders.filter(o => RIDER_RT.includes(o.route) && o.stage === 'delivered' && pkDate(o.delivered_at || o.stage_at) === (admin ? rday : todayPK()) && Number(o.collected) > 0);
  const td = tasks.filter(t => t.status === 'done' && t.pay_method === 'cash' && Number(t.collected) > 0 && pkDate(t.done_at) === (admin ? rday : todayPK()));
  const rows = [
    ...del.map(o => ({ t: o.delivered_at || o.stage_at, d: `<b>${esc(o.code)}</b> · ${esc(o.customer)}`, in: o.collected })),
    ...td.map(t => ({ t: t.done_at, d: `<b>Task</b> · ${esc(t.title)}`, in: t.collected })),
    ...cash.map(c => ({ t: c.created_at, d: `<b>${c.kind === 'expense' ? esc(c.category || 'Expense') : c.kind === 'handover' ? 'Given to ' + esc(c.to_person || 'Raheel Bhai') : 'Received from ' + esc(c.to_person || 'Raheel Bhai')}</b>${c.note ? ' · ' + esc(c.note) : ''}`,
      [c.kind === 'received' ? 'in' : 'out']: c.amount,
      x: `${c.kind === 'expense' ? (c.photo_path ? img(c.photo_path) : `<div class="warn">No slip: ${esc(c.no_slip_reason || '')}</div>`) : ''}${admin ? `<button class="linkb" data-voidcash="${c.id}">Remove entry</button>` : ''}` }))
  ].sort((a, b) => ts(b.t) - ts(a.t));
  return rows.length ? `<div class="tblw"><table class="tbl"><thead><tr><th>Time</th><th>Entry</th><th class="n">In</th><th class="n">Out</th></tr></thead><tbody>${rows.map(r => `<tr${r.x ? ' class="nb"' : ''}><td class="meta">${hm(r.t)}</td><td>${r.d}</td><td class="n plus">${r.in ? '+' + rs(r.in) : ''}</td><td class="n minus">${r.out ? '−' + rs(r.out) : ''}</td></tr>${r.x ? `<tr class="sub2"><td></td><td colspan="3">${r.x}</td></tr>` : ''}`).join('')}</tbody></table></div>` : '<div class="empty">No cash entries</div>';
}

// Rider day numbers: time at workshop / on rounds / going to deliveries / coming back
let rrepText = '';
function riderDayReport(L, rounds, inL, outL, isT) {
  if (!inL && !rounds.length) { rrepText = ''; return null; }
  const M = (a, b) => Math.max(0, Math.round((ts(b) - ts(a)) / 6e4));
  const now = new Date().toISOString(), start = inL ? inL.created_at : rounds[0].s.created_at, end = outL ? outL.created_at : (isT ? now : (L.length ? L[L.length - 1].created_at : start));
  let road = 0, go = 0, back = 0, wait = 0; const lines = [];
  rounds.forEach((r, i) => {
    const re = r.end ? r.end.created_at : (isT ? now : (r.stops.length ? r.stops[r.stops.length - 1].created_at : r.s.created_at));
    const last = r.stops.length ? r.stops[r.stops.length - 1].created_at : null;
    const rr = M(r.s.created_at, re), g = last ? M(r.s.created_at, last) : 0, bk = last && r.end ? M(last, r.end.created_at) : 0;
    road += rr; go += g; back += bk; wait += Number(r.s.wait_min || 0);
    lines.push(`Round ${i + 1}: ${hm(r.s.created_at)} – ${r.end ? hm(r.end.created_at) : 'on road'} (${fmtM(rr)}) · ${r.stops.length} stop${r.stops.length === 1 ? '' : 's'}${r.s.wait_min ? ` · waited ${fmtM(r.s.wait_min)} before` : ''}`);
    let prev = r.s.created_at;
    r.stops.forEach((l, j) => { const o = l.ref?.startsWith('O:') ? find(Number(l.ref.slice(2))) : null; lines.push(`   ${j + 1}. ${o ? o.code + ' ' + o.customer : (l.label || '')} — ${hm(l.created_at)} (${fmtM(M(prev, l.created_at))}) ${['delivered', 'handed', 'task_done'].includes(l.kind) ? '✓' : '✗'}`); prev = l.created_at; });
  });
  const total = M(start, end), ws = Math.max(0, total - road);
  rrepText = `*Sohaib · ${dayLabel(rday)}*\nIn ${inL ? hm(inL.created_at) : '—'} · Out ${outL ? hm(outL.created_at) : '—'}\n\nAt workshop: ${fmtM(ws)}\nOn rounds: ${fmtM(road)}\n  Going to deliveries: ${fmtM(go)}\n  Coming back: ${fmtM(back)}\nWaited before rounds: ${wait ? fmtM(wait) : '—'}\n\n${lines.join('\n')}`;
  return { ws, road, go, back, wait: wait || null };
}

// Rider day — one simple timeline, round by round (admin)
function renderRiderToday(compact = false) {
  const L = rlog, isT = compact || rday === todayPK();
  const nav = `<div class="rdnav"><button class="btn ghost" data-rdgo="-1">‹ Previous day</button><b>${dayLabel(rday)}</b>${isT ? '<span></span>' : `<button class="btn ghost" data-rdgo="1">Next day ›</button>`}</div>`;
  const okK = ['delivered', 'handed', 'task_done'], badK = ['failed', 'task_failed'];
  const inL = L.find(l => l.kind === 'arrived'), outL = [...L].reverse().find(l => l.kind === 'out');
  const rounds = [], loose = []; let cur = null;
  for (const l of L) {
    if (l.kind === 'start_route') { cur = { s: l, stops: [], end: null }; rounds.push(cur); }
    else if (cur && [...okK, ...badK].includes(l.kind)) cur.stops.push(l);
    else if (!cur && [...okK, ...badK].includes(l.kind)) loose.push(l);
    else if (cur && l.kind === 'end_route') { cur.end = l; cur = null; }
  }
  const nOk = L.filter(l => okK.includes(l.kind)).length, nBad = L.filter(l => badK.includes(l.kind)).length;
  const left = isT ? orders.filter(o => RIDER_RT.includes(o.route) && o.stage === 'dispatched' && o.round_seq).sort((a, b) => a.round_seq - b.round_seq) : [];
  const nm = l => { const o = l.ref?.startsWith('O:') ? find(Number(l.ref.slice(2))) : null; return o ? `<b>${esc(o.code)}</b> ${esc(o.customer)}${o.area ? ` <span class="meta">· ${esc(o.area)}</span>` : ''}` : `<b>${esc(l.label || '')}</b>`; };
  const pt = (t, ico, txt, cls = '', x = '') => `<li class="${cls}"><span class="rtt">${t}</span><span class="rti">${ico}</span><div>${txt}${x}</div></li>`;
  let items = '';
  if (inL) items += pt(hm(inL.created_at), '🟢', '<b>In</b> · reached workshop');
  const wsb = (from, to, nxt, lab) => { const mins = Math.max(0, Math.round((ts(to || new Date().toISOString()) - ts(from)) / 6e4));
    const did = nxt ? [(nxt.wait_reason || '').replace(/ ?·? ?🎤 voice note/, ''), ''].filter(Boolean).join('') : '';
    return `<li class="rnd wsb"><div class="rndh"><b>🏠 ${lab}</b><span class="meta">${hm(from)} – ${to ? hm(to) : '<b style="color:#b45309">now</b>'} · ${fmtM(mins)}</span></div>${did ? `<div class="meta">What he did: ${esc(did)}</div>` : ''}${nxt?.audio_path ? `<div class="avc">🎤 ${aud(nxt.audio_path)}</div>` : ''}</li>`; };
  rounds.forEach((r, i) => {
    const wsFrom = i === 0 ? (inL ? inL.created_at : null) : rounds[i - 1].end?.created_at;
    if (wsFrom) items += wsb(wsFrom, r.s.created_at, r.s, i === 0 ? 'At workshop before Round 1' : `At workshop after Round ${i}`);
    const last = r.stops.length ? r.stops[r.stops.length - 1] : null;
    const open = !r.end && i === rounds.length - 1;
    const pend = open ? left.filter(o => !r.stops.some(l => l.ref === 'O:' + o.id)) : [];
    let prev = r.s;
    const st = r.stops.map((l, j) => { const g = dur(ts(l.created_at) - ts(prev.created_at)); prev = l; const good = okK.includes(l.kind);
      return `<li class="${good ? '' : 'bad'}"><span class="rtt">${hm(l.created_at)}</span><span class="rn">${j + 1}</span><div>${nm(l)}<div class="${good ? 'okt' : 'badt'}">${good ? '✓' : '✗'} ${LOGK[l.kind]} <span class="meta">· ${g} ${j ? "after previous" : "after leaving"}</span></div>${!good && l.note ? `<div class="meta">${esc(l.note)}</div>` : ''}</div></li>`; }).join('')
      + pend.map((o, j) => `<li class="pend"><span class="rtt">—</span><span class="rn">${r.stops.length + j + 1}</span><div><b>${esc(o.code)}</b> ${esc(o.customer)}${o.area ? ` <span class="meta">· ${esc(o.area)}</span>` : ''}<div class="meta">On the way</div></div></li>`).join('');
    items += `<li class="rnd"><div class="rndh"><b>🛵 Round ${i + 1}</b><span class="meta">left ${hm(r.s.created_at)}${r.end ? ' · back ' + hm(r.end.created_at) + ' · ' + dur(ts(r.end.created_at) - ts(r.s.created_at)) : open ? ' · <b style="color:#b45309">on the road now</b>' : ''}</span></div>
      ${r.s.wait_reason || r.s.wait_min ? `<div class="meta">Before leaving: ${r.s.wait_min ? 'waited ' + fmtM(r.s.wait_min) + ' · ' : ''}${esc((r.s.wait_reason || '').replace(/ ?·? ?🎤 voice note/, ''))}</div>` : ''}${r.s.audio_path ? `<div class="avc">🎤 ${aud(r.s.audio_path)}</div>` : ''}
      <ol class="rstops">${st || '<li class="pend"><div class="meta">No stops yet</div></li>'}</ol>${r.s.photo_path ? `<details><summary class="meta">Parcels photo</summary>${img(r.s.photo_path)}</details>` : ''}</li>`;
  });
  loose.forEach(l => { const good = okK.includes(l.kind); items += pt(hm(l.created_at), good ? '✅' : '❌', `${nm(l)}<div class="${good ? 'okt' : 'badt'}">${LOGK[l.kind]} <span class="meta">· without a round</span></div>`); });
  { const lr = rounds[rounds.length - 1], from = lr ? lr.end?.created_at : (inL ? inL.created_at : null);
    if (from && (outL || isT)) items += wsb(from, outL ? outL.created_at : null, null, lr ? `At workshop after Round ${rounds.length}` : 'At workshop'); }
  if (outL) items += pt(hm(outL.created_at), '🔴', '<b>Out</b> · duty finished');
  if (compact) return items ? `<ul class="rday">${items}</ul>` : '<p class="meta">Nothing yet today.</p>';
  return `${nav}
  <div class="rsum"><div><b>${inL ? hm(inL.created_at) : '—'}</b><span>In</span></div><div><b>${rounds.length}</b><span>Rounds</span></div><div><b>${nOk}${nBad ? ` <i>/ ${nBad}✗</i>` : ''}</b><span>Delivered</span></div><div><b>${rs(cd.closing)}</b><span>Cash with rider</span></div></div>
  ${(() => { const R = riderDayReport(L, rounds, inL, outL, isT); return R ? `<div class="rrep">${[['🏠 At workshop', R.ws], ['🛵 On rounds', R.road], ['📦 Going to deliveries', R.go], ['↩ Coming back', R.back], ['⏳ Waited before rounds', R.wait]].map(([k, v]) => `<div><span>${k}</span><b>${v == null ? '—' : fmtM(v)}</b></div>`).join('')}</div><button class="btn ghost sm" data-rrepcopy style="margin:-4px 0 12px">📋 Copy day report</button>` : ''; })()}
  ${items ? `<ul class="rday">${items}</ul>` : `<p class="empty">Nothing yet${isT ? ' today' : ' on this day'}. Sohaib has not tapped In or started a round.</p>`}
  ${!inL && rounds.length ? '<p class="warn">● Sohaib did not tap In today</p>' : ''}
  <details class="rmore"><summary>More: cash entries, map, full log</summary>${cashSummary()}${cashRows(true)}${dayMap(L)}<div style="margin-top:10px"><button class="btn ghost wide" data-rscr="report">Open full day report</button></div></details>`;
}

// Leopards for the owner/manager
function renderLeopardsAdmin() {
  const lo = orders.filter(o => o.route === 'leopards');
  const exp = lo.filter(o => o.stage === 'ready');
  const booked = lo.filter(o => o.booked_at).sort((a, b) => ts(b.booked_at) - ts(a.booked_at));
  const total = booked.reduce((t, o) => t + Number(o.ship_charge || 0), 0), paid = pays.reduce((t, p) => t + Number(p.amount), 0);
  return `<div class="big"><div class="kpi"><b>${exp.length}</b><span>Expected at Leopards</span></div><div class="kpi"><b>${rs(total)}</b><span>Charges (${booked.length} parcels)</span></div><div class="kpi act"><b>${rs(total - paid)}</b><span>Due to Altaf bhai</span></div></div>
  <div class="cols"><section><h2>Waiting for booking</h2><p class="sub">Altaf bhai sees these with address and service</p>
  ${listOf(exp, o => card(o, `<button class="btn sky wide" data-book="${o.id}">Book: tracking + slip</button>`), 'Nothing waiting')}
  <h2 style="margin-top:22px">Booked</h2><p class="sub">Send the tracking number to the customer on WhatsApp</p>
  ${listOf(booked.slice(0, 40), o => `<div class="card"><div class="row"><b>${esc(o.code)}</b> · ${esc(o.customer)}<span class="sp amt">${o.ship_charge ? rs(o.ship_charge) : '<span class="warn">no charge</span>'}</span></div>
    <div class="meta">${esc(o.city)} · ${esc(o.courier_service || '')}${o.courier_discount ? ' · discounted' : ''} · ${esc(o.tracking || '')} · ${clock(o.booked_at)}</div>${waButtons(o)}</div>`, 'Nothing booked yet')}</section>
  <section><h2>Payments to Altaf bhai</h2><p class="sub">Paid by Raheel Bhai</p><div class="acts" style="margin-bottom:10px"><button class="btn sky" data-addpay>+ Payment</button></div>
  ${listOf(pays, p => `<div class="card"><div class="row"><b>${rs(p.amount)}</b><span class="meta">${esc(p.note || '')}</span><span class="sp meta">${esc(p.actor_name || '')} · ${clock(p.created_at)}</span></div></div>`, 'No payments recorded')}</section></div>`;
}
const waButtons = o => o.tracking ? `<div class="acts"><a class="btn sky" style="text-decoration:none;display:grid;place-items:center" target="_blank" rel="noopener" href="https://wa.me/${waNum(o.phone)}?text=${encodeURIComponent(trackMsg(o))}">Send tracking on WhatsApp</a><button class="btn ghost" data-copytrack="${o.id}">Copy message</button></div>` : '';

// ---------- Workshop (Saeed) ----------
const MEDIUM = [['postex', 'PostEx', 'COD, outside Karachi'], ['leopards', 'Leopards', 'Online, outside Karachi'], ['rider', 'Own rider', 'Karachi'], ['local', 'Local courier', 'Karachi'], ['rickshaw', 'Rickshaw', ''], ['pickup', 'Customer pickup', 'From the shop']];
const WSTEP = { print: ['🖨️', 'Print', '#2563eb'], stock: ['📦', 'Stock check', '#0891b2'], qci: ['✅', 'QC items', '#7c3aed'], qcm: ['📷', 'QC photo / video', '#c026d3'],
  pack: ['🎁', 'Pack', '#ea580c'], label: ['🏷️', 'Label', '#ca8a04'], ship: ['🚚', 'Ship', '#16a34a'] };
// one compact line per order: code · customer · city · items | big button
function wrow(o, btn) {
  const n = String(o.items || '').split('\n').filter(l => l.trim()).length;
  const warn = o.blocked ? `<span class="wr-w">On hold: ${esc(o.block_reason || '')}</span>` : o.stock_status === 'short' && ONEXT(o) === 2 ? `<span class="wr-w">Waiting: ${esc(o.wait_note || '')}</span>` : late(o) ? `<span class="wr-w">Late ${ago(o.stage_at).replace(' ago', '')}</span>` : '';
  return `<div class="wrow${o.urgent ? ' urg' : ''}"><button class="wr-i" data-open="${o.id}"><b>${esc(o.code)}</b><span class="wr-c">${esc(o.customer)}</span>
    <span class="wr-m">${esc(o.city || '')}${n ? ' · ' + n + ' item' + (n > 1 ? 's' : '') : ''}${o.urgent ? ' · <b class="wr-u">URGENT</b>' : ''}</span>${o.instructions ? `<span class="wr-n">Note: ${esc(o.instructions)}</span>` : ''}${warn}</button>
    <div class="wr-a">${btn}</div></div>`;
}
function renderPacking(admin = false) {
  const live = o => !['delivered', 'returned', 'cancelled'].includes(o.stage);
  const KHI = o => /karachi|\bkhi\b|کراچی/i.test(o.city || '');
  const ZN = [['all', 'All'], ['khi', 'Karachi'], ['pickup', 'Pickup'], ['postex', 'PostEx'], ['leopards', 'Leopards'], ['daraz', 'Daraz']];
  const inZone = (o, z) => z === 'all' || (z === 'khi' ? (KHI(o) || o.channel === 'Daraz') && o.route !== 'pickup' : z === 'daraz' ? o.channel === 'Daraz' : o.route === z);
  const allOpen = orders.filter(o => live(o) && o.stage !== 'dispatched' && o.channel !== 'Candle');
  const open_ = allOpen.filter(o => inZone(o, wzone));
  const stepOf = o => o.blocked ? 'hold' : ONEXT(o) === 2 && o.stock_status === 'short' ? 'wait' : ({ 1: 'print', 2: 'stock', 3: 'qci', 4: 'qcm', 5: 'pack', 6: 'label', 7: 'ship' })[ONEXT(o)];
  const gone = orders.filter(o => ['dispatched', 'delivered'].includes(o.stage) && today(o.stage_at));
  const lf = files.filter(x => !x.done);
  const TL = [['all', 'All work'], ['print', 'Print'], ['stock', 'Stock check'], ['wait', 'Waiting for stock'], ['qci', 'QC items'], ['qcm', 'QC photo / video'], ['pack', 'Pack'], ['label', 'Label'], ['ship', 'Ship'], ['hold', 'On hold'], ['route', 'Handed over'], ['done', 'Delivered']];
  if (!TL.some(t => t[0] === wtab)) wtab = 'all';
  // orders that have left the workshop: all in route, and delivered in the last 7 days
  const wk = Date.now() - 7 * 864e5;
  const outR = orders.filter(o => o.stage === 'dispatched' && o.channel !== 'Candle' && inZone(o, wzone)), outD = orders.filter(o => o.stage === 'delivered' && o.channel !== 'Candle' && ts(o.stage_at) >= wk && inZone(o, wzone));
  const cnt = k => k === 'all' ? open_.length : k === 'route' ? outR.length : k === 'done' ? outD.length : open_.filter(o => stepOf(o) === k).length;
  const order = { print: 1, stock: 2, wait: 3, qci: 4, qcm: 5, pack: 6, label: 7, ship: 8, hold: 9 };
  const outTab = wtab === 'route' || wtab === 'done';
  const list = outTab ? (wtab === 'route' ? outR : outD).slice().sort((a, b) => ts(b.stage_at) - ts(a.stage_at))
    : open_.filter(o => wtab === 'all' || stepOf(o) === wtab).sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || ts(a.created_at) - ts(b.created_at));
  const B = (label, attr, cls = 'sky') => `<button class="btn ${cls} sm" ${attr}>${label}</button>`;
  const canUndoOut = o => admin || isAdmin() || o.stage === 'dispatched' || (o.stage === 'delivered' && o.route === 'pickup');
  const act = o => { const k = stepOf(o);
    if (['dispatched', 'delivered'].includes(o.stage)) return `<span class="meta">${o.stage === 'delivered' ? '✓✓' : '✓'} ${stName(o)} · ${when({ created_at: o.stage_at })}</span>` + (canUndoOut(o) && !o.blocked ? B('↶ Undo', `data-undo="${o.id}"`, 'ghost') : '');
    return k === 'print' ? B('Printed', `data-do="printed" data-note="Order slip printed" data-id="${o.id}"`)
      : k === 'stock' ? B('All there', `data-stockok="${o.id}"`) + B('Short', `data-short="${o.id}"`, 'hotb')
      : k === 'wait' ? B('Item arrived', `data-arrived="${o.id}"`)
      : k === 'qci' ? B('Match items', `data-qci="${o.id}"`)
      : k === 'qcm' ? B('Photo / video', `data-qcm="${o.id}"`)
      : k === 'pack' ? B('Packed', `data-packd="${o.id}"`)
      : k === 'label' ? B('Label on', `data-slip="${o.id}"`)
      : k === 'ship' ? (o.route === 'postex' ? B('Handed to PostEx', `data-pxhand="${o.id}"`) : o.route === 'daraz' ? B('Handed to Daraz', `data-do="dispatched" data-note="Handed to Daraz" data-id="${o.id}"`) : o.route === 'pickup' ? B('Collected', `data-do="delivered" data-note="Customer collected from workshop" data-id="${o.id}"`)
        : o.route === 'leopards' ? '<span class="meta">Give to Altaf bhai</span>' : B('Given to rider', `data-do="dispatched" data-note="Given to rider" data-id="${o.id}"`))
      : '<span class="meta">Waiting for Rameez</span>'; };
  const nIt = o => String(o.items || '').split('\n').filter(l => l.trim()).length;
  const when = o => { const d = pkDate(o.created_at), y = pkDate(Date.now() - 864e5); return (d === todayPK() ? 'Today' : d === y ? 'Yesterday' : new Date(d + 'T12:00:00').toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })) + ', ' + hm(o.created_at); };
  const note = o => o.blocked ? `<div class="wn hot">On hold: ${esc(o.block_reason || '')}</div>` : stepOf(o) === 'wait' ? `<div class="wn hot">Waiting: ${esc(o.wait_note || '')}${o.wait_from ? ' (' + esc(o.wait_from) + ')' : ''}</div>` : o.instructions ? `<div class="wn">Note: ${esc(o.instructions)}</div>` : '';
  return `<div class="wtop"><h2>Work</h2><span class="meta">${open_.length} orders in the workshop · ${gone.length} left today</span>
    ${list.length > 1 && wtab === 'print' ? `<button class="btn ghost sm" style="margin-left:auto" data-allprinted="${list.map(o => o.id).join(',')}">Mark all ${list.length} printed</button>` : ''}</div>
  <div class="otiles wt">${TL.map(([k, n]) => `<button class="tile${wtab === k ? ' on' : ''}${k === 'hold' || k === 'wait' ? ' warm' : ''}${k === 'route' || k === 'done' ? ' outt' : ''}${!cnt(k) && k !== 'all' ? ' zero' : ''}" data-wtab="${k}"><small>${n}</small><b>${cnt(k)}</b></button>`).join('')}</div>
  ${lf.length ? `<div class="lfbar"><b>Label files to print:</b> ${lf.map(x => `<span class="lf">${esc(x.title)} <a class="btn ghost sm" data-href="${esc(x.path)}" target="_blank" rel="noopener">Open</a> <button class="btn sky sm" data-printed="${x.id}">Printed</button></span>`).join('')}</div>` : ''}
  <div class="zbtns">${ZN.map(([k, n]) => `<button class="zb zb-${k}${wzone === k ? ' on' : ''}" data-wzone="${k}">${n} <b>${allOpen.filter(o => inZone(o, k)).length}</b></button>`).join('')}</div>
  <div class="olegend zl" style="margin:6px 0"><i class="z-khi"></i>Karachi <i class="z-pick"></i>Pickup <i class="z-cod"></i>Outside · COD <i class="z-onl"></i>Outside · Online</div>
  <div class="otw wdesk"><table class="otbl wtbl"><thead><tr><th>Channel</th><th>Order</th><th>Date</th><th>Customer</th><th>Medium</th><th>Items</th><th>Status</th><th>Do this</th></tr></thead>
  <tbody>${list.map(o => `<tr data-open="${o.id}" class="${o.route === 'pickup' ? 'z-pick' : (o.channel === 'Daraz' || /karachi|\bkhi\b|کراچی/i.test(o.city || '')) ? 'z-khi' : o.cod ? 'z-cod' : 'z-onl'}${flashId === o.id ? ' flash' : ''}"><td>${tick(o)}<span class="co cof co-${o.channel}">${CHF[o.channel] || esc(o.channel)}</span></td><td class="no" title="${esc(o.code)}">${shortNo(o)}${o.urgent ? ' <span class="udot" title="Urgent">●</span>' : ''} <button class="msgb sm" data-cmsg="${o.id}" title="Copy latest update for the customer">💬</button></td><td class="mute">${when(o)}</td>
    <td class="cu">${esc(o.customer)}<span class="mute"> · ${esc(o.city || '')}</span>${note(o)}</td>
    <td>${o.route ? `<span class="b m">${RTI[o.route] || RT[o.route]}</span>` : '<span class="mute">—</span>'}</td><td class="n">${nIt(o) || ''}</td><td class="grow"><div class="stw">${stepper(o)}</div></td>
    <td class="wact">${act(o)}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">Nothing here right now</td></tr>'}</tbody></table></div>
  <div class="mlist">${list.map(o => { const k = stepOf(o), sn = (TL.find(t => t[0] === k) || [, ''])[1];
    return `<div class="mrow ${o.route === 'pickup' ? 'z-pick' : (o.channel === 'Daraz' || /karachi|\bkhi\b|کراچی/i.test(o.city || '')) ? 'z-khi' : o.cod ? 'z-cod' : 'z-onl'}${flashId === o.id ? ' flash' : ''}">
      <button class="mr-i" data-open="${o.id}"><span class="mr-1">${tick(o)}<b>${shortNo(o)}</b>${o.urgent ? '<span class="udot mu">●</span>' : ''}<span class="mr-c">${esc(o.customer)}</span></span>
      <span class="mr-2"><span class="co cof co-${o.channel}">${CHF[o.channel] || esc(o.channel)}</span> ${esc(o.city || '')}${o.route ? ' · ' + (RTI[o.route] || RT[o.route]) : ''} · ${nIt(o)} items</span>
      ${k === 'hold' || k === 'wait' || outTab ? '' : `<span class="mr-s ${late(o) ? 'late' : ''}">${esc(sn)}${late(o) ? ' · late' : ''}</span>`}${note(o)}</button>
      <div class="mr-a">${act(o)}</div></div>`; }).join('') || '<div class="empty">Nothing here right now</div>'}</div>`;
}
function renderTasksSection() {
  const open = tasks.filter(t => ['open', 'onroute'].includes(t.status)).sort((a, b) => a.due_day.localeCompare(b.due_day) || urgentFirst(a, b));
  const done = tasks.filter(t => ['done', 'failed'].includes(t.status));
  return `<section><div class="row" style="margin-bottom:6px"><h2>Rider tasks</h2><span class="sp"></span><button class="btn sky" data-addtask>+ Ask rider</button></div>
  <p class="sub">Things the rider has to bring, take or do</p>${listOf(open, t => taskCard(t), 'No open tasks')}
  ${done.length ? `<h2 style="margin-top:22px">Finished (last 3 days)</h2>${listOf(done, t => taskCard(t))}` : ''}</section>`;
}

// ---------- Rider ----------
function tripState() {
  let open = null; const arrived = rlog.some(l => l.kind === 'arrived');
  for (const l of rlog) { if (l.kind === 'start_route') open = l; if (l.kind === 'end_route') open = null; }
  return { arrived, open };
}
const REPLY = ['Yes, at home', 'Come later', 'No answer'];
const cvia = {}, rstart = {};
// Rameez's own customer message (English + Roman Urdu), with the payment line filled in
const riderMsg = o => `Assalam o Alaikum.\n\nDear customer, your delivery from *PAKISTAN CANDLE SUPPLIES* is scheduled for today.\n\n________________________________________________________\n\nMuhtaram customer, *PAKISTAN CANDLE SUPPLIES* ki taraf se aapki delivery aaj ke liye schedule hai.\n\n*Payment*\n${o.cod && Number(o.amount) > 0 ? 'Cash on delivery: Rs ' + Math.round(o.amount).toLocaleString('en-US') : 'No payment (already paid)'}`;
// contact row: WhatsApp / Call, then the customer's reply
const contactRow = o => `<div class="rcon">${o.contact_reply ? `<span class="pill ${o.contact_reply === REPLY[0] ? 'ok' : o.contact_reply === REPLY[2] ? 'cod' : 'st'}">${o.contact_via === 'whatsapp' ? '💬' : '📞'} ${esc(o.contact_reply)} · ${hm(o.contact_at)}</span>` : '<span class="meta">Not contacted yet</span>'}
  <div class="rcon-a">${o.phone ? `<a class="btn ghost sm" data-cvia="${o.id}:whatsapp" target="_blank" rel="noopener" href="https://wa.me/${waNum(o.phone)}">💬 WhatsApp</a><a class="btn ghost sm" data-cvia="${o.id}:call" href="tel:${esc(o.phone)}">📞 Call</a>` : '<span class="meta">No phone</span>'}</div>
  <div class="rcon-r">${REPLY.map(r => `<button class="chip${o.contact_reply === r ? ' on' : ''}" data-creply="${o.id}|${r}">${r}</button>`).join('')}</div></div>`;
// rider record starts 31 Dec 2026; Daraz parcels are handed to Daraz, not delivered to the customer
const RIDER_FROM = '2026-12-31';
const selfDel = o => o.route === 'rider' && o.channel !== 'Daraz';
// where the rider picks it up: our workshop (Saeed) or the candle department (Asif)
const fromTag = o => o.channel === 'Candle' ? '<span class="src src-a">Asif</span>' : '<span class="src src-s">Saeed</span>';
// when the parcel became ready for the rider (label put on at the workshop)
// who did it: each person has their own colour in the Timeline and order history
const WHO = { saeed: 'w-saeed', sohaib: 'w-sohaib', rameez: 'w-rameez', 'raheel bhai': 'w-raheel', raheel: 'w-raheel', shopify: 'w-shop' };
const whoRow = n => 'p' + (WHO[String(n || '').toLowerCase()] || 'w-oth');
const who = n => n ? `<span class="who ${WHO[String(n).toLowerCase()] || 'w-oth'}">${esc(n)}</span>` : '';
const readyAt = o => { const t = o.slip_at || (o.stage === 'ready' ? o.stage_at : null); return t ? `<span class="rdy">Ready ${today(t) ? hm(t) : when({ created_at: t })}</span>` : ''; };
const areaBtn = o => `<button class="areab${o.area ? '' : ' none'}" data-setarea="${o.id}">${o.area ? '📍 ' + esc(o.area) : '📍 Set area'}</button>`;
const areaOf = o => o.area || (KHIc(o) ? 'Area not set' : (o.city || 'Area not set'));
// marks for the report: contacted · checked · delivered
const marks = o => `<span class="mk ${o.contact_at ? 'y' : ''}">Contact</span><span class="mk ${o.check_asked ? 'y' : o.check_asked === false ? 'n' : ''}">Asked</span><span class="mk ${o.check_ok ? 'y' : o.check_ok === false ? 'n' : ''}">Check</span><span class="mk ${o.stage === 'delivered' ? 'y' : ''}">Delivered</span>${o.cond === 'complaint' ? '<span class="mk n">Complaint</span>' : ''}`;

// Rider "My day" — one simple list (Shopify style): deliveries + tasks together
let rtile = 'all', rhd = (() => { try { return localStorage.getItem('rhd') === '1'; } catch (_) { return false; } })();
function renderRiderEasy(mode = 'orders') {
  const { arrived, open } = tripState();
  const handed = new Set(rlog.filter(l => l.kind === 'handed').map(l => l.ref));
  const failedRefs = new Set(rlog.filter(l => l.kind === 'failed').map(l => l.ref));
  const rpid = isAdmin() ? (people.find(p => /sohaib/i.test(p.name))?.id || 3) : me?.person_id;
  const a = rpid ? att.find(x => x.person_id === rpid && x.day === todayPK()) : null;
  const isIn = arrived || a?.check_in, isOut = !!a?.check_out, tripNo = (rlog.filter(l => l.kind === 'start_route').length || 0) + 1;
  const inRound = o => rlog.some(l => l.kind === 'start_route' && (l.note || '').split('\n').some(x => x.startsWith(o.code + ' ·')));
  const mine = o => RIDER_RT.includes(o.route) && ts(o.created_at) >= ts(RIDER_FROM + 'T00:00:00+05:00') || (RIDER_RT.includes(o.route) && pkDate(o.stage_at) >= RIDER_FROM);
  const rows = [];
  for (const o of orders) {
    if (!RIDER_RT.includes(o.route) || !mine(o)) continue;
    let st = null;
    if (o.deliver_on && o.deliver_on > todayPK() && !['delivered', 'cancelled', 'returned'].includes(o.stage)) st = 'later';
    else if (o.stage === 'ready' && !o.blocked && (o.slip_on || o.channel === 'Candle')) st = 'take';
    else if (['new', 'printed', 'packed', 'ready'].includes(o.stage) && !o.blocked) st = 'coming';
    else if (o.stage === 'dispatched' && o.blocked) st = 'fail';
    else if (o.stage === 'dispatched' && !handed.has('O:' + o.id)) st = inRound(o) ? 'with' : 'take';
    else if (o.stage === 'delivered' && today(o.delivered_at || o.stage_at)) st = 'done';
    if (st) rows.push({ t: 'o', o, st, sq: o.round_seq || 99 });
  }
  for (const t of tasks) {
    let st = null;
    if (t.status === 'open' && t.due_day <= todayPK()) st = 'take';
    else if (t.status === 'open') st = 'later';
    else if (t.status === 'onroute') st = 'with';
    else if (t.status === 'done' && today(t.done_at)) st = 'done';
    else if (t.status === 'failed' && today(t.done_at)) st = 'fail';
    if (st) rows.push({ t: 't', k: t, st, sq: 99 });
  }
  const T = [['all', 'All today'], ['take', 'To take'], ['with', 'With me'], ['done', 'Done'], ['fail', 'Not done'], ['coming', 'Being packed']];
  const cnt = k => k === 'all' ? rows.filter(r => r.st !== 'later').length : rows.filter(r => r.st === k).length;
  const ORD = { with: 0, take: 1, coming: 2, fail: 3, done: 4, later: 5 };
  const list = rows.filter(r => rtile === 'all' ? r.st !== 'later' && !(rhd && r.st === 'done') : r.st === rtile).sort((x, y) => ORD[x.st] - ORD[y.st] || x.sq - y.sq || (y.t === 'o' && y.o.urgent) - (x.t === 'o' && x.o.urgent));
  const picked = r => rplan && (r.t === 'o' ? rplan.ids.includes(r.o.id) : rplan.tids.includes(r.k.id));
  const SLB = { take: ['rd', 'To take'], with: ['wy', 'With me'], done: ['dv', 'Done'], fail: ['hd', 'Not done'], coming: ['w', 'Being packed'], later: ['w', 'Later day'] };
  const from = r => r.t === 't' ? '<span class="src src-t">Task</span>' : fromTag(r.o);
  const act = r => {
    if (isAdmin()) return '';
    if (r.st === 'take' && !open) { const on = picked(r), n = on && r.t === 'o' ? rplan.ids.indexOf(r.o.id) + 1 : ''; return `<button class="btn ${on ? 'sky' : 'ghost'} sm" ${r.t === 'o' ? `data-etake="${r.o.id}"` : `data-etaket="${r.k.id}"`}>${on ? '✓ Taking' + (n ? ' · stop ' + n : '') : '＋ Take'}</button>`; }
    if (r.st === 'take' && open && r.t === 'o') return `<button class="btn ghost sm" data-addround="${r.o.id}">＋ Add to round</button>`;
    if (r.st === 'take' && open && r.t === 't') return `<button class="btn ghost sm" data-addtround="${r.k.id}">＋ Add to round</button>`;
    if (r.st === 'with' && r.t === 'o') return selfDel(r.o) ? `<button class="btn sky sm" data-rdel="${r.o.id}">✓ Delivered</button><button class="btn hotb sm" data-rfail="${r.o.id}">✗ Not delivered</button>` : `<button class="btn sky sm" data-rhand="${r.o.id}">✓ Handed over</button><button class="btn hotb sm" data-rfail="${r.o.id}">✗ Not</button>`;
    if (r.st === 'with' && r.t === 't') return `<button class="btn sky sm" data-tdone="${r.k.id}">✓ Done</button><button class="btn hotb sm" data-tfail="${r.k.id}">✗ Not done</button>`;
    return '';
  };
  // one line per order / task, like the Orders table
  const tact = r => {
    if (r.t === 'o' && r.st === 'with' && !isAdmin()) return `${r.o.phone && selfDel(r.o) ? `<a class="ib" data-cvia="${r.o.id}:whatsapp" target="_blank" rel="noopener" href="https://wa.me/${waNum(r.o.phone)}">💬</a><a class="ib" data-cvia="${r.o.id}:call" href="tel:${esc(r.o.phone)}">📞</a>` : ''}${selfDel(r.o) ? `<button class="ib ok" data-rdel="${r.o.id}">✓</button>` : `<button class="ib ok" data-rhand="${r.o.id}">✓</button>`}<button class="ib no" data-rfail="${r.o.id}">✗</button>`;
    if (r.t === 't' && r.st === 'with' && !isAdmin()) return `${r.k.phone ? `<a class="ib" href="tel:${esc(r.k.phone)}">📞</a>` : ''}<button class="ib ok" data-tdone="${r.k.id}">✓</button><button class="ib no" data-tfail="${r.k.id}">✗</button>`;
    return act(r).replace(/btn (sky|ghost) sm/g, 'tb $1').replace('📅 Move to another day', '📅 Move');
  };
  const mvc = r => isAdmin() ? `<td>${['take', 'with', 'fail', 'coming', 'later'].includes(r.st) ? `<button class="linkb meta" ${r.t === 'o' ? `data-mvday="${r.o.id}"` : `data-mvtask="${r.k.id}"`}>📅 Move</button>` : ''}</td>` : '';
  const trow = r => { const b = SLB[r.st];
    if (r.t === 'o') { const o = r.o;
      return `<tr class="ch-${o.channel}${picked(r) ? ' pk' : ''}" data-open="${o.id}"><td class="rn0">${o.round_seq && r.st === 'with' ? `<span class="rnum on">${o.round_seq}</span>` : ''}</td><td class="no">${shortNo(o)}${o.urgent ? ' <span class="udot">●</span>' : ''}${o.instructions ? ' 📝' : ''}</td><td class="cu">${esc(o.customer)}<div><span class="chb chb-${o.channel}">${CHF[o.channel] || esc(o.channel)}</span></div></td><td class="ta"><div class="tad">${tact(r) || `<span class="ob ob-${b[0]}">${b[1]}</span>`}</div></td><td class="ar">${o.area ? esc(o.area) : '<span class="meta">—</span>'}</td><td class="n">${o.cod ? '<b>' + rs(dueAmt(o)) + '</b>' : '<span class="meta">—</span>'}</td><td><span class="ob ob-${b[0]}">${b[1]}</span></td><td>${from(r)}</td>${mvc(r)}</tr>`; }
    const t = r.k;
    return `<tr class="ch-Task${picked(r) ? ' pk' : ''}" data-tinfo="${t.id}"><td></td><td class="no">T-${t.id}</td><td class="cu">${esc(t.title)}<div><span class="chb chb-Task">Task</span></div></td><td class="ta"><div class="tad">${tact(r) || `<span class="ob ob-${b[0]}">${b[1]}</span>`}</div></td><td class="ar">${esc(t.pick_from || '')}${t.pick_from || t.drop_to ? ' → ' : ''}${esc(t.drop_to || '')}</td><td class="n">${t.collect && t.collect !== 'none' ? '<b>' + (t.collect_amount ? rs(t.collect_amount) : t.collect) + '</b>' : '<span class="meta">—</span>'}</td><td><span class="ob ob-${b[0]}">${b[1]}</span></td><td>${from(r)}</td>${mvc(r)}</tr>`; };
  const rtable = L => L.length ? `<div class="rtw"><table class="rtbl"><thead><tr><th></th><th>No.</th><th>Customer / task</th><th></th><th>Area</th><th>Collect</th><th>Status</th><th>From</th>${isAdmin() ? '<th></th>' : ''}</tr></thead><tbody>${L.map(trow).join('')}</tbody></table></div>` : '<div class="empty">Nothing here</div>';
  const row = r => {
    const b = SLB[r.st];
    if (r.t === 'o') { const o = r.o;
      return `<div class="erow ${zoneCls(o)}${picked(r) ? ' pk' : ''}"><button class="mr-i" data-open="${o.id}"><span class="mr-1">${o.round_seq && r.st === 'with' ? `<span class="rnum on">${o.round_seq}</span>` : ''}${from(r)}<b>${shortNo(o)}</b><span class="mr-c">${esc(o.customer)}</span>${o.urgent ? '<span class="pill urg">URGENT</span>' : ''}</span>
        <span class="mr-2">${o.area ? '📍 ' + esc(o.area) : '📍 area not set'} · ${RTI[o.route] || ''} · ${o.cod ? '<b>Collect ' + rs(dueAmt(o)) + '</b>' : 'No payment'}</span>${o.instructions ? `<span class="mr-2">📝 ${esc(o.instructions)}</span>` : ''}</button>
        <div class="er-r"><span class="ob ob-${b[0]}">${b[1]}</span>${readyAt(o)}</div>
        ${r.st === 'with' && selfDel(o) && !isAdmin() ? `<div class="er-c">${contactRow(o)}</div>` : ''}${act(r) ? `<div class="er-a">${act(r)}${r.st === 'with' ? `<button class="btn ghost sm" data-rnote="${o.id}">🎤</button>` : ''}</div>` : ''}</div>`; }
    const t = r.k;
    return `<div class="erow etask${picked(r) ? ' pk' : ''}"><div class="mr-i"><span class="mr-1">${from(r)}<b>${esc(t.title)}</b>${t.urgent ? '<span class="pill urg">URGENT</span>' : ''}</span>
      <span class="mr-2">${TK[t.kind]}${t.pick_from || t.drop_to ? ' · ' + esc(t.pick_from || '…') + ' → ' + esc(t.drop_to || '…') : ''}${t.collect && t.collect !== 'none' ? ` · <b>Collect ${t.collect_amount ? rs(t.collect_amount) : t.collect}</b>` : ''}</span>${t.details ? `<span class="mr-2">📝 ${esc(t.details)}</span>` : ''}${t.phone ? `<span class="mr-2">📞 <a href="tel:${esc(t.phone)}">${esc(t.phone)}</a></span>` : ''}</div>
      <div class="er-r"><span class="ob ob-${b[0]}">${b[1]}</span></div>${act(r) ? `<div class="er-a">${act(r)}</div>` : ''}</div>`;
  };
  const timeLine = `<div class="clockc rclock"><div><b>${isAdmin() ? 'Sohaib today' : 'My time today'}</b><span class="meta">${a?.check_in ? 'In ' + hm(a.check_in) : 'Not In yet'}${isOut ? ' · Out ' + hm(a.check_out) : ''}</span></div>
    ${isAdmin() ? `<span class="pill ${isOut ? 'ok' : isIn ? 'st' : 'cod'}">${isOut ? 'Out' : isIn ? 'In' : 'Not In'}</span>` : isOut ? '<span class="pill ok">Done for today</span>' : !isIn ? '<button class="btn sky" data-arrive>In</button>' : open ? '<span class="pill st">On round</span>' : '<button class="btn hotb" data-riderout>Out</button>'}</div>`;
  const nPick = rplan ? rplan.ids.length + rplan.tids.length : 0;
  const roundBar = open ? `<div class="eround"><b>🛵 Round ${open.trip} on the road</b><span class="meta">left ${hm(open.created_at)}</span><span class="sp"></span>${isAdmin() ? '' : '<button class="btn sm" data-endroute>Back at workshop</button>'}</div>` : '';
  const startBar = !isAdmin() && !open && nPick ? `<div class="estart"><button class="btn ghost sm" data-planx>Clear</button><button class="btn sky" data-startgo>Start round ${tripNo} · ${rplan.ids.length} parcel${rplan.ids.length === 1 ? '' : 's'}${rplan.tids.length ? ' + ' + rplan.tids.length + ' task' + (rplan.tids.length === 1 ? '' : 's') : ''}</button></div>` : '';
  const later = rows.filter(r => r.st === 'later');
  const roundCard = !isAdmin() && !open && isIn && !isOut ? `<div class="eround ready"><b>🛵 Round ${tripNo}</b><span class="meta">${nPick ? `${nPick} chosen` : 'Tap ＋ Take on the parcels below'}</span><span class="sp"></span>${nPick ? '<button class="btn sky sm" data-startgo>Start round</button>' : ''}</div>` : '';
  if (mode === 'rounds') {
    const inR = rows.filter(r => r.st === 'with'), canTake = rows.filter(r => r.st === 'take');
    return `${timeLine}${roundBar}${roundCard}
    ${open ? `<h3 style="margin-top:12px">In this round <span class="meta">${inR.length}</span></h3>${rtable(inR)}
      <h3 style="margin-top:16px">＋ Add to this round <span class="meta">${canTake.length}</span></h3>${canTake.length ? rtable(canTake) : '<div class="empty">Nothing ready to add</div>'}`
    : !isAdmin() && isIn && !isOut ? `<h3 style="margin-top:12px">Choose for Round ${tripNo} <span class="meta">tap ＋ Take in the order you will go</span></h3>${rtable(canTake)}` : ''}
    <h3 style="margin-top:18px">🕑 ${isAdmin() ? "Sohaib's day" : 'My day'}</h3>${renderRiderToday(true)}${startBar}`;
  }
  return `${timeLine}${roundBar}${roundCard}

  <div class="otiles">${T.map(([k, nm]) => `<button class="tile${rtile === k ? ' on' : ''}${k === 'fail' ? ' warm' : ''}${k === 'done' ? ' outt' : ''}" data-rtile="${k}"><small>${nm}</small><b>${cnt(k)}</b></button>`).join('')}</div>
  <div class="zbtns"><button class="zb hidet${rhd ? ' on' : ''}" data-rhd>${rhd ? '✓ ' : ''}Hide done</button></div>
  ${!isAdmin() && !open && cnt('take') ? `<p class="sub" style="margin:2px 0 8px">Tap <b>＋ Take</b> on what you are taking, in the order you will go. Then <b>Start round</b>.</p>` : ''}
  ${rtable(list)}
  ${later.length && rtile === 'all' ? `<h3 style="margin-top:16px">Coming days <span class="meta">${later.length}</span></h3>${rtable(later)}` : ''}
${startBar}`;
}
function renderRiderCash() {
  return `<section><h2>My cash</h2>${cashSummary()}
  <div class="acts" style="margin-bottom:10px"><button class="btn ghost" data-cash="expense">+ Expense (with slip)</button><button class="btn sky" data-cash="handover">Cash given</button><button class="btn ghost" data-cash="received">Cash received</button></div>
  <a class="btn wide wa" style="text-decoration:none;display:grid;place-items:center;margin:6px 0 12px" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(cashReport())}">💬 Send today's cash report on WhatsApp</a>
  ${cashRows(false)}</section>`;
}

function renderRider() {
  const { arrived, open } = tripState();
  const handed = new Set(rlog.filter(l => l.kind === 'handed').map(l => l.ref));
  const take = orders.filter(o => o.stage === 'ready' && RIDER_RT.includes(o.route) && !o.blocked && (o.slip_on || o.channel === 'Candle')).sort(urgentFirst);
  const noSlip = orders.filter(o => ['packed', 'ready'].includes(o.stage) && RIDER_RT.includes(o.route) && !o.slip_on && o.channel !== 'Candle').length;
  const tOpen = tasks.filter(t => t.status === 'open' && t.due_day <= todayPK()).sort(urgentFirst);
  const later = tasks.filter(t => t.status === 'open' && t.due_day > todayPK());
  const onO = orders.filter(o => o.stage === 'dispatched' && RIDER_RT.includes(o.route) && !o.blocked && !handed.has('O:' + o.id) && pkDate(o.stage_at) >= RIDER_FROM);
  const onT = tasks.filter(t => t.status === 'onroute');
  const hold = orders.filter(o => o.blocked && o.stage === 'dispatched' && pkDate(o.stage_at) >= RIDER_FROM);
  const rpid = isAdmin() ? (people.find(p => /sohaib/i.test(p.name))?.id || 3) : me?.person_id;
  const a = rpid ? att.find(x => x.person_id === rpid && x.day === todayPK()) : null;
  const isIn = arrived || a?.check_in, isOut = !!a?.check_out;
  // workshop wait: since the last In / round finished
  const lastBack = [...rlog].reverse().find(l => ['arrived', 'end_route'].includes(l.kind));
  const waitMin = !open && lastBack ? Math.round((Date.now() - ts(lastBack.created_at)) / 6e4) : 0;
  const tripNo = (rlog.filter(l => l.kind === 'start_route').length || 0) + 1;
  const byArea = {}; take.forEach(o => (byArea[areaOf(o)] = byArea[areaOf(o)] || []).push(o));
  const pickO = o => `<div class="rpick${o.urgent ? ' urg' : ''}"><label class="opt"><input type="checkbox" class="pick" data-o="${o.id}" checked><span>${fromTag(o)} <b>${shortNo(o)} · ${esc(o.customer)}</b>${o.urgent ? ' <span class="pill urg">URGENT</span>' : ''}<br>
    <span class="meta">${RTI[o.route] || RT[o.route]} · ${o.cod ? 'COD ' + rs(dueAmt(o)) : 'Online'}${o.address ? ' · ' + esc(o.address) : ''}</span></span></label><div style="padding:0 0 6px 34px">${areaBtn(o)}</div>${selfDel(o) ? contactRow(o) : ''}</div>`;
  const pickT = t => `<label class="opt"><input type="checkbox" class="pick" data-t="${t.id}" checked><span><b>${esc(t.title)}</b>${t.urgent ? ' <span class="pill urg">URGENT</span>' : ''}<br><span class="meta">${TK[t.kind]}${t.pick_from || t.drop_to ? ' · ' + esc(t.pick_from || '…') + ' → ' + esc(t.drop_to || '…') : ''}${t.when_note ? ' · ' + esc(t.when_note) : ''}</span></span></label>`;
  const onCard = o => `<div class="card rcard ${zoneCls(o)}"><button style="all:unset;cursor:pointer;display:block" data-open="${o.id}"><div class="row">${o.round_seq ? `<span class="rnum on">${o.round_seq}</span>` : ''}${fromTag(o)}<b>${shortNo(o)} · ${esc(o.customer)}</b><span class="sp amt">${o.cod ? 'COD ' + rs(o.amount) : 'Online'}</span></div>
    <div class="meta">${esc(o.address || '')}${o.city ? ', ' + esc(o.city) : ''} · ${RTI[o.route] || RT[o.route]} ${readyAt(o)}</div>${o.instructions ? `<div class="meta"><b>Note:</b> ${esc(o.instructions)}</div>` : ''}</button>
    <div style="margin:4px 0">${areaBtn(o)}</div>
    ${selfDel(o) ? contactRow(o) : ''}
    <div class="acts">${selfDel(o) ? `<button class="btn sky" data-rdel="${o.id}">Delivered</button><button class="btn hotb" data-rfail="${o.id}">Not delivered</button>`
      : `<button class="btn sky" data-rhand="${o.id}">Handed to ${o.channel === 'Daraz' ? 'Daraz' : o.route === 'rickshaw' ? 'rickshaw' : 'courier'}</button><button class="btn hotb" data-rfail="${o.id}">Not handed</button>`}<button class="btn ghost sm" data-rnote="${o.id}">🎤 Note</button></div></div>`;
  const inBtn = false && !isIn && !isAdmin() ? `<button class="btn sky wide" style="min-height:64px;font-size:18px;margin-bottom:14px" data-arrive>In · I reached the workshop</button>` : '';
  const timeLine = `<div class="clockc rclock"><div><b>${isAdmin() ? 'Sohaib today' : 'My time today'}</b><span class="meta">${a?.check_in ? 'In ' + hm(a.check_in) : 'Not In yet'}${isOut ? ' · Out ' + hm(a.check_out) : ''} · Duty 10:30 am – 9:30 pm</span></div>
    ${isAdmin() ? `<span class="pill ${isOut ? 'ok' : isIn ? 'st' : 'cod'}">${isOut ? 'Out' : isIn ? 'In' : 'Not In'}</span>` : isOut ? '<span class="pill ok">Done for today</span>' : !isIn ? '<button class="btn sky" data-arrive>In</button>' : open ? '<span class="pill st">On round</span>' : '<button class="btn hotb" data-riderout>Out</button>'}</div>`;
  return `${inBtn}${timeLine}
  <div class="big"><div class="kpi"><b>${take.length}</b><span>Parcels ready</span></div><div class="kpi"><b>${tOpen.length + onT.length}</b><span>Tasks today</span></div><div class="kpi act"><b>${rs(cd.closing)}</b><span>Cash with you</span></div></div>
  <div class="cols"><section>
  ${open || onO.length || onT.length ? `<h2>${open ? 'Round ' + open.trip + ' · left ' + hm(open.created_at) : 'Out for delivery'}</h2><p class="sub">At each customer: give the parcel, let them check it, then tap Delivered</p>
    ${onO.length ? `<div class="list">${onO.slice().sort((x, y) => (x.round_seq || 99) - (y.round_seq || 99)).map(onCard).join('')}</div>` : ''}${onT.length ? `<div style="height:10px"></div>${listOf(onT, t => taskCard(t, `<div class="acts"><button class="btn sky" data-tdone="${t.id}">Done</button><button class="btn hotb" data-tfail="${t.id}">Not done</button></div>`))}` : ''}
    ${open && take.length ? `<h3 class="rarea" style="margin-top:16px">Ready at the workshop · add to this round?</h3><div class="list">${take.map(o => `<div class="rline" style="display:flex;align-items:center;gap:8px"><span style="flex:1">${fromTag(o)} <b>${shortNo(o)} · ${esc(o.customer)}</b> ${readyAt(o)}<br><span class="meta">${o.area ? '📍 ' + esc(o.area) : '📍 area not set'} · ${o.cod ? 'COD ' + rs(dueAmt(o)) : 'No payment'}</span></span><button class="btn sky sm" data-addround="${o.id}">+ Add</button></div>`).join('')}</div>` : ''}
    ${open ? `<button class="btn wide" style="margin-top:12px" data-endroute>Round ${open.trip} finished · back at workshop</button>` : ''}` : ''}
  ${open || rplan ? '' : (() => { const coming = orders.filter(o => RIDER_RT.includes(o.route) && ['new', 'printed', 'packed'].includes(o.stage) && !o.blocked && ts(o.created_at) >= ts(RIDER_FROM + 'T00:00:00+05:00'));
      const box = (k, h, f) => { const r = take.filter(f), c = coming.filter(f);
        return `<div class="rbox rbox-${k}"><h3>${h} <span class="meta">${r.length} ready${c.length ? ' · ' + c.length + ' being packed' : ''}</span></h3>
          ${r.map(o => `<button class="rline" data-open="${o.id}"><b>${shortNo(o)} · ${esc(o.customer)} ${readyAt(o)}</b><span class="meta">${o.area ? '📍 ' + esc(o.area) : '📍 area not set'} · ${RTI[o.route] || ''} · ${o.cod ? 'COD ' + rs(dueAmt(o)) : 'No payment'}</span></button>`).join('')}
          ${c.map(o => `<button class="rline wait" data-open="${o.id}"><b>${shortNo(o)} · ${esc(o.customer)}</b><span class="meta">Being packed at the workshop · ${o.area ? esc(o.area) : 'area not set'}</span></button>`).join('')}
          ${!r.length && !c.length ? '<div class="meta">Nothing right now</div>' : ''}</div>`; };
      return `<h2 style="margin-top:6px">Parcels for you</h2>${box('saeed', 'From Saeed · our workshop', o => o.channel !== 'Candle')}${box('asif', 'From Asif · candle department', o => o.channel === 'Candle')}
        ${tOpen.length ? `<div class="rbox"><h3>Tasks <span class="meta">${tOpen.length}</span></h3>${tOpen.map(t => `<div class="rline"><b>${esc(t.title)}</b>${t.urgent ? ' <span class="pill urg">URGENT</span>' : ''}<span class="meta">${TK[t.kind]}</span></div>`).join('')}</div>` : ''}`; })()}
  ${open ? '' : !rplan ? `<button class="btn sky wide" style="min-height:58px;font-size:17px;margin-top:${onO.length || onT.length ? 22 : 0}px" data-planr>Plan round ${tripNo}</button>
      <p class="meta" style="margin-top:6px">${take.length} parcel(s) and ${tOpen.length} task(s) ready${noSlip ? ` · ${noSlip} more being packed` : ''}</p>`
    : `<div class="rplan"><div class="row"><h2>Plan round ${tripNo}</h2><span class="sp"></span><button class="btn ghost sm" data-planx>Cancel</button></div>
      <p class="sub"><b>Step 1:</b> tap the parcels you are taking, in the order you will go — first tap = 1st stop</p>
      ${take.length || tOpen.length ? `${Object.entries(byArea).sort((x, y) => y[1].length - x[1].length).map(([ar, l]) => `<h3 class="rarea">${esc(ar)} <span class="meta">${l.length}</span></h3><div class="list">${l.map(o => { const i = rplan.ids.indexOf(o.id);
          return `<div class="rsel${i >= 0 ? ' on' : ''}"><button class="rsel-b" data-rsel="${o.id}"><span class="rnum">${i >= 0 ? i + 1 : '+'}</span><span>${fromTag(o)} <b>${shortNo(o)} · ${esc(o.customer)}</b> ${readyAt(o)}${o.urgent ? ' <span class="pill urg">URGENT</span>' : ''}<br><span class="meta">${RTI[o.route] || RT[o.route]} · ${o.cod ? 'COD ' + rs(dueAmt(o)) : 'No payment'}${o.address ? ' · ' + esc(o.address) : ''}</span></span></button><div style="padding:0 8px 6px 50px">${areaBtn(o)}</div></div>`; }).join('')}</div>`).join('')}
        ${tOpen.length ? `<h3 class="rarea">Tasks <span class="meta">${tOpen.length}</span></h3><div class="list">${tOpen.map(t => { const on = rplan.tids.includes(t.id);
          return `<div class="rsel${on ? ' on' : ''}"><button class="rsel-b" data-rselt="${t.id}"><span class="rnum">${on ? '✓' : '+'}</span><span><b>${esc(t.title)}</b>${t.urgent ? ' <span class="pill urg">URGENT</span>' : ''}<br><span class="meta">${TK[t.kind]}${t.pick_from || t.drop_to ? ' · ' + esc(t.pick_from || '…') + ' → ' + esc(t.drop_to || '…') : ''}</span></span></button></div>`; }).join('')}</div>` : ''}` : '<div class="empty">Nothing ready yet</div>'}
      ${rplan.ids.length ? `<h3 style="margin-top:16px">Step 2: your route (${rplan.ids.length} stops)</h3><p class="sub">Change the order with ▲ ▼ · then contact each customer</p>
        <div class="list">${rplan.ids.map((id, i) => { const o = find(id); if (!o) return ''; return `<div class="rstop"><div class="row"><span class="rnum on">${i + 1}</span>${fromTag(o)}<b>${shortNo(o)} · ${esc(o.customer)}</b><span class="sp"></span>
          <button class="btn ghost sm" data-rup="${i}" ${i ? '' : 'disabled'} aria-label="Move up">▲</button><button class="btn ghost sm" data-rdown="${i}" ${i < rplan.ids.length - 1 ? '' : 'disabled'} aria-label="Move down">▼</button></div>
          <div class="meta">${o.area ? '📍 ' + esc(o.area) : '📍 area not set'}${o.address ? ' · ' + esc(o.address) : ''}</div>${selfDel(o) ? contactRow(o) : ''}</div>`; }).join('')}</div>` : ''}
      ${rplan.ids.length || rplan.tids.length ? `<button class="btn sky wide" style="margin-top:12px;min-height:54px" data-startgo>Step 3: start round ${tripNo} · ${rplan.ids.length} parcels${rplan.tids.length ? ', ' + rplan.tids.length + ' tasks' : ''}</button>` : ''}</div>`}
  ${later.length ? `<h2 style="margin-top:22px">Coming days</h2>${listOf(later, t => taskCard(t))}` : ''}
  ${hold.length ? `<h2 style="margin-top:22px">Not delivered (on hold)</h2><p class="sub">Rameez can see these</p>${listOf(hold)}` : ''}</section>
  <section><h2>Your cash today</h2>${cashSummary()}
  <div class="acts" style="margin-bottom:10px"><button class="btn ghost" data-cash="expense">+ Expense (with slip)</button><button class="btn sky" data-cash="handover">Cash given</button><button class="btn ghost" data-cash="received">Cash received</button></div>
  <a class="btn wide wa" style="text-decoration:none;display:grid;place-items:center;margin:6px 0 12px" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(cashReport())}">💬 Send today's cash report on WhatsApp</a>
  ${cashRows(false)}</section></div>`;
}
// day's cash report as a WhatsApp message (rider sends it to Raheel Bhai / Rameez)
function cashReport() {
  const n = v => 'Rs ' + Math.round(Number(v) || 0).toLocaleString('en-US');
  const day = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' });
  const del = orders.filter(o => o.stage === 'delivered' && today(o.delivered_at || o.stage_at) && RIDER_RT.includes(o.route));
  const got = del.filter(o => (o.pay_method || 'cash') === 'cash' && Number(o.collected) > 0);
  const tk = tasks.filter(t => t.status === 'done' && today(t.done_at) && t.pay_method === 'cash' && Number(t.collected) > 0);
  const ex = cash.filter(c => c.kind === 'expense'), hd = cash.filter(c => c.kind === 'handover'), rc = cash.filter(c => c.kind === 'received');
  const fails = rlog.filter(l => l.kind === 'failed').length;
  const L = [`*CASH REPORT · ${day}*`, `Rider: ${me?.display_name || 'Sohaib'}`, '',
    `Opening (from before): ${n(cd.opening)}`, '',
    `*Cash collected: ${n(cd.collected)}*`, ...got.map(o => `• ${shortNo(o)} ${o.customer}: ${n(o.collected)}`), ...tk.map(t => `• ${t.title}: ${n(t.collected)}`),
    ...(rc.length ? ['', `*Cash received: ${n(cd.received)}*`, ...rc.map(c => `• ${c.to_person || ''} ${n(c.amount)}${c.note ? ' (' + c.note + ')' : ''}`)] : []),
    '', `*Expenses: ${n(cd.spent)}*`, ...(ex.length ? ex.map(c => `• ${c.category || 'Expense'}${c.note ? ' (' + c.note + ')' : ''}: ${n(c.amount)}${c.photo_path ? '' : ' (no slip)'}`) : ['• None']),
    '', `*Cash given: ${n(cd.handed)}*`, ...(hd.length ? hd.map(c => `• To ${c.to_person || '?'}: ${n(c.amount)} at ${hm(c.created_at)}`) : ['• None']),
    '', `*CASH WITH ME NOW: ${n(cd.closing)}*`, '',
    `Deliveries today: ${del.length} done${fails ? ', ' + fails + ' not delivered' : ''}`];
  return L.join('\n');
}
// voice note: tap to record, tap again to stop (kept like a photo until Save)
const voiceField = (label = 'Voice note (optional)', id = 'vc') => { pend[id] = []; pendKey[id] = null;
  return `<div class="field"><span>${label}</span><div class="vrec"><button type="button" class="btn ghost" data-rec="${id}">🎤 Record</button><span class="meta" id="${id}t"></span></div><div class="pstrip" id="${id}s"></div><span class="meta" id="${id}n"></span></div>`; };
let rec = null;
async function toggleRec(id, btn) {
  if (rec) { rec.r.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('This phone cannot record here');
  let st; try { st = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (_) { return toast('Allow the microphone to record'); }
  const r = new MediaRecorder(st), ch = [], t0 = Date.now();
  rec = { r, id }; btn.textContent = '⏹ Stop'; btn.classList.add('hotb');
  const tick = setInterval(() => { const e = $(id + 't'); if (e) e.textContent = 'Recording… ' + Math.round((Date.now() - t0) / 1000) + 's'; }, 500);
  r.ondataavailable = e => e.data.size && ch.push(e.data);
  r.onstop = () => { clearInterval(tick); st.getTracks().forEach(x => x.stop()); rec = null; btn.textContent = '🎤 Record again'; btn.classList.remove('hotb'); if ($(id + 't')) $(id + 't').textContent = '';
    const type = (r.mimeType || 'audio/webm').split(';')[0], ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
    if (ch.length) pickFiles(id, [new File(ch, 'voice.' + ext, { type })], true); };
  r.start();
}
// whole day's path on Google Maps (every tap that had a location)
const dayMap = L => { const pts = L.filter(l => l.lat).map(l => l.lat.toFixed(5) + ',' + l.lng.toFixed(5)); return pts.length > 1 ? `<a class="btn ghost wide" style="margin-top:10px;text-decoration:none;display:grid;place-items:center" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/${pts.slice(0, 25).join('/')}">🗺 Day route on map (${pts.length} points)</a>` : ''; };
const aud = p => p ? `<audio class="aud" controls preload="none" data-img="${esc(p)}"></audio>` : '';

// ---------- Leopards (Altaf bhai) ----------
function renderCourier() {
  const exp = cp.filter(p => p.stage === 'ready'), coming = cp.filter(p => ['new', 'printed', 'packed'].includes(p.stage)), done = cp.filter(p => p.booked_at);
  return `<div class="big"><div class="kpi act"><b>${exp.length + coming.length}</b><span>Expected today (${exp.length} ready)</span></div><div class="kpi"><b>${done.filter(p => today(p.booked_at)).length}</b><span>Booked today</span></div><div class="kpi"><b>${done.length}</b><span>Booked (7 days)</span></div></div>
  <section><h2>Parcels coming for booking</h2><p class="sub">Book each one, then take a photo of the slip</p>
  ${listOf(exp, p => `<div class="card"><div class="row"><b>${esc(p.customer)}</b><span class="pill st">${esc(p.service || 'Service not set')}</span>${p.discounted ? '<span class="pill ok">Discounted</span>' : ''}<span class="sp meta">${esc(p.code)}</span></div>
    <div>${esc(p.address || '')}${p.city ? ', ' + esc(p.city) : ''}</div><div class="meta">${p.phone ? `<a href="tel:${esc(p.phone)}">${esc(p.phone)}</a>` : 'No phone'}</div>
    <button class="btn sky wide" data-cbook="${p.id}">Booked: add slip photo</button></div>`, 'No parcels expected right now')}
  ${coming.length ? `<h2 style="margin-top:22px">Coming later (being packed)</h2>${listOf(coming, p => `<div class="card"><div class="row"><b>${esc(p.customer)}</b> · ${esc(p.city || '')}<span class="pill st">${esc(p.service || '')}</span></div></div>`)}` : ''}
  <h2 style="margin-top:22px">Booked (last 7 days)</h2>
  ${listOf(done, p => `<div class="card"><div class="row"><b>${esc(p.customer)}</b> · ${esc(p.city || '')}<span class="sp amt">${p.charge ? rs(p.charge) : ''}</span></div><div class="meta">${esc(p.tracking || '')} · ${clock(p.booked_at)}</div></div>`, 'Nothing booked yet')}</section>`;
}

// ---------- Attendance & petty cash ----------
// Shift 9:00 am – 7:00 pm (600 min). Short = less time, extra = overtime
const SHIFT_MIN = 600;
const fmtM = m => m ? `${Math.floor(m / 60) ? Math.floor(m / 60) + 'h ' : ''}${m % 60}m`.replace(/ 0m$/, '') : '—';
// duty rules per person: below duty_min = less time, above duty_max = overtime (rider: 10 h / 11 h)
const duty = pid => { const p = people.find(x => x.id === pid) || {}; return { min: p.duty_min || SHIFT_MIN, max: p.duty_max || SHIFT_MIN, from: p.duty_from || '9:00 am', to: p.duty_to || '7:00 pm' }; };
const dutyTxt = pid => { const d = duty(pid); return `Duty ${d.from} – ${d.to}` + (d.min === d.max ? ` (${d.min / 60} hours)` : ` · less than ${d.min / 60} h = less time, more than ${d.max / 60} h = overtime`); };
const shiftOf = (a, pid) => { if (!a?.check_in || !a?.check_out) return null; const d = duty(pid ?? a.person_id), w = Math.round((ts(a.check_out) - ts(a.check_in)) / 6e4); return { w, less: Math.max(0, d.min - w), over: Math.max(0, w - d.max) }; };
let amon = todayPK().slice(0, 7);
const monNext = m => { const [y, mm] = m.split('-').map(Number); return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`; };
const monPrev = m => { const [y, mm] = m.split('-').map(Number); return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, '0')}`; };
const monName = m => new Date(m + '-15T12:00:00').toLocaleDateString('en-PK', { month: 'long', year: 'numeric' });
const monNav = () => `<div class="rdnav"><button class="btn ghost" data-amon="${monPrev(amon)}">‹ ${monName(monPrev(amon)).split(' ')[0]}</button><b>${monName(amon)}</b>${amon < todayPK().slice(0, 7) ? `<button class="btn ghost" data-amon="${monNext(amon)}">${monName(monNext(amon)).split(' ')[0]} ›</button>` : '<span></span>'}</div>`;

// Month attendance as plain text (copy → paste in a chat)
function attText(pid) {
  const p = people.find(x => x.id === pid), recs = att.filter(a => a.person_id === pid && a.day.startsWith(amon));
  if (!recs.length) return '';
  const cur = amon === todayPK().slice(0, 7), first = recs.map(a => a.day).sort()[0], last = cur ? todayPK() : new Date(Date.UTC(+amon.slice(0, 4), +amon.slice(5, 7), 0)).toISOString().slice(0, 10);
  const dl = d => new Date(d + 'T12:00:00').toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short' });
  let tw = 0, tl = 0, to = 0, nd = 0, ns = 0; const lines = [];
  for (let d = new Date(first + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= last; d.setUTCDate(d.getUTCDate() + 1)) {
    const k = d.toISOString().slice(0, 10), a = recs.find(x => x.day === k), sun = d.getUTCDay() === 0;
    if (!a && sun) { tw += duty(pid).min; ns++; lines.push(`${dl(k)}: Sunday off`); continue; }
    if (!a) { lines.push(`${dl(k)}: No record`); continue; }
    const r = shiftOf(a); if (r) { tw += r.w; tl += r.less; to += r.over; nd++; }
    lines.push(`${dl(k)}: In ${hm(a.check_in)} · Out ${hm(a.check_out)}${r ? ` · ${fmtM(r.w)}${r.less ? ` · less ${fmtM(r.less)}` : ''}${r.over ? ` · over ${fmtM(r.over)}` : ''}` : ' · open'}`);
  }
  const net = to - tl;
  return `*${p.name} · Attendance · ${monName(amon)}*\n${dutyTxt(pid)}\n\n${lines.join('\n')}\n\n*Total:* ${nd} days${ns ? ` + ${ns} Sunday${ns > 1 ? 's' : ''}` : ''} · worked ${fmtM(tw)}\nLess time: ${tl ? fmtM(tl) : '—'} · Overtime: ${to ? fmtM(to) : '—'}\n*Net:* ${net === 0 ? '0' : (net > 0 ? '+' : '−') + fmtM(Math.abs(net))}`;
}
function monthTable(pid) {
  const recs = att.filter(a => a.person_id === pid && a.day.startsWith(amon));
  if (!recs.length) return '<div class="empty">No days in this month</div>';
  // every day from the first record to today; Sunday = holiday, counted as a full day
  const cur = amon === todayPK().slice(0, 7), first = recs.map(a => a.day).sort()[0], last = cur ? todayPK() : new Date(Date.UTC(+amon.slice(0, 4), +amon.slice(5, 7), 0)).toISOString().slice(0, 10), days = [];
  for (let d = new Date(first + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= last; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  let tw = 0, tl = 0, to = 0, nd = 0, ns = 0;
  const dl = d => new Date(d + 'T12:00:00').toLocaleDateString('en-PK', { day: 'numeric', month: 'short', weekday: 'short' });
  const body = days.reverse().map(d => { const a = recs.find(x => x.day === d), sun = new Date(d + 'T12:00:00Z').getUTCDay() === 0;
    if (!a && sun) { tw += duty(pid).min; ns++; return `<tr class="sun"><td>${dl(d)}</td><td colspan="2">Sunday off</td><td>${fmtM(duty(pid).min)}</td><td class="meta" colspan="2">counted as full day</td></tr>`; }
    if (!a) return `<tr class="abs"><td>${dl(d)}</td><td colspan="5" class="meta">No record</td></tr>`;
    const r = shiftOf(a); if (r) { tw += r.w; tl += r.less; to += r.over; nd++; }
    const vc = (au, cd) => au ? `<div class="avc">${aud(au)}${cd ? `<span class="meta">code ${cd}</span>` : ''}</div>` : '';
    return `<tr><td>${dl(d)}</td><td>${hm(a.check_in)}${isAdmin() ? vc(a.in_audio, a.in_code) : ''}</td><td>${hm(a.check_out)}${isAdmin() ? vc(a.out_audio, a.out_code) : ''}</td>
      <td>${r ? fmtM(r.w) : '<span class="meta">open</span>'}</td><td class="${r?.less ? 'minus' : 'meta'}">${r?.less ? '−' + fmtM(r.less) : '—'}</td><td class="${r?.over ? 'plus' : 'meta'}">${r?.over ? '+' + fmtM(r.over) : '—'}</td></tr>`; }).join('');
  const net = to - tl;
  return `<div style="overflow-x:auto"><table class="tbl atbl"><thead><tr><th>Date</th><th>In</th><th>Out</th><th>Worked</th><th>Less time</th><th>Overtime</th></tr></thead><tbody>${body}</tbody>
    <tfoot><tr><td><b>Total</b> <span class="meta">${nd} days${ns ? ' + ' + ns + (ns > 1 ? ' Sundays' : ' Sunday') : ''}</span></td><td></td><td></td><td><b>${fmtM(tw)}</b></td><td class="minus"><b>${tl ? '−' + fmtM(tl) : '—'}</b></td><td class="plus"><b>${to ? '+' + fmtM(to) : '—'}</b></td></tr>
    <tr><td colspan="4" class="meta">Net (overtime − less time)</td><td colspan="2"><b class="${net >= 0 ? 'plus' : 'minus'}">${net >= 0 ? '+' : '−'}${Math.abs(net) ? fmtM(Math.abs(net)) : '0m'}</b></td></tr></tfoot></table></div>`;
}
function myClock() {
  if (isAdmin() || !me?.person_id) return '';
  const a = att.find(x => x.person_id === me.person_id && x.day === todayPK());
  const st = !a?.check_in ? 'Not in yet' : !a?.check_out ? `In since ${hm(a.check_in)}` : `In ${hm(a.check_in)} · Out ${hm(a.check_out)}`;
  return `<div class="clockc"><div><b>My time today</b><span class="meta">${st}</span></div>
    ${!a?.check_in ? `<button class="btn sky" data-att="in" data-pid="${me.person_id}">In</button>` : !a?.check_out ? `<button class="btn hotb" data-att="out" data-pid="${me.person_id}">Out</button>` : '<span class="pill ok">Done for today</span>'}</div>`;
}

// Workshop phone attendance: choose name → read today's code aloud in a voice message
const ATK = 'pcsAttTok';
const attTok = () => { try { return localStorage.getItem(ATK) || ''; } catch (_) { return ''; } };
let attDevOk = null, kClaimTried = false, punches = [];
const kioskPeople = () => people.filter(p => !/sohaib/i.test(p.name) && p.active !== false);
function renderKiosk() {
  if (!attTok()) {
    if (!kClaimTried) { kClaimTried = true; sb.rpc('claim_att_device').then(({ data }) => { if (data) { try { localStorage.setItem(ATK, data); } catch (_) {} attDevOk = true; toast('Attendance is on for this phone'); } render(); }); return '<section><h2>Attendance</h2><p class="meta">Checking…</p></section>'; }
    return `<section><h2>Attendance</h2><div class="empty">Attendance is marked only on the workshop phone.<br>Ask Rameez to turn it on for this phone.</div></section>`;
  }
  if (attDevOk === null) { sb.rpc('att_device_ok', { p_token: attTok() }).then(({ data }) => { attDevOk = !!data; render(); }); return '<section><h2>Attendance</h2><p class="meta">Checking…</p></section>'; }
  if (!attDevOk) return `<section><h2>Attendance</h2><div class="empty">This phone is no longer the workshop phone. Ask Rameez.</div></section>`;
  const day = todayPK();
  return `<section><h2>Attendance</h2><p class="sub">Tap your name. Read the code on the screen in a voice message.</p><div class="list">${kioskPeople().map(p => { const a = att.find(x => x.person_id === p.id && x.day === day);
    const pp = punches.filter(x => x.person_id === p.id);
    return `<div class="card krow"><div class="row"><b class="id" style="font-size:20px">${esc(p.name)}</b><span class="sp"></span><button class="btn sky" data-kio="in" data-pid="${p.id}">In</button><button class="btn hotb" data-kio="out" data-pid="${p.id}">Out</button></div>
      <p class="meta" style="margin:6px 0 0">${pp.length ? pp.map(x => `${x.kind === 'in' ? '🟢 In' : '🔴 Out'} ${hm(x.at)}`).join(' · ') : a?.check_in ? 'In ' + hm(a.check_in) + (a.check_out ? ' · Out ' + hm(a.check_out) : '') : 'Nothing today yet'}</p></div>`; }).join('')}</div></section>`;
}
function kioskSheet(pid, kind, self = false) {
  const p = people.find(x => x.id === pid) || { name: me.display_name }, code = String(Math.floor(1000000 + Math.random() * 9000000));
  open(`<h3>${esc(p.name)} · ${kind === 'in' ? 'In' : 'Out'}</h3>
  <p class="meta">Tap Record and say:</p>
  <div class="ksay">"Main ${esc(p.name)}, ${kind === 'in' ? 'aa gaya hoon' : 'ja raha hoon'}. Aaj ka code:"</div>
  <div class="kcode">${code.slice(0, 3)} ${code.slice(3, 5)} ${code.slice(5)}</div>
  ${voiceField('Voice message (required)', 'kv')}
  <div class="acts"><button class="btn sky" ${self ? 'data-saverv="1"' : `data-savekio="${pid}"`} data-kind="${kind}" data-code="${code}">Save ${kind === 'in' ? 'In' : 'Out'}</button>${back}</div>`);
}
function renderAttendance() {
  if (!isAdmin() && me?.role !== 'rider') return renderKiosk();
  if (!isAdmin()) {
    return `<section><h2>My time</h2><p class="sub">Tap In when you arrive and Out when you leave. The time is saved by itself.</p>
    ${me?.person_id ? myClock() : '<div class="empty">Your account is not linked yet — ask Rameez</div>'}
    ${me?.person_id ? `<h3 style="margin-top:18px">Month</h3>${monNav()}<p class="sub">${dutyTxt(me.person_id)}</p>${monthTable(me.person_id)}` : ''}</section>`;
  }
  const day = todayPK();
  const row = pid => att.find(a => a.person_id === pid && a.day === day);
  const list = people.map(p => { const a = row(p.id);
    const btn = !a?.check_in ? `<button class="btn sky" data-att="in" data-pid="${p.id}">Check in</button>` : !a?.check_out ? `<button class="btn" data-att="out" data-pid="${p.id}">Check out</button>` : `<span class="pill ok">Done for today</span>`;
    return `<div class="card"><div class="row"><b class="id">${esc(p.name)}</b><span class="meta">In ${hm(a?.check_in)} · Out ${hm(a?.check_out)}</span><span class="sp"></span>${btn}${isAdmin() ? `<button class="linkb" data-attfix="${p.id}">Fix time</button>` : ''}</div>${(() => { const pp = punches.filter(x => x.person_id === p.id); return pp.length ? `<div class="kpun">${pp.map(x => `<span>${x.kind === 'in' ? '🟢 In' : '🔴 Out'} ${hm(x.at)}${x.code ? ` <span class="meta">code ${x.code}</span>` : ''}${x.audio ? aud(x.audio) : ''}</span>`).join('')}</div>` : ''; })()}</div>`; }).join('');
  let month = '';
  if (isAdmin()) {
    const days = [...new Set(att.map(a => a.day))].sort().reverse();
    const hrs = a => a?.check_in && a?.check_out ? ((ts(a.check_out) - ts(a.check_in)) / 36e5).toFixed(1) + 'h' : '';
    month = `<h2 style="margin-top:24px">Month</h2>${monNav()}${people.map(p => `<div class="row" style="margin-top:14px"><h3>${esc(p.name)}</h3><span class="sp"></span><button class="btn ghost sm" data-attcopy="${p.id}">📋 Copy</button></div><p class="sub">${dutyTxt(p.id)}</p>${monthTable(p.id)}`).join('')}
    <div class="acts" style="margin-top:12px"><button class="btn ghost" data-addperson>+ Add person</button></div>`;
  }
  const devCard = `<div class="card devc"><div class="row"><b>📱 Workshop phone</b><span class="sp"></span>${attTok() ? '<span class="pill ok">✓ This phone is the workshop phone</span>' : '<button class="btn ghost sm" data-regdev>Make this the workshop phone</button>'}<button class="btn sky sm" data-grantws>Turn on for Saeed's phone</button></div><p class="meta">Saeed, Aliyan and Furqan mark In / Out only on the workshop phone, with a voice message reading a code.</p></div>`;
  return `<section><h2>Today's attendance</h2><p class="sub">Tap when someone arrives and when they leave. Time is saved automatically.</p>${devCard}<div class="list">${list || '<div class="empty">No people added</div>'}</div>${month}</section>`;
}
function renderPetty(embed = false) {
  const sign = c => (c.kind === 'in' ? 1 : -1) * Number(c.amount);
  const bal = petty.reduce((t, c) => t + sign(c), 0), mon = todayPK().slice(0, 7);
  const monOut = petty.filter(c => c.kind === 'out' && pkDate(c.created_at).startsWith(mon)).reduce((t, c) => t + Number(c.amount), 0);
  const monIn = petty.filter(c => c.kind === 'in' && pkDate(c.created_at).startsWith(mon)).reduce((t, c) => t + Number(c.amount), 0);
  const nf = v => Number(v).toLocaleString('en-PK');
  let run = bal, last = '';
  const rows = petty.slice(0, 120).map(c => { const r = run; run -= sign(c); const d = pkDate(c.created_at), dt = new Date(d + 'T12:00:00'), first = d !== last; last = d;
    return `<tr${first ? ' class="dfirst"' : ''}><td>${first ? `<b>${d === todayPK() ? 'Today' : dt.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}</b>` : ''}</td>
      <td>${esc(c.note || (c.kind === 'in' ? 'Cash in' : 'Expense'))}<div class="meta">${esc(c.actor_name || '')}</div></td>
      <td class="n plus">${c.kind === 'in' ? nf(c.amount) : ''}</td><td class="n minus">${c.kind === 'out' ? nf(c.amount) : ''}</td><td class="n"><b>${nf(r)}</b></td></tr>`; }).join('');
  return `<section>${embed ? '' : '<h2>Petty cash</h2>'}<p class="sub">Workshop (Saeed) cash box: tea and small expenses, and cash added to the box</p>
  <div class="big"><div class="kpi act"><b>${rs(bal)}</b><span>In the box now</span></div><div class="kpi"><b>${rs(monOut)}</b><span>Spent this month</span></div><div class="kpi"><b>${rs(monIn)}</b><span>Added this month</span></div></div>
  <div class="acts" style="margin:10px 0"><button class="btn sky" data-petty="out">− Expense</button><button class="btn ghost" data-petty="in">+ Cash in</button></div>
  <div class="tblw"><table class="tbl days"><thead><tr><th>Date</th><th>For</th><th class="n">In</th><th class="n">Out</th><th class="n">Balance</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="5" class="empty">No entries yet</td></tr>'}</tbody></table></div>
  <p class="meta">Amounts in rupees. Balance = cash in the box after that entry.</p></section>`;
}

// ---------- Raheel Bhai (owner) home: mobile first ----------
const needTk = o => !o.tracking && ['postex', 'leopards', 'local'].includes(o.route) && ['dispatched', 'delivered', 'returned'].includes(o.stage);
const KHIc = o => /karachi|\bkhi\b|کراچی/i.test(o.city || '');
const inZn = (o, z) => z === 'all' || (z === 'khi' ? (KHIc(o) || o.channel === 'Daraz') && o.route !== 'pickup' : z === 'daraz' ? o.channel === 'Daraz' : o.route === z);
const isKhi = o => RIDER_RT.includes(o.route) || o.route === 'pickup' || (!o.route && /karachi|khi/i.test(o.city || ''));
const STEPS = [['work', 'Workshop', o => ['new', 'printed', 'packed'].includes(o.stage)], ['ready', 'Ready', o => o.stage === 'ready'],
  ['way', 'Handed over', o => o.stage === 'dispatched'], ['done', 'Delivered', o => o.stage === 'delivered' && Date.now() - ts(o.delivered_at || o.stage_at) < 7 * 864e5]];
function stepOrders(list, emptyMsg) {
  const cnt = STEPS.map(([k, , fn]) => list.filter(fn).length);
  const cur = STEPS.find(x => x[0] === hstep) || STEPS[0];
  const shown = list.filter(cur[2]).sort((a, b) => hstep === 'done' ? ts(b.delivered_at || b.stage_at) - ts(a.delivered_at || a.stage_at) : urgentFirst(a, b));
  return `<div class="steps hs">${STEPS.map(([k, n], i) => `<button class="s-${['stock', 'slip', 'dispatch', 'del'][i]}" data-hstep="${k}" aria-pressed="${hstep === k}"><b>${cnt[i]}</b><span>${n}</span></button>`).join('')}</div>
  ${hstep === 'done' ? '<p class="meta">Last 7 days</p>' : ''}${listOf(shown, o => card(o), emptyMsg)}`;
}
const twoBtn = (key, cur, a, b) => `<div class="seg">${[a, b].map(([k, n]) => `<button data-${key}="${k}" aria-pressed="${cur === k}">${n}</button>`).join('')}</div>`;
function renderKarachi() {
  const rb = orders.filter(o => o.channel === 'RB' && isKhi(o) && o.stage !== 'cancelled');
  const t = rdays[0] || {};
  return `<div class="big"><button class="kpi" data-ksub="cash"><b>${rs(t.closing ?? cd.closing)}</b><span>Cash with rider</span></button>
    <div class="kpi"><b>${rb.filter(o => o.stage === 'dispatched').length}</b><span>Handed over to rider</span></div>
    <div class="kpi"><b>${rb.filter(o => o.stage === 'delivered' && today(o.delivered_at || o.stage_at)).length}</b><span>Delivered today</span></div></div>
  ${twoBtn('ksub', ksub, ['orders', 'Orders'], ['cash', 'Cash · Expenses'])}
  ${ksub === 'cash' ? renderRiderAdmin(true) : stepOrders(rb, 'No orders here right now')}`;
}
function renderLeoHome() {
  const lo = orders.filter(o => o.channel === 'RB' && o.route === 'leopards' && o.stage !== 'cancelled');
  const booked = orders.filter(o => o.route === 'leopards' && o.booked_at);
  const total = booked.reduce((t, o) => t + Number(o.ship_charge || 0), 0), paid = pays.reduce((t, p) => t + Number(p.amount), 0);
  return `<div class="big"><div class="kpi"><b>${lo.filter(o => o.stage === 'ready').length}</b><span>To go by Leopards</span></div>
    <div class="kpi"><b>${lo.filter(o => o.stage === 'dispatched').length}</b><span>Handed over to Leopards</span></div>
    <button class="kpi${total - paid > 0 ? ' act' : ''}" data-lsub="hisaab"><b>${rs(total - paid)}</b><span>Due to Altaf bhai</span></button></div>
  ${twoBtn('lsub', lsub, ['orders', 'Orders'], ['hisaab', 'Account'])}
  ${lsub === 'hisaab' ? renderLeopardsAdmin() : stepOrders(lo, 'No orders here right now')}`;
}
function renderRameez() {
  const mine = orders.filter(o => o.channel !== 'RB' && o.stage !== 'cancelled');
  const isProb = o => hot(o) && !['delivered', 'returned'].includes(o.stage);
  const rows = Object.entries(CH).filter(([k]) => k !== 'RB').map(([k, n]) => { const l = mine.filter(o => o.channel === k);
    return { k, n, a: l.filter(o => STEPS[0][2](o) || STEPS[1][2](o) || STEPS[2][2](o)).length, d: l.filter(STEPS[3][2]).length, p: l.filter(isProb).length }; });
  const sum = k => rows.reduce((t, r) => t + r[k], 0);
  const probs = mine.filter(isProb);
  return `<h2>Rameez's work</h2><p class="sub">PCS website, Soyhouse, Daraz and clients. Tap a company to open its orders.</p>
  <div class="tblw"><table class="tbl days"><thead><tr><th>Company</th><th class="n">In progress</th><th class="n">Delivered<br>7 days</th><th class="n">Problems</th></tr></thead><tbody>
  ${rows.map(r => `<tr data-rmch="${r.k}"><td><b>${r.n}</b></td><td class="n">${r.a || '–'}</td><td class="n plus">${r.d || '–'}</td><td class="n ${r.p ? 'minus' : ''}">${r.p || '–'}</td></tr>`).join('')}
  </tbody><tfoot><tr><td><b>Total</b></td><td class="n"><b>${sum('a')}</b></td><td class="n"><b>${sum('d')}</b></td><td class="n"><b>${sum('p')}</b></td></tr></tfoot></table></div>
  ${probs.length ? `<h2 style="margin-top:18px">Problems / late (${probs.length})</h2>${listOf(probs, o => card(o))}` : '<p class="meta">No problems. Everything is on track.</p>'}`;
}
function renderMore() {
  const m = [['all', 'All orders'], ['att', 'Attendance'], ['petty', 'Petty cash']];
  return `<div class="seg" style="margin-bottom:12px">${m.map(([k, n]) => `<button data-msub="${k}" aria-pressed="${msub === k}">${n}</button>`).join('')}</div>
  ${msub === 'att' ? renderAttendance() : msub === 'petty' ? renderPetty() : renderAdmin()}`;
}

// ---------- Orders page (Shopify-style list, PostEx-style count tiles) ----------
const OSTAT = o => o.stage === 'cancelled' ? 'cancelled' : o.stage === 'returned' ? 'returned' : o.stage === 'delivered' ? 'delivered'
  : o.blocked ? 'hold' : (ONEXT(o) === 2 && o.stock_status === 'short') ? 'stock' : ({ 1: 'new', 2: 'print', 3: 'qci', 4: 'qcm', 5: 'pack', 6: 'label', 7: 'ship', 8: 'way' })[ONEXT(o)] || 'new';
const OTILES = [['all', 'Total orders'], ['new', 'To print'], ['print', 'Stock check'], ['stock', 'Waiting for stock'], ['qci', 'QC items'], ['qcm', 'QC photo'], ['pack', 'To pack'],
  ['label', 'To label'], ['ship', 'To ship'], ['way', 'Handed over'], ['delivered', 'Delivered'], ['hold', 'On hold'], ['returned', 'Returned'], ['late', 'Late'], ['cancelled', 'Cancelled']];
const OBADGE = { new: ['w', 'To print'], print: ['w', 'Stock check'], stock: ['w', 'Waiting for stock'], qci: ['rd', 'QC items'], qcm: ['rd', 'QC photo'], pack: ['rd', 'To pack'],
  label: ['rd', 'To label'], ship: ['rd', 'To ship'], way: ['wy', 'Handed over'], delivered: ['dv', 'Delivered'], hold: ['hd', 'On hold'], returned: ['rt', 'Returned'], cancelled: ['cx', 'Cancelled'] };
// Status steps: ✓ = done, dark = the next thing to do, light = later
const OSTEPS = [['new', 'New'], ['print', 'Print'], ['stock', 'Stock'], ['qci', 'QC items'], ['qcm', 'QC photo'], ['pack', 'Pack'], ['label', 'Label'], ['ship', 'Ship'], ['route', 'Hand over'], ['end', '']];
const ONEXT = o => o.stage === 'delivered' || o.stage === 'returned' ? 10 : o.stage === 'dispatched' ? 8 : o.stage === 'ready' ? 7 : o.stage === 'packed' ? 6
  : o.stage === 'new' ? 1 : o.stock_status !== 'ok' ? 2 : !o.qc_items_at ? 3 : !o.qc_at ? 4 : 5;
function stepper(o) {
  const cx = o.stage === 'cancelled', cur = ONEXT(o), done = o.stage === 'delivered';
  const tone = o.stage === 'returned' ? ' bad' : o.blocked ? ' hold' : o.stock_status === 'short' && cur === 2 ? ' hold' : late(o) ? ' late' : '';
  const tip = o.blocked ? 'On hold: ' + (o.block_reason || '') + (o.block_note ? ' · ' + o.block_note : '') : o.stage === 'returned' ? 'Returned' : o.stock_status === 'short' && cur === 2 ? 'Waiting for stock' : late(o) ? 'Late' : '';
  return `<span class="ostep${cx ? ' cx' : ''}" title="${esc(tip)}">${OSTEPS.map(([k, n], i) => {
    if (k === 'end') { const dv = o.stage === 'delivered', rt = o.stage === 'returned';
      return `<i class="endc${dv && doneName(o) !== 'Delivered' ? ' wide' : ''}"><b class="${dv ? 'd dd' : ''}">${dv ? doneName(o) : o.channel === 'Daraz' ? 'To Daraz' : 'Delivered'}</b><b class="${rt ? 'c bad' : ''}">Returned</b></i>`; }
    const cls = cx ? '' : i < cur ? (done ? 'd dd' : 'd') : i === cur ? 'c' + tone : '';
    const label = i < cur && !cx ? (k === 'qcm' && o.qc_skip ? 'QC skipped' : n) : i === cur && o.stock_status === 'short' && cur === 2 ? 'Waiting stock' : k === 'route' && !cx && cur >= 8 ? handTo(o) : n;
    return `<i class="${cls}${k === 'route' && !cx && cur >= 8 ? ' ho' : ''}">${label}</i>`; }).join('')}</span>${cx ? ' <span class="b cx">Cancelled</span>' : o.blocked ? ` <span class="b hd hr">${esc(o.block_reason || 'On hold')}</span>` : ''}`;
}
const CHF = { PCS: 'Website', RB: 'Raheel Bhai', Soyhouse: 'Soyhouse', Daraz: 'Daraz', Client: 'Rameez Bhai', Candle: 'Candle dept' };
const CHS = { PCS: 'WEB', RB: 'RB', Soyhouse: 'SOY', Daraz: 'DRZ', Client: 'RZ', Candle: 'CDL' };
const CHN = { PCS: 'Website', RB: 'Raheel Bhai', Soyhouse: 'Soyhouse', Daraz: 'Daraz', Client: 'Rameez', Candle: 'Candle dept' };
const RTI = { rider: '🛵 Own rider', local: '🚚 Local courier', rickshaw: '🛺 Rickshaw', postex: '📦 PostEx', leopards: '🐆 Leopards', pickup: '🙋 Pickup', daraz: '🛒 Daraz' };
const inTile = (o, k) => k === 'all' ? o.stage !== 'cancelled' : k === 'late' ? late(o) && !o.blocked : OSTAT(o) === k;
function renderOrders() {
  const live = orders.filter(o => !['delivered', 'returned', 'cancelled'].includes(o.stage));
  let list = orders.filter(o => (!ohide || o.stage !== 'delivered' || otile === 'delivered') && (!ohideR || o.stage !== 'dispatched' || otile === 'way') && inZn(o, ozone) && inTile(o, otile) && (of.ch === 'all' || o.channel === of.ch) && (of.rt === 'all' || o.route === of.rt));
  if (of.q) { const q = of.q.toLowerCase(); list = list.filter(o => [o.code, o.customer, o.city, o.items, o.phone, o.tracking, o.address].join(' ').toLowerCase().includes(q)); }
  const otk = (of.ch === 'all' || of.ch === 'Task') && (otile === 'all' || otile === 'way') && of.rt === 'all' ? tasks.filter(t => ['open', 'onroute'].includes(t.status) && (!of.q || [t.title, t.details, t.pick_from, t.drop_to].join(' ').toLowerCase().includes(of.q.toLowerCase()))).sort((x, y) => (x.due_day || '').localeCompare(y.due_day || '')) : [];
  list = [...list, ...otk.map(t => ({ __t: t, id: 't' + t.id, created_at: t.created_at }))].sort((x, y) => ts(y.created_at) - ts(x.created_at));
  const pages = Math.max(1, Math.ceil(list.length / oper)); if (opage >= pages) opage = pages - 1;
  const rows = list.slice(opage * oper, (opage + 1) * oper);
  const tcls = { delivered: ' good', hold: ' hold', returned: ' bad', late: ' bad' };
  const nItems = o => String(o.items || '').split('\n').filter(l => l.trim()).length;
  const when = o => { const d = pkDate(o.created_at), y = pkDate(Date.now() - 864e5); return (d === todayPK() ? 'Today' : d === y ? 'Yesterday' : new Date(d + 'T12:00:00').toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })) + ', ' + hm(o.created_at); };
  const badge = o => { const k = OSTAT(o), [c, n] = OBADGE[k]; return `<span class="b ${c}" title="${k === 'hold' ? esc(o.block_reason + (o.block_note ? ' · ' + o.block_note : '')) : ''}">${k === 'hold' ? 'On hold: ' + esc(o.block_reason || '') : n}</span>${late(o) && !o.blocked ? ' <span class="b rt">Late</span>' : ''}`; };
  const chip = (key, k, n, c, on) => `<button class="c${on ? ' on' : ''}" data-${key}="${k}">${n}<b>${c}</b></button>`;
  const filt = ozone !== 'all' || otile !== 'all' || of.ch !== 'all' || of.rt !== 'all' || of.q;
  const tst = t => t.status === 'onroute' ? '<span class="b wy">With rider</span>' : '<span class="b rd">To take</span>';
  const tdate = t => t.due_day ? (t.due_day === todayPK() ? 'Today' : new Date(t.due_day + 'T12:00:00').toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })) : '';
  const tcol = t => t.collect && t.collect !== 'none' ? (t.collect_amount ? rs(t.collect_amount) : t.collect) : '—';
  const taskTr = t => `<tr class="z-task"><td><span class="co cof co-Task">Rider task</span></td><td class="no">T-${t.id}</td><td class="meta">${tdate(t)}</td><td class="cu"><b>${esc(t.title)}</b>${t.details ? `<div class="meta">${esc(t.details)}</div>` : ''}</td><td class="n">${tcol(t)}</td><td>${TK[t.kind] || ''}</td><td class="grow">${tst(t)}</td><td class="meta">${esc(t.pick_from || '')}${t.pick_from || t.drop_to ? ' → ' : ''}${esc(t.drop_to || '')}</td><td><span class="b m">🛵 Rider</span></td><td><button class="linkb meta" data-mvtask="${t.id}">📅 Move</button></td></tr>`;
  const taskCardM = t => `<div class="omc z-task"><div class="omc-1"><b>T-${t.id}</b><span class="co cof co-Task">Rider task</span><span class="sp"></span><b>${tcol(t)}</b></div><div class="omc-2"><b>${esc(t.title)}</b></div><div class="omc-3">${TK[t.kind] || ''}${t.pick_from || t.drop_to ? ' · ' + esc(t.pick_from || '…') + ' → ' + esc(t.drop_to || '…') : ''} · ${tdate(t)}</div>${t.details ? `<div class="omc-3">📝 ${esc(t.details)}</div>` : ''}<div class="omc-4">${tst(t)}<span class="sp"></span><button class="linkb" data-mvtask="${t.id}">📅 Move day</button></div></div>`;
  return `<div class="ohead"><h2>Orders</h2><span class="sp"></span><button class="btn ghost" data-holdr>Hold reasons</button><button class="btn sky" data-add>+ New order</button></div>
  <div class="zbtns"><button class="zb zhide${ohide ? ' on' : ''}" data-ohide>${ohide ? '👁 Show delivered' : '✓✓ Hide delivered'}</button><button class="zb zhide${ohideR ? ' on' : ''}" data-ohider>${ohideR ? '👁 Show handed over' : '✓ Hide handed over'}</button>${[['all', 'All'], ['khi', 'Karachi'], ['pickup', 'Pickup'], ['postex', 'PostEx'], ['leopards', 'Leopards'], ['daraz', 'Daraz']].map(([k, n]) => `<button class="zb zb-${k}${ozone === k ? ' on' : ''}" data-ozone="${k}">${n} <b>${orders.filter(o => o.stage !== 'cancelled' && inZn(o, k)).length}</b></button>`).join('')}</div>
  <div class="otiles">${OTILES.map(([k, n]) => `<button class="tile${tcls[k] || ''}${otile === k ? ' on' : ''}" data-otile="${k}"><small>${n}</small><b>${orders.filter(o => inZn(o, ozone) && inTile(o, k)).length}</b></button>`).join('')}</div>
  <div class="ochips"><span>Open orders:</span>${Object.keys(RTI).map(k => { const c = live.filter(o => o.route === k).length; return c || of.rt === k ? chip('ofrt', k, RTI[k], c, of.rt === k) : ''; }).join('')}
    <i></i>${Object.keys(CHN).map(k => { const c = live.filter(o => o.channel === k).length; return c || of.ch === k ? chip('ofch', k, CHN[k], c, of.ch === k) : ''; }).join('')}${(() => { const c = tasks.filter(t => ['open', 'onroute'].includes(t.status)).length; return c || of.ch === 'Task' ? chip('ofch', 'Task', 'Rider tasks', c, of.ch === 'Task') : ''; })()}</div>
  <div class="obox">
    <div class="otools"><input type="search" id="oq" placeholder="Search order #, name, phone, city, tracking…" value="${esc(of.q)}" aria-label="Search orders">
      ${filt ? '<button class="btn ghost" data-oclear>Clear filters ✕</button>' : ''}<span class="olegend zl"><i class="z-khi"></i>Karachi <i class="z-pick"></i>Pickup <i class="z-cod"></i>Outside Karachi · COD <i class="z-onl"></i>Outside Karachi · Online</span><span class="olegend"><i class="ok"></i>Done <i class="c"></i>Next to do <i class="late"></i>Late <i class="hold"></i>On hold / waiting</span><span class="sp meta">${list.length} orders</span></div>
    <div class="otw odesk"><table class="otbl"><thead><tr><th>Channel</th><th>Order</th><th>Date</th><th>Customer</th><th class="n">Amount</th><th>Payment mode</th><th class="grow">Status</th><th>Tracking</th><th>Medium</th><th class="n">Items</th></tr></thead>
    <tbody>${rows.map((o, i) => dayRow(o, rows[i - 1], list, 10) + (o.__t ? taskTr(o.__t) : `<tr data-open="${o.id}" class="${o.route === 'pickup' ? 'z-pick' : (o.channel === 'Daraz' || /karachi|\bkhi\b|کراچی/i.test(o.city || '')) ? 'z-khi' : o.cod ? 'z-cod' : 'z-onl'}"><td>${tick(o)}<span class="co cof co-${o.channel}">${CHF[o.channel] || esc(o.channel)}</span></td><td class="no" title="${esc(o.code)}">${shortNo(o)}${o.urgent ? ' <span class="udot" title="Urgent">●</span>' : ''} <button class="msgb sm" data-cmsg="${o.id}" title="Copy latest update for the customer">💬</button></td><td class="mute">${when(o)}</td>
      <td class="cu" title="${esc(o.customer)} · ${esc(o.city || '')}">${esc(o.customer)} · <span class="${/karachi|\bkhi\b|کراچی/i.test(o.city || '') ? 'khi' : 'ncity'}">${esc(o.city || '')}</span></td>
      <td class="n">${listAmt(o)}</td>
      <td>${o.cod ? '<span class="b cod">COD</span>' : '<span class="b">Online</span>'}</td>
      <td class="grow"><div class="stw">${stepper(o)}</div></td>
      <td class="${o.tracking ? '' : 'mute'}">${o.tracking ? esc(o.tracking) : needTk(o) ? `<button class="tkadd" data-addtk="${o.id}" title="Add tracking">+ Add</button>` : '—'}</td>
      <td>${o.route ? `<span class="b m">${RTI[o.route]}</span>` : '<span class="b rt">Not set</span>'}</td><td class="n">${nItems(o) || ''}</td></tr>`)).join('') || '<tr><td colspan="10" class="empty">No orders match this filter</td></tr>'}</tbody></table></div>
    <div class="omlist">${rows.map((o, i) => { const dr = dayRow(o, rows[i - 1], list, 1); if (o.__t) return (dr ? `<div class="omsep">${dr.replace(/<\/?(tr|td)[^>]*>/g, '')}</div>` : '') + taskCardM(o.__t); const st = curStep(o);
      return (dr ? `<div class="omsep">${dr.replace(/<\/?(tr|td)[^>]*>/g, '')}</div>` : '') + `<div class="omc ${o.route === 'pickup' ? 'z-pick' : (o.channel === 'Daraz' || /karachi|\bkhi\b|کراچی/i.test(o.city || '')) ? 'z-khi' : o.cod ? 'z-cod' : 'z-onl'}" data-open="${o.id}">
      <div class="omc-1">${tick(o)}<b>${shortNo(o)}</b>${o.urgent ? '<span class="udot mu">●</span>' : ''}<span class="co cof co-${o.channel}">${CHF[o.channel] || esc(o.channel)}</span><span class="sp"></span><b>${Number(o.amount) > 0 ? rs(o.cod ? dueAmt(o) : o.amount) : '—'}</b></div>
      <div class="omc-2">${esc(o.customer)} · ${esc(o.city || '')}</div>
      <div class="omc-3">${o.route ? RTI[o.route] : 'Medium not set'} · ${o.cod ? 'COD' : 'Online'} · ${nItems(o) || 0} items</div>
      <div class="omc-4"><span class="ost ${st[1]}">${st[0]}</span>${o.tracking ? `<span class="meta">${esc(o.tracking)}</span>` : ''}<span class="sp"></span><button class="msgb" data-cmsg="${o.id}" aria-label="Copy customer update">💬 Update</button></div></div>`; }).join('') || '<div class="empty">No orders</div>'}</div>
    <div class="ofoot"><span>${list.length ? `${opage * oper + 1}–${Math.min(list.length, (opage + 1) * oper)} of ${list.length}` : '0'}</span>
      <label class="meta">Per page <select id="oper">${[25, 50, 100].map(n => `<option${n === oper ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <span class="sp"></span><button class="btn ghost" data-opg="prev"${opage ? '' : ' disabled'}>‹</button><span class="meta">Page ${opage + 1} / ${pages}</span><button class="btn ghost" data-opg="next"${opage < pages - 1 ? '' : ' disabled'}>›</button></div>
  </div>`;
}
function holdReasonsSheet() {
  open(`<h3>Hold reasons</h3><p class="meta">When you put an order on hold you pick one of these. Add a new reason here, or remove one you no longer need.</p>
  <div class="list">${holdR.map(r => `<div class="card"><div class="row"><span>${esc(r.label)}</span><span class="sp"></span><button class="linkb" data-rmhr="${r.id}">Remove</button></div></div>`).join('') || '<div class="empty">No reasons yet</div>'}</div>
  <label class="field">New reason<input type="text" id="nhr" placeholder="e.g. Customer gave a later date"></label>
  <div class="acts"><button class="btn sky" data-addhr>Add</button>${back}</div>`);
}

function render() {
  if (!history.state) history.replaceState({ m: 'sec', sec }, '');
  if (!me) return;
  if (me.role === 'courier') { $('app').innerHTML = renderCourier(); return; }
  const navs = me.role === 'owner' ? [['krc', 'Karachi'], ['leo', 'Leopards'], ['rameez', 'Rameez'], ['more', 'More']]
    : isAdmin() ? [['orders', 'Orders'], ['timeline', 'Timeline'], ['photos', 'Photos'], ['parcels', 'Workshop'], ['rider', 'Rider'], ['leopards', 'Leopards'], ['att', 'Attendance'], ['petty', 'Petty cash'], ['krc', 'Raheel Bhai view']]
    : me.role === 'packing' ? [['parcels', 'Work'], ['tasks', 'Rider tasks'], ['petty', 'Petty cash'], ['att', 'Attendance']]
    : [['parcels', 'Orders'], ['rrounds', 'Rounds'], ['rcash', 'Cash'], ['att', 'Attendance']];
  if (!navs.some(n => n[0] === sec)) sec = navs[0][0];
  const nav = `<div class="tabs" style="margin-bottom:16px">${navs.map(([k, n]) => `<button data-sec="${k}" aria-pressed="${sec === k}">${n}</button>`).join('')}</div>`;
  const body = sec === 'orders' ? renderOrders() : sec === 'timeline' ? renderTimeline() : sec === 'photos' ? renderPhotos() : sec === 'krc' ? renderKarachi() : sec === 'leo' ? renderLeoHome() : sec === 'rameez' ? renderRameez() : sec === 'more' ? renderMore() : sec === 'att' ? renderAttendance() : sec === 'petty' ? renderPetty() : sec === 'rider' ? (`<div class="seg">${[['today', 'Day'], ['dash', 'Orders'], ['screen', "Sohaib's screen"]].map(([k, n]) => `<button data-rscr="${k}" aria-pressed="${rscr === k}">${n}</button>`).join('')}</div>` + (rscr === 'today' ? renderRiderToday() : rscr === 'dash' ? renderRiderDash() : rscr === 'screen' ? `<p class="whelp">This is Sohaib's screen — the same one he sees on his phone.</p>${renderRiderEasy()}` : renderRiderAdmin())) : sec === 'leopards' ? renderLeopardsAdmin()
    : sec === 'rdash' ? renderRiderDash() : sec === 'rrounds' ? renderRiderEasy('rounds') : sec === 'rcash' ? renderRiderCash() : sec === 'tasks' ? renderTasksSection() : isAdmin() ? renderAdmin() : me.role === 'packing' ? renderPacking() : renderRiderEasy();
  const checked = [...document.querySelectorAll('.pick')].reduce((m, c) => (m[(c.dataset.o ? 'o' : 't') + (c.dataset.o || c.dataset.t)] = c.checked, m), {});
  const qid = document.activeElement && ['q', 'oq', 'tlq'].includes(document.activeElement.id) ? document.activeElement.id : null, q = qid ? document.activeElement.selectionStart : null;
  document.body.classList.toggle('wide', sec === 'orders' || sec === 'parcels' || sec === 'timeline' || sec === 'photos');
  const alertBar = isAdmin() && alerts.length ? `<div class="ralert"><b>⚠ Return customer — order held, not in the app yet</b>${alerts.map(a => `<div class="ra-row"><div><b>${esc(a.code)}</b> · ${esc(a.customer || '')} · ${esc(a.city || '')}${a.phone ? ' · ' + esc(a.phone) : ''} · ${a.cod ? 'COD' : 'Online'} ${rs(a.amount)}<div class="meta">${esc((a.items || '').replace(/\n/g, ' · '))}</div><div class="ra-why">Matches: ${esc(a.reason || '')}</div></div>
    <div class="ra-a"><button class="btn sky sm" data-aladd="${a.id}">Customer said yes · Add to app</button><button class="btn ghost sm" data-alno="${a.id}">Don't add</button></div></div>`).join('')}</div>` : '';
  $('app').innerHTML = nav + alertBar + body;
  document.querySelectorAll('.pick').forEach(c => { const k = (c.dataset.o ? 'o' : 't') + (c.dataset.o || c.dataset.t); if (k in checked) c.checked = checked[k]; });
  if (qid && $(qid)) { $(qid).focus(); $(qid).setSelectionRange(q, q); }
  hydrate($('app'));
}

// current step in words + tone, for phone cards
function curStep(o) {
  if (o.stage === 'cancelled') return ['Cancelled', 'mute'];
  if (o.stage === 'delivered') return [doneName(o), 'ok'];
  if (o.stage === 'returned') return ['Returned', 'bad'];
  if (o.blocked) return ['On hold: ' + esc(o.block_reason || ''), 'hold'];
  const i = ONEXT(o); if (i === 2 && o.stock_status === 'short') return ['Waiting for stock', 'hold'];
  const n = i === 8 ? handTo(o) : 'Next: ' + (OSTEPS[i] || ['', ''])[1];
  return [n, late(o) ? 'bad' : 'c'];
}
// ✓ handed over, ✓✓ delivered (start of each row)
const tick = o => o.stage === 'delivered' ? '<span class="tk2" title="${doneName(o)}">✓✓</span>' : o.stage === 'dispatched' ? '<span class="tk1" title="${handTo(o)}">✓</span>' : '<span class="tk0"></span>';
// short order number for lists: last 4 digits (channel column already shows the source)
const shortNo = o => { const d = String(o.code || '').replace(/\D/g, ''); return d.length >= 4 ? d.slice(-4) : esc(o.code); };
// date divider row between days in order lists
function dayRow(o, prev, all, cols) {
  const d = pkDate(o.created_at); if (prev && pkDate(prev.created_at) === d) return '';
  const y = pkDate(Date.now() - 864e5), n = all.filter(x => pkDate(x.created_at) === d).length;
  const lab = (d === todayPK() ? 'Today · ' : d === y ? 'Yesterday · ' : '') + new Date(d + 'T12:00:00').toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'short' });
  return `<tr class="dsep"><td colspan="${cols}"><b>${lab}</b><span>${n} order${n > 1 ? 's' : ''}</span></td></tr>`;
}
// zone colour + medium label for an order (Karachi / outside COD / outside Online)
const zoneCls = o => !o ? '' : o.route === 'pickup' ? 'z-pick' : (o.channel === 'Daraz' || /karachi|\bkhi\b|کراچی/i.test(o.city || '')) ? 'z-khi' : o.cod ? 'z-cod' : 'z-onl';
const medTag = o => o && o.route ? `<span class="b m">${RTI[o.route] || RT[o.route]}</span>` : '';
// ---------- Timeline: everything that happened, by time ----------
const tl = { day: null, rows: null, busy: false, q: '', z: 'all', v: 'time' };
// By order: which journey step an event belongs to
const JSTEPS = ['Print', 'Stock', 'QC', 'Photo', 'Pack', 'Label', 'Ship', 'Delivered'];
const jStep = e => { const n = e.note || '';
  if (e.kind === 'stage') return { printed: 0, packed: 4, ready: 5, dispatched: 6, delivered: 7, returned: 7 }[e.stage] ?? -1;
  if (e.kind === 'note') return /^Stock checked/.test(n) ? 1 : /^QC items/.test(n) ? 2 : /^QC (photo|video)/.test(n) ? 3 : -1;
  return -1; };
// order journey strip (order sheet): each step's dot + when it happened
function jStrip(o, ev) {
  const cur = ONEXT(o), t = [], today = todayPK(), ret = o.stage === 'returned', hold = !!o.blocked;
  for (const e of ev || []) { const i = jStep(e); if (i >= 0) { const d = new Date(e.created_at), day = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    t[i] = (day === today ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' }) + '<br>') + hm(e.created_at); } }
  return `<div class="jbar jsheet ${zoneCls(o)}">${JSTEPS.map((n, i) => { const done = i === 7 ? ['delivered', 'returned'].includes(o.stage) : i + 1 < cur, now = !done && i + 1 === cur && o.stage !== 'cancelled';
    const lab = i === 3 && done && o.qc_skip ? 'Skipped' : i === 7 && ret ? 'Returned' : n;
    return `<div class="js${done ? ' d' : ''}${now ? ' c' : ''}${(now && hold) || (i === 7 && ret) ? ' bad' : ''}"><i></i><span>${lab}</span><em>${t[i] || ''}</em></div>`; }).join('')}</div>`;
}

const evLabel = e => e.kind === 'msg' ? 'Message sent' : e.kind === 'note' ? esc(e.note) : e.kind === 'block' ? 'On hold: ' + esc(e.note || '') : e.kind === 'unblock' ? 'Hold released' : e.kind === 'route' ? 'Medium set: ' + esc(e.note || '') : (ST[e.stage] || e.kind) + (e.note && e.kind === 'stage' ? ' · ' + esc(e.note) : '');
async function loadTimeline() {
  tl.busy = true;
  const from = new Date(tl.day + 'T00:00:00+05:00').toISOString(), to = new Date(new Date(from).getTime() + 864e5).toISOString();
  const { data } = await sb.from('order_events').select('*').gte('created_at', from).lt('created_at', to).order('created_at', { ascending: false }).limit(1000);
  tl.rows = data || []; tl.busy = false; if (sec === 'timeline') render();
}
// Timeline: header at the start of each hour, with that hour's counts
const pkHour = iso => Number(new Date(iso).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Karachi' })) % 24;
const h12 = h => (h % 12 || 12) + (h < 12 ? ' am' : ' pm');
function hourHead(rows, i, tbl) {
  const h = pkHour(rows[i].e.created_at);
  if (i > 0 && pkHour(rows[i - 1].e.created_at) === h) return '';
  const g = []; for (let j = i; j < rows.length && pkHour(rows[j].e.created_at) === h; j++) g.push(rows[j]);
  const n = k => g.filter(({ o }) => o && (k === 'rider' ? ['rider', 'daraz'].includes(o.route) : o.route === k)).length;
  const dv = g.filter(({ e }) => e.kind === 'stage' && e.stage === 'delivered').length, hd = g.filter(({ e }) => e.kind === 'block').length;
  const parts = [`${g.length} update${g.length > 1 ? 's' : ''}`, n('rider') && `<span class="hh-k">🛵 ${n('rider')}</span>`, n('postex') && `<span class="hh-p">📦 ${n('postex')}</span>`, n('leopards') && `<span class="hh-l">🐆 ${n('leopards')}</span>`, dv && `<span class="hh-d">✓✓ ${dv} delivered</span>`, hd && `<span class="hh-h">⏸ ${hd} hold</span>`].filter(Boolean).join(' · ');
  const inner = `<b>${h12(h)} – ${h12((h + 1) % 24)}</b><span>${parts}</span>`;
  return tbl ? `<tr class="hhr"><td colspan="6"><div class="hh">${inner}</div></td></tr>` : `<div class="hh">${inner}</div>`;
}
function renderTimeline() {
  if (!tl.day) tl.day = todayPK();
  if (!tl.rows && !tl.busy) loadTimeline();
  const q = tl.q.trim().toLowerCase();
  const rows = (tl.rows || []).map(e => ({ e, o: orders.find(o => o.id === e.order_id) }))
    .filter(({ o }) => tl.z === 'all' || (o && inZn(o, tl.z)))
    .filter(({ e, o }) => !q || [o?.code, o?.customer, e.actor_name, e.note].some(x => String(x || '').toLowerCase().includes(q)));
  const shift = n => { const d = new Date(tl.day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  return `<section><div class="wtop"><h2>Timeline</h2><span class="meta">Everything that happened, newest first</span></div>
  <div class="zbtns">${[['all', 'All'], ['khi', 'Karachi'], ['pickup', 'Pickup'], ['postex', 'PostEx'], ['leopards', 'Leopards'], ['daraz', 'Daraz']].map(([k, n]) => `<button class="zb zb-${k}${tl.z === k ? ' on' : ''}" data-tlz="${k}">${n}</button>`).join('')}</div>
  <div class="tlbar"><button class="btn ghost sm" data-tlday="${shift(-1)}">‹ Previous day</button><input type="date" id="tlday" value="${tl.day}" max="${todayPK()}">
    ${tl.day < todayPK() ? `<button class="btn ghost sm" data-tlday="${shift(1)}">Next day ›</button><button class="btn ghost sm" data-tlday="${todayPK()}">Today</button>` : ''}
    <input id="tlq" placeholder="Filter: order, customer, person…" value="${esc(tl.q)}"><button class="btn ghost sm" data-tlday="${tl.day}">↻ Refresh</button></div>
  ${tl.busy && !tl.rows ? '<div class="empty">Loading…</div>' : rows.length ? `<div class="otw tld"><table class="otbl tltbl"><thead><tr><th>Time</th><th>Order</th><th>Customer</th><th>Medium</th><th>What happened</th><th>By</th></tr></thead><tbody>
    ${rows.map(({ e, o }, i) => hourHead(rows, i, 1) + `<tr ${o ? `data-open="${o.id}"` : ''} class="${zoneCls(o)} ${whoRow(e.actor_name)}${e.kind === 'block' ? ' tl-hot' : e.stage === 'delivered' ? ' tl-ok' : ''}"><td class="no">${hm(e.created_at)}</td><td>${o ? esc(o.code) : '<span class="mute">—</span>'}</td><td class="cu">${o ? esc(o.customer) : ''}</td><td>${medTag(o)}</td><td>${evLabel(e)}${e.photo_path ? ' 📷' : ''}</td><td class="mute">${who(e.actor_name)}</td></tr>`).join('')}</tbody></table></div>
    <div class="tlm">${rows.map(({ e, o }, i) => hourHead(rows, i) + `<div class="tlc ${zoneCls(o)} ${whoRow(e.actor_name)}${e.kind === 'block' ? ' tl-hot' : e.stage === 'delivered' ? ' tl-ok' : ''}" ${o ? `data-open="${o.id}"` : ''}>
      <div class="tlc-1"><b>${hm(e.created_at)}</b>${o ? `<span class="tlc-o">${esc(o.code)}</span><span class="tlc-c">${esc(o.customer)}</span><span class="tlc-m">${o.route ? (RTI[o.route] || RT[o.route]) : ''}</span>` : ''}</div>
      <div class="tlc-2">${evLabel(e)}${e.photo_path ? ' 📷' : ''}</div>${e.actor_name ? `<div class="tlc-3">${who(e.actor_name)}</div>` : ''}</div>`).join('')}</div>
    <p class="meta">${rows.length} entries</p>` : '<div class="empty">Nothing on this day</div>'}</section>`;
}

// ---------- Photos: every photo / video, with its order ----------
const ph = { day: null, rows: null, busy: false, z: 'all' };
async function loadPhotos() {
  ph.busy = true;
  const from = new Date(ph.day + 'T00:00:00+05:00').toISOString(), to = new Date(new Date(from).getTime() + 864e5).toISOString();
  const { data } = await sb.from('order_events').select('*').not('photo_path', 'is', null).gte('created_at', from).lt('created_at', to).order('created_at', { ascending: false }).limit(500);
  ph.rows = data || []; ph.busy = false; if (sec === 'photos') render();
}
function renderPhotos() {
  if (!ph.day) ph.day = todayPK();
  if (!ph.rows && !ph.busy) loadPhotos();
  const rows = (ph.rows || []).map(e => ({ e, o: orders.find(o => o.id === e.order_id) })).filter(({ o }) => ph.z === 'all' || (o && inZn(o, ph.z)));
  const shift = n => { const d = new Date(ph.day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  return `<section><div class="wtop"><h2>Photos</h2><span class="meta">Every photo and video, with its order</span></div>
  <div class="zbtns">${[['all', 'All'], ['khi', 'Karachi'], ['pickup', 'Pickup'], ['postex', 'PostEx'], ['leopards', 'Leopards'], ['daraz', 'Daraz']].map(([k, n]) => `<button class="zb zb-${k}${ph.z === k ? ' on' : ''}" data-phz="${k}">${n}</button>`).join('')}</div>
  <div class="tlbar"><button class="btn ghost sm" data-phday="${shift(-1)}">‹ Previous day</button><input type="date" id="phday" value="${ph.day}" max="${todayPK()}">
    ${ph.day < todayPK() ? `<button class="btn ghost sm" data-phday="${shift(1)}">Next day ›</button><button class="btn ghost sm" data-phday="${todayPK()}">Today</button>` : ''}<button class="btn ghost sm" data-phday="${ph.day}">↻ Refresh</button></div>
  ${ph.busy && !ph.rows ? '<div class="empty">Loading…</div>' : rows.length ? `<div class="phgrid">${rows.map(({ e, o }) => `<div class="phc">
    <div class="phimg">${img(e.photo_path)}</div>
    <div class="phi"><div class="tlc-1"><b>${hm(e.created_at)}</b>${o ? `<span class="tlc-o">${esc(o.code)}</span>` : ''}</div>
      ${o ? `<div class="phcu">${esc(o.customer)} · ${esc(o.city || '')}${o.route ? ' · ' + (RT[o.route] || '') : ''}</div>` : ''}
      <div class="tlc-2">${evLabel(e)}</div>${e.actor_name ? `<div class="tlc-3">${who(e.actor_name)}</div>` : ''}
      ${o ? `<button class="btn ghost sm" data-open="${o.id}">Order details</button>` : ''}</div></div>`).join('')}</div>
    <p class="meta">${rows.length} photos / videos</p>` : '<div class="empty">No photos on this day</div>'}</section>`;
}

// ---------- Sheets ----------
const pane = $('pane'), sheet = $('sheet');
// Phone Back button: closes the photo, then the open sheet, then goes to the previous tab — never leaves the app by surprise
let skipPop = 0;
const open = h => { if (!sheet.classList.contains('on')) history.pushState({ m: 'sheet' }, ''); pane.innerHTML = h; sheet.classList.add('on'); hydrate(pane); pendRestore(); };
const close = () => { if (!sheet.classList.contains('on')) return; sheet.classList.remove('on'); if (history.state?.m === 'sheet') { skipPop++; history.back(); } };
window.addEventListener('popstate', ev => {
  if (skipPop) { skipPop--; return; }
  const v = $('viewer');
  if (v?.classList.contains('on')) { v.classList.remove('on'); v.innerHTML = ''; return; }
  if (sheet.classList.contains('on')) { sheet.classList.remove('on'); return; }
  if (ev.state?.sec && ev.state.sec !== sec) { sec = ev.state.sec; render(); }
});
const pickBtns = (id, kind) => `<div class="pickrow"><button type="button" class="btn sky" data-pickcam="${id}">📷 ${kind === 'video' ? 'Record video' : 'Take photos'}</button><button type="button" class="btn ghost" data-pickgal="${id}">🖼 From gallery</button></div>${kind === 'video' ? '' : `<button type="button" class="linkb meta" data-pickcam="${id}" data-native="1">Use phone camera instead</button>`}<span class="pickname meta" id="${id}n"></span>`;
// photos pile up: each Take photo / From gallery adds to the list (many photos per step)
const pend = {}, pendKey = {}; let pendBusy = 0;
// which order + step the open sheet is for (so photos already taken survive the phone reloading the page)
const sheetKey = id => { const b = pane.querySelector('.acts [data-saveqcm],.acts [data-saveslip],.acts [data-savedel],.acts [data-saveadel],.acts [data-savepack],.acts [data-saverdel],.acts [data-saverfail],.acts [data-saverhand],.acts [data-savernote],.acts [data-savestart]'); if (!b) return null;
  const [k, v] = Object.entries(b.dataset).find(([k]) => k.startsWith('save')) || []; return k ? `pp:${k}:${v}:${id}` : null; };
const pendSave = id => { try { if (pendKey[id]) localStorage.setItem(pendKey[id], JSON.stringify((pend[id] || []).filter(x => x.path).map(x => ({ path: x.path, type: x.type })))); } catch (_) {} };
const pendClear = id => { try { if (pendKey[id]) localStorage.removeItem(pendKey[id]); } catch (_) {} };
function pendRestore() { for (const id of Object.keys(pend)) { if (!$(id)) continue; pendKey[id] = sheetKey(id);
  try { const old = JSON.parse(localStorage.getItem(pendKey[id]) || '[]'); if (old.length) { pend[id] = old.map(x => ({ ...x, url: null })); showPend(id);
    old.forEach((x, i) => x.type.startsWith('image/') && sb.storage.from('photos').createSignedUrl(x.path, 3600).then(({ data }) => { if (data && pend[id][i]) { pend[id][i].url = data.signedUrl; showPend(id); } })); } } catch (_) {} } }
async function pickFiles(id, files, many) {
  if (!many) pend[id] = [];
  for (const f of files) {
    const it = { path: null, type: f.type || '', url: URL.createObjectURL(f), busy: true }; pend[id].push(it); pendBusy++; showPend(id);
    const folder = (pendKey[id] || '').split(':')[2] || 'misc';
    try { it.path = await uploadFile(f, folder); } catch (e) { toast('Upload failed: ' + (e.message || e)); } finally { pendBusy--; it.busy = false; }
    if (!it.path) pend[id].splice(pend[id].indexOf(it), 1);
    showPend(id); pendSave(id);
  }
}
const photoField = (label = 'Photo', id = 'ph', accept = 'image/*') => { pend[id] = []; pendKey[id] = null;
  return `<div class="field">${label}${accept.startsWith('image') ? ' <span class="meta">(add as many as you need)</span>' : ''}<input type="file" accept="${accept}" id="${id}" hidden${accept.startsWith('image') ? ' multiple' : ''}>${pickBtns(id, accept.startsWith('video') ? 'video' : 'photo')}</div><div class="pstrip" id="${id}s"></div>`; };
function showPend(id) {
  const box = $(id + 's'); if (!box) return;
  box.innerHTML = (pend[id] || []).map((f, i) => `<span class="pthumb${f.type.startsWith('image/') ? '' : ' vid'}${f.busy ? ' up' : ''}">${f.type.startsWith('image/') ? (f.url ? `<img src="${f.url}" alt="">` : '📷') : f.type.startsWith('audio/') ? (f.url ? `<audio controls src="${f.url}"></audio>` : '🎤 Voice') : '▶ Video'}${f.busy ? '<em>Uploading…</em>' : `<button type="button" data-unpick="${id}:${i}">✕</button>`}</span>`).join('');
  const n = (pend[id] || []).length, up = (pend[id] || []).filter(x => x.busy).length;
  if ($(id + 'n')) $(id + 'n').textContent = n ? `✓ ${n - up} saved${up ? ` · ${up} uploading…` : ''}${n - up ? ' — tap again to add more' : ''}` : '';
}
const radios = (name, map, sel) => `<div class="opts">${Object.entries(map).map(([k, n]) => `<label class="opt"><input type="radio" name="${name}" value="${esc(k)}" ${k === sel ? 'checked' : ''}>${esc(n)}</label>`).join('')}</div>`;
const val = name => pane.querySelector(`[name=${name}]:checked`)?.value;
const back = '<button class="btn ghost" data-close>Back</button>';


// Price breakdown from Shopify: products, delivery, COD fee, discount
const collectLine = o => o.cod && (RIDER_RT.includes(o.route) || /karachi/i.test(o.city || '')) ? `<div class="pbr tot3"><span>Rider collects${o.collect_amt != null ? ' <span class="meta">(set by you)</span>' : ''}</span><b>${rs(dueAmt(o))} <button class="linkb" data-setcol="${o.id}">✎ Change</button></b></div>` : '';
function priceBox(o) {
  if (o.price_items == null) return o.cod && isAdmin() ? `<div class="pbox">${collectLine(o)}</div>` : '';
  const r = n => 'Rs ' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const it = Number(o.price_items), sh = Number(o.price_ship || 0), cf = Number(o.price_cod || 0), ds = Number(o.price_disc || 0), tot = it + sh + cf - ds;
  const row = (k, v, c = '') => `<div class="pbr ${c}"><span>${k}</span><b>${v}</b></div>`;
  const diff = o.route !== 'leopards' && Math.abs(tot - Number(o.amount || 0)) >= 1;
  return `<div class="pbox">${row('Products', r(it))}${row('Delivery charge', sh ? r(sh) : 'Free')}${cf ? row('COD fee', r(cf)) : ''}${ds ? row('Discount', '− ' + r(ds), 'disc') : ''}${row('Total (Shopify)', r(tot), 'tot')}${cf && (RIDER_RT.includes(o.route) || /karachi/i.test(o.city || '')) ? row('Total without COD fee', r(tot - cf), 'tot2') : ''}${diff ? `<p class="meta warnt">App amount is ${r(o.amount)} — different from Shopify</p>` : ''}${collectLine(o)}</div>`;
}
async function detail(o) {
  open(`<h3>${esc(o.code)} · ${esc(o.customer)}</h3><p class="meta">Loading history…</p>`);
  const { data: ev } = await sb.from('order_events').select('*').eq('order_id', o.id).order('created_at');
  const a = [];
  if (['owner', 'manager', 'packing'].includes(me.role) && !o.blocked && !['new', 'cancelled'].includes(o.stage) && (isAdmin() || !['delivered', 'returned'].includes(o.stage) || (o.stage === 'delivered' && o.route === 'pickup'))) a.push(`<button class="btn ghost" data-undo="${o.id}">↶ Undo last step</button>`);
  if (isAdmin() && (needTk(o) || o.tracking) && (needTk(o) || (o.tracking && ['postex', 'leopards', 'local'].includes(o.route)))) a.push(`<button class="btn ${needTk(o) ? 'sky' : 'ghost'}" data-addtk="${o.id}">${o.tracking ? 'Change tracking' : 'Add tracking'}</button>`);
  if (isAdmin()) {
    if (['new', 'printed', 'packed', 'ready', 'dispatched', 'delivered'].includes(o.stage) && !o.blocked) a.push(`<button class="btn ${o.stage === 'packed' ? 'sky' : 'ghost'}" data-route="${o.id}">${o.route ? 'Change route' : o.stage === 'packed' ? 'Set route' : 'Plan route'}</button>`);
    if (o.stage === 'ready' && o.route === 'leopards') a.push(`<button class="btn sky" data-book="${o.id}">Book: tracking + slip</button>`);
    if (o.stage === 'ready' && o.route === 'postex') a.push(`<button class="btn sky" data-pxhand="${o.id}">Handed to PostEx</button>`);
    if (['new', 'printed', 'packed', 'ready', 'dispatched'].includes(o.stage) && !(o.route === 'pickup' && o.stage === 'ready')) a.push(`<button class="btn sky" data-admindel="${o.id}">Mark delivered</button>`);
    if (o.stage === 'dispatched') a.push(`<button class="btn ghost" data-do="returned" data-note="Parcel returned" data-id="${o.id}">Returned</button>`);
    if (o.blocked) a.push(`<button class="btn sky" data-unblock="${o.id}">Release hold</button>`);
    if (o.stage === 'new') a.push(o.stock_status === 'short' ? `<button class="btn sky" data-arrived="${o.id}">Item arrived</button>` : `<button class="btn ghost" data-short="${o.id}">Item short</button>`);
    a.push(`<button class="btn ghost" data-flags="${o.id}">${o.urgent ? 'Urgent / note' : 'Mark urgent / note'}</button>`, `<button class="btn ghost" data-edit="${o.id}">Edit order</button>`);
    if (o.route === 'pickup' && o.stage === 'ready') a.push(`<button class="btn sky" data-deliver="${o.id}">Customer collected</button>`);
    if (!['delivered', 'returned', 'cancelled'].includes(o.stage)) a.push(`<button class="btn ghost" data-do="cancelled" data-note="Order cancelled" data-id="${o.id}">Cancel order</button>`);
  }
  a.push(`<button class="btn ghost" data-msg="${o.id}">Message</button>`);
  if (!o.blocked && !['delivered', 'returned', 'cancelled'].includes(o.stage)) a.push(`<button class="btn hotb" data-block="${o.id}">${isAdmin() ? 'Put on hold' : 'Report problem'}</button>`);
  const label = e => e.kind === 'msg' ? 'Message' : e.kind === 'note' ? esc(e.note) : e.kind === 'block' ? 'On hold / problem: ' + esc(e.note) : e.kind === 'unblock' ? 'Hold released' : e.kind === 'route' ? 'Route set' : ST[e.stage] || e.kind;
  open(`<h3>${esc(o.code)} · ${esc(o.customer)}</h3>
  ${o.stage !== 'cancelled' ? jStrip(o, ev) : ''}
  ${RIDER_RT.includes(o.route) && ['dispatched', 'delivered'].includes(o.stage) ? `<div class="mks" style="margin:-4px 0 8px">${marks(o)}</div>` : ''}
  <div class="row"><span class="pill">${CH[o.channel] || o.channel}</span>${o.urgent ? '<span class="pill urg">URGENT</span>' : ''}${track(o)}${isAdmin() ? `<span class="sp amt">${amt(o)}</span>` : ''}</div>
  ${isAdmin() ? priceBox(o) : ''}
  <p class="meta" style="margin:8px 0 0">${isAdmin() ? (o.cod ? 'COD' : 'Online') + ' · ' : ''}${esc(o.city)}${o.phone ? ' · <a href="tel:' + esc(o.phone) + '">' + esc(o.phone) + '</a>' : ''}${o.address ? '<br>' + esc(o.address) : ''}<br><span style="white-space:pre-line">${esc(o.items)}</span>
  ${o.route ? `<br>Route: ${RT[o.route]}${o.courier_service ? ' · ' + esc(o.courier_service) : ''}${o.courier_discount ? ' · discounted' : ''}${isAdmin() && o.tracking ? ' · Tracking: ' + esc(o.tracking) : ''}${isAdmin() && o.ship_charge ? ' · charges ' + rs(o.ship_charge) : ''}` : ''}
  ${o.pay_method && isAdmin() ? `<br>Payment on delivery: ${PAY[o.pay_method]}${o.collected ? ' ' + rs(o.collected) : ''}` : ''}</p>
  <div class="cpbar">${[['📋 Copy all', [o.customer, o.phone, o.address, o.city].filter(Boolean).join('\n')], ['Name', o.customer], ['Phone', o.phone], ['Address', [o.address, o.city].filter(Boolean).join(', ')]].filter(x => x[1]).map(([n, v]) => `<button class="btn ghost sm" data-copy="${esc(v)}">${n}</button>`).join('')}</div>
  ${o.pack_check ? `<p class="meta">Packing: ${esc(o.pack_check)}${o.slip_on ? ' · slip on' : ''}</p>` : ''}
  ${o.instructions ? `<p class="meta"><b>Note:</b> ${esc(o.instructions)}</p>` : ''}
  ${o.stock_status === 'short' ? `<p class="warn">Waiting for item${o.wait_from ? ' from ' + esc(o.wait_from) : ''}: ${esc(o.wait_note)}</p>` : ''}
  ${o.blocked ? `<p class="warn">Problem: ${esc(o.block_reason)}${o.block_note ? ' (' + esc(o.block_note) + ')' : ''}</p>` : ''}
  ${o.slip_path ? `<p class="meta">Booking slip:</p>${img(o.slip_path)}` : ''}
  ${isAdmin() ? `<div class="cmsg"><div class="row"><b>💬 Customer update</b><span class="sp"></span><button class="btn sky sm" data-cmsg="${o.id}">Copy</button>${o.phone && o.channel !== 'Daraz' ? `<a class="btn ghost sm" target="_blank" rel="noopener" href="https://wa.me/${waNum(o.phone)}?text=${encodeURIComponent(custMsg(o))}">WhatsApp</a>` : ''}</div><pre>${esc(custMsg(o))}</pre></div>` : ''}
  <ul class="tl">${(ev || []).map(e => `<li class="${e.kind === 'block' || e.stage === 'returned' ? 'hot' : ''}"><b>${label(e)}</b> · ${who(e.actor_name)} · ${clock(e.created_at)}${e.note && ['stage', 'route', 'msg'].includes(e.kind) ? `<div class="meta">${esc(e.note)}</div>` : ''}${e.photo_path ? img(e.photo_path) : ''}${e.audio_path ? aud(e.audio_path) : ''}</li>`).join('')}</ul>
  ${isAdmin() && RIDER_RT.includes(o.route) && !['delivered', 'cancelled', 'returned'].includes(o.stage) ? `<div class="row" style="margin:6px 0">${o.deliver_on && o.deliver_on > todayPK() ? `<span class="pill st">📅 Delivery on ${new Date(o.deliver_on + 'T12:00:00').toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short' })}</span>` : ''}<span class="sp"></span><button class="btn ghost sm" data-mvday="${o.id}">📅 Move to another day</button></div>` : ''}
  <div class="acts">${a.join('')}</div><div class="foot"><button class="btn ghost wide" data-close>Close</button></div>`);
}
function routeSheet(o) {
  open(`<h3>${esc(o.code)}: choose route</h3><p class="meta">${esc(o.city)} · ${amt(o)} · ${o.cod ? 'COD' : 'Online'}</p>
  <div class="opts">${Object.entries(RT).map(([k, n]) => `<label class="opt"><input type="radio" name="rt" value="${k}">${n}</label>`).join('')}</div>
  <p class="warn" id="rw" hidden></p>
  <div id="svf" hidden><label class="field">Leopards service<select id="sv">${SERVICES.map(s => `<option>${s}</option>`).join('')}</select></label>
  <label class="opt"><input type="checkbox" id="disc">Discounted</label></div>
  <label class="field" id="tkf" hidden>Tracking number<input type="text" id="tk" placeholder="Can be added later"></label>
  <div class="acts"><button class="btn sky" data-saveroute="${o.id}">Confirm</button>${back}</div>`);
  pane.querySelectorAll('[name=rt]').forEach(r => r.addEventListener('change', () => {
    const v = r.value; let msg = '';
    if (v === 'postex' && !o.cod) msg = 'This order is paid. Online orders usually go via Leopards.';
    if (v === 'postex' && o.amount > COD_LIMIT) msg = `COD is above ${rs(COD_LIMIT)}. Check the PostEx limit.`;
    if (v === 'leopards' && o.cod) msg = 'This is a COD order. COD usually goes via PostEx.';
    if (['rider', 'local'].includes(v) && !/karachi/i.test(o.city || '')) msg = 'This order is outside Karachi.';
    $('rw').textContent = msg; $('rw').hidden = !msg; $('tkf').hidden = v !== 'postex'; $('svf').hidden = v !== 'leopards';
  }));
}
function blockSheet(o, list, title, btn) {
  const adm = isAdmin() && !list;
  list = list || (holdR.length ? holdR.map(r => r.label) : REASONS);
  title = title || (adm ? 'why put it on hold?' : "what's the problem?"); btn = btn || (adm ? 'Put on hold' : 'Report problem');
  open(`<h3>${esc(o.code)}: ${title}</h3><div class="opts">${list.map(r => `<label class="opt"><input type="radio" name="rs" value="${esc(r)}">${esc(r)}</label>`).join('')}</div>
  ${adm ? '<label class="field">Or write a new reason (it will be added to the list)<input type="text" id="nhr"></label>' : ''}
  <label class="field">More details (optional)<input type="text" id="bn"></label>
  <div class="acts"><button class="btn hotb" data-saveblock="${o.id}">${btn}</button>${back}</div>`);
}
function editSheet(o) {
  open(`<h3>Edit ${esc(o.code)}</h3>
  <label class="field">Customer name<input type="text" id="ecu" value="${esc(o.customer)}"></label>
  <label class="field">Amount (Rs)<input type="number" id="eam" inputmode="numeric" value="${Number(o.amount) > 0 ? Number(o.amount) : ''}"></label>
  <div class="opts"><label class="opt"><input type="radio" name="epay" value="cod" ${o.cod ? 'checked' : ''}>COD</label><label class="opt"><input type="radio" name="epay" value="paid" ${o.cod ? '' : 'checked'}>Online (advance / bank)</label></div>
  <label class="field">Phone<input type="tel" id="eph" value="${esc(o.phone)}"></label>
  <label class="field">City / area<input type="text" id="eci" value="${esc(o.city)}"></label>
  <label class="field">Address<input type="text" id="ead" value="${esc(o.address)}"></label>
  <label class="field">Items<textarea id="eit" rows="4">${esc(o.items)}</textarea></label>
  <div class="acts"><button class="btn sky" data-saveedit="${o.id}">Save</button>${back}</div>`);
}
function addSheet() {
  const known = [...new Map(orders.filter(o => o.customer).map(o => [o.customer.trim().toLowerCase(), o])).values()];
  open(`<h3>New order</h3>
  <label class="field">Company<select id="nch">${Object.entries(CH).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
  <label class="field">Order no (optional, e.g. 8526)<input type="text" id="nno" inputmode="numeric"></label>
  <label class="field">Customer name (old customers fill in by themselves)<input type="text" id="ncu" list="custs" autocomplete="off"></label>
  <datalist id="custs">${known.map(o => `<option value="${esc(o.customer)}">${esc(o.city || '')}</option>`).join('')}</datalist>
  <label class="field">Phone<input type="tel" id="nph"></label>
  <label class="field">City / area<input type="text" id="nci" value="Karachi"></label>
  <label class="field">Address<input type="text" id="nad"></label>
  <label class="field">Amount (Rs) — leave empty if invoice not made yet<input type="number" id="nam" inputmode="numeric"></label>
  <div class="opts"><label class="opt"><input type="radio" name="pay" value="cod" checked>COD</label><label class="opt"><input type="radio" name="pay" value="paid">Online (advance / bank)</label></div>
  <label class="field">Items to send (one per line)<textarea id="nit" rows="4"></textarea></label>
  <label class="field">Note for Saeed (optional, e.g. "add to Malik Hamail parcel", "Leopards overnight")<input type="text" id="nins"></label>
  <label class="field">Route (optional — can be set later)<select id="nrt"><option value="">Decide later</option>${Object.entries(RT).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
  <label class="field" id="nsvf" hidden>Leopards service<select id="nsv">${SERVICES.map(x => `<option>${x}</option>`).join('')}</select></label>
  <label class="opt"><input type="checkbox" id="nurg">Urgent</label>
  <p class="warn" id="aw" hidden>Customer name is required.</p>
  <div class="acts"><button class="btn sky" data-saveadd>Add order</button>${back}</div>`);
  $('ncu').addEventListener('change', () => { const o = known.find(k => k.customer.trim().toLowerCase() === $('ncu').value.trim().toLowerCase()); if (!o) return;
    if (!$('nph').value) $('nph').value = o.phone || ''; if (!$('nad').value) $('nad').value = o.address || ''; if (o.city) $('nci').value = o.city; toast('Filled from earlier order ' + o.code); });
}
function taskSheet() {
  const dl = `<datalist id="places">${PLACES.map(p => `<option value="${p}">`).join('')}</datalist>`;
  open(`<h3>New rider task</h3>${radios('tk', TK, 'delivery')}
  <label class="field">What to do<input type="text" id="tt" placeholder="e.g. 2 candles Samira ki, Asif se lena"></label>
  <div class="row"><label class="field" style="flex:1">From<input type="text" id="tf" list="places"></label><label class="field" style="flex:1">To<input type="text" id="tto" list="places"></label></div>${dl}
  <label class="field">Phone (optional)<input type="tel" id="tph"></label>
  <label class="field">Details (address, items, instructions)<textarea id="tdt" rows="3"></textarea></label>
  ${radios('tc', { none: 'No payment', cash: 'Collect cash', cheque: 'Collect cheque' }, 'none')}
  <label class="field">Cash amount (Rs)<input type="number" id="tam" inputmode="numeric"></label>
  <label class="field">When (e.g. morning, after 3:30, before 11)<input type="text" id="tw"></label>
  <label class="field">Day<input type="date" id="td" value="${todayPK()}"></label>
  <label class="opt"><input type="checkbox" id="tu">Urgent</label>
  ${photoField('Attachment: invoice, address screenshot (optional)', 'tat', 'image/*,application/pdf')}
  <div class="acts"><button class="btn sky" data-savetask>Send to rider</button>${back}</div>`);
}
function cashSheet(k) {
  const title = { expense: 'Add expense', handover: 'Cash given', received: isAdmin() ? 'Cash given to rider' : 'Cash received' }[k];
  open(`<h3>${title}</h3><label class="field">Amount (Rs)<input type="number" id="camt" inputmode="numeric"></label>
  ${k === 'expense' ? `${radios('cat', Object.fromEntries(EXP.map(e => [e, e])), 'Petrol')}<label class="field">What for (details)<input type="text" id="cnote"></label>
    ${photoField('Bill / slip photo (required)')}<label class="opt"><input type="checkbox" id="noslip">No slip available</label><label class="field" id="nsf" hidden>Why no slip?<input type="text" id="nsr" placeholder="e.g. petrol pump gave no receipt"></label>`
  : k === 'handover' ? `${radios('to', { 'Raheel Bhai': 'Raheel Bhai', 'Rameez': 'Rameez' }, 'Raheel Bhai')}<label class="field">Note (optional)<input type="text" id="cnote"></label>`
  : `${radios('to', { 'Raheel Bhai': 'Raheel Bhai', 'Rameez': 'Rameez' }, isAdmin() ? me.display_name : 'Raheel Bhai')}<label class="field">Note (optional)<input type="text" id="cnote"></label>`}
  <div class="acts"><button class="btn sky" data-savecash="${k}">Save</button>${back}</div>`);
  if ($('noslip')) $('noslip').addEventListener('change', e => { $('nsf').hidden = !e.target.checked; });
}
// What the rider should collect: Karachi orders are collected WITHOUT the COD fee
const dueAmt = o => { if (!o.cod) return 0; if (o.collect_amt != null) return Number(o.collect_amt); const a = Number(o.amount || 0), cf = Number(o.price_cod || 0);
  if (cf && o.price_items != null && Math.abs(a - (Number(o.price_items) + Number(o.price_ship || 0) + cf - Number(o.price_disc || 0))) < 1 && (RIDER_RT.includes(o.route) || /karachi/i.test(o.city || ''))) return a - cf;
  return a; };
function payChoice(def, amount) {
  return `${radios('pm', PAY, def)}<label class="field">Cash received (Rs)<input type="number" id="amt" inputmode="numeric" placeholder="${amount ? 'To collect ' + Math.round(amount) : '0'}"></label>`;
}
function bookSheet(p, courier) {
  open(`<h3>Book: ${esc(p.customer)}</h3><p class="meta">${esc(p.code)} · ${esc(p.city || '')} · ${esc(p.courier_service || p.service || '')}${(p.courier_discount || p.discounted) ? ' · discounted' : ''}</p>
  ${photoField('Slip photo — tracking and charges fill in by themselves', 'slip')}
  <p class="meta" id="scanst"></p>
  <label class="field">Tracking number (optional — can add later)<input type="text" id="btk" autocapitalize="characters" value="${esc(p.tracking || '')}"></label>
  <label class="field">Charges paid (Rs)<input type="number" id="bch" inputmode="numeric"></label>
  <div class="acts"><button class="btn sky" data-savebook="${p.id}">Save booking</button>${back}</div>`);
  $('slip').addEventListener('change', async e => { const file = e.target.files[0]; if (!file) return;
    const st = m => { if ($('scanst')) $('scanst').textContent = m; };
    st('Reading slip… (first time can take 20 seconds)');
    const r = await scanSlip(file, st);
    if (r.tracking && $('btk')) $('btk').value = r.tracking;
    if (r.charge && $('bch')) $('bch').value = r.charge;
    st(r.tracking || r.charge ? 'Check the numbers below before saving.' : 'Could not read the slip. Please type the numbers.');
  });
}

// ---------- Events ----------
document.addEventListener('click', async e => {
  const vw = e.target.closest('[data-view],[data-vclose],[data-vshare]');
  if (vw) { e.preventDefault(); e.stopPropagation();
    if (vw.dataset.vclose !== undefined) { if (history.state?.m === 'viewer') history.back(); else { $('viewer').classList.remove('on'); $('viewer').innerHTML = ''; } }
    else if (vw.dataset.vshare) await shareFile(vw.dataset.vshare);
    else await openViewer(vw.dataset.view);
    return; }
  const cv = e.target.closest('a[data-cvia]'); if (cv) { const [id, via] = cv.dataset.cvia.split(':'); cvia[id] = via; return; }
  const t = e.target.closest('button, tr[data-rday], tr[data-rmch], [data-open], tr[data-tinfo]'); if (!t) { if (e.target === sheet) close(); return; }
  const d = t.dataset;
  if (d.sec) { if (d.sec !== sec) history.pushState({ m: 'sec', sec: d.sec }, ''); sec = d.sec; render(); }
  else if (d.tab) { tab = d.tab; render(); }
  else if (d.wzone) { wzone = d.wzone; render(); }
  else if (d.wtab) { wtab = d.wtab; render(); window.scrollTo(0, 0); }
  else if (d.wsrc) { wsrc = d.wsrc; render(); }
  else if (d.otile) { otile = otile === d.otile && d.otile !== 'all' ? 'all' : d.otile; opage = 0; render(); }
  else if (d.ofch) { of.ch = of.ch === d.ofch ? 'all' : d.ofch; opage = 0; render(); }
  else if (d.phz) { ph.z = d.phz; render(); }
  else if (d.phday) { ph.day = d.phday; ph.rows = null; render(); }
  else if (d.rscr) { rscr = d.rscr; if (rscr === 'report') rview = 'day'; render(); }
  else if (d.kio) kioskSheet(Number(d.pid), d.kio);
  else if (d.savekio) { if (!pend.kv?.length) return toast('Record the voice message first'); t.disabled = true; t.textContent = 'Saving…';
    const path = await upload('kv', 'att');
    if (!path) { t.disabled = false; t.textContent = 'Save'; return toast('Voice did not upload — try again'); }
    await rpc('kiosk_attendance', { p_token: attTok(), p_person: Number(d.savekio), p_kind: d.kind, p_audio: path, p_code: d.code }, d.kind === 'in' ? 'In saved' : 'Out saved'); }
  else if (d.grantws !== undefined) { t.disabled = true; const { data: pr } = await sb.from('profiles').select('id').eq('person_id', 1).maybeSingle(); if (!pr) return toast('Saeed account not found');
    const { error } = await sb.rpc('grant_att_device', { p_user: pr.id, p_minutes: 30 }); if (error) return toast(error.message); toast('Done — Saeed opens Attendance on his phone within 30 minutes'); t.disabled = false; }
  else if (d.regdev !== undefined) { t.disabled = true;
    const { data, error } = await sb.rpc('register_att_device', { p_name: 'Workshop phone' }); if (error) return toast(error.message);
    try { localStorage.setItem(ATK, data); } catch (_) {} attDevOk = true; toast('This phone is now the workshop phone'); render(); }
  else if (d.attcopy) { const tx = attText(Number(d.attcopy)); if (!tx) return toast('Nothing to copy for this month');
    try { await navigator.clipboard.writeText(tx); toast('Attendance copied — paste it in the chat'); } catch { open(`<h3>Copy attendance</h3><textarea class="cpta" rows="14">${esc(tx)}</textarea>${back}`); } }
  else if (d.amon) { amon = d.amon; load(); }
  else if (d.rdgo) { const t = new Date(rday + 'T12:00:00+05:00'); t.setDate(t.getDate() + Number(d.rdgo)); const n = t.toISOString().slice(0, 10); rday = n > todayPK() ? todayPK() : n; rview = 'day'; load(); }
  else if (d.rdt) { rdt = d.rdt; render(); }
  else if (d.rhide !== undefined) { rhide = !rhide; try { localStorage.setItem('rhide', rhide ? '1' : '0'); } catch (_) {} render(); }
  else if (d.rds) { rds = d.rds; render(); }
  else if (d.tlz) { tl.z = d.tlz; render(); }
  else if (d.unpick) { const [id, i] = d.unpick.split(':'); pend[id]?.splice(Number(i), 1); showPend(id); pendSave(id); }
  else if (d.tlday) { tl.day = d.tlday; tl.rows = null; render(); }
  else if (d.copy !== undefined) { try { await navigator.clipboard.writeText(t.dataset.copy); toast('Copied'); } catch { toast('Could not copy'); } }
  else if (d.ohider !== undefined) { ohideR = !ohideR; try { localStorage.setItem('ohideR', ohideR ? '1' : '0'); } catch {} opage = 0; render(); }
  else if (d.ohide !== undefined) { ohide = !ohide; try { localStorage.setItem('ohide', ohide ? '1' : '0'); } catch {} opage = 0; render(); }
  else if (d.ozone) { ozone = d.ozone; opage = 0; render(); }
  else if (d.ofrt) { of.rt = of.rt === d.ofrt ? 'all' : d.ofrt; opage = 0; render(); }
  else if (d.oclear !== undefined) { ozone = 'all'; otile = 'all'; of = { ch: 'all', rt: 'all', q: '' }; opage = 0; render(); }
  else if (d.opg) { opage += d.opg === 'next' ? 1 : -1; render(); window.scrollTo(0, 0); }
  else if (d.holdr !== undefined) holdReasonsSheet();
  else if (d.addhr !== undefined) { const v = $('nhr').value.trim(); if (!v) return toast('Write the reason'); t.disabled = true; if (await rpc('add_hold_reason', { p_label: v }, 'Reason added')) holdReasonsSheet(); }
  else if (d.rmhr) { if (await rpc('remove_hold_reason', { p_id: Number(d.rmhr) }, 'Reason removed')) holdReasonsSheet(); }
  else if (d.ksub) { ksub = d.ksub; render(); }
  else if (d.lsub) { lsub = d.lsub; render(); }
  else if (d.hstep) { hstep = d.hstep; render(); }
  else if (d.msub) { msub = d.msub; render(); }
  else if (d.rmch) { sec = 'more'; msub = 'all'; tab = 'all'; f = { ch: d.rmch, st: 'all', rt: 'all', q: '' }; render(); }
  else if (d.rday) { rday = d.rday; rview = 'day'; rsub = 'sum'; load(); }
  else if (d.rback !== undefined) { rview = 'list'; rday = todayPK(); load(); }
  else if (d.rsub) { rsub = d.rsub; render(); }
  else if (d.flow) { tab = 'all'; f.st = f.st === d.flow ? 'all' : d.flow; render(); }
  else if (d.st) { f.st = 'all'; render(); }
  else if (d.ch) { f.ch = d.ch; render(); }
  else if (d.rt) { f.rt = d.rt; render(); }
  else if (d.open) detail(find(d.open));
  else if (d.close !== undefined) close();
  else if (d.route) routeSheet(find(d.route));
  else if (d.saveroute) { const v = val('rt'); if (!v) return toast('Choose a route');
    await rpc('set_route', { p_order: Number(d.saveroute), p_route: v, p_tracking: $('tk').value.trim(), p_service: v === 'leopards' ? $('sv').value : null, p_discount: v === 'leopards' && $('disc').checked }, 'Route set'); }
  else if (d.addtk) { const o = find(d.addtk);
    open(`<h3>${esc(o.code)}: tracking number</h3><p class="meta">${esc(o.customer)} · ${o.route ? RT[o.route] : ''}</p>
    <label class="field">Tracking number<input type="text" id="atk" autocapitalize="characters" value="${esc(o.tracking || '')}"></label>
    <div class="acts"><button class="btn sky" data-saveatk="${o.id}">Save</button>${back}</div>`); setTimeout(() => $('atk')?.focus(), 50); }
  else if (d.saveatk) { const tk = $('atk').value.trim(); if (!tk) return toast('Enter the tracking number'); t.disabled = true;
    if (!await rpc('add_tracking', { p_order: Number(d.saveatk), p_tracking: tk }, 'Tracking saved')) t.disabled = false; }
  else if (d.pxhand && !isAdmin()) { t.disabled = true; if (!await rpc('postex_handed', { p_order: Number(d.pxhand), p_tracking: null }, 'Handed to PostEx')) t.disabled = false; }
  else if (d.pxhand) { const o = find(d.pxhand);
    open(`<h3>${esc(o.code)}: handed to PostEx</h3><p class="meta">${esc(o.customer)} · ${esc(o.city || '')} · ${o.cod ? 'COD ' + rs(o.amount) : 'Online'}</p>
    <label class="field">Tracking number (optional — can add later)<input type="text" id="pxt" autocapitalize="characters" value="${esc(o.tracking || '')}"></label>
    <div class="acts"><button class="btn sky" data-savepx="${o.id}">Save</button>${back}</div>`); }
  else if (d.savepx) { const tk = $('pxt').value.trim(); t.disabled = true;
    if (!await rpc('postex_handed', { p_order: Number(d.savepx), p_tracking: tk }, 'Handed to PostEx')) t.disabled = false; }
  else if (d.aladd || d.alno) { t.disabled = true; const ok = await sb.rpc('alert_decide', { p_id: Number(d.aladd || d.alno), p_add: !!d.aladd }); if (ok.error) toast(ok.error.message); else { toast(d.aladd ? 'Order added to the app' : 'Order not added'); load(); } }
  else if (d.undo) { $('toast').classList.remove('on'); await rpc('undo_step', { p_order: Number(d.undo) }, 'Step undone'); }
  else if (d.do) await rpc('move_order', { p_order: Number(d.id), p_stage: d.do, p_note: d.note || null }, 'Updated');
  else if (d.allprinted) { t.disabled = true; let n = 0; for (const id of d.allprinted.split(',')) { const { error } = await sb.rpc('move_order', { p_order: Number(id), p_stage: 'printed', p_note: 'Order slip printed', p_photo: null, p_collected: null, p_pay: null }); if (!error) n++; } toast(`${n} orders marked printed`); await load(); }
  else if (d.qci) { const o = find(d.qci), lines = String(o.items || '').split('\n').map(x => x.trim()).filter(Boolean);
    open(`<h3>${esc(o.code)}: QC items</h3><p class="meta">Tick each item after you check it against the order (item, size, quantity)</p>
    <div class="opts">${lines.map(l => `<label class="opt"><input type="checkbox" class="pci">${esc(l)}</label>`).join('') || '<div class="empty">No item list. Ask the manager.</div>'}</div>
    <div class="acts"><button class="btn sky" data-saveqci="${o.id}" data-total="${lines.length}">All items match</button>${back}</div>`); }
  else if (d.saveqci) { const tot = Number(d.total), n = pane.querySelectorAll('.pci:checked').length;
    if (n < tot) return toast(`Tick all items (${n} of ${tot})`); t.disabled = true;
    await rpc('qc_items', { p_order: Number(d.saveqci), p_checked: n, p_total: tot }, 'Items matched'); }
  else if (d.qcm) { const o = find(d.qcm);
    open(`<h3>${esc(o.code)}: QC photo / video</h3><p class="meta">Items on the scale (weight), quantity and labels clearly visible. A photo or a short video (under 30 seconds) is enough.</p>
    ${photoField('Photo')}${photoField('Video', 'vid', 'video/*')}
    <div class="acts"><button class="btn sky" data-saveqcm="${o.id}">Save</button>${back}</div>
    <div class="skipbox"><b>Or skip photo / video</b><p class="meta">Why is it being skipped?</p>
    <div class="opts">${['Raheel Bhai said to skip', 'Rameez Bhai said to skip', 'Skipped myself'].map((r, i) => `<label class="opt"><input type="radio" name="qskip" value="${r}">${r}</label>`).join('')}</div>
    <div class="acts"><button class="btn ghost" data-skipqcm="${o.id}">Skip</button></div></div>`); }
  else if (d.skipqcm) { const r = document.querySelector('input[name=qskip]:checked');
    if (!r) return toast('Choose why it is skipped'); t.disabled = true;
    await rpc('qc_skip', { p_order: Number(d.skipqcm), p_reason: r.value }, 'QC photo / video skipped'); }
  else if (d.saveqcm) { if (!pend.ph?.length && !pend.vid?.length) return toast('Add a photo or a video');
    t.disabled = true; t.textContent = `Uploading ${(pend.ph?.length || 0) + (pend.vid?.length || 0)}…`;
    const [ps, v1] = await Promise.all([uploadAll('ph', d.saveqcm), upload('vid', d.saveqcm)]);
    if (!ps.length && !v1) { t.disabled = false; t.textContent = 'Save'; return; }
    if (ps.length > 1) await sb.rpc('add_photos', { p_order: Number(d.saveqcm), p_paths: ps.slice(1), p_note: 'QC photo (weight, quantity, items)' });
    await rpc('qc_media', { p_order: Number(d.saveqcm), p_photo: ps[0] || null, p_video: v1 }, `QC saved (${ps.length} photo${ps.length === 1 ? '' : 's'}${v1 ? ' + video' : ''})`); }
  else if (d.packd) { t.disabled = true; await rpc('pack_done', { p_order: Number(d.packd), p_photo: null }, 'Packed'); }
  else if (d.pack) { const o = find(d.pack), lines = String(o.items || '').split('\n').map(x => x.trim()).filter(Boolean);
    open(`<h3>${esc(o.code)}: pack and check</h3><p class="meta">Tick each item after you put it in the parcel</p>
    <div class="opts">${lines.map((l, i) => `<label class="opt"><input type="checkbox" class="pci">${esc(l)}</label>`).join('') || '<div class="empty">No item list. Check with the manager.</div>'}</div>
    ${photoField('Photo of all items before sealing (required)')}${photoField('Photo of sealed parcel (optional)', 'ph2')}
    <div class="acts"><button class="btn sky" data-savepack="${o.id}" data-total="${lines.length}">Packed</button>${back}</div>`); }
  else if (d.savepack) { const tot = Number(d.total), n = pane.querySelectorAll('.pci:checked').length;
    if (n < tot) return toast(`Tick all items (${n} of ${tot} ticked)`); if (!pend.ph?.length) return toast('Take a photo of the items first');
    t.disabled = true; const [p1, p2] = await Promise.all([upload('ph', d.savepack), upload('ph2', d.savepack)]);
    if (!p1) { t.disabled = false; return; }
    await rpc('pack_order', { p_order: Number(d.savepack), p_checked: n, p_total: tot, p_photo: p1, p_photo2: p2 }, 'Packed and checked'); }
  else if (d.slip) { const o = find(d.slip); open(`<h3>${esc(o.code)}: label on every carton</h3><p class="meta">${esc(o.customer)} · ${esc(o.city)} · ${o.route ? RT[o.route] : 'route not set yet'}</p>${photoField('Photo of the parcel with label (optional)')}<div class="acts"><button class="btn sky" data-saveslip="${o.id}">Label is on</button>${back}</div>`); }
  else if (d.saveslip) { t.disabled = true; const ps = await uploadAll('ph', d.saveslip), p = ps[0] || null; if (ps.length > 1) await sb.rpc('add_photos', { p_order: Number(d.saveslip), p_paths: ps.slice(1), p_note: 'Label on carton' }); await rpc('slip_done', { p_order: Number(d.saveslip), p_photo: p }, 'Label on — ready to ship'); }
  else if (d.deliver) { const o = find(d.deliver); open(`<h3>${esc(o.code)}: collected</h3><p class="meta">${esc(o.customer)} · ${o.cod ? 'COD ' + rs(o.amount) : 'Online'}</p>${payChoice(o.cod ? 'cash' : 'none', dueAmt(o))}${photoField()}<div class="acts"><button class="btn sky" data-savedel="${o.id}">Customer collected</button>${back}</div>`); }
  else if (d.admindel) { const o = find(d.admindel), rider = RIDER_RT.includes(o.route);
    const cashWho = rider ? `<div id="cw"><p class="meta" style="margin:8px 0 4px">Who has the cash?</p>${radios('cw', { rider: 'The rider (added to the rider\'s cash)', me: 'Received by me / office' }, 'rider')}</div>` : '';
    open(`<h3>${esc(o.code)}: delivered</h3><p class="meta">${esc(o.customer)} · ${o.route ? RT[o.route] : 'Medium not set'} · ${o.cod ? 'COD ' + rs(o.amount) : 'Online'}</p>
    ${o.stage !== 'dispatched' ? `<p class="warn">Current stage is "${ST[o.stage]}". It will move straight to Delivered.</p>` : ''}
    <p class="meta" style="margin:8px 0 4px">Payment</p>${payChoice(o.cod ? 'cash' : 'none', dueAmt(o))}${cashWho}
    <label class="field">Note (optional)<input id="dnote" placeholder="e.g. rider confirmed, written in the notebook"></label>
    ${photoField('Photo (optional)')}<div class="acts"><button class="btn sky" data-saveadel="${o.id}">Delivered</button>${back}</div>`); }
  else if (d.saveadel) { t.disabled = true; const o = find(d.saveadel), pm = val('pm') || 'none', a = pm === 'cash' ? Number($('amt').value) || 0 : 0;
    const direct = pm === 'cash' && RIDER_RT.includes(o.route) && val('cw') === 'me', p = await upload('ph', o.id), n = $('dnote').value.trim();
    const note = ['Marked delivered by ' + (me.display_name || 'admin'), PAY[pm] + (a ? ' ' + rs(a) : '') + (direct ? ' (received directly, not with the rider)' : ''), n].filter(Boolean).join(' · ');
    await rpc('move_order', { p_order: o.id, p_stage: 'delivered', p_note: note, p_photo: p, p_collected: direct ? null : a, p_pay: direct ? 'none' : pm }, 'Marked delivered'); }
  else if (d.savedel) { t.disabled = true; const o = find(d.savedel), pm = val('pm') || 'none', a = pm === 'cash' ? Number($('amt').value) || 0 : 0, p = await upload('ph', o.id);
    await rpc('move_order', { p_order: o.id, p_stage: 'delivered', p_note: PAY[pm] + (a ? ' ' + rs(a) : ''), p_photo: p, p_collected: a, p_pay: pm }, 'Marked delivered'); }
  // rider day
  // rider round (new flow)
  else if (d.creply) { const [id, r] = d.creply.split('|'); t.disabled = true; const p = await getPos(); await rpc('rider_contact', { p_order: Number(id), p_via: cvia[id] || 'call', p_reply: r, ...gp(p) }, 'Reply saved'); }
  else if (d.startgo !== undefined) {
    const os = rplan ? rplan.ids.slice() : [], tsk = rplan ? rplan.tids.slice() : [];
    if (!os.length && !tsk.length) return toast('Choose at least one parcel or task');
    const nc = os.map(find).filter(o => o && selfDel(o) && !o.contact_at).length;
    const lastBack = [...rlog].reverse().find(l => ['arrived', 'end_route'].includes(l.kind)), wm = lastBack ? Math.round((Date.now() - ts(lastBack.created_at)) / 6e4) : 0;
    rstart.os = os; rstart.tsk = tsk; rstart.wm = wm;
    open(`<h3>Start round · ${os.length} parcels${tsk.length ? ', ' + tsk.length + ' tasks' : ''}</h3>${nc ? `<p class="warn">${nc} customer(s) not contacted yet</p>` : ''}
      ${photoField('Photo: parcels on the bike')}
      <div class="field"><span>Workshop wait: <b>${wm ? fmtM(wm) : '—'}</b></span></div>
      <label class="field">What did you do at the workshop? (required)<input type="text" id="wwr" placeholder="e.g. waited for a parcel to be packed"></label>
      ${voiceField('Or say it in a voice note')}
      <div class="acts"><button class="btn sky" data-savestart>Start round</button>${back}</div>`); }
  else if (d.savestart !== undefined) { if (!$('wwr').value.trim() && !pend.vc?.length) return toast('Write or record what you did at the workshop'); t.disabled = true; const [ph, p] = await Promise.all([upload('ph', 'rounds'), getPos()]), vc = await uploadAll('vc', 'voice');
    const why = [$('wwr').value.trim(), vc.length ? '🎤 voice note' : ''].filter(Boolean).join(' · ');
    await sb.rpc('round_order', { p_orders: rstart.os });
    const ok = await rpc('start_route', { p_orders: rstart.os, p_tasks: rstart.tsk, ...gp(p), p_photo: ph, p_wait_reason: why || null, p_wait_min: rstart.wm }, 'Round started. Drive safe!');
    if (ok !== false) rplan = null;
    if (ok !== false && vc.length) { await sb.rpc('set_wait_audio', { p_path: vc[0] }); for (const oid of rstart.os) { await sb.rpc('add_voice', { p_order: oid, p_path: vc[0], p_note: 'Workshop wait: ' + ($('wwr')?.value.trim() || 'voice note') }); break; } } }
  else if (d.rdel) { const o = find(d.rdel); open(`<h3>${shortNo(o)} · ${esc(o.customer)}: delivered</h3><p class="meta">${esc(areaOf(o))} · ${o.cod ? '<b>To collect ' + rs(dueAmt(o)) + '</b>' + (dueAmt(o) !== Number(o.amount) ? ' (without COD fee)' : '') : 'No payment to collect'}</p>
      <p class="meta">Fill these in any order — each one is optional</p>
      <div class="field"><span>Asked the customer to check the parcel?</span></div>${radios('ak', { yes: 'Yes, asked', no: 'No' }, '')}
      <div class="field"><span>Customer checked it?</span></div>${radios('ck', { yes: 'Yes, checked', no: 'No' }, '')}
      <div class="field"><span>Items</span></div>${radios('cn', { ok: 'All correct', complaint: 'Complaint' }, '')}
      <label class="field" id="cnf" hidden>What is the complaint?<input type="text" id="cnt"></label>
      <div class="field"><span>Money received <span class="meta">— write exactly what you got</span></span></div>
      <div class="paysplit"><label class="field">💵 Cash (Rs)<input type="number" id="pcash" inputmode="numeric" placeholder="0"></label><label class="field">📲 Online (Rs)<input type="number" id="ponl" inputmode="numeric" placeholder="0"></label></div>
      <label class="field">Anything different? (optional)<input type="text" id="pnote" placeholder="e.g. customer paid less, rest tomorrow"></label>
      ${voiceField('Voice note: complaint or extra note (optional)')}
      <div class="acts"><button class="btn sky" data-saverdel="${o.id}">Delivered</button>${back}</div>`);
    pane.querySelectorAll('input[name=cn]').forEach(r => r.addEventListener('change', () => { $('cnf').hidden = val('cn') !== 'complaint'; })); }
  else if (d.saverdel) { const id = Number(d.saverdel), cn = val('cn'), note = $('cnt')?.value.trim() || '';
    if (cn === 'complaint' && !note && !pend.vc?.length) return toast('Write or record the complaint');
    const ca = Math.max(0, Number($('pcash').value) || 0), on = Math.max(0, Number($('ponl').value) || 0), pn = $('pnote').value.trim();
    t.disabled = true; const pm = ca ? 'cash' : on ? 'online' : 'none', a = ca, [ph, p] = await Promise.all([upload('ph', id), getPos()]), vc = await uploadAll('vc', 'voice');
    { const o = find(id), due = o ? dueAmt(o) : 0, parts = [ca ? 'Cash ' + rs(ca) : '', on ? 'Online ' + rs(on) : ''].filter(Boolean);
      const txt = `Payment: ${parts.join(' + ') || 'nothing received'}${o?.cod && Math.abs(ca + on - due) >= 1 ? ` · to collect was ${rs(due)} (difference ${rs(ca + on - due)})` : ''}${pn ? ' · ' + pn : ''}`;
      if (ca || on || pn || o?.cod) await sb.rpc('add_voice', { p_order: id, p_path: null, p_note: txt }); }
    const yn = v => v === 'yes' ? true : v === 'no' ? false : null;
    await sb.rpc('rider_check', { p_order: id, p_asked: yn(val('ak')), p_check: yn(val('ck')), p_cond: cn || null, p_note: note });
    if (vc.length) await sb.rpc('add_voice', { p_order: id, p_path: vc[0], p_note: cn === 'complaint' ? 'Complaint' : 'Delivery note' });
    await rpc('rider_stop', { p_order: id, p_result: 'delivered', p_reason: null, p_collected: a, p_pay: pm, p_photo: ph, ...gp(p) }, 'Delivered'); }
  else if (d.rfail) { const o = find(d.rfail); open(`<h3>${shortNo(o)} · ${esc(o.customer)}: not ${o.route === 'rider' ? 'delivered' : 'handed'}</h3><div class="opts">${FAIL.map(r => `<label class="opt"><input type="radio" name="rs" value="${esc(r)}">${r}</label>`).join('')}</div>
      <label class="field">Details (optional)<input type="text" id="bn"></label>${voiceField('Or say why in a voice note')}${photoField('Photo (optional)')}
      <div class="acts"><button class="btn hotb" data-saverfail="${o.id}">Save</button>${back}</div>`); }
  else if (d.saverfail) { const v = val('rs'); if (!v && !pend.vc?.length) return toast('Choose a reason or record a voice note'); const id = Number(d.saverfail);
    t.disabled = true; const [ph, p] = await Promise.all([upload('ph', id), getPos()]), vc = await uploadAll('vc', 'voice');
    if (vc.length) await sb.rpc('add_voice', { p_order: id, p_path: vc[0], p_note: 'Why not delivered' });
    if (ph) await sb.rpc('add_photos', { p_order: id, p_paths: [ph], p_note: 'Not delivered · photo' });
    await rpc('rider_stop', { p_order: id, p_result: 'failed', p_reason: [v || 'Not delivered', $('bn').value.trim(), vc.length ? '🎤 voice note' : ''].filter(Boolean).join(' · '), p_collected: null, p_pay: null, p_photo: null, ...gp(p) }, 'Saved. Rameez can see it.'); }
  else if (d.rhand) { const o = find(d.rhand); open(`<h3>${shortNo(o)}: handed to ${o.route === 'rickshaw' ? 'rickshaw' : 'courier'}</h3><label class="field">To whom (courier name / rickshaw no)<input type="text" id="hn"></label>${photoField('Courier receipt / booking slip photo')}${voiceField()}<div class="acts"><button class="btn sky" data-saverhand="${o.id}">Handed over</button>${back}</div>`); }
  else if (d.saverhand) { const id = Number(d.saverhand); t.disabled = true; const [ph, p] = await Promise.all([upload('ph', id), getPos()]), vc = await uploadAll('vc', 'voice');
    if (vc.length) await sb.rpc('add_voice', { p_order: id, p_path: vc[0], p_note: 'Courier note' });
    await rpc('rider_stop', { p_order: id, p_result: 'handed', p_reason: $('hn').value.trim(), p_collected: null, p_pay: null, p_photo: ph, ...gp(p) }, 'Saved'); }
  else if (d.rnote) { const o = find(d.rnote); open(`<h3>${shortNo(o)} · note</h3><label class="field">Write (optional)<input type="text" id="rnt"></label>${voiceField('Voice note')}<div class="acts"><button class="btn sky" data-savernote="${o.id}">Save</button>${back}</div>`); }
  else if (d.savernote) { const id = Number(d.savernote), txt = $('rnt').value.trim(); if (!txt && !pend.vc?.length) return toast('Write or record something');
    t.disabled = true; const vc = await uploadAll('vc', 'voice');
    const r = await sb.rpc('add_voice', { p_order: id, p_path: vc[0] || null, p_note: txt || 'Rider note' }); if (r.error) return toast(r.error.message);
    toast('Note saved'); close(); }
  else if (d.rrepcopy !== undefined) { try { await navigator.clipboard.writeText(rrepText); toast('Day report copied'); } catch { open(`<h3>Day report</h3><textarea class="cpta" rows="16">${esc(rrepText)}</textarea>${back}`); } }
  else if (d.tinfo) { const t = findT(d.tinfo); if (!t) return;
    const row = (k, v) => v ? `<div class="pbr"><span>${k}</span><b style="text-align:right;white-space:normal">${v}</b></div>` : '';
    open(`<h3>${esc(t.title)}</h3><span class="src src-t">Task T-${t.id}</span>
      <div class="pbox">${row('Type', TK[t.kind])}${row('Pick from', esc(t.pick_from || ''))}${row('Take to', esc(t.drop_to || ''))}${row('Phone', t.phone ? `<a href="tel:${esc(t.phone)}">${esc(t.phone)}</a>` : '')}${row('Collect', t.collect && t.collect !== 'none' ? (t.collect_amount ? rs(t.collect_amount) : t.collect) : '')}${row('Day', t.due_day ? new Date(t.due_day + 'T12:00:00').toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short' }) : '')}${row('Status', { open: 'To take', onroute: 'With rider', done: 'Done', failed: 'Not done', cancelled: 'Cancelled' }[t.status])}</div>
      ${t.details ? `<p style="white-space:pre-wrap;font-size:16px">📝 ${esc(t.details)}</p>` : ''}${t.attach_path ? img(t.attach_path) : ''}
      <div class="foot"><button class="btn ghost wide" data-close>Close</button></div>`); }
  else if (d.addtround) { t.disabled = true; await rpc('add_task_to_round', { p_task: Number(d.addtround) }, 'Added to this round'); }
  else if (d.mvday || d.mvtask) { const tm = new Date(Date.now() + 864e5 + 5 * 36e5).toISOString().slice(0, 10), nm = d.mvday ? (o => shortNo(o) + ' · ' + esc(o.customer))(find(d.mvday)) : esc(findT(d.mvtask).title);
    open(`<h3>Move to another day</h3><p class="meta">${nm}</p><label class="field">Day<input type="date" id="mvd" value="${tm}" min="${todayPK()}"></label><label class="field">Why? (optional)<input type="text" id="mvn" placeholder="e.g. customer asked for tomorrow"></label>
      <div class="acts"><button class="btn sky" data-savemv="1" ${d.mvday ? `data-o="${d.mvday}"` : `data-t="${d.mvtask}"`}>Move</button>${back}</div>`); }
  else if (d.savemv) { const dv = $('mvd').value; if (!dv) return toast('Choose the day'); t.disabled = true;
    await rpc('move_to_day', { p_order: d.o ? Number(d.o) : null, p_task: d.t ? Number(d.t) : null, p_day: dv, p_note: $('mvn').value.trim() }, 'Moved'); }
  else if (d.addround) { t.disabled = true; await rpc('add_to_round', { p_order: Number(d.addround) }, 'Added to this round'); }
  else if (d.setcol) { const o = find(d.setcol); open(`<h3>${shortNo(o)} · amount to collect</h3><p class="meta">Order total ${rs(o.amount)}${o.price_cod ? ' · COD fee ' + rs(o.price_cod) : ''}</p>
      <label class="field">Rider should collect (Rs)<input type="number" id="colv" inputmode="numeric" value="${dueAmt(o)}"></label>
      <div class="acts"><button class="btn sky" data-savecol="${o.id}">Save</button>${o.collect_amt != null ? `<button class="btn ghost" data-savecol="${o.id}" data-reset="1">Back to automatic</button>` : ''}${back}</div>`); }
  else if (d.savecol) { const id = Number(d.savecol), o = find(id), v = d.reset ? null : Number($('colv').value);
    if (!d.reset && !(v >= 0)) return toast('Write the amount'); t.disabled = true;
    await rpc('set_collect_amt', { p_order: id, p_amount: v }, 'Saved'); }
  else if (d.rtile) { rtile = d.rtile; render(); }
  else if (d.rhd !== undefined) { rhd = !rhd; try { localStorage.setItem('rhd', rhd ? '1' : '0'); } catch (_) {} render(); }
  else if (d.etake) { rplan = rplan || { ids: [], tids: [] }; const id = Number(d.etake), i = rplan.ids.indexOf(id); i >= 0 ? rplan.ids.splice(i, 1) : rplan.ids.push(id); if (!rplan.ids.length && !rplan.tids.length) rplan = null; render(); }
  else if (d.etaket) { rplan = rplan || { ids: [], tids: [] }; const id = Number(d.etaket), i = rplan.tids.indexOf(id); i >= 0 ? rplan.tids.splice(i, 1) : rplan.tids.push(id); if (!rplan.ids.length && !rplan.tids.length) rplan = null; render(); }
  else if (d.planr !== undefined) { rplan = { ids: [], tids: [] }; render(); }
  else if (d.planx !== undefined) { rplan = null; render(); }
  else if (d.rsel) { const id = Number(d.rsel), i = rplan.ids.indexOf(id); i >= 0 ? rplan.ids.splice(i, 1) : rplan.ids.push(id); render(); }
  else if (d.rselt) { const id = Number(d.rselt), i = rplan.tids.indexOf(id); i >= 0 ? rplan.tids.splice(i, 1) : rplan.tids.push(id); render(); }
  else if (d.rup || d.rdown) { const i = Number(d.rup || d.rdown), j = d.rup ? i - 1 : i + 1, a = rplan.ids; [a[i], a[j]] = [a[j], a[i]]; render(); }
  else if (d.setarea) { const o = find(d.setarea); open(`<h3>${shortNo(o)} · ${esc(o.customer)}: area</h3><label class="field">Area name<input type="text" id="arn" value="${esc(o.area || '')}" placeholder="e.g. DHA Phase 6, Gulshan Block 13"></label>
      <label class="field">Address (optional)<input type="text" id="adr" value="${esc(o.address || '')}"></label><div class="acts"><button class="btn sky" data-savearea="${o.id}">Save</button>${back}</div>`); }
  else if (d.savearea) { const a = $('arn').value.trim(); if (!a) return toast('Write the area'); t.disabled = true; await rpc('set_area', { p_order: Number(d.savearea), p_area: a, p_address: $('adr').value.trim() }, 'Area saved'); }
  else if (d.rec) toggleRec(d.rec, t);
  else if (d.riderout !== undefined) kioskSheet(me.person_id, 'out', true);
  else if (d.arrive !== undefined) kioskSheet(me.person_id, 'in', true);
  else if (d.saverv) { if (!pend.kv?.length) return toast('Record the voice message first'); t.disabled = true; t.textContent = 'Saving…';
    const path = await upload('kv', 'att');
    if (!path) { t.disabled = false; t.textContent = 'Save'; return toast('Voice did not upload — try again'); }
    const p = await getPos(); await rpc('rider_att_voice', { p_kind: d.kind, p_audio: path, p_code: d.code, ...gp(p) }, d.kind === 'in' ? 'In saved' : 'Out saved. Good night!'); }
  else if (d.startroute !== undefined) {
    const os = [...document.querySelectorAll('.pick[data-o]:checked')].map(c => Number(c.dataset.o)), tsk = [...document.querySelectorAll('.pick[data-t]:checked')].map(c => Number(c.dataset.t));
    if (!os.length && !tsk.length) return toast('Tick at least one parcel or task');
    t.disabled = true; const p = await getPos();
    await rpc('start_route', { p_orders: os, p_tasks: tsk, ...gp(p) }, 'Route started. Drive safe!'); }
  else if (d.endroute !== undefined) { t.disabled = true; const p = await getPos(); await rpc('end_route', gp(p), 'Route finished'); }
  else if (d.stop) { const o = find(d.stop); open(`<h3>${esc(o.code)}: delivered</h3><p class="meta">${esc(o.customer)} · ${esc(o.city)} · ${o.cod ? 'COD ' + rs(o.amount) : 'Online'}</p>${payChoice(o.cod ? 'cash' : 'none', dueAmt(o))}${photoField('Photo: parcel at door, or payment screenshot')}<div class="acts"><button class="btn sky" data-savestop="${o.id}">Delivered</button>${back}</div>`); }
  else if (d.savestop) { t.disabled = true; const pm = val('pm') || 'none', a = pm === 'cash' ? Number($('amt').value) || 0 : 0, [ph, p] = await Promise.all([upload('ph', d.savestop), getPos()]);
    await rpc('rider_stop', { p_order: Number(d.savestop), p_result: 'delivered', p_reason: null, p_collected: a, p_pay: pm, p_photo: ph, ...gp(p) }, 'Delivered'); }
  else if (d.fail) blockSheet(find(d.fail), FAIL, 'why not delivered?', 'Save');
  else if (d.hand) { const o = find(d.hand); open(`<h3>${esc(o.code)}: handed over</h3><label class="field">To whom (courier name / rickshaw no)<input type="text" id="hn"></label>${photoField()}<div class="acts"><button class="btn sky" data-savehand="${o.id}">Handed over</button>${back}</div>`); }
  else if (d.savehand) { t.disabled = true; const [ph, p] = await Promise.all([upload('ph', d.savehand), getPos()]);
    await rpc('rider_stop', { p_order: Number(d.savehand), p_result: 'handed', p_reason: $('hn').value.trim(), p_collected: null, p_pay: null, p_photo: ph, ...gp(p) }, 'Saved'); }
  else if (d.tdone) { const k = findT(d.tdone); open(`<h3>Done: ${esc(k.title)}</h3>${payChoice(k.collect === 'cash' ? 'cash' : k.collect === 'cheque' ? 'cheque' : 'none', k.collect_amount || 0)}<label class="field">Note (optional)<input type="text" id="tn"></label>${photoField()}<div class="acts"><button class="btn sky" data-savetdone="${k.id}">Done</button>${back}</div>`); }
  else if (d.savetdone) { t.disabled = true; const pm = val('pm') || 'none', a = pm === 'cash' ? Number($('amt').value) || 0 : 0, [ph, p] = await Promise.all([upload('ph', 'tasks'), getPos()]);
    await rpc('task_result', { p_task: Number(d.savetdone), p_ok: true, p_note: $('tn').value.trim(), p_collected: a, p_pay: pm, p_photo: ph, ...gp(p) }, 'Task done'); }
  else if (d.tfail) { const k = findT(d.tfail); open(`<h3>Not done: ${esc(k.title)}</h3><div class="opts">${FAIL.map(r => `<label class="opt"><input type="radio" name="rs" value="${esc(r)}">${r}</label>`).join('')}</div><label class="field">Details<input type="text" id="bn"></label><div class="acts"><button class="btn hotb" data-savetfail="${k.id}">Save</button>${back}</div>`); }
  else if (d.savetfail) { const v = val('rs'); if (!v) return toast('Choose a reason'); t.disabled = true; const p = await getPos();
    await rpc('task_result', { p_task: Number(d.savetfail), p_ok: false, p_note: [v, $('bn').value.trim()].filter(Boolean).join(' · '), p_collected: null, p_pay: null, p_photo: null, ...gp(p) }, 'Saved'); }
  else if (d.addtask !== undefined) taskSheet();
  else if (d.savetask !== undefined) { const ti = $('tt').value.trim(); if (!ti) return toast('Write what the rider has to do'); t.disabled = true; const at = await upload('tat', 'tasks');
    await rpc('add_task', { p_kind: val('tk'), p_title: ti, p_from: $('tf').value.trim(), p_to: $('tto').value.trim(), p_phone: $('tph').value.trim(), p_details: $('tdt').value.trim(), p_collect: val('tc'), p_amount: Number($('tam').value) || 0, p_urgent: $('tu').checked, p_when: $('tw').value.trim(), p_day: $('td').value || null, p_attach: at }, 'Task sent to rider'); }
  else if (d.canceltask) await rpc('cancel_task', { p_task: Number(d.canceltask) }, 'Task cancelled');
  else if (d.reopen) await rpc('reopen_task', { p_task: Number(d.reopen), p_day: todayPK() }, 'Task planned again');
  // rider cash
  else if (d.cash) cashSheet(d.cash);
  else if (d.savecash) { const k = d.savecash, a = Number($('camt').value); if (!a) return toast('Enter amount');
    if (k === 'expense' && !pend.ph?.length && !($('noslip').checked && $('nsr').value.trim())) return toast('Attach the slip photo, or tick "No slip" and write why');
    t.disabled = true; const [ph, p] = await Promise.all([k === 'expense' ? upload('ph', 'slips-exp') : null, getPos()]);
    await rpc('add_rider_cash', { p_kind: k, p_amount: a, p_category: k === 'expense' ? val('cat') : null, p_note: $('cnote').value.trim(), p_to: k === 'expense' ? null : val('to'), p_photo: ph, p_no_slip: k === 'expense' && $('noslip').checked ? $('nsr').value.trim() : null, p_lat: p.lat ?? null, p_lng: p.lng ?? null }, 'Saved'); }
  else if (d.voidcash) { if (!confirm('Remove this cash entry?')) return; await rpc('void_rider_cash', { p_id: Number(d.voidcash) }, 'Entry removed'); }
  // workshop
  else if (d.stockok) await rpc('stock_check', { p_order: Number(d.stockok), p_ok: true, p_note: null, p_from: null, p_task: false }, 'Stock OK');
  else if (d.short) { const o = find(d.short); open(`<h3>${esc(o.code)}: item short</h3><p class="meta" style="white-space:pre-line">${esc(o.items)}</p>
    <label class="field">What is short?<input type="text" id="sn" placeholder="e.g. 20 eco 8 wicks"></label>${radios('wf', Object.fromEntries(WAIT_FROM.map(w => [w, w])), 'Godown')}
    <label class="opt"><input type="checkbox" id="stk" checked>Ask the rider to bring it (Godown / Asif)</label>
    <div class="acts"><button class="btn hotb" data-saveshort="${o.id}">Save</button>${back}</div>`); }
  else if (d.saveshort) { const n = $('sn').value.trim(); if (!n) return toast('Write what is short');
    await rpc('stock_check', { p_order: Number(d.saveshort), p_ok: false, p_note: n, p_from: val('wf'), p_task: $('stk').checked }, 'Saved. Manager can see it.'); }
  else if (d.arrived) await rpc('item_arrived', { p_order: Number(d.arrived) }, 'Item received');
  else if (d.printed) { const n = await rpc('print_file_done', { p_id: Number(d.printed) }); if (n !== false) toast(`Marked printed${n ? ` · ${n} orders moved to Printed` : ''}`); }
  else if (d.msg) { const o = find(d.msg); open(`<h3>${esc(o.code)}: message</h3><p class="meta">Everyone who works on this order can see it</p><label class="field">Message / question<textarea id="mt" rows="3"></textarea></label>${photoField('Photo (optional)')}<div class="acts"><button class="btn sky" data-savemsg="${o.id}">Send</button>${back}</div>`); }
  else if (d.savemsg) { t.disabled = true; const phs = await uploadAll('ph', d.savemsg), ph = phs[0] || null; if (phs.length > 1) await sb.rpc('add_photos', { p_order: Number(d.savemsg), p_paths: phs.slice(1), p_note: 'Photo' }); await rpc('add_note', { p_order: Number(d.savemsg), p_note: $('mt').value.trim(), p_photo: ph }, 'Sent'); }
  else if (d.flags) { const o = find(d.flags); open(`<h3>${esc(o.code)}</h3><label class="opt"><input type="checkbox" id="fu" ${o.urgent ? 'checked' : ''}>Urgent (goes to the top for Saeed and the rider)</label><label class="field">Note for Saeed / rider<input type="text" id="fi" value="${esc(o.instructions || '')}"></label><div class="acts"><button class="btn sky" data-saveflags="${o.id}">Save</button>${back}</div>`); }
  else if (d.saveflags) await rpc('set_order_flags', { p_order: Number(d.saveflags), p_urgent: $('fu').checked, p_instructions: $('fi').value }, 'Saved');
  // labels
  else if (d.addlabel !== undefined) { const cand = orders.filter(o => ['new', 'printed'].includes(o.stage)).sort(urgentFirst);
    open(`<h3>Send labels to Saeed</h3><label class="field">Title<input type="text" id="lt" placeholder="e.g. PostEx 8514–8521"></label>${photoField('Label file (PDF or photo)', 'lf', 'application/pdf,image/*')}
    <p class="meta">Which orders are in this file?</p><div class="opts">${cand.map(o => `<label class="opt"><input type="checkbox" class="lo" value="${o.id}">${esc(o.code)} · ${esc(o.customer)}</label>`).join('') || '<div class="empty">No new orders</div>'}</div>
    <div class="acts"><button class="btn sky" data-savelabel>Send</button>${back}</div>`); }
  else if (d.savelabel !== undefined) { const ti = $('lt').value.trim(); if (!ti || !$('lf').files[0]) return toast('Add a title and the file'); t.disabled = true;
    const p = await upload('lf', 'labels'); if (!p) { t.disabled = false; return; }
    await rpc('add_print_file', { p_title: ti, p_path: p, p_orders: [...pane.querySelectorAll('.lo:checked')].map(c => Number(c.value)) }, 'Sent to Saeed'); }
  // Leopards
  else if (d.book) bookSheet(find(d.book));
  else if (d.cbook) bookSheet(cp.find(p => p.id === Number(d.cbook)), true);
  else if (d.less10 !== undefined) { const v = Number($('bch').value); if (v) $('bch').value = Math.round(v * 0.9); }
  else if (d.savebook) { const tk = $('btk').value.trim(); t.disabled = true;
    const sp = await upload('slip', 'slips'); await rpc('courier_book', { p_order: Number(d.savebook), p_tracking: tk, p_charge: Number($('bch').value) || 0, p_slip: sp }, 'Booking saved'); }
  else if (d.cmsg) { const o = find(d.cmsg); try { await navigator.clipboard.writeText(custMsg(o)); toast('Update copied — paste it in the customer\'s chat'); } catch { toast('Could not copy — open the order to copy by hand'); } }
  else if (d.copytrack) { const o = find(d.copytrack); try { await navigator.clipboard.writeText(trackMsg(o)); toast('Message copied'); } catch { toast('Could not copy'); } }
  else if (d.addpay !== undefined) open(`<h3>Payment to Altaf bhai</h3><label class="field">Amount (Rs)<input type="number" id="ya" inputmode="numeric"></label><label class="field">Note (optional)<input type="text" id="yn"></label><div class="acts"><button class="btn sky" data-savepay>Save</button>${back}</div>`);
  else if (d.savepay !== undefined) await rpc('add_courier_payment', { p_amount: Number($('ya').value) || 0, p_note: $('yn').value.trim() }, 'Payment saved');
  // problems
  else if (d.block) blockSheet(find(d.block));
  else if (d.saveblock) { const nv = $('nhr')?.value.trim(), v = nv || val('rs'); if (!v) return toast('Choose a reason'); const o = find(d.saveblock);
    if (nv) await sb.rpc('add_hold_reason', { p_label: nv });
    if (me.role === 'rider' && o.stage === 'dispatched') { t.disabled = true; const p = await getPos(); await rpc('rider_stop', { p_order: o.id, p_result: 'failed', p_reason: [v, $('bn').value.trim()].filter(Boolean).join(' · '), p_collected: null, p_pay: null, p_photo: null, ...gp(p) }, 'Saved'); }
    else await rpc('report_problem', { p_order: o.id, p_reason: v, p_note: $('bn').value.trim() }, isAdmin() ? 'Order put on hold' : 'Problem reported'); }
  else if (d.unblock) await rpc('resolve_problem', { p_order: Number(d.unblock), p_note: null }, 'Hold released');
  // attendance, petty
  else if (d.att && !isAdmin()) kioskSheet(me.person_id, d.att, true);
  else if (d.att) await rpc('mark_attendance', { p_person: Number(d.pid), p_kind: d.att }, d.att === 'in' ? 'Checked in' : 'Checked out');
  else if (d.attfix) { const p = people.find(x => x.id === Number(d.attfix)); open(`<h3>Fix time: ${esc(p.name)}</h3><label class="field">Date<input type="date" id="fd" value="${todayPK()}"></label><label class="field">Check in<input type="time" id="fi"></label><label class="field">Check out<input type="time" id="fo"></label><div class="acts"><button class="btn sky" data-savefix="${p.id}">Save</button>${back}</div>`); }
  else if (d.savefix) { const dd = $('fd').value, fi = $('fi').value, fo = $('fo').value; if (!dd || (!fi && !fo)) return toast('Enter a time');
    if (fi) await sb.rpc('mark_attendance', { p_person: Number(d.savefix), p_kind: 'in', p_time: new Date(`${dd}T${fi}:00+05:00`).toISOString() });
    if (fo) await sb.rpc('mark_attendance', { p_person: Number(d.savefix), p_kind: 'out', p_time: new Date(`${dd}T${fo}:00+05:00`).toISOString() });
    toast('Saved'); close(); await load(); }
  else if (d.addperson !== undefined) open(`<h3>Add person</h3><label class="field">Name<input type="text" id="pn"></label><div class="acts"><button class="btn sky" data-saveperson>Add</button>${back}</div>`);
  else if (d.saveperson !== undefined) { const n = $('pn').value.trim(); if (!n) return; await rpc('add_person', { p_name: n }, 'Added'); }
  else if (d.petty) { const k = d.petty; open(`<h3>${k === 'out' ? 'Petty expense' : 'Cash added to box'}</h3><label class="field">Amount (Rs)<input type="number" id="pa" inputmode="numeric"></label><label class="field">${k === 'out' ? 'What for (e.g. Chai)' : 'Note (optional)'}<input type="text" id="pnote" value="${k === 'out' ? 'Chai' : ''}"></label><div class="acts"><button class="btn sky" data-savepetty="${k}">Save</button>${back}</div>`); }
  else if (d.savepetty) { const a = Number($('pa').value); if (!a) return toast('Enter amount'); await rpc('add_petty', { p_kind: d.savepetty, p_amount: a, p_note: $('pnote').value }, 'Saved'); }
  // orders
  else if (d.edit) editSheet(find(d.edit));
  else if (d.saveedit) { const g = id => $(id).value.trim(); await rpc('edit_order', { p_order: Number(d.saveedit), p_customer: g('ecu'), p_phone: g('eph'), p_city: g('eci'), p_address: g('ead'), p_amount: Number(g('eam')) || 0, p_cod: val('epay') === 'cod', p_items: g('eit') }, 'Order updated'); }
  else if (d.add !== undefined) addSheet();
  else if (d.saveadd !== undefined) {
    const g = id => $(id).value.trim(), cu = g('ncu'), am = Number(g('nam'));
    if (!cu) { $('aw').hidden = false; return; }
    t.disabled = true;
    const { data: o, error } = await sb.rpc('add_order', { p_channel: g('nch'), p_customer: cu, p_phone: g('nph'), p_city: g('nci'), p_address: g('nad'), p_amount: am || 0, p_cod: val('pay') === 'cod', p_items: g('nit'), p_order_no: g('nno') });
    if (error) { t.disabled = false; return toast(error.message); }
    if (g('nrt')) await sb.rpc('set_route', { p_order: o.id, p_route: g('nrt'), p_tracking: null, p_service: g('nrt') === 'leopards' ? g('nsv') : null, p_discount: false });
    if ($('nurg').checked || g('nins')) await sb.rpc('set_order_flags', { p_order: o.id, p_urgent: $('nurg').checked, p_instructions: g('nins') });
    toast('Order added'); close(); await load();
  }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.type === 'file' && el.id in pend) { const add = [...el.files]; el.value = ''; if (!pendKey[el.id]) pendKey[el.id] = sheetKey(el.id); pickFiles(el.id, el.multiple ? add : add.slice(0, 1), el.multiple); }
  else if (el.type === 'file' && $(el.id + 'n')) $(el.id + 'n').textContent = el.files[0] ? '✓ ' + el.files[0].name : '';
  if (el.type === 'file' && $(el.id + 'v')) { const file = el.files[0], v = $(el.id + 'v'); if (file && file.type.startsWith('image/')) { v.src = URL.createObjectURL(file); v.hidden = false; } else v.hidden = true; }
  if (el.id === 'nrt') $('nsvf').hidden = el.value !== 'leopards';
  if (el.id === 'rday') { rday = el.value || todayPK(); load(); }
});
document.addEventListener('change', e => { if (e.target.id === 'tlday' && e.target.value) { tl.day = e.target.value; tl.rows = null; render(); } if (e.target.id === 'phday' && e.target.value) { ph.day = e.target.value; ph.rows = null; render(); } });
document.addEventListener('input', e => { if (e.target.id === 'tlq') { tl.q = e.target.value; render(); return; } if (e.target.id === 'q') { f.q = e.target.value; render(); } else if (e.target.id === 'oq') { of.q = e.target.value; opage = 0; render(); } });
document.addEventListener('change', e => { if (e.target.id === 'oper') { oper = Number(e.target.value); opage = 0; render(); } });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pickcam],[data-pickgal]'); if (!b) return; e.preventDefault(); e.stopPropagation();
  const inp = $(b.dataset.pickcam || b.dataset.pickgal); if (!inp) return;
  if (b.dataset.pickcam && inp.accept.startsWith('image') && navigator.mediaDevices?.getUserMedia && !b.dataset.native) { inCam(inp.id); return; }
  if (b.dataset.pickcam) inp.setAttribute('capture', 'environment'); else inp.removeAttribute('capture');
  inp.click();
}, true);
// In-app camera: the page never leaves, so the phone cannot close it; every tap adds one more photo
async function inCam(id) {
  let st;
  try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false }); }
  catch (e) { toast('Camera not allowed — using the phone camera'); const inp = $(id); inp.setAttribute('capture', 'environment'); inp.click(); return; }
  const ov = document.createElement('div'); ov.className = 'incam';
  ov.innerHTML = `<video autoplay playsinline muted></video><div class="incam-top"><span id="icn">0 photos</span></div><div class="incam-bar"><button type="button" class="incam-x">Done</button><button type="button" class="incam-shot" aria-label="Take photo"></button><span class="incam-last"></span></div>`;
  document.body.appendChild(ov); const v = ov.querySelector('video'); v.srcObject = st; let n = 0;
  const stop = () => { st.getTracks().forEach(t => t.stop()); ov.remove(); };
  ov.querySelector('.incam-x').onclick = stop;
  ov.querySelector('.incam-shot').onclick = () => {
    if (!v.videoWidth) return; const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    ov.classList.add('flash'); setTimeout(() => ov.classList.remove('flash'), 120);
    c.toBlob(bl => { if (!bl) return; n++; ov.querySelector('#icn').textContent = `${n} photo${n === 1 ? '' : 's'} — keep taking, then Done`;
      ov.querySelector('.incam-last').style.backgroundImage = `url(${URL.createObjectURL(bl)})`;
      if (!pendKey[id]) pendKey[id] = sheetKey(id);
      pickFiles(id, [new File([bl], `cam-${Date.now()}.jpg`, { type: 'image/jpeg' })], true); }, 'image/jpeg', .9);
  };
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

start();
}

// ---------- Install as an app ----------
let installEvt = null;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; showInstall(); });
window.addEventListener('appinstalled', () => { installEvt = null; $('installBar')?.remove(); toast('App installed — open it from your home screen'); });
function showInstall() {
  if ($('installBar') || matchMedia('(display-mode: standalone)').matches) return;
  const b = document.createElement('div'); b.id = 'installBar';
  b.innerHTML = '<span>📲 Install PCS Ops as an app on this phone</span><button class="btn sky sm" id="installGo">Install</button><button class="linkb" id="installNo">✕</button>';
  document.body.appendChild(b);
  $('installGo').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; b.remove(); };
  $('installNo').onclick = () => b.remove();
}

(() => {
'use strict';

/* =====================================================================
   Homestay Manager — single-file vanilla JS app, data stored on-device
   ===================================================================== */

/* ---------- small helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const pad = n => String(n).padStart(2, '0');
function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function today() { return ymd(new Date()); }
function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); }
function diffDays(a, b) { return Math.round((parse(b) - parse(a)) / 864e5); }
function daysInMonth(mk) { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); }
function monthShift(mk, n) { const [y, m] = mk.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
function monthLabel(mk) { const [y, m] = mk.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); }
const fmtShort = s => parse(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const fmtDay = s => parse(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtLong = s => parse(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const num = v => Number(v) || 0;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const firstName = s => String(s || '').trim().split(/\s+/)[0] || '?';

/* ---------- constants ---------- */
const STORE_KEY = 'homestay.v1';
const PALETTE = ['#0f766e', '#2563eb', '#c2410c', '#7c3aed', '#be123c', '#4d7c0f', '#0369a1', '#a16207'];
const STATUS = { pending: 'Pending', confirmed: 'Confirmed', checkedin: 'Checked in', checkedout: 'Checked out', cancelled: 'Cancelled' };
const SOURCES = ['Direct', 'WhatsApp', 'Airbnb', 'Booking.com', 'Agoda', 'Walk-in', 'Other'];
const METHODS = ['Cash', 'Bank transfer', 'Online banking', 'QR / e-wallet', 'Card', 'Other'];

/* ---------- data ---------- */
function normalize(d) {
  d = d && typeof d === 'object' ? d : {};
  return {
    units: Array.isArray(d.units) ? d.units : [],
    bookings: (Array.isArray(d.bookings) ? d.bookings : []).map(b => ({ payments: [], ...b, payments: Array.isArray(b.payments) ? b.payments : [] })),
    settings: Object.assign({ currency: 'RM', bizName: '', countryCode: '60', weekStart: '1', lastBackup: null, firstBookingAt: null }, d.settings || {})
  };
}
function loadDB() {
  try { const raw = localStorage.getItem(STORE_KEY); if (raw) return normalize(JSON.parse(raw)); } catch (e) { console.warn('load failed', e); }
  return normalize({});
}
function saveDB() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); }
  catch (e) { toast('Could not save — storage is full or blocked'); }
}
let db = loadDB();

const ui = {
  tab: 'dashboard',
  calMonth: today().slice(0, 7),
  calMode: 'month',
  calUnit: 'all',
  bFilter: 'upcoming',
  search: '',
  payTab: 'outstanding'
};

/* ---------- domain helpers ---------- */
const money = n => {
  const v = num(n);
  const s = v.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  return `${db.settings.currency || ''} ${s}`.trim();
};
const unitOf = id => db.units.find(u => u.id === id);
const active = b => b.status !== 'cancelled';
const nights = b => Math.max(0, diffDays(b.checkIn, b.checkOut));
const totalOf = b => Math.max(0, nights(b) * num(b.rate) + num(b.fees) - num(b.discount));
const paidOf = b => (b.payments || []).reduce((s, p) => s + num(p.amount), 0);
const balanceOf = b => totalOf(b) - paidOf(b);
const allPayments = () => db.bookings.flatMap(b => (b.payments || []).map(p => ({ ...p, booking: b })));
function conflicts(unitId, ci, co, ignoreId) {
  return db.bookings.filter(b => b.id !== ignoreId && b.unitId === unitId && active(b) && b.checkIn < co && ci < b.checkOut);
}
function nightsInMonth(b, mk) {
  const ms = mk + '-01', me = addDays(mk + '-' + pad(daysInMonth(mk)), 1);
  const s = b.checkIn > ms ? b.checkIn : ms, e = b.checkOut < me ? b.checkOut : me;
  return e > s ? diffDays(s, e) : 0;
}
function waNumber(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = (db.settings.countryCode || '60') + d.slice(1);
  return d;
}

/* ---------- badges / rows ---------- */
function statusBadge(b) {
  const t = today();
  if (b.status === 'cancelled') return '<span class="badge bad">Cancelled</span>';
  if (b.status === 'pending') return '<span class="badge warn">Pending</span>';
  if (b.status === 'checkedout') return '<span class="badge">Checked out</span>';
  if (b.checkIn <= t && t < b.checkOut) return '<span class="badge info">Staying</span>';
  if (b.status === 'checkedin') return '<span class="badge info">Checked in</span>';
  return '';
}
function payBadge(b) {
  if (b.status === 'cancelled') return '';
  const bal = balanceOf(b), paid = paidOf(b);
  if (totalOf(b) > 0 && bal <= 0.004) return '<span class="badge ok">Paid</span>';
  if (paid > 0) return '<span class="badge warn">Partial</span>';
  if (totalOf(b) <= 0) return '';
  return '<span class="badge bad">Unpaid</span>';
}
function bookingRow(b) {
  const u = unitOf(b.unitId) || { name: '(deleted unit)', color: '#888' };
  return `<button class="row" data-action="open-booking" data-id="${b.id}" style="--c:${u.color}">
    <span class="stripe"></span>
    <span class="rbody">
      <span class="r1"><b>${esc(b.guest)}</b>${statusBadge(b)}</span>
      <span class="r2">${esc(u.name)} · ${fmtShort(b.checkIn)} → ${fmtShort(b.checkOut)} · ${nights(b)} night${nights(b) === 1 ? '' : 's'}</span>
    </span>
    <span class="rend"><b>${money(totalOf(b))}</b>${payBadge(b)}</span>
  </button>`;
}

/* =====================================================================
   Views
   ===================================================================== */
function onboarding() {
  return `<div class="card center">
    <h2>Welcome 👋</h2>
    <p class="muted">Start by adding your homestay units. Then you can key in bookings, see them on the calendar and keep track of payments.</p>
    <div class="stack" style="margin-top:16px">
      <button class="btn primary block" data-action="new-unit">Add my first unit</button>
      <button class="btn block" data-action="load-demo">Look around with sample data</button>
    </div>
    <p class="small muted" style="margin-top:14px">Everything is stored privately on this device. No account, no server, no fees.</p>
  </div>`;
}

function viewDashboard() {
  const t = today(), mk = t.slice(0, 7);
  const act = db.bookings.filter(active);
  const arrivals = act.filter(b => b.checkIn === t);
  const departures = act.filter(b => b.checkOut === t);
  const dim = daysInMonth(mk);
  const booked = act.reduce((s, b) => s + nightsInMonth(b, mk), 0);
  const occ = Math.round(100 * booked / (db.units.length * dim));
  const value = act.filter(b => b.checkIn.slice(0, 7) === mk).reduce((s, b) => s + totalOf(b), 0);
  const received = allPayments().filter(p => (p.date || '').slice(0, 7) === mk).reduce((s, p) => s + num(p.amount), 0);
  const owing = act.filter(b => balanceOf(b) > 0.004);
  const owed = owing.reduce((s, b) => s + balanceOf(b), 0);

  let out = '';
  const nagFrom = db.settings.lastBackup || db.settings.firstBookingAt;
  if (db.bookings.length && nagFrom && (Date.now() - nagFrom) > 14 * 864e5) {
    out += `<div class="card" style="background:var(--warn-soft);border-color:transparent">
      <h2 style="color:var(--warn)">Back up your data</h2>
      <p class="small" style="color:var(--warn)">Your bookings live only on this device. Save a backup file now and then so nothing is lost if the phone is lost or the browser data is cleared.</p>
      <div class="btn-row"><button class="btn small" data-action="export-json">Download backup</button></div></div>`;
  }

  out += `<div class="stats">
    <div class="stat"><span class="k">Occupancy · ${new Date(mk + '-01T00:00').toLocaleDateString('en-GB', { month: 'short' })}</span><b>${occ}%</b><small>${booked} of ${db.units.length * dim} nights</small></div>
    <div class="stat"><span class="k">Booked this month</span><b>${money(value)}</b><small>by check-in date</small></div>
    <div class="stat good"><span class="k">Received this month</span><b>${money(received)}</b><small>payments recorded</small></div>
    <div class="stat ${owed > 0 ? 'bad' : ''}"><span class="k">Outstanding</span><b>${money(owed)}</b><small>${owing.length} booking${owing.length === 1 ? '' : 's'}</small></div>
  </div>`;

  // tonight
  out += `<div class="sec-title">Tonight · ${fmtDay(t)}</div><div class="card" style="padding:4px 14px">`;
  out += db.units.map(u => {
    const cur = act.find(b => b.unitId === u.id && b.checkIn <= t && t < b.checkOut);
    const nxt = act.filter(b => b.unitId === u.id && b.checkIn > t).sort((a, b) => a.checkIn < b.checkIn ? -1 : 1)[0];
    const right = cur
      ? `<button class="linkish" data-action="open-booking" data-id="${cur.id}">${esc(cur.guest)}</button>`
      : '<span class="badge ok">Vacant</span>';
    const sub = cur ? `Out ${fmtDay(cur.checkOut)}` : (nxt ? `Next: ${esc(nxt.guest)}, ${fmtShort(nxt.checkIn)}` : 'No upcoming bookings');
    return `<div class="line-item"><span class="dot" style="--c:${u.color}"></span><div class="grow"><b>${esc(u.name)}</b><span>${sub}</span></div>${right}</div>`;
  }).join('');
  out += '</div>';

  if (arrivals.length) out += `<div class="sec-title">Checking in today</div>` + arrivals.map(bookingRow).join('');
  if (departures.length) out += `<div class="sec-title">Checking out today</div>` + departures.map(bookingRow).join('');

  const soon = act.filter(b => b.checkIn > t && b.checkIn <= addDays(t, 7)).sort((a, b) => a.checkIn < b.checkIn ? -1 : 1);
  out += `<div class="sec-title">Arriving in the next 7 days</div>`;
  out += soon.length ? soon.map(bookingRow).join('') : `<p class="empty" style="padding:10px">Nobody arriving this week.</p>`;
  return out;
}

/* ---- calendar ---- */
function viewCalendar() {
  const mk = ui.calMonth;
  const unitOpts = `<option value="all">All units</option>` + db.units.map(u => `<option value="${u.id}" ${ui.calUnit === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('');
  const head = `<div class="cal-head">
      <button class="icon-btn" data-action="cal-prev" aria-label="Previous month">‹</button>
      <h2>${monthLabel(mk)}</h2>
      <button class="icon-btn" data-action="cal-next" aria-label="Next month">›</button>
    </div>
    <div class="toolbar">
      <div class="seg">
        <button class="${ui.calMode === 'month' ? 'on' : ''}" data-action="cal-mode" data-mode="month">Month</button>
        <button class="${ui.calMode === 'timeline' ? 'on' : ''}" data-action="cal-mode" data-mode="timeline">Timeline</button>
      </div>
      ${ui.calMode === 'month' ? `<select class="slim" data-change="cal-unit" aria-label="Filter by unit">${unitOpts}</select>` : ''}
      <span class="grow"></span>
      <button class="btn small" data-action="cal-today">Today</button>
    </div>`;
  const legend = `<div class="legend">${db.units.map(u => `<span><i class="dot" style="--c:${u.color}"></i>${esc(u.name)}</span>`).join('')}<span><i class="chip pend" style="--c:#888;display:inline-block;width:22px;height:10px;padding:0"></i>Pending</span></div>`;
  return head + (ui.calMode === 'month' ? monthGrid(mk) : timeline(mk)) + legend;
}

function monthGrid(mk) {
  const [y, m] = mk.split('-').map(Number);
  const dim = daysInMonth(mk), first = new Date(y, m - 1, 1);
  const ws = Number(db.settings.weekStart) || 0;
  const lead = (first.getDay() - ws + 7) % 7;
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dows = [...names.slice(ws), ...names.slice(0, ws)];
  const t = today();
  const map = {};
  db.bookings.filter(b => active(b) && (ui.calUnit === 'all' || b.unitId === ui.calUnit)).forEach(b => {
    for (let d = b.checkIn; d < b.checkOut; d = addDays(d, 1)) {
      if (d.slice(0, 7) === mk) (map[d] = map[d] || []).push(b);
    }
  });
  let cells = dows.map(d => `<div class="dow">${d}</div>`).join('') + '<div class="blank"></div>'.repeat(lead);
  for (let d = 1; d <= dim; d++) {
    const ds = `${mk}-${pad(d)}`, list = map[ds] || [];
    const chips = list.slice(0, 2).map(b => `<span class="chip ${b.status === 'pending' ? 'pend' : ''}" style="--c:${(unitOf(b.unitId) || {}).color || '#888'}">${esc(firstName(b.guest))}</span>`).join('');
    const more = list.length > 2 ? `<span class="more">+${list.length - 2} more</span>` : '';
    cells += `<button class="day ${ds === t ? 'today' : ''}" data-action="day" data-date="${ds}" aria-label="${fmtLong(ds)}"><span class="dn">${d}</span>${chips}${more}</button>`;
  }
  cells += '<div class="blank"></div>'.repeat((7 - ((lead + dim) % 7)) % 7);
  return `<div class="cal">${cells}</div>`;
}

function timeline(mk) {
  const dim = daysInMonth(mk), ms = mk + '-01', me = addDays(mk + '-' + pad(dim), 1), t = today();
  const hdr = Array.from({ length: dim }, (_, i) => {
    const ds = `${mk}-${pad(i + 1)}`, dow = parse(ds).getDay();
    return `<div class="tl-h ${dow === 0 || dow === 6 ? 'we' : ''} ${ds === t ? 'tdy' : ''}"><span>${'SMTWTFS'[dow]}</span><b>${i + 1}</b></div>`;
  }).join('');
  let html = `<div class="tl" id="tl"><div class="tl-inner" style="--n:${dim}"><div class="tl-row tl-head"><div class="tl-label"></div>${hdr}</div>`;
  db.units.forEach(u => {
    let cells = '';
    for (let i = 0; i < dim; i++) {
      const ds = `${mk}-${pad(i + 1)}`, dow = parse(ds).getDay();
      cells += `<button class="tl-c ${dow === 0 || dow === 6 ? 'we' : ''} ${ds === t ? 'tdy' : ''}" style="grid-column:${i + 2}" data-action="tl-cell" data-unit="${u.id}" data-date="${ds}" aria-label="New booking, ${esc(u.name)}, ${fmtShort(ds)}"></button>`;
    }
    const bars = db.bookings.filter(b => active(b) && b.unitId === u.id && b.checkIn < me && b.checkOut > ms).map(b => {
      const s = b.checkIn > ms ? b.checkIn : ms, e = b.checkOut < me ? b.checkOut : me;
      const c1 = diffDays(ms, s) + 2, c2 = diffDays(ms, e) + 2;
      const cf = conflicts(b.unitId, b.checkIn, b.checkOut, b.id).length ? ' conflict' : '';
      return `<button class="tl-bar${b.status === 'pending' ? ' pend' : ''}${cf}" style="grid-column:${c1} / ${c2};--c:${u.color}" data-action="open-booking" data-id="${b.id}">${esc(b.guest)}</button>`;
    }).join('');
    html += `<div class="tl-row"><div class="tl-label"><i style="background:${u.color}"></i><span>${esc(u.name)}</span></div>${cells}${bars}</div>`;
  });
  html += '</div></div><p class="small muted" style="margin-top:8px">Tap an empty day to add a booking. A bar runs from check-in to the night before check-out. A red outline means a double booking.</p>';
  return html;
}

/* ---- bookings ---- */
function viewBookings() {
  const filters = [['upcoming', 'Upcoming'], ['past', 'Past'], ['cancelled', 'Cancelled'], ['all', 'All']];
  return `<div class="searchbar"><input id="search" type="search" placeholder="Search guest, phone, unit…" value="${esc(ui.search)}" autocomplete="off"></div>
    <div class="pills" style="margin-top:10px">${filters.map(([k, l]) => `<button class="pill ${ui.bFilter === k ? 'on' : ''}" data-action="filter" data-f="${k}">${l}</button>`).join('')}</div>
    <div id="blist">${bookingList()}</div>`;
}
function bookingList() {
  const t = today(), q = ui.search.trim().toLowerCase();
  let list = db.bookings.slice();
  if (ui.bFilter === 'upcoming') list = list.filter(b => active(b) && b.checkOut > t);
  else if (ui.bFilter === 'past') list = list.filter(b => active(b) && b.checkOut <= t);
  else if (ui.bFilter === 'cancelled') list = list.filter(b => !active(b));
  if (q) list = list.filter(b => [b.guest, b.phone, b.notes, (unitOf(b.unitId) || {}).name].join(' ').toLowerCase().includes(q));
  const desc = ui.bFilter === 'past' || ui.bFilter === 'all';
  list.sort((a, b) => a.checkIn === b.checkIn ? 0 : ((a.checkIn < b.checkIn) !== desc ? -1 : 1));
  if (!list.length) return `<p class="empty">${db.bookings.length ? 'Nothing matches.' : 'No bookings yet — tap the + button to add one.'}</p>`;
  return list.map(bookingRow).join('');
}

/* ---- payments ---- */
function viewPayments() {
  const t = today(), mk = t.slice(0, 7);
  const pays = allPayments();
  const total = pays.reduce((s, p) => s + num(p.amount), 0);
  const month = pays.filter(p => (p.date || '').slice(0, 7) === mk).reduce((s, p) => s + num(p.amount), 0);
  const owing = db.bookings.filter(b => active(b) && balanceOf(b) > 0.004).sort((a, b) => a.checkIn < b.checkIn ? -1 : 1);
  const owed = owing.reduce((s, b) => s + balanceOf(b), 0);
  const overdue = owing.filter(b => b.checkIn <= t).reduce((s, b) => s + balanceOf(b), 0);

  let out = `<div class="stats">
    <div class="stat good"><span class="k">Received this month</span><b>${money(month)}</b></div>
    <div class="stat"><span class="k">Received all time</span><b>${money(total)}</b></div>
    <div class="stat ${owed > 0 ? 'bad' : ''}"><span class="k">Outstanding</span><b>${money(owed)}</b><small>${owing.length} booking${owing.length === 1 ? '' : 's'}</small></div>
    <div class="stat ${overdue > 0 ? 'bad' : ''}"><span class="k">Due now</span><b>${money(overdue)}</b><small>guest already arrived</small></div>
  </div>
  <div class="toolbar"><div class="seg">
    <button class="${ui.payTab === 'outstanding' ? 'on' : ''}" data-action="pay-tab" data-t="outstanding">Outstanding</button>
    <button class="${ui.payTab === 'all' ? 'on' : ''}" data-action="pay-tab" data-t="all">All payments</button>
  </div></div>`;

  if (ui.payTab === 'outstanding') {
    out += owing.length ? owing.map(b => {
      const u = unitOf(b.unitId) || { name: '(deleted unit)', color: '#888' };
      return `<button class="row" data-action="open-booking" data-id="${b.id}" style="--c:${u.color}">
        <span class="stripe"></span>
        <span class="rbody"><span class="r1"><b>${esc(b.guest)}</b>${b.checkIn <= t ? '<span class="badge bad">Due</span>' : ''}</span>
        <span class="r2">${esc(u.name)} · ${fmtShort(b.checkIn)} → ${fmtShort(b.checkOut)}</span>
        <span class="r2">Paid ${money(paidOf(b))} of ${money(totalOf(b))}</span></span>
        <span class="rend"><b style="color:var(--danger)">${money(balanceOf(b))}</b><span class="small muted">balance</span></span></button>`;
    }).join('') : `<p class="empty">All settled — nothing outstanding 🎉</p>`;
  } else {
    const list = pays.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    out += list.length ? list.map(p => {
      const b = p.booking, u = unitOf(b.unitId) || { name: '(deleted unit)', color: '#888' };
      return `<button class="row" data-action="open-booking" data-id="${b.id}" style="--c:${u.color}">
        <span class="stripe"></span>
        <span class="rbody"><span class="r1"><b>${esc(b.guest)}</b></span>
        <span class="r2">${fmtDay(p.date)} · ${esc(p.method || '')}${p.note ? ' · ' + esc(p.note) : ''}</span>
        <span class="r2">${esc(u.name)}</span></span>
        <span class="rend"><b style="color:var(--ok)">+${money(p.amount)}</b></span></button>`;
    }).join('') : `<p class="empty">No payments recorded yet.</p>`;
  }
  return out;
}

/* ---- units ---- */
function viewUnits() {
  if (!db.units.length) return `<div class="card center"><h2>No units yet</h2><p class="muted">Add each room, house or chalet that you rent out.</p><button class="btn primary" data-action="new-unit">Add unit</button></div>`;
  const t = today(), mk = t.slice(0, 7), dim = daysInMonth(mk);
  return db.units.map(u => {
    const ub = db.bookings.filter(b => active(b) && b.unitId === u.id);
    const nb = ub.reduce((s, b) => s + nightsInMonth(b, mk), 0);
    const occ = Math.round(100 * nb / dim);
    const cur = ub.find(b => b.checkIn <= t && t < b.checkOut);
    const nxt = ub.filter(b => b.checkIn > t).sort((a, b) => a.checkIn < b.checkIn ? -1 : 1)[0];
    const status = cur ? `<span class="badge info">Occupied · ${esc(cur.guest)}</span>` : '<span class="badge ok">Vacant tonight</span>';
    return `<article class="card unit" style="--c:${u.color}">
      <div class="flex between"><h2>${esc(u.name)}</h2><button class="btn small" data-action="edit-unit" data-id="${u.id}">Edit</button></div>
      <div class="meta"><span>${money(u.rate)} / night</span><span>Sleeps ${num(u.capacity) || '—'}</span>${status}</div>
      ${u.notes ? `<p class="small muted" style="margin-bottom:10px;white-space:pre-line">${esc(u.notes)}</p>` : ''}
      <div class="flex between small muted" style="margin-bottom:4px"><span>${monthLabel(mk)}</span><b style="color:var(--text)">${occ}% · ${nb} night${nb === 1 ? '' : 's'}</b></div>
      <div class="bar"><i style="width:${Math.min(100, occ)}%"></i></div>
      <p class="small muted" style="margin-top:10px">${nxt ? `Next arrival: <b>${esc(nxt.guest)}</b>, ${fmtDay(nxt.checkIn)}` : 'No upcoming arrivals'}</p>
      <div class="btn-row"><button class="btn small" data-action="new-booking" data-unit="${u.id}">+ Booking</button></div>
    </article>`;
  }).join('');
}

/* ---- render ---- */
function render(keepScroll) {
  const y = window.scrollY, tlLeft = $('#tl') ? $('#tl').scrollLeft : null;
  $('#bizName').textContent = db.settings.bizName || 'Homestay Manager';
  document.title = db.settings.bizName || 'Homestay Manager';
  const needsUnits = !db.units.length && ui.tab !== 'units';
  const views = { dashboard: viewDashboard, calendar: viewCalendar, bookings: viewBookings, payments: viewPayments, units: viewUnits };
  $('#view').innerHTML = needsUnits ? onboarding() : views[ui.tab]();
  $$('#tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
  const fab = $('#fab');
  fab.hidden = ui.tab === 'payments' || needsUnits;
  fab.setAttribute('aria-label', ui.tab === 'units' ? 'Add unit' : 'New booking');
  const tl = $('#tl');
  if (tl) {
    if (tlLeft != null && keepScroll) tl.scrollLeft = tlLeft;
    else if (ui.calMonth === today().slice(0, 7)) tl.scrollLeft = Math.max(0, (Number(today().slice(8)) - 3) * 40);
  }
  if (keepScroll) window.scrollTo(0, y);
}

/* =====================================================================
   Sheets (bottom modals)
   ===================================================================== */
let sheetOpen = false;
function openSheet(html, keepScroll) {
  const root = $('#sheetRoot');
  const prev = $('.sheet', root);
  const top = keepScroll && prev ? prev.scrollTop : 0;
  const still = keepScroll && prev ? ' still' : '';
  root.innerHTML = `<div class="overlay${still}" data-action="close-sheet"></div><section class="sheet${still}" role="dialog" aria-modal="true">${html}</section>`;
  $('.sheet', root).scrollTop = top;
  if (!sheetOpen) { sheetOpen = true; try { history.pushState({ sheet: 1 }, ''); } catch (e) { /* ignore */ } }
  document.body.classList.add('noscroll');
}
function closeSheet(fromPop) {
  if (!sheetOpen) return;
  sheetOpen = false;
  $('#sheetRoot').innerHTML = '';
  document.body.classList.remove('noscroll');
  if (!fromPop && history.state && history.state.sheet) history.back();
}
const sheetHead = (title, extra = '') => `<div class="sheet-h"><h2>${title}</h2><span class="flex">${extra}<button class="icon-btn" data-action="close-sheet" aria-label="Close">✕</button></span></div>`;

/* ---- day sheet ---- */
function openDay(ds) {
  const act = db.bookings.filter(active);
  const rows = db.units.map(u => {
    const cur = act.find(b => b.unitId === u.id && b.checkIn <= ds && ds < b.checkOut);
    const out = act.find(b => b.unitId === u.id && b.checkOut === ds);
    let right;
    if (cur) right = `<button class="linkish" data-action="open-booking" data-id="${cur.id}">${esc(cur.guest)}</button>`;
    else right = '<span class="badge ok">Free</span>';
    const tags = [];
    if (cur && cur.checkIn === ds) tags.push('check-in today');
    if (out) tags.push(`${esc(out.guest)} checks out`);
    return `<div class="line-item"><span class="dot" style="--c:${u.color}"></span><div class="grow"><b>${esc(u.name)}</b>${tags.length ? `<span>${tags.join(' · ')}</span>` : ''}</div>${right}</div>`;
  }).join('');
  openSheet(`${sheetHead(fmtLong(ds))}${rows}
    <div class="btn-row"><button class="btn primary" data-action="new-booking" data-date="${ds}">+ New booking on ${fmtShort(ds)}</button></div>`);
}

/* ---- booking detail ---- */
function openBooking(id, keepScroll) {
  const b = db.bookings.find(x => x.id === id);
  if (!b) return;
  const u = unitOf(b.unitId) || { name: '(deleted unit)', color: '#888' };
  const pays = (b.payments || []).slice().sort((a, c) => a.date < c.date ? -1 : 1);
  const bal = balanceOf(b), hasClash = active(b) && conflicts(b.unitId, b.checkIn, b.checkOut, b.id).length;
  const wa = waNumber(b.phone);
  const fees = [];
  fees.push(`${nights(b)} × ${money(b.rate)}`);
  if (num(b.fees)) fees.push(`+ ${money(b.fees)} fees`);
  if (num(b.discount)) fees.push(`− ${money(b.discount)} discount`);

  const html = `${sheetHead(esc(b.guest), statusBadge(b))}
    ${hasClash ? '<div class="warn-box bad">⚠ Double booking — another booking overlaps these dates for this unit.</div>' : ''}
    <dl class="kv">
      <dt>Unit</dt><dd><span class="dot" style="--c:${u.color}"></span> ${esc(u.name)}</dd>
      <dt>Check-in</dt><dd>${fmtDay(b.checkIn)}</dd>
      <dt>Check-out</dt><dd>${fmtDay(b.checkOut)} · ${nights(b)} night${nights(b) === 1 ? '' : 's'}</dd>
      <dt>Guests</dt><dd>${num(b.guests) || 1}</dd>
      ${b.phone ? `<dt>Phone</dt><dd><a class="linkish" href="tel:${esc(b.phone)}">${esc(b.phone)}</a></dd>` : ''}
      <dt>Source</dt><dd>${esc(b.source || '—')}</dd>
      ${b.notes ? `<dt>Notes</dt><dd style="font-weight:500;white-space:pre-line">${esc(b.notes)}</dd>` : ''}
    </dl>
    <div class="btn-row">
      <a class="btn wa small" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(confirmMessage(b))}">WhatsApp guest</a>
      <button class="btn small" data-action="edit-booking" data-id="${b.id}">Edit</button>
    </div>
    <hr class="hr">
    <div class="money3">
      <div><span>Total</span><b>${money(totalOf(b))}</b></div>
      <div><span>Paid</span><b>${money(paidOf(b))}</b></div>
      <div class="bal ${bal <= 0.004 ? 'zero' : ''}"><span>Balance</span><b>${money(Math.max(0, bal))}</b></div>
    </div>
    <p class="small muted" style="margin-top:-4px">${fees.join(' ')}${bal < -0.004 ? ` · overpaid by ${money(-bal)}` : ''}</p>
    <div class="sec-title" style="margin-top:14px">Payments</div>
    ${pays.length ? pays.map(p => `<div class="line-item"><div class="grow"><b>${money(p.amount)}</b><span>${fmtDay(p.date)} · ${esc(p.method || '')}${p.note ? ' · ' + esc(p.note) : ''}</span></div><button class="icon-btn" data-action="del-payment" data-bid="${b.id}" data-id="${p.id}" aria-label="Delete payment">🗑</button></div>`).join('') : '<p class="small muted">No payments yet.</p>'}
    <form id="payForm" data-id="${b.id}" autocomplete="off" style="margin-top:8px">
      <div class="grid2">
        <label>Amount<input name="amount" type="number" step="0.01" min="0" inputmode="decimal" value="${bal > 0.004 ? Math.round(bal * 100) / 100 : ''}" placeholder="0.00"></label>
        <label>Date<input name="date" type="date" value="${today()}"></label>
      </div>
      <div class="grid2">
        <label>Method<select name="method">${METHODS.map(m => `<option>${m}</option>`).join('')}</select></label>
        <label>Note<input name="note" placeholder="e.g. deposit"></label>
      </div>
      <button class="btn primary block" type="submit" style="margin-top:12px">Record payment</button>
    </form>
    <hr class="hr">
    <label style="margin-top:0">Booking status
      <select data-change="status" data-id="${b.id}">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    </label>
    <div class="btn-row"><button class="btn danger" data-action="delete-booking" data-id="${b.id}">Delete booking</button></div>`;
  openSheet(html, keepScroll);
}
function confirmMessage(b) {
  const u = unitOf(b.unitId) || { name: 'our homestay' };
  const biz = db.settings.bizName ? `\n— ${db.settings.bizName}` : '';
  return `Hi ${firstName(b.guest)}, here are your booking details 🏡\n\nUnit: ${u.name}\nCheck-in: ${fmtDay(b.checkIn)}\nCheck-out: ${fmtDay(b.checkOut)} (${nights(b)} night${nights(b) === 1 ? '' : 's'})\nTotal: ${money(totalOf(b))}\nPaid: ${money(paidOf(b))}\nBalance: ${money(Math.max(0, balanceOf(b)))}\n\nThank you!${biz}`;
}

/* ---- booking form ---- */
function openBookingForm(id, preset = {}) {
  if (!db.units.length) { toast('Add a unit first'); return; }
  const isNew = !id;
  let b;
  if (isNew) {
    const unit = unitOf(preset.unitId) || db.units[0];
    const ci = preset.date || today();
    b = { unitId: unit.id, guest: '', phone: '', checkIn: ci, checkOut: addDays(ci, 1), guests: 2, rate: unit.rate, fees: 0, discount: 0, status: 'confirmed', source: 'Direct', notes: '' };
  } else {
    b = db.bookings.find(x => x.id === id);
    if (!b) return;
  }
  const opt = (arr, cur) => arr.map(v => `<option ${v === cur ? 'selected' : ''}>${v}</option>`).join('');
  const html = `${sheetHead(isNew ? 'New booking' : 'Edit booking')}
  <form id="bookingForm" data-id="${isNew ? '' : b.id}" autocomplete="off">
    <label>Unit<select name="unitId">${db.units.map(u => `<option value="${u.id}" ${u.id === b.unitId ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>
    <label>Guest name<input name="guest" required value="${esc(b.guest)}" placeholder="e.g. Ahmad Fauzi"></label>
    <label>Phone / WhatsApp<input name="phone" type="tel" inputmode="tel" value="${esc(b.phone)}" placeholder="012-345 6789"></label>
    <div class="grid2">
      <label>Check-in<input name="checkIn" type="date" required value="${b.checkIn}"></label>
      <label>Check-out<input name="checkOut" type="date" required value="${b.checkOut}"></label>
    </div>
    <div id="conflictWarn" class="warn-box bad" hidden></div>
    <div class="grid2">
      <label>Guests<input name="guests" type="number" min="1" inputmode="numeric" value="${num(b.guests) || 1}"></label>
      <label>Rate per night<input name="rate" type="number" min="0" step="0.01" inputmode="decimal" value="${num(b.rate)}" ${isNew ? '' : 'data-touched="1"'}></label>
    </div>
    <div class="grid2">
      <label>Other fees (cleaning…)<input name="fees" type="number" min="0" step="0.01" inputmode="decimal" value="${num(b.fees)}"></label>
      <label>Discount<input name="discount" type="number" min="0" step="0.01" inputmode="decimal" value="${num(b.discount)}"></label>
    </div>
    <div class="totalbox"><span id="fNights"></span><b id="fTotal"></b></div>
    ${isNew ? `<div class="grid2">
      <label>Deposit received now<input name="deposit" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00"></label>
      <label>Paid by<select name="depMethod">${opt(METHODS, 'Cash')}</select></label>
    </div>` : ''}
    <div class="grid2">
      <label>Status<select name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Source<select name="source">${opt(SOURCES, b.source)}</select></label>
    </div>
    <label>Notes<textarea name="notes" rows="2" placeholder="Arrival time, requests…">${esc(b.notes)}</textarea></label>
    <div class="btn-row"><button class="btn primary" type="submit">Save booking</button></div>
  </form>`;
  openSheet(html);
  updateFormCalc($('#bookingForm'));
}
function updateFormCalc(form) {
  if (!form) return;
  const ci = form.checkIn.value, co = form.checkOut.value;
  const n = ci && co ? Math.max(0, diffDays(ci, co)) : 0;
  const tot = Math.max(0, n * num(form.rate.value) + num(form.fees.value) - num(form.discount.value));
  $('#fNights').textContent = `${n} night${n === 1 ? '' : 's'}`;
  $('#fTotal').textContent = money(tot);
  const warn = $('#conflictWarn');
  const clash = ci && co && co > ci && form.status.value !== 'cancelled' ? conflicts(form.unitId.value, ci, co, form.dataset.id) : [];
  if (clash.length) {
    warn.hidden = false;
    warn.textContent = '⚠ Already booked: ' + clash.map(c => `${c.guest} (${fmtShort(c.checkIn)} → ${fmtShort(c.checkOut)})`).join(', ');
  } else warn.hidden = true;
}
function onBookingInput(form, e) {
  const n = e.target.name;
  if (n === 'unitId') { const u = unitOf(form.unitId.value); if (u && !form.rate.dataset.touched) form.rate.value = u.rate; }
  if (n === 'rate') form.rate.dataset.touched = '1';
  if (n === 'checkIn' && form.checkIn.value && (!form.checkOut.value || form.checkOut.value <= form.checkIn.value)) form.checkOut.value = addDays(form.checkIn.value, 1);
  updateFormCalc(form);
}
function saveBooking(form) {
  const f = new FormData(form), id = form.dataset.id;
  const rec = {
    unitId: f.get('unitId'), guest: String(f.get('guest') || '').trim(), phone: String(f.get('phone') || '').trim(),
    checkIn: f.get('checkIn'), checkOut: f.get('checkOut'), guests: Math.max(1, num(f.get('guests')) || 1),
    rate: num(f.get('rate')), fees: num(f.get('fees')), discount: num(f.get('discount')),
    status: f.get('status'), source: f.get('source'), notes: String(f.get('notes') || '').trim()
  };
  if (!rec.guest) { toast('Please enter the guest name'); return; }
  if (!rec.checkIn || !rec.checkOut || rec.checkOut <= rec.checkIn) { toast('Check-out must be after check-in'); return; }
  const clash = rec.status !== 'cancelled' ? conflicts(rec.unitId, rec.checkIn, rec.checkOut, id) : [];
  if (clash.length && !confirm(`This unit is already booked on some of these dates (${clash.map(c => c.guest).join(', ')}). Save anyway?`)) return;
  if (id) {
    Object.assign(db.bookings.find(x => x.id === id), rec);
  } else {
    const b = { id: uid(), ...rec, payments: [], createdAt: Date.now() };
    const dep = num(f.get('deposit'));
    if (dep > 0) b.payments.push({ id: uid(), date: today(), amount: dep, method: f.get('depMethod') || 'Cash', note: 'Deposit' });
    db.bookings.push(b);
    if (!db.settings.firstBookingAt) db.settings.firstBookingAt = Date.now();
  }
  saveDB();
  closeSheet();
  ui.calMonth = rec.checkIn.slice(0, 7);
  render(false);
  toast('Booking saved');
}
function addPayment(form) {
  const b = db.bookings.find(x => x.id === form.dataset.id), f = new FormData(form);
  const amount = num(f.get('amount'));
  if (!b) return;
  if (amount <= 0) { toast('Enter the amount received'); return; }
  b.payments.push({ id: uid(), date: f.get('date') || today(), amount, method: f.get('method'), note: String(f.get('note') || '').trim() });
  saveDB(); render(true); openBooking(b.id, true); toast('Payment recorded');
}

/* ---- unit form ---- */
function openUnitForm(id) {
  const isNew = !id;
  const u = isNew ? { name: '', rate: 150, capacity: 4, color: PALETTE[db.units.length % PALETTE.length], notes: '' } : unitOf(id);
  if (!u) return;
  openSheet(`${sheetHead(isNew ? 'Add unit' : 'Edit unit')}
  <form id="unitForm" data-id="${isNew ? '' : u.id}" autocomplete="off">
    <label>Unit name<input name="name" required value="${esc(u.name)}" placeholder="e.g. Sunrise Villa"></label>
    <div class="grid2">
      <label>Rate per night<input name="rate" type="number" min="0" step="0.01" inputmode="decimal" value="${num(u.rate)}"></label>
      <label>Sleeps (guests)<input name="capacity" type="number" min="1" inputmode="numeric" value="${num(u.capacity)}"></label>
    </div>
    <label>Calendar colour</label>
    <div class="swatches">${PALETTE.map(c => `<label class="sw"><input type="radio" name="color" value="${c}" ${c === u.color ? 'checked' : ''}><span style="background:${c}"></span></label>`).join('')}</div>
    <label>Notes (address, door code, Wi-Fi…)<textarea name="notes" rows="3">${esc(u.notes)}</textarea></label>
    <div class="btn-row">
      <button class="btn primary" type="submit">Save unit</button>
      ${isNew ? '' : `<button class="btn danger" type="button" data-action="delete-unit" data-id="${u.id}">Delete</button>`}
    </div>
  </form>`);
}
function saveUnit(form) {
  const f = new FormData(form), id = form.dataset.id;
  const rec = { name: String(f.get('name') || '').trim(), rate: num(f.get('rate')), capacity: num(f.get('capacity')), color: f.get('color') || PALETTE[0], notes: String(f.get('notes') || '').trim() };
  if (!rec.name) { toast('Please enter a unit name'); return; }
  if (id) Object.assign(unitOf(id), rec); else db.units.push({ id: uid(), ...rec });
  saveDB(); closeSheet(); render(false); toast('Unit saved');
}

/* ---- settings ---- */
function openSettings() {
  const s = db.settings;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let install;
  if (standalone) install = '<p class="small muted">✓ Installed on this device.</p>';
  else if (deferredPrompt) install = '<button class="btn primary block" type="button" data-action="install">Install app on this device</button>';
  else if (ios) install = '<p class="small muted">On iPhone/iPad: tap the <b>Share</b> button in Safari, then <b>Add to Home Screen</b>.</p>';
  else install = '<p class="small muted">To install: open your browser menu (⋮) and choose <b>Install app</b> or <b>Add to Home screen</b>.</p>';
  openSheet(`${sheetHead('Settings')}
  <form id="settingsForm" autocomplete="off">
    <label>Business name<input name="bizName" value="${esc(s.bizName)}" placeholder="Shown at the top"></label>
    <div class="grid2">
      <label>Currency<input name="currency" value="${esc(s.currency)}" maxlength="6" placeholder="RM"></label>
      <label>Country code (WhatsApp)<input name="countryCode" value="${esc(s.countryCode)}" inputmode="numeric" placeholder="60"></label>
    </div>
    <label>Week starts on<select name="weekStart"><option value="1" ${s.weekStart == 1 ? 'selected' : ''}>Monday</option><option value="0" ${s.weekStart == 0 ? 'selected' : ''}>Sunday</option></select></label>
    <div class="btn-row"><button class="btn primary" type="submit">Save settings</button></div>
  </form>
  <hr class="hr">
  <div class="sec-title" style="margin-top:0">Install</div>${install}
  <div class="sec-title">Your data</div>
  <p class="small muted">Everything is stored only on this device. Download a backup regularly, and use it to move to a new phone.</p>
  <div class="btn-row">
    <button class="btn" type="button" data-action="export-json">Download backup</button>
    <label class="btn" style="margin:0;color:var(--text);font-size:16px">Restore backup<input id="importFile" type="file" accept="application/json,.json" hidden></label>
  </div>
  <div class="btn-row">
    <button class="btn" type="button" data-action="export-csv">Export bookings (CSV)</button>
    ${db.units.length || db.bookings.length ? '' : '<button class="btn" type="button" data-action="load-demo">Load sample data</button>'}
  </div>
  <div class="btn-row"><button class="btn danger" type="button" data-action="erase">Erase all data</button></div>`);
}
function saveSettings(form) {
  const f = new FormData(form);
  Object.assign(db.settings, {
    bizName: String(f.get('bizName') || '').trim(),
    currency: String(f.get('currency') || '').trim() || 'RM',
    countryCode: String(f.get('countryCode') || '').replace(/\D/g, '') || '60',
    weekStart: String(f.get('weekStart'))
  });
  saveDB(); closeSheet(); render(true); toast('Settings saved');
}

/* ---- backup / export / demo ---- */
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function exportJSON() {
  db.settings.lastBackup = Date.now(); saveDB();
  download(`homestay-backup-${today()}.json`, JSON.stringify(db, null, 2), 'application/json');
  toast('Backup downloaded'); render(true);
}
function exportCSV() {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Unit', 'Guest', 'Phone', 'Check-in', 'Check-out', 'Nights', 'Guests', 'Status', 'Source', 'Total', 'Paid', 'Balance', 'Notes']];
  db.bookings.slice().sort((a, b) => a.checkIn < b.checkIn ? -1 : 1).forEach(b => rows.push([(unitOf(b.unitId) || {}).name || '', b.guest, b.phone, b.checkIn, b.checkOut, nights(b), b.guests, STATUS[b.status] || b.status, b.source, totalOf(b), paidOf(b), balanceOf(b), b.notes]));
  download(`homestay-bookings-${today()}.csv`, '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
  toast('CSV downloaded');
}
function importFile(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!d || !Array.isArray(d.units) || !Array.isArray(d.bookings)) throw new Error('bad file');
      if (!confirm(`Restore this backup? It will replace the data on this device (${d.units.length} units, ${d.bookings.length} bookings).`)) return;
      db = normalize(d); saveDB(); closeSheet(); render(false); toast('Backup restored');
    } catch (e) { toast('That file is not a valid backup'); }
  };
  r.readAsText(file);
}
function seedDemo() {
  const t = today();
  const units = [
    { id: uid(), name: 'Sunrise Villa', rate: 320, capacity: 8, color: PALETTE[0], notes: '3 bedrooms, private pool' },
    { id: uid(), name: 'Riverside Cottage', rate: 190, capacity: 4, color: PALETTE[1], notes: '2 bedrooms, river view' },
    { id: uid(), name: 'Garden Studio', rate: 120, capacity: 2, color: PALETTE[2], notes: 'Cosy studio with kitchenette' }
  ];
  const mk = (u, off, n, guest, phone, status, pays, source) => {
    const ci = addDays(t, off);
    return { id: uid(), unitId: units[u].id, guest, phone, checkIn: ci, checkOut: addDays(ci, n), guests: 2, rate: units[u].rate, fees: 0, discount: 0, status, source, notes: '', createdAt: Date.now(),
      payments: pays.map(([d, a, m, note]) => ({ id: uid(), date: addDays(t, d), amount: a, method: m, note })) };
  };
  const b = [
    mk(0, -2, 4, 'Ahmad Fauzi', '012-345 6789', 'checkedin', [[-10, 500, 'Bank transfer', 'Deposit'], [-2, 780, 'Cash', 'Balance']], 'Direct'),
    mk(0, 5, 3, 'Siti Aminah', '013-222 4411', 'confirmed', [[-1, 200, 'Online banking', 'Deposit']], 'WhatsApp'),
    mk(0, -14, 2, 'Kevin Lau', '016-888 1200', 'checkedout', [[-15, 640, 'QR / e-wallet', '']], 'Airbnb'),
    mk(1, -1, 3, 'Daniel Wong', '019-777 3355', 'checkedin', [[-5, 200, 'Bank transfer', 'Deposit']], 'Booking.com'),
    mk(1, 8, 2, 'Mary Tan', '011-5566 7788', 'pending', [], 'WhatsApp'),
    mk(2, 0, 2, 'Lim Hui Ying', '017-909 2323', 'confirmed', [[-3, 100, 'Cash', 'Deposit']], 'Direct'),
    mk(2, 12, 5, 'Jonathan Ng', '014-330 6767', 'confirmed', [[-2, 150, 'Online banking', 'Deposit']], 'Agoda')
  ];
  db.units = units; db.bookings = b;
  saveDB(); closeSheet(); render(false); toast('Sample data loaded');
}

/* =====================================================================
   Events
   ===================================================================== */
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2400);
}

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
window.addEventListener('appinstalled', () => { deferredPrompt = null; toast('App installed'); });

function act(a, el) {
  const d = el.dataset;
  switch (a) {
    case 'tab': ui.tab = d.tab; render(false); window.scrollTo(0, 0); break;
    case 'fab': ui.tab === 'units' ? openUnitForm() : openBookingForm(null, {}); break;
    case 'close-sheet': closeSheet(); break;
    case 'open-settings': openSettings(); break;
    case 'new-booking': openBookingForm(null, { unitId: d.unit, date: d.date }); break;
    case 'tl-cell': openBookingForm(null, { unitId: d.unit, date: d.date }); break;
    case 'open-booking': openBooking(d.id); break;
    case 'edit-booking': openBookingForm(d.id); break;
    case 'delete-booking':
      if (confirm('Delete this booking and its payment records? This cannot be undone.')) {
        db.bookings = db.bookings.filter(b => b.id !== d.id); saveDB(); closeSheet(); render(true); toast('Booking deleted');
      } break;
    case 'del-payment': {
      const b = db.bookings.find(x => x.id === d.bid);
      if (b && confirm('Delete this payment?')) { b.payments = b.payments.filter(p => p.id !== d.id); saveDB(); render(true); openBooking(b.id, true); toast('Payment deleted'); }
      break;
    }
    case 'day': openDay(d.date); break;
    case 'cal-prev': ui.calMonth = monthShift(ui.calMonth, -1); render(false); break;
    case 'cal-next': ui.calMonth = monthShift(ui.calMonth, 1); render(false); break;
    case 'cal-today': ui.calMonth = today().slice(0, 7); render(false); break;
    case 'cal-mode': ui.calMode = d.mode; render(false); break;
    case 'filter': ui.bFilter = d.f; render(false); break;
    case 'pay-tab': ui.payTab = d.t; render(false); break;
    case 'new-unit': openUnitForm(); break;
    case 'edit-unit': openUnitForm(d.id); break;
    case 'delete-unit': {
      const n = db.bookings.filter(b => b.unitId === d.id).length;
      if (n) { toast(`This unit still has ${n} booking${n === 1 ? '' : 's'}. Delete or move them first.`); break; }
      if (confirm('Delete this unit?')) { db.units = db.units.filter(u => u.id !== d.id); saveDB(); closeSheet(); render(false); toast('Unit deleted'); }
      break;
    }
    case 'export-json': exportJSON(); break;
    case 'export-csv': exportCSV(); break;
    case 'load-demo': seedDemo(); break;
    case 'erase':
      if (confirm('Erase ALL units, bookings and payments from this device? Download a backup first if unsure.') && confirm('Really erase everything? This cannot be undone.')) {
        db = normalize({}); saveDB(); closeSheet(); ui.tab = 'dashboard'; render(false); toast('All data erased');
      } break;
    case 'install':
      if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt.userChoice.finally(() => { deferredPrompt = null; closeSheet(); }); }
      break;
  }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (el) act(el.dataset.action, el);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'bookingForm') saveBooking(f);
  else if (f.id === 'payForm') addPayment(f);
  else if (f.id === 'unitForm') saveUnit(f);
  else if (f.id === 'settingsForm') saveSettings(f);
});
document.addEventListener('input', e => {
  if (e.target.id === 'search') { ui.search = e.target.value; $('#blist').innerHTML = bookingList(); return; }
  const form = e.target.closest('#bookingForm');
  if (form) onBookingInput(form, e);
});
document.addEventListener('change', e => {
  if (e.target.id === 'importFile') { importFile(e.target.files[0]); return; }
  const el = e.target.closest('[data-change]');
  if (!el) return;
  if (el.dataset.change === 'cal-unit') { ui.calUnit = el.value; render(true); }
  else if (el.dataset.change === 'status') {
    const b = db.bookings.find(x => x.id === el.dataset.id);
    if (b) { b.status = el.value; saveDB(); render(true); openBooking(b.id, true); toast('Status updated'); }
  } else if (el.closest('#bookingForm')) updateFormCalc(el.closest('#bookingForm'));
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
window.addEventListener('popstate', () => { if (sheetOpen) closeSheet(true); });

let lastDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && today() !== lastDay) { lastDay = today(); render(true); }
});

/* ---------- start ---------- */
render(false);
if (new URLSearchParams(location.search).get('action') === 'new' && db.units.length) openBookingForm(null, {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW registration failed', err)));
}

})();

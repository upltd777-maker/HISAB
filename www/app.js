/* হিসাব খাতা — offline-first, কোনো সার্ভার লাগে না। ডাটা থাকে ফোনেই (localStorage)। */
(() => {
'use strict';
const KEY = 'hisab-khata.v1';
const $ = (s, r = document) => r.querySelector(s);
const BN = '০১২৩৪৫৬৭৮৯';

/* ---------- helpers ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const calcStr = s => {
  s = String(s).replace(/[০-৯]/g, d => BN.indexOf(d)).replace(/[,\s৳]/g, '').replace('।', '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!s) return NaN;
  if (/^-?[\d.]+$/.test(s)) return parseFloat(s);
  if (!/^[\d.+\-*/()]+$/.test(s)) return NaN;
  try { const v = Function('"use strict";return (' + s + ')')(); return isFinite(v) ? Math.round(v * 100) / 100 : NaN; } catch { return NaN; }
};
const num = s => { const n = calcStr(s); return isFinite(n) ? n : 0; };
const nf = new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 });
const money = n => (n < 0 ? '−' : '') + '৳' + nf.format(Math.abs(n));
const sgn = n => n >= 0 ? 'pos' : 'neg';
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const mk = d => d.slice(0, 7);
const monthName = k => new Intl.DateTimeFormat('bn-BD', { month: 'long', year: 'numeric' }).format(new Date(k + '-01T00:00:00'));
const monthOnly = k => new Intl.DateTimeFormat('bn-BD', { month: 'long' }).format(new Date(k + '-01T00:00:00'));
const dayFmt = d => new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'short' }).format(new Date(d + 'T00:00:00'));
const shiftMonth = (k, n) => { const [y, m] = k.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const bnNum = n => nf.format(n);

/* ---------- state ---------- */
let S = { v: 1, opening: 0, tx: [], dues: [] };
/* ডাটা থাকে IndexedDB-তে (ফোনের খালি স্টোরেজ পর্যন্ত); না চললে localStorage */
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('hisab-khata', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const idbGet = async () => { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get('state'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };
const idbSet = async v => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, 'state'); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); };
const save = () => { idbSet(S).catch(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('সেভ করা যায়নি'); } }); };
let view = 'month', cur = mk(today());
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}

/* ---------- calculations ---------- */
const sumBy = (arr, f) => arr.reduce((a, t) => a + f(t), 0);
const earnOf = t => t.type === 'earn' ? t.amount : 0;
const expOf = t => t.type === 'exp' ? t.amount : 0;
const opening = k => S.opening + sumBy(S.tx.filter(t => mk(t.date) < k), t => earnOf(t) - expOf(t));
const monthTx = k => S.tx.filter(t => mk(t.date) === k).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
const monthSum = k => {
  const l = monthTx(k), e = sumBy(l, earnOf), x = sumBy(l, expOf), o = opening(k);
  return { o, e, x, close: o + e - x, n: l.length };
};
const remaining = d => d.amount - sumBy(d.pays || [], p => p.amount);
const peopleList = () => {
  const m = new Map();
  S.dues.forEach(d => { const k = d.person.trim(); if (!m.has(k)) m.set(k, []); m.get(k).push(d); });
  return [...m].map(([name, items]) => {
    const pabo = sumBy(items.filter(d => d.kind === 'pabo'), remaining);
    const dibo = sumBy(items.filter(d => d.kind === 'dibo'), remaining);
    return { name, items, pabo, dibo, net: pabo - dibo };
  }).sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
};
const allMonths = () => {
  const set = new Set(S.tx.map(t => mk(t.date))); set.add(mk(today()));
  const arr = [...set].sort(); const out = []; let k = arr[0];
  while (k <= arr[arr.length - 1]) { out.push(k); k = shiftMonth(k, 1); }
  return out;
};

/* ---------- ui: sheet / toast ---------- */
const sheet = $('#sheet'), scrim = $('#scrim');
function openSheet(html) { sheet.innerHTML = '<div class="grab"></div>' + html; sheet.hidden = scrim.hidden = false; sheet.scrollTop = 0; }
function closeSheet() { sheet.hidden = scrim.hidden = true; sheet.innerHTML = ''; }
scrim.onclick = closeSheet;
let tt; function toast(m, undo) { const t = $('#toast'); t.textContent = m; if (undo) { const b = document.createElement('button'); b.textContent = 'ফিরিয়ে আনুন'; b.onclick = () => { undo(); t.hidden = true; }; t.appendChild(b); } t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, undo ? 5000 : 1800); }
const dl = (id, vals) => `<datalist id="${id}">${[...new Set(vals)].filter(Boolean).map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;

function confirmSheet(title, msg, okLabel, onOk) {
  openSheet(`<h3>${esc(title)}</h3><p style="color:var(--muted);margin:0 0 4px">${esc(msg)}</p><div class="acts"><button class="btn" id="c-no">না, থাক</button><button class="btn pri" id="c-ok">${esc(okLabel)}</button></div>`);
  $('#c-no').onclick = closeSheet; $('#c-ok').onclick = onOk;
}
function askSheet(title, label, val, onOk) {
  openSheet(`<h3>${esc(title)}</h3><label>${esc(label)}</label><input class="amt num" id="a-v" inputmode="decimal" value="${esc(val)}"><div class="acts one"><button class="btn pri" id="a-ok">সেভ করুন</button></div>`);
  $('#a-ok').onclick = () => onOk($('#a-v').value);
}

/* ---------- views ---------- */
let side = 'exp';
function viewMonth() {
  const s = monthSum(cur), list = monthTx(cur);
  const items = list.filter(t => t.type === (side === 'earn' ? 'earn' : 'exp'));
  const total = sumBy(items, t => t.amount), isE = side === 'earn';
  const half = Math.ceil(items.length / 2);
  const rows = items.map((t, i) => `<div class="rw ${i < half ? 'lf' : 'rt'}"><button class="r" data-edit="${t.id}">
      <span class="d">${bnNum(i + 1)}. ${esc(t.desc)}</span><span class="a num">${money(t.amount)}</span>
      <span class="m">${dayFmt(t.date)}${t.remark ? ' · ' + esc(t.remark) : ''}</span></button></div>`).join('');
  return `<div class="frozen">
    <div class="mnav"><button class="arrow" data-nav="-1" aria-label="আগের মাস">‹</button><h2>${monthName(cur)}</h2><button class="arrow" data-nav="1" aria-label="পরের মাস">›</button></div>
    <div class="xl">
      <div class="c"><span class="lb">আগের জের</span><b class="num">${money(s.o)}</b></div>
      <button class="c e ${isE ? 'on' : ''}" data-side="earn"><span class="lb">আয়</span><b class="num pos">${money(s.e)}</b></button>
      <button class="c x ${!isE ? 'on' : ''}" data-side="exp"><span class="lb">খরচ</span><b class="num neg">${money(s.x)}</b></button>
      <div class="c"><span class="lb">ব্যালেন্স</span><b class="num ${sgn(s.close)}">${money(s.close)}</b></div>
    </div>
    <div class="strip ${isE ? 'e' : 'x'}"><span><b>${isE ? 'আয়ের তালিকা' : 'খরচের তালিকা'}</b> · ${bnNum(items.length)}টি</span><span class="num">মোট ${money(total)}${cur === mk(today()) && !isE ? ' · আজ ' + money(sumBy(items.filter(t => t.date === today()), t => t.amount)) : ''}</span></div>
  </div>
  <div class="scroller">${items.length ? `<div class="${items.length >= 6 ? 'cols' : ''}" style="${items.length >= 6 ? 'grid-template-rows:repeat(' + half + ',auto)' : ''}">${rows}</div>` : `<div class="empty">${!S.tx.length ? 'নিচের হলুদ <b>+</b> চাপুন, টাকা লিখুন, সেভ করুন।' : (isE ? 'এই মাসে কোনো আয় নেই' : 'এই মাসে কোনো খরচ নেই')}</div>`}</div>`;
}

function viewMonths() {
  const ms = allMonths().reverse(); let lastY = '';
  const maxE = Math.max(1, ...ms.map(k => monthSum(k).e));
  return `<div class="mhead"><h2>সব মাস</h2></div>` + ms.map(k => {
    const s = monthSum(k), y = k.slice(0, 4); let h = '';
    if (y !== lastY) { h = `<div class="year">${new Intl.NumberFormat('bn-BD', { useGrouping: false }).format(+y)} সাল</div>`; lastY = y; }
    const pct = s.e + s.o > 0 ? Math.min(100, Math.round(s.x / (s.e + Math.max(s.o, 0)) * 100)) : 0;
    return h + `<button class="mcard" data-goto="${k}">
      <div class="r1"><span class="name">${monthOnly(k)}${k === mk(today()) ? ' <span class="chip">চলতি</span>' : ''}</span><span class="bal num ${sgn(s.close)}">${money(s.close)}</span></div>
      <div class="r2 num"><span>জের ${money(s.o)}</span><span class="pos">আয় ${money(s.e)}</span><span class="neg">খরচ ${money(s.x)}</span></div>
      <div class="bar" title="আয়ের কত অংশ খরচ হয়েছে"><i style="width:${100 - pct}%"></i></div></button>`;
  }).join('');
}

function viewDues() {
  const P = peopleList();
  const pabo = sumBy(P, p => p.pabo), dibo = sumBy(P, p => p.dibo);
  return `<div class="mhead"><h2>পাওনা-দেনা</h2></div>
  <div class="two">
    <div class="stat"><div class="lbl">মোট পাব</div><b class="num pos">${money(pabo)}</b></div>
    <div class="stat"><div class="lbl">মোট দিতে হবে</div><b class="num neg">${money(dibo)}</b></div>
  </div>
  <div class="stat" style="margin-bottom:14px"><div class="lbl">নিট (পাব − দেব)</div><b class="num ${sgn(pabo - dibo)}">${money(pabo - dibo)}</b></div>
  ${P.length ? P.map(p => `<button class="person" data-person="${esc(p.name)}">
      <div class="av ${p.net < 0 ? 'dibo' : ''}">${esc([...p.name][0] || '?')}</div>
      <div><div class="n">${esc(p.name)}</div><div class="s num">${p.pabo ? 'পাব ' + money(p.pabo) : ''}${p.pabo && p.dibo ? ' · ' : ''}${p.dibo ? 'দেব ' + money(p.dibo) : ''}${!p.pabo && !p.dibo ? 'সব মেটানো' : ''}</div></div>
      <div class="num" style="font-weight:700"><span class="${sgn(p.net)}">${money(p.net)}</span></div></button>`).join('')
    : '<div class="list"><div class="empty">কাউকে টাকা দিলে বা কারও কাছে নিলে “+” চেপে লিখে রাখুন।</div></div>'}`;
}

function viewTotal() {
  const e = sumBy(S.tx, earnOf), x = sumBy(S.tx, expOf), bal = S.opening + e - x;
  const P = peopleList(), pabo = sumBy(P, p => p.pabo), dibo = sumBy(P, p => p.dibo);
  const years = [...new Set(S.tx.map(t => t.date.slice(0, 4)))].sort().reverse();
  const cat = new Map(); S.tx.filter(t => t.type === 'exp').forEach(t => { const k = t.desc.trim().toLowerCase(); const c = cat.get(k) || { n: t.desc.trim(), v: 0 }; c.v += t.amount; cat.set(k, c); });
  const top = [...cat.values()].sort((a, b) => b.v - a.v).slice(0, 6), mx = top[0]?.v || 1;
  return `<div class="mhead"><h2>মোট হিসাব</h2></div>
  <div class="list">
    <div class="kv"><span>শুরুর জমা</span><span class="num">${money(S.opening)}</span></div>
    <div class="kv"><span>সব মাসের মোট আয়</span><span class="num pos">${money(e)}</span></div>
    <div class="kv"><span>সব মাসের মোট খরচ</span><span class="num neg">${money(x)}</span></div>
    <div class="kv big"><span>হাতে আছে</span><span class="num ${sgn(bal)}">${money(bal)}</span></div>
    <div class="kv"><span>অন্যের কাছে পাব</span><span class="num pos">${money(pabo)}</span></div>
    <div class="kv"><span>অন্যকে দিতে হবে</span><span class="num neg">${money(dibo)}</span></div>
    <div class="kv"><span><b>পাওনা-দেনা ধরে নিট</b></span><b class="num ${sgn(bal + pabo - dibo)}">${money(bal + pabo - dibo)}</b></div>
  </div>
  ${years.length ? `<div class="sec"><h3>বছর ভিত্তিক</h3></div><div class="list">${years.map(y => {
    const l = S.tx.filter(t => t.date.startsWith(y)), ye = sumBy(l, earnOf), yx = sumBy(l, expOf);
    return `<div class="kv"><span>${new Intl.NumberFormat('bn-BD', { useGrouping: false }).format(+y)}</span><span class="num"><span class="pos">+${money(ye).replace('−', '')}</span> &nbsp; <span class="neg">−${money(yx).replace('−', '')}</span> &nbsp; <b>${money(ye - yx)}</b></span></div>`;
  }).join('')}</div>` : ''}
  ${top.length ? `<div class="sec"><h3>কোথায় বেশি খরচ</h3></div><div class="list">${top.map(c => `<div class="cat"><div class="t"><span>${esc(c.n)}</span><span class="num">${money(c.v)}</span></div><div class="bar"><i style="width:${c.v / mx * 100}%"></i></div></div>`).join('')}</div>` : ''}
  <div class="sec"><h3>ব্যাকআপ ও সেটিং</h3></div>
  <div class="btns">
    <button class="btn pri" data-act="exportJson">ব্যাকআপ (JSON)</button>
    <button class="btn" data-act="exportCsv">Excel/CSV</button>
    <button class="btn" data-act="importJson">ব্যাকআপ ফেরত আনুন</button>
    <button class="btn" data-act="setOpening">শুরুর জমা বদলান</button>
    <button class="btn wide" data-act="bigText">${S.big ? '✓ বড় লেখা চালু (বন্ধ করুন)' : 'লেখা বড় করুন'}</button>
    <button class="btn danger wide" data-act="wipe">সব মুছে নতুন করে শুরু</button>
  </div>
  <input type="file" id="file" accept=".json,application/json" hidden>`;
}

/* ---------- render ---------- */
const applyBig = () => { document.documentElement.style.fontSize = S.big ? '19px' : ''; };
applyBig();
function render() {
  const h = { month: viewMonth, months: viewMonths, dues: viewDues, total: viewTotal }[view]();
  $('#app').innerHTML = view === 'month' ? h : `<div class="scroller">${h}</div>`;
  document.body.classList.toggle('ledger', view === 'month');
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === view));
  $('#fab').hidden = view === 'months' || view === 'total';
  
}

/* ---------- entry form (আয়/খরচ) ---------- */
const DEFAULTS = { exp: ['খাবার', 'চা-নাস্তা', 'বাজার', 'যাতায়াত', 'মোবাইল রিচার্জ', 'বিল'], earn: ['বেতন', 'ভাড়া', 'ব্যবসা', 'উপহার'] };
function quickList(type) {   // বেশি ব্যবহৃত বিবরণ আগে, তারপর ডিফল্ট
  const c = new Map(); S.tx.filter(t => t.type === type).forEach(t => c.set(t.desc, (c.get(t.desc) || 0) + 1));
  const used = [...c].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  return [...new Set([...used, ...DEFAULTS[type]])].slice(0, 8);
}
function entryForm(id) {
  const t = S.tx.find(x => x.id === id);
  const d0 = cur === mk(today()) ? today() : cur + '-01';
  const e = t || { type: S.lastType || 'exp', date: d0, desc: '', amount: '', remark: '' };
  let type = e.type;
  openSheet(`<h3>${t ? 'এন্ট্রি বদলান' : 'নতুন এন্ট্রি'}</h3>
  <div class="seg" id="seg"><button data-type="earn" class="e ${type === 'earn' ? 'on' : ''}">＋ আয়</button><button data-type="exp" class="x ${type === 'exp' ? 'on' : ''}">− খরচ</button></div>
  <label>কত টাকা?</label><input class="amt num" id="f-amt" inputmode="decimal" placeholder="০" value="${e.amount}" autocomplete="off">
  <div class="calcrow"><button class="link" id="f-calc" type="button">🧮 ক্যালকুলেটর</button><span id="f-res" class="num"></span></div>
  <div class="pad" id="pad" hidden>${['C','÷','×','⌫','৭','৮','৯','−','৪','৫','৬','+','১','২','৩','=','০','.','(',')'].map(k => `<button type="button" data-k="${k}" class="${'÷×−+=⌫C'.includes(k) ? 'op' : ''}">${k}</button>`).join('')}</div>
  <label>কী বাবদ? <span style="opacity:.7">(নিচ থেকে একটা চাপুন, বা লিখুন)</span></label>
  <div class="chips" id="chips"></div>
  <input type="text" id="f-desc" value="${esc(e.desc)}" placeholder="যেমন: চা" autocomplete="off">
  <div class="more" id="more"><button class="link" id="f-toggle">তারিখ ও মন্তব্য</button>
    <div id="f-extra" hidden><label>তারিখ</label><input type="date" id="f-date" value="${e.date}">
    <label>মন্তব্য (ঐচ্ছিক)</label><input type="text" id="f-rem" value="${esc(e.remark)}"></div></div>
  <div class="acts ${t ? '' : 'two'}">${t ? '<button class="btn danger" id="f-del">মুছুন</button>' : '<button class="btn" id="f-again">সেভ করে আরেকটা</button>'}<button class="btn pri" id="f-save">সেভ করুন</button></div>`);
  const paint = () => { $('#chips').innerHTML = quickList(type).map(d => `<button class="qc" data-q="${esc(d)}">${esc(d)}</button>`).join(''); };
  paint();
  $('#chips').onclick = ev => { const b = ev.target.closest('[data-q]'); if (b) { $('#f-desc').value = b.dataset.q; document.querySelectorAll('#chips .qc').forEach(x => x.classList.toggle('on', x === b)); } };
  $('#seg').onclick = ev => { const b = ev.target.closest('button'); if (!b) return; type = b.dataset.type; document.querySelectorAll('#seg button').forEach(x => x.classList.toggle('on', x === b)); paint(); };
  const amt = $('#f-amt'), res = $('#f-res');
  const showRes = () => { const v = calcStr(amt.value); res.textContent = /[+\-*/×÷−()]/.test(amt.value.replace(/^-/, '')) && isFinite(v) ? '= ' + money(v) : ''; };
  amt.addEventListener('input', showRes);
  $('#f-calc').onclick = () => { const p = $('#pad'); p.hidden = !p.hidden; amt.setAttribute('inputmode', p.hidden ? 'decimal' : 'none'); if (!p.hidden) amt.blur(); };
  $('#pad').onclick = ev => {
    const b = ev.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k;
    if (k === 'C') amt.value = '';
    else if (k === '⌫') amt.value = amt.value.slice(0, -1);
    else if (k === '=') { const v = calcStr(amt.value); if (isFinite(v)) amt.value = String(v); else toast('হিসাবটা ঠিক নয়'); }
    else amt.value += k;
    showRes();
  };
  $('#f-toggle').onclick = () => { $('#f-extra').hidden = !$('#f-extra').hidden; };
  if (t) $('#f-extra').hidden = false;
  const commit = () => {
    const amount = num($('#f-amt').value); if (amount <= 0) { toast('টাকার পরিমাণ লিখুন'); $('#f-amt').focus(); return null; }
    const rec = { id: t ? t.id : uid(), type, amount, date: $('#f-date').value || e.date, desc: $('#f-desc').value.trim() || (type === 'earn' ? 'আয়' : 'খরচ'), remark: $('#f-rem').value.trim() };
    if (t) Object.assign(t, rec); else S.tx.push(rec);
    S.lastType = type; side = type; save(); cur = mk(rec.date); return rec;
  };
  $('#f-save').onclick = () => { if (commit()) { closeSheet(); render(); toast('✓ সেভ হয়েছে'); } };
  if (!t) $('#f-again').onclick = () => { if (commit()) { render(); entryForm(); toast('✓ সেভ হয়েছে — পরেরটা লিখুন'); } };
  if (t) $('#f-del').onclick = () => {
    const old = { ...t }; S.tx = S.tx.filter(x => x.id !== t.id); save(); closeSheet(); render();
    toast('মুছে গেছে', () => { S.tx.push(old); save(); render(); });
  };
  if (!t) setTimeout(() => $('#f-amt')?.focus(), 250);
}

/* ---------- dues forms ---------- */
function dueForm(id, presetPerson) {
  const d = S.dues.find(x => x.id === id);
  const e = d || { person: presetPerson || '', kind: 'pabo', amount: '', date: today(), note: '' };
  openSheet(`<h3>${d ? 'পাওনা-দেনা বদলান' : 'নতুন পাওনা/দেনা'}</h3>
  <div class="seg" id="seg"><button data-type="pabo" class="e ${e.kind === 'pabo' ? 'on' : ''}">আমি পাব</button><button data-type="dibo" class="x ${e.kind === 'dibo' ? 'on' : ''}">আমি দেব</button></div>
  <label>কার সাথে</label><input type="text" id="f-p" list="dl-p" value="${esc(e.person)}">
  ${dl('dl-p', S.dues.map(x => x.person))}
  <label>টাকা</label><input class="amt num" id="f-amt" inputmode="decimal" placeholder="০" value="${e.amount}">
  <label>তারিখ</label><input type="date" id="f-date" value="${e.date}">
  <label>কেন / নোট</label><input type="text" id="f-note" value="${esc(e.note)}">
  ${d ? '' : '<label class="chk"><input type="checkbox" id="f-ledger"> মাসের হিসাবেও তুলুন (টাকা দিলে খরচ, নিলে আয়)</label>'}
  <div class="acts ${d ? '' : 'one'}">${d ? '<button class="btn danger" id="f-del">মুছুন</button>' : ''}<button class="btn pri" id="f-save">সেভ করুন</button></div>`);
  let kind = e.kind;
  $('#seg').onclick = ev => { const b = ev.target.closest('button'); if (!b) return; kind = b.dataset.type; document.querySelectorAll('#seg button').forEach(x => x.classList.toggle('on', x === b)); };
  $('#f-save').onclick = () => {
    const amount = num($('#f-amt').value), person = $('#f-p').value.trim();
    if (!person) return toast('নাম লিখুন'); if (amount <= 0) return toast('টাকার পরিমাণ লিখুন');
    const rec = { person, kind, amount, date: $('#f-date').value || today(), note: $('#f-note').value.trim() };
    if (d) Object.assign(d, rec); else {
      S.dues.push({ id: uid(), pays: [], ...rec });
      if ($('#f-ledger')?.checked) S.tx.push({ id: uid(), type: kind === 'pabo' ? 'exp' : 'earn', amount, date: rec.date, desc: kind === 'pabo' ? `${person}-কে দিলাম` : `${person} থেকে নিলাম`, remark: rec.note });
    }
    save(); closeSheet(); render(); toast('সেভ হয়েছে');
  };
  if (d) $('#f-del').onclick = () => { const old = { ...d }; S.dues = S.dues.filter(x => x.id !== d.id); save(); closeSheet(); render(); toast('মুছে গেছে', () => { S.dues.push(old); save(); render(); }); };
}

function personSheet(name) {
  const P = peopleList().find(p => p.name === name); if (!P) return closeSheet();
  openSheet(`<h3>${esc(name)}</h3>
  <div class="two"><div class="stat"><div class="lbl">পাব</div><b class="num pos">${money(P.pabo)}</b></div><div class="stat"><div class="lbl">দেব</div><b class="num neg">${money(P.dibo)}</b></div></div>
  ${P.items.sort((a, b) => b.date.localeCompare(a.date)).map(d => { const r = remaining(d); return `<div class="entry">
    <div class="h"><span><span class="chip ${d.kind === 'dibo' ? 'dibo' : ''}">${d.kind === 'pabo' ? 'পাব' : 'দেব'}</span> <b class="num">${money(d.amount)}</b> <span class="m" style="color:var(--muted);font-size:13px">${dayFmt(d.date)}</span></span>
      <span class="num">${r > 0 ? 'বাকি ' + money(r) : '<span class="chip done">মিটেছে</span>'}</span></div>
    ${d.note ? `<div style="color:var(--muted);font-size:13px">${esc(d.note)}</div>` : ''}
    ${(d.pays || []).map(p => `<div style="font-size:13px;color:var(--muted)">↳ ${dayFmt(p.date)} — ${money(p.amount)} ${d.kind === 'pabo' ? 'ফেরত পেয়েছি' : 'শোধ করেছি'}</div>`).join('')}
    <div class="mini">${r > 0 ? `<button class="btn" data-pay="${d.id}">${d.kind === 'pabo' ? 'ফেরত পেলাম' : 'শোধ করলাম'}</button>` : ''}<button class="btn" data-dedit="${d.id}">বদলান</button></div></div>`; }).join('')}
  <div class="acts one"><button class="btn pri" data-dnew="${esc(name)}">এই ব্যক্তির নতুন এন্ট্রি</button></div>`);
}

function payForm(id) {
  const d = S.dues.find(x => x.id === id), r = remaining(d);
  openSheet(`<h3>${d.kind === 'pabo' ? 'ফেরত পেলাম' : 'শোধ করলাম'} — ${esc(d.person)}</h3>
  <label>কত টাকা (বাকি ${money(r)})</label><input class="amt num" id="f-amt" inputmode="decimal" value="${r}">
  <label>তারিখ</label><input type="date" id="f-date" value="${today()}">
  <label class="chk"><input type="checkbox" id="f-ledger" checked> মাসের হিসাবেও তুলুন (${d.kind === 'pabo' ? 'আয়' : 'খরচ'} হিসেবে)</label>
  <div class="acts one"><button class="btn pri" id="f-save">সেভ করুন</button></div>`);
  $('#f-save').onclick = () => {
    const amount = Math.min(num($('#f-amt').value), r); if (amount <= 0) return toast('টাকার পরিমাণ লিখুন');
    const date = $('#f-date').value || today();
    (d.pays = d.pays || []).push({ date, amount });
    if ($('#f-ledger').checked) S.tx.push({ id: uid(), type: d.kind === 'pabo' ? 'earn' : 'exp', amount, date, desc: d.kind === 'pabo' ? `${d.person} থেকে ফেরত` : `${d.person}-কে শোধ`, remark: d.note || '' });
    save(); render(); personSheet(d.person); toast('হিসাব হালনাগাদ হয়েছে');
  };
}

/* ---------- backup ---------- */
async function saveFile(name, text, mime) {
  const file = new File([text], name, { type: mime });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  toast('ফাইল ডাউনলোড হচ্ছে');
}
const actions = {
  exportJson: () => saveFile(`hisab-backup-${today()}.json`, JSON.stringify(S, null, 2), 'application/json'),
  exportCsv: () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['তারিখ', 'ধরন', 'বিবরণ', 'আয়', 'খরচ', 'মন্তব্য'], ...[...S.tx].sort((a, b) => a.date.localeCompare(b.date)).map(t => [t.date, t.type === 'earn' ? 'আয়' : 'খরচ', t.desc, t.type === 'earn' ? t.amount : '', t.type === 'exp' ? t.amount : '', t.remark])];
    saveFile(`hisab-${today()}.csv`, '﻿' + rows.map(r => r.map(q).join(',')).join('\n'), 'text/csv');
  },
  importJson: () => $('#file').click(),
  bigText: () => { S.big = !S.big; save(); applyBig(); render(); },
  setOpening: () => askSheet('শুরুর জমা', 'প্রথম মাসের আগে হাতে কত টাকা ছিল?', S.opening, v => { S.opening = num(v); save(); render(); closeSheet(); toast('✓ সেভ হয়েছে'); }),
  wipe: () => confirmSheet('সব ডাটা মুছে ফেলবেন?', 'মুছলে আর ফেরত আনা যাবে না। আগে ব্যাকআপ নিয়ে রাখুন।', 'হ্যাঁ, সব মুছুন', () => { S = { v: 1, opening: 0, tx: [], dues: [] }; save(); cur = mk(today()); closeSheet(); render(); }),
};

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const g = s => e.target.closest(s);
  let el;
  if ((el = g('#tabs button'))) { view = el.dataset.tab; render(); }
  else if (g('#fab')) { view === 'dues' ? dueForm() : entryForm(); }
  else if ((el = g('[data-side]'))) { side = el.dataset.side; render(); }
  else if ((el = g('[data-nav]'))) { cur = shiftMonth(cur, +el.dataset.nav); render(); }
  else if ((el = g('[data-goto]'))) { cur = el.dataset.goto; view = 'month'; render(); }
  else if ((el = g('[data-edit]'))) entryForm(el.dataset.edit);
  else if ((el = g('[data-person]'))) personSheet(el.dataset.person);
  else if ((el = g('[data-pay]'))) payForm(el.dataset.pay);
  else if ((el = g('[data-dedit]'))) dueForm(el.dataset.dedit);
  else if ((el = g('[data-dnew]'))) dueForm(null, el.dataset.dnew);
  else if ((el = g('[data-act]'))) actions[el.dataset.act]();
});
document.addEventListener('change', e => {
  if (e.target.id !== 'file') return;
  const f = e.target.files[0]; if (!f) return;
  f.text().then(t => {
    const d = JSON.parse(t); if (!Array.isArray(d.tx) || !Array.isArray(d.dues)) throw 0;
    confirmSheet('ব্যাকআপ ফেরত আনবেন?', 'এখনকার সব ডাটার জায়গায় ব্যাকআপের ডাটা বসবে।', 'হ্যাঁ, বসান', () => { S = { v: 1, opening: 0, ...d }; save(); closeSheet(); render(); toast('ফেরত আনা হয়েছে'); });
  }).catch(() => toast('ফাইলটি ঠিক নয়'));
});
window.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
(async () => {
  let d = null;
  try { d = await idbGet(); } catch {}
  if (!d) { try { d = JSON.parse(localStorage.getItem(KEY)); } catch {} if (d) idbSet(d).catch(() => {}); }
  if (d) S = { v: 1, opening: 0, tx: [], dues: [], ...d };
  applyBig(); render();
})();
})();

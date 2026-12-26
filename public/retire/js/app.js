// Will My Money Be Enough? - app logic: inputs, model, rendering, charts, Summary tab.
// Text lives in js/i18n/en.js and th.js (themes/loader.js picks one), class symbols in js/icons.js, styles in css/styles.css.
(function(){
  'use strict';
  const $ = id => document.getElementById(id);
  const STORE = 'paying-in-stop-v4', PLANS = 'paying-in-plans-v1';
  const FONT = '"Nunito", system-ui, -apple-system, "Segoe UI", sans-serif';
  // inside Money Tracking: the app saves and shares files, hands over its investments (HOST.holdings) and, during its tour, example numbers (HOST.demo)
  const HOST = (() => { try { return window.parent !== window && window.parent.mtCalcHost ? window.parent.mtCalcHost : null; } catch(e){ return null; } })();
  const IN_APP = new URLSearchParams(location.search).has('look'), PUBLIC_URL = 'https://popo54321.github.io/will-my-money-be-enough/';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // Plans are tested to 100. MAX_AGE is as far as the steady-growth model runs; FH is the 100 years after retirement used for “never runs out”.
  const GOAL = 100, MAX_AGE = 120, FH = 1200;

  /* ---------- text ---------- */
  const TEXT = window.MMA.text, LANG = window.MMA.lang, LOCALE = LANG === 'th' ? 'th-TH' : 'en-GB';
  function t(k, v){
    let s = TEXT[k];
    if (s === undefined) return k;
    if (v) s = s.replace(/\{(\w+)\}/g, (m, n) => (v[n] !== undefined && v[n] !== null) ? v[n] : '');
    // “อายุ 80” stays together at the end of a line
    return LANG === 'th' ? s.replace(/อายุ (?=\d)/g, 'อายุ\u00a0') : s;
  }
  // names the page gives by itself, in both languages: shown in the language in use, while names people typed are left alone
  const OWN = {'jr.first': ['My plan', 'แผนของฉัน'], 'q.other.name': ['Pension or other income', 'บำนาญหรือรายได้อื่น']};
  const named = s => { const k = Object.keys(OWN).find(x => OWN[x].includes(s)); return k ? t(k) : s; };
  // Thai has no full stops, so a wider space shows where one sentence ends and the next begins
  const join = (arr, sep) => arr.filter(Boolean).join(sep || (LANG === 'th' ? '\u2002' : ' '));
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function applyStatic(){
    document.title = t('title');
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t, el.dataset.n ? {n: el.dataset.n} : null); });
    document.querySelectorAll('label[data-l]').forEach(el => {
      el.innerHTML = esc(t(el.dataset.l)) + (el.dataset.h ? '<span class="hint">' + esc(t(el.dataset.h)) + '</span>' : '');
    });
    document.querySelectorAll('[data-ph]').forEach(el => { el.placeholder = t(el.dataset.ph); });
  }

  /* ---------- optional rows ---------- */
  function fld(id, l, h, o){
    o = o || {};
    const ph = o.ph ? ' data-ph="' + o.ph + '"' : (o.phRaw ? ' placeholder="' + o.phRaw + '"' : '');
    return '<div class="field' + (o.cls ? ' ' + o.cls : '') + '"><label for="' + id + '" data-l="' + l + '"' + (h ? ' data-h="' + h + '"' : '') + '></label><div class="box"><input id="' + id +
      '" data-save' + (o.money ? ' data-money' : '') + ' inputmode="' + (o.text ? 'text' : (o.int ? 'numeric' : 'decimal')) + '" autocomplete="off"' + ph + '>' +
      (o.suf ? '<span class="suf">' + o.suf + '</span>' : '') + '</div></div>';
  }
  function sel(id, l, opts, cls){
    return '<div class="field' + (cls ? ' ' + cls : '') + '"><label for="' + id + '" data-l="' + l + '"></label><div class="box"><select id="' + id + '" data-save>' +
      opts.map(([v, k]) => '<option value="' + v + '" data-t="' + k + '"></option>').join('') + '</select></div></div>';
  }
  function buildExtras(){
    $('exBasic').innerHTML = fld('fees', 'x.fees', 'x.fees.h', {suf: '%', ph: 'none'}) + fld('tax', 'x.tax', 'x.tax.h', {suf: '%', ph: 'none'}) +
      fld('legacy', 'x.legacy', 'todaysMoney', {money: true, ph: 'none'});
    let s = '';
    for (let i = 1; i <= 2; i++) s += '<div class="xrow"><div class="grid">' + fld('st' + i + 'Age', 'x.fromAge', '', {int: true, phRaw: '–'}) +
      fld('st' + i + 'Amt', 'x.spendMonth', '', {money: true, phRaw: '–'}) + '</div></div>';
    $('exSteps').innerHTML = s;
    buildRows(1, 1);
    $('partner').innerHTML = fld('pAge', 'x.pAge', '', {int: true}) + fld('pRetire', 'x.pRetire', '', {int: true}) +
      fld('pStart', 'x.pStart', '', {money: true, phRaw: '0'}) + fld('pMonthly', 'x.pMonthly', '', {money: true, phRaw: '0'}) +
      '<label class="tog" style="grid-column:1/-1;margin:0"><input type="checkbox" id="pSame" data-save> <span data-t="x.same"></span></label>' +
      fld('pGrowth', 'x.pGrowth', 'f.beforeInfl', {suf: '%', cls: 'pgrow', ph: 'x.asYours'}) + fld('pGrowth2', 'x.pGrowth2', 'f.beforeInfl', {suf: '%', cls: 'pgrow', ph: 'x.asYours'}) +
      fld('pVol1', 'x.pVol1', '', {suf: '%', cls: 'pgrow', ph: 'x.asYours'}) + fld('pVol2', 'x.pVol2', '', {suf: '%', cls: 'pgrow', ph: 'x.asYours'}) +
      '<p class="note" id="blendNote" style="grid-column:1/-1;margin:-6px 0 0"></p>';
  }
  /* ---------- other income and one-off rows: add or remove as many as needed ---------- */
  // The row counts live in two hidden inputs (nInc, nOne) so saves and plans remember them.
  const MAX_ROWS = 10;
  const ROWS = {
    in: {box: 'exInc', count: 'nInc', title: 'x.incN', add: 'x.addInc', fields: ['Name', 'Amt', 'From', 'To', 'Ix', 'Who'],
      html: i => fld('in' + i + 'Name', 'x.what', '', {text: true, ph: 'x.inc.ph'}) +
        fld('in' + i + 'Amt', 'x.amtMonth', '', {money: true, phRaw: '–'}) + fld('in' + i + 'From', 'x.fromAge', '', {int: true, phRaw: '–'}) +
        fld('in' + i + 'To', 'x.until', 'optional', {int: true, ph: 'x.forLife'}) +
        sel('in' + i + 'Ix', 'x.ix', [['fixed', 'x.ix.fixed'], ['real', 'x.ix.real']]) +
        sel('in' + i + 'Who', 'x.who', [['you', 'x.who.you'], ['partner', 'x.who.partner']], 'whose')},
    on: {box: 'exOne', count: 'nOne', title: 'x.oneN', add: 'x.addOne', fields: ['Dir', 'Amt', 'Age', 'Name'],
      html: i => sel('on' + i + 'Dir', 'x.dir', [['out', 'x.out'], ['in', 'x.in']]) +
        fld('on' + i + 'Amt', 'x.amt', '', {money: true, phRaw: '–'}) + fld('on' + i + 'Age', 'x.atAge', '', {int: true, phRaw: '–'}) +
        fld('on' + i + 'Name', 'x.what', 'optional', {text: true, ph: 'x.one.ph'})}
  };
  function buildRows(nInc, nOne){
    [['in', nInc], ['on', nOne]].forEach(([k, n]) => {
      const R = ROWS[k];
      let h = '';
      for (let i = 1; i <= n; i++) h += '<div class="xrow"><div class="xhead"><span data-t="' + R.title + '" data-n="' + i + '"></span>' +
        '<button type="button" class="xrm" data-rm="' + k + '" data-i="' + i + '" data-t="x.rm"></button></div><div class="grid four">' + R.html(i) + '</div></div>';
      if (n < MAX_ROWS) h += '<button type="button" class="btn2 xadd" data-add="' + k + '" data-t="' + R.add + '"></button>';
      $(R.box).innerHTML = h;
      $(R.count).value = n;
    });
  }
  // the saved count, or for older saves (which always had 3 rows) the last row with anything typed in it
  function rowCount(raw, k){
    const n = parseInt(raw && raw[ROWS[k].count], 10);
    if (n >= 0) return clamp(n, 0, MAX_ROWS);
    let last = 1;
    if (raw) for (let i = 1; i <= MAX_ROWS; i++) if (['Name', 'Amt', 'From', 'To', 'Age'].some(f => String(raw[k + i + f] || '').trim())) last = i;
    return last;
  }
  function addRow(k){
    const raw = readRaw(), n = rowCount(raw, k);
    if (n >= MAX_ROWS) return;
    raw[ROWS[k].count] = n + 1;
    writeRaw(raw); render();
    const first = $(k + (n + 1) + ROWS[k].fields[0]); if (first) first.focus();
  }
  function removeRow(k, i){
    const raw = readRaw(), n = rowCount(raw, k), F = ROWS[k].fields;
    // move the rows below up one, then drop the last
    for (let j = i; j < n; j++) F.forEach(f => { raw[k + j + f] = raw[k + (j + 1) + f]; });
    F.forEach(f => { delete raw[k + n + f]; });
    raw[ROWS[k].count] = n - 1;
    writeRaw(raw); render();
  }
  const CORE = {start: '10,000', monthly: '1,500', raise: '', infl: '3', growth: '7', growth2: '5', age: '30', retire: '60', spend: '1,500',
    yield: '2', vol1: '15', vol2: '10', fall: '30', pay: '', two: false, pSame: true};
  function defaults(){
    const d = Object.assign({}, CORE);
    document.querySelectorAll('[data-save]').forEach(el => {
      if (d[el.id] === undefined) d[el.id] = el.tagName === 'SELECT' ? el.options[0].value : (el.type === 'checkbox' ? false : '');
    });
    return d;
  }
  let DEFAULTS = null;
  function readRaw(){
    const o = {};
    document.querySelectorAll('[data-save]').forEach(el => { o[el.id] = el.type === 'checkbox' ? el.checked : el.value; });
    o.gv = GUESSES;
    return o;
  }
  // Plans saved before the growth guesses last changed move to today's, once. gv marks a plan saved since then: nothing in it is touched,
  // because from there on a number can be one the person typed.
  // 2: all the growth guesses, the calmer mix and inflation. 3 and 4: only Bitcoin's growth.
  const GUESSES = 4;
  function freshGuesses(raw){
    if (!raw || +raw.gv >= GUESSES) return raw;
    raw = Object.assign({}, raw);
    // typing a growth rate clears the place, so with a place chosen the growth is still our guess
    if (+raw.gv >= 2){ if (PLACES.by(raw.place)) raw.growth = (PLACES.by(raw.place).g).toFixed(2); return raw; }
    // the default inflation moved from 3.5% to 3% (about the world average)
    if (String(raw.infl).trim() === '3.5') raw.infl = '3';
    const x = PLACES.by(raw.place), y = PLACES.by(raw.place2), o = Object.assign({}, raw), was = h => h.o2 === undefined ? h.g2 : h.o2;
    if (x) o.growth = (x.g).toFixed(2);
    if (y) o.growth2 = (y.g).toFixed(2);
    else if (x && +raw.growth2 === was(x)) o.growth2 = (x.g2).toFixed(2);
    else if (raw.place === 'split'){
      const ps = splitOf(raw.placeMix) || [], w = h => ((+h.a || 0) + (+h.m || 0) * 120) || 1, W = ps.reduce((s, h) => s + w(h), 0);
      const av = f => Math.round(ps.reduce((s, h) => s + w(h) * f(h), 0) / W * 10) / 10;
      if (ps.length && Math.abs(av(h => h.p === 'own' ? Math.min(+h.g || 0, 5) : was(PLACES.by(h.p))) - raw.growth2) < 0.051) o.growth2 = String(av(h => rateOf(h).g2));
    }
    return o;
  }
  function writeRaw(raw){
    raw = freshGuesses(raw);
    const nInc = rowCount(raw, 'in'), nOne = rowCount(raw, 'on');
    buildRows(nInc, nOne);
    applyStatic();
    document.querySelectorAll('[data-save]').forEach(el => {
      const v = (raw && raw[el.id] !== undefined) ? raw[el.id] : DEFAULTS[el.id];
      if (el.type === 'checkbox') el.checked = !!v; else el.value = (v === undefined || v === null) ? '' : v;
      if (el.tagName === 'SELECT' && el.selectedIndex < 0) el.selectedIndex = 0;
    });
    // saves from before the tick box: partner rates already typed in mean they weren't the same
    if (raw && raw.pSame === undefined && (raw.pGrowth || raw.pGrowth2 || raw.pVol1 || raw.pVol2)) $('pSame').checked = false;
    $('nInc').value = nInc; $('nOne').value = nOne;
  }

  /* ---------- UI state ---------- */
  // flow and set: still in the first run, on the last three pages of it, and which one
  // step and a: how far someone is through the first questions, and their answers so far; done: the plan is theirs, not the example
  const ui = {unit: 'cash', unitSet: false, touched: false, stopAge: null, answers: {match: null, cash: null, debt: null, life: null},
    look: 'cream', tab: 'plan', hideAmts: false, skin: '', done: false, example: false, step: 0, a: {}, met: false, months: [], seen: null, flow: false, set: 0};
  function loadAll(){
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch(e){ saved = {}; }
    // numbers typed in an earlier version count as theirs, so they skip the first questions
    const typed = saved.raw && ['start', 'monthly', 'age', 'retire', 'spend', 'pay', 'sSpend', 'sCash', 'sJob', 'nInc'].some(k => {
      const v = String(saved.raw[k] === undefined ? '' : saved.raw[k]).trim(), d = String(DEFAULTS[k] === undefined ? '' : DEFAULTS[k]).trim();
      return v !== '' && v !== d && !(k === 'monthly' && v === '500') && !(k === 'nInc');
    });
    writeRaw(saved.raw || null);
    if (saved.ui && saved.ui.done === undefined && typed) ui.done = true;
    if (saved.ui){
      ['done', 'example', 'met', 'flow'].forEach(k => { if (typeof saved.ui[k] === 'boolean') ui[k] = saved.ui[k]; });
      if (saved.ui.step > 0) ui.step = saved.ui.step;
      if (saved.ui.set > 0 && saved.ui.set < 3) ui.set = saved.ui.set;
      if (saved.ui.a && typeof saved.ui.a === 'object') ui.a = saved.ui.a;
      if (Array.isArray(saved.ui.months)) ui.months = saved.ui.months.slice(-24);
      if (typeof saved.ui.skin === 'string') ui.skin = saved.ui.skin;
      // actual future amounts are the default; keep today's prices only for people who picked it themselves
      if (saved.ui.unitSet && (saved.ui.unit === 'real' || saved.ui.unit === 'cash')){ ui.unit = saved.ui.unit; ui.unitSet = true; }
      if (saved.ui.look === 'night') ui.look = 'night';
      if (saved.ui.hideAmts === true) ui.hideAmts = true;
      if (saved.ui.touched && typeof saved.ui.stopAge === 'number'){ ui.touched = true; ui.stopAge = saved.ui.stopAge; }
      if (saved.ui.answers) ['match', 'cash', 'debt', 'life'].forEach(k => { const v = saved.ui.answers[k]; if (v === 'yes' || v === 'no') ui.answers[k] = v; });
    }
  }
  // nothing of the example is kept: it isn't theirs
  function saveAll(){ if (ui.example) return; try { localStorage.setItem(STORE, JSON.stringify({raw: readRaw(), ui})); } catch(e){} }

  /* ---------- parsing ---------- */
  // boxes that hold a percentage, where 7,5 means 7.5
  const PERCENT = /^(infl|growth2?|pGrowth2?|vol[12]|pVol[12]|raise|fees|tax|yield|fall|sRate)$/;
  const laterIsGuess = raw => { const x = PLACES.by(raw.place); if (x) return +raw.growth2 === x.g2; const ps = raw.place === 'split' && splitOf(raw.placeMix); return !!ps && Math.abs(laterOf(ps) - raw.growth2) < 0.051; };
  // the growth after you stop work that a split starts with: its places' calmer mixes, weighted by how much is in each
  const laterOf = ps => { const w = h => ((+h.a || 0) + (+h.m || 0) * 120) || 1, W = ps.reduce((s, h) => s + w(h), 0); return Math.round(ps.reduce((s, h) => s + w(h) * rateOf(h).g2, 0) / W * 10) / 10; };
  // the typical yearly fee of the place chosen, until you stop work or after; a split works out its own in settle()
  const feeFor = (raw, later) => { const x = PLACES.by(raw.place), y = later && PLACES.by(raw.place2); return (y ? y.f : x ? (later ? x.f2 : x.f) : 0) / 100; };
  function parse(raw){
    const g = (k, fb) => {
      const typed = String(raw[k] === undefined || raw[k] === null ? '' : raw[k]).trim();
      const s = (PERCENT.test(k) ? typed.replace(/^(-?\d{1,2}),(\d{1,2})$/, '$1.$2') : typed).replace(/[^0-9.\-]/g, '');
      if (s === '' || s === '-' || s === '.') return fb;
      const v = parseFloat(s); return isFinite(v) ? v : fb;
    };
    const has = k => g(k, null) !== null;
    const age = Math.round(clamp(g('age', 30), 0, 95));
    // never retiring: work and invest to the year before the goal age
    const stopped = !!raw.stopped, keeps = !!raw.noRetire && !stopped, last = Math.round(g('lastWork', 0));
    // someone who plans to keep working is planned for from the age they may not be able to; noRetire: that age isn't known yet
    const noRetire = keeps && !(last > g('age', 0) && last < GOAL);
    const retireIn = noRetire ? GOAL - 1 : keeps ? last : Math.round(clamp(g('retire', 60), 1, GOAL - 1));
    // already stopped: the money pays for life from today
    const badRetire = !stopped && retireIn <= age;
    const years = stopped ? 0 : (badRetire ? 1 : retireIn - age);
    const retire = age + years;
    const two = !!raw.two;
    const pAge = two ? Math.round(clamp(g('pAge', age), 0, 100)) : age;
    let pRetire = two ? Math.round(clamp(g('pRetire', pAge + years), 0, 110)) : retire;
    const pAuto = two && !has('pRetire'), badPartner = two && pRetire < pAge;
    if (pRetire < pAge) pRetire = pAge;
    const steps = [];
    for (let i = 1; i <= 2; i++) if (has('st' + i + 'Age') && has('st' + i + 'Amt')) steps.push({age: g('st' + i + 'Age', 0), amt: Math.max(0, g('st' + i + 'Amt', 0))});
    steps.sort((a, b) => a.age - b.age);
    const incomes = [];
    for (let i = 1; i <= MAX_ROWS; i++){
      const amt = Math.max(0, g('in' + i + 'Amt', 0));
      if (amt <= 0) continue;
      // a partner's pension goes when the partner is unticked
      if (!two && raw['in' + i + 'Who'] === 'partner') continue;
      const who = raw['in' + i + 'Who'] === 'partner' ? 'partner' : 'you';
      incomes.push({name: String(raw['in' + i + 'Name'] || '').trim(), amt, who, fixed: raw['in' + i + 'Ix'] !== 'real',
        from: g('in' + i + 'From', who === 'partner' ? pRetire : retire), auto: !has('in' + i + 'From'), to: has('in' + i + 'To') ? g('in' + i + 'To', 200) : null});
    }
    const oneoffs = [];
    for (let i = 1; i <= MAX_ROWS; i++){
      const amt = Math.max(0, g('on' + i + 'Amt', 0));
      if (amt <= 0 || !has('on' + i + 'Age')) continue;
      oneoffs.push({amt: raw['on' + i + 'Dir'] === 'in' ? amt : -amt, age: g('on' + i + 'Age', 0), name: String(raw['on' + i + 'Name'] || '').trim()});
    }
    return settle(blendGrowth({
      start: Math.max(0, g('start', 0)), X: stopped ? 0 : Math.max(0, g('monthly', 0)), raise: clamp(g('raise', 0), -10, 20) / 100,
      infl: clamp(g('infl', 0), 0, 25) / 100, growth: clamp(g('growth', 0), -20, 40) / 100, growthR: clamp(g('growth2', 0), -20, 40) / 100,
      age, years, retire, badRetire, noRetire, keeps, stopped, spend: Math.max(0, g('spend', 0)),
      // a fee someone typed (0 counts) is used for everything; otherwise each place has a typical one
      feeAuto: !has('fees'), fees: has('fees') ? clamp(g('fees', 0), 0, 10) / 100 : feeFor(raw, false), feesR: has('fees') ? clamp(g('fees', 0), 0, 10) / 100 : feeFor(raw, true), tax: clamp(g('tax', 0), 0, 90) / 100, legacy: Math.max(0, g('legacy', 0)),
      steps, incomes, oneoffs,
      two, pAge, pRetire, pAuto, badPartner, pStart: two ? Math.max(0, g('pStart', 0)) : 0, pX: two ? Math.max(0, g('pMonthly', 0)) : 0,
      // the partner's own growth rates count only once “Same growth as yours” is unticked
      pGrowth: two && !raw.pSame && has('pGrowth') ? clamp(g('pGrowth', 0), -20, 40) / 100 : null, pGrowthR: two && !raw.pSame && has('pGrowth2') ? clamp(g('pGrowth2', 0), -20, 40) / 100 : null,
      pVol1: two && !raw.pSame && has('pVol1') ? clamp(g('pVol1', 15), 0, 100) / 100 : null, pVol2: two && !raw.pSame && has('pVol2') ? clamp(g('pVol2', 10), 0, 100) / 100 : null,
      yld: clamp(g('yield', 0), 0, 30) / 100, vol1: clamp(g('vol1', 15), 0, 100) / 100, vol2: clamp(g('vol2', 10), 0, 100) / 100,
      fall: clamp(g('fall', 30), 0, 95) / 100, pay: Math.max(0, g('pay', 0)), parts: raw.place === 'split' ? splitOf(raw.placeMix) : null,
      // already stopped: the money is where it is now, so it grows like that place unless a later mix was picked or typed
      here: stopped && !raw.place2 && laterIsGuess(raw)
    }));
  }
  // Two people can invest differently. The model keeps one pot, so it uses one combined growth rate:
  // before your retirement, the single rate that gives the same pot at your retirement as growing each person's
  // money at their own rate (steady growth); after it, the two rates weighted by what each person has by then.
  function blendGrowth(p){
    p.blend = false;
    p.ownGrowth = p.growth; p.ownGrowthR = p.growthR; p.ownVol1 = p.vol1; p.ownVol2 = p.vol2;
    if (!p.two) return p;
    const gP = p.pGrowth === null ? p.growth : p.pGrowth, gPR = p.pGrowthR === null ? p.growthR : p.pGrowthR;
    const vP1 = p.pVol1 === null ? p.vol1 : p.pVol1, vP2 = p.pVol2 === null ? p.vol2 : p.pVol2;
    if (gP === p.growth && gPR === p.growthR && vP1 === p.vol1 && vP2 === p.vol2) return p;
    const H = p.years * 12, H2 = Math.max(0, (p.pRetire - p.pAge) * 12);
    const mr = gr => Math.pow((1 + gr) * (1 - p.fees) / (1 + p.infl), 1 / 12) - 1;
    const u = m => Math.pow(1 + p.raise, Math.floor(m / 12)) / Math.pow(1 + p.infl, (m + 1) / 12);
    const fv = (r, start, x, stop) => { let P = start; for (let m = 0; m < H; m++){ P += P * r; if (m < stop) P += x * u(m); } return P; };
    const you = fv(mr(p.growth), p.start, p.X, H), them = fv(mr(gP), p.pStart, p.pX, H2);
    let rA;
    if (you + them > 0){
      const target = you + them;
      let lo = -0.05, hi = 0.05;
      for (let k = 0; k < 60; k++){ const mid = (lo + hi) / 2; if (fv(mid, p.start, p.X, H) + fv(mid, p.pStart, p.pX, H2) < target) lo = mid; else hi = mid; }
      rA = (lo + hi) / 2;
    } else rA = mr((p.growth + gP) / 2);
    const w = you + them > 0 ? them / (you + them) : 0.5;
    p.growth = Math.pow(1 + rA, 12) * (1 + p.infl) / (1 - p.fees) - 1;
    p.growthR = (1 - w) * p.growthR + w * gPR;
    // ups and downs: weighted the same way (as if both pots rise and fall together, the cautious reading)
    p.vol1 = (1 - w) * p.vol1 + w * vP1; p.vol2 = (1 - w) * p.vol2 + w * vP2;
    p.blend = true;
    return p;
  }
  /* ---------- money in several places ---------- */
  const PLACES = window.MMA.places;
  // the split as saved: [{p: place, a: amount now, m: added a month, g, v: own percentages, rule: {k, v, price}, to: row}]
  function splitOf(s){
    let r = null;
    try { r = JSON.parse(s || 'null'); } catch(e){ r = null; }
    if (!Array.isArray(r)) return null;
    r = r.filter(x => x && (PLACES.by(x.p) || x.p === 'own'));
    return r.length ? r : null;
  }
  const rateOf = h => h.p === 'own' ? {g: +h.g || 0, v: +h.v || 0, g2: Math.min(+h.g || 0, 7), v2: Math.min(+h.v || 0, 11)} : (h.g === undefined || h.g === '' ? PLACES.by(h.p) : Object.assign({}, PLACES.by(h.p), {g: +h.g}));
  // Turns the split into what the market test needs, and into one steady growth rate that ends at the same pot, for the steady-growth sums.
  // The totals always come from “saved” and “added a month”; the split says how they're shared out.
  function settle(p){
    p.hold = null; p.adding = null;
    if (!p.parts){
      if (p.here){ p.growthR = p.growth; p.vol2 = p.vol1; if (p.feeAuto) p.feesR = p.fees; }
      if (p.blend && p.years > 0) p.hold = [{id: 'you', g: p.ownGrowth, v: p.ownVol1, a: p.start, s: 1, pm: 0, rule: null, to: -1},
        {id: 'partner', g: p.pGrowth === null ? p.ownGrowth : p.pGrowth, v: p.pVol1 === null ? p.ownVol1 : p.pVol1, a: p.pStart, s: 0, pm: p.pX, rule: null, to: -1}];
      return p;
    }
    const ps = p.parts, A = ps.reduce((s, h) => s + (+h.a || 0), 0), M = ps.reduce((s, h) => s + (+h.m || 0), 0), n = ps.length;
    const wA = h => A > 0 ? (+h.a || 0) / A : (M > 0 ? (+h.m || 0) / M : 1 / n), wM = h => M > 0 ? (+h.m || 0) / M : wA(h);
    const hold = ps.map(h => { const r = rateOf(h), rl = h.rule;
      return {id: h.p, f: p.feeAuto ? (r.f || 0) / 100 : p.fees, f2: p.feeAuto ? (r.f2 || 0) / 100 : p.fees, g: r.g / 100, v: r.v / 100, g2: r.g2 / 100, v2: r.v2 / 100, a: p.start * wA(h), s: wM(h), pm: 0,
        rule: rl && rl.v > 0 && !(rl.k === 'unit' && !(rl.price > 0)) ? {k: rl.k, v: rl.k === 'age' ? Math.max(0, Math.round(rl.v) - p.age) : +rl.v, price: +rl.price || 0} : null,
        to: h.to === undefined || h.to === null || h.to === '' || !ps[+h.to] ? -1 : +h.to}; });
    // a partner's money is spread the same way as yours, or kept as a part of its own when they invest differently
    if (p.two && (p.pStart > 0 || p.pX > 0)){
      if (p.pGrowth === null && p.pVol1 === null) hold.forEach((h, i) => { h.a += p.pStart * wA(ps[i]); h.pm = p.pX * h.s; });
      else hold.push({id: 'partner', f: p.feeAuto ? 0 : p.fees, f2: p.feeAuto ? 0 : p.fees, g: p.pGrowth === null ? p.ownGrowth : p.pGrowth, v: p.pVol1 === null ? p.ownVol1 : p.pVol1, g2: p.ownGrowthR, v2: p.ownVol2, a: p.pStart, s: 0, pm: p.pX, rule: null, to: -1});
    }
    // the same place more than once, such as three funds that all follow the world: they move together, so one sum does for all of them
    { const kept = [], to = [];
      hold.forEach((h, i) => { h.part = i; const same = h.rule || !PLACES.by(h.id) ? -1 : kept.findIndex(k => !k.rule && k.id === h.id && k.g === h.g); if (same < 0){ to.push(kept.length); kept.push(h); } else { to.push(same); const k = kept[same]; k.a += h.a; k.s += h.s; k.pm += h.pm; } });
      if (kept.length < hold.length){ kept.forEach(h => { if (h.to >= 0) h.to = to[h.to]; }); hold.splice(0, hold.length, ...kept); } }
    // steady growth, year by year, following the stop rules
    // the plan's fee, for the steady-growth sums: each place's, by how much is in it
    if (p.feeAuto){ const w = h => h.a + p.X * h.s * 120 + h.pm * 120, W = hold.reduce((s, h) => s + w(h), 0); p.fees = W > 0 ? hold.reduce((s, h) => s + w(h) * h.f, 0) / W : hold.reduce((s, h) => s + h.f, 0) / hold.length; p.feesR = p.here ? p.fees : W > 0 ? hold.reduce((s, h) => s + w(h) * h.f2, 0) / W : hold.reduce((s, h) => s + h.f2, 0) / hold.length; }
    const mr = (g, f) => Math.pow((1 + g) * (1 - f) / (1 + p.infl), 1 / 12) - 1, N = p.years, H2 = p.two ? Math.max(0, p.pRetire - p.pAge) : 0;
    const u = m => Math.pow(1 + p.raise, Math.floor(m / 12)) / Math.pow(1 + p.infl, (m + 1) / 12);
    const pot = hold.map(h => h.a), price = hold.map(h => h.rule ? h.rule.price : 0), off = hold.map(() => false), on = [];
    const lump = new Float64Array(N * 12); p.oneoffs.forEach(o => { const m = Math.round((o.age - p.age) * 12); if (m >= 0 && m < N * 12) lump[m] += o.amt; });
    let going = hold.map(h => h.s); const onP = [];
    const take = m => { const v = lump[m]; if (!v) return; const A = going.reduce((s, x) => s + x, 0), to = A > 1e-9 ? going.map(x => x / A) : hold.map(h => h.s); const T = pot.reduce((s, x) => s + x, 0); hold.forEach((h, j) => { pot[j] = v > 0 ? pot[j] + v * to[j] : (T > 0 ? pot[j] * Math.max(0, 1 + v / T) : 0); }); };
    for (let y = 0; y < N; y++){
      take(12 * y);
      hold.forEach((h, j) => { const r = h.rule; if (r && !off[j] && (r.k === 'age' ? y >= r.v : r.k === 'amt' ? pot[j] >= r.v : pot[j] >= r.v * price[j])) off[j] = true; });
      const add = hold.map(() => 0), addP = hold.map(() => 0);
      hold.forEach((h, j) => { let t = j, k = 0; while (t >= 0 && off[t] && k++ < hold.length) t = hold[t].to; if (t >= 0 && !off[t]){ add[t] += h.s; addP[t] += h.pm; } });
      going = add; onP.push(addP.reduce((s, v) => s + v, 0));
      on.push(add.reduce((s, v) => s + v, 0));
      const rs = hold.map(h => mr(h.g, h.f)); hold.forEach((h, j) => { price[j] *= (1 + h.g) / (1 + p.infl); });
      for (let m = 12 * y; m < 12 * y + 12; m++){ if (m % 12) take(m); hold.forEach((h, j) => { pot[j] += pot[j] * rs[j] + p.X * add[j] * u(m) + (y < H2 ? addP[j] * u(m) : 0); }); }
    }
    const end = pot.reduce((s, v) => s + v, 0), start = hold.reduce((s, h) => s + h.a, 0);
    const fv = r => { let P = start; for (let m = 0; m < N * 12; m++){ const y = Math.floor(m / 12); P = Math.max(0, P + lump[m]); P += P * r + p.X * on[y] * u(m) + (p.two && y < H2 ? onP[y] * u(m) : 0); } return P; };
    const w = hold.map((h, j) => end > 0 ? pot[j] / end : 1 / hold.length);
    if (end > 0 && N > 0){
      let lo = -0.05, hi = 0.05;
      for (let k = 0; k < 50; k++){ const mid = (lo + hi) / 2; if (fv(mid) < end) lo = mid; else hi = mid; }
      p.growth = Math.pow(1 + (lo + hi) / 2, 12) * (1 + p.infl) / (1 - p.fees) - 1;
    } else p.growth = hold.reduce((s, h, j) => s + w[j] * h.g, 0);
    const mixed = (f) => { let q = 0; hold.forEach((a, i) => hold.forEach((b, j) => { q += w[i] * w[j] * (i === j ? 1 : PLACES.link(a.id, b.id)) * a[f] * b[f]; })); return Math.sqrt(q); };
    p.vol1 = mixed('v');
    if (p.here){ p.growthR = p.growth; p.vol2 = p.vol1; }
    // how much of the money each place is by the time you stop work
    p.shares = hold.map((h, j) => ({id: h.id, w: w[j], now: start > 0 ? h.a / start : 0}));
    // after you stop work the page uses one calmer mix, unless a growth rate was typed in
    p.adding = on; p.hold = hold.length > 1 || hold[0].rule ? hold : null;
    if (hold.length === 1 && !p.hold) p.growth = hold[0].g;
    return p;
  }
  // the same plan with something changed: amount, retirement age, spending
  function vary(p, o){
    const n = Object.assign({}, p, o);
    if (o.retire !== undefined) { n.years = Math.max(1, n.retire - n.age); n.stopped = false; }
    if (o.spend !== undefined && p.spend > 0 && o.steps === undefined) n.steps = p.steps;
    if (o.retire !== undefined){
      // ages left blank follow the age you stop
      if (p.pAuto) n.pRetire = Math.max(n.pAge, n.pAge + n.years);
      n.incomes = p.incomes.map(x => x.auto ? Object.assign({}, x, {from: x.who === 'partner' ? n.pRetire : n.retire}) : x);
      if (p.here){ n.here = false; }
    }
    if (p.blend && !n.here){ n.growth = p.ownGrowth; n.growthR = p.ownGrowthR; n.vol1 = p.ownVol1; n.vol2 = p.ownVol2; blendGrowth(n); }
    if ((p.parts || p.blend) && (o.X !== undefined || o.retire !== undefined || o.start !== undefined)) settle(n);
    return n;
  }
  function extrasCount(p){
    let n = 0;
    if (p.fees > 0 && !p.feeAuto) n++; if (p.tax > 0) n++; if (p.legacy > 0) n++;
    n += p.steps.length + p.incomes.length + p.oneoffs.length; if (p.two) n++;
    return n;
  }

  /* ---------- formatting ---------- */
  let unitCash = false;
  const money = v => (Math.round(v) < 0 ? '−' : '') + Math.abs(Math.round(v)).toLocaleString('en-GB');
  const dsp = (p, v, m) => unitCash ? v * Math.pow(1 + p.infl, (m || 0) / 12) : v;
  const mon = (p, v, m) => money(dsp(p, v, m));
  function compact(v){
    const a = Math.abs(v), s = v < 0 ? '−' : '';
    const r = x => String(Math.round(x * 10) / 10);
    // Thai says 1.5 ล้าน; smaller amounts are easier to read as plain numbers
    if (LANG === 'th') return s + (a >= 1e9 ? r(a / 1e9) + ' พันล้าน' : a >= 1e6 ? r(a / 1e6) + ' ล้าน' : num(+a.toPrecision(3)));
    if (a >= 1e9) return s + r(a / 1e9) + 'bn';
    if (a >= 1e6) return s + r(a / 1e6) + 'm';
    if (a >= 1e3) return s + r(a / 1e3) + 'k';
    return s + Math.round(a);
  }
  // pctG: growth rates, always with two decimals
  const pct = v => (Math.round(v * 1000) / 10) + '%', pctG = v => (v * 100).toFixed(2) + '%', pct2 = v => (Math.round(v * 10000) / 100) + '%';
  const months = n => t(n === 1 ? 'dur.m1' : 'dur.m', {n});
  function dur(m){
    const y = Math.floor(m / 12), mo = m % 12;
    const parts = [];
    if (y) parts.push(t(y === 1 ? 'dur.y1' : 'dur.y', {n: y}));
    if (mo) parts.push(months(mo));
    return parts.join(' ') || t('dur.0');
  }
  function ageText(m, p){
    const total = p.age * 12 + m, y = Math.floor(total / 12), mo = total % 12;
    return mo ? t('dur.ageM', {a: y, m: months(mo)}) : t('dur.age', {a: y});
  }
  const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
  const ageAt = (m, p) => Math.floor(p.age + m / 12);
  const unitWords = () => t(unitCash ? 'u.words.cash' : 'u.words.real');
  /* ---------- the model ---------- */
  function makeModel(p, forever){
    const H = p.years * 12;
    const accLen = Math.max(H + 12, 1200);
    const len = forever ? Math.max(accLen, H + FH) : Math.max(accLen, (MAX_AGE + 1 - p.age) * 12, H + 12);
    const iEnd = Math.min(len, Math.max(H, (MAX_AGE - p.age) * 12));
    const rA = Math.pow((1 + p.growth) * (1 - p.fees) / (1 + p.infl), 1 / 12) - 1;
    const rB = Math.pow((1 + p.growthR) * (1 - p.feesR) / (1 + p.infl), 1 / 12) - 1;
    const rate = new Float64Array(len), u = new Float64Array(len), cP = new Float64Array(len), one = new Float64Array(len);
    const inc = new Float64Array(len), spendA = new Float64Array(len), wd = new Float64Array(len), net = new Float64Array(len);
    for (let m = 0; m < len; m++){
      rate[m] = m < H ? rA : rB;
      u[m] = Math.pow(1 + p.raise, Math.floor(m / 12)) / Math.pow(1 + p.infl, (m + 1) / 12);
      if (p.two) cP[m] = p.pX * u[m];
      // some of a split may have stopped by now
      if (p.adding && m < H) u[m] *= p.adding[Math.floor(m / 12)];
    }
    p.oneoffs.forEach(o => { const m = Math.round((o.age - p.age) * 12); if (m >= 0 && m < len) one[m] += o.amt; });
    for (let m = H; m < len; m++){
      const a = p.age + m / 12;
      let s = p.spend;
      p.steps.forEach(st => { if (a >= st.age) s = st.amt; });
      spendA[m] = s;
      let x = 0;
      p.incomes.forEach(ic => {
        const oa = ic.who === 'partner' ? p.pAge + m / 12 : a;
        if (oa >= ic.from && (ic.to === null || oa < ic.to)){
          // a pension already being paid is typed as it is today, so it only shrinks from now on
          const sm = Math.max(0, (ic.who === 'partner' ? ic.from - p.pAge : ic.from - p.age) * 12);
          x += ic.fixed ? ic.amt / Math.pow(1 + p.infl, Math.max(0, m - sm) / 12) : ic.amt;
        }
      });
      inc[m] = x;
      net[m] = Math.max(0, s - x);
      wd[m] = net[m] / (1 - p.tax);
    }
    const H2 = p.two ? Math.max(0, (p.pRetire - p.pAge) * 12) : 0;
    return {p, H, H2, len, accLen, iEnd, forever: !!forever, rA, rB, rate, u, cP, one, inc, spendA, wd, net, X: p.X, start: p.start + p.pStart, legacy: p.legacy};
  }
  // o: {stop (month your payments stop), acc (keep paying forever, take nothing out), X, shockAt, shock, len}
  function run(q, o){
    o = o || {};
    const len = o.len || q.len;
    const X = o.X !== undefined ? o.X : q.X;
    const acc = !!o.acc;
    const hasStop = o.stop !== undefined;
    const youStop = acc ? (hasStop ? o.stop : Infinity) : Math.min(hasStop ? o.stop : q.H, q.H);
    const partStop = acc ? (hasStop ? o.stop : Infinity) : ((hasStop && o.stop < q.H) ? Math.min(o.stop, q.H2) : q.H2);
    const pot = new Float64Array(len + 1), gr = new Float64Array(len), co = new Float64Array(len);
    let P = q.start, out = null;
    pot[0] = P;
    for (let m = 0; m < len; m++){
      // a cost the pot can't pay means the plan has failed, not that the cost goes away
      P += q.one[m]; if (P < 0){ if (out === null && !acc) out = m; P = 0; }
      if (o.shockAt === m) P *= (1 - o.shock);
      const g = P * q.rate[m]; P += g;
      const c = (m < youStop ? X * q.u[m] : 0) + (m < partStop ? q.cP[m] : 0);
      P += c;
      if (!acc && m >= q.H){
        const w = q.wd[m];
        if (P >= w) P -= w; else { if (out === null) out = m; P = 0; }
      }
      pot[m + 1] = P; gr[m] = g; co[m] = c;
    }
    if (q.forever && !acc && !o.len && out === null) out = foreverOut(P, q.rate[len - 1], q.wd[len - 1], len);
    return {pot, gr, co, out};
  }
  // After the modelled years nothing changes any more, so each month the pot goes P -> P(1+r) - w.
  // Returns the month it can no longer pay w, or null if it never runs out.
  function foreverOut(P, r, w, m0){
    if (w <= 0 || (r > 0 && P * r >= w)) return null;
    if (P <= 0) return m0;
    const n = Math.abs(r) < 1e-12 ? P / w : Math.log((w / r) / (w / r - P)) / Math.log(1 + r);
    return m0 + Math.max(0, Math.floor(n));
  }
  // true if, at the end of the model, what the pot earns covers what you take out
  const lastsForever = (q, res) => q.wd[q.len - 1] <= 0 || (q.rB > 0 && res.pot[q.len] * q.rB >= q.wd[q.len - 1]);
  function ok(q, res, nL){
    if (q.forever) return res.out === null;
    const end = q.H + nL;
    return (res.out === null || res.out >= end) && res.pot[end] >= q.legacy - 1e-6;
  }
  function needBack(q, res, nL){
    let R = q.legacy;
    if (q.forever){
      // enough at the end to live on what it earns
      const w = q.wd[q.len - 1], r = q.rate[q.len - 1];
      if (w > 0 && r <= 0) return Infinity;
      R = w > 0 ? w / r : 0;
    }
    for (let m = q.H + nL - 1; m >= q.H; m--){
      R = Math.max(0, Math.max(0, (R + q.wd[m] - res.co[m]) / (1 + q.rate[m])) - q.one[m]);
    }
    return R;
  }
  function annuity(P, rm, months){
    if (months <= 0) return 0;
    if (Math.abs(rm) < 1e-10) return P / months;
    return P * rm / (1 - Math.pow(1 + rm, -months));
  }
  function searchX(test){
    if (test(0)) return 0;
    let lo = 0, hi = 100;
    while (!test(hi) && hi < 1e8) { lo = hi; hi *= 2; }
    if (!test(hi)) return null;
    for (let k = 0; k < 40 && hi - lo > 0.5; k++){ const mid = (lo + hi) / 2; if (test(mid)) hi = mid; else lo = mid; }
    return Math.ceil(hi);
  }
  const payToLast = (q, nL) => {
    let x = searchX(X => ok(q, run(q, {X}), nL));
    // money in several places: more in one of them changes the combined growth, so work it out again with that amount
    if (q.p.parts || q.p.blend) for (let k = 0, was = q.X; k < 8 && x !== null && Math.abs(x - was) > 1; k++){ was = x; const n = makeModel(vary(q.p, {X: x}), q.forever); x = searchX(X => ok(n, run(n, {X}), nL)); }
    return x;
  };
  function lastsTxt(res, q){
    const p = q.p;
    if (res.out !== null) return t('lasts.age', {a: ageAt(res.out, p)});
    return t(q.forever || lastsForever(q, res) ? 'lasts.never' : 'lasts.past');
  }

  function compute(p, N){
    const L = GOAL, forever = false;
    const q = makeModel(p, false), H = q.H;
    const nL = (L - p.retire) * 12;
    const keep = run(q, {stop: H});
    const stopRes = run(q, {stop: N * 12});
    const need = needBack(q, keep, nL);
    let coast = null;
    if (p.spend > 0 || p.legacy > 0){
      if (ok(q, run(q, {stop: 0}), nL)) coast = 0;
      else if (ok(q, keep, nL)){
        let lo = 0, hi = H;
        while (hi - lo > 1){ const mid = (lo + hi) >> 1; if (ok(q, run(q, {stop: mid}), nL)) hi = mid; else lo = mid; }
        coast = hi;
      }
    }
    const shock = run(q, {stop: H, shockAt: H, shock: p.fall});
    let maxW = 0;
    for (let m = H; m < H + nL; m++) maxW = Math.max(maxW, q.wd[m]);
    const pNever = q.rB > 0 ? maxW / q.rB : null;
    const chartL = L;
    // m1: the month the stress test says stopping early costs little (filled in by setStop(), after the market test)
    return {q, nL, L, N, forever, chartL, m1: null, keep, stopRes, early: null, need, coast, shock, pNever};
  }
  // the same plan if everything grows more slowly
  function lower(p, d){
    const n = Object.assign({}, p, {growth: p.growth - d, growthR: p.growthR - d});
    if (p.hold) n.hold = p.hold.map(h => Object.assign({}, h, {g: h.g - d}));
    return n;
  }
  // the market test for a plan (see js/sim.js)
  const market = p => window.MMA.sim.open(makeModel(p, true));
  // slower extras, computed once per render
  function computeMore(p, R){
    const q = R.q, nL = R.nL;
    R.payL = payToLast(q, nL);
    const pLow = lower(p, 0.02);
    R.qLow = makeModel(pLow, q.forever);
    R.payLow = payToLast(R.qLow, nL);
    R.needLow = needBack(R.qLow, run(R.qLow, {stop: R.qLow.H}), nL);
    R.payNever = R.pNever !== null ? searchX(X => run(q, {X}).pot[q.H] >= R.pNever) : null;
    R.god = godTest(p);
    // retirement ages
    R.ages = [];
    [p.retire - 5, p.retire, p.retire + 5].forEach(ra => {
      if (ra <= p.age || ra >= R.L || p.noRetire){ R.ages.push(null); return; }
      const pa = vary(p, {retire: ra});
      const qa = makeModel(pa, false), nLa = (R.L - ra) * 12;
      const res = run(qa, {stop: qa.H});
      R.ages.push({ra, p: pa, q: qa, nL: nLa, res, need: needBack(qa, res, nLa), pay: payToLast(qa, nLa)});
    });
  }

  /* ---------- the next step up on Your future ---------- */
  // The next level up: retiring later or spending less (the same search as the levels list, so the two always agree).
  function nextStep(p, L, fs){
    const LV = futLevels(p), i = LV.indexOf(fs);
    if (i <= 0) return null;
    const w = waysTo(p, L, LV[i - 1]);
    return {target: LV[i - 1], age: w.a, spend: w.y};
  }

  // The amount a month for a chance of lasting to an age. With a partner whose money grows differently, the growth after you stop work
  // depends on how much each of you has, so settle it in a few rounds.
  function amountFor(p, c, to){
    let x = (state && p === state.p && S0 ? S0 : market(p)).amount(c, to);
    if (p.blend) for (let k = 0, was = p.X; k < 5 && x !== null && Math.abs(x - was) > 5 + was * 0.003; k++){ was = x; x = market(vary(p, {X: x})).amount(c, to); }
    return x;
  }
  /* ---------- what it takes to reach any Your future level ---------- */
  // The ages your money has to reach after you stop work. Lasting to 100 and never running out is the goal; the ages before it are steps.
  const AGES = [70, 80, 90, 100], stepsOf = p => AGES.filter(a => a > Math.max(p.retire, p.age));
  const ageOfState = st => +st.slice(1);
  // where a plan stands: the furthest step it's likely to reach
  function futState(p, st, god){
    const last = stepsOf(p).filter(a => st.n[a] / window.MMA.sim.PATHS >= PASS).pop();
    if (last !== 100) return last ? 'a' + last : 'a0';
    return god ? 'dyn' : (st.n.never / window.MMA.sim.PATHS >= PASS ? 'ever' : 'a100');
  }
  const nextAge = p => st0 ? stepsOf(p).find(a => st0.n[a] / window.MMA.sim.PATHS < PASS) || null : null;
  // the adventurer's ladder has four rungs, at the same ages for everyone: before 70, 70, 80 (and 90), 100
  const rungOf = a => a >= 100 ? 4 : a >= 80 ? 3 : 2, RUNG_AGE = [0, 0, 70, 80, 100];
  // someone still working at 70 or 80, or already past it, keeps that rung if the money then likely lasts five more years
  function rlOf(p, state, st){
    if (state === 'dyn' || state === 'ever' || state === 'a100') return 4;
    const at = Math.max(p.retire, p.age), kept = at >= 70 && st.n.five / window.MMA.sim.PATHS >= PASS ? (at >= 80 ? 3 : 2) : 1;
    return state === 'a0' ? kept : Math.max(kept, rungOf(ageOfState(state)));
  }
  // the age that takes this plan to rung r, or past it
  const ageOfRl = (p, r) => stepsOf(p).find(a => rungOf(a) >= r) || 100;
  const rlName = (p, r) => r === 1 ? t('lr.1', {a: 70}) : t('lr.to', {a: RUNG_AGE[r]});
  // is a changed plan likely to reach a step? few: a quicker look with some of the futures, for searching
  function reaches(pp, state, few){
    if (state === 'a0') return true;
    const S = market(pp);
    if (state === 'ever' || state === 'dyn') return S.run(pp.X).n.never / window.MMA.sim.PATHS >= PASS && (state === 'ever' || godTest(pp).ok);
    const a = ageOfState(state);
    return a > pp.retire && S.share(pp.X, few ? 2500 : window.MMA.sim.PATHS, a) >= PASS;
  }
  // Three ways to reach a step, each on its own with everything else unchanged:
  // add more each month, stop work later (up to 15 years), or spend less later (never below half).
  function waysTo(p, L, state){
    const byAge = state !== 'ever' && state !== 'dyn', reach = (pp, few) => reaches(pp, state, few);
    let x = null;
    if (byAge) x = amountFor(p, PASS, ageOfState(state));
    else {
      const at = X => reach(vary(p, {X}));
      let lo = Math.max(p.X, market(p).amount(PASS) || 0), hi = Math.max(1000, lo * 1.3);
      while (!at(hi) && hi < 1e8){ lo = hi; hi *= 1.7; }
      if (hi < 1e8){ for (let k = 0; k < 8 && hi - lo > Math.max(10, hi * 0.01); k++){ const mid = (lo + hi) / 2; if (at(mid)) hi = mid; else lo = mid; } x = Math.ceil(hi / 10) * 10; }
    }
    if (x !== null && x <= p.X) x = null;
    let a = null;
    const maxRa = Math.min(p.retire + 15, (byAge ? ageOfState(state) : L) - 1), atAge = ra => reach(vary(p, {retire: ra}));
    if (!p.stopped && maxRa > p.retire && atAge(maxRa)){
      let lo = p.retire, hi = maxRa;
      while (hi - lo > 1){ const mid = (lo + hi) >> 1; if (atAge(mid)) hi = mid; else lo = mid; }
      a = hi;
    }
    let y = null;
    const scaled = f => vary(p, {spend: p.spend * f});
    if (p.spend > 0 && reach(scaled(0.5))){
      let lo = 0.5, hi = 1;
      for (let k = 0; k < 8; k++){ const mid = (lo + hi) / 2; if (reach(scaled(mid), true)) lo = mid; else hi = mid; }
      for (let k = 0; k < 6 && lo > 0.5 && !reach(scaled(lo)); k++) lo = Math.max(0.5, lo - 0.01);
      const v = Math.floor(p.spend * lo / 10) * 10;
      if (v > 0 && v < p.spend) y = v;
    }
    return {x, a, y};
  }
  // Worked out one level at a time, only while the Your future list is open; a newer render cancels an older run.
  let how = null;
  const cantPay = (pp, x) => (pp.pay > 0 && x > pp.pay) || pp.stopped || !!(sum0 && sum0.left !== null && x - pp.X > Math.max(0, sum0.left));
  function howText(st){
    const r = how.done[st], pp = how.p;
    if (!r) return t('busy');
    const ways = [];
    if (r.x !== null && !cantPay(pp, r.x)) ways.push(t('how.x', {x: money(r.x)}));
    if (r.a !== null) ways.push(t(pp.keeps ? 'how.aK' : 'how.a', {a: r.a}));
    if (r.y !== null) ways.push(t('how.y', {y: money(r.y)}));
    return ways.length ? t('lv.howT', {ways: ways.join(t('lv.howOr'))}) : t('lv.howNone');
  }
  function fillHow(){
    if (!how) return;
    document.querySelectorAll('#lvFuture .lvhow').forEach(el => { el.textContent = howText(el.dataset.lv); });
  }
  function startHow(){
    if (!how || how.running || !$('lvFuture').closest('details').open) return;
    const LV = futLevels(how.p), todo = LV.slice(0, LV.indexOf(how.fs)).reverse().filter(st => !how.done[st]);
    if (!todo.length){ fillHow(); return; }
    const mine = how;
    mine.running = true; fillHow();
    const step = () => {
      if (how !== mine) return;
      const st = todo.shift();
      mine.done[st] = waysTo(mine.p, mine.L, st);
      fillHow();
      if (todo.length) setTimeout(step, 0); else mine.running = false;
    };
    setTimeout(step, 30);
  }

  /* ---------- God Emperor test ---------- */
  // With steady growth, could the pot pay for 5 times your retirement spending and still never shrink, to 120 and forever after?
  const GOD_X = 5;
  function godModel(p){
    return makeModel(Object.assign({}, p, {spend: p.spend * GOD_X, steps: p.steps.map(st => ({age: st.age, amt: st.amt * GOD_X}))}), true);
  }
  function godOk(q, res){
    if (res.out !== null) return false;
    for (let m = q.H; m < q.len; m++) if (res.pot[m + 1] < res.pot[m] * (1 - 1e-9) - 1e-6) return false;
    return true;
  }
  function godTest(p){
    if (!(p.spend > 0)) return {ok: false, imp: true};
    const q = godModel(p), res = run(q, {stop: q.H});
    return {q, ok: godOk(q, res), spend: p.spend * GOD_X};
  }
  // how much to invest each month to pass it; only worked out when someone is one step away
  function godPay(G){
    if (!G.q) return null;
    if (G.pay === undefined) G.pay = searchX(X => godOk(G.q, run(G.q, {X})));
    return G.pay;
  }

  /* ---------- scenario rows ---------- */
  const xTotal = p => p.X + (p.two ? p.pX : 0);
  const hasRetirementGoal = p => p.spend > 0 || p.steps.length > 0 || p.legacy > 0;
  const leaveTxt = (p, end) => p.legacy > 0 ? t('leave', {x: mon(p, p.legacy, end)}) : '';
  // runs out before the live-to age (in forever mode: ever)
  const goneBy = (R, res) => res.out !== null && (R.forever || res.out < R.q.H + R.nL);
  // the pot needed can be endless in forever mode, when growth after retirement doesn't beat inflation
  const monNeed = (p, v, m) => isFinite(v) ? mon(p, v, m) : t('notPossible');
  function setRow(k, fig, cap, text){ $('f' + k).textContent = fig; $('fc' + k).textContent = cap; $('v' + k).textContent = text; }
  function coastRow(p, R){
    const q = R.q, H = q.H, end = H + R.nL, lv = leaveTxt(p, end);
    if (R.coast === 0) return setRow('C', mon(p, R.keep.pot[0], 0), t('cap.today'), t('coast.now', {r: p.retire, L: R.L, leave: lv}));
    if (R.coast !== null) return setRow('C', mon(p, R.keep.pot[R.coast], R.coast), t('cap.at', {A: ageText(R.coast, p)}),
      t('coast.at', {A: ageText(R.coast, p), r: p.retire, L: R.L, leave: lv}));
    if (!isFinite(R.need)) return setRow('C', t('notReached'), '', t('coast.inf'));
    setRow('C', t('notReached'), '', t('coast.no', {r: p.retire, pot: mon(p, R.keep.pot[H], H), L: R.L, leave: lv, need: mon(p, R.need, H), more: mon(p, R.need - R.keep.pot[H], H)}));
  }
  function renderScen(p, R){
    const show = hasRetirementGoal(p);
    $('coastRow').hidden = !show; $('keyNeed').hidden = !show;
    if (show) coastRow(p, R);
  }

  /* ---------- stop slider ---------- */
  // only what depends on the age picked, so the slider answers at once
  function setStop(N){
    const {p, R} = state;
    R.N = clamp(Math.round(N), 0, p.years); R.stopRes = run(R.q, {stop: R.N * 12}); $('stop').value = p.age + R.N;
    renderStop(p, R); renderRetirement(p, R); if (potChart) updateCharts(p, R);
    if (open.id === 'pStop') paintStop();
  }
  function renderStop(p, R){
    const q = R.q, H = q.H, N = R.N, stopAge = p.age + N;
    const full = R.keep.pot[H], stopped = R.stopRes.pot[H], Dl = full - stopped;
    let Sr = 0, Sc = 0;
    for (let m = 0; m < H; m++){ const d = R.keep.co[m] - R.stopRes.co[m]; Sr += d; Sc += d * Math.pow(1 + p.infl, (m + 1) / 12); }
    const S = unitCash ? Sc : Sr;
    $('stopLbl').textContent = t(p.two ? 'stop.lbl2' : 'stop.lbl1');
    $('stopOut').textContent = N === 0 ? t('stop.now', {a: p.age}) : t('stop.at', {a: stopAge});
    $('h-pot').textContent = t('pot.h', {u: unitWords()});
    $('cTitle').textContent = t('cTitle', {r: p.retire, u: unitWords()});
    $('dFull').textContent = t('dFull', {r: p.retire});
    $('dStop').textContent = N === 0 ? t('stopNow') : t('stopAt', {a: stopAge});
    $('cFull').textContent = mon(p, full, H);
    $('cStop').textContent = mon(p, stopped, H);
    $('cCost').textContent = Dl > 0.5 ? t('cost.less', {x: mon(p, Dl, H), p: pct(full > 0 ? Dl / full : 0)}) : t('nothing');
    $('cFree').textContent = money(S);
    let ratio = '';
    if (xTotal(p) > 0){
      if (N >= p.years) ratio = t('ratio.ret');
      else if (S > 0) ratio = t('ratio.cost', {k: Math.round(100 * dsp(p, Dl, H) / S), r: p.retire});
    }
    $('cRatio').textContent = ratio;
  }

  /* ---------- retirement ---------- */
  function outcome(res, q, end){
    if (res.out !== null) return t(!q.forever && end !== undefined && res.out >= end ? 'goneAt' : 'out.at', {a: ageAt(res.out, q.p)});
    if (q.forever) return t('lasts.never');
    return t(res.pot[q.iEnd] >= res.pot[q.H] ? 'out.grow' : (lastsForever(q, res) ? 'lasts.never' : 'out.past'));
  }
  function incStartMonth(ic, p){ return Math.max(0, Math.round(((ic.who === 'partner' ? ic.from - p.pAge : ic.from - p.age)) * 12)); }
  function renderRetirement(p, R){
    const q = R.q, H = q.H, end = H + R.nL;
    $('rStopHead').textContent = R.N === 0 ? t('stopNow') : t('stopAt', {a: p.age + R.N});
    $('rl0').textContent = t('potAt', {a: p.retire});
    $('rrFee').hidden = !(p.feesR > 0); $('rrInc').hidden = !(p.incomes.length > 0); $('rrTax').hidden = !(p.tax > 0);
    [{res: R.keep, k: 'k'}, {res: R.stopRes, k: 's'}].forEach(c => {
      const P = c.res.pot[H], tot = c.res.gr[H], div = P * p.yld / 12, val = tot - div, fee = P * p.feesR / 12;
      const set = (i, v) => $('r' + c.k + i).textContent = v;
      set(0, mon(p, P, H)); set(1, mon(p, div, H)); set(2, mon(p, val, H)); set(3, fee > 0.5 ? '−' + mon(p, fee, H) : '0');
      set(4, mon(p, tot, H)); set(5, mon(p, q.inc[H], H)); set(6, mon(p, q.wd[H], H)); set(7, mon(p, q.wd[H] - q.net[H], H));
      set(8, P > 0 ? pct(12 * q.wd[H] / P) : '–'); set(9, outcome(c.res, q, end));
    });
    const P = R.keep.pot[H], tot = R.keep.gr[H], div = P * p.yld / 12, val = tot - div;
    // the verdict comes first, then how it's worked out
    const how = [t(val >= 0 ? 'r.l1pos' : 'r.l1neg', {r: p.retire, P: mon(p, P, H), g: pctG(p.growthR), div: mon(p, div, H), val: mon(p, Math.abs(val), H), fees: p.feesR > 0 ? t('r.fees') : ''}),
      t('r.total', {t: mon(p, tot, H)})];
    let parts;
    if (!hasRetirementGoal(p)) parts = how.concat(t('r.noGoal'));
    else {
      const out = R.keep.out;
      parts = [out !== null && (R.forever || out < end) ? t('r.vOut', {A: ageText(out, p), L: R.L})
        : (out !== null ? t('r.vPast', {A: ageText(out, p), L: R.L}) : t('r.vLast', {L: R.L}))];
      parts.push(t('r.spend', {s: mon(p, q.spendA[H], H), inc: q.inc[H] > 0 ? t('r.inc', {i: mon(p, q.inc[H], H)}) : '', w: mon(p, q.wd[H], H), tax: p.tax > 0 ? t('r.tax') : ''}));
      p.incomes.forEach(ic => {
        const sm = incStartMonth(ic, p);
        if (sm > H) parts.push(t(ic.who === 'partner' ? 'r.incLaterP' : 'r.incLater', {name: named(ic.name) || t('otherIncome'), amt: mon(p, ic.amt, sm), a: ic.from}));
      });
      parts = parts.concat(how);
      if (q.wd[H] > 0 && q.wd[H] <= div) parts.push(t('r.divCover'));
      if (out === null && !R.forever) parts.push(t(R.keep.pot[q.iEnd] >= P ? 'r.grow' : 'r.shrink'));
    }
    $('rLead').textContent = join(parts);
    $('leftTitle').textContent = t('left.title', {L: R.L, u: unitWords()});
    $('leftSLabel').textContent = R.N === 0 ? t('stopNow') : t('stopAt', {a: p.age + R.N});
    const gone = res => goneBy(R, res);
    const leftOf = res => gone(res) ? t('goneAt', {a: ageAt(res.out, p)}) : (R.forever ? t('lasts.never') : mon(p, res.pot[end], end));
    $('leftK').textContent = leftOf(R.keep);
    $('leftS').textContent = leftOf(R.stopRes);
    let note;
    if (gone(R.keep)) note = t('left.gone', {A: ageText(R.keep.out, p), d: R.forever ? '' : dur(end - R.keep.out), L: R.L});
    else if (R.forever) note = t('left.never');
    else {
      const lk = R.keep.pot[end];
      note = join([t(lk >= P ? 'left.bigger' : 'left.smaller', {L: R.L}),
        p.legacy > 0 ? t(lk >= p.legacy ? 'left.legOk' : 'left.legShort', {x: mon(p, p.legacy, end)}) : '']);
    }
    $('leftNote').textContent = note;
    $('h-retc').textContent = t('retc.h', {u: unitWords()});
    let need = '';
    if (hasRetirementGoal(p)){
      need = join([isFinite(R.need) ? t('r.need', {L: R.L, leave: leaveTxt(p, end), n: mon(p, R.need, H), r: p.retire}) : t('r.needInf'),
        // in forever mode "never runs out" and "never shrinks" come to the same amount, so it's said once
        (!R.forever && R.pNever !== null && R.pNever > 0 && ok(q, R.keep, R.nL)) ? t('r.never', {n: mon(p, R.pNever, H)}) : '']);
    }
    $('rNeed').textContent = need;
  }

  /* ---------- markets ---------- */
  function renderBadStart(p, R){
    const q = R.q, H = q.H, end = H + R.nL, sh = R.shock, kp = R.keep, f = pct(p.fall);
    $('h-mcc').textContent = t('mcc.h', {u: unitWords()});
    let parts;
    const left = t('bs.left', {L: R.L, a: mon(p, sh.pot[end], end), b: mon(p, kp.pot[end], end)});
    if (!hasRetirementGoal(p)) parts = [t('bs.noGoal', {f, L: R.L, a: mon(p, sh.pot[end], end), b: mon(p, kp.pot[end], end)})];
    else {
      if (sh.out === null && kp.out === null) parts = [t('bs.both', {f})];
      else if (kp.out !== null) parts = [t('bs.outOut', {f, A1: ageText(sh.out !== null ? sh.out : kp.out, p), A2: ageText(kp.out, p)})];
      else parts = [t('bs.outLast', {f, A1: ageText(sh.out, p)})];
      if (!R.forever && (sh.out === null || sh.out >= end)) parts.push(left);
    }
    $('bsText').textContent = join(parts);
  }
  function renderMC(p, R, mc){
    const q = R.q, end = q.H + R.nL;
    const steady = ok(q, R.keep, R.nL), failed = hasRetirementGoal(p) && !steady;
    let lead;
    if (!hasRetirementGoal(p)) lead = t('mc.noGoal');
    else if (failed) lead = R.keep.out !== null ? t('mc.fail', {A: ageText(R.keep.out, p)}) : t('mc.failShort');
    else lead = join([steady ? t('mc.ok', {L: R.L}) : (R.keep.out !== null ? t('mc.out', {A: ageText(R.keep.out, p)}) : t('mc.short')),
      t('mc.n', {n: mc.n[100].toLocaleString('en-GB')})]);
    $('mcLead').textContent = lead;
    // forever mode shows how long each kind of history lasts, not what's left
    // an amount says which age it's for, and what it would buy today when the page shows actual future amounts
    const at100 = mc.fan.f50.length - 1, fig = (id, v, o) => { $(id).innerHTML = o < GOAL ? esc(t('goneAt', {a: Math.floor(o)})) : esc(compact(dsp(p, v, end))) + '<small>' + esc(t('mc.left', {L: R.L})) + (unitCash ? ' ' + esc(t('mc.today', {x: compact(v)})) : '') + '</small>'; };
    fig('mcP10', mc.fan.f10[at100], mc.bad); fig('mcP50', mc.fan.f50[at100], mc.mid); fig('mcP90', mc.fan.f90[at100], mc.good);
    $('mcFigNote').textContent = t('mc.figNote', {L: R.L});
    $('mcBusy').textContent = '';
    if (mcChart){
      const C = potChart.$colours, a = [], b = [], c = [], d = [];
      for (let y = 0; y < Math.min(mc.fan.f50.length, R.chartL - p.age + 1); y++){
        const x = p.age + y, m = y * 12;
        a.push({x, y: dsp(p, mc.fan.f90[y], m)}); b.push({x, y: dsp(p, mc.fan.f10[y], m)}); c.push({x, y: dsp(p, mc.fan.f50[y], m)}); d.push({x, y: dsp(p, R.keep.pot[m], m)});
      }
      mcChart.data.datasets[0].data = a; mcChart.data.datasets[1].data = b; mcChart.data.datasets[2].data = c; mcChart.data.datasets[3].data = d;
      mcChart.options.scales.x.min = p.age; mcChart.options.scales.x.max = R.chartL;
      mcChart.$mk = {tagText: C.surface, labelBg: C.bg, vlines: [{x: p.retire, label: t('retireTag'), color: C.muted}], hlines: []};
      mcChart.update('none');
    }
  }

  // Levels and targets are judged on the exact count of futures. What's shown is rounded down to one decimal, and never 100%.
  const STOP_COST = 0.05, TARGETS = [0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.99], PASS = 0.75;
  const pc = c => { const v = Math.floor(c * 1000 + 1e-6) / 10; return v < 0.1 ? t('under01') : Math.min(99.9, v).toFixed(1) + '%'; };
  const tidy = v => { if (!(v > 0)) return 0; const s = Math.max(10, Math.pow(10, Math.floor(Math.log10(v)) - 1) / 2); return Math.round(v / s) * s; };

  // an amount bigger than take-home pay can't be the whole answer, so say so instead of just showing it
  // up: already on track and only looking at the last step, so it's a stretch, not a gap
  const overPay = (p, x, up) => p.pay > 0 && x > p.pay ? t(up ? 'over.payUp' : 'over.pay') : '';

  /* ---------- retirement ages ---------- */
  // chances: also run the market test for each age (only when the page is open)
  function renderAges(p, R, chances){
    $('agNeedL').textContent = t('ages.need', {L: R.L});
    $('agPayL').textContent = t('ages.pay', {L: R.L});
    R.ages.forEach((a, i) => {
      const set = (s, v) => $('ag' + i + s).textContent = v;
      if (!a){ set('h', '–'); ['a', 'b', 'c', 'd', 'e'].forEach(s => set(s, '–')); return; }
      set('h', t('ages.at', {a: a.ra}) + (i === 1 ? t('ages.yours') : ''));
      set('a', mon(a.p, a.res.pot[a.q.H], a.q.H));
      set('b', hasRetirementGoal(p) ? monNeed(a.p, a.need, a.q.H) : '–');
      set('c', hasRetirementGoal(p) ? lastsTxt(a.res, a.q) : '–');
      set('d', !hasRetirementGoal(p) ? '–' : (a.pay === null ? t('notPossible') : money(a.pay)));
      set('e', !hasRetirementGoal(p) ? '–' : (chances ? pc(market(a.p).run(a.p.X).chance) : '…'));
    });
  }

  /* ---------- how much to pay in ---------- */
  function renderFix(p, R){
    const q = R.q, H = q.H, L = R.L, nL = R.nL, end = H + nL, btn = $('useBtn');
    const show = hasRetirementGoal(p);
    $('fxOpts').hidden = !show; $('fxFigWrap').hidden = !show;
    document.querySelectorAll('.potlbl').forEach(el => el.textContent = t('potAt', {a: p.retire}));
    $('fxNote').textContent = show ? t('fx.note', {each: p.raise > 0 ? t('fx.rises', {r: pct(p.raise)}) : t('fx.fixed')}) + (p.two ? t('fx.partner') : '') : '';
    if (!show){ $('fxIntro').textContent = t('fx.addSpend'); btn.hidden = true; return; }
    const goal = t('fx.goal', {L, leave: leaveTxt(p, end)});
    const fill = (k, X, qq) => {
      if (X === null){ $('o' + k + 'a').textContent = t('notPossible'); $('o' + k + 'b').textContent = '–'; $('o' + k + 'c').textContent = '–'; return; }
      if (k === 1 && (p.parts || p.blend)) qq = makeModel(vary(p, {X}), false);
      const res = run(qq, {X});
      $('o' + k + 'a').textContent = money(X); $('o' + k + 'b').textContent = mon(p, res.pot[H], H); $('o' + k + 'c').textContent = lastsTxt(res, qq);
    };
    fill(0, p.X, q);
    $('o1l').textContent = t('fx.o1', {goal});
    fill(1, R.payL, q);
    $('o2l').textContent = t('fx.o2', {goal, a: pctG(p.growth - 0.02), b: pctG(p.growthR - 0.02), c: pctG(p.growth), d: pctG(p.growthR)});
    fill(2, R.payLow, R.qLow);
    fill(3, R.pNever !== null ? R.payNever : null, q);
    const req = R.payL, enough = ok(q, R.keep, nL);
    let txt;
    if (req === null) txt = t('fx.impossible', {goal});
    else if (enough) txt = req === 0 ? t((p.two && p.pX > 0) ? 'fx.partnerEnough' : 'fx.potEnough', {goal}) : t('fx.enough', {x: money(p.X), goal, req: money(req)});
    else txt = join([goneBy(R, R.keep) ? t('fx.outBefore', {x: money(p.X), A: ageText(R.keep.out, p), L})
      : t('fx.shortLeave', {x: money(p.X), left: mon(p, R.keep.pot[end], end), L}),
      t('fx.payInstead', {goal, req: money(req), more: money(req - p.X), r: p.retire}), overPay(p, req)]);
    // the safety-margin options only help once the plan works; before that they just pile on bigger numbers
    $('o2w').hidden = $('o3w').hidden = !enough;
    $('fxIntro').textContent = join([txt, req !== null && S0 ? t('fx.real', {x: money(req), c: pc(S0.chanceAt(req))}) : '']);
    $('fxFig').textContent = req === null ? '–' : money(req);
    $('fxCap').textContent = req === null ? '' : t(enough ? 'fx.capLeast' : 'fx.capNeed', {goal});
    btn.hidden = !(req !== null && req > 0 && req !== Math.round(p.X));
    btn.textContent = req !== null ? t('fx.try', {x: money(req)}) : '';
    btn.dataset.v = String(req || 0);
  }

  /* ---------- decision ---------- */
  function pill(id, kind, key){
    const el = $(id);
    const col = {keep: 'var(--keep-soft)', spend: 'var(--s1)', save: 'var(--coast)', debt: 'var(--s2)'}[kind];
    el.textContent = key === '–' ? '–' : t(key);
    el.className = 'pill' + (col ? '' : ' neutral');
    el.style.setProperty('--pc', col || 'transparent');
  }
  function renderDecision(p, R){
    const q = R.q, H = q.H, nL = R.nL, L = R.L, end = H + nL, x = xTotal(p), mo = money(x);
    $('dIntro').textContent = t('dec.intro', {x: mo});
    // not on track yet, or Scenario 1 only comes after retirement: the whole keep-or-spend question doesn't apply
    const ft = firstThing(), short = x <= 0 ? 'a.nothing' : ft ? 'dec.first' : ((hasRetirementGoal(p) && !p.noRetire && !ok(q, R.keep, nL)) ? 'dec.short' : ((R.m1 === null || R.m1 >= H) ? 'dec.na' : null));
    $('decShort').textContent = short ? t(short, {f: ft ? ft.h.replace(/^First, /, '') : ''}) : ''; $('decShort').hidden = !short;
    $('decBody').hidden = $('dIntro').hidden = !!short;
    $('qB').textContent = t('q.b', {a: pctG(p.growth - 0.02), c: pctG(p.growth)});
    $('payLbl').innerHTML = esc(t(p.two ? 'pay.l2' : 'pay.l1')) + '<span class="hint">' + esc(t('pay.h')) + '</span>';
    const applies = x > 0 && R.m1 !== null, m1 = R.m1;
    const D1 = applies ? R.keep.pot[H] - R.early.pot[H] : 0;
    const keep = [['k1b', t('k1', {g: pctG(p.growth)})], ['k2b', applies && m1 < H ? t('k2a', {x: mon(p, D1, H), r: p.retire}) : t('k2n')], ['k3b', t('k3')], ['k4b', t('k4')], ['k5b', t('k5')]];
    const spend = [['s1b', t('s1', {A: m1 !== null ? ageText(m1, p) : '', s: pct(STOP_COST)})], ['s2b', applies && p.raise <= 0 ? t('s2a', {A: ageText(m1, p), x: mo, c: money(R.keep.co[m1])}) : t('s2n')], ['s3b', t('s3')], ['s4b', t('s4')], ['s5b', t('s5')]];
    const li = arr => arr.map(([b, tx]) => '<li><b>' + esc(t(b)) + '</b>' + esc(tx) + '</li>').join('');
    $('whyKeep').innerHTML = li(keep);
    $('whySpend').innerHTML = li(spend);

    const stopTxt = m1 === 0 ? t('stopping.now') : (m1 !== null ? t('stopping.at', {A: ageText(m1, p)}) : '');
    const describe = res => {
      if (goneBy(R, res)) return t('desc.out', {A: ageText(res.out, p)});
      if (R.forever) return t('desc.never');
      return p.legacy > 0 ? t('desc.leftLeg', {x: mon(p, res.pot[end], end), L, y: mon(p, p.legacy, end)}) : t('desc.left', {x: mon(p, res.pot[end], end), L});
    };
    let A = 'na';
    if (!applies){ pill('pA', null, '–'); $('aA').textContent = t(x <= 0 ? 'a.nothing' : 'a.s1never'); }
    else if (!hasRetirementGoal(p)){ pill('pA', null, 'p.addSpend'); $('aA').textContent = t('a.addSpend'); }
    else if (ok(q, R.early, nL)){ A = 'pass'; pill('pA', 'spend', 'p.spend'); $('aA').textContent = join([t('a.yes', {stop: stopTxt, pot: mon(p, R.early.pot[H], H), r: p.retire, L}), describe(R.early)]); }
    else { A = 'fail'; pill('pA', 'keep', 'p.keep'); $('aA').textContent = join([t('a.no', {stop: stopTxt, pot: mon(p, R.early.pot[H], H), r: p.retire, need: monNeed(p, R.need, H)}), describe(R.early)]); }

    let B = 'na';
    if (A !== 'pass'){ pill('pB', null, 'p.notYet'); $('aB').textContent = t('b.wait'); }
    else {
      const lowV = {a: pctG(p.growth - 0.02), b: pctG(p.growthR - 0.02), c: pctG(p.growth), d: pctG(p.growthR)};
      if (ok(R.qLow, R.lowEarly, nL)){ B = 'pass'; pill('pB', 'spend', 'p.spend'); $('aB').textContent = t('b.yes', lowV); }
      else { B = 'fail'; pill('pB', 'keep', 'p.keep'); $('aB').textContent = t('b.no', Object.assign({pot: mon(p, R.lowEarly.pot[H], H), r: p.retire, desc: describe(R.lowEarly)}, lowV)); }
    }
    if (!applies){ pill('pC', null, '–'); $('aC').textContent = ''; }
    else { pill('pC', null, 'p.info'); $('aC').textContent = t('c.cost', {A: ageText(m1, p), x: mo, d: dur(H - m1), r: p.retire, m: mon(p, annuity(D1, q.rB, nL), H), L, lump: mon(p, D1, H)}); }
    let lvl = null;
    if (x <= 0){ pill('pD', null, '–'); $('aD').textContent = ''; }
    else if (p.pay <= 0){ pill('pD', null, 'p.addPay'); $('aD').textContent = t('d.addPay'); }
    else {
      const sh = x / p.pay, v = {x: mo, p: pct(sh)};
      if (sh >= 0.15){ lvl = 'big'; pill('pD', 'spend', 'p.spend'); $('aD').textContent = t('d.big', v); }
      else if (sh >= 0.05){ lvl = 'mid'; pill('pD', null, 'p.either'); $('aD').textContent = t('d.mid', v); }
      else { lvl = 'small'; pill('pD', 'keep', 'p.keep'); $('aD').textContent = t('d.small', v); }
    }
    const ans = ui.answers;
    const yn = (pid, aid, val, yesKind, yesPill, yesTxt, noKind, noPill, noTxt) => {
      if (val === 'yes'){ pill(pid, yesKind, yesPill); $(aid).textContent = t(yesTxt); }
      else if (val === 'no'){ pill(pid, noKind, noPill); $(aid).textContent = t(noTxt); }
      else { pill(pid, null, '–'); $(aid).textContent = ''; }
    };
    yn('pE', 'aE', ans.match, 'keep', 'p.keep', 'e.yes', null, 'p.either', 'e.no');
    yn('pF', 'aF', ans.cash, null, 'p.either', 'f.yes', 'save', 'p.save', 'f.no');
    $('qG').textContent = t('q.g', {r: pctG(p.growth)});
    yn('pG', 'aG', ans.debt, 'debt', 'p.debt', 'g.yes', null, 'p.either', 'g.no');
    yn('pH', 'aH', ans.life, 'spend', 'p.spend', 'h.yes', 'keep', 'p.keep', 'h.no');
    document.querySelectorAll('.yn').forEach(g => g.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(ans[g.dataset.key] === b.dataset.v))));

    let v = 'can', dc = 'var(--s1)', extra = '';
    if (!applies){ v = 'na'; dc = 'var(--muted)'; }
    else if (A === 'na'){ v = 'add'; dc = 'var(--muted)'; }
    else if (A === 'fail'){ v = 'keep'; dc = 'var(--keep-soft)'; if (ans.debt === 'yes') extra = t('v.keep.debt'); }
    else if (ans.debt === 'yes'){ v = 'debt'; dc = 'var(--s2)'; }
    else if (ans.cash === 'no'){ v = 'cash'; dc = 'var(--coast)'; }
    else if (B === 'fail'){ v = 'split'; dc = 'var(--s3)'; }
    else if (ans.match === 'yes'){ v = 'match'; dc = 'var(--s3)'; }
    else if (ans.life === 'yes' || lvl === 'big'){ v = 'spend'; dc = 'var(--s1)'; }
    else if (ans.life === 'no' && lvl === 'small'){ v = 'either'; dc = 'var(--stop)'; }
    $('dHead').textContent = t('v.' + v + '.h');
    $('dText').textContent = v === 'na' ? t(x <= 0 ? 'a.nothing' : 'v.na.s1') : (t('v.' + v + '.t', {L, x: mo}) + (extra ? ' ' + extra.trim() : ''));
    $('decision').style.setProperty('--dc', dc);
  }

  function renderMethod(p, R){
    const x = xTotal(p);
    $('mInfl').textContent = (p.infl > 0 && x > 0 && p.raise <= 0) ? t('m.infl', {x: money(x), y: money(x / Math.pow(1 + p.infl, 10))}) : (p.infl === 0 ? t('m.zero') : '');
  }


  /* ---------- adventurer symbols (see js/icons.js) ---------- */
  const ICONS = window.MMA.icons;
  // level 0, The Labourer, is only for people who never retire (ticked “I’ll retire when I die”)
  const RANKS = [{r: 0, h: 0, k: 'labour'},
    // Your future (r, 1–4) sets the band and money today (h, 1–7) the place in it, so a bad future never ranks high.
    // Where bands meet, serious trouble today (h 1–3) sits below the band underneath's healthy places (h 6–7),
    // and lighter trouble (h 4–5) above them. Moving up either ladder always raises the level.
    {r: 1, h: 1, k: 'wanderer'}, {r: 1, h: 2, k: 'smith'}, {r: 1, h: 3, k: 'miner'}, {r: 1, h: 4, k: 'rat'}, {r: 1, h: 5, k: 'innkeeper'}, {r: 1, h: 6, k: 'bard'}, {r: 1, h: 7, k: 'lord'},
    {r: 2, h: 1, k: 'pirate'}, {r: 2, h: 2, k: 'hedge'}, {r: 2, h: 3, k: 'mercenary'}, {r: 2, h: 4, k: 'squire'}, {r: 2, h: 5, k: 'merchant'},
    {r: 3, h: 1, k: 'prince'}, {r: 3, h: 2, k: 'pilgrim'}, {r: 3, h: 3, k: 'alchemist'},
    {r: 2, h: 6, k: 'ranger'}, {r: 2, h: 7, k: 'knight'},
    {r: 3, h: 4, k: 'druid'}, {r: 3, h: 5, k: 'sage'},
    {r: 4, h: 1, k: 'dragon'}, {r: 4, h: 2, k: 'sorcerer'}, {r: 4, h: 3, k: 'monk'},
    {r: 3, h: 6, k: 'priest'}, {r: 3, h: 7, k: 'king'},
    {r: 4, h: 4, k: 'steward'}, {r: 4, h: 5, k: 'general'}, {r: 4, h: 6, k: 'archmage'}, {r: 4, h: 7, k: 'emperor'},
    // the last level sits above The Emperor and is never reached through the two ladders alone, see renderAdventurer()
    {r: 4, h: 7, k: 'god'}];
  const GOD = RANKS.length - 1, TOP = RANKS.length - 1, LABOUR = 0, HL = 7;
  const rankOf = (r, h) => RANKS.findIndex(x => x && x.r === r && x.h === h);
  const EMPEROR = rankOf(4, HL);
  // icon backgrounds follow the level number, seven levels to a colour
  const TH = window.MMA.theme || {};
  const TIER_BG = TH.tiers || ['#EFE6D8', '#F7DFCB', '#D3EEDC', '#F6E6B4'], GOD_BG = TH.godBg || '#EAE2FA';
  const tierBg = n => n === GOD ? GOD_BG : n === LABOUR ? (TH.labourBg || '#EDE3D3') : TIER_BG[Math.min(3, Math.floor((n - 1) / HL))];
  let ITEMS = [], lastQuest;
  function steps(n, total){ let h = ''; for (let i = 1; i <= total; i++) h += '<span' + (i <= n ? ' class="on"' : '') + '></span>'; return h; }
  // how serious a Needs attention row is: 3 urgent, 2 important, 1 minor. Rows not listed are important;
  // the emergency cash, repayments, interest and money-left rows set their own weight in renderSummary()
  const SEV = {Health: 3, Rate: 1, Fit: 1, CarIns: 1, CarNeed: 1, Will: 1};
  // the order to fix things in, within the same weight
  const PRIO = ['Left', 'Cash', 'Exp', 'Job', 'HomePay', 'CarPay', 'KidCost', 'Health', 'Life', 'Fit', 'CarNeed', 'Other', 'Debt', 'Rate', 'BigPay', 'School', 'HomeIns', 'Income', 'CarIns', 'Will', 'Critical', 'Accident', 'House', 'Car', 'Sp'];
  // expensive debt goes before a bigger emergency fund (under a month of cash is already the heavier problem)
  const prio = k => k === 'Exp' ? PRIO.indexOf('Cash') - 0.5 : (PRIO.indexOf(k) + 99) % 99;
  const byPrio = arr => arr.slice().sort((a, b) => (b.sev || 0) - (a.sev || 0) || prio(a.key) - prio(b.key));
  // the problems by weight. A big home or car loan also pushes up the total repayments,
  // so when the repayments row needs attention too, the loans count with it, once
  function weights(items){
    const debtBad = items.some(i => i.key === 'Debt' && i.st === 'bad'), w = {3: [], 2: [], 1: []};
    items.forEach(i => { if (i.st === 'bad' && !(debtBad && (i.key === 'HomePay' || i.key === 'CarPay'))) w[i.sev || 2].push(i); });
    [3, 2, 1].forEach(k => { w[k] = byPrio(w[k]); });
    return w;
  }
  // the money-today ladder, 1 to 7. gap: take-home pay less spending and debt repayments, before investing
  function healthStep(gap, items){
    if (gap < 0) return 1;
    const w = weights(items), okN = items.filter(i => i.st === 'ok').length, goodN = items.filter(i => i.st === 'good').length;
    return w[3].length ? 2 : (w[2].length >= 2 ? 3 : (w[2].length ? 4 : (w[1].length ? 5 : (okN > goodN ? 6 : 7))));
  }
  // what it takes to climb from step cur to step h: spend less than you take home, then fix by weight, then turn Okay into Healthy
  function healthUp(cur, h, gap, X){
    const parts = [];
    let its = ITEMS;
    if (cur === 1){
      parts.push(t('rk.hLeft', {x: money(Math.max(0, -gap))}));
      // with the spending fixed, what you invest can still leave the month short: an important problem
      its = ITEMS.map(i => i.key === 'Left' ? {key: 'Left', st: X > 0 ? 'bad' : 'ok', sev: 2} : i);
    }
    const w = weights(its), names = list => { const q = k => { const row = $('rw' + k); return row ? row.querySelector('.q').textContent : k; };
      const shown = list.slice(0, 3).map(i => q(i.key)).join(t('lv.sep')); return list.length > 3 ? shown + t('lv.more', {n: list.length - 3}) : shown; };
    const fix = (k, list) => { if (list.length) parts.push(t('rk.hFix.' + k, {n: list.length, items: names(list)})); };
    if (h >= 3) fix(3, w[3]);
    if (h === 4 && w[2].length > 1) fix(2, w[2].slice(0, w[2].length - 1));
    if (h >= 5) fix(2, w[2]);
    if (h >= 6) fix(1, w[1]);
    if (h === 7){
      // a fixed problem may only reach Okay, so count it there
      const bad = its.filter(i => i.st === 'bad').length, okN = its.filter(i => i.st === 'ok').length, goodN = its.filter(i => i.st === 'good').length;
      const k = Math.max(0, Math.ceil((okN + bad - goodN) / 2));
      if (k > 0) parts.push(t('rk.hOk', {k}));
    }
    // Thai joins clauses with no space, so give a closing bracket room before the next word
    return parts.length ? parts.join(t('rk.then')).replace(/\)(?=[^\s,.])/g, ') ') : t('rk.same');
  }
  function renderAdventurer(p, R, c){
    const q = R.q, nL = R.nL, L = R.L;
    let rl = null, hl = null;
    // Level 0 is only for working for life with nothing at all put by for the day it isn't possible
    const labour = p.keeps && !p.noRetire && p.start + p.pStart <= 0 && xTotal(p) <= 0 && !!lastMC && futState(p, lastMC) === 'a0';
    if (labour) rl = 0;
    else if (c.goal){
      if (lastMC) rl = rlOf(p, futState(p, lastMC), lastMC);
    }
    if (c.I !== null && c.S !== null) hl = healthStep(c.gap, ITEMS);
    // no adventurer until every question is answered
    let n = null;
    if (hl && !c.missing.length) n = p.noRetire ? null : labour ? LABOUR : (rl ? rankOf(rl, hl) : null);
    if (n === EMPEROR && c.perfect && R.god && R.god.ok) n = GOD;
    $('rpgRetName').textContent = labour ? t('lr.never') : (rl ? rlName(p, rl) : '–');
    $('rpgRetSteps').innerHTML = steps(rl || 0, 4);
    $('rpgHealthName').textContent = hl ? t('lh.' + hl) : '–';
    $('rpgHealthSteps').innerHTML = steps(hl || 0, HL);
    const icon = $('rpgIcon');
    if (n === null){
      icon.innerHTML = ICONS.unknown; icon.style.setProperty('--tierbg', '#F3EEE2');
      $('rpgLvl').textContent = '';
      $('rpgName').textContent = t('adv.unknown');
      lastRank = null;
      const need = [];
      if (p.noRetire) need.push(t('adv.needLast')); else if (!c.goal) need.push(t('adv.needRet'));
      if (hl === null) need.push(t('adv.needToday'));
      if (!need.length && c.missing.length){
        const row = $('rw' + c.missing[0]);
        // checklist rows name the question; money rows already say what to add
        need.push(row.querySelector('.ans') ? t('adv.needAll', {n: c.missing.length, item: row.querySelector('.q').textContent}) : row.querySelector('.a').textContent);
      }
      if (!need.length) need.push(t('adv.wait'));
      $('rpgDesc').textContent = join(need);
      $('rpgQuests').innerHTML = '';
      $('rpgNextH').hidden = true;
    } else {
      const rk = RANKS[n];
      icon.innerHTML = ICONS[rk.k]; icon.style.setProperty('--tierbg', tierBg(n));
      $('rpgLvl').textContent = t('lvl', {n});
      $('rpgName').textContent = t('rk.' + rk.k);
      lastRank = {n, name: t('rk.' + rk.k)};
      $('rpgDesc').textContent = t('rk.' + rk.k + '.d');
      const quests = [];
      const qOf = it => { const el = $('rw' + it.key); return el ? el.querySelector('.q').textContent : ''; };
      if (n === LABOUR) quests.push({label: t('quest.ret'), to: RANKS[rankOf(1, hl)], text: t('quest.retNever')});
      else if (n === GOD) quests.push({label: t('quest.final'), top: true, god: true, text: t('quest.godTop')});
      else if (n === EMPEROR){
        // the final quest: everything healthy, and a pot that never shrinks even at 5 times the spending
        const parts = [];
        if (!c.perfect){
          const it = ITEMS.find(i => i.st === 'ok' || i.st === 'bad');
          if (it) parts.push(t('quest.godH', {item: qOf(it)}));
        }
        if (!(R.god && R.god.ok)){
          const x = R.god && R.god.q ? godPay(R.god) : null;
          parts.push(x === null ? t('quest.godRImp', {k: GOD_X}) : t('quest.godR', {k: GOD_X, s: money(R.god.spend), x: money(x), now: money(p.X)}));
        }
        quests.push({label: t('quest.final'), to: RANKS[GOD], text: join(parts)});
      }
      else {
        // retirement quest
        if (rl === 4) quests.push({label: t('quest.ret'), top: true, text: t('quest.retTop')});
        else {
          const to = RANKS[rankOf(lastQuest ? Math.max(rl + 1, rungOf(lastQuest.a)) : rl + 1, hl)];
          let text;
          const x = lastQuest ? lastQuest.X : null, far = p.stopped || x === null || (c.left !== null && x - p.X > Math.max(0, c.left));
          if (!lastQuest) text = t('busy');
          else if (c.waits) text = t('l.fit.wait');
          else if (far) text = t(p.stopped ? 'quest.retS' : (p.retire - p.age >= 10 ? 'quest.far' : 'quest.farS'), {a: lastQuest.a});
          else if (x <= p.X) text = t('quest.retClose');
          else text = join([t('quest.ret1', {x: money(x), now: money(p.X), a: lastQuest.a}), overPay(p, x)]);
          quests.push({label: t('quest.ret'), to, text, go: 'ways'});
        }
        // health quest
        if (hl === HL) quests.push({label: t('quest.health'), top: true, text: t('quest.hTop')});
        else {
          const to = RANKS[rankOf(rl, hl + 1)];
          let text, fixKey = '';
          if (hl === 1) text = t('quest.h1', {x: money(-c.gap)});
          else if (hl <= 5){
            // the heaviest problem that holds this step down
            const w = weights(ITEMS), b = (hl === 2 ? w[3] : (hl === 5 ? w[1] : w[2]))[0], one = w[3].length + w[2].length + w[1].length === 1;
            fixKey = b ? b.key : '';
            text = b ? t(one ? 'quest.hOne' : 'quest.hFix', {item: qOf(b)}) : '';
          }
          else { const o = ITEMS.find(i => i.st === 'ok'); text = o ? t('quest.hOk', {item: qOf(o)}) : ''; fixKey = o ? o.key : ''; }
          quests.push({label: t('quest.health'), to, text, go: hl === 1 ? 'Left' : (fixKey || '')});
        }
      }
      // when money today is in crisis, at risk or struggling, sort today out first, as the rank description says
      if (hl !== null && (hl <= 3 || c.waits) && quests.length === 2 && quests[1].label === t('quest.health')) quests.reverse();
      $('rpgNextH').hidden = false;
      $('rpgQuests').innerHTML = quests.map(qq => '<div class="quest"><div class="qicon" style="background:' + (qq.to ? tierBg(RANKS.indexOf(qq.to)) : (qq.god ? GOD_BG : TIER_BG[3])) + '">' +
        (qq.to ? ICONS[qq.to.k] : (qq.god ? ICONS.god : ICONS.emperor)) + '</div><div><p class="qt">' + esc(qq.label) + '</p>' +
        (qq.to ? '<p class="qn">' + esc(t('quest.to', {name: t('rk.' + qq.to.k)})) + '</p>' : '') + '<p class="qa">' + esc(qq.text) + '</p>' + (qq.go ? '<button type="button" class="btn2" data-fix="' + qq.go + '">' + esc(t(qq.go === 'ways' ? 'q.try' : 'q.fix')) + '</button>' : '') + '</div></div>').join('');
    }
    rkCtx = {p, L: R.L, rl, hl, n, dyn: rl === 4 && !!(R.god && R.god.ok), left: c.left, gap: c.gap, missing: c.missing.length, key: JSON.stringify(readRaw()) + '|' + R.L + '|' + rl + '|' + hl};
    if (!rkCache || rkCache.key !== rkCtx.key) rkCache = {key: rkCtx.key, done: {}};
    $('rankGrid').innerHTML = RANKS.map((rk, i) => '<button type="button" class="rk' + (i === n ? ' me' : '') + (i === GOD ? ' god' : '') + '" data-n="' + i + '" aria-pressed="' + (i === rankSel) + '"><span class="ri" style="background:' + tierBg(i) + '">' + ICONS[rk.k] +
      '</span><span class="rl">' + esc(t('adv.lv', {n: i})) + '</span><span class="rn">' + esc(t('rk.' + rk.k)) + '</span>' + (i === n ? '<span class="you">' + esc(t('adv.you')) + '</span>' : '') + '</button>').join('');
    renderRankInfo();
    updateSocial();
    return {hl, n, rl};
  }
  // tap any adventurer in the grid to read about it, and see what it would take to become it, up or down
  let rankSel = null, rkCtx = null, rkCache = null;
  const futOfRl = (p, r) => r === 1 ? 'a0' : 'a' + ageOfRl(p, r);
  // Retirement ladder down to step r: the smallest single change that loses step r+1 (invest less, retire earlier, spend more)
  function waysDown(p, L, r){
    const above = pp => reaches(pp, futOfRl(p, r + 1)), here = pp => r === 1 || reaches(pp, futOfRl(p, r));
    let x = null, a = null, y = null;
    const withX = X => vary(p, {X});
    if (!above(withX(0))){
      let lo = 0, hi = p.X;
      for (let k = 0; k < 10 && hi - lo > 10; k++){ const mid = (lo + hi) / 2; if (above(withX(mid))) hi = mid; else lo = mid; }
      const v = Math.floor(lo / 10) * 10;
      if (here(withX(v))) x = v;
    }
    const atAge = ra => vary(p, {retire: ra});
    if (!p.stopped && p.retire - 1 > p.age && !above(atAge(p.age + 1))){
      let lo = p.age + 1, hi = p.retire;
      while (hi - lo > 1){ const mid = (lo + hi) >> 1; if (above(atAge(mid))) hi = mid; else lo = mid; }
      if (here(atAge(lo))) a = lo;
    }
    const scaled = f => vary(p, {spend: p.spend * f});
    if (p.spend > 0){
      let lo = 1, hi = 2;
      while (above(scaled(hi)) && hi < 20) hi *= 2;
      if (!above(scaled(hi))){
        for (let k = 0; k < 8; k++){ const mid = (lo + hi) / 2; if (above(scaled(mid))) lo = mid; else hi = mid; }
        const v = Math.ceil(p.spend * hi / 10) * 10;
        if (here(scaled(hi))) y = v;
      }
    }
    return {x, a, y};
  }
  // the money-today part of a path: up means what to fix, down means what it would look like
  function healthPath(h){
    const c = rkCtx;
    if (h === c.hl) return t('rk.same');
    if (h < c.hl) return t('rk.hDown', {cond: t('rk.hd.' + h)});
    return healthUp(c.hl, h, c.gap, xTotal(c.p));
  }
  const waysText = (w, down) => {
    const pp = rkCtx.p, ways = [];
    if (w.x !== null && !(!down && cantPay(pp, w.x))) ways.push(down ? (w.x <= 0 ? t('dn.x0') : t('dn.x', {x: money(w.x)})) : t('how.x', {x: money(w.x)}));
    if (w.a !== null) ways.push(t(pp.keeps ? 'how.aK' : 'how.a', {a: w.a}));
    if (w.y !== null) ways.push(t('how.y', {y: money(w.y)}));
    return ways.length ? ways.join(t('lv.howOr')) : t(down ? 'rk.downNone' : 'rk.mix');
  };
  // the retirement part: worked out on tap (it runs the market test), then the card is drawn again
  function retPath(n){
    const c = rkCtx, god = n === GOD, r = god ? 4 : RANKS[n].r;
    if (god ? c.dyn : r === c.rl) return t('rk.same');
    const key = god ? 'god' : 'r' + r;
    if (!rkCache.done[key]){
      if (!rkCache.busy){
        rkCache.busy = true;
        const mine = rkCache;
        setTimeout(() => {
          if (rkCache !== mine) return;
          mine.done[key] = god ? waysTo(c.p, c.L, 'dyn') : (r > c.rl ? waysTo(c.p, c.L, futOfRl(c.p, r)) : waysDown(c.p, c.L, r));
          mine.busy = false;
          renderRankInfo();
        }, 30);
      }
      return t('busy');
    }
    return waysText(rkCache.done[key], !god && r < c.rl);
  }
  function rankPath(n){
    const c = rkCtx;
    if (!c || c.n === null) return '<p>' + esc(t('rk.howWait')) + '</p>';
    if (n === c.n) return '<p>' + esc(t('rk.howHere')) + '</p>';
    if (n === LABOUR) return '<p>' + esc(t('rk.howLabour')) + '</p>';
    if (c.n === LABOUR) return '<p>' + esc(t('rk.howUntick')) + '</p>';
    const god = n === GOD, rk = RANKS[n];
    const retLine = t('rk.line', {label: t('adv.ret'), lvl: god ? t('fut.dyn.h') : rlName(c.p, rk.r), text: retPath(n)});
    const hl = god ? (ITEMS.every(i => i.st === 'good' || i.st === 'na') ? t('rk.same') : t('rk.hAll', {n: ITEMS.filter(i => i.st === 'ok' || i.st === 'bad').length}))
      : healthPath(rk.h);
    const hLine = t('rk.line', {label: t('adv.health'), lvl: god ? t('today.gold.h') : t('lh.' + rk.h), text: hl});
    return '<p>' + esc(retLine) + '</p><p>' + esc(hLine) + '</p>';
  }
  function renderRankInfo(){
    const box = $('rankInfo');
    if (rankSel === null){ box.hidden = true; return; }
    const rk = RANKS[rankSel];
    box.hidden = false;
    box.innerHTML = '<div class="ri" style="background:' + tierBg(rankSel) + '">' + ICONS[rk.k] + '</div><div><p class="rl">' + esc(t('lvl', {n: rankSel})) + '</p><p class="rpgname">' + esc(t('rk.' + rk.k)) +
      '</p><p class="rpgdesc">' + esc(t('rk.' + rk.k + '.d')) + '</p><p class="note" style="margin:6px 0 0">' +
      esc(rankSel === GOD ? t('adv.comboGod') : rankSel === LABOUR ? t('adv.comboLabour') : t('adv.combo', {r: rlName(rkCtx ? rkCtx.p : state.p, rk.r), h: t('lh.' + rk.h)})) + '</p>' +
      '<div class="rkhow privrow"><p class="rkhowh">' + esc(t('rk.howH')) + '</p>' + rankPath(rankSel) + '</div></div>';
  }


  /* ---------- save or share the summary as an image ---------- */
  const H2C = 'vendor/html2canvas.min.js';
  let DL = null, lastRank = null;
  function loadScript(src){
    return new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = rej; document.head.appendChild(el); });
  }
  // safe: leave out every money amount, whatever the tick box says (used for sharing)
  // short: a tall image without the Your future table, to fit a phone screen (sharing always uses it).
  // Full: a landscape image, with the adventurer, At a glance and Your future side by side under the title.
  async function buildImage(safe, short){
    if (!window.html2canvas) await loadScript(H2C);
    const bg = css('--bg') || '#FBF6EA';
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;left:-12000px;top:0;width:' + (short ? 720 : 1600) + 'px;padding:24px 28px 28px;background:' + bg + ';';
    const head = document.createElement('div');
    const date = '<p class="note" style="margin:6px 0 0">' + esc(t('pdf.date', {d: new Date().toLocaleDateString(LOCALE, {day: 'numeric', month: 'long', year: 'numeric'})})) + '</p>';
    if (short) head.innerHTML = '<div class="hero">' + document.querySelector('.hero').innerHTML + '</div>' + date + '<p class="heads" style="margin:10px 0 0">' + esc(t('heads')) + '</p>';
    else {
      head.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:40px;align-items:center;';
      head.innerHTML = '<div><div class="hero">' + document.querySelector('.hero').innerHTML + '</div>' + date + '</div><p class="heads" style="margin:0;max-width:none">' + esc(t('heads')) + '</p>';
    }
    wrap.appendChild(head);
    const cols = short ? null : document.createElement('div');
    if (cols){ cols.style.cssText = 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;align-items:start;margin-top:20px;'; wrap.appendChild(cols); }
    [$('rpg'), $('scFuture').closest('section'), short ? null : $('smFuture').closest('section')].filter(Boolean).forEach(el => {
      const c = el.cloneNode(true);
      c.querySelectorAll('details, button').forEach(n => n.remove());
      // keep it shareable: no amounts you'd need to level up
      c.querySelectorAll('.quest').forEach(qq => { if (qq.querySelector('.qn')){ const a = qq.querySelector('.qa'); if (a) a.remove(); } });
      c.querySelectorAll('.privrow').forEach(n => n.remove());
      if (safe || ui.hideAmts) c.querySelectorAll('.amtrow, .allranks').forEach(n => n.remove());
      c.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
      c.removeAttribute('id');
      if (cols){
        // in a column the two At a glance cards sit one above the other, and the Your future table gets a card of its own
        c.style.marginTop = '0';
        c.querySelectorAll('.sumcards').forEach(n => { n.style.gridTemplateColumns = '1fr'; });
        if (c.classList.contains('part')){ c.style.cssText += ';margin-top:0;padding:20px;border:1px solid var(--line);border-radius:26px;background:var(--surface);'; }
        cols.appendChild(c);
      } else { c.style.marginTop = '20px'; wrap.appendChild(c); }
    });
    document.body.appendChild(wrap);
    try {
      const cv = await window.html2canvas(wrap, {scale: 2, backgroundColor: bg, logging: false});
      return await new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('blob')), 'image/png'));
    } finally { wrap.remove(); }
  }
  // inside Money Tracking the app saves and shares files (its built-in browser can't), and links point to the public page
  const IMG_NAME = 'my-money-adventure.png', IMG_SHORT = 'my-money-adventure-short.png';
  // Inside the claude.ai viewer the page can only save files through the `downloads` capability,
  // and the Web Share API is blocked by the frame. Hosted on its own (GitHub Pages, Netlify...),
  // a normal download link and navigator.share both work.
  const IN_CLAUDE = !!(window.claude && typeof window.claude.use === 'function');
  // hosted on its own, the page can be added to the home screen and works offline (see sw.js)
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !IN_CLAUDE && !IN_APP){
    const reg = () => navigator.serviceWorker.register('sw.js').catch(() => {});
    if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
  }
  // imgCache follows the tick box (Save as image); imgSafe is short and never shows money amounts (Share and the social buttons)
  let imgCache = null, imgSafe = null, imgTimer = null;
  // navigator.share needs a fresh tap, so the images are built ahead of time while the Summary is open.
  function scheduleImage(){
    imgCache = imgSafe = null;
    clearTimeout(imgTimer);
    if ($('pageQ').hidden) return;
    imgTimer = setTimeout(() => {
      buildImage(true, true).then(b => { imgSafe = b; return buildImage(ui.hideAmts, false).then(b2 => { imgCache = b2; }); }).catch(() => {});
    }, 1500);
  }
  async function withBusy(fn){
    const msg = $('pdfMsg'), btns = [$('imgBtn'), $('imgShortBtn'), $('shareBtn')];
    btns.forEach(b => b.disabled = true); msg.textContent = t('img.making');
    try { await fn(); }
    catch (e){ msg.textContent = (e && (e.code === 'declined' || e.code === 'rate_limited' || e.name === 'AbortError')) ? '' : t('img.fail'); }
    finally { btns.forEach(b => b.disabled = false); }
  }
  async function saveBlob(blob, name){
    name = name || IMG_SHORT;
    if (HOST){ await HOST.saveFile(blob, name); return; }
    if (DL){ await DL.save({filename: name, data: blob}); return; }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function saveImage(){
    return withBusy(async () => { await saveBlob(imgCache || await buildImage(false), IMG_NAME); $('pdfMsg').textContent = ''; });
  }
  // the short image follows the tick box too; with amounts hidden it's the same as the shared one
  function saveShort(){
    return withBusy(async () => { await saveBlob(ui.hideAmts && imgSafe ? imgSafe : await buildImage(ui.hideAmts, true)); $('pdfMsg').textContent = ''; });
  }
  const shareText = () => lastRank ? t('share.text', {n: lastRank.n, name: lastRank.name}) : t('title');
  const pageUrl = () => HOST || IN_APP ? PUBLIC_URL : /^https?:$/.test(location.protocol) ? location.href.split('#')[0] : '';
  // Opens the phone's share menu with the money-free image, the caption and a link. Must run straight from the tap.
  // Returns true if the menu opened.
  function shareSafe(){
    if (HOST && imgSafe){
      HOST.shareFile(imgSafe, IMG_SHORT, shareText() + ' ' + pageUrl()).then(() => { $('pdfMsg').textContent = ''; }).catch(() => {});
      return true;
    }
    if (!imgSafe || !navigator.canShare) return false;
    const file = new File([imgSafe], IMG_SHORT, {type: 'image/png'}), url = pageUrl();
    if (!navigator.canShare({files: [file]})) return false;
    const data = {files: [file], title: t('title'), text: url ? shareText() + ' ' + url : shareText()};
    navigator.share(data).then(() => { $('pdfMsg').textContent = ''; })
      .catch(e => { if (!e || e.name !== 'AbortError') withBusy(async () => { await saveBlob(imgSafe); $('pdfMsg').textContent = t('share.saved'); }); });
    return true;
  }
  function shareImage(){
    if (shareSafe()) return;
    if (imgSafe) return withBusy(async () => { await saveBlob(imgSafe); $('pdfMsg').textContent = t('share.saved'); });
    return withBusy(async () => { imgSafe = await buildImage(true, true); $('pdfMsg').textContent = t('share.ready'); });
  }
  // Social buttons: on a phone they open the share menu with the money-free image and a link; elsewhere they save
  // that image and open the app's post window with the link and caption (no app lets a web page attach an image).
  function socialTap(e){
    const a = e.target.closest('a[data-s]'); if (!a) return;
    if (shareSafe()){ e.preventDefault(); return; }
    if (imgSafe){ saveBlob(imgSafe); $('pdfMsg').textContent = t('social.saved'); }
    else $('pdfMsg').textContent = t('social.noImg');
  }
  const SOCIAL = ['fb', 'x'];
  function updateSocial(){
    const box = $('social'), page = pageUrl();
    box.hidden = IN_CLAUDE || !page;
    if (box.hidden) return;
    const text = shareText(), e = encodeURIComponent;
    const href = {x: 'https://x.com/intent/tweet?text=' + e(text) + '&url=' + e(page), fb: 'https://www.facebook.com/sharer/sharer.php?u=' + e(page)};
    box.querySelectorAll('a[data-s]').forEach(a => { a.href = href[a.dataset.s]; a.style.order = SOCIAL.indexOf(a.dataset.s); });
  }
  function showShareBar(){
    const canShare = !!HOST || !!(navigator.share && navigator.canShare);
    $('imgBtn').hidden = $('imgShortBtn').hidden = IN_CLAUDE ? !DL : false;
    $('shareBtn').hidden = IN_CLAUDE ? true : !canShare;
    $('pdfBar').hidden = $('imgBtn').hidden && $('shareBtn').hidden;
  }

  /* ---------- summary page ---------- */
  let lastChance = null, lastMC = null, nextHelp = null;
  const ST_COL = {dyn: 'var(--dyn)', gold: 'var(--gold)', good: 'var(--keep-soft)', ok: 'var(--s1)', bad: 'var(--s2)',
    ever: 'var(--gold)', a100: 'var(--keep-soft)', a90: 'var(--keep-soft)', a80: 'var(--s1)', a70: 'var(--s1)', a0: 'var(--s1)',
    h7: 'var(--keep-soft)', h6: 'var(--s1)', h5: 'var(--s1)', h4: 'var(--s2)', h3: 'var(--s2)', h2: 'var(--s2)', h1: 'var(--s2)'};
  // "See all levels" under each At a glance card: every level, best first, with where you are and how far from the top
  // Your future climbs by age: 70, 80, 90, 100, never runs out, and the God Emperor's money test at the top
  // Your money today uses the same seven steps as the adventurer's money-today ladder
  const LEVELS = {fut: ['dyn', 'ever', 'a100', 'a90', 'a80', 'a70', 'a0'], today: ['h7', 'h6', 'h5', 'h4', 'h3', 'h2', 'h1']};
  // steps before you stop work don't count for you
  const futLevels = p => LEVELS.fut.filter(x => !/^a[1-9]/.test(x) || stepsOf(p).includes(ageOfState(x)));
  // how: optional {level: text} for the levels above yours (the what-it-takes lines)
  function renderLevels(id, head, desc, cur, vars, howFor){
    const ALL = LEVELS[head], LV = head === 'fut' && state ? futLevels(state.p) : ALL, pos = LV.indexOf(cur);
    $(id).innerHTML = LV.map((st, i) => '<li' + (st === cur ? ' class="here"' : '') + '><span class="lvdot" style="background:' + ST_COL[st] + '"></span><div><p class="lvname">' +
      esc(t(head === 'today' ? 'lh.' + st.slice(1) : head + '.' + st + '.h')) + (st === cur ? '<span class="lvhere">' + esc(t('lv.here')) + '</span>' : '') + '</p><p class="lvdesc">' + esc(t(desc + (ALL.length - ALL.indexOf(st)), vars)) + '</p>' +
      // a kind word under Rock solid: from here, money isn't the thing to worry about
      (head === 'fut' && st === 'ever' ? '<p class="lvnote">' + esc(t('lv.f4.note')) + '</p>' : '') +
      (howFor && pos > 0 && i < pos ? '<p class="lvhow privrow" data-lv="' + st + '">' + esc(howFor(st)) + '</p>' : '') + '</div></li>').join('');
    $(id + 'Foot').textContent = pos < 0 ? '' : (pos === 0 ? t('lv.top') : t(pos === 1 ? 'lv.step1' : 'lv.steps', {n: pos}));
  }
  function stPill(id, st, tag){
    const el = $(id);
    el.innerHTML = esc(t('st.' + st)) + (tag ? '<span class="sevtag">' + esc(t(tag)) + '</span>' : '');
    el.className = 'pill' + (ST_COL[st] ? '' : ' neutral') + (tag === 'sev.3' ? ' urgent' : '');
    el.style.setProperty('--pc', ST_COL[st] || 'transparent');
  }
  // sev: how serious a Needs attention row is (see SEV), when the row sets its own
  function setCheck(key, st, text, show, sev){
    const w = st === 'bad' ? (sev || SEV[key] || 2) : 0;
    if (show !== false) ITEMS.push({key, st, sev: w});
    $('rw' + key).hidden = show === false;
    stPill('pt' + key, st, w ? 'sev.' + w : ''); $('at' + key).textContent = text;
    return st;
  }
  // the next age step and what adding each month it takes; null once 100 is likely
  function fitFor(p, st){
    const a = stepsOf(p).find(x => st.n[x] / window.MMA.sim.PATHS < PASS);
    return a ? {a, X: amountFor(p, PASS, a)} : null;
  }
  function renderSummary(p, R){
    const raw = readRaw(), q = R.q, H = q.H, L = R.L, nL = R.nL, end = H + nL;
    const g = (k) => { const s = String(raw[k] || '').replace(/[^0-9.\-]/g, ''); if (s === '' || s === '-' || s === '.') return null; const v = parseFloat(s); return isFinite(v) ? v : null; };
    const sInc = $('sIncome');
    if (document.activeElement !== sInc) sInc.value = $('pay').value;
    $('sIncome').closest('.field').querySelector('label').innerHTML = esc(t(p.two ? 'pay.l2' : 'pay.l1')) + '<span class="hint">' + esc(t('pay.h')) + '</span>';
    const homePay = raw.sHouse === 'mortgage' ? g('sHomePay') : null, carPay = raw.sCar === 'loan' ? g('sCarPay') : null;
    // the home and car loans are part of the debt repayments; if the total typed is smaller, use the two together
    const pays = g('pay') === null ? null : p.pay, I = pays === null ? null : pays + p.incomes.filter(x => x.from <= (x.who === 'partner' ? p.pAge : p.age) && (x.to === null || x.to > p.age)).reduce((a, x) => a + x.amt, 0), S = g('sSpend'), DP = Math.max(g('sDebtPay') || 0, (homePay || 0) + (carPay || 0)), M = g('sMortgage') || 0, CD = g('sCarDebt') || 0, D = Math.max(g('sDebt') || 0, M + CD), rate = g('sRate') || 0, C = g('sCash') || 0;
    const X = xTotal(p), loans = (homePay || 0) + (carPay || 0);
    // say so when the loans add up to more than the total typed, instead of quietly using the bigger figure
    $('debtNote').textContent = g('sDebtPay') && loans > g('sDebtPay') ? t('s.debtPay.low', {a: money(g('sDebtPay')), b: money(loans)}) : '';
    const today = [], nextFit = hasRetirementGoal(p) && !p.noRetire && lastMC && fitFor(p, lastMC);
    ITEMS = [];
    // rows still waiting for an answer: the God Emperor needs every one answered and healthy
    const missing = [];
    const miss = (key, text) => { missing.push(key); setCheck(key, 'na', text); };

    // ---- future ----
    const goal = hasRetirementGoal(p), steadyOk = ok(q, R.keep, nL);
    let fs, fh, ft;
    if (p.noRetire){ fs = 'a0'; fh = t('fut.never.h'); ft = t('fut.never.t'); }
    else if (!goal){ fs = 'na'; fh = t('fut.noGoal.h'); ft = t('fut.noGoal.t'); }
    else if (!lastMC){ fs = 'na'; fh = t('fut.noGoal.h'); ft = ''; }
    else {
      fs = futState(p, lastMC, !!(R.god && R.god.ok));
      const next = stepsOf(p).find(a => lastMC.n[a] / window.MMA.sim.PATHS < PASS), mid = isFinite(lastMC.mid) ? Math.floor(lastMC.mid) : null, c = a => pc(lastMC.n[a] / window.MMA.sim.PATHS);
      fh = fs === 'a0' ? t('fut.a0.now', {a: next || 100}) : t('fut.' + fs + '.h');
      ft = fs === 'dyn' ? t('fut.dyn.t') : fs === 'ever' ? t('fut.ever.t', {c: c('never')}) : next ? join([mid ? t('fut.mid', {a: mid}) : '', t('wk.next', {a: next, c: c(next)})]) : t('fut.a100.t', {c: c('never')});
    }
    $('scFutureH').textContent = fh; $('scFutureT').textContent = ft;
    $('scFuture').style.setProperty('--sc', ST_COL[fs] || 'var(--line)');
    // each row says which kind of market it assumes, so "never runs out" and a low chance don't look like they disagree
    const rainy = !goal ? '–' : (!lastMC ? '…' : (lastMC.bad < L ? t('goneAt', {a: Math.floor(lastMC.bad)}) : t('fl.pastL', {L})));
    const rowsF = [
      [t('fl.steady'), t('fl.aim', {L}), goal ? lastsTxt(R.keep, q) : '–'],
      [t('fl.chance'), t('fl.toAge', {L}), goal ? (lastChance === null ? '…' : pc(lastChance)) : '–'],
      [t('fl.rainy'), t('fl.rainy.s'), rainy],
      [t('potAtRet'), goal ? t('fl.needed', {n: monNeed(p, R.need, H)}) : '', mon(p, R.keep.pot[H], H), 'amtrow'],
      // what to invest is never shared; amounts can be left out of the image
      [t('fl.need'), t('fl.now', {x: money(p.X)}), !goal ? '–' : (R.payL === null ? t('notPossible') : money(R.payL)), 'privrow'],
      [t('fl.coast'), '', !goal ? '–' : (R.coast !== null ? capFirst(ageText(R.coast, p)) : t('fl.notYet'))],
      (goal && X > 0) ? [t('fl.stop'), '', !R.stops ? '…' : (R.m1 !== null ? capFirst(ageText(R.m1, p)) : t('fl.stopNo', {r: p.retire}))] : null,
      R.forever ? null : [t('fl.left', {L}), '', !goal ? '–' : (goneBy(R, R.keep) ? t('goneAt', {a: ageAt(R.keep.out, p)}) : mon(p, R.keep.pot[end], end)), 'amtrow']
    ].filter(Boolean);
    $('smFuture').innerHTML = rowsF.map(([a, b, c, cls]) => '<div class="rrow' + (cls ? ' ' + cls : '') + '"><span>' + esc(a) + (b ? '<span class="kvsub">' + esc(b) + '</span>' : '') + '</span><span>' + esc(c) + '</span></div>').join('');

    // ---- today ----
    // gap: what's left before investing; short there is a crisis, short only because of investing is important
    // living off savings: stopped work, or savings that would cover the shortfall for five years whatever the pay
    const under = I !== null && S !== null ? S + DP - I : 0, own = p.start + p.pStart + C, living = p.stopped || (under > 0 && own >= under * 60);
    const gap = (I !== null && S !== null) ? (living ? Math.max(0, I - S - DP) : I - S - DP) : null, left = gap === null ? null : gap - X;
    // a month that runs short or expensive debt comes before any target for later
    const waits = !living && ((left !== null && left < 0) || (Math.max(0, D - M) > 0 && (rate >= 10 || rate / 100 > p.growth)));
    if (left === null) miss('Left', t('m.left.na'));
    else if (living && I - S - DP < 0) today.push(setCheck('Left', p.stopped && own >= under * 60 ? 'good' : (X > 0 ? 'bad' : 'ok'), t('m.left.living', {x: money(S + DP - I)}), true, 2));
    else if (gap < 0) today.push(setCheck('Left', 'bad', t('m.left.crisis', {x: money(-gap)}), true, 3));
    else if (left < 0) today.push(setCheck('Left', 'bad', t('m.left.inv', {i: money(X), x: money(-left), y: money(Math.floor(gap / 10) * 10)}), true, 2));
    else if (left < 0.05 * I) today.push(setCheck('Left', 'ok', t('m.left.ok', {x: money(left)})));
    else today.push(setCheck('Left', 'good', t('m.left.good', {x: money(left)})));
    if (I === null) { miss('Rate', t('m.na.pay')); miss('Debt', t('m.na.pay')); }
    else if (I <= 0){
      setCheck('Rate', 'na', '', false);
      today.push(setCheck('Debt', DP <= 0 ? 'good' : 'bad', t(DP <= 0 ? 'm.debt.none' : 'm.debt.nopay', {x: money(DP)}), true, 2));
    }
    else {
      const r = X / I;
      if (p.stopped) setCheck('Rate', 'na', '', false);
      // nothing more to save for when 100 is already likely
      else if (nextFit === null) today.push(setCheck('Rate', 'good', t('m.rate.done')));
      else today.push(setCheck('Rate', r >= 0.15 ? 'good' : (X > 0 ? 'ok' : 'bad'), t(waits ? 'm.rate.wait' : 'm.rate.t', {p: pct(r)})));
      if (DP <= 0) today.push(setCheck('Debt', 'good', t('m.debt.none')));
      else { const d = DP / I; today.push(setCheck('Debt', d < 0.25 ? 'good' : (d <= 0.36 ? 'ok' : 'bad'), join([t('m.debt.t', {p: pct(d)}), d > 0.5 ? t('m.debt.u') : '']), true, d > 0.5 ? 3 : 2)); }
    }
    if (S === null || (S + DP) <= 0) miss('Cash', t('m.cash.na'));
    else { const n = C / (S + DP); today.push(setCheck('Cash', n >= 6 ? 'good' : (n >= 3 ? 'ok' : 'bad'), join([t('m.cash.t', {n: Math.round(n * 10) / 10}), n < 1 ? t('m.cash.u') : '']), true, n < 1 ? 3 : 2)); }
    const O = Math.max(0, D - M);
    if (O <= 0){ today.push(setCheck('Other', 'good', t('m.exp.none'))); setCheck('Exp', 'na', '', false); }
    else {
      if (I === null) miss('Other', t('m.na.pay'));
      else if (I <= 0) today.push(setCheck('Other', 'ok', t('m.other.nopay', {x: money(O)})));
      // the car loan has its own check (with the car), so judge the rest: cards and other loans
      else if (CD > 0 && O - CD <= 0) today.push(setCheck('Other', 'good', t('m.other.carOnly', {c: money(CD)})));
      else { const n = (O - CD) / I; today.push(setCheck('Other', n <= 3 ? 'good' : (n <= 12 ? 'ok' : 'bad'), CD > 0 ? t('m.other.tCar', {x: money(O), c: money(CD), n: Math.round(n * 10) / 10}) : t('m.other.t', {x: money(O), n: Math.round(n * 10) / 10}))); }
      // interest above the growth needs attention; at credit-card rates (15% or more) it's urgent
      // debt at 10% or more always counts as dear, however fast someone hopes their savings grow
      const dear = rate >= 10 || rate / 100 > p.growth;
      const cards = Math.max(0, DP - (homePay || 0));
      if (g('sRate') === null) miss('Exp', t('m.exp.ask'));
      else today.push(setCheck('Exp', dear ? 'bad' : 'good', join([t(dear ? (rate / 100 > p.growth ? 'm.exp.bad' : 'm.exp.sure') : 'm.exp.good', {r: pct(rate / 100), g: pctG(p.growth)}), dear && rate >= 15 ? t('m.exp.u') : '', DP > 0 && O * rate / 1200 > cards ? t('m.exp.grow', {a: money(O * rate / 1200), b: money(cards)}) : '']), true, rate >= 15 ? 3 : 2));
    }

    // ---- today vs tomorrow ----
    if (p.noRetire || p.stopped) setCheck('Fit', 'na', '', false);
    else if (!goal) miss('Fit', t('fut.noGoal.t'));
    else if (!nextFit) today.push(setCheck('Fit', 'good', left !== null && left > 0 ? t('l.fit.onSpare', {l: money(left)}) : t('l.fit.on')));
    else if (left === null) miss('Fit', t('l.fit.na'));
    else if (nextFit.X === null) today.push(setCheck('Fit', rlOf(p, fs, lastMC) === 1 ? 'bad' : 'ok', t(waits ? 'l.fit.wait' : 'l.fit.imp', {a: nextFit.a})));
    else { const e = Math.max(0, nextFit.X - p.X); today.push(setCheck('Fit', left >= e ? 'good' : (rlOf(p, fs, lastMC) === 1 ? 'bad' : 'ok'), t(waits ? 'l.fit.wait' : (left >= e ? 'l.fit.yes' : 'l.fit.no'), {e: money(e), l: money(Math.max(0, left)), a: nextFit.a}))); }
    const house = raw.sHouse || '';
    if (p.noRetire) setCheck('Sp', 'na', '', false);
    else if (!(p.spend > 0) || S === null || S <= 0) miss('Sp', t('l.sp.na'));
    else {
      const ratio = p.spend / S, v = {a: money(p.spend), b: money(S)};
      const st = ratio < 0.7 ? 'ok' : 'good';
      today.push(setCheck('Sp', st, join([t(ratio < 0.7 ? 'l.sp.low' : (ratio > 1.1 ? 'l.sp.high' : 'l.sp.good'), v), house === 'rent' ? t('l.sp.rent') : ''])));
    }

    // ---- life checklist ----
    const debtBad = () => ITEMS.some(i => i.key === 'Debt' && i.st === 'bad');
    const SEL = {Job: 'sJob', House: 'sHouse', Car: 'sCar', CarNeed: 'sCarNeed', Deps: 'sDeps', Kids: 'sKids', School: 'sSchool', KidCost: 'sKidCost', Big: 'sBig', BigPay: 'sBigPay', Will: 'sWill', Health: 'sHealth', Life: 'sLife', HomeIns: 'sHomeIns', CarIns: 'sCarIns', Income: 'sIncomeIns', Critical: 'sCritical', Accident: 'sAccident'};
    const ck = (key, val, map, txt) => {
      const el = $(SEL[key]), opt = el && el.selectedIndex > 0 ? el.options[el.selectedIndex] : null;
      $('av' + key).textContent = opt ? opt.textContent : '';
      if (!val || !map[val]){ miss(key, t('ck.na')); return; }
      today.push(setCheck(key, map[val], t(txt ? txt(val) : 'ck.' + key.charAt(0).toLowerCase() + key.slice(1) + '.' + val + '.t')));
    };
    const car = raw.sCar || '';
    // someone who has stopped isn't asked about work
    $('fdJob').hidden = $('fdIncome').hidden = p.stopped;
    if (p.stopped) setCheck('Job', 'na', '', false); else ck('Job', raw.sJob || '', {steady: 'good', unsteady: 'ok', no: 'bad'});
    ck('House', house, {own: 'good', mortgage: 'ok', rent: 'ok', family: 'ok'});
    ck('Car', car, {own: 'good', loan: 'ok', family: 'ok', plan: 'ok', none: 'good'});
    // home and car loans as a share of take-home pay: the basis for keep, refinance, or sell and rent
    $('fdHomePay').hidden = $('rwHomePay').hidden = house !== 'mortgage';
    if (house === 'mortgage'){
      if (homePay === null) miss('HomePay', t('m.home.na'));
      else if (I === null) miss('HomePay', t('m.na.pay'));
      else if (I <= 0) today.push(setCheck('HomePay', 'ok', t('m.debt.nopay', {x: money(homePay)})));
      else {
        const r = homePay / I, st = (r > 0.4 || (left !== null && left < 0 && r > 0.3)) ? 'bad' : (r > 0.3 ? 'ok' : 'good'), withDebt = st === 'bad' && debtBad();
        today.push(setCheck('HomePay', st, join([t('m.home.' + st, {p: pct(r)}), withDebt ? t('m.loan.with') : ''])));
        if (withDebt) stPill('ptHomePay', st, 'sev.with');
      }
    }
    $('fdCarPay').hidden = $('rwCarPay').hidden = car !== 'loan';
    if (car === 'loan'){
      if (carPay === null) miss('CarPay', t('m.car.na'));
      else if (I === null) miss('CarPay', t('m.na.pay'));
      else if (I <= 0) today.push(setCheck('CarPay', 'ok', t('m.debt.nopay', {x: money(carPay)})));
      else {
        const r = carPay / I, st = (r > 0.2 || (left !== null && left < 0 && r > 0.1)) ? 'bad' : (r > 0.1 ? 'ok' : 'good'), withDebt = st === 'bad' && debtBad();
        // what's still owed, and roughly how long at this repayment (car loans here usually quote the balance with interest included)
        today.push(setCheck('CarPay', st, join([t('m.car.' + st, {p: pct(r)}), CD > 0 && carPay > 0 ? t('m.car.left', {x: money(CD), n: Math.ceil(CD / carPay)}) : '', withDebt ? t('m.loan.with') : ''])));
        if (withDebt) stPill('ptCarPay', st, 'sev.with');
      }
    }
    // does the car fit the life? someone can own one they don't need, or need one they don't have
    const hasCar = car === 'own' || car === 'loan';
    const needMap = hasCar ? {yes: 'good', some: 'ok', no: car === 'loan' ? 'bad' : 'ok'} : (car === 'plan' ? {yes: 'good', some: 'ok', no: 'ok'} : {yes: 'ok', some: 'good', no: 'good'});
    ck('CarNeed', raw.sCarNeed || '', needMap, v => hasCar ? (v === 'yes' ? 'ck.carNeed.keep.t' : (v === 'some' ? 'ck.carNeed.some.t' : 'ck.carNeed.sell.t'))
      : (car === 'plan' ? (v === 'yes' ? 'ck.carNeed.buy.t' : 'ck.carNeed.rethink.t') : (v !== 'yes' ? 'ck.carNeed.fine.t' : (car === 'family' ? 'ck.carNeed.family.t' : 'ck.carNeed.buy.t'))));
    ck('Deps', raw.sDeps || '', {yes: 'na', no: 'good'});
    const kids = raw.sKids || '', hasKids = kids === 'yes' || kids === 'plan';
    ck('Kids', kids, {yes: 'na', plan: 'na', no: 'na'});
    if (kids) $('ptKids').textContent = t('p.info');
    $('rwSchool').hidden = $('fdSchool').hidden = $('rwKidCost').hidden = $('fdKidCost').hidden = !hasKids;
    if (hasKids){
      ck('School', raw.sSchool || '', {no: 'good', maybe: 'ok', yes: 'bad'});
      ck('KidCost', raw.sKidCost || '', {yes: 'good', invest: 'ok', life: 'ok', no: 'bad'});
    }
    if (raw.sDeps === 'yes'){ $('ptDeps').textContent = t('p.info'); }
    const big = raw.sBig || '';
    ck('Big', big, {yes: 'na', no: 'good'});
    if (big === 'yes') $('ptBig').textContent = t('p.info');
    $('rwBigPay').hidden = $('fdBigPay').hidden = big !== 'yes';
    if (big === 'yes') ck('BigPay', raw.sBigPay || '', {saved: 'good', part: 'ok', loan: 'bad'});
    // a missing will matters most when someone depends on you
    const needs = raw.sDeps === 'yes';
    ck('Will', raw.sWill || '', {yes: 'good', no: needs ? 'bad' : 'ok'}, v => v === 'no' && needs ? 'ck.will.deps.t' : 'ck.will.' + v + '.t');
    // ---- insurance ----
    ck('Health', raw.sHealth || '', {yes: 'good', public: 'ok', no: 'bad'});
    $('rwLife').hidden = $('fdLife').hidden = raw.sDeps !== 'yes';
    if (raw.sDeps === 'yes') ck('Life', raw.sLife || '', {yes: 'good', no: 'bad'});
    const owns = house === 'own' || house === 'mortgage';
    $('rwHomeIns').hidden = $('fdHomeIns').hidden = !(owns || house === 'rent');
    if (owns) ck('HomeIns', raw.sHomeIns || '', {yes: 'good', contents: 'ok', no: 'bad'},
      v => v === 'yes' ? 'ck.homeIns.yes.t' : (v === 'contents' ? 'ck.homeIns.contentsOwn.t' : 'ck.homeIns.noOwn.t'));
    else if (house === 'rent') ck('HomeIns', raw.sHomeIns || '', {yes: 'good', contents: 'good', no: 'ok'},
      v => v === 'no' ? 'ck.homeIns.noRent.t' : 'ck.homeIns.rent.t');
    $('rwCarIns').hidden = $('fdCarIns').hidden = !(car === 'own' || car === 'loan');
    if (car === 'own' || car === 'loan') ck('CarIns', raw.sCarIns || '', {yes: 'good', no: 'bad'});
    if (p.stopped) setCheck('Income', 'na', '', false); else ck('Income', raw.sIncomeIns || '', {yes: 'good', work: 'good', no: 'ok'}, v => v === 'no' ? 'ck.income.no.t' : 'ck.income.yes.t');
    ck('Critical', raw.sCritical || '', {yes: 'good', no: 'ok'});
    ck('Accident', raw.sAccident || '', {yes: 'good', no: 'ok'});
    // a follow-up question waits, greyed out, until the question it follows is answered
    [['fdSchool', 'sKids'], ['fdKidCost', 'sKids'], ['fdBigPay', 'sBig'], ['fdLife', 'sDeps'], ['fdHomeIns', 'sHouse'], ['fdCarIns', 'sCar'], ['fdCarNeed', 'sCar']].forEach(([fd, parent]) => {
      const f = $(fd), locked = !raw[parent];
      let hint = f.querySelector('.lock');
      if (!hint){ hint = document.createElement('p'); hint.className = 'lock'; f.appendChild(hint); }
      hint.textContent = locked ? t('ck.lock', {q: $(parent).closest('.field').querySelector('label').textContent}) : '';
      f.classList.toggle('locked', locked);
      f.querySelector('select').disabled = locked;
      if (locked) f.hidden = false;
      // answered in a way that doesn't need the follow-up: forget its old answer so it doesn't come back later
      else if (f.hidden) f.querySelector('select').value = '';
    });

    // ---- overall ----
    const cnt = {good: 0, ok: 0, bad: 0};
    today.forEach(s => { if (cnt[s] !== undefined) cnt[s]++; });
    const total = cnt.good + cnt.ok + cnt.bad;
    const hlNow = (total && I !== null && S !== null) ? healthStep(gap, ITEMS) : null, allGood = hlNow === HL && cnt.ok === 0 && !missing.length;
    let th, ts = 'na';
    if (hlNow === null){ th = t('today.na.h'); $('scTodayT').textContent = t('today.na.t'); }
    else {
      ts = 'h' + hlNow;
      th = allGood ? t('today.gold.h') : t('lh.' + hlNow);
      const u = weights(ITEMS)[3].length;
      $('scTodayT').textContent = t('today.t', {g: cnt.good, o: cnt.ok, b: cnt.bad, w: u ? t('today.u', {n: u}) : ''});
    }
    $('scTodayH').textContent = th;
    // what it takes to reach each level above yours: Your future is worked out when its list is opened, Your money today straight away
    const futHow = goal && !p.noRetire && futLevels(p).indexOf(fs) > 0;
    const howKey = futHow ? JSON.stringify(readRaw()) + '|' + R.L + '|' + fs : null;
    if (!futHow) how = null;
    else if (!how || how.key !== howKey) how = {key: howKey, p, L: R.L, fs, done: {}, running: false};
    renderLevels('lvFuture', 'fut', 'lv.f', fs, {f: pct(p.fall)}, futHow ? st => (how.done[st] ? howText(st) : (how.running ? t('busy') : '')) : null);
    $('lvHowNote').textContent = futHow ? t('lv.howNote') : '';
    if (futHow) startHow();
    renderLevels('lvToday', 'today', 'lv.t', ts, null, (hlNow !== null && !missing.length) ? st => healthUp(hlNow, +st.slice(1), gap, X) : null);
    $('scToday').style.setProperty('--sc', allGood ? ST_COL.gold : (ST_COL[ts] || 'var(--line)'));
    $('smCounts').innerHTML = (total && I !== null && S !== null) ? ['good', 'ok', 'bad'].map(k => '<span style="background:' + ST_COL[k] + '">' + esc(t('cnt.' + k, {n: cnt[k]})) + '</span>').join('') : '';
    $('hideAmts').checked = ui.hideAmts;
    const perfect = cnt.good > 0 && cnt.ok === 0 && cnt.bad === 0;
    const adv = renderAdventurer(p, R, {goal, steadyOk, I, S, left, gap, cnt, missing, perfect, waits});
    $('rpgLifeNote').textContent = '';
    // the next step up, worked out in the background, and a kind word for anyone below On track
    let next = '';
    if (nextHelp && (nextHelp.age || nextHelp.spend)){
      const v = {lvl: t('fut.' + nextHelp.target + '.h'), a: nextHelp.age, y: money(nextHelp.spend || 0)};
      next = t(nextHelp.age && nextHelp.spend ? 'nx.both' : (nextHelp.age ? 'nx.age' : 'nx.spend'), v);
    }
    // only worth saying when the plan isn't on track yet; from On track up, the levels are a bonus
    else if (nextHelp && nextHelp.target && fs === 'a0') next = t('nx.hard', {lvl: t('fut.' + nextHelp.target + '.h')});
    // the kind word fits the level: not on track yet gets comfort, close but fragile gets told how close it is
    const cheer = p.noRetire ? t('never.note') : p.keeps ? t('keeps.note') : (goal && p.years > 0 && /^a\d0?$/.test(fs) ? t('cheer.t', {d: dur(p.years * 12)}) : '');
    $('rpgNextNote').textContent = next;
    $('rpgCheerNote').textContent = cheer;
    // what's already going well, before the problems (only when there are problems to balance)
    const GOOD = ['Job', 'Left', 'Cash', 'Exp', 'Debt', 'HomePay', 'Rate', 'Fit', 'Health', 'Life', 'Other', 'Will'];
    const st = k => { const it = ITEMS.find(i => i.key === k); return it ? it.st : null; };
    const goods = GOOD.filter(k => st(k) === 'good' && !(living && k === 'Left') && !(st('Exp') === 'bad' && (k === 'Debt' || k === 'Other'))).slice(0, 2).map(k => t('good.' + k));
    const hasProblems = ITEMS.some(i => i.st === 'ok' || i.st === 'bad');
    $('rpgGood').textContent = goods.length && hasProblems ? t('good.t', {items: goods.join(t('good.and'))}) : '';
    // when several things need attention, point at the few that matter most: the heaviest first
    const wt = weights(ITEMS), all = wt[3].concat(wt[2], wt[1]), bads = all.slice(0, 3).map(i => i.key);
    $('startHere').hidden = all.length < 2;
    $('startList').innerHTML = bads.map(k => { const row = $('rw' + k); return '<li><button type="button" class="linkbtn" data-fix="' + k + '">' + esc(row ? row.querySelector('.q').textContent : k) + '</button></li>'; }).join('');
    return Object.assign({DP, I, S, dear: O > 0 && (rate >= 10 || rate / 100 > p.growth) ? rate : 0, grows: O > 0 && DP > 0 && O * rate / 1200 > Math.max(0, DP - (homePay || 0)), under: p.stopped ? 0 : Math.max(0, under), lowCash: S !== null && S + DP > 0 && C < S + DP, fs, missing, cnt, gap, left, steadyOk}, adv);
  }
  // three tabs: My plan (your numbers and the answer), My details (every question) and Quests (your adventurer)
  const TABS = {plan: ['pagePlan', 'tabPlan'], det: ['pageDet', 'tabDet'], q: ['pageQ', 'tabQ']};
  function applyTab(){
    Object.keys(TABS).forEach(k => { $(TABS[k][0]).hidden = ui.tab !== k; $(TABS[k][1]).setAttribute('aria-selected', String(ui.tab === k)); });
  }
  function showTab(tab){
    const same = ui.tab === tab;
    ui.tab = tab; applyTab(); saveAll(); scheduleImage();
    if (tab === 'q') later();
    if (!same) window.scrollTo(0, 0);
  }

  /* ---------- plans ---------- */
  function loadPlans(){ try { return JSON.parse(localStorage.getItem(PLANS) || '{}') || {}; } catch(e){ return {}; } }
  function savePlan(k){
    const plans = loadPlans();
    plans[k] = readRaw();
    try { localStorage.setItem(PLANS, JSON.stringify(plans)); } catch(e){}
    render();
  }
  function planSummary(raw, withMC){
    const p = parse(raw), L = GOAL, R = compute(p, p.years), q = R.q, H = q.H, goal = hasRetirementGoal(p);
    return {
      a: money(xTotal(p)), b: String(p.retire), c: goal ? money(p.spend) : t('none'),
      d: mon(p, R.keep.pot[H], H), e: goal ? lastsTxt(R.keep, q) : '–',
      f: withMC ? (goal ? pc(market(p).run(p.X).chance) : '–') : '…',
      g: !goal ? '–' : (() => { const v = payToLast(q, R.nL); return v === null ? t('notPossible') : money(v); })()
    };
  }
  function renderPlans(withMC){
    const plans = loadPlans();
    const cols = [plans.A, plans.B, readRaw()];
    cols.forEach((raw, i) => {
      const s = raw ? planSummary(raw, withMC) : null;
      'abcdefg'.split('').forEach(k => $('pl' + i + k).textContent = s ? s[k] : '–');
    });
    $('loadA').disabled = !plans.A; $('loadB').disabled = !plans.B;
  }
  function loadPlan(k){
    const plans = loadPlans(); if (!plans[k]) return;
    writeRaw(plans[k]);
    ui.touched = false; ui.done = true; ui.example = false;
    closeSheet();
    render();
    window.scrollTo({top: 0, behavior: 'smooth'});
  }
  /* ---------- charts ---------- */
  let potChart = null, retChart = null, mcChart = null, payChart = null, stopChart = null;
  function css(n){ return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function colours(){
    return {bg: css('--bg'), ink: css('--ink'), muted: css('--muted'), grid: css('--grid'), line: css('--line'), surface: css('--surface'),
      keep: css('--keep'), keepFill: css('--keep-fill'), stop: css('--stop-ink'), s1: css('--s1-ink'), s2: css('--s2-ink'), s3: css('--s3-ink'), coast: css('--coast-ink')};
  }
  function roundRect(ctx, x, y, w, h, rad){
    ctx.beginPath(); ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad); ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad); ctx.arcTo(x, y, x + w, y, rad); ctx.closePath();
  }
  const markerPlugin = {
    id: 'markers',
    afterDatasetsDraw(chart){
      const mk = chart.$mk; if (!mk) return;
      const {ctx, chartArea: a, scales: {x, y}} = chart;
      ctx.save();
      (mk.hlines || []).forEach(h => {
        if (h.y < y.min || h.y > y.max) return;
        const py = Math.round(y.getPixelForValue(h.y)) + 0.5;
        ctx.strokeStyle = h.color; ctx.lineWidth = 1.25; ctx.setLineDash(h.dash || [5, 4]);
        ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke();
        if (h.label){
          ctx.setLineDash([]);
          ctx.font = '500 11px ' + FONT;
          const tw = ctx.measureText(h.label).width;
          ctx.fillStyle = mk.labelBg; ctx.fillRect(a.left + 2, py - 17, tw + 8, 15);
          ctx.fillStyle = h.color; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
          ctx.fillText(h.label, a.left + 6, py - 3);
        }
      });
      let lastPx = -1e9, lane = 0;
      (mk.vlines || []).slice().sort((p, q) => p.x - q.x).forEach(v => {
        if (v.x < x.min || v.x > x.max) return;
        const px = Math.round(x.getPixelForValue(v.x)) + 0.5;
        lane = (px - lastPx < 46) ? lane + 1 : 0; lastPx = px;
        ctx.font = '600 11px ' + FONT;
        const w = ctx.measureText(v.label).width + 14, hgt = 18;
        const tx = Math.min(Math.max(px - w / 2, a.left), a.right - w);
        const ty = a.top + lane * (hgt + 4);
        ctx.strokeStyle = v.color; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(px, ty + hgt); ctx.lineTo(px, a.bottom); ctx.stroke();
        ctx.setLineDash([]);
        roundRect(ctx, tx, ty, w, hgt, 9); ctx.fillStyle = v.color; ctx.fill();
        ctx.fillStyle = mk.tagText; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(v.label, tx + w / 2, ty + hgt / 2 + 0.5);
      });
      ctx.restore();
    }
  };
  let state = null;
  const ageTitle = x => { const yr = Math.round(x); return t((state && yr === state.p.age) ? 'ch.today' : 'ch.ageN', {a: yr}); };
  function buildCharts(){
    [potChart, retChart, mcChart, payChart, stopChart].forEach(c => c && c.destroy());
    const C = colours();
    Chart.defaults.font.family = FONT; Chart.defaults.font.size = 12; Chart.defaults.color = C.muted;
    const tip = {backgroundColor: C.ink, titleColor: C.surface, bodyColor: C.surface, borderWidth: 0, padding: 10, cornerRadius: 8, displayColors: false, titleFont: {weight: '600'}};
    const xScale = () => ({type: 'linear', grid: {display: false}, border: {color: C.line}, ticks: {color: C.muted, precision: 0, maxTicksLimit: 8}, title: {display: true, text: t('ch.age'), color: C.muted}});
    const moneyY = () => ({beginAtZero: true, grace: '16%', grid: {color: C.grid}, border: {display: false}, ticks: {color: C.muted, maxTicksLimit: 6, callback: v => compact(v)}});
    const line = (label, color, dash, w) => ({label, data: [], borderColor: color, borderWidth: w || 2.5, borderDash: dash || [], pointRadius: 0, pointHoverRadius: 4,
      pointHoverBackgroundColor: color, pointHitRadius: 8, tension: 0.2, spanGaps: false});
    const base = () => ({responsive: true, maintainAspectRatio: false, animation: false, interaction: {mode: 'index', intersect: false}, layout: {padding: {top: 2, right: 4}}});
    const stopName = () => state && state.R.N === 0 ? t('stopNow') : t('stopAt', {a: state ? state.p.age + state.R.N : ''});

    potChart = new Chart($('potChart'), {type: 'line', data: {datasets: [line('Keep paying in', C.keep), line('Stopped', C.stop, [6, 5], 2)]},
      options: Object.assign(base(), {scales: {x: xScale(), y: moneyY()}, plugins: {legend: {display: false}, tooltip: Object.assign({}, tip, {
        filter: it => it.raw && it.raw.y != null && !(it.datasetIndex === 1 && state && it.raw.x <= state.p.age + state.R.N),
        callbacks: {title: items => items.length ? ageTitle(items[0].raw.x) : '', label: it => (it.datasetIndex === 0 ? t('keepPaying') : stopName()) + t('colon') + money(it.raw.y)}})}}),
      plugins: [markerPlugin]});
    retChart = new Chart($('retChart'), {type: 'line', data: {datasets: [line('Keep paying in', C.keep), line('Stopped', C.stop, [6, 5], 2)]},
      options: Object.assign(base(), {scales: {x: xScale(), y: moneyY()}, plugins: {legend: {display: false}, tooltip: Object.assign({}, tip, {
        callbacks: {title: items => items.length ? ageTitle(items[0].raw.x) : '', label: it => (it.datasetIndex === 0 ? t('keepPaying') : stopName()) + t('colon') + money(it.raw.y)}})}}),
      plugins: [markerPlugin]});
    const top = line('Good run', 'transparent', [], 0), bottom = line('Poor run', 'transparent', [], 0);
    bottom.fill = '-1'; bottom.backgroundColor = C.keepFill;
    mcChart = new Chart($('mcChart'), {type: 'line', data: {datasets: [top, bottom, line('Typical run', C.keep), line('Steady growth', C.stop, [6, 5], 2)]},
      options: Object.assign(base(), {scales: {x: xScale(), y: moneyY()}, plugins: {legend: {display: false}, tooltip: Object.assign({}, tip, {
        callbacks: {title: items => items.length ? ageTitle(items[0].raw.x) : '', label: it => t(['ch.good', 'ch.poor', 'run.typ', 'steady'][it.datasetIndex]) + t('colon') + money(it.raw.y)}})}}),
      plugins: [markerPlugin]});
    // stress test: the chance for each monthly amount, and for each age you stop at
    // a little room above 100% for the tags
    const pctY = () => ({min: 0, max: 122, grid: {color: C.grid}, border: {display: false}, ticks: {color: C.muted, stepSize: 25, includeBounds: false, callback: v => v + '%'}});
    const dots = {label: 'Points', data: [], showLine: false, borderColor: C.bg, borderWidth: 2, pointRadius: 5, pointHoverRadius: 6, pointHitRadius: 0, pointBackgroundColor: C.keep};
    const near = () => ({mode: 'index', axis: 'x', intersect: false});
    const only0 = it => it.datasetIndex === 0, chanceLabel = it => t('st.tip1', {c: Math.round(it.raw.y) + '%'});
    const xM = xScale(); xM.title.text = t('st.xaxis'); xM.ticks = {color: C.muted, maxTicksLimit: 6, callback: v => compact(v)};
    payChart = new Chart($('payChart'), {type: 'line', data: {datasets: [line('Chance', C.keep), dots]},
      options: Object.assign(base(), {interaction: near(), scales: {x: xM, y: pctY()}, plugins: {legend: {display: false}, tooltip: Object.assign({}, tip, {filter: only0,
        callbacks: {title: items => items.length ? money(items[0].raw.x) : '', label: chanceLabel}})}}),
      plugins: [markerPlugin]});
    const xS = xScale(); xS.title.text = t('st.xaxis2');
    stopChart = new Chart($('stopChart'), {type: 'line', data: {datasets: [line('Chance', C.keep)]},
      options: Object.assign(base(), {scales: {x: xS, y: pctY()}, plugins: {legend: {display: false}, tooltip: Object.assign({}, tip, {
        callbacks: {title: items => items.length ? t('st.tip2', {a: items[0].raw.x}) : '', label: chanceLabel}})}}),
      plugins: [markerPlugin]});
    potChart.$colours = C;
  }
  function updateCharts(p, R){
    const q = R.q, C = potChart.$colours, H = q.H, N = R.N, end = H + R.nL;
    const keep = [], stop = [];
    for (let y = 0; y <= p.years; y++){
      const m = y * 12, a = p.age + y;
      keep.push({x: a, y: dsp(p, R.keep.pot[m], m)});
      stop.push({x: a, y: y < N ? null : dsp(p, R.stopRes.pot[m], m)});
    }
    potChart.data.datasets[0].data = keep;
    potChart.data.datasets[1].data = N >= p.years ? [] : stop;
    potChart.options.scales.x.min = p.age; potChart.options.scales.x.max = p.retire;
    const needD = dsp(p, R.need, H), showNeed = hasRetirementGoal(p) && isFinite(needD);
    potChart.options.scales.y.suggestedMax = showNeed ? needD : undefined;
    const at = m => p.age + m / 12, v = [];
    if (hasRetirementGoal(p) && R.coast !== null) v.push({x: at(R.coast), label: t('coast.tag'), color: C.coast});
    potChart.$mk = {tagText: C.surface, labelBg: C.bg, vlines: v,
      hlines: showNeed ? [{y: needD, color: C.coast, label: t('ch.needed', {r: p.retire, L: R.L}), dash: [2, 4]}] : []};
    potChart.update('none');

    const rk = [], rs = [];
    for (let y = 0; y <= R.chartL - p.retire; y++){ const m = H + y * 12; rk.push({x: p.retire + y, y: dsp(p, R.keep.pot[m], m)}); rs.push({x: p.retire + y, y: dsp(p, R.stopRes.pot[m], m)}); }
    retChart.data.datasets[0].data = rk;
    retChart.data.datasets[1].data = N >= p.years ? [] : rs;
    retChart.options.scales.x.min = p.retire; retChart.options.scales.x.max = R.chartL;
    const rv = [];
    if (R.keep.out !== null && (R.forever || R.keep.out <= end)) rv.push({x: at(R.keep.out), label: t('ch.runsOut'), color: C.keep});
    if (N < p.years && R.stopRes.out !== null && (R.forever || R.stopRes.out <= end)) rv.push({x: at(R.stopRes.out), label: t('ch.runsOut'), color: C.stop});
    p.incomes.forEach(ic => { const sm = incStartMonth(ic, p); if (sm > H && sm < end) rv.push({x: at(sm), label: (named(ic.name) || t('otherIncome')).slice(0, 12), color: C.coast}); });
    retChart.$mk = {tagText: C.surface, labelBg: C.bg, vlines: rv,
      hlines: p.legacy > 0 && !R.forever ? [{y: dsp(p, p.legacy, end), color: C.coast, label: t('ch.toLeave'), dash: [2, 4]}] : []};
    retChart.update('none');
  }

  /* ---------- the plan being shown: the saved one, or a change being tried ---------- */
  // S0/st0: the market test and result for the saved plan. trial: what's being tried ({X, retire, spend, place}); nothing is saved until “Make this my plan”.
  let S0 = null, st0 = null, sum0 = null, trial = {}, tr = null, lateTimer = null, asyncTimer = null, trTimer = null, token = 0;
  const trying = () => Object.keys(trial).length > 0;
  const g0 = k => { const v = parseFloat(String($(k).value).replace(/[^0-9.\-]/g, '')); return isFinite(v) ? v : null; };
  const setIn = (id, v) => { $(id).value = v; };
  const num = v => Math.round(v).toLocaleString('en-GB');
  // what someone is typing, with commas put in: 1234567.5 → 1,234,567.5
  const group = s => { const x = String(s).replace(/[^0-9.\-]/g, '').match(/^(-?)-*(?:0+(?=\d))?(\d*)(\.\d*)?/); return x[1] + x[2].replace(/\B(?=(\d{3})+$)/g, ',') + (x[3] || ''); };
  const COMMAS = '[data-money], #qIn, #qAmt, #edNum, #stIn, input[data-ap][data-k=m], input[data-sp]:not([data-k=g]):not([data-k=v])';
  const place = id => PLACES.by(id);
  const splitName = ps => ps.length === 1 ? ps[0].n || (ps[0].p === 'own' ? t('pl.own') : t('pl.' + ps[0].p)) : t('pl.split', {n: ps.length});
  const placeName = raw => raw.place === 'split' ? splitName(splitOf(raw.placeMix) || []) : (place(raw.place) ? t('pl.' + raw.place) : t('pl.ownNow', {a: pctG((g0('growth') || 0) / 100), b: pctG((g0('growth2') || 0) / 100)}));
  function planOf(tl){
    const raw = readRaw();
    if (tl.place) Object.assign(raw, tl.place.raw);
    let p = parse(raw);
    const o = {};
    if (tl.X !== undefined) o.X = tl.X;
    if (tl.retire !== undefined && !p.noRetire && !p.stopped) o.retire = Math.max(p.age + 1, tl.retire);
    if (tl.spend !== undefined) o.spend = tl.spend;
    return Object.keys(o).length ? vary(p, o) : p;
  }
  const weak = () => !!st0 && st0.chance < 0.5;
  const goalSet = p => hasRetirementGoal(p) && !p.noRetire;

  function render(){
    const raw = readRaw(), p = parse(raw);
    token++;
    $('retire').disabled = p.stopped; $('retire').closest('.field').hidden = p.keeps; $('lastWork').closest('.field').hidden = !p.keeps; $('noRetire').disabled = p.stopped;
    unitCash = ui.unit === 'cash';
    $('partner').hidden = !p.two;
    document.querySelectorAll('.pgrow').forEach(el => el.hidden = !!raw.pSame);
    const bg = p.blend && !p.parts && (Math.abs(p.growth - p.ownGrowth) > 5e-4 || Math.abs(p.growthR - p.ownGrowthR) > 5e-4);
    const bv = p.blend && !p.parts && (Math.abs(p.vol1 - p.ownVol1) > 5e-4 || Math.abs(p.vol2 - p.ownVol2) > 5e-4);
    $('blendNote').textContent = join([bg ? t('x.blend', {a: pctG(p.growth), b: pctG(p.growthR)}) : '', bv ? t('x.blendVol', {a: pct(p.vol1), b: pct(p.vol2)}) : '']);
    document.querySelectorAll('.whose').forEach(el => el.hidden = !p.two);
    $('unitSeg').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === ui.unit)));
    $('unitExplain').textContent = t(unitCash ? 'u.explain.cash' : 'u.explain.real');
    const msgs = [];
    if (p.badRetire) msgs.push(t('msg.retire'));
    if (p.badPartner) msgs.push(t('msg.partner'));
    if (p.yld > p.growthR) msgs.push(t('msg.yield'));
    $('msg').textContent = join(msgs);
    const R = compute(p, p.years);
    const N = !ui.touched ? (R.coast !== null ? clamp(Math.ceil(R.coast / 12), 0, p.years) : p.years) : clamp(Math.round(ui.stopAge - p.age), 0, p.years);
    R.N = N; R.stopRes = run(R.q, {stop: N * 12});
    computeMore(p, R);
    state = {p, R};
    const sl = $('stop'); sl.min = p.age; sl.max = p.retire; sl.value = p.age + N;
    lastQuest = null; nextHelp = null;
    // the market test is quick enough to run straight away
    S0 = goalSet(p) || !p.noRetire ? market(p) : null;
    st0 = S0 && goalSet(p) ? S0.run(p.X) : null;
    lastChance = st0 ? st0.chance : null; lastMC = st0;
    // what the next step of the adventurer's ladder takes
    if (st0){ const rl = rlOf(p, futState(p, st0), st0), a = rl < 4 ? ageOfRl(p, rl + 1) : null; lastQuest = a ? {a, X: amountFor(p, PASS, a)} : null; }
    renderScen(p, R); renderStop(p, R); renderRetirement(p, R); renderBadStart(p, R);
    renderAges(p, R, open.id === 'pAges'); renderFix(p, R); renderMethod(p, R);
    if (open.id === 'pPlans') renderPlans(true);
    sum0 = renderSummary(p, R); renderDecision(p, R);
    if (potChart) updateCharts(p, R);
    syncChips(); renderDetails(p, raw); renderSmall(p); sortChecks();
    if (trying()) runTrial(); else { tr = null; paint(); }
    if (open.live) open.live();
    later();
    saveAll();
    scheduleImage();
  }
  // slower things that can wait until the page is still: when stopping early costs little, and the next level's ways
  function later(){
    clearTimeout(lateTimer);
    const mine = token;
    lateTimer = setTimeout(() => {
      if (mine !== token || !state || !st0) return;
      const {p, R} = state;
      if (!R.stops){
        R.stops = S0.stops(p.X);
        const y = R.stops.findIndex(c => st0.chance - c < STOP_COST - 1e-9);
        // only for a plan that would still pass after stopping
        if (xTotal(p) > 0 && y >= 0 && y < p.years && R.stops[y] >= PASS){ R.m1 = y * 12; R.early = run(R.q, {stop: R.m1}); R.lowEarly = run(R.qLow, {stop: R.m1}); if (!ui.touched) setStop(y); }
        renderDecision(p, R);
        sum0 = renderSummary(p, R); sortChecks(); renderSmall(p);
        paintLinks();
        if (open.id === 'pStop') openers.pStop();
      }
      if (ui.tab === 'q' && !nextHelp && sum0){
        setTimeout(() => { if (mine !== token) return; nextHelp = nextStep(p, R.L, sum0.fs) || {}; sum0 = renderSummary(p, R); sortChecks(); renderSmall(p); }, 30);
      }
    }, 350);
  }

  /* ---------- trying a change ---------- */
  let frame = 0;
  function tryIt(o){
    Object.assign(trial, o);
    // back at the saved number is the same as not trying
    const p = state.p;
    if (trial.X !== undefined && Math.abs(trial.X - p.X) < 0.5) delete trial.X;
    if (trial.retire !== undefined && trial.retire === p.retire) delete trial.retire;
    if (trial.spend !== undefined && Math.abs(trial.spend - p.spend) < 0.5) delete trial.spend;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { if (trying()) runTrial(); else { tr = null; paint(); } });
  }
  function runTrial(){
    const p = planOf(trial), keepLevel = tr && tr.level;
    const onlyX = !trial.place && trial.retire === undefined && trial.spend === undefined && !p.parts && !p.blend;
    const S = onlyX ? S0 : market(p);
    tr = {p, S, st: goalSet(p) && S ? S.run(p.X) : null, level: keepLevel || null};
    paint();
    // the level needs the whole check-up, so it follows when the slider rests
    clearTimeout(trTimer);
    trTimer = setTimeout(() => { if (tr && trying()){ tr.level = levelOf(tr); paint(); } }, 220);
  }
  // the level a tried plan would give: the check-up is run for it, then put back
  function levelOf(x){
    if (!sum0 || sum0.n === null || !x.st) return null;
    const keep = [lastChance, lastMC, lastQuest, how, rkCache, nextHelp], R = compute(x.p, x.p.years);
    R.N = x.p.years; computeMore(x.p, R);
    lastChance = x.st.chance; lastMC = x.st; lastQuest = null; how = null;
    const got = renderSummary(x.p, R);
    [lastChance, lastMC, lastQuest, how, rkCache, nextHelp] = keep;
    renderSummary(state.p, state.R); sortChecks(); renderSmall(state.p);
    return got.n === null ? null : {n: got.n};
  }
  function dropTrial(){ trial = {}; tr = null; paint(); }
  function useTrial(){
    const tl = trial, was = st0 ? st0.chance : null, lv = sum0 ? sum0.n : null;
    if (tl.place){ const r = tl.place.raw; Object.keys(r).forEach(k => { $(k).value = r[k]; }); }
    if (tl.X !== undefined) setIn('monthly', num(tl.X));
    if (tl.pay !== undefined) setIn('pay', num(tl.pay));
    if (tl.retire !== undefined) setIn(state.p.keeps ? 'lastWork' : 'retire', tl.retire);
    if (tl.spend !== undefined) setIn('spend', num(tl.spend));
    trial = {}; tr = null;
    closeSheet(); render();
    note(t('done.plan'), was !== null && st0 ? t('done.chance', {a: shown(was), b: shown(st0.chance)}) + (sum0.n !== null && lv !== null && sum0.n !== lv ? ' ' + t('done.level', {a: lv, b: sum0.n, name: t('rk.' + RANKS[sum0.n].k)}) : '') : '');
  }
  const shown = c => pc(c);

  /* ---------- My plan ---------- */
  const ic = (n, cls) => n === null || n === undefined ? '<span class="pic ' + (cls || '') + '" style="background:#F3EEE2">' + ICONS.unknown + '</span>'
    : '<span class="pic ' + (cls || '') + '" style="background:' + tierBg(n) + '">' + ICONS[RANKS[n].k] + '</span>';
  const ageOut = a => isFinite(a) ? String(Math.floor(a)) : null;
  function paint(){
    if (!state) return;
    paintStrip(); paintTiles(); paintAnswer(); if (grAge !== null) graphAt(grAge); paintLinks(); paintBar();
    if (open.paint) open.paint();
  }
  function setsLeft(){
    const miss = sum0 ? sum0.missing : [];
    const L = ['Job', 'House', 'HomePay', 'Car', 'CarPay', 'CarNeed', 'Deps', 'Kids', 'School', 'KidCost', 'Big', 'BigPay', 'Will'], I = ['Health', 'Life', 'HomeIns', 'CarIns', 'Income', 'Critical', 'Accident'];
    return [miss.filter(k => !L.includes(k) && !I.includes(k)), miss.filter(k => L.includes(k)), miss.filter(k => I.includes(k))];
  }
  function paintStrip(){
    const el = $('strip'), n = sum0 ? sum0.n : null, p = state.p;
    let right = '';
    const lb = langBtn();
    if (st0) right = weak() ? t('strip.to', {a: ageOut(st0.mid) || '100+'}) : pc(st0.chance);
    const jr = '<button type="button" class="jbtn" id="jBtn" aria-label="' + esc(t('jr.h')) + '" title="' + esc(t('jr.h')) + '">☰</button>';
    if (n === null){
      const pages = setsLeft().filter(x => x.length).length;
      el.innerHTML = jr + '<button type="button" class="who" data-go="q">' + ic(null) + '<b>' + esc(t('who.h')) + '<small>' + esc(!(p.spend > 0 || p.noRetire) ? t('who.spend') : pages ? t(pages === 1 ? 'who.left1' : 'who.left', {n: pages}) : t('busy')) + '</small></b></button><button type="button" class="btn2" id="carryOn">' + esc(t('who.go')) + '</button>' + lb;
    } else {
      el.innerHTML = jr + '<button type="button" class="who" data-go="q">' + ic(n) + '<b>' + esc(t('rk.' + RANKS[n].k)) + '<small>' + esc(t('lvl', {n}) + (weak() ? ' · ' + t('who.begun') : '')) + '</small></b></button><strong>' + esc(right) + '</strong>' + lb;
    }
  }
  const TILES = [['start', 'n.start'], ['X', 'n.add'], ['retire', 'n.retire'], ['spend', 'n.spend']];
  function paintTiles(){
    const p = state.p, raw = readRaw(), q = tr ? tr.p : p;
    const val = (k, pp) => k === 'start' ? money(pp.start) : k === 'X' ? money(pp.X) : k === 'retire' ? (pp.noRetire ? t('n.never') : pp.stopped ? t('n.stopped') : String(pp.retire)) : money(pp.spend);
    $('tiles').innerHTML = TILES.map(([k, l]) => {
      // a split being tried can bring its own total and monthly amount
      const on = trial[k] !== undefined || (!!trial.place && ((k === 'start' && Math.abs(q.start - p.start) > 0.5) || (k === 'X' && Math.abs(q.X - p.X) > 0.5)));
      return '<button type="button" class="tile' + (on ? ' dash' : '') + '" data-ed="' + k + '"><small>' + esc(t(k === 'retire' && p.keeps ? 'n.keeps' : l)) + '</small><b>' + esc(val(k, on ? q : p)) + (on ? ' <small>' + esc(t('was', {x: val(k, p)})) + '</small>' : '') + '</b>' +
        (on ? '<span class="tag2">' + esc(t('trying')) + '</span>' : (ui.example ? '<span class="tag2 ex">' + esc(t('ex.tag')) + '</span>' : '<i aria-hidden="true">✎</i>')) + '</button>';
    }).join('') + '<button type="button" class="tile wide' + (trial.place ? ' dash' : '') + '" data-ed="place"><small>' + esc(t('pl.in')) + '</small><b>' + esc(trial.place ? trial.place.name : placeName(raw)) + '</b>' +
      (trial.place ? '<span class="tag2">' + esc(t('trying')) + '</span>' : '<i aria-hidden="true">✎</i>') + '</button>';
    // what's been added, each one opening where it lives
    const add = [];
    p.incomes.forEach(x => add.push(['fInc', t('ad.inc', {n: named(x.name) || t('otherIncome'), x: money(x.amt), a: x.from})]));
    p.oneoffs.forEach(x => add.push(['fOne', t(x.amt < 0 ? 'ad.out' : 'ad.in', {n: x.name || t(x.amt < 0 ? 'ad.cost' : 'ad.gift'), x: money(Math.abs(x.amt)), a: x.age})]));
    p.steps.forEach(x => add.push(['fSteps', t('ad.step', {x: money(x.amt), a: x.age})]));
    if (p.two) add.push(['fTwo', t('ad.two')]);
    $('added').innerHTML = add.map(([f, x]) => '<button type="button" data-fold="' + f + '">' + esc(x) + '\u00a0✎</button>').join('');
    $('exBar').hidden = !ui.example;
    paintApp();
  }
  // the steps with their chances, evenly spaced under the graph
  function path(st){
    const p = tr ? tr.p : state.p, A = [70, 80, 90, 100, 'never'], share = a => st.n[a] / window.MMA.sim.PATHS;
    const need = a => a === 'never' || a > p.retire, pass = a => share(a) >= PASS;
    return '<div class="path" role="list">' + A.map(a => {
      const on = need(a) && pass(a), skip = !need(a);
      return '<div role="listitem" class="' + (on ? 'y' : (skip ? 'skip' : '')) + '"><i aria-hidden="true">' + (on ? '✓' : (skip ? '' : '–')) + '</i>' + (a === 'never' ? esc(t('ms.never')) : a + (a === 100 ? '<br>' + esc(t('ms.goal')) : '')) +
        '<small>' + (skip ? esc(t('ms.skip')) : pc(share(a))) + '</small><span class="sr">' + esc(skip ? '' : t(on ? 'ms.yes' : 'ms.no')) + '</span></div>';
    }).join('') + '</div>';
  }
  /* ---------- the savings graph ---------- */
  // where an age sits across the graph, in %: today at the left, 100 at the right
  const gx = (p, a) => 2 + (a - p.age) / Math.max(1, 100 - p.age) * 94;
  let grNow = null, grAge = null;
  // only some of the futures are used, so even out small wobbles from one year to the next, on each side of the age work stops
  function calm(a, stop){
    const even = a => a.map((v, i) => i === 0 || i === stop || i === a.length - 1 || v === 0 ? v : (a[i - 1] + 2 * v + a[i + 1]) / 4);
    return even(even(even(a)));
  }
  function graph(p, st, S, n, low){
    const raw = S.curve(p.X, tr ? 2000 : 0), L = window.MMA.sim.LEVELS, M = L.length >> 1, q = raw.q.map(a => calm(a, p.years)), c = {mid: q[M], lo: q[L.indexOf(0.25)], hi: q[L.indexOf(0.75)]}, N = c.mid.length, peak = Math.max(...c.mid, 1), top = Math.min(Math.max(...q[L.indexOf(0.9)]), peak * 1.7) * 1.02 || 1;
    const gone = calm(raw.gone, -1), deep = z => z < 0.4 ? z * 60 : 24 + (z - 0.4) * 20, drop = Math.ceil(deep(Math.max(...gone))) + 2;
    const x = y => gx(p, p.age + y), h = v => 100 - Math.min(v, top) / top * 78, f = v => v.toFixed(2);
    const line = arr => arr.map((v, y) => f(x(y)) + ' ' + f(h(v))), at = a => clamp(Math.round(a - p.age), 0, N - 1);
    // the adventurer stands on the line at the last step reached, or where the money runs out
    const steps = stepsOf(p).filter(a => st.n[a] / 10000 >= PASS), who = clamp(low && isFinite(st.mid) ? st.mid : steps.length ? steps[steps.length - 1] : p.retire, p.age, 100);
    grNow = {p, c, x, h};
    const mark = (a, txt, cls) => '<div class="gm ' + cls + (gx(p, a) > 52 ? ' r' : '') + '" style="left:' + f(gx(p, a)) + '%"><span>' + esc(txt) + '</span></div>';
    return '<div class="gr"><p class="grh"><b>' + esc(t('gr.h')) + '</b></p>' +
      '<div class="gp" id="grPlot" role="slider" tabindex="0" aria-label="' + esc(t('gr.h')) + '" aria-valuemin="' + p.age + '" aria-valuemax="100" aria-valuenow="' + p.age + '"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="grFade" x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse"><stop offset=".22" stop-color="#fff" stop-opacity="0"/><stop offset=".45" stop-color="#fff"/></linearGradient><mask id="grMask" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill="url(#grFade)"/></mask></defs>' +
      // steps of shade laid on top of each other, from the outer futures in to the middle
      '<g mask="url(#grMask)">' + q.slice(0, M).map((lo, i) => '<path class="gb" d="M' + line(q[L.length - 1 - i]).join('L') + 'L' + line(lo).reverse().join('L') + 'Z"/>').join('') + '</g><path class="gl0" d="M' + line(c.mid).join('L') + '"/><path class="gl" d="M' + line(c.mid).join('L') + '"/></svg>' +
      (p.stopped ? '' : mark(p.retire, t(p.keeps ? 'gr.workK' : 'gr.work', {a: p.retire, x: compact(c.mid[at(p.retire)])}), 'gw')) + '<div id="grStop"></div>' + (low && isFinite(st.mid) && st.mid < 100 ? mark(st.mid, t('gr.out', {a: ageOut(st.mid)}), 'go') : '') +
      '<span class="me" style="left:' + f(gx(p, who)) + '%;top:' + f(h(c.mid[at(who)])) + '%">' + ic(n, '') + '</span><div class="gc" id="grCur" hidden><i></i></div></div>' +
      // under the line: deeper and stronger as more futures have run out
      (drop > 2 ? '<svg class="gone" style="height:' + drop + 'px" viewBox="0 0 100 ' + drop + '" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="grGone" x1="2" x2="96" y1="0" y2="0" gradientUnits="userSpaceOnUse">' + gone.map((z, y) => '<stop offset="' + (y / Math.max(1, N - 1)).toFixed(3) + '" stop-opacity="' + Math.min(1, 0.3 + z * 1.75).toFixed(2) + '"/>').join('') + '</linearGradient></defs><path d="M2 0L' + gone.map((z, y) => f(x(y)) + ' ' + f(deep(z))).join('L') + 'L' + f(x(N - 1)) + ' 0Z"/></svg>' : '') +
      '<div class="gax" aria-hidden="true">' + [p.age].concat([70, 80, 90, 100].filter(a => a - p.age > 6)).map((a, i) => '<span style="left:' + f(gx(p, a)) + '%"' + (a > p.retire && st.n[a] / 10000 >= PASS ? ' class="y"' : '') + '>' + (i ? a : esc(t('gr.now', {a}))) + '</span>').join('') + '</div>' + '<p class="grk"><span>' + esc(t('gr.far')) + '<i class="k1"></i>' + esc(t('gr.near')) + '</span>' + (drop > 2 ? '<span><i class="k2"></i>' + esc(t('gr.gone')) + '</span>' : '') + '</p><p class="grt" id="grTxt" aria-live="polite">' + esc(t('gr.tap')) + '</p></div>';
  }
  function graphAt(age){
    const g = grNow, cur = $('grCur'); if (!g || !cur) return;
    const y = clamp(Math.round(age - g.p.age), 0, g.c.mid.length - 1);
    grAge = g.p.age + y; cur.hidden = false; cur.style.left = g.x(y) + '%'; cur.firstChild.style.top = g.h(g.c.mid[y]) + '%';
    $('grTxt').textContent = t('gr.at', {a: g.p.age + y, m: compact(g.c.mid[y]), l: compact(g.c.lo[y]), h: compact(g.c.hi[y])});
    $('grPlot').setAttribute('aria-valuenow', g.p.age + y); $('grPlot').setAttribute('aria-valuetext', $('grTxt').textContent);
  }
  function graphKey(e){
    const now = +$('grPlot').getAttribute('aria-valuenow'), d = {ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10}[e.key];
    if (d || e.key === 'Home' || e.key === 'End'){ e.preventDefault(); graphAt(e.key === 'Home' ? 0 : e.key === 'End' ? 200 : now + d); }
  }
  // other income a month once the savings are gone: what comes in then, or the next that starts
  function after(p, mid){
    const q = makeModel(p, false), m = Math.min(q.len - 1, Math.max(q.H, Math.round((mid - p.age) * 12) + 1));
    if (q.inc[m] > 0) return ' ' + t('wk.pen', {x: money(q.inc[m]), y: money(q.spendA[m])});
    for (let k = m; k < q.len; k++) if (q.inc[k] > 0) return ' ' + t('wk.penL', {a: Math.floor(p.age + k / 12), x: money(q.inc[k]), y: money(q.spendA[k])});
    return '';
  }
  const yearsTxt = y => { const h = Math.round(y * 2) / 2, w = Math.floor(h); return h < 0.5 ? t('yr.less') : t(h % 1 ? (w ? 'yr.half' : 'yr.halfOnly') : (w === 1 ? 'yr.one' : 'yr.n'), {n: w}); };
  // what's counted for fees, and that tax is theirs to add
  function feeNote(p){
    const f = p.stopped ? p.feesR : p.fees, raw = trial.place ? trial.place.raw : readRaw();
    return join([!p.feeAuto ? (p.fees > 0 ? t('as.feeT', {f: pct2(p.fees)}) : '') : f > 0 ? t('as.fee', {f: pct2(f)}) : raw.place || p.parts ? '' : t('as.feeOwn'), p.tax > 0 ? t('as.taxT', {x: pct2(p.tax)}) : t('as.tax')]);
  }
  function paintAnswer(){
    const el = $('answer'), p = tr ? tr.p : state.p, st = tr ? tr.st : st0, W = $('ways');
    const n = tr && tr.level ? tr.level.n : (sum0 ? sum0.n : null);
    W.hidden = true;
    if (state.p.noRetire && !tr){ el.innerHTML = '<h2 class="ansh">' + esc(t('fut.never.h')) + '</h2><p>' + esc(t('never.note')) + '</p><button type="button" class="bigbtn" data-ed="retire">' + esc(t('never.b')) + '</button>'; return; }
    if (!st){ el.innerHTML = '<h2 class="ansh">' + esc(t('ans.none.h')) + '</h2><p>' + esc(t('ans.none')) + '</p><button type="button" class="bigbtn" data-ed="spend">' + esc(t('ans.none.b')) + '</button>'; return; }
    const sure = '<p class="sm">' + (p.stopped ? esc(t('as.grow1', {a: pctG(p.growthR)})) : p.parts ? esc(t('as.split', {b: pctG(p.growthR)})) : esc(t(p.growth === p.growthR ? 'as.grow1' : (place((trial.place ? trial.place.raw : readRaw()).place) ? 'as.growC' : 'as.grow'), {a: pctG(p.growth), b: pctG(p.growthR)}))) + ' <button type="button" class="linkbtn" data-ed="place">' + esc(t('change')) + '</button>' + '</p><p class="sm">' + esc(feeNote(p)) + ' <button type="button" class="linkbtn" data-fold="fGrow">' + esc(t('as.addTax')) + '</button></p>' + placeWarn(p) + (tr && trial.place && trial.place.raw.place === 'btc' && readRaw().place !== 'btc' ? luck(st, st0.chance).replace('<p>', '<p class="flag">') : '') +
      '<button type="button" class="row1" data-pane="pSure"><span>' + esc(t('sure.h')) + '</span><small>›</small></button>';
    // the test expects each month to pay for itself until you stop work
    const gapNote = sum0 && sum0.under > 0 && !p.stopped ? '<p class="flag">' + esc(t('fl.gap', {x: money(sum0.under), r: p.retire})) + '</p>' : '';
    if (weak()){
      const mid = Math.min(st.mid, 200), yrs = mid - p.retire, m0 = Math.min(st0.mid, 200) - state.p.retire;
      const next = [70, 80, 90, 100].find(a => a > p.retire && st.n[a] / 10000 < PASS);
      const passed = [70, 80, 90, 100].filter(a => a > p.retire && st.n[a] / 10000 >= PASS), end = !next ? 100 : (mid >= next && next < 100 ? next + 10 : next);
      const w = clamp((mid - p.retire) / (end - p.retire), 0.02, 1) * 100;
      el.innerHTML = '<h2 class="ansh">' + esc(tr ? t('wk.try', {a: isFinite(st.mid) ? ageOut(st.mid) : '100+'}) : passed.length ? t('ans.some', {a: passed[passed.length - 1]}) : t(p.start > 0 ? 'wk.h' : 'wk.h0')) + '</h2>' + (tr || p.stopped || passed.length || firstThing() ? '' : '<p class="sm">' + esc(t('wk.many')) + '</p>') +
        '<p>' + (tr ? esc(t(yrs > m0 + 0.2 ? 'wk.up' : 'wk.same', {y: yearsTxt(yrs), z: yearsTxt(m0)})) : esc(t(p.stopped ? 'wk.soS' : p.keeps ? 'wk.soK' : 'wk.so', {y: yearsTxt(yrs), r: p.retire}) + (isFinite(st.mid) ? after(p, st.mid) : ''))) + '</p>' +
        graph(p, st, tr ? tr.S : S0, n, true) + '<div id="ansLinks"></div>' +
        '<p class="sm">' + esc(t('wk.half')) + ' ' + esc(st.bad < 100 ? t('wk.bad', {a: ageOut(st.bad)}) : '') + '</p>' +
        '<p class="sm"><b>' + esc(next ? t('wk.next', {a: next, c: pc(st.n[next] / 10000)}) : t('wk.all')) + '</b> ' + esc(next === 100 ? '' : t('wk.goal', {c: pc(st.chance)})) + '</p>' +
        (p.legacy > 0 ? '<p class="sm">' + esc(t('wk.leg', {x: money(p.legacy)})) + '</p>' : '') +
        '<details class="more ages"><summary>' + esc(t('ages.h')) + '</summary>' + path(st) + '<p class="sm">' + esc(t('ages.s')) + '</p></details>' +
        (tr && st.mid < 100 ? '<p class="flag">' + esc(t('wk.gone', {a: ageOut(st.mid)}) + after(p, st.mid)) + '</p>' : '') + gapNote + sure;
      if (!tr) paintWays();
      return;
    }
    const A = stepsOf(p); if (!A.includes(100)) A.push(100);
    if (!A.includes(sayTo)) sayTo = 100;
    el.innerHTML = '<div id="ansSay" aria-live="polite">' + say(p, st, sayTo) + '</div>' +
      (A.length > 1 ? '<p class="sm" id="ansL">' + esc(t('an.pick')) + '</p><div class="agebtns" role="group" aria-labelledby="ansL">' + A.map(a => '<button type="button" data-say="' + a + '" aria-pressed="' + (a === sayTo) + '">' + a + '</button>').join('') + '</div>' : '') +
      graph(p, st, tr ? tr.S : S0, n, false) + '<p class="exact" id="ansEx">' + exact(p, st, sayTo) + '</p><div id="ansLinks"></div>' +
      '<details class="more ages"><summary>' + esc(t('ages.h')) + '</summary>' + path(st) + '<p class="sm">' + esc(t('ages.s')) + '</p></details>' + gapNote + spendFlag(p) + sure;
  }
  /* ---------- the answer in plain words, for one age ---------- */
  let sayTo = 100;
  const left = (p, a) => a === 100 && p.legacy > 0 ? t('ans.leave', {x: money(p.legacy)}) : '';
  // an easy fraction when one is within 2 points, otherwise “almost” or “more than”, so it never sounds better than it is
  function outOf(c){
    for (const [n, d] of [[9, 10], [8, 10], [3, 4], [7, 10], [2, 3], [6, 10], [1, 2], [4, 10], [1, 3], [3, 10], [2, 10], [1, 10]]) if (Math.abs(n / d - c) <= 0.02) return t('an.about', {n, d});
    const f = Math.floor(c * 10);
    return f < 1 ? t('an.few') : c * 10 - f > 0.5 && f < 9 ? t('an.almost', {n: f + 1}) : t('an.more', {n: f});
  }
  function say(p, st, a){
    const c = st.n[a] / window.MMA.sim.PATHS, r = st.early[a], most = c >= 0.95;
    const h = t(c >= 0.9 ? 'an.h.very' : c >= PASS ? 'an.h.prob' : c >= 0.5 ? 'an.h.fair' : 'an.h.low', {a});
    // money left over is part of the goal at 100, so missing it doesn't always mean running out
    const w = left(p, a) ? 'an.w.if' : most ? 'an.w.few' : 'an.w.rest', from = Math.max(p.retire, p.age);
    const end = r === null ? '' : t(r < from ? 'an.end' : r - from >= 10 ? 'an.late' : p.stopped ? 'an.soonS' : p.keeps ? 'an.soonK' : 'an.soon', {w: t(w), r: Math.round(r)});
    return '<h2 class="ansh">' + esc(h) + '</h2><p>' + esc(join([most ? t('an.most', {leave: left(p, a)}) : t('an.in', {f: outOf(c), leave: left(p, a)}), end, a === 100 && st.n.never / window.MMA.sim.PATHS >= PASS ? t('an.never') : ''])) + '</p>';
  }
  const exact = (p, st, a) => esc(t('an.exact', {a, leave: left(p, a)})) + ' <b class="chance">' + pc(st.n[a] / window.MMA.sim.PATHS) + '</b>';
  function sayAge(a){
    const p = tr ? tr.p : state.p, st = tr ? tr.st : st0; if (!st || !$('ansSay')) return;
    sayTo = a; $('ansSay').innerHTML = say(p, st, a); $('ansEx').innerHTML = exact(p, st, a);
    document.querySelectorAll('[data-say]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.say === a));
    graphAt(a);
  }
  // a retirement budget far below today's spending is the most common way to fool yourself
  function spendFlag(p){
    const S = g0('sSpend');
    return S && p.spend > 0 && p.spend < 0.7 * S ? '<p class="flag">' + esc(t('fl.spend', {a: money(p.spend), b: money(S)})) + '</p>' : '';
  }
  function placeWarn(p){
    const raw = trial.place ? Object.assign(readRaw(), trial.place.raw) : readRaw();
    // Bitcoin's middle result hides its size, so count what goes in as well as what it's expected to become
    const btc = raw.place === 'btc' ? 1 : (p.parts && p.shares ? Math.max(...p.shares.filter(x => x.id === 'btc').map(x => Math.max(x.w, x.now)), (() => { const M = p.parts.reduce((s, h) => s + (+h.m || 0), 0); return M > 0 ? p.parts.filter(h => h.p === 'btc').reduce((s, h) => s + (+h.m || 0), 0) / M : 0; })()) : 0);
    if (raw.place !== 'split' && !place(raw.place) && p.growth > 0.1) return '<p class="flag">' + esc(t('pl.fast')) + '</p>';
    return btc > 0.5 ? '<p class="flag">' + esc(t('pl.btc.w')) + (raw.place === 'btc' && !trial.place ? ' <button type="button" class="linkbtn" data-pane="compare">' + esc(t('bs2.see')) + '</button>' : '') + '</p>' : (raw.place === 'gold' ? '<p class="flag">' + esc(t('pl.gold.w')) + '</p>' : raw.place === 'bank' || raw.place === 'deposit' || raw.place === 'mmf' ? '<p class="sm">' + esc(join([t('pl.bank.w'), raw.place === 'mmf' ? '' : t('pl.bank.p')])) + '</p>' : '');
  }
  /* ---------- earning more: cutting back has a floor, earning doesn't ---------- */
  // e more a month in take-home pay, all of it saved once the month balances. null while dear debt should take it first.
  function earnTry(e){
    const x = sum0, short = x && x.left !== null && x.left < 0 ? -x.left : 0, net = e - short;
    if (net <= 0) return {net, short};
    if (x && x.dear) return {net, short, debt: true};
    return {net, short, tl: Object.assign({X: state.p.X + net}, g0('pay') > 0 ? {pay: g0('pay') + e} : {})};
  }
  const earnSteps = p => { const b = g0('pay') || g0('sSpend') || p.spend; return [0.1, 0.25, 0.5].map(k => tidy(b * k)).filter((v, i, a) => v > 0 && a.indexOf(v) === i); };
  const canEarn = p => !p.stopped && !p.noRetire && p.retire > p.age;
  function earnRow(e){
    const r = earnTry(e), p = state.p;
    if (r.debt) return [t('er.row', {x: money(e)}), t(r.short ? 'er.debt2' : 'er.debt'), null];
    if (!r.tl) return [t('er.row', {x: money(e)}), t('er.short', {x: money(r.short)}), null];
    const st = S0.run(r.tl.X);
    return [t('er.row', {x: money(e)}), join([r.short ? t('er.net', {x: money(r.net)}) : t('er.save'), isFinite(st.mid) && st.mid < 100 ? t('wy.to', {y: yearsTxt(st.mid - p.retire)}) : t('wy.100', {c: pc(st.chance)})]), r.tl, st.mid - st0.mid];
  }
  // the smallest extra saving that makes it likely to last to age a
  function earnNeed(a){
    const p = state.p, ok = x => S0.run(p.X + x).n[a] / 10000 >= PASS, b = g0('pay') || g0('sSpend') || p.spend, top = b * 2;
    if (!ok(top)) return null;
    let lo = 0, hi = top; for (let i = 0; i < 11; i++){ const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
    return hi;
  }
  let earnRows = [];
  function openEarn(){
    if (!st0 || !S0) return openEditor('spend');
    openSheet('earn', t('er.h'), '<p class="md">' + esc(t('er.s')) + '</p><div id="erBox"><p class="sm">' + esc(t('busy')) + '</p></div><h3>' + esc(t('er.how')) + '</h3><ul class="ideas">' + [t('er.i1'), t('er.i2'), t('er.i3'), t('er.i4')].map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><p class="flag">' + esc(t('er.scam')) + '</p>');
    setTimeout(() => {
      if (open.id !== 'earn') return;
      const p = state.p, ages = [70, 80, 90, 100].filter(a => a > p.retire && st0.n[a] / 10000 < PASS), want = [ages[0], 100].filter((a, i, l) => a && l.indexOf(a) === i && ages.includes(a)), short = sum0 && sum0.left < 0 ? -sum0.left : 0;
      earnRows = earnSteps(p).map(earnRow);
      const need = want.map(a => [a, earnNeed(a)]).filter(x => x[1] !== null).map(([a, x]) => t('er.need', {a, x: money(Math.ceil((x + short) * 1.005 / 50) * 50)}));
      $('erBox').innerHTML = earnRows.map(([h, s, tl], i) => '<div class="go2"><p>' + esc(h) + '<small>' + esc(s) + '</small></p>' + (tl ? tryBtn('data-earn="' + i + '"', h) : '') + '</div>').join('') + (ages.length ? '<p class="md">' + esc(need.length ? need.join(' ') : t('er.far')) + '</p>' : '');
    }, 30);
  }
  // a "Try" button that says what it tries to people who can't see the row
  const tryBtn = (at, what) => '<button type="button" class="btn2" ' + at + ' aria-label="' + esc(t('wy.try') + ': ' + what) + '">' + esc(t('wy.try')) + '</button>';
  // for a weak plan: small steps that work, starting with what costs nothing
  // what has to be sorted before adding more to savings: a month that doesn't balance, or debt that costs more than savings grow
  function firstThing(){
    const x = sum0; if (!x || x.I === null || x.S === null) return null;
    if (x.left !== null && x.left < 0) return {k: 'fMonth', h: t('ft.month'), s: join([t('ft.month.s', {x: money(-x.left)}), state.p.X > 0 ? (x.gap >= 0 ? t('ft.month.p', {m: money(-x.left)}) : t('ft.month.q', {m: money(state.p.X), y: money(-x.gap)})) : '', x.I > 0 && x.DP / x.I > 1 / 3 ? t('ft.month.r') : ''])};
    if (x.dear) return {k: 'fDebt', h: t('ft.debt', {r: pct(x.dear / 100)}), s: t(x.grows ? 'ft.grow.s' : 'ft.debt.s')};
    return null;
  }
  let waysFor = -1, waysRows = null;
  // first: only an "earn more" row that leads the list; otherwise the rest
  const wayRow = (rows, first) => (rows || []).map((r, i) => (i === 0 && r[3] === 'earn') !== first ? '' : '<div class="go2"><p>' + esc(r[0]) + '<small>' + esc(r[1]) + (r[3] === 'earn' ? ' <button type="button" class="linkbtn" data-pane="earn">' + esc(t('er.ideas')) + '</button>' : '') + '</small></p>' + (r[2] ? tryBtn('data-way="' + i + '"', r[0]) : '') + '</div>').join('');
  function paintWays(){
    const W = $('ways'), p = state.p;
    if (waysFor !== token){
      waysFor = token; waysRows = null;
      const mine = token;
      setTimeout(() => {
        if (mine !== token) return;
        const rows = [], last = (st, r) => isFinite(st.mid) && st.mid < 100 ? t('wy.to', {y: yearsTxt(st.mid - r)}) : t('wy.100', {c: pc(st.chance)});
        const less = tidy(p.spend * 0.9); if (less > 0 && less < p.spend){ const q = vary(p, {spend: less}); rows.push([t('wy.less', {x: money(less), y: money(p.spend)}), last(market(q).run(q.X), p.retire), {spend: less}]); if (rows[0][1] === last(st0, p.retire)) rows.pop(); }
        if (!p.stopped) [5, 7].forEach(d => { const a = p.retire + d; if (a <= 75 && a < GOAL - 5){ const q = vary(p, {retire: a}); rows.push([t(p.keeps ? 'wy.workK' : 'wy.work', {a, b: p.retire}), join([t('wy.years', {n: d}), last(market(q).run(q.X), a)]), {retire: a}]); } });
        const more = Math.max(10, tidy(Math.max(p.X * 0.125, 10))), s2 = S0.run(p.X + more), mth = Math.round((s2.mid - st0.mid) * 12);
        if (isFinite(mth) && mth > 0 && !p.stopped && !firstThing() && !(sum0 && (sum0.lowCash || (sum0.left !== null && sum0.left < more)))) rows.push([t('wy.more', {x: money(more)}), t(mth === 1 ? 'wy.mth1' : 'wy.mth', {n: mth}), {X: p.X + more}]);
        // earning more leads when there's time for it to count; close to stopping work, the others do more
        if (canEarn(p)){ const e = earnSteps(p)[0], r = e ? earnRow(e) : null; if (r) rows.splice(p.retire - p.age >= 10 ? 0 : rows.length, 0, [r[0], r[1], r[2], 'earn']); }
        waysRows = rows; if (weak() && !tr) paintWays();
      }, 30);
    }
    W.hidden = false;
    const ft = firstThing();
    W.innerHTML = '<h2>' + esc(t('wy.h')) + '</h2>' + (ft ? '<div class="go2 first"><p>' + esc(ft.h) + '<small>' + esc(ft.s) + '</small></p><button type="button" class="btn2" data-fold="' + ft.k + '">' + esc(t('ft.see')) + '</button></div>' : '') + wayRow(waysRows, true) + (p.incomes.length ? '' : '<div class="go2"><p>' + esc(t('wy.pen')) + '<small>' + esc(t('wy.pen.s')) + '</small></p><button type="button" class="btn2 full" data-fold="fInc" aria-label="' + esc(t('wy.add') + ': ' + t('wy.pen')) + '">' + esc(t('wy.add')) + '</button></div>') +
      (waysRows ? wayRow(waysRows, false) : '<p class="sm">' + esc(t('busy')) + '</p>');
  }
  let sweet = {token: -1};
  function paintLinks(){
    if (!state) return;
    const el = $('links'), rows = [], near = [];
    if (st0 && !tr){
      if (sweet.token !== token){
        const mine = token; sweet = {token: mine, v: null};
        setTimeout(() => { if (mine === token && S0 && !weak()){ sweet.v = sweetSpot(S0); paintLinks(); } }, 60);
      }
      const sw = sweet.v;
      if (!weak()) rows.push(['ways', t('ln.better'), t('ln.better.s')]);
      if (!weak() && !state.p.stopped) near.push(['pEnough', t('lc.enough'), sw && sw.X ? t('ln.about', {x: money(tidy(sw.X))}) : '']);
      // always there while there's something to stop, not only when stopping early would still pass
      if (!state.p.stopped && state.p.years > 0){
        if (xTotal(state.p) > 0) near.push(['pStop', t('lc.stop'), state.R.m1 !== null ? t('ln.could', {a: state.p.age + state.R.m1 / 12}) : '']);
        near.push(['retire', t(state.p.keeps ? 'ed.retireK' : 'ln.work'), t('ln.age', {a: state.p.retire}), 'ed']);
      }
    }
    if (st0) rows.push(['compare', t('ln.else'), '']);
    rows.push(['closer', t('ln.closer'), '']);
    const row = ([k, a, b, to]) => '<button type="button" class="row1" data-' + (to || 'pane') + '="' + k + '"><span>' + esc(a) + '</span><small>' + esc(b) + ' ›</small></button>';
    el.innerHTML = rows.map(row).join('');
    if ($('ansLinks')) $('ansLinks').innerHTML = near.map(row).join('');
    // where adding could stop, marked on the graph
    if ($('grStop')){
      const p = state.p, m = !tr && state.R.m1 !== null && state.R.m1 !== undefined ? p.age + state.R.m1 / 12 : null;
      $('grStop').innerHTML = m === null || m >= p.retire ? '' : '<div class="gm gs' + (gx(p, m) > 52 ? ' r' : '') + '" style="left:' + gx(p, m) + '%"><span>' + esc(t(m <= p.age ? 'gr.stop0' : 'gr.stop', {a: m})) + '</span></div>';
    }
  }
  const moved = () => !st0 || !tr || !tr.st ? '' : (weak() ? t('tb.cov', {a: yearsTxt(Math.max(0, Math.min(st0.mid, 200) - state.p.retire)), b: yearsTxt(Math.max(0, Math.min(tr.st.mid, 200) - tr.p.retire))}) : pc(st0.chance) + ' → ' + pc(tr.st.chance));
  const movedLevel = () => tr && tr.level && sum0 && sum0.n !== null && tr.level.n !== sum0.n ? t('tb.level', {a: sum0.n, b: tr.level.n, name: t('rk.' + RANKS[tr.level.n].k)}) : '';
  function paintBar(){
    const el = $('tryBar'), show = trying() && !open.id;
    el.hidden = !show; document.body.classList.toggle('hasbar', show);
    if (show) el.innerHTML = '<p>' + esc(moved()) + ' <span>' + esc(movedLevel()) + '</span></p><div class="btns"><button type="button" class="bigbtn" data-use>' + esc(t('tb.use')) + '</button><button type="button" class="btn2 lg" data-back>' + esc(t('tb.back')) + '</button></div>';
  }
  let doneTimer = null, undo = null;
  function note(h, s, un){
    const el = $('done'); undo = un || null;
    el.innerHTML = '<b>' + esc(h) + '</b>' + (s ? '<p>' + esc(s) + '</p>' : '') + (un ? '<button type="button" id="undoBtn">' + esc(t('undo')) + '</button>' : '') + '<button type="button" class="xs" id="doneX" aria-label="' + esc(t('close')) + '">✕</button>';
    el.hidden = false; clearTimeout(doneTimer);
    if (!un) doneTimer = setTimeout(() => { el.hidden = true; }, 9000);
    if (ui.tab !== 'plan') showTab('plan');
    window.scrollTo(0, 0);
  }

  /* ---------- sheets ---------- */
  // one sheet at a time, with a way back to the one before. open.live runs after each render, open.paint after each trial step.
  let open = {id: null}, back = [], lastFocus = null;
  function openSheet(id, title, body, o){
    o = o || {};
    if (open.id && !o.replace) back.push(open.again); if (!open.id){ back = []; lastFocus = document.activeElement; }
    stashPane();
    open = {id, paint: o.paint, live: o.live, again: o.again || (() => openSheet(id, title, body, Object.assign({}, o, {replace: true})))};
    $('sheetH').textContent = title;
    const inn = $('sheetIn'); inn.innerHTML = '';
    if (typeof body === 'string') inn.innerHTML = body; else if (body) inn.appendChild(body);
    $('sheet').hidden = $('veil').hidden = false; $('sheetBack').hidden = !back.length;
    document.body.classList.add('noscroll'); $('sheet').scrollTop = 0; inn.scrollTop = 0;
    paintBar(); if (o.paint) o.paint();
    if (!o.focus) $('sheetH').focus({preventScroll: true}); else { const f = $(o.focus); if (f){ f.focus(); f.select && f.select(); } }
  }
  function stashPane(){ const el = $('sheetIn').querySelector('.pane'); if (el) $('stash').appendChild(el); }
  function closeSheet(){
    if (!open.id) return;
    stashPane(); open = {id: null}; back = [];
    $('sheetIn').innerHTML = ''; $('sheet').hidden = $('veil').hidden = true; document.body.classList.remove('noscroll');
    if (state) paint();
    if (lastFocus && lastFocus.isConnected) lastFocus.focus({preventScroll: true});
  }
  function goBack(){ const f = back.pop(); if (f){ open = {id: null}; const b = back; f(); back = b; $('sheetBack').hidden = !b.length; } else closeSheet(); }
  function openPane(id){
    const el = $(id);
    openSheet(id, t(el.dataset.title), el, {again: () => { open.id = 'x'; openPaneIn(id); }});
    if (openers[id]) openers[id]();
    [potChart, retChart, mcChart, payChart, stopChart].forEach(c => c && c.resize());
  }
  function openPaneIn(id){ const el = $(id); openSheet(id, t(el.dataset.title), el, {replace: true}); if (openers[id]) openers[id](); [potChart, retChart, mcChart, payChart, stopChart].forEach(c => c && c.resize()); }
  const openers = {
    pAges(){ setTimeout(() => { if (open.id === 'pAges' && state) renderAges(state.p, state.R, true); }, 30); },
    pPlans(){ renderPlans(false); setTimeout(() => { if (open.id === 'pPlans') renderPlans(true); }, 30); },
    pEnough(){ paintEnough(); },
    pStop(){ paintStop(); },
    pSure(){ paintSure(); }
  };
  const closer = () => openSheet('closer', t('ln.closer'), [['pStop', 'lc.stop', 'lc.stop.s'], ['pEnough', 'lc.enough', 'lc.enough.s'], ['pAges', 'lc.ages', 'lc.ages.s'], ['pLife', 'lc.life', 'lc.life.s'], ['compare', 'ln.else', 'lc.else.s'],
    ['pKeep', 'lc.keep', 'lc.keep.s'], ['pPlans', 'lc.plans', 'lc.plans.s'], ['pLeast', 'lc.least', 'lc.least.s'], ['pMethod', 'lc.method', 'lc.method.s']].map(([k, a, b]) => rowHtml(k, t(a), t(b))).join(''));
  const rowHtml = (k, a, b, attr) => '<button type="button" class="row2" ' + (attr || 'data-pane') + '="' + k + '"><span>' + esc(a) + '<small>' + esc(b) + '</small></span><i>›</i></button>';
  function goPane(k){ if (k === 'closer') closer(); else if (k === 'earn') openEarn(); else if (k === 'land') openLand(); else if (k === 'compare') openCompare(); else if (k === 'ways') openWays(); else openPane(k); }

  /* ---------- changing a number ---------- */
  const LEVER = {X: {h: 'ed.X', step: 10}, retire: {h: 'ed.retire', step: 1}, spend: {h: 'ed.spend', step: 10}};
  let ed = null;
  function openEditor(k, v){
    const p = state.p;
    if (k === 'place') return openPlaces();
    if (k === 'start') return openStart();
    if (k === 'retire' && (p.noRetire || p.stopped)){ goFold('fPlan'); if (p.noRetire) $('lastWork').focus(); return; }
    if (p.noRetire) return goFold('fSave');
    const cur = v !== undefined ? v : (trial[k] !== undefined ? trial[k] : p[k]);
    const top = k === 'X' ? (() => { const a = S0 && st0 ? S0.amount(0.99) : null; return Math.max(tidy((a || 0) * 1.1), tidy(p.X * 2), 100); })() : k === 'spend' ? Math.max(tidy(p.spend * 2), tidy((g0('sSpend') || 0) * 1.5), 100) : Math.min(85, Math.max(p.retire + 15, 75));
    const u = k === 'retire' ? 1 : Math.max(1, Math.pow(10, Math.floor(Math.log10(top / 2))) / 10);
    ed = {k, min: k === 'retire' ? p.age + 1 : 0, max: Math.max(top, cur), step: u};
    openSheet('ed', t(k === 'retire' && p.keeps ? 'ed.retireK' : LEVER[k].h), '<div class="edrow"><button type="button" class="pm" data-pm="-1" aria-label="' + esc(t('ed.less')) + '">−</button><input class="bignum" id="edNum" inputmode="numeric" autocomplete="off" aria-label="' + esc(t(k === 'retire' && p.keeps ? 'ed.retireK' : LEVER[k].h)) + '"><button type="button" class="pm" data-pm="1" aria-label="' + esc(t('ed.more')) + '">+</button></div>' +
      '<p class="sm ctr" id="edAff"></p><input type="range" id="edSlide" min="' + ed.min + '" max="' + ed.max + '" step="' + u + '" aria-label="' + esc(t(k === 'retire' && p.keeps ? 'ed.retireK' : LEVER[k].h)) + '">' +
      (st0 ? '<p class="sm" style="margin:8px 0 6px">' + esc(t('ed.pick')) + '</p><div class="tg">' + TARGETS.map(c => '<button type="button" data-tg="' + c + '">' + Math.round(c * 100) + '%</button>').join('') + '</div><p class="sm" id="edMsg" role="status"></p>' : '') +
      '<p class="chg" id="edChg" aria-live="polite"></p><div class="btns"><button type="button" class="bigbtn" data-use id="edUse">' + esc(t('tb.use')) + '</button><button type="button" class="btn2 lg" data-put id="edPut"></button></div><p class="sm ctr">' + esc(t('ed.real')) + '</p>',
      {paint: paintEd, again: () => openEditor(k)});
    if (v !== undefined) tryIt({[k]: v}); else paintEd();
  }
  function paintEd(typing){
    if (!ed || open.id !== 'ed') return;
    const k = ed.k, p = state.p, v = trial[k] !== undefined ? trial[k] : p[k], same = trial[k] === undefined;
    const nb = $('edNum'); if (typing !== true && document.activeElement !== nb) nb.value = k === 'retire' ? v : num(v);
    const sl = $('edSlide'); if (v > +sl.max) sl.max = v; sl.value = v; sl.style.setProperty('--f', ((v - sl.min) / (sl.max - sl.min) * 100) + '%');
    $('edChg').textContent = trying() && tr && tr.st ? moved() + (movedLevel() ? '  ' + movedLevel() : '') : (st0 ? t('ed.now', {c: weak() ? t('tb.to', {a: ageOut(st0.mid) || '100+'}) : pc(st0.chance)}) : '');
    $('edUse').disabled = !trying(); $('edPut').hidden = same; $('edPut').textContent = t('ed.put', {x: k === 'retire' ? p.retire : money(p[k])});
    let a = '';
    if (k === 'X'){
      const d = v - p.X, I = g0('pay'), S = g0('sSpend');
      a = Math.abs(d) < 0.5 ? '' : t(d > 0 ? 'ed.moreM' : 'ed.lessM', {x: money(Math.abs(d))});
      if (I === null || S === null) a += d > 0.5 ? ' ' + t('ed.pay') : '';
      else { const left = I - S - (sum0 && sum0.gap !== null ? I - S - sum0.gap : 0) - v - p.pX; a += ' ' + t(left >= 0 ? 'ed.left' : 'ed.short', {x: money(Math.abs(left))}); }
      const urgent = I !== null && S !== null ? weights(ITEMS)[3][0] : null;
      if (d > 0.5 && urgent) a += ' ' + t('ed.first', {q: $('rw' + urgent.key).querySelector('.q').textContent});
      if (p.parts) a += ' ' + t('ed.split');
      if (p.X > 0 || v > 0) a = join([a, t('ed.year', {x: money(v * 12)})]);
    } else if (k === 'retire') a = same ? '' : t((v > p.retire ? 'ed.later' : 'ed.sooner') + (Math.abs(v - p.retire) === 1 ? '1' : ''), {n: Math.abs(v - p.retire)});
    else { const S = g0('sSpend'); a = t('ed.today') + (S ? ' ' + t('ed.nowSpend', {x: money(S)}) : ''); }
    $('edAff').textContent = a.trim();
  }
  // the smallest change of one kind that reaches a chance
  function solve(k, c){
    const p = trial.place || Object.keys(trial).some(x => x !== k) ? planOf(Object.assign({}, trial, {[k]: undefined})) : state.p;
    if (k === 'X') return amountFor(p, c);
    const at = o => { const q = vary(p, o); return market(q).run(q.X).chance >= c; };
    if (k === 'retire'){
      let lo = p.age, hi = 85;
      if (!at({retire: hi})) return null;
      while (hi - lo > 1){ const m = (lo + hi) >> 1; if (at({retire: m})) hi = m; else lo = m; }
      return hi;
    }
    let lo = 0, hi = Math.max(p.spend, 100);
    if (!at({spend: 1})) return null;
    while (at({spend: hi}) && hi < 1e8){ lo = hi; hi *= 1.6; }
    for (let i = 0; i < 12 && hi - lo > Math.max(5, hi * 0.004); i++){ const m = (lo + hi) / 2; if (at({spend: m})) lo = m; else hi = m; }
    return Math.floor(lo / 10) * 10;
  }
  function aim(c){
    $('edMsg').textContent = t('busy');
    setTimeout(() => {
      if (!ed || open.id !== 'ed') return;
      const v = solve(ed.k, c);
      if (v === null || (ed.k === 'spend' && v <= 0)){ $('edMsg').textContent = t('ed.cant', {c: Math.round(c * 100) + '%'}); return; }
      $('edMsg').textContent = ed.k === 'X' && c === 0.99 ? t('ed.rough') : '';
      $('edNum').blur(); tryIt({[ed.k]: v});
    }, 20);
  }
  // money already saved is a fact, not something to try: it saves straight away, with a way back
  function openStart(){
    const p = state.p;
    openSheet('st', t('n.start'), '<p class="note">' + esc(t('q.start.s')) + '</p><input class="bignum" id="stIn" inputmode="numeric" autocomplete="off" aria-label="' + esc(t('n.start')) + '" value="' + num(p.start) + '">' +
      (p.parts ? '<p class="sm" style="margin-top:8px">' + esc(t('st.split')) + ' <button type="button" class="linkbtn" data-ed="split">' + esc(t('st.split.b')) + '</button></p>' : '') +
      '<div class="btns"><button type="button" class="bigbtn" id="stSave">' + esc(t('save')) + '</button></div>', {focus: 'stIn'});
  }
  function saveStart(){
    const v = Math.max(0, parseFloat($('stIn').value.replace(/[^0-9.]/g, '')) || 0), was = $('start').value, old = state.p.start, c0 = st0 ? st0.chance : null, m0 = st0 ? st0.mid : null;
    closeSheet();
    if (Math.abs(v - old) < 0.5) return;
    setIn('start', num(v)); render();
    const d = v - old;
    note(d > 0 ? t('done.up', {x: money(d)}) : t('done.saved'), st0 && c0 !== null ? (weak() ? t('done.to', {a: ageOut(m0) || '100+', b: ageOut(st0.mid) || '100+'}) : t('done.chance', {a: pc(c0), b: pc(st0.chance)})) + ' ' + t('done.calm') : '', () => { setIn('start', was); render(); });
  }

  // what someone's own numbers say, kept apart from the adventurer's fun line: always written from what they typed
  function realLine(){
    if (!state || !sum0 || sum0.n === null) return '';
    const p = state.p, ft = firstThing(), parts = [t(p.X > 0 ? (p.start > 0 ? 'rl.save' : 'rl.add') : 'rl.have', {a: money(p.start), m: money(p.X)})];
    if (st0) parts.push(weak() ? t('rl.cover', {y: yearsTxt(Math.max(0, Math.min(st0.mid, 200) - p.retire))}) : t('rl.chance', {c: pc(st0.chance)}));
    parts.push(ft ? ft.h + '.' : t('rl.good', {g: sum0.cnt.good, n: sum0.cnt.good + sum0.cnt.ok + sum0.cnt.bad}));
    return join(parts);
  }

  /* ---------- three ways to a better chance ---------- */
  function openWays(){
    const p = state.p;
    if (!st0) return openEditor('spend');
    if (weak()){ showTab('plan'); closeSheet(); $('ways').scrollIntoView({behavior: 'smooth'}); return; }
    if (st0.chance >= 0.99) return openSheet('ways', t('ln.better'), '<p class="md">' + esc(t('w3.top', {c: pc(st0.chance)})) + '</p>');
    const c = TARGETS.concat(PASS).sort().find(x => x > st0.chance && x >= PASS) || 0.99, urgent = g0('pay') !== null ? weights(ITEMS)[3][0] : null;
    openSheet('ways', t('ln.better'), '<p class="note">' + esc(t('w3.s', {c: Math.round(c * 100) + '%'})) + '</p>' + (urgent ? '<p class="flag">' + esc(t('w3.first', {q: $('rw' + urgent.key).querySelector('.q').textContent})) + ' <button type="button" class="linkbtn" data-fix="' + urgent.key + '">' + esc(t('q.fix')) + '</button></p>' : '') + '<div id="w3">' + esc(t('busy')) + '</div>');
    setTimeout(() => {
      if (open.id !== 'ways') return;
      const x = solve('X', c), a = solve('retire', c), y = solve('spend', c), I = g0('pay'), left = sum0 ? sum0.left : null;
      const rows = [['X', t('w3.X'), x === null ? null : t('w3.X.v', {x: money(x), d: money(x - p.X)}) + (left !== null ? ' ' + t(x - p.X <= left ? 'w3.ok' : 'w3.no', {l: money(Math.max(0, left))}) : ''), x],
        ['retire', t('w3.retire'), a === null ? null : t(a - p.retire === 1 ? 'w3.retire.v1' : 'w3.retire.v', {a, n: a - p.retire}), a], ['spend', t('w3.spend'), y === null || y <= 0 ? null : t('w3.spend.v', {x: money(y), d: money(p.spend - y)}), y]];
      $('w3').innerHTML = rows.map(([k, h, s, v]) => '<div class="go2"><p>' + esc(h) + '<small>' + esc(s || t('notPossible')) + '</small></p>' + (s ? tryBtn('data-lev="' + k + '" data-v="' + v + '"', h) : '') + '</div>').join('') + '<p class="sm" style="margin-top:10px">' + esc(t('w3.mix')) + '</p>';
    }, 30);
  }

  /* ---------- where the money is kept ---------- */
  const GROUPS = [['steady', 'pg.steady'], ['share', 'pg.share'], ['prop', 'pg.prop']];
  const bumpy = v => v <= 3 ? 1 : (v <= 12 ? 2 : (v <= 18 ? 3 : (v <= 30 ? 4 : 5)));
  const placeRow = (x, on, attr) => '<button type="button" class="prow' + (on ? ' on' : '') + '" ' + (attr || 'data-pl') + '="' + x.id + '" aria-pressed="' + !!on + '"><span class="pi" aria-hidden="true">' + x.icon + '</span><span class="pt"><b>' + esc(t('pl.' + x.id)) + '</b><small>' + esc(t('pl.' + x.id + '.d')) + '</small></span><span class="pb"><small>' + esc(t('bump.' + bumpy(x.v))) + '</small><i aria-hidden="true">' + '●'.repeat(bumpy(x.v)) + '<em>' + '●'.repeat(5 - bumpy(x.v)) + '</em></i></span></button>';
  // cur: the choice now; extra rows under the first list
  function placeList(cur, more){
    const top = PLACES.all.filter(x => x.top), mine = PLACES.by(cur);
    let h = (mine && !mine.top ? placeRow(mine, true) : '') + top.map(x => placeRow(x, x.id === cur)).join('');
    h += '<details class="more"' + (more ? ' open' : '') + '><summary>' + esc(t('pg.more')) + '</summary>' + GROUPS.map(([g, l]) => '<h4>' + esc(t(l)) + '</h4>' + PLACES.all.filter(x => x.grp === g).map(x => placeRow(x, x.id === cur)).join('')).join('') + '<p class="sm">' + esc(t('pg.other')) + '</p></details>';
    return h;
  }
  const rawFor = x => ({place: x.id, place2: '', placeMix: '', growth: x.g.toFixed(2), vol1: String(x.v), growth2: x.g2.toFixed(2), vol2: String(x.v2)});
  function openPlaces(){
    const raw = readRaw();
    openSheet('pl', t('pl.q'), '<p class="note">' + esc(t('pl.note')) + '</p>' + placeList(trial.place ? trial.place.raw.place : raw.place) +
      '<button type="button" class="prow" data-ed="split"><span class="pi" aria-hidden="true">🧺</span><span class="pt"><b>' + esc(t('pl.many')) + '</b><small>' + esc(t('pl.many.d')) + '</small></span><i>›</i></button>' +
      '<button type="button" class="prow" data-fold="fGrow"><span class="pi" aria-hidden="true">✎</span><span class="pt"><b>' + esc(t('pl.own')) + '</b><small>' + esc(t('pl.own.d')) + '</small></span><i>›</i></button>' +
      '<p class="sm">' + esc(t('pl.src')) + '</p>', {again: openPlaces});
  }
  function pickPlace(id){
    const x = place(id); trial.place = {raw: rawFor(x), name: t('pl.' + id)};
    back = []; closeSheet(); showTab('plan'); runTrial(); window.scrollTo(0, 0);
  }

  /* ---------- several places: each with its own amount, monthly top-up and stop rule ---------- */
  let sp = null, spDone = null;
  function openSplit(done){
    const raw = readRaw(), p = state.p;
    spDone = done || null;
    sp = splitOf(raw.placeMix);
    if (raw.place === 'split' && sp){
      // show the amounts the plan uses now
      const A = sp.reduce((s, h) => s + (+h.a || 0), 0), M = sp.reduce((s, h) => s + (+h.m || 0), 0);
      sp = sp.map(h => Object.assign({}, h, {a: A > 0 ? Math.round(p.start * h.a / A) : +h.a || 0, m: M > 0 ? Math.round(p.X * h.m / M) : +h.m || 0}));
    } else sp = [{p: place(raw.place) ? raw.place : 'world', a: Math.round(p.start), m: Math.round(p.X)}, {p: 'bank', a: 0, m: 0}];
    if (!done) openSheet('sp', t('sp.h'), '<div id="spBox"></div>', {again: () => openSplit()});
    drawSplit();
  }
  const ruleTxt = r => !r || !(r.v > 0) ? t('sp.r.none') : r.k === 'age' ? t('sp.r.age.v', {a: r.v}) : r.k === 'amt' ? t('sp.r.amt.v', {x: money(r.v)}) : (r.v === 1 ? t('sp.r.unit1.v') : t('sp.r.unit.v', {n: r.v}));
  function placeOpts(c){
    const o = x => '<option value="' + x.id + '"' + (x.id === c ? ' selected' : '') + '>' + x.icon + ' ' + esc(t('pl.' + x.id)) + '</option>';
    return PLACES.all.filter(x => x.top).map(o).join('') + GROUPS.map(([g, l]) => '<optgroup label="' + esc(t(l)) + '">' + PLACES.all.filter(x => x.grp === g).map(o).join('') + '</optgroup>').join('') + '<option value="own"' + (c === 'own' ? ' selected' : '') + '>✎ ' + esc(t('pl.own')) + '</option>';
  }
  function drawSplit(){
    const box = $('spBox'); if (!box) return;
    const inp = (i, k, v, l, suf) => '<label class="mini"><span>' + esc(l) + '</span><span class="box"><input data-sp="' + i + '" data-k="' + k + '" inputmode="decimal" autocomplete="off" value="' + (v === undefined || v === null || v === '' ? '' : (k === 'rv' || k === 'rp' ? group(v) : k === 'v' ? v : k === 'g' ? (+v || 0).toFixed(2) : num(+v || 0))) + '">' + (suf ? '<span class="suf">' + suf + '</span>' : '') + '</span></label>';
    box.innerHTML = '<p class="note">' + esc(t('sp.s')) + '</p>' + sp.map((h, i) => {
      const r = h.rule || {k: ''}, nm = x => x.n ? x.n : x.p === 'own' ? t('pl.own') : t('pl.' + x.p);
      return '<div class="spart">' + (h.n ? '<p class="spn">' + esc(h.n) + '</p>' : '') + '<div class="sphead"><span class="box"><select data-sp="' + i + '" data-k="p" aria-label="' + esc(t('sp.where')) + '">' + placeOpts(h.p) + '</select></span>' + (sp.length > 1 ? '<button type="button" class="xbtn" data-sprm="' + i + '" aria-label="' + esc(t('x.rm')) + '">✕</button>' : '') + '</div>' +
        '<div class="mini2">' + inp(i, 'a', h.a, t('sp.a')) + inp(i, 'm', h.m, t('sp.m')) + '</div>' + '<div class="mini2">' + inp(i, 'g', rateOf(h).g, t('sp.g'), '%') + (h.p === 'own' ? inp(i, 'v', h.v, t('sp.v'), '%') : '<p class="sm spg">' + esc(h.p === 'btc' ? t('sp.g.btc') : rateOf(h).f > 0 ? t('sp.g.f', {f: rateOf(h).f + '%'}) : t('sp.g.s')) + '</p>') + '</div>' +
        '<label class="mini"><span>' + esc(t('sp.r')) + '</span><span class="box"><select data-sp="' + i + '" data-k="rk"><option value="">' + esc(t('sp.r.none')) + '</option>' + ['age', 'amt', 'unit'].map(k => '<option value="' + k + '"' + (r.k === k ? ' selected' : '') + '>' + esc(t('sp.r.' + k)) + '</option>').join('') + '</select></span></label>' +
        (r.k ? '<div class="mini2">' + inp(i, 'rv', r.v, t('sp.r.' + r.k + '.l')) + (r.k === 'unit' ? inp(i, 'rp', r.price, t('sp.price')) : '') + '</div><label class="mini"><span>' + esc(t('sp.then')) + '</span><span class="box"><select data-sp="' + i + '" data-k="to"><option value="">' + esc(t('sp.spend')) + '</option>' + sp.map((x, j) => j === i ? '' : '<option value="' + j + '"' + (h.to !== undefined && h.to !== '' && +h.to === j ? ' selected' : '') + '>' + esc(t('sp.to', {n: nm(x)})) + '</option>').join('') + '</select></span></label>' : '') + '</div>';
    }).join('') + (sp.length < 10 ? '<button type="button" class="addbtn" id="spAdd">' + esc(t('sp.add')) + '</button>' : '') + '<p class="sptot" id="spTot"></p>' + (spDone ? '' : '<div class="btns"><button type="button" class="bigbtn" id="spSave">' + esc(t('sp.see')) + '</button></div>') + '<p class="sm">' + esc(t('sp.how')) + '</p>';
    splitTotal();
  }
  function splitTotal(){ const el = $('spTot'); if (el) el.textContent = t('sp.tot', {a: money(sp.reduce((s, h) => s + (+h.a || 0), 0)), m: money(sp.reduce((s, h) => s + (+h.m || 0), 0))}); }
  function spEdit(e){
    const el = e.target, i = +el.dataset.sp, k = el.dataset.k, h = sp[i]; if (!h) return;
    const n = parseFloat(String(el.value).replace(/[^0-9.\-]/g, '')) || 0;
    if (k === 'p'){ h.p = el.value; if (h.p === 'own'){ if (h.g === undefined || h.g === '') h.g = 7; if (h.v === undefined) h.v = 15; } else { delete h.g; delete h.v; } }
    else if (k === 'rk'){ if (el.value) h.rule = {k: el.value, v: '', price: ''}; else { delete h.rule; delete h.to; } }
    else if (k === 'rv') h.rule.v = n; else if (k === 'rp') h.rule.price = n; else if (k === 'to') h.to = el.value === '' ? '' : +el.value;
    else if (k === 'g'){ if (String(el.value).trim() === '' && h.p !== 'own') delete h.g; else h.g = clamp(n, -10, 40); }
    else h[k] = n;
    if (el.tagName === 'SELECT') drawSplit(); else splitTotal();
  }
  // the split as saved inputs; growth after you stop work is one calmer mix, weighted by how much is in each
  function splitRaw(){
    const A = sp.reduce((s, h) => s + (+h.a || 0), 0), M = sp.reduce((s, h) => s + (+h.m || 0), 0), w = h => ((+h.a || 0) + (+h.m || 0) * 120) || 1, W = sp.reduce((s, h) => s + w(h), 0);
    const av = f => Math.round(sp.reduce((s, h) => s + w(h) * rateOf(h)[f], 0) / W * 10) / 10;
    const av2 = f => (sp.reduce((s, h) => s + w(h) * rateOf(h)[f], 0) / W).toFixed(2);
    return {place: 'split', place2: '', placeMix: JSON.stringify(sp), start: num(A), monthly: num(M), growth: av2('g'), vol1: String(av('v')), growth2: av2('g2'), vol2: String(av('v2'))};
  }
  function saveSplit(){
    trial = {place: {raw: splitRaw(), name: splitName(sp)}};
    back = []; closeSheet(); showTab('plan'); runTrial(); window.scrollTo(0, 0);
  }

  /* ---------- investments kept in Money Tracking ---------- */
  // The app hands over each investment on its own: [{id, name, value, monthly, kind, by, mine}] in its main currency. Here someone ticks the ones
  // that are for later in life and says what each is most like. In the split each keeps its id (src) and name (n), so its value can be
  // brought up to date later without losing the rest. by: whose it is, when it's shared from another phone.
  // mine: {value, monthly} of this person's own part, when it's owned together. value and monthly are then the whole account's, which is
  // what counts unless they pick “only my part” (kept in the split as mine: 1).
  function appHoldings(){
    if (!HOST || !HOST.holdings) return [];
    try { return HOST.holdings().filter(h => h.value > 0); } catch(e){ return []; }
  }
  const cut = (h, mine) => mine && h.mine ? h.mine : h;
  // what a name most likely is, or null when it doesn't say
  const KINDS = [['btc', /bitcoin|\bbtc\b|บิตคอยน์|บิทคอยน์/i], ['gold', /\bgold\b|ทอง/i], ['ndx', /nasdaq|\bqqqm?\b|\bndx\b/i], ['sp500', /s\s?&\s?p|\bsp\s?500|us\s?500|\bvoo\b|\bspy\b|\bivv\b/i],
    ['reit', /\breits?\b|property|อสังหา/i], ['mmf', /money market|\bmmf\b|ตลาดเงิน/i], ['thbond', /thai bond|ตราสารหนี้|พันธบัตร/i], ['bond', /\bbonds?\b|treasur|\bbndw?\b/i],
    ['em', /emerging|china|vietnam|india|\bvwo\b|เวียดนาม|จีน|อินเดีย/i], ['set', /\bSET\s?(50|100)?\b|\bTDEX\b|\b[Tt]hai (shares|stocks|equity)|หุ้นไทย/], ['world', /world|global|\bvt\b|\bvwra\b|acwi|หุ้นโลก/i],
    ['mix', /60\s?\/\s?40|balanced|provident|\bpvd\b|กองทุนสำรองเลี้ยงชีพ|\baor\b/i], ['deposit', /fixed deposit|ฝากประจำ/i], ['bank', /savings account|ออมทรัพย์/i]];
  const guessKind = h => PLACES.by(h.kind) ? h.kind : (KINDS.find(([, re]) => re.test(h.name)) || [null])[0];
  let ap = null;
  const inSetup = () => !$('setup').hidden;
  // the places the plan uses now, with the amounts it uses now
  function partsNow(){
    if (inSetup()) return ui.a.place === 'split' ? (sp || ui.a.split || []) : [];
    const raw = readRaw(), p = state.p, ps = raw.place === 'split' ? splitOf(raw.placeMix) : null;
    if (!ps) return p.start > 0 || p.X > 0 ? [Object.assign({p: PLACES.by(raw.place) ? raw.place : 'own', a: Math.round(p.start), m: Math.round(p.X)}, PLACES.by(raw.place) ? {} : {g: g0('growth') || 0, v: g0('vol1') || 0})] : [];
    const A = ps.reduce((s, h) => s + (+h.a || 0), 0), M = ps.reduce((s, h) => s + (+h.m || 0), 0);
    return ps.map(h => Object.assign({}, h, {a: A > 0 ? Math.round(p.start * h.a / A) : +h.a || 0, m: M > 0 ? Math.round(p.X * h.m / M) : +h.m || 0}));
  }
  function openApp(){
    const now = partsNow(), linked = now.some(h => h.src);
    ap = {now, keep: linked, rest: now.filter(h => !h.src), stopped: inSetup() ? !!ui.a.stopped : state.p.stopped,
      rows: appHoldings().map(h => { const was = now.find(x => x.src === h.id), k = guessKind(h), mine = !!(was && was.mine && h.mine);
        return {id: h.id, name: h.name, by: h.by, h, mine, value: Math.round(cut(h, mine).value), was, sure: !!was || !!k, on: linked ? !!was : !h.by, p: was ? was.p : k || 'mix', m: was ? was.m : Math.round(cut(h, mine).monthly || 0)}; })};
    openSheet('ap', t('ap.h'), '<div id="apBox"></div>', {again: () => { openSheet('ap', t('ap.h'), '<div id="apBox"></div>', {replace: true}); drawApp(); }});
    drawApp();
  }
  const apRest = () => ap.rest.reduce((s, h) => s + (+h.a || 0), 0);
  function drawApp(){
    const box = $('apBox'); if (!box) return;
    box.innerHTML = '<p class="note">' + esc(t('ap.s')) + '</p>' + ap.rows.map((r, i) => '<div class="spart"><label class="tog"><input type="checkbox" data-ap="' + i + '" data-k="on"' + (r.on ? ' checked' : '') + '> <span><b>' + esc(r.name) + '</b><small>' + esc(join([money(r.value), r.by ? t('ap.by', {n: r.by}) : ''], ' · ')) + '</small></span></label>' +
      (r.on ? (r.h.mine ? '<label class="mini"><span>' + esc(t('ap.whose')) + '</span><span class="box"><select data-ap="' + i + '" data-k="w">' + ['all', 'mine'].map(k => '<option value="' + k + '"' + ((k === 'mine') === r.mine ? ' selected' : '') + '>' + esc(t('ap.' + k, {x: money(Math.round(cut(r.h, k === 'mine').value))})) + '</option>').join('') + '</select></span></label>' : '') +
        '<label class="mini"><span>' + esc(t('ap.kind')) + '</span><span class="box"><select data-ap="' + i + '" data-k="p">' + placeOpts(r.p) + '</select></span></label>' +
        (ap.stopped ? '' : '<label class="mini side"><span>' + esc(t('sp.m')) + '</span><span class="box"><input data-ap="' + i + '" data-k="m" inputmode="decimal" autocomplete="off" value="' + num(r.m) + '"></span></label>') + (r.sure ? '' : '<p class="sm">' + esc(t('ap.check')) + '</p>') : '') + '</div>').join('') +
      (apRest() > 0 ? '<label class="tog"><input type="checkbox" id="apKeep"' + (ap.keep ? ' checked' : '') + '> <span>' + esc(t('ap.keep', {x: money(apRest())})) + '<small>' + esc(t('ap.keep.s')) + '</small></span></label>' : '') +
      '<p class="sptot" id="apTot"></p><p class="sm" id="apStay"></p><p class="warn" id="apErr" role="alert"></p><div class="btns"><button type="button" class="bigbtn" id="apGo">' + esc(t(inSetup() ? 'ap.use' : 'sp.see')) + '</button></div>' + (ap.stopped ? '' : '<p class="sm">' + esc(t('ap.m')) + '</p>');
    apTotal();
  }
  function apTotal(){
    const ps = apParts(), M = ps.reduce((s, h) => s + h.m, 0), X = inSetup() ? 0 : state.p.X;
    $('apTot').textContent = ap.stopped ? t('ap.tot', {a: money(ps.reduce((s, h) => s + h.a, 0))}) : t('sp.tot', {a: money(ps.reduce((s, h) => s + h.a, 0)), m: money(M || X)});
    $('apStay').textContent = ps.length && !M && X > 0 ? t('ap.stay', {x: money(X)}) : '';
    $('apErr').textContent = '';
  }
  // the split this makes: the ticked ones, then what was typed here before if it stays
  function apParts(){
    const from = [], ps = [];
    const add = (h, old) => { if (h.p === 'own'){ if (h.g === undefined) h.g = 7; if (h.v === undefined) h.v = 15; } from.push(old); ps.push(h); };
    ap.rows.filter(r => r.on).forEach(r => { const w = r.was, h = {p: r.p, n: r.name, src: r.id, a: r.value, m: ap.stopped ? 0 : r.m}; if (r.mine) h.mine = 1;
      if (w){ if (w.p === r.p) ['g', 'v'].forEach(k => { if (w[k] !== undefined) h[k] = w[k]; }); if (w.rule){ h.rule = w.rule; h.to = w.to; } } add(h, w); });
    if (ap.keep) ap.rest.forEach(h => add(Object.assign({}, h), h));
    // where the money goes after a stop rule was kept as a row number, so point it at the same place in the new list
    ps.forEach(h => { if (h.to === undefined || h.to === '' || h.to === null) return; const k = from.indexOf(ap.now[+h.to]); if (k < 0) delete h.to; else h.to = k; });
    return ps;
  }
  function apEdit(e){
    const el = e.target, r = ap.rows[+el.dataset.ap], k = el.dataset.k;
    if (k === 'm'){ r.m = Math.max(0, parseFloat(el.value.replace(/[^0-9.]/g, '')) || 0); return apTotal(); }
    if (k === 'p'){ r.p = el.value; r.sure = true; }
    else if (k === 'w'){
      // the monthly amount follows, unless they typed their own
      const m = () => Math.round(cut(r.h, r.mine).monthly || 0), same = r.m === m();
      r.mine = el.value === 'mine'; r.value = Math.round(cut(r.h, r.mine).value); if (same) r.m = m();
    } else r.on = el.checked;
    const top = $('sheetIn').scrollTop; drawApp(); $('sheetIn').scrollTop = top;
    const f = $('apBox').querySelector('[data-ap="' + el.dataset.ap + '"][data-k="' + k + '"]'); if (f) f.focus({preventScroll: true});
  }
  function apGo(){
    const ps = apParts();
    if (!ps.some(h => h.src)){ $('apErr').textContent = t('ap.none'); return; }
    if (inSetup()){
      const A = ui.a; keepTyped(); A.place = 'split'; A.split = ps; A.saved = ps.reduce((s, h) => s + h.a, 0); A.add = ps.reduce((s, h) => s + h.m, 0);
      sp = null; ui.step = STEPS.indexOf('where'); closeSheet(); document.body.classList.add('noscroll'); return saveStep();
    }
    const X = state.p.X, A = ps.reduce((s, h) => s + h.a, 0), raw = readRaw();
    // nothing typed for each month: what the plan adds now stays, shared out by size
    if (!ps.some(h => h.m > 0)) ps.forEach(h => { h.m = Math.round(A > 0 ? X * h.a / A : X / ps.length); });
    sp = ps; const r = splitRaw();
    // a growth rate typed or picked for after they stop work isn't ours to change
    if (raw.place2 || !laterIsGuess(raw)) ['place2', 'growth2', 'vol2'].forEach(k => { delete r[k]; });
    if (ap.stopped) delete r.monthly;
    trial = {place: {raw: r, name: splitName(ps)}};
    back = []; closeSheet(); showTab('plan'); runTrial(); window.scrollTo(0, 0);
  }
  // the button under “Your numbers”: the first time to bring them in, later to say when the app's values have moved on
  function paintApp(){
    const b = $('apBtn'), hs = appHoldings(); b.hidden = !hs.length || !!trial.place;
    if (b.hidden) return;
    const mine = partsNow().filter(h => h.src), a = mine.reduce((s, h) => s + h.a, 0), v = mine.reduce((s, h) => { const x = hs.find(y => y.id === h.src); return s + (x ? cut(x, h.mine).value : 0); }, 0);
    b.textContent = mine.length && Math.abs(v - a) > Math.max(1, a * 0.005) ? t('ap.upd', {a: money(a), b: money(v)}) : t(mine.length ? 'ap.again' : 'ap.btn');
  }

  /* ---------- the same plan in each place ---------- */
  let cmp = null, cmpRun = 0;
  function openCompare(){
    const raw = readRaw(), cur = place(raw.place) ? raw.place : null;
    if (!cmp) cmp = ['bank', 'mix', 'world', 'gold'];
    let ids = cmp.filter(x => x !== cur); if (cur && ids.length < 4 && cmp.includes(cur) && !ids.includes('sp500')) ids = ids.concat('sp500');
    const all = PLACES.all.map(x => x.id).filter(x => ids.includes(x));
    openSheet('cmp', t('ln.else'), '<p><b>' + esc(t('cm.calm')) + '</b></p><p class="note">' + esc(t('cm.s')) + '</p><div id="cmBox"></div><button type="button" class="btn2 lg" id="cmPick">' + esc(t('cm.pick')) + '</button><p class="sm" style="margin-top:12px">' + esc(t('cm.f')) + '</p>', {again: openCompare});
    const p0 = state.p, mine = ++cmpRun, rows = [{id: null, name: t('cm.yours', {n: placeName(raw)})}].concat(all.map(id => ({id, name: t('pl.' + id)})));
    const draw = () => {
      const low = weak(), lo = p0.retire, hi = low ? Math.min(105, Math.max(lo + 10, ...rows.map(r => r.st ? Math.min(r.st.good, 105) + 1 : 0))) : 105, at = a => clamp((Math.min(a, hi) - lo) / (hi - lo), 0, 1) * 100;
      if (open.id !== 'cmp') return;
      $('cmBox').innerHTML = rows.map(r => '<div class="cmr"><p><b>' + esc(r.name) + '</b><span>' + (r.st ? esc(low ? t('cm.mid', {a: ageOut(r.st.mid) && r.st.mid < 100 ? ageOut(r.st.mid) : t('cm.past')}) : t('cm.c', {c: pc(r.st.chance)})) : esc(t('busy'))) + '</span></p>' + (r.st ? '<div class="cmb"><b style="left:' + at(r.st.bad) + '%;right:' + (100 - at(r.st.good)) + '%"></b><i style="left:' + clamp(at(r.st.mid), 2, 98) + '%"></i></div><small>' + esc(t('cm.t', {a: ageOut(r.st.bad) && r.st.bad < 100 ? ageOut(r.st.bad) : t('cm.past'), b: r.st.good < 100 ? ageOut(r.st.good) : t('cm.past')})) + '</small>' + ((r.id || cur) === 'btc' && rows.every(x => x.st) ? bothSides(r.st, rows.filter(x => (x.id || cur) !== 'btc').map(x => x.st), p0, r.id ? rows[0].st : null) : '') : '<div class="cmb"></div>') + '</div>').join('') +
        '<div class="cms"><span>' + lo + '</span><span>' + Math.round((lo + Math.min(hi, 100)) / 2) + '</span><span>' + (hi > 100 ? '100+' : Math.round(hi)) + '</span></div>';
    };
    rows[0].st = st0; draw();
    const step = i => { if (mine !== cmpRun || open.id !== 'cmp' || i >= rows.length) return;
      const x = place(rows[i].id), p = parse(Object.assign(readRaw(), rawFor(x))); rows[i].st = market(p).run(p.X); draw(); setTimeout(() => step(i + 1), 0); };
    setTimeout(() => step(1), 40);
  }
  // Bitcoin, honestly: why people hope for it and what it usually does, from this person's own plan. Never a lecture.
  // own: the plan as it is now, when it isn't in Bitcoin already
  function bothSides(st, others, p, own){
    const cap = a => Math.min(a, 100), far = a => a < 100 ? t('bs2.to', {a: Math.floor(a)}) : t('bs2.past'), mid = f => others.map(f).sort((a, b) => a - b)[Math.floor(others.length / 2)], typical = mid(x => cap(x.mid)), chances = mid(x => x.chance);
    const usual = join([t('bs2.mid', {m: far(st.mid)}), cap(st.mid) < typical - 2 ? t('bs2.less') : st.chance < chances - 0.05 ? t('bs2.lessC') : cap(st.mid) <= typical + 2 ? t('bs2.same') : '',
      st.bad - p.retire < 0.75 ? t('bs2.gone') : t('bs2.bad', {b: far(st.bad)}), t('bs2.fail', {c: pc(1 - st.chance)}), own && own.chance > st.chance + 0.02 ? t('bs2.own', {a: pc(own.chance), b: pc(st.chance)}) : '']);
    return '<div class="sides"><p><b>' + esc(t('bs2.h1')) + '</b> ' + esc(t('bs2.up', {g: far(st.good)})) + '</p><p><b>' + esc(t('bs2.h2')) + '</b> ' + esc(usual) + '</p>' + luck(st, own ? own.chance : chances) + (sum0 && sum0.dear ? '<p>' + esc(t('bs2.debt', {r: pct(sum0.dear / 100)})) + '</p>' : '') + (weak() ? '<p>' + esc(t(p.stopped ? 'bs2.sureS' : 'bs2.sure')) + '</p>' : '') + '</div>';
  }
  // when Bitcoin's chance comes out higher, it's the swings: a few futures win big. Say so beside the number.
  const luck = (st, other) => st.chance > other + 0.01 ? '<p>' + esc(join([t('bs2.luck'), st.chance < 0.5 ? t('bs2.luck2') : '', t('bs2.lose')])) + '</p>' : '';
  function pickCompare(){
    const full = cmp.length >= 6;
    openSheet('cmpick', t('cm.pick'), '<p class="note">' + esc(t('cm.pick.s', {n: cmp.length})) + '</p>' + PLACES.all.map(x => '<button type="button" class="prow' + (cmp.includes(x.id) ? ' on' : '') + '" data-cm="' + x.id + '" aria-pressed="' + cmp.includes(x.id) + '"' + (full && !cmp.includes(x.id) ? ' disabled' : '') + '><span class="pi" aria-hidden="true">' + x.icon + '</span><span class="pt"><b>' + esc(t('pl.' + x.id)) + '</b></span></button>').join('') + '<div class="btns"><button type="button" class="bigbtn" data-pane="compare">' + esc(t('cm.show')) + '</button></div>', {again: pickCompare});
  }

  /* ---------- the graphs and “how sure is this?” ---------- */
  // The sweet spot: where 1% more starts to cost over twice what it did over the first 10% (from 50%, or from what you have already).
  function sweetSpot(S){
    const c0 = S.chanceAt(0), from = Math.max(0.5, Math.ceil(c0 * 100 + 1e-9) / 100);
    if (from > 0.85) return {top: true, c0};
    const at = c => S.amount(Math.round(c * 1000) / 1000, 100, true), x0 = at(from), x1 = at(from + 0.1);
    if (x0 === null || x1 === null) return {none: true, from};
    const base = (x1 - x0) / 10;
    for (let c = Math.round(from * 100) + 10; c <= 97; c++){
      const u = at((c + 2) / 100), d = at((c - 2) / 100);
      if (u === null) break;
      if ((u - d) / 4 > 2 * base) return {c: c / 100, X: at(c / 100), from};
    }
    return {none: true, from};
  }
  function paintEnough(){
    const p = state.p, has = !!st0;
    $('pEnough').querySelectorAll('.chart, .sttab').forEach(el => { el.hidden = !has || !payChart && el.classList.contains('chart'); });
    if (!has){ $('stSweet').textContent = t('ans.none'); $('stRule').textContent = ''; return; }
    const sw = sweetSpot(S0), T = TARGETS.map(c => ({c, X: amountFor(p, c)}));
    $('stSweet').textContent = sw.top ? t('st.sweetTop', {c: pc(sw.c0)}) : (sw.none ? t('st.sweetNone') : t('st.sweet', {x: money(tidy(sw.X)), c: Math.round(sw.c * 100) + '%'}));
    $('stRule').textContent = sw.top ? '' : t('st.rule', {a: Math.round(sw.from * 100) + '%', b: Math.round(sw.from * 100 + 10) + '%'});
    $('stTargets').innerHTML = '<div class="strow sthead">' + ['st.c1', 'st.c2', 'st.c3', 'st.c4'].map(k => '<span>' + esc(t(k)) + '</span>').join('') + '</div>' + T.map((g, i) => {
      if (g.X === null) return '<div class="strow off"><span>' + Math.round(g.c * 100) + '%</span><span>' + esc(t('notPossible')) + '</span><span>–</span><span>–</span></div>';
      const d = g.X - p.X, prev = i ? T[i - 1] : null, each = prev && g.X > 0 && prev.X > 0 ? money((g.X - prev.X) / ((g.c - prev.c) * 100)) : '–';
      return '<button type="button" class="strow" data-lev="X" data-v="' + g.X + '"><span>' + Math.round(g.c * 100) + '%</span><span>' + (g.X === 0 ? esc(t('st.any')) : money(g.X)) + '</span><span>' + (Math.abs(d) < 0.5 ? esc(t('st.now')) : (d > 0 ? '+' : '−') + money(Math.abs(d))) + '</span><span>' + each + '</span></button>';
    }).join('');
    if (!payChart) return;
    const C = potChart.$colours, max = Math.max(tidy((T[6].X || T[5].X || T[0].X || 1000) * 1.1), tidy(p.X * 1.1), 100), v = [{x: p.X, label: t('st.you'), color: C.stop}];
    if (sw.X) v.push({x: sw.X, label: t('st.sweetTag'), color: C.s1});
    payChart.data.datasets[0].data = Array.from({length: 81}, (_, i) => ({x: max * i / 80, y: S0.near(max * i / 80) * 100}));
    payChart.data.datasets[1].data = T.filter(g => g.X).map(g => ({x: g.X, y: S0.chanceAt(g.X) * 100}));
    payChart.options.scales.x.min = 0; payChart.options.scales.x.max = max;
    payChart.$mk = {tagText: C.surface, labelBg: C.bg, vlines: v, hlines: []}; payChart.update('none');
  }
  function paintStop(){
    const {p, R} = state;
    $('stPickBox').hidden = !st0 || xTotal(p) <= 0 || p.years < 1; $('stPick').innerHTML = '';
    if (!st0){ $('stStop').textContent = t('ans.none'); return; }
    if (!R.stops){ $('stStop').textContent = t('busy'); return; }
    const freedBy = from => { let s = 0; for (let m = from; m < p.years * 12; m++){ const v = R.keep.co[m]; s += unitCash ? v * Math.pow(1 + p.infl, (m + 1) / 12) : v; } return s; };
    // the age picked on the slider
    const c = R.stops[R.N];
    $('stPick').innerHTML = '<p class="stbig"><b>' + pc(c) + '</b> ' + esc(t('st.pick')) + '</p><p class="sm">' + esc(R.N >= p.years ? t('st.pickAll', {r: p.retire}) : t('st.pickS', {f: outOf(c), c: pc(st0.chance), r: p.retire, m: money(freedBy(R.N * 12))})) + '</p>';
    let txt;
    if (xTotal(p) <= 0) txt = t('st.stopZero');
    else if (st0.chance < PASS) txt = t('st.stopLow');
    else if (R.m1 === null) txt = t('st.stopNever', {r: p.retire});
    else {
      txt = t(R.m1 === 0 ? 'st.stopNow' : 'st.stopAt', {a: p.age + R.m1 / 12, b: pc(R.stops[R.m1 / 12]), c: pc(st0.chance), r: p.retire, m: money(freedBy(R.m1))});
    }
    $('stStop').textContent = txt; $('stStopRule').hidden = R.m1 === null;
    if (!stopChart) return;
    const C = potChart.$colours;
    stopChart.data.datasets[0].data = R.stops.map((y, i) => ({x: p.age + i, y: y * 100}));
    stopChart.options.scales.x.min = p.age; stopChart.options.scales.x.max = p.retire;
    stopChart.$mk = {tagText: C.surface, labelBg: C.bg, vlines: (R.m1 === null || R.m1 === R.N * 12 ? [] : [{x: p.age + R.m1 / 12, label: t('st.stopTag', {a: p.age + R.m1 / 12}), color: C.s1}]).concat({x: p.age + R.N, label: t('st.pickTag', {a: p.age + R.N}), color: C.stop}), hlines: []}; stopChart.update('none');
  }
  function paintSure(){
    const {p, R} = state;
    if (!st0){ $('sureTop').innerHTML = '<p>' + esc(t('ans.none')) + '</p>'; return; }
    const row = (a, b) => '<div class="fact"><span>' + esc(a) + '</span><b>' + esc(b) + '</b></div>', all = st0.n[100] >= 10000;
    const body = low => '<p class="md">' + esc(all ? t('su.all') : t('su.s', {n: st0.n[100].toLocaleString('en-GB')})) + '</p><p class="md">' + esc(t('su.p')) + '</p>' + row(t('su.low'), low) + row(t('su.bad'), st0.bad < 100 ? t('goneAt', {a: ageOut(st0.bad)}) : t('su.past')) +
      row(t('su.mid'), isFinite(st0.mid) && st0.mid < 130 ? t('goneAt', {a: ageOut(st0.mid)}) : t('su.past')) + row(t('su.never'), pc(st0.n.never / 10000)) +
      '<div id="spParts"></div><button type="button" class="row1" data-fold="fGrow"><span>' + esc(t('su.change')) + '</span><small>›</small></button><p class="sm">' + esc(t('su.small')) + '</p>';
    $('sureTop').innerHTML = body('…'); const mine = token;
    setTimeout(() => {
      if (mine !== token || open.id !== 'pSure') return;
      const lp = lower(p, 0.01); $('sureTop').innerHTML = body(pc(market(lp).run(lp.X).chance));
      if (S0.parts && p.parts){
        const ps = S0.parts(p.X), H = p.years * 12;
        $('spParts').innerHTML = '<h3>' + esc(t('pt.h', {a: p.retire})) + '</h3><p class="note">' + esc(t('pt.s', {u: unitWords()})) + '</p>' + ps.map((x, i) => { const h = p.hold[i];
          return '<div class="ptr"><b>' + esc(h.id === 'partner' ? t('ad.two') : h.id === 'own' ? t('pl.own') : t('pl.' + h.id)) + '</b><div>' + [['pt.bad', x.bad], ['pt.mid', x.mid], ['pt.good', x.good]].map(([k, v]) => '<span><small>' + esc(t(k)) + '</small>' + esc(mon(p, v, H)) + '</span>').join('') + '</div>' +
            (h.rule ? '<small>' + esc(x.stop !== null ? t('pt.stop', {a: Math.round(x.stop), r: ruleTxt(p.parts[h.part].rule)}) : t('pt.nostop')) + '</small>' : '') + '</div>'; }).join('');
      }
      renderMC(p, R, Object.assign({}, st0, {fan: S0.fan(p.X)}));
    }, 30);
  }

  /* ---------- My details: summaries, one-tap answers ---------- */
  function renderDetails(p, raw){
    const S = (id, x) => { $(id + 'S').textContent = x; }, miss = sum0 ? sum0.missing : [], st = keys => { const m = miss.filter(k => keys.includes(k)).length, b = ITEMS.filter(i => keys.includes(i.key) && i.st === 'bad').length; return m ? t('ds.miss', {n: m}) : (b ? t('ds.look', {n: b}) : t('ds.ok')); };
    S('fPlan', t(p.noRetire ? 'ds.youN' : p.stopped ? 'ds.youS' : p.keeps ? 'ds.youK' : 'ds.you', {a: p.age, r: p.retire}));
    S('fSave', t('ds.save', {a: money(p.start), m: money(p.X)}));
    S('fInc', p.incomes.length ? String(p.incomes.length) : t('none')); S('fOne', p.oneoffs.length ? String(p.oneoffs.length) : t('none'));
    S('fSteps', p.steps.length ? String(p.steps.length) : t('none')); S('fTwo', t(p.two ? 'on' : 'off'));
    S('fMonth', st(['Left', 'Rate', 'Cash'])); S('fDebt', (g0('sDebtPay') || g0('sDebt')) ? st(['Debt', 'Other', 'Exp']) : t('none'));
    S('fLife', st(['Job', 'House', 'HomePay', 'Car', 'CarPay', 'CarNeed', 'Deps', 'Kids', 'School', 'KidCost', 'Big', 'BigPay', 'Will'])); S('fIns', st(['Health', 'Life', 'HomeIns', 'CarIns', 'Income', 'Critical', 'Accident']));
    $('fees').placeholder = p.feeAuto && Math.max(p.fees, p.feesR) > 0 ? String(Math.round((p.stopped ? p.feesR : p.fees) * 10000) / 100) : t('none');
    ['growth', 'vol1'].forEach(k => { $(k).closest('.field').hidden = !!p.parts; }); S('fGrow', t(p.parts ? 'ds.growN' : p.growth === p.growthR ? 'ds.grow1' : 'ds.grow', {a: pctG(p.growth), b: pctG(p.growthR), c: pctG(p.infl)})); S('fSet', '');
    document.querySelectorAll('.placenow').forEach(el => { el.textContent = placeName(raw); });
    const p2 = place(raw.place2); document.querySelectorAll('.placenow2').forEach(el => { el.textContent = p2 ? t('pl.' + p2.id) : t('pl.after.now', {g: pctG(p.growthR)}); });
  }
  // choices show as buttons; the select underneath keeps the answer
  function buildChips(){
    document.querySelectorAll('.set select').forEach(s => {
      const d = document.createElement('div'); d.className = 'chips'; d.dataset.for = s.id; d.setAttribute('role', 'group'); d.setAttribute('aria-label', s.closest('.field').querySelector('label').textContent);
      d.innerHTML = Array.from(s.options).filter(o => o.value).map(o => '<button type="button" data-v="' + o.value + '" aria-pressed="false">' + esc(o.textContent) + '</button>').join('');
      s.closest('.box').after(d); s.closest('.box').classList.add('gone');
    });
  }
  const syncChips = () => document.querySelectorAll('.chips').forEach(d => { const v = $(d.dataset.for).value; d.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v))); });
  const FOLD_OF = {Left: 'fMonth', Rate: 'fSave', Debt: 'fDebt', Cash: 'fMonth', Other: 'fDebt', Exp: 'fDebt', Fit: 'fSave', Sp: 'fPlan', Health: 'fIns', Life: 'fIns', HomeIns: 'fIns', CarIns: 'fIns', Income: 'fIns', Critical: 'fIns', Accident: 'fIns'};
  function goFold(id, field){
    closeSheet(); showTab('det');
    const d = $(id); d.open = true;
    if (id === 'fInc' && !state.p.incomes.length && rowCount(readRaw(), 'in') < 1) addRow('in');
    if (id === 'fTwo') { /* the tick box is right there */ }
    requestAnimationFrame(() => { (field && $(field) ? $(field) : d).scrollIntoView({block: 'start', behavior: 'smooth'}); });
  }
  function fix(k){ if (k === 'ways') return openWays(); goFold(FOLD_OF[k] || 'fLife', $('fd' + k) ? 'fd' + k : null); }
  const openLand = () => openSheet('land', t('add.land'), '<p class="md">' + esc(t('ld.s')) + '</p>' + rowHtml('fInc', t('ld.rent'), t('ld.rent.s'), 'data-fold') + rowHtml('fOne', t('ld.sell'), t('ld.sell.s'), 'data-fold') + '<p class="sm">' + esc(t('ld.note')) + '</p>');
  const openAdd = () => openSheet('add', t('add.h'), [['fInc', 'add.inc'], ['fOne', 'add.one'], ['land', 'add.land'], ['fTwo', 'add.two'], ['fDebt', 'add.debt'], ['fSteps', 'add.steps'], ['fMonth', 'add.month'], ['fLife', 'add.life'], ['fIns', 'add.ins'], ['fGrow', 'add.grow']].map(([k, a]) => rowHtml(k, t(a), t(a + '.s'), k === 'land' ? 'data-pane' : 'data-fold')).join(''));

  /* ---------- Quests ---------- */
  let showGood = false;
  function sortChecks(){
    const st = {}; ITEMS.forEach(i => { st[i.key] = i.st; });
    let good = 0;
    $('checksAll').querySelectorAll('.check').forEach(el => { const s = st[el.id.slice(2)] || 'na'; el.style.order = {bad: 1, ok: 2, na: 3, good: 4}[s]; el.classList.toggle('fine', s === 'good'); if (s === 'good' && !el.hidden) good++; });
    $('checksAll').classList.toggle('all', showGood);
    const b = $('showGood'); b.hidden = !good; b.setAttribute('aria-expanded', String(showGood)); b.textContent = t(showGood ? 'q.hideGood' : 'q.showGood', {n: good});
    $('checksNote').textContent = t('q.why.s');
  }
  // small quests for a plan that's just starting: things that can really be finished
  function renderSmall(p){
    const el = $('smallQuests'); $('rpgReal').textContent = realLine(); $('rpgUp').textContent = sum0 && sum0.n !== null ? t('mv.' + sum0.n) : '';
    // a weak plan gets these instead of the long list of what isn't enough
    if (weak()){ $('rpgNextNote').textContent = ''; $('rpgCheerNote').textContent = ''; }
    // no praise for what hasn't been answered yet
    if (g0('pay') === null) $('rpgGood').textContent = '';
    if (!weak() || p.noRetire){ el.innerHTML = ''; return; }
    const S = (g0('sSpend') || 0) + (sum0 ? sum0.DP : 0), C = g0('sCash') || 0, mth = new Date().toISOString().slice(0, 7), n = ui.months.length, done = ui.months.includes(mth), rows = [];
    const ft = firstThing();
    if (ft) rows.push([ft.h, ft.s, 'data-fold="' + ft.k + '"', t('ft.see'), false]);
    if (canEarn(p) && S0) rows.push([t('sq.earn'), t('sq.earn.s'), 'data-pane="earn"', t('ft.see'), false]);
    rows.push([t('sq.pen'), t(p.incomes.length ? 'sq.pen.d' : 'sq.pen.s'), p.incomes.length ? '' : 'data-fold="fInc"', p.incomes.length ? '✓' : t('wy.add'), !!p.incomes.length]);
    if (S > 0) rows.push([t('sq.cash'), C >= S ? t('sq.cash.d') : t('sq.cash.s', {a: money(C), b: money(S)}), C >= S ? '' : 'data-fold="fMonth"', C >= S ? '✓' : t('sq.upd'), C >= S]);
    if (p.X > 0 && !ft) rows.push([t('sq.keep', {x: money(p.X)}), n >= 6 ? t('sq.keep.d') : t('sq.keep.s', {n}), n >= 6 || done ? '' : 'data-month', n >= 6 ? '✓' : (done ? '✓ ' + n + '/6' : t('sq.did')), n >= 6 || done, n < 6]);
    el.innerHTML = '<h3>' + esc(t('sq.h')) + '</h3><p class="note">' + esc(t('sq.s')) + '</p>' + rows.map(([a, b, at, l, ok, more]) => '<div class="go2"><p>' + esc(a) + '<small>' + esc(b) + (more ? ' <button type="button" class="linkbtn" data-month="past">' + esc(t('sq.past')) + '</button>' : '') + '</small></p>' + (at ? '<button type="button" class="btn2" ' + at + ' aria-label="' + esc(l + ': ' + a) + '">' + esc(l) + '</button>' : '<span class="tick' + (ok ? ' on' : '') + '">' + esc(l) + '</span>') + '</div>').join('');
  }

  /* ---------- journeys: several plans, each with its own name ---------- */
  const JOURNEYS = 'paying-in-journeys-v1';
  const loadJ = () => { try { const j = JSON.parse(localStorage.getItem(JOURNEYS) || 'null'); if (j && Array.isArray(j.list)) return j; } catch(e){} return {cur: null, list: []}; };
  const saveJ = j => { try { localStorage.setItem(JOURNEYS, JSON.stringify(j)); } catch(e){} };
  // the journey on screen, kept up to date in the list
  function keepJourney(name){
    if (ui.example || !ui.done) return;
    const j = loadJ();
    let x = j.list.find(y => y.id === j.cur);
    if (!x){ x = {id: 'j' + Date.now().toString(36), name: name || t('jr.first')}; j.list.push(x); j.cur = x.id; }
    if (name) x.name = name;
    x.raw = readRaw(); x.answers = ui.answers; x.met = ui.met; x.months = ui.months; x.at = Date.now();
    x.n = sum0 ? sum0.n : null; x.c = st0 ? (weak() ? 'to ' + (ageOut(st0.mid) || '100+') : pc(st0.chance)) : '';
    saveJ(j);
  }
  function openJourneys(){
    keepJourney();
    const j = loadJ();
    openSheet('jr', t('jr.h'), '<p class="note">' + esc(t('jr.s')) + '</p>' + j.list.map(x => '<div class="jrow' + (x.id === j.cur && !ui.example ? ' on' : '') + '"><button type="button" class="jgo" data-jgo="' + x.id + '">' + ic(x.n) + '<span><b>' + esc(named(x.name)) + '</b><small>' + esc(join([String(x.c || '').replace(/^to (.+)$/, (m, a) => t('strip.to', {a})), x.id === j.cur && !ui.example ? t('jr.now') : new Date(x.at || 0).toLocaleDateString(LOCALE, {day: 'numeric', month: 'short'})], ' · ')) + '</small></span></button><button type="button" class="xbtn" data-jname="' + x.id + '" aria-label="' + esc(t('jr.name', {n: named(x.name)})) + '">✎</button><button type="button" class="xbtn" data-jrm="' + x.id + '" aria-label="' + esc(t('jr.del', {n: named(x.name)})) + '">🗑</button></div>').join('') +
      '<button type="button" class="addbtn" id="jNew">' + esc(t('jr.new')) + '</button><button type="button" class="addbtn plain" id="jCopy">' + esc(t('jr.copy')) + '</button>', {again: openJourneys});
  }
  function goJourney(id){
    const j = loadJ(), x = j.list.find(y => y.id === id); if (!x) return;
    keepJourney(); const k = loadJ(); k.cur = id; saveJ(k);
    trial = {}; tr = null; ui.example = false; ui.done = true; ui.flow = false; ui.a = {}; ui.answers = x.answers || ui.answers; ui.met = !!x.met; ui.months = x.months || []; ui.touched = false;
    writeRaw(x.raw); closeSheet(); ui.tab = 'plan'; applyTab(); render(); window.scrollTo(0, 0);
  }
  function blankPlan(){
    const j = loadJ(); j.cur = null; saveJ(j);
    trial = {}; tr = null; ui.example = false; ui.done = false; ui.flow = false; ui.step = 0; ui.a = {}; ui.met = false; ui.months = []; ui.touched = false; ui.answers = {match: null, cash: null, debt: null, life: null};
    writeRaw(null);
  }
  const askName = (id, name) => openSheet('nm', t('jr.rename'), '<input class="bignum txt" id="nmIn" maxlength="40" autocomplete="off" aria-label="' + esc(t('jr.rename')) + '" value="' + esc(name).replace(/"/g, '&quot;') + '"><div class="btns"><button type="button" class="bigbtn" data-nm="' + id + '">' + esc(t('save')) + '</button></div>', {focus: 'nmIn'});
  const askDel = x => openSheet('dl', t('jr.del', {n: named(x.name)}), '<p>' + esc(t('jr.del.s')) + '</p><div class="btns"><button type="button" class="bigbtn warnb" data-jdel="' + x.id + '">' + esc(t('jr.del.b')) + '</button><button type="button" class="btn2 lg" id="sheetNo">' + esc(t('jr.keep')) + '</button></div>');
  function delJourney(id){
    const j = loadJ(), mine = j.cur === id; j.list = j.list.filter(x => x.id !== id); if (mine) j.cur = null; saveJ(j);
    if (!mine) return openJourneys2();
    if (j.list.length){ ui.done = false; const n = j.list[0].id; goJourney(n); } else { blankPlan(); closeSheet(); render(); openSetup(); }
  }
  const openJourneys2 = () => { open.id = 'x'; back = []; openJourneys(); back = []; $('sheetBack').hidden = true; };
  const askReset = () => openSheet('rs', t('reset'), '<p>' + esc(t('rs.s')) + '</p><div class="btns"><button type="button" class="bigbtn warnb" id="rsYes">' + esc(t('rs.b')) + '</button><button type="button" class="btn2 lg" id="sheetNo">' + esc(t('jr.keep')) + '</button></div>');

  /* ---------- the first questions ---------- */
  const STEPS = ['theme', 'age', 'retire', 'now', 'later', 'saved', 'where', 'add', 'other'], QN = 8,
    // the first run is one test: these eight, then the three pages of SETS
    ALL = QN + 3;
  const first = () => IN_APP ? 1 : 0;
  function openSetup(){ if (ui.step < first()) ui.step = 0; $('setup').hidden = false; document.body.classList.add('noscroll'); drawStep(); }
  function closeSetup(){ $('setup').hidden = true; $('setup').innerHTML = ''; document.body.classList.remove('noscroll'); }
  const bigIn = (id, v, ph) => '<input class="bignum left" id="' + id + '" inputmode="numeric" autocomplete="off" value="' + (v === undefined || v === null || v === '' ? '' : num(v)) + '" placeholder="' + (ph || '') + '" aria-labelledby="qH">';
  const choice = (v, a, b, on) => '<button type="button" class="ch' + (on ? ' on' : '') + '" data-ch="' + v + '" aria-pressed="' + !!on + '">' + esc(a) + (b ? '<small>' + esc(b) + '</small>' : '') + '</button>';
  const progress = i => Array.from({length: ALL}, (_, k) => '<i class="' + (k < i ? 'on' : '') + '"></i>').join('') + '<span>' + esc(t('q.of', {i, n: ALL})) + '</span>';
  function drawStep(){
    const el = $('setup'), s = STEPS[ui.step] || 'theme', A = ui.a, i = ui.step;
    const heroPic = document.querySelector('#stash .hero svg').outerHTML;
    if (ui.step === 0){
      const js = loadJ().list;
      el.innerHTML = '<div class="welcome">' + (IN_APP ? '' : '<div class="langs" role="group" aria-label="ภาษา / Language">' + LANGS.map(([k, n]) => '<button type="button" data-lang="' + k + '" lang="' + k + '" aria-pressed="' + (k === LANG) + '">' + n + '</button>').join('') + '</div>') + '<div class="wpic">' + heroPic + '</div><h1 id="qH" tabindex="-1">' + esc(t('wel.h')) + '</h1><p>' + esc(t('wel.s', {n: ALL})) + '</p>' +
        (IN_APP ? '' : '<h2>' + esc(t('wel.theme')) + '</h2><div class="skins" id="skinPick"></div>') + '<button type="button" class="bigbtn" id="qNext">' + esc(t('wel.go')) + '</button>' +
        (js.length ? '<button type="button" class="linkbtn ctr" id="qSaved">' + esc(t('wel.saved')) + '</button>' : '<button type="button" class="linkbtn ctr" id="qEx">' + esc(t('wel.ex')) + '</button>') + '<p class="sm ctr">' + esc(t('heads.short')) + ' ' + esc(t('wel.priv')) + '</p></div>';
      if (!IN_APP) drawSkins($('skinPick'));
    } else {
      let q = '', h = '', b = '', skip = false;
      if (s === 'age'){ q = t('q.age'); b = bigIn('qIn', A.age); }
      if (s === 'retire'){ q = t('q.retire'); h = t('q.retire.s'); b = bigIn('qIn', A.stopped ? '' : A.retire) + choice('stopped', t('q.retire.stopped'), '', A.stopped) + choice('never', t('q.retire.never'), '', A.never);
        if (A.never){ q = t('q.last'); h = t('q.last.s'); b = bigIn('qIn', A.last) + choice('never', t('q.last.back')); } }
      if (s === 'now'){ q = t('q.now'); h = t('q.now.s'); b = bigIn('qIn', A.now); }
      if (s === 'later'){
        q = t(A.stopped ? 'q.laterS' : 'q.later'); h = t('q.later.s', {x: money(A.now || 0)}); const o = [['same', A.now], ['less', tidy(A.now * 0.8)], ['more', tidy(A.now * 1.2)]];
        b = o.map(([k, v]) => choice(k, t('q.later.' + k), t('q.month', {x: money(v)}), A.laterK === k)).join('') + choice('own', t('q.later.own'), '', A.laterK === 'own') + (A.laterK === 'own' ? bigIn('qIn', A.later) : '');
      }
      if (s === 'saved'){ q = t(A.stopped ? 'q.startS' : 'q.start'); h = t(A.stopped ? 'q.startS.s' : 'q.start.s'); b = bigIn('qIn', A.saved) + '<p class="sm">' + esc(t('q.rough')) + '</p>' + (appHoldings().length ? '<button type="button" class="addbtn" data-apopen>' + esc(t('ap.btn')) + '</button>' : ''); }
      if (s === 'where'){
        q = t('pl.q'); h = t(A.saved > 0 ? 'q.where.s' : 'q.where.s0');
        b = A.place === 'split' ? '<div id="spBox"></div><button type="button" class="linkbtn" data-ch="one">' + esc(t('sp.one')) + '</button>' : placeList(A.place) + '<button type="button" class="prow" data-ch="split"><span class="pi" aria-hidden="true">🧺</span><span class="pt"><b>' + esc(t('pl.many')) + '</b><small>' + esc(t('pl.many.d')) + '</small></span><i>›</i></button>' + '<button type="button" class="prow' + (A.place === 'own' ? ' on' : '') + '" data-ch="own"><span class="pi" aria-hidden="true">✎</span><span class="pt"><b>' + esc(t('pl.own')) + '</b><small>' + esc(t('pl.own.d')) + '</small></span></button>' + (A.place === 'own' ? '<label class="mini"><span>' + esc(t('sp.g')) + ' (%)</span><input class="bignum sm2" id="qOwn" inputmode="decimal" autocomplete="off" value="' + (A.own || '') + '"></label>' : '') + '<button type="button" class="prow' + (A.place === 'unsure' ? ' on' : '') + '" data-ch="unsure"><span class="pi" aria-hidden="true">🤔</span><span class="pt"><b>' + esc(t('pl.unsure')) + '</b><small>' + esc(t('pl.unsure.d')) + '</small></span></button><p class="sm">' + esc(t('pl.note')) + '</p>';
      }
      if (s === 'add'){ q = t('q.add'); h = t('q.add.s'); b = bigIn('qIn', A.add) + '<p class="sm" id="qYear"></p>'; }
      if (s === 'other'){ q = t(A.stopped ? 'q.otherS' : 'q.other'); h = t('q.other.s'); b = choice('no', t('haveNot'), '', A.other === 'no') + choice('unsure', t('q.other.unsure'), t('q.other.unsure.s'), A.other === 'unsure') + choice('yes', t('have'), '', A.other === 'yes') + (A.other === 'yes' ? '<div class="mini2"><label class="mini"><span>' + esc(t('q.other.amt')) + '</span><input class="bignum sm2" id="qAmt" inputmode="numeric" autocomplete="off" value="' + (A.otherAmt ? num(A.otherAmt) : '') + '"></label><label class="mini"><span>' + esc(t('q.other.age')) + '</span><input class="bignum sm2" id="qAge" inputmode="numeric" autocomplete="off" value="' + (A.otherAge || '') + '"></label></div><p class="md"><b>' + esc(t('q.other.up')) + '</b></p><p class="sm">' + esc(t('q.other.up.s')) + '</p><div class="mini2">' + choice('upYes', t('yes'), '', A.otherUp === true) + choice('upNo', t('no'), '', A.otherUp === false) + '</div>' : ''); }
      el.innerHTML = '<div class="qwrap"><div class="prog"><button type="button" class="linkbtn" id="qBack">‹ ' + esc(t('back')) + '</button>' + progress(i) + langBtn() + '</div><h1 id="qH" tabindex="-1">' + esc(q) + '</h1><p class="note">' + esc(h) + '</p>' + b + '<p class="warn" id="qErr" role="alert"></p><button type="button" class="bigbtn" id="qNext">' + esc(t('next')) + '</button></div>';
      if (s === 'where' && A.place === 'split'){ spDone = true; if (!sp) sp = A.split || [{p: 'world', a: A.saved || 0, m: A.add || 0}, {p: 'bank', a: 0, m: 0}]; drawSplit(); }
    }
    el.scrollTop = 0; const f = $('qIn'); if (f) f.focus(); else $('qH').focus({preventScroll: true});
    qYear();
  }
  function qYear(){ const e = $('qYear'), f = $('qIn'); if (e && f){ const v = parseFloat(f.value.replace(/[^0-9.]/g, '')); e.textContent = v > 0 ? t('ed.year', {x: money(v * 12)}) : ''; } }
  function stepNext(){
    const s = STEPS[ui.step], A = ui.a, f = $('qIn'), v = f ? parseFloat(f.value.replace(/[^0-9.]/g, '')) : NaN, err = k => { $('qErr').textContent = t(k); if (f) f.focus(); };
    if (ui.step === 0){ ui.step = 1; return saveStep(); }
    if (s === 'age'){ if (!(v >= 10 && v <= 95)) return err('qe.age'); A.age = Math.round(v); }
    if (s === 'retire' && !A.stopped){ if (!(v > A.age && v < 100)) return err('qe.retire'); if (A.never) A.last = Math.round(v); else A.retire = Math.round(v); }
    if (s === 'now'){ if (!(v > 0)) return err('qe.num'); A.now = v; }
    if (s === 'later'){
      if (!A.laterK) return err('qe.pick');
      if (A.laterK === 'own'){ if (!(v > 0)) return err('qe.num'); A.later = v; } else A.later = A.laterK === 'same' ? A.now : tidy(A.now * (A.laterK === 'less' ? 0.8 : 1.2));
    }
    if (s === 'saved'){ if (!(v >= 0)) return err('qe.zero'); A.saved = v; }
    if (s === 'where'){
      if (!A.place) return err('qe.pick');
      if (A.place === 'own'){ const x = parseFloat($('qOwn').value.replace(',', '.')); if (!(x >= -10 && x <= 40)) return err('qe.own'); A.own = x; }
      if (A.place === 'split'){ A.split = sp; A.saved = sp.reduce((x, h) => x + (+h.a || 0), 0); A.add = sp.reduce((x, h) => x + (+h.m || 0), 0); }
    }
    if (s === 'add'){ if (!(v >= 0)) return err('qe.zero'); A.add = v; }
    if (s === 'other'){
      if (!A.other) return err('qe.pick');
      if (A.other === 'yes'){ A.otherAmt = parseFloat($('qAmt').value.replace(/[^0-9.]/g, '')) || 0; A.otherAge = parseFloat($('qAge').value.replace(/[^0-9.]/g, '')) || 0; if (!(A.otherAmt > 0)) return err('qe.num'); if (typeof A.otherUp !== 'boolean') return err('qe.up'); }
      return finishSetup();
    }
    ui.step++;
    // the split already asked what goes in each month
    if (STEPS[ui.step] === 'add' && (A.place === 'split' || A.stopped)) ui.step++;
    saveStep();
  }
  // what's in the boxes but not yet confirmed with Next, kept while the page changes language
  function keepTyped(){
    const v = id => $(id) ? parseFloat($(id).value.replace(/[^0-9.\-]/g, '')) : NaN, s = STEPS[ui.step], A = ui.a, x = v('qIn');
    const k = {age: 'age', retire: A.never ? 'last' : 'retire', now: 'now', later: 'later', saved: 'saved', add: 'add'}[s];
    if (k && isFinite(x)) A[k] = x;
    if (s === 'where'){ if (isFinite(v('qOwn'))) A.own = v('qOwn'); if (A.place === 'split') A.split = sp; }
    if (s === 'other'){ if (v('qAmt') > 0) A.otherAmt = v('qAmt'); if (v('qAge') > 0) A.otherAge = v('qAge'); }
  }
  function saveStep(){ saveAll(); drawStep(); }
  function finishSetup(){
    const A = ui.a;
    // answers on the last three pages stay if someone went back from them
    writeRaw(A.more || null);
    setIn('age', A.age); if (A.never){ $('noRetire').checked = true; setIn('lastWork', A.last); } else if (A.stopped) $('stopped').checked = true; else setIn('retire', A.retire);
    setIn('sSpend', num(A.now)); setIn('spend', num(A.later)); setIn('start', num(A.saved)); setIn('monthly', num(A.stopped ? 0 : A.add || 0));
    let r = null;
    if (A.place === 'split'){ sp = A.split; r = splitRaw(); } else if (A.place === 'own') r = {place: '', place2: '', placeMix: '', growth: String(A.own), growth2: String(Math.min(A.own, 7))}; else r = rawFor(place(A.place === 'unsure' ? 'mix' : A.place));
    Object.keys(r).forEach(k => setIn(k, r[k]));
    if (A.other === 'yes'){ const raw = readRaw(); raw.nInc = 1; raw.in1Amt = num(A.otherAmt); raw.in1From = A.otherAge || ''; raw.in1Ix = A.otherUp ? 'real' : 'fixed'; raw.in1Name = t('q.other.name'); writeRaw(raw); }
    ui.done = true; ui.example = false; ui.step = 0; ui.flow = true; ui.tab = 'plan'; sp = null; spDone = null;
    closeSetup(); applyTab(); render(); keepJourney(A.more ? undefined : t('jr.first')); window.scrollTo(0, 0);
    setNo = 0; drawSet();
  }
  function example(){
    ui.example = true; ui.done = false; writeRaw(null); setIn('sSpend', '1,900'); ui.tab = 'plan';
    // 1,500 a month means nothing in baht: the same example, ten times as large
    if (LANG === 'th') ['start', 'monthly', 'spend', 'sSpend'].forEach(k => setIn(k, num(parse(readRaw())[k === 'monthly' ? 'X' : k] * 10)));
    closeSetup(); applyTab(); render(); window.scrollTo(0, 0);
  }

  /* ---------- the last three pages: the month, life, and what if ---------- */
  // They come straight after the first questions, with no way to skip them. Only a plan that already exists (from before the test was one,
  // or with a new question to answer) gets “Finish later”, because it was opened from the button at the top.
  let setNo = 0, homes = [];
  const SETS = [['setMonth', 'setDebt'], ['setLife'], ['setIns']];
  function openSets(){
    if (!goalSet(state.p) && !state.p.noRetire) return openEditor('spend');
    const left = setsLeft(); setNo = Math.max(0, left.findIndex(x => x.length));
    drawSet();
  }
  function putBack(){ homes.forEach(([el, mark]) => { mark.replaceWith(el); }); homes = []; $('sSpend').closest('.field').hidden = false; }
  // back from the first of the three goes to the eighth question, keeping what's answered here
  function setBack(){
    if (setNo){ setNo--; return drawSet(); }
    putBack();
    const raw = readRaw(), keep = {};
    ['setMonth', 'setDebt', 'setLife', 'setIns'].forEach(id => $(id).querySelectorAll('input, select').forEach(e => { keep[e.id] = raw[e.id]; }));
    keep.pay = raw.pay; keep.gv = raw.gv; delete keep.sSpend; delete keep.sIncome;
    ui.a.more = keep; ui.done = false; ui.flow = false; ui.step = QN; saveStep();
  }
  function drawSet(){
    putBack();
    const el = $('setup'); el.hidden = false; document.body.classList.add('noscroll');
    if (ui.flow){ ui.set = setNo; saveAll(); }
    el.innerHTML = '<div class="qwrap"><div class="prog">' + (ui.flow ? '<button type="button" class="linkbtn" id="setB">‹ ' + esc(t('back')) + '</button>' + progress(QN + setNo + 1) : '<button type="button" class="linkbtn" id="setX">' + esc(t('set.x')) + '</button>' + [0, 1, 2].map(k => '<i class="' + (k < setNo ? 'on' : (k === setNo ? 'half' : '')) + '"></i>').join('') + '<span>' + esc(t('set.of', {i: setNo + 1})) + '</span>') + langBtn() + '</div><div class="wpic small">' + ICONS.unknown + '</div><h1 id="qH" tabindex="-1">' + esc(t('set.' + setNo)) + '</h1><p class="note">' + esc(t('set.' + setNo + '.s') + (setNo ? '' : ' ' + t('priv'))) + '</p><div id="setIn"></div>' +
      '<p class="warn" id="qErr" role="alert"></p><button type="button" class="bigbtn" id="setGo">' + esc(t(setNo === 2 ? 'set.end' : 'next')) + '</button></div>';
    // already answered in the first questions
    if (setNo === 0 && g0('sSpend') > 0) $('sSpend').closest('.field').hidden = true;
    const owes = !!(g0('sDebtPay') || g0('sDebt'));
    SETS[setNo].forEach((id, k) => {
      const n = $(id), mark = document.createComment(id); n.replaceWith(mark); homes.push([n, mark]);
      if (k){ const d = document.createElement('details'); d.className = 'more'; d.innerHTML = '<summary>' + esc(t('set.debt')) + '</summary>'; d.open = owes; d.appendChild(n); $('setIn').appendChild(d); } else $('setIn').appendChild(n);
    });
    el.scrollTop = 0; $('qH').focus({preventScroll: true});
  }
  function nextSet(){
    const left = setsLeft()[setNo];
    // a question still open: go to it instead of moving on
    if (left.length){
      const k = left[0], f = $('fd' + k) || (k === 'Left' || k === 'Rate' ? $(g0('pay') === null ? 'sIncome' : 'sSpend').closest('.field') : k === 'Cash' ? $('sSpend').closest('.field') : k === 'Debt' || k === 'Other' ? $('sIncome').closest('.field') : k === 'Exp' ? $('sRate').closest('.field') : null); if (f && f.closest('details')) f.closest('details').open = true;
      $('qErr').textContent = t(left.length === 1 ? 'set.miss1' : 'set.miss', {n: left.length}); if (f && f.offsetParent) f.scrollIntoView({block: 'center', behavior: 'smooth'});
      if (f && f.offsetParent) return;
    }
    if (setNo < 2){ setNo++; return drawSet(); }
    putBack(); reveal();
  }
  function endSets(){ putBack(); closeSetup(); ui.flow = false; ui.a = {}; saveAll(); paint(); }
  function reveal(tries){
    const n = sum0 ? sum0.n : null;
    // everything is answered but the futures are still being worked out: wait for them, up to 10 seconds
    if (n === null && !(tries > 50) && !setsLeft().some(x => x.length)){
      if (!tries) $('setup').innerHTML = '<div class="welcome"><div class="wpic">' + ICONS.unknown + '</div><p role="status">' + esc(t('busy')) + '</p></div>';
      return void setTimeout(() => reveal((tries || 0) + 1), 200);
    }
    if (n === null) return endSets();
    ui.met = true; ui.flow = false; ui.a = {}; saveAll(); keepJourney();
    const j = loadJ(), x = j.list.find(y => y.id === j.cur);
    $('setup').innerHTML = '<div class="welcome"><p>' + esc(t('rv.you')) + '</p><div class="wpic pop" style="background:' + tierBg(n) + '">' + ICONS[RANKS[n].k] + '</div><h1 id="qH" tabindex="-1">' + esc(t('rk.' + RANKS[n].k)) + '</h1><p class="lvl">' + esc(t('lvl', {n})) + '</p><p>' + esc(t('rk.' + RANKS[n].k + '.d')) + '</p><p class="cheerup">' + esc(t('mv.' + n)) + '</p><p class="real">' + esc(realLine()) + '</p>' +
      (ui.example ? '' : '<label class="mini" style="text-align:left"><span>' + esc(t('rv.name')) + '</span><input class="bignum txt" id="rvName" maxlength="40" autocomplete="off" value="' + esc(x ? named(x.name) : t('jr.first')).replace(/"/g, '&quot;') + '"><span class="sm">' + esc(t('priv.name')) + '</span></label>') +
      '<button type="button" class="bigbtn" id="rvP">' + esc(t('rv.plan')) + '</button><button type="button" class="linkbtn ctr" id="rvQ">' + esc(t('rv.quest')) + '</button></div>';
    $('setup').scrollTop = 0; $('qH').focus({preventScroll: true});
  }
  function endReveal(tab){ const i = $('rvName'); if (i) keepJourney(i.value.trim() || undefined); closeSetup(); showTab(tab); paint(); }

  /* ---------- language ---------- */
  const LANGS = [['th', 'ไทย'], ['en', 'English']], BACK = 'paying-in-back-v1';
  // the button always names the other language, in that language
  // Money Tracking is English only, so there's no language to pick there
  function langBtn(){
    if (IN_APP) return '';
    const th = LANG === 'th';
    return '<button type="button" class="langbtn" data-lang="' + (th ? 'en' : 'th') + '" lang="' + (th ? 'en' : 'th') + '" aria-label="' + (th ? 'Change to English' : 'เปลี่ยนเป็นภาษาไทย') + '">' + (th ? 'EN' : 'ไทย') + '</button>';
  }
  // the page opens again in the other language, at the same place
  function pickLang(k){
    if (k === LANG) return;
    if (STEPS[ui.step] && !$('setup').hidden) keepTyped();
    saveAll();
    try {
      localStorage.setItem('paying-in-lang-v1', k);
      sessionStorage.setItem(BACK, JSON.stringify({tab: ui.tab, y: window.scrollY, ex: ui.example, set: $('setIn') ? setNo : null, plan: ui.example ? readRaw() : null}));
    } catch(e){}
    location.reload();
  }
  function comeBack(){
    let b = null;
    try { b = JSON.parse(sessionStorage.getItem(BACK) || 'null'); sessionStorage.removeItem(BACK); } catch(e){}
    if (!b) return false;
    if (b.ex){ example(); if (b.plan) writeRaw(b.plan); }
    else if (!ui.done) return false;
    if (TABS[b.tab]) ui.tab = b.tab;
    applyTab(); render(); if (ui.tab === 'q') later();
    if (b.set !== null && b.set !== undefined){ setNo = b.set; drawSet(); }
    window.scrollTo(0, b.y || 0);
    return true;
  }

  /* ---------- themes ---------- */
  // each theme's own art and name, read from its file without switching to it
  const SKINS = ['financial', 'fantasy', 'dino', 'queenbee', 'space', 'wildlife'], art = {};
  const skinNow = () => SKINS.includes(ui.skin) ? ui.skin : 'financial';
  let artJob = Promise.resolve();
  // one at a time: each file hands its theme to the same function
  function loadArt(k){
    artJob = artJob.then(() => new Promise(res => {
      if (art[k]) return res(); const keep = window.MMA.applyTheme, s = document.createElement('script');
      s.src = 'themes/' + k + '.js'; window.MMA.applyTheme = th => { art[k] = {pic: '<svg viewBox="0 0 64 64" aria-hidden="true">' + th.levels[17][2] + '</svg>', bg: th.tiers[2]}; };
      s.onload = s.onerror = () => { window.MMA.applyTheme = keep; s.remove(); res(); }; document.head.appendChild(s);
    }));
    return artJob;
  }
  async function drawSkins(el){
    if (!el) return;
    const draw = () => { el.innerHTML = SKINS.map(k => '<button type="button" data-skin="' + k + '" aria-pressed="' + (skinNow() === k) + '"><span class="pic" style="background:' + (art[k] ? art[k].bg : '#D3EEDC') + '">' + (art[k] ? art[k].pic : '') + '</span>' + esc(t('skin.' + k)) + '</button>').join(''); };
    draw();
    for (const k of SKINS) await loadArt(k);
    if (el.isConnected) draw();
  }
  function pickSkin(k){
    if (skinNow() === k) return;
    ui.skin = k; const ex = ui.example; ui.example = false; saveAll(); ui.example = ex;
    location.reload();
  }

  /* ---------- a copy of everything, to keep or move to another phone ---------- */
  async function copySave(){
    keepJourney();
    const data = {app: 'will-my-money-be-enough', v: 1, saved: new Date().toISOString(), store: {raw: readRaw(), ui}, plans: loadPlans(), journeys: loadJ()};
    try { await saveBlob(new Blob([JSON.stringify(data)], {type: 'application/json'}), 'my-money-plan.json'); $('copyMsg').textContent = t('copy.done'); } catch(e){ $('copyMsg').textContent = t('copy.fail'); }
  }
  async function copyLoad(f){
    try {
      const d = JSON.parse(await f.text());
      if (!d || d.app !== 'will-my-money-be-enough' || !d.store || typeof d.store.raw !== 'object') throw new Error('not a copy');
      // add to what's here instead of replacing it
      keepJourney();
      const j = loadJ(), list = d.journeys && Array.isArray(d.journeys.list) && d.journeys.list.length ? d.journeys.list : [{id: 'c', name: t('jr.first'), raw: d.store.raw}];
      let firstId = null;
      list.filter(x => x && x.raw && typeof x.raw === 'object').forEach((x, i) => { const id = 'j' + Date.now().toString(36) + i; if (!firstId || (d.journeys && x.id === d.journeys.cur)) firstId = id; j.list.push({id, name: String(x.name || t('jr.first')).slice(0, 40), raw: x.raw, answers: x.answers, met: !!x.met, months: Array.isArray(x.months) ? x.months : [], at: +x.at || Date.now(), n: Number.isInteger(x.n) && RANKS[x.n] ? x.n : null, c: String(x.c || '')}); });
      if (!firstId) throw new Error('empty');
      saveJ(j); goJourney(firstId); note(t('copy.loaded'), '');
    } catch(e){ $('copyMsg').textContent = t('copy.bad'); }
  }

  /* ---------- taps ---------- */
  function wireUi(){
    buildChips();
    const on = (id, f, ev) => $(id).addEventListener(ev || 'click', f);
    on('tabPlan', () => showTab('plan')); on('tabDet', () => showTab('det')); on('tabQ', () => showTab('q'));
    on('sheetX', closeSheet); on('veil', closeSheet); on('sheetBack', goBack); on('addBtn', openAdd);
    $('sheetX').textContent = '✕'; $('sheetX').setAttribute('aria-label', t('close')); $('sheetBack').textContent = '‹'; $('sheetBack').setAttribute('aria-label', t('back'));
    on('copySave', copySave); on('copyLoad', () => $('copyFile').click()); on('copyFile', () => { const f = $('copyFile').files[0]; if (f) copyLoad(f); $('copyFile').value = ''; }, 'change');
    on('showGood', () => { showGood = !showGood; sortChecks(); });
    on('exStart', () => { blankPlan(); render(); openSetup(); });
    $('langSeg').innerHTML = LANGS.map(([k, n]) => '<button type="button" data-lang="' + k + '" lang="' + k + '" aria-pressed="' + (k === LANG) + '">' + n + '</button>').join('');
    // the app decides the theme, light or dark, and the language
    if (IN_APP){
      ['skinRow', 'langRow', 'lookRow'].forEach(id => { $(id).hidden = true; });
      // so the heading doesn't promise them either
      const h = document.querySelector('[data-t="dt.settings"]'); h.dataset.t = 'dt.settingsApp'; h.textContent = t('dt.settingsApp');
    } else drawSkins($('skinSeg'));
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-say]'); if (b) sayAge(+b.dataset.say); });
    // the savings graph: press, drag or point to see an age
    const grMove = e => { const el = e.target.closest && e.target.closest('#grPlot'); if (!el || !grNow || (e.type === 'pointermove' && e.pointerType !== 'mouse' && !e.buttons)) return; const b = el.getBoundingClientRect(); graphAt(grNow.p.age + ((e.clientX - b.left) / b.width * 100 - 2) / 94 * Math.max(1, 100 - grNow.p.age)); };
    document.addEventListener('pointerdown', grMove); document.addEventListener('pointermove', grMove);
    document.addEventListener('keydown', e => { if (e.target.id === 'grPlot') graphKey(e); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && open.id) closeSheet();
      if (e.key === 'Enter' && e.target.matches && e.target.matches('#qIn, #qAmt, #qAge')) stepNext();
      if (e.key === 'Enter' && e.target.id === 'stIn') saveStart();
      if (e.key === 'Tab' && (open.id || !$('setup').hidden)){
        // keep the keyboard inside what's open
        const box = open.id ? $('sheet') : $('setup'), f = Array.from(box.querySelectorAll('button, input, select, a, summary')).filter(x => !x.disabled && x.offsetParent);
        if (f.length){ const a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a){ e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z){ e.preventDefault(); a.focus(); } }
      }
    });
    document.addEventListener('input', e => {
      const el = e.target;
      if (el.id === 'edSlide'){ tryIt({[ed.k]: +el.value}); }
      else if (el.id === 'edNum'){ const v = parseFloat(el.value.replace(/[^0-9.]/g, '')); if (isFinite(v) && (ed.k !== 'retire' || (v > state.p.age && v < GOAL))) tryIt({[ed.k]: ed.k === 'retire' ? Math.round(v) : v}); }
      else if (el.id === 'qIn') qYear();
      else if (el.dataset.sp !== undefined && el.tagName === 'INPUT') spEdit(e);
      else if (el.dataset.ap !== undefined && el.dataset.k === 'm') apEdit(e);
      // typing a percentage makes it your own rate
      else if (['growth', 'growth2', 'vol1', 'vol2'].includes(el.id)){ if (el.id === 'growth' || el.id === 'vol1'){ if ($('place').value){ $('place').value = ''; $('placeMix').value = ''; render(); } } else if ($('place2').value){ $('place2').value = ''; render(); } }
    });
    document.addEventListener('change', e => { const el = e.target;
      if (el.dataset.sp !== undefined && el.tagName === 'SELECT') spEdit(e);
      else if (el.dataset.ap !== undefined && el.dataset.k !== 'm') apEdit(e);
      else if (el.id === 'apKeep'){ ap.keep = el.checked; apTotal(); } });
    document.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if (d.go) return showTab(d.go);
      if (d.apopen !== undefined) return openApp();
      if (d.ed) return d.ed === 'split' ? openSplit() : openEditor(d.ed);
      if (d.pane) return goPane(d.pane);
      if (d.fold) return goFold(d.fold);
      if (d.fix) return fix(d.fix);
      if (d.lev){ back = []; return openEditor(d.lev, +d.v); }
      if (d.way !== undefined){ trial = Object.assign({}, waysRows[+d.way][2]); return runTrial(); }
      if (d.earn !== undefined){ const tl = earnRows[+d.earn][2]; closeSheet(); trial = Object.assign({}, tl); showTab('plan'); return runTrial(); }
      if (d.use !== undefined) return useTrial();
      if (d.back !== undefined) return dropTrial();
      if (d.put !== undefined){ delete trial[ed.k]; $('edNum').blur(); return trying() ? runTrial() : (tr = null, paint()); }
      if (d.pm){ const k = ed.k, v = (trial[k] !== undefined ? trial[k] : state.p[k]) + d.pm * ed.step; return tryIt({[k]: clamp(k === 'retire' ? v : Math.round(v / ed.step) * ed.step, ed.min, k === 'retire' ? GOAL - 1 : 1e9)}); }
      if (d.tg) return aim(+d.tg);
      if (d.pl){ if (!$('setup').hidden){ ui.a.place = d.pl; return saveStep(); } if (open.id === 'pl2'){ const x = place(d.pl); setIn('place2', x.id); setIn('growth2', x.g.toFixed(2)); setIn('vol2', x.v); closeSheet(); return render(); } return pickPlace(d.pl); }
      if (d.place !== undefined) return d.place === 'after' ? openSheet('pl2', t('pl.after'), '<p class="note">' + esc(t('pl.after.s')) + '</p>' + placeList($('place2').value)) : openPlaces();
      if (d.cm){ cmp = cmp.includes(d.cm) ? cmp.filter(x => x !== d.cm) : cmp.concat(d.cm); open.id = 'x'; back.length && back.pop(); return pickCompare(); }
      if (d.sprm !== undefined){ const i = +d.sprm; sp.splice(i, 1); sp.forEach(h => { if (h.to === i) delete h.to; else if (h.to > i) h.to--; }); return drawSplit(); }
      if (d.jgo) return goJourney(d.jgo);
      if (d.jname){ const x = loadJ().list.find(y => y.id === d.jname); return askName(x.id, x.name); }
      if (d.nm){ const j = loadJ(), x = j.list.find(y => y.id === d.nm), v = $('nmIn').value.trim(); if (x && v){ x.name = v.slice(0, 40); saveJ(j); } return openJourneys2(); }
      if (d.jrm) return askDel(loadJ().list.find(y => y.id === d.jrm));
      if (d.jdel) return delJourney(d.jdel);
      if (d.month !== undefined){ ui.months.push(d.month === 'past' ? 'before-' + ui.months.length : new Date().toISOString().slice(0, 7)); saveAll(); return renderSmall(state.p); }
      if (d.skin !== undefined) return pickSkin(d.skin);
      if (d.lang !== undefined) return pickLang(d.lang);
      if (d.ch){
        const A = ui.a, s = STEPS[ui.step];
        if (s === 'retire'){ A.never = d.ch === 'never' && !A.never; A.stopped = d.ch === 'stopped' && !A.stopped; return A.stopped ? stepNext() : saveStep(); }
        if (s === 'later') A.laterK = d.ch;
        if (s === 'where'){ A.place = d.ch === 'one' ? '' : d.ch; if (d.ch === 'split') sp = null; }
        if (s === 'other' && /^up/.test(d.ch)){ A.otherUp = d.ch === 'upYes'; A.otherAmt = parseFloat($('qAmt').value.replace(/[^0-9.]/g, '')) || ''; A.otherAge = parseFloat($('qAge').value.replace(/[^0-9.]/g, '')) || ''; return saveStep(); }
        if (s === 'other') A.other = d.ch;
        return saveStep();
      }
      if (b.closest('.chips')){ const s = $(b.closest('.chips').dataset.for); s.value = b.getAttribute('aria-pressed') === 'true' ? '' : d.v; if ($('qErr')) $('qErr').textContent = ''; return render(); }
      const byId = {carryOn: openSets, jBtn: openJourneys, cmPick: pickCompare, stSave: saveStart, spAdd: () => { sp.push({p: 'gold', a: 0, m: 0}); drawSplit(); }, spSave: saveSplit, apGo, doneX: () => { $('done').hidden = true; }, undoBtn: () => { $('done').hidden = true; if (undo) undo(); },
        qNext: stepNext, qBack: () => { ui.step = Math.max(0, ui.step - 1); if (STEPS[ui.step] === 'add' && (ui.a.place === 'split' || ui.a.stopped)) ui.step--; saveStep(); }, qEx: example, qSaved: () => { closeSetup(); const j = loadJ().list; if (j.length) goJourney(j[0].id); openJourneys(); },
        setX: endSets, setB: setBack, setGo: nextSet, rvQ: () => endReveal('q'), rvP: () => endReveal('plan'), jNew: () => { keepJourney(); blankPlan(); closeSheet(); render(); openSetup(); }, jCopy: () => { keepJourney(); const j = loadJ(), x = j.list.find(y => y.id === j.cur); if (!x) return; const c = Object.assign({}, x, {id: 'j' + Date.now().toString(36), name: t('jr.copyOf', {n: x.name}).slice(0, 40), at: Date.now()}); j.list.push(c); saveJ(j); openJourneys2(); },
        sheetNo: goBack, rsYes: () => { const j = loadJ(); j.list = j.list.filter(x => x.id !== j.cur); saveJ(j); blankPlan(); closeSheet(); render(); openSetup(); }};
      if (byId[b.id]) byId[b.id]();
    });
    window.addEventListener('pagehide', () => keepJourney());
    document.addEventListener('visibilitychange', () => { if (document.hidden) keepJourney(); });
  }
  // Large text: phones enlarge it in different ways, so measure it. Few letters to a line means everything goes one below the other.
  function measure(){
    const s = document.createElement('span'); s.className = 'ruler'; s.setAttribute('aria-hidden', 'true'); s.textContent = '0'.repeat(20); document.body.appendChild(s);
    const set = () => document.documentElement.classList.toggle('big', window.innerWidth / (s.getBoundingClientRect().width / 20) < 33);
    set(); window.addEventListener('resize', set);
    // the size can change after the page has opened
    if (window.ResizeObserver) new ResizeObserver(set).observe(s);
  }
  // what to show when the page opens: the plan, or the first questions
  function start(){
    measure();
    // the app's tour: example numbers on screen, nothing of the person's own is read or saved
    if (HOST && HOST.demo){ example(); writeRaw(Object.assign(readRaw(), HOST.demo)); $('exStart').hidden = true; return render(); }
    if (comeBack()) return;
    applyTab();
    if (ui.done && ui.flow){ setNo = ui.set; return drawSet(); }
    if (ui.done){ if (!loadJ().list.length) keepJourney(t('jr.first')); if (loadJ().list.length > 1) openJourneys(); return; }
    openSetup();
  }

  /* ---------- wiring ---------- */
  buildExtras();
  DEFAULTS = defaults();
  loadAll();
  // the app's tour: nothing is saved from the very first moment
  if (HOST && HOST.demo) ui.example = true;
  applyStatic();
  const applyLook = () => {
    document.documentElement.dataset.look = ui.look;
    $('lookSeg').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === ui.look)));
  };
  // inside Money Tracking the page wears the app's light or dark look
  if (IN_APP) ui.look = new URLSearchParams(location.search).get('look') === 'night' ? 'night' : 'cream';
  applyLook();
  if (window.Chart){ try { buildCharts(); } catch(e){ potChart = retChart = mcChart = payChart = stopChart = null; } }
  if (!potChart) document.querySelectorAll('.chart').forEach(el => { el.hidden = true; });
  // money in several places takes longer to work out, so wait for a pause in the typing instead of redoing it for every key
  let typing = null;
  const renderSoon = () => { clearTimeout(typing); if (state && state.p.hold) typing = setTimeout(render, 350); else render(); };
  // Thai number keys: ๑๒๓ counts as 123
  document.addEventListener('input', e => { const el = e.target; if (/numeric|decimal/.test(el.inputMode) && /[๐-๙]/.test(el.value)) el.value = el.value.replace(/[๐-๙]/g, c => c.charCodeAt(0) - 0xE50); }, true);
  // commas while typing an amount, with the cursor kept by the same digit. Deleting a comma deletes the digit next to it.
  function commas(e){
    const el = e.target; if (!el.matches || !el.matches(COMMAS)) return;
    let v = el.value, at = el.selectionStart === null ? v.length : el.selectionStart;
    if (el.had && v !== el.had && v.replace(/,/g, '') === el.had.replace(/,/g, '')){
      if (e.inputType === 'deleteContentBackward' && at > 0){ v = v.slice(0, at - 1) + v.slice(at); at--; }
      else if (e.inputType === 'deleteContentForward') v = v.slice(0, at) + v.slice(at + 1);
    }
    const out = group(v), after = v.slice(at).replace(/[^0-9.]/g, '').length;
    if (out !== el.value){
      let i = out.length, n = after; while (n > 0 && i > 0){ i--; if (out[i] !== ',') n--; }
      if (out[i - 1] === ',') i--;
      el.value = out; if (document.activeElement === el) el.setSelectionRange(i, i);
    }
    el.had = out;
  }
  document.addEventListener('input', commas, true);
  document.addEventListener('compositionend', e => { const el = e.target; if (el.matches && el.matches(COMMAS)) setTimeout(() => { commas({target: el}); }); }, true);
  document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches(COMMAS)) e.target.had = e.target.value; });
  document.addEventListener('input', e => { if (e.target.matches('[data-save]')) renderSoon(); });
  document.addEventListener('change', e => { if (e.target.matches('select[data-save], input[type=checkbox][data-save]')) render(); });
  document.addEventListener('focusout', e => {
    const el = e.target;
    if (!el.matches || !el.matches('[data-money]')) return;
    const s = String(el.value).replace(/[^0-9.]/g, '');
    if (s === ''){ if (el.value !== ''){ el.value = ''; render(); } return; }
    const v = parseFloat(s);
    if (isFinite(v)){ const f = Math.round(v).toLocaleString('en-GB'); if (el.dataset.mirror) $(el.dataset.mirror).value = f; if (f !== el.value){ el.value = f; render(); } }
  });
  $('stop').addEventListener('input', () => { if (!state) return; ui.touched = true; ui.stopAge = +$('stop').value; setStop(ui.stopAge - state.p.age); saveAll(); });
  $('lvFuture').closest('details').addEventListener('toggle', e => { if (e.target.open) startHow(); });
  $('imgBtn').addEventListener('click', saveImage);
  $('imgShortBtn').addEventListener('click', saveShort);
  $('pageDet').addEventListener('click', e => {
    const a = e.target.closest('[data-add]'), r = e.target.closest('[data-rm]');
    if (a) addRow(a.dataset.add); else if (r) removeRow(r.dataset.rm, +r.dataset.i);
  });
  $('hideAmts').addEventListener('change', () => { ui.hideAmts = $('hideAmts').checked; saveAll(); scheduleImage(); });
  $('rankGrid').addEventListener('click', e => {
    const b = e.target.closest('button[data-n]'); if (!b) return;
    const k = +b.dataset.n; rankSel = rankSel === k ? null : k;
    $('rankGrid').querySelectorAll('button[data-n]').forEach(x => x.setAttribute('aria-pressed', String(+x.dataset.n === rankSel)));
    renderRankInfo();
  });
  $('shareBtn').addEventListener('click', shareImage);
  $('social').addEventListener('click', socialTap);
  showShareBar();
  if (window.claude && typeof window.claude.use === 'function'){
    window.claude.use('downloads').then(d => { DL = d; showShareBar(); }).catch(() => {});
  }
  $('sIncome').addEventListener('input', () => { $('pay').value = $('sIncome').value; render(); });
  $('lookSeg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    ui.look = b.dataset.v === 'night' ? 'night' : 'cream'; applyLook();
    if (window.Chart && potChart) buildCharts();
    render();
  });
  $('unitSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ui.unit = b.dataset.v; ui.unitSet = true; render(); });
  document.querySelectorAll('.yn').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const k = g.dataset.key; ui.answers[k] = ui.answers[k] === b.dataset.v ? null : b.dataset.v; render();
  }));
  $('useBtn').addEventListener('click', () => { const v = +$('useBtn').dataset.v; if (v > 0) openEditor('X', v); });
  $('saveA').addEventListener('click', () => savePlan('A'));
  $('saveB').addEventListener('click', () => savePlan('B'));
  $('loadA').addEventListener('click', () => loadPlan('A'));
  $('loadB').addEventListener('click', () => loadPlan('B'));
  $('reset').addEventListener('click', askReset);
  const rebuild = () => { if (window.Chart && potChart){ buildCharts(); render(); } };
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  if (mq && mq.addEventListener) mq.addEventListener('change', rebuild);
  new MutationObserver(rebuild).observe(document.documentElement, {attributes: true, attributeFilter: ['data-look']});
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { [potChart, retChart, mcChart, payChart, stopChart].forEach(c => c && c.update('none')); });
  wireUi();
  render();
  start();
})();

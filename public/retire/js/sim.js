// The market test: 10,000 possible futures, one shared set for the whole page.
// Each future has one random draw a year. Within a year growth is steady, so a whole year can be worked out in one step
// and still match month-by-month sums. The slow part (each future's yearly growth) is kept, so trying another amount,
// retirement age or spending takes a few milliseconds.
(function(){
  'use strict';
  const PATHS = 10000, YEARS = 200;
  // the steps of shade in the savings graph: 1%, then 5% to 95%, then 99%
  const LEVELS = [0.01].concat(Array.from({length: 19}, (_, i) => (i + 1) / 20), 0.99);
  let Z = null;
  function draws(){
    if (Z) return Z;
    let s = 20261019;
    const rnd = () => { s = (s + 0x6D2B79F5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    Z = new Float32Array(PATHS * YEARS);
    for (let k = 0; k < Z.length; k += 2){
      const u1 = Math.max(rnd(), 1e-12), u2 = rnd(), r = Math.sqrt(-2 * Math.log(u1));
      Z[k] = r * Math.cos(2 * Math.PI * u2); Z[k + 1] = r * Math.sin(2 * Math.PI * u2);
    }
    return Z;
  }
  // One year of growth after inflation and fees, for every future: G the year's growth, S what 1 a month adds up to,
  // T the same for money that prices shrink month by month. Kept for the last few settings used.
  const kept = [];
  function table(g, v, fees, infl, years){
    const key = [g, v, fees, infl].join('|');
    let tb = kept.find(x => x.key === key);
    if (tb && tb.years >= years) return tb;
    if (tb) kept.splice(kept.indexOf(tb), 1);
    const z = draws(), n = Math.min(YEARS, Math.ceil(years / 20) * 20), G = new Float32Array(PATHS * n), S = new Float32Array(PATHS * n), T = new Float32Array(PATHS * n);
    const real = (1 - fees) / (1 + infl), d = Math.pow(1 + infl, -1 / 12), d12 = 1 / (1 + infl);
    for (let k = 0; k < PATHS; k++) for (let y = 0; y < n; y++){
      // Good and bad years multiply the typical (compound) yearly growth, so no year can lose more than everything
      // and an average future ends close to steady growth, however bumpy the investment is.
      const a = (1 + g) * Math.exp(v * z[k * YEARS + y]) * real, m = Math.exp(Math.log(a) / 12), i = k * n + y;
      G[i] = a;
      S[i] = Math.abs(m - 1) < 1e-7 ? 12 : (a - 1) / (m - 1);
      T[i] = Math.abs(m - d) < 1e-7 ? 12 * Math.pow(d, 11) : (a - d12) / (m - d);
    }
    tb = {key, years: n, G, S, T};
    kept.push(tb); if (kept.length > 4) kept.shift();
    return tb;
  }

  // Money split between several places: every place has its own good and bad years, but related ones move together.
  // The first place uses the page's usual draws; the rest mix those with draws of their own (a Cholesky split).
  let sets = [];
  function normals(seed, n){
    let s = seed;
    const rnd = () => { s = (s + 0x6D2B79F5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    const o = new Float32Array(n);
    for (let k = 0; k < n; k += 2){ const r = Math.sqrt(-2 * Math.log(Math.max(rnd(), 1e-12))), a = 2 * Math.PI * rnd(); o[k] = r * Math.cos(a); if (k + 1 < n) o[k + 1] = r * Math.sin(a); }
    return o;
  }
  // a place's own yearly fee, or the plan's
  const feeOf = (h, fees) => h.f === undefined ? fees : h.f;
  function splitTables(hold, fees, infl, years){
    const key = JSON.stringify([hold.map(h => [h.g, h.v, h.id, feeOf(h, fees)]), infl]);
    let st = sets.find(x => x.key === key);
    if (st && st.years >= years) return st;
    sets = sets.filter(x => x !== st);
    const n = Math.min(YEARS, Math.ceil(years / 20) * 20), J = hold.length, z = draws(), link = window.MMA.places.link;
    const L = hold.map(() => new Float64Array(J));
    for (let i = 0; i < J; i++) for (let j = 0; j <= i; j++){
      let v = i === j ? 1 : link(hold[i].id, hold[j].id);
      for (let m = 0; m < j; m++) v -= L[i][m] * L[j][m];
      L[i][j] = i === j ? Math.sqrt(Math.max(v, 0)) : (L[j][j] > 1e-6 ? v / L[j][j] : 0);
    }
    // rounded guesses can contradict each other when there are many places: scale each row so every place keeps its own ups and downs
    L.forEach(r => { const n = Math.sqrt(r.reduce((s, v) => s + v * v, 0)); for (let j = 0; j < J; j++) r[j] /= n; });
    // a year's draws for everyone, then the next year's: a longer table starts with the same draws as a shorter one
    const own = hold.map((h, i) => i ? normals(777001 + 7919 * i, PATHS * n) : null);
    const real = hold.map(h => (1 - feeOf(h, fees)) / (1 + infl)), d = Math.pow(1 + infl, -1 / 12), d12 = 1 / (1 + infl);
    const G = hold.map(() => new Float32Array(PATHS * n)), T = hold.map(() => new Float32Array(PATHS * n));
    for (let k = 0; k < PATHS; k++) for (let y = 0; y < n; y++){
      const i = k * n + y, z0 = z[k * YEARS + y];
      for (let j = 0; j < J; j++){
        let x = L[j][0] * z0;
        for (let m = 1; m <= j; m++) x += L[j][m] * own[m][y * PATHS + k];
        const a = (1 + hold[j].g) * Math.exp(hold[j].v * x) * real[j], g = Math.exp(Math.log(a) / 12);
        G[j][i] = a; T[j][i] = Math.abs(g - d) < 1e-7 ? 12 * Math.pow(d, 11) : (a - d12) / (g - d);
      }
    }
    const GT = new Float32Array(PATHS * n * J * 2);
    for (let j = 0; j < J; j++) for (let i = 0, o = j * 2, w = J * 2; i < PATHS * n; i++, o += w){ GT[o] = G[j][i]; GT[o + 1] = T[j][i]; }
    st = {key, years: n, G, GT};
    sets.push(st); if (sets.length > 2) sets.shift();
    return st;
  }

  // q: the month-by-month model of a plan (makeModel in app.js), at least 100 years past retirement
  function open(q){
    const p = q.p, N = p.years, Yend = N + 100, H2 = Math.round(q.H2 / 12), d = Math.pow(1 + p.infl, -1 / 12);
    const hold = p.hold && (p.hold.length > 1 || p.hold[0].rule) ? p.hold : null, J = hold ? hold.length : 0, M = hold ? splitTables(hold, p.fees, p.infl, N) : null;
    const A = hold ? {years: 0} : table(p.growth, p.vol1, p.fees, p.infl, N), B = table(p.growthR, p.vol2, p.feesR === undefined ? p.fees : p.feesR, p.infl, Yend);
    const u = new Float64Array(Yend), al = new Float64Array(Yend), be = new Float64Array(Yend), one = new Float64Array(Yend);
    for (let y = 0; y < Yend; y++){
      u[y] = Math.pow(1 + p.raise, y) * Math.pow(d, 12 * y + 1);
      for (let m = 12 * y; m < 12 * y + 12; m++) one[y] += q.one[m] || 0;
      if (y >= N){
        // what's taken out is flat, or part of it shrinks with prices (a fixed pension does): fit both parts
        const w0 = q.wd[12 * y], w5 = q.wd[12 * y + 5], w11 = q.wd[12 * y + 11];
        let b = Math.abs(w11 - w0) < 1e-9 || d === 1 ? 0 : (w11 - w0) / (Math.pow(d, 11) - 1), a = w0 - b;
        if (Math.abs(a + b * Math.pow(d, 5) - w5) > 1e-6 * (1 + Math.abs(w5))){ let s = 0; for (let m = 0; m < 12; m++) s += q.wd[12 * y + m]; a = s / 12; b = 0; }
        al[y] = a; be[y] = b;
      }
    }
    const at100 = 100 - p.age, wLast = q.wd[12 * Yend - 1], nA = A.years, nB = B.years;
    const partner = y => (p.two && y < H2 ? p.pX : 0);

    // A split, up to retirement: each place grows on its own and gets its own share of what you add. Money going out is taken
    // from every place in proportion. Returns the total at retirement, or -1 - year if a cost couldn't be paid. see: called each year.
    // A place can stop getting money by itself: from an age (rule.k 'age', v years from now), once it's worth v ('amt', today's prices),
    // or once you own v units ('unit', price: what one costs now). Checked every birthday. to: the place that gets the money next, or -1.
    const pots = new Float64Array(J || 1), add = new Float64Array(J || 1), addP = new Float64Array(J || 1), price = new Float64Array(J || 1), offY = new Int32Array(J || 1);
    const rules = !!hold && hold.some(h => h.rule);
    const net = (hold || []).map(h => 1 - feeOf(h, p.fees)), GT = M ? M.GT : null, pm = Float64Array.from(hold || [], h => h.pm || 0), hasRule = (hold || []).map(h => !!h.rule);
    function shares(y){
      let changed = y === 0;
      for (let j = 0; j < J; j++){
        const r = hold[j].rule;
        if (r && offY[j] < 0 && (r.k === 'age' ? y >= r.v : r.k === 'amt' ? pots[j] >= r.v : pots[j] >= r.v * price[j])){ offY[j] = y; changed = true; }
      }
      if (!changed) return;
      for (let j = 0; j < J; j++) add[j] = addP[j] = 0;
      for (let j = 0; j < J; j++){
        let t = j, hops = 0;
        while (t >= 0 && offY[t] >= 0 && hops++ < J) t = hold[t].to === undefined ? -1 : hold[t].to;
        if (t >= 0 && offY[t] < 0){ add[t] += hold[j].s; addP[t] += pm[j]; }
      }
    }
    function split(k, X, stop, see){
      const at = k * M.years, end = stop === undefined ? N : Math.min(stop, N);
      let tot = 0;
      for (let j = 0; j < J; j++){ pots[j] = hold[j].a; tot += pots[j]; add[j] = hold[j].s; addP[j] = pm[j]; offY[j] = -1; price[j] = hold[j].rule ? hold[j].rule.price || 0 : 0; }
      for (let y = 0; y < N; y++){
        if (see) see(y, tot);
        if (one[y] > 0){
          // money coming in goes where new money goes by then
          let A = 0; for (let j = 0; j < J; j++) A += add[j];
          for (let j = 0; j < J; j++) pots[j] += one[y] * (A > 1e-9 ? add[j] / A : hold[j].s);
        }
        else if (one[y] < 0){ if (tot + one[y] < 0) return -1 - y; const f = 1 + one[y] / tot; for (let j = 0; j < J; j++) pots[j] *= f; }
        tot = 0;
        if (rules) shares(y);
        const uy = y < end ? u[y] : 0, both = y < H2;
        for (let j = 0, i = (at + y) * J * 2; j < J; j++, i += 2){
          const g = GT[i];
          if (hasRule[j]) price[j] *= g / net[j];
          tot += pots[j] = pots[j] * g + (uy === 0 ? 0 : (X * add[j] + (both ? addP[j] : 0)) * uy * GT[i + 1]);
        }
      }
      return tot;
    }
    // what each place could be worth when you stop work: a bad run, the middle and a good run
    function parts(X){
      const v = hold.map(() => new Float32Array(PATHS)), off = hold.map(() => new Float32Array(PATHS));
      for (let k = 0; k < PATHS; k++){ const r = split(k, X); for (let j = 0; j < J; j++){ v[j][k] = r < 0 ? 0 : pots[j]; off[j][k] = offY[j] < 0 ? Infinity : offY[j]; } }
      const at = (a, f) => a[Math.floor(f * (PATHS - 1))];
      // stop: the age adding stops in the middle future (null: not before you stop work); hit: how many futures get there
      return v.map((a, j) => { a.sort(); off[j].sort(); const s = at(off[j], 0.5);
        return {bad: at(a, 0.1), mid: at(a, 0.5), good: at(a, 0.9), stop: isFinite(s) ? p.age + s : null, hit: off[j].filter(isFinite).length / PATHS}; });
    }

    // Every future for one amount: the year (from today) its money runs out, or Infinity. fan: also keep each year's pot.
    function outs(X, stop, fan, count){
      const PATHS = count || 10000;
      const out = new Float64Array(PATHS), atL = new Float64Array(PATHS), early = stop !== undefined && stop < N;
      for (let k = 0; k < PATHS; k++){
        let P = q.start, o = Infinity;
        const iA = k * nA, iB = k * nB;
        let y0 = 0;
        if (hold){
          P = split(k, X, early ? stop : undefined, fan ? (y, v) => { if (y < fan.n) fan.v[k * fan.n + y] = v; } : null);
          if (P < 0){ out[k] = -1 - P; continue; }
          y0 = N;
        }
        for (let y = y0; y < Yend; y++){
          if (fan && y < fan.n) fan.v[k * fan.n + y] = P;
          if (y === at100) atL[k] = P;
          if (one[y] !== 0){ P += one[y]; if (P < 0){ o = y; break; } }
          const c = ((y < N && !(early && y >= stop) ? X : 0) + (early && y >= stop ? 0 : partner(y))) * u[y], P0 = P;
          if (y < N) P = P * A.G[iA + y] + c * A.T[iA + y];
          else {
            const j = iB + y;
            P = P * B.G[j] - al[y] * B.S[j] + (c - be[y]) * B.T[j];
            if (P < 0){ o = y + Math.min(0.999, Math.max(0, P0 / (P0 - P))); break; }
          }
        }
        if (o === Infinity && wLast > 0 && !(q.rB > 0 && P * q.rB >= wLast)){
          // after 100 years nothing changes any more: work out when it ends
          const r = q.rB, n = P <= 0 ? 0 : (Math.abs(r) < 1e-12 ? P / wLast : Math.log((wLast / r) / (wLast / r - P)) / Math.log(1 + r));
          o = Yend + Math.max(0, n) / 12;
        }
        out[k] = o;
      }
      return {out, atL};
    }
    // the share of futures that pass each age; 100 also needs the money to leave
    function run(X, stop){
      const {out, atL} = outs(X, stop), n = {70: 0, 80: 0, 90: 0, 100: 0, never: 0, five: 0};
      for (let k = 0; k < PATHS; k++){
        const a = p.age + out[k];
        if (a >= 70) n[70]++; if (a >= 80) n[80]++; if (a >= 90) n[90]++;
        if (a >= 100 && atL[k] >= q.legacy - 1e-6) n[100]++;
        if (out[k] === Infinity && atL[k] >= q.legacy - 1e-6) n.never++;
        // at least five years after you stop work
        if (out[k] >= N + 5) n.five++;
      }
      const s = out.slice().sort(), age = f => p.age + s[Math.floor(f * (PATHS - 1))];
      // when the money runs out before an age, how old you usually are by then (the middle one), or null if it never does
      const early = {};
      for (const a of [70, 80, 90, 100]){ let lo = 0, hi = PATHS; while (lo < hi){ const m = (lo + hi) >> 1; if (p.age + s[m] < a) lo = m + 1; else hi = m; } early[a] = lo ? p.age + s[lo >> 1] : null; }
      return {n, early, chance: n[100] / PATHS, bad: age(0.1), mid: age(0.5), good: age(0.9)};
    }
    // what each future needs when you stop work to last to an age. partner: still adding after that. The same whatever you add, so kept.
    const needs = {};
    function needAt(withPartner, to, count){
      const n = count || PATHS, key = withPartner + '|' + to + '|' + n;
      if (needs[key]) return needs[key];
      const o = new Float64Array(n);
      for (let k = 0; k < n; k++){
        let v = to === 100 ? q.legacy : 0;
        for (let y = to - p.age - 1; y >= N; y--){
          const j = k * nB + y;
          v = Math.max(0, (v + al[y] * B.S[j] + (be[y] - (withPartner ? partner(y) * u[y] : 0)) * B.T[j]) / B.G[j]);
          v = Math.max(one[y] < 0 ? -one[y] : 0, v - one[y]);
        }
        o[k] = v;
      }
      return needs[key] = o;
    }
    // one future's money when you stop work; below zero if a cost before then couldn't be paid
    function atEnd(k, X){
      if (hold) return split(k, X);
      let P = q.start;
      for (let y = 0; y < N; y++){ if (one[y] !== 0){ P += one[y]; if (P < 0) return -1; } P = P * A.G[k * nA + y] + (X + partner(y)) * u[y] * A.T[k * nA + y]; }
      return P;
    }
    const inflow = Array.from(one).slice(0, N).some(v => v > 0);
    const outflow = Array.from(one).slice(0, N).some(v => v < 0);
    // the chance to last to an age for one amount, from the first n futures
    const share = (X, n, to) => { const need = needAt(true, to || 100, n); let g = 0; for (let k = 0; k < n; k++) if (atEnd(k, X) >= need[k]) g++; return g / n; };
    // The least each future needs you to invest to last to 100, smallest first: gives the amount for any chance at once.
    const reqsOf = {};
    function required(to){
      to = to || 100;
      if (reqsOf[to]) return reqsOf[to];
      const reqs = new Float64Array(PATHS), needs = needAt(true, to);
      for (let k = 0; k < PATHS; k++){
        const iA = k * nA;
        const need = needs[k];
        if (hold){
          // no simple formula once money comes out of several places, so home in on each future's amount
          const base = split(k, 0);
          if (base >= need){ reqs[k] = 0; continue; }
          // without stop rules or big costs every extra 1 a month adds the same, so two tries give the answer
          let x1 = 1000, f1 = split(k, x1) - need;
          if (!rules && !outflow){ const more = f1 + need - base; reqs[k] = more > 0 ? (need - base) / more * 1000 : Infinity; continue; }
          // otherwise nearly a straight line: aim along it, keeping the answer between a try that's too low and one that's enough
          let lo = 0, fl = base - need, hi = 0, fh = 0;
          while (f1 < 0 && x1 < 1e10){ const g = (f1 - fl) / (x1 - lo); lo = x1; fl = f1; x1 = g > 0 ? Math.min(x1 * 8, Math.max(x1 * 1.05, (x1 - f1 / g) * 1.02)) : x1 * 4; f1 = split(k, x1) - need; }
          if (f1 < 0){ reqs[k] = Infinity; continue; }
          hi = x1; fh = f1;
          for (let n = 0; n < 24 && hi - lo > 5 + hi * 0.003; n++){
            let m = lo + (hi - lo) * -fl / (fh - fl); const w = hi - lo;
            m = n % 4 === 3 ? (lo + hi) / 2 : Math.min(hi - w * 0.02, Math.max(lo + w * 0.02, m + (n % 2 ? -1 : 1) * hi * 0.001));
            const f = split(k, m) - need; if (f >= 0){ hi = m; fh = f; } else { lo = m; fl = f; }
          }
          reqs[k] = hi; continue;
        }
        let a = q.start, b = 0, r = 0;
        const atLeast = v => { if (a < v) r = Math.max(r, b > 0 ? (v - a) / b : Infinity); };
        for (let y = 0; y < N; y++){
          if (one[y] !== 0){ if (one[y] < 0) atLeast(-one[y]); a += one[y]; }
          const i = iA + y;
          a = a * A.G[i] + partner(y) * u[y] * A.T[i]; b = b * A.G[i] + u[y] * A.T[i];
        }
        atLeast(need);
        reqs[k] = r;
      }
      return reqsOf[to] = reqs.sort();
    }
    // the smallest amount that reaches a chance, rounded up; null if none does
    // rough: straight from the list above, for drawing a curve
    function amount(c, to, rough){
      to = to || 100;
      const id = c + '|' + to;
      if (rules && !rough && found.has(id)) return found.get(id);
      const x = required(to)[Math.ceil(c * PATHS - 1e-9) - 1], s = x > 1e5 ? 100 : 10;
      let v = !isFinite(x) || x > 1e9 ? null : Math.ceil(x / s - 1e-9) * s;
      // with stop rules more a month isn't always better, so check the answer and look a little higher if it falls short
      if (rules && !rough && v !== null){
        let k = 0;
        while (k < 14 && chanceAt(v, to) < c){ v = Math.ceil((v + s) * (k < 4 ? 1.003 : 1.05) / s) * s; k++; }
        if (k === 14) v = null;
        found.set(id, v);
      }
      return v;
    }
    const found = new Map();
    // about what chance an amount gives, read from the same list
    const near = X => { const r = required(); let lo = 0, hi = PATHS; while (lo < hi){ const m = (lo + hi) >> 1; if (r[m] <= X + 1e-9) lo = m + 1; else hi = m; } return lo / PATHS; };
    const seen = new Map();
    const chanceAt = (X, to) => { if (rules){ const k = Math.round(X * 100) + '|' + (to || 100); if (!seen.has(k)) seen.set(k, share(X, PATHS, to)); return seen.get(k); } const r = required(to); let lo = 0, hi = PATHS; while (lo < hi){ const m = (lo + hi) >> 1; if (r[m] <= X + 1e-9) lo = m + 1; else hi = m; } return lo / PATHS; };
    // the chance to 100 for stopping at each birthday from now to retirement
    function stops(X){
      // what each future needs at retirement when the partner has stopped too
      const need = needAt(false, 100), good = new Float64Array(N + 1);
      if (hold && !outflow && !(rules && inflow)){
        // one pass forwards: what's there at each birthday, times what it grows by from then on
        const after = new Float64Array((N + 1) * J), gain = new Float64Array((N + 1) * J);
        for (let k = 0; k < PATHS; k++){
          const at = k * M.years;
          for (let j = 0; j < J; j++){
            let g = 1, extra = 0; after[N * J + j] = 1; gain[N * J + j] = 0;
            for (let y = N - 1; y >= 0; y--){ g *= M.G[j][at + y]; if (one[y] > 0) extra += one[y] * hold[j].s * g; after[y * J + j] = g; gain[y * J + j] = extra; }
          }
          split(k, X, undefined, y => { let t = 0; for (let j = 0; j < J; j++) t += pots[j] * after[y * J + j] + gain[y * J + j]; if (t >= need[k]) good[y]++; });
        }
        good[N] = chanceAt(X) * PATHS;
        return Array.from(good, v => v / PATHS);
      }
      for (let k = 0; k < PATHS; k++) for (let s = 0; s < N; s++){
        if (hold){ if (split(k, X, s) >= need[k]) good[s]++; continue; }
        let P = q.start, fine = true;
        for (let y = 0; y < N; y++){
          if (one[y] !== 0){ P += one[y]; if (P < 0){ fine = false; break; } }
          const i = k * nA + y;
          P = P * A.G[i] + (y < s ? (X + partner(y)) * u[y] * A.T[i] : 0);
        }
        if (fine && P >= need[k]) good[s]++;
      }
      good[N] = chanceAt(X) * PATHS;
      return Array.from(good, v => v / PATHS);
    }
    // each year's pot in poor, average and good futures, up to 100
    function fan(X){
      const n = at100 + 1, f = {n, v: new Float32Array(PATHS * n)}, col = new Float32Array(PATHS), r = {f10: [], f50: [], f90: []};
      const {atL} = outs(X, undefined, f);
      for (let y = 0; y < n; y++){
        if (y === at100) col.set(atL); else for (let k = 0; k < PATHS; k++) col[k] = f.v[k * n + y];
        const s = col.slice().sort(), at = x => s[Math.floor(x * (PATHS - 1))];
        r.f10.push(at(0.1)); r.f50.push(at(0.5)); r.f90.push(at(0.9));
      }
      return r;
    }
    // The savings at each age up to 100, for the graph. q: from the worst 1 in 100 to the best 1 in 100, in the steps of LEVELS (the middle one is
    // the middle). gone: the share of futures that have run out by each age. Uses every future unless told to use fewer.
    const curves = new Map();
    function curve(X, count){
      const K = count || PATHS, id = X + '|' + K;
      if (curves.has(id)) return curves.get(id);
      const n = at100 + 1, f = {n, v: new Float32Array(K * n)}, col = new Float32Array(K), {out, atL} = outs(X, undefined, f, K), r = {q: LEVELS.map(() => []), gone: new Array(n).fill(0)};
      for (let k = 0; k < K; k++) for (let y = Math.max(0, Math.floor(out[k]) + 1); y < n; y++) r.gone[y] += 1 / K;
      for (let y = 0; y < n; y++){
        for (let k = 0; k < K; k++) col[k] = y === at100 ? atL[k] : f.v[k * n + y];
        col.sort(); LEVELS.forEach((l, i) => r.q[i].push(col[Math.floor(l * (K - 1))]));
      }
      if (curves.size > 3) curves.clear();
      curves.set(id, r);
      return r;
    }
    return {rules, share, near, curve, parts: hold ? parts : null, run, amount, chanceAt, stops, fan, required};
  }
  window.MMA.sim = {PATHS, LEVELS, open};
})();

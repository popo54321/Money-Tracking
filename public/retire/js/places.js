// Where the money is kept: growth and yearly ups and downs for each choice, so people can tap instead of typing a percentage.
// g is the typical (middle) yearly growth, before inflation and fees: between the long-run record and today's forecasts. It isn't lowered to be
// safe, because the 10,000 futures already add the bad years. Not forecasts.
// g/v: until you stop work. g2/v2: afterwards, when most choices assume a calmer mix. k: which kind, for how parts move together.
// o2: what g2 was before December 2026, so saved plans that never changed it can move to today's.
// f: a typical yearly fund fee in %, taken off when someone hasn't typed their own; f2: after you stop work (the calmer mix). Read 23 Dec 2026 on
// stockanalysis.com: VT 0.06, VOO 0.03, QQQM 0.15, VWO 0.06, VNQ 0.13, BNDW 0.05, AOR (60/40) 0.15; TDEX 0.51 (stockanalysis.com and tradingview.com).
// Money market and Thai bond funds are 0 because their growth is already after fees. Gold, Bitcoin and bank savings: no fund, no yearly fee.
// Checked December 2026. Sources: Bank of Thailand deposit rates (Jul 2026); AIMC fund averages (May 2026); NYU Stern
// "Historical returns" 1928-2025 (S&P 500 10.0%, US 10-year 4.5%, gold 5.6%); MSCI ACWI factsheets, 30 Nov 2026 (8.7% a year since 1987 gross, 7.2%
// since Dec 2000 net of dividend tax);
// J.P. Morgan 2027 long-term assumptions (US large companies 7.5%, a balanced mix 7.0%, core property 7.9%); UBS Yearbook 2026; Nareit REITWatch Jan 2026; 
// Stock Exchange of Thailand research (total return 12.08% a year since 2002, reported May 2023 by Thansettakij; we assume less because that
// starts from a low point); BlackRock/iShares Bitcoin by year 2015-2024 (+36, +120, +1375, -74, +95, +305, +60, -64, +157, +120%).
// Bitcoin: 6% is the owner's choice, between gold and world shares. Its history is too short to support any figure, so the page says so.
(function(){
  'use strict';
  const P = [
    {id: 'bank', icon: '🏦', g: 1, v: 1, g2: 1, v2: 1, f: 0, f2: 0, k: 'cash', top: 1},
    {id: 'mix', icon: '⚖️', g: 7, v: 11, g2: 7, o2: 5, v2: 11, f: 0.15, f2: 0.15, k: 'mix', top: 1},
    {id: 'world', icon: '🌍', g: 8, v: 17, g2: 7, o2: 5, v2: 11, f: 0.06, f2: 0.15, k: 'share', top: 1, usd: 1},
    {id: 'sp500', icon: '🇺🇸', g: 9, v: 19, g2: 7, o2: 5, v2: 11, f: 0.03, f2: 0.15, k: 'share', top: 1, usd: 1},
    {id: 'gold', icon: '🪙', g: 5.5, v: 20, g2: 7, o2: 4, v2: 11, f: 0, f2: 0.15, k: 'gold', top: 1, usd: 1},
    {id: 'btc', icon: '₿', g: 6, v: 70, g2: 7, o2: 5, v2: 11, f: 0, f2: 0.15, k: 'btc', top: 1, usd: 1},
    {id: 'deposit', icon: '🔒', g: 1, v: 1, g2: 1, v2: 1, f: 0, f2: 0, k: 'cash', grp: 'steady'},
    {id: 'mmf', icon: '💧', g: 1, v: 1, g2: 1, v2: 1, f: 0, f2: 0, k: 'cash', grp: 'steady'},
    {id: 'thbond', icon: '📜', g: 2, v: 3, g2: 2, v2: 3, f: 0, f2: 0, k: 'bond', grp: 'steady'},
    {id: 'bond', icon: '🗞️', g: 4.5, v: 8, g2: 4.5, o2: 3, v2: 8, f: 0.05, f2: 0.05, k: 'bond', grp: 'steady', usd: 1},
    {id: 'reit', icon: '🏢', g: 8, v: 19, g2: 7, o2: 5, v2: 11, f: 0.13, f2: 0.15, k: 'share', grp: 'prop'},
    {id: 'em', icon: '🌏', g: 8, v: 23, g2: 7, o2: 5, v2: 11, f: 0.06, f2: 0.15, k: 'share', grp: 'share', usd: 1},
    {id: 'ndx', icon: '💻', g: 9, v: 24, g2: 7, o2: 5, v2: 11, f: 0.15, f2: 0.15, k: 'share', grp: 'share', usd: 1},
    {id: 'set', icon: '🇹🇭', g: 7, v: 25, g2: 7, o2: 4, v2: 11, f: 0.51, f2: 0.15, k: 'share', grp: 'share'}
  ];
  const by = id => P.find(x => x.id === id) || null;
  // how closely two kinds move together (1: always together). Our own rounded estimates; Bitcoin's are from its yearly results 2014-2025.
  const C = {share: {share: 0.85, mix: 0.85, bond: 0.2, gold: 0.1, btc: 0.6, cash: 0}, mix: {mix: 1, bond: 0.5, gold: 0.1, btc: 0.6, cash: 0},
    bond: {bond: 0.6, gold: 0.2, btc: 0.1, cash: 0}, gold: {gold: 1, btc: 0.25, cash: 0}, btc: {btc: 1, cash: 0}, cash: {cash: 1}};
  const together = (a, b) => a.id === b.id ? 1 : (C[a.k][b.k] !== undefined ? C[a.k][b.k] : C[b.k][a.k]);
  // the same for two parts of a split: a part with its own percentage (no id) is treated like shares
  // two rates of your own are two different things, so they move together like two kinds of shares
  const link = (a, b) => a === 'own' && b === 'own' ? 0.85 : together(by(a) || {id: a, k: 'share'}, by(b) || {id: b, k: 'share'});
  window.MMA.places = {all: P, by, link};
})();

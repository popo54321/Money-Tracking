/* Picks the language and the theme before the calculator starts, and loads them: Thai text (js/i18n/th.js, themes/th.js) if it's
   needed, and the theme's names, words and pictures (themes/<skin>.js). window.MMA.text is what the page shows. */
(function () {
  // the 30 levels in order (level 0 to 29), as app.js names them
  var KEYS = ['labour', 'wanderer', 'smith', 'miner', 'rat', 'innkeeper', 'bard', 'lord', 'pirate', 'hedge', 'mercenary',
    'squire', 'merchant', 'prince', 'pilgrim', 'alchemist', 'ranger', 'knight', 'druid', 'sage', 'dragon', 'sorcerer', 'monk',
    'priest', 'king', 'steward', 'general', 'archmage', 'emperor', 'god'];
  // a theme file calls this with its colours, words and its 30 levels: [name, description, picture (inside a 64×64 svg)]
  window.MMA.applyTheme = function (th) {
    // a text missing in Thai falls back to English
    var t = window.MMA.text = Object.assign({}, window.MMA.i18n.en, lang === 'th' ? window.MMA.i18n.th : null), icons = window.MMA.icons;
    var own = lang === 'th' && window.MMA.themesTh[skin];
    var w = own || { your: th.words.your, text: th.words.text, names: th.levels.map(function (lv) { return lv[0]; }), lines: window.MMA.lines[skin] };
    var set = function (k, v) { t[k] = v; if (t[k + '.f'] !== undefined) t[k + '.f'] = v; };
    th.levels.forEach(function (lv, i) {
      set('rk.' + KEYS[i], w.names[i]);
      // the fun line: just for fun, nothing about money (themes/lines.js)
      set('rk.' + KEYS[i] + '.d', w.lines[i]);
      icons[KEYS[i]] = '<svg viewBox="0 0 64 64" aria-hidden="true">' + lv[2] + '</svg>';
    });
    Object.keys(w.text).forEach(function (k) { set(k, w.text[k]); });
    var names = { your: w.your, god: w.names[29], top: w.names[28], zero: w.names[0] };
    ['quest.godTop', 'adv.comboGod', 'm.p10'].forEach(function (k) {
      set(k, t[k].replace(/\{(your|god|top|zero)\}/g, function (m, n) { return names[n]; }));
    });
    t['adv.needAll'] = t['adv.needAll'].replace('in the Calculator', 'in My details');
    // keep these words whole at the end of a line: phones may break them in two (\u2060 is an invisible “don't break here”)
    if (lang === 'th') Object.keys(t).forEach(function (k) { t[k] = t[k].replace(/เท่า(?=ไหร่|กัน)|แค่(?=ไหน)|หยุด(?=ทำงาน)|เดือน(?=ละ)/g, function (m) { return m + '\u2060'; }); });
    window.MMA.theme = { tiers: th.tiers, godBg: th.godBg, labourBg: th.labourBg };
  };
  var SKINS = ['financial', 'queenbee', 'fantasy', 'dino', 'wildlife', 'space'];
  var q = new URLSearchParams(location.search);
  // on the website the person picks a theme in Settings; inside Money Tracking the app says which one
  var skin = q.get('skin');
  try { if (!skin) skin = (JSON.parse(localStorage.getItem('paying-in-stop-v4') || '{}').ui || {}).skin; } catch (e) { skin = null; }
  if (q.get('look')) document.documentElement.setAttribute('data-in-app', '');
  // Financial is the usual look
  if (SKINS.indexOf(skin) < 0) skin = 'financial';
  document.documentElement.setAttribute('data-skin', skin);
  // The language someone picked. Otherwise English for people who used the page before it had Thai, and the phone's own language for new ones.
  // ?lang=th in a link picks Thai once; the button at the top still changes it afterwards.
  var LANG_KEY = 'paying-in-lang-v1', ok = function (l) { return l === 'th' || l === 'en'; }, lang = q.get('lang');
  // Money Tracking has no Thai: English there, and the language picked on the website (same phone, same storage) is left alone
  var inApp = !!q.get('look');
  if (inApp) lang = 'en';
  else try {
    if (ok(lang)){
      localStorage.setItem(LANG_KEY, lang);
      q.delete('lang'); history.replaceState(null, '', location.pathname + (String(q) ? '?' + q : '') + location.hash);
    } else lang = localStorage.getItem(LANG_KEY);
    if (!ok(lang) && localStorage.getItem('paying-in-stop-v4')) lang = 'en';
  } catch (e) {}
  if (!ok(lang)){
    lang = /^th/i.test(navigator.language || '') ? 'th' : 'en';
    // keep it: picking a theme saves the page's settings, and next time this person would look like someone from before Thai
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) {}
  }
  window.MMA.lang = lang;
  document.documentElement.lang = lang === 'th' ? 'th' : 'en-GB';
  if (lang === 'th') document.write('<script src="js/i18n/th.js"><\/script><script src="themes/th.js"><\/script>');
  // a classic script written here runs before app.js, which comes next in the page
  document.write('<script src="themes/' + skin + '.js"><\/script>');
  // the level picture pops whenever the level changes
  // pressing a button shows: it stays darker for a moment, even after a quick tap
  document.addEventListener('pointerdown', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!b || b.disabled) return;
    b.classList.add('is-pressed');
    var since = Date.now();
    var off = function () {
      window.removeEventListener('pointerup', off);
      window.removeEventListener('pointercancel', off);
      setTimeout(function () { b.classList.remove('is-pressed'); }, Math.max(0, 160 - (Date.now() - since)));
    };
    window.addEventListener('pointerup', off);
    window.addEventListener('pointercancel', off);
  }, { passive: true });
  document.addEventListener('touchstart', function () {}, { passive: true });
  document.addEventListener('DOMContentLoaded', function () {
    // the leaf at the top becomes the theme's own picture (its level 28)
    var sprout = document.querySelector('.hero svg.sprout'), top = window.MMA.icons && window.MMA.icons.emperor;
    if (sprout && top) {
      sprout.innerHTML = '<circle cx="32" cy="32" r="30" fill="var(--keep-soft)"/><g transform="translate(9 9) scale(.72)">' +
        top.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '') + '</g>';
    }
    var name = document.getElementById('rpgName');
    if (!name || !window.MutationObserver) return;
    var last = name.textContent;
    new MutationObserver(function () {
      if (name.textContent === last) return;
      last = name.textContent;
      var icon = document.querySelector('.rpgicon');
      if (!icon) return;
      icon.classList.remove('th-pop');
      void icon.offsetWidth;
      icon.classList.add('th-pop');
    }).observe(name, { childList: true, characterData: true, subtree: true });
  });
})();

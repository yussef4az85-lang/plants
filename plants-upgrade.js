/*!
 * موسوعة النباتات الكبرى (نبتتك) — حزمة التحسينات
 * ضعها في سطر واحد قبل </body> وبعد سكربتات الموسوعة:
 *   <script src="plants-upgrade.js"></script>
 * لا تُعدّل بيانات النباتات ولا الكود الأصلي؛ تعمل فوقه وتصلح وتضيف.
 */
(function () {
  'use strict';

  if (typeof plantData === 'undefined' || typeof displayPlants !== 'function' || typeof showModal !== 'function') {
    console.warn('[upgrade] لم يُعثر على كود الموسوعة الأساسي، لم تُطبَّق التحسينات.');
    return;
  }

  /* =====================================================================
   * أدوات عامة
   * ===================================================================== */
  const PAGE_SIZE = 48;
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const SEASONS = { 'ربيع': [3, 4, 5], 'صيف': [6, 7, 8], 'خريف': [9, 10, 11], 'شتاء': [12, 1, 2] };
  const CAT_NAMES = (typeof categoryNames !== 'undefined') ? categoryNames : {};

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const readJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

  // توحيد النص العربي للبحث: همزات، تاء مربوطة، ألف مقصورة، تشكيل
  const norm = s => String(s == null ? '' : s).toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/\s+/g, ' ').trim();

  const MN = MONTHS.map(norm);

  function curMonth() {
    try {
      return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', month: 'numeric' }).format(new Date()));
    } catch (e) { return new Date().getMonth() + 1; }
  }

  const svgPlaceholder = t => 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect fill="#d8f3dc" width="400" height="300"/>' +
    '<text fill="#2d6a4f" font-family="sans-serif" font-size="20" font-weight="bold" x="50%" y="50%" text-anchor="middle" dy=".3em">' + t + '</text></svg>');
  const LOADING_IMG = svgPlaceholder('🌿 جاري تحميل الصورة...');
  const NO_IMG = svgPlaceholder('🌿 موسوعة النباتات');

  /* =====================================================================
   * 1) تحليل البيانات الموجودة (مواسم الزراعة، الري، الإضاءة)
   * ===================================================================== */
  function parseMonths(txt) {
    const t = norm(txt), set = new Set();
    if (!t) return set;
    if (/طوال العام|على مدار العام/.test(t)) { for (let i = 1; i <= 12; i++) set.add(i); return set; }
    const alt = MN.join('|');
    const used = [];
    const rangeRe = new RegExp('(' + alt + ')\\s*[–—\\-]\\s*(' + alt + ')', 'g');
    let m;
    while ((m = rangeRe.exec(t))) {
      const a = MN.indexOf(m[1]) + 1, b = MN.indexOf(m[2]) + 1;
      for (let i = a, guard = 0; guard < 13; i = (i % 12) + 1, guard++) { set.add(i); if (i === b) break; }
      used.push([m.index, m.index + m[0].length]);
    }
    const wordRe = new RegExp('(' + alt + ')', 'g');
    while ((m = wordRe.exec(t))) {
      const idx = m.index;
      if (!used.some(r => idx >= r[0] && idx < r[1])) set.add(MN.indexOf(m[1]) + 1);
    }
    if (!set.size) {
      Object.keys(SEASONS).forEach(k => { if (t.indexOf(k) !== -1) SEASONS[k].forEach(x => set.add(x)); });
    }
    return set;
  }

  function wateringDays(txt) {
    const t = norm(txt);
    let m;
    if (/يوميا|يوما بعد يوم/.test(t)) return 1;
    if ((m = t.match(/كل\s*(\d+)(?:\s*[–—\-]\s*\d+)?\s*ايام/))) return Number(m[1]);
    if ((m = t.match(/(\d+)\s*اسابيع/))) return Number(m[1]) * 7;
    if (/اسبوعين/.test(t)) return 14;
    if (/شهريا/.test(t)) return 30;
    if (/3 مرات|ثلاث مرات/.test(t)) return 2;
    if (/مرتين/.test(t)) return 3;
    if (/اسبوعيا/.test(t)) return 7;
    return null;
  }

  function waterInfo(txt) {
    const days = wateringDays(txt);
    let level = 'mid';
    if (days != null) level = days >= 14 ? 'low' : (days <= 2 ? 'high' : 'mid');
    else if (/منتظم|رطوب/.test(norm(txt))) level = 'high';
    return { days: days, level: level };
  }

  function lightInfo(txt) {
    const t = norm(txt);
    return { shade: /ظل|ضعيف|منخفض/.test(t), sun: /شمس (كامل|حار|ساطع|مباشر|صحراو|استوائي)/.test(t) };
  }

  const WATER_LABEL = { low: 'قليل', mid: 'متوسط', high: 'كثير' };

  /* =====================================================================
   * 2) إصلاح البيانات: حذف المكرر تمامًا + معرّفات فريدة
   * ===================================================================== */
  function repairData() {
    const seen = new Set(), usedIds = new Set();
    let maxId = plantData.reduce((m, p) => Math.max(m, Number(p.id) || 0), 0);
    const clean = [], removed = [], reassigned = [];

    plantData.forEach(p => {
      const key = norm(p.name) + '|' + norm(p.en);
      if (seen.has(key)) { removed.push(p.name + ' (#' + p.id + ')'); return; }
      seen.add(key);
      if (usedIds.has(p.id)) { reassigned.push(p.name + ': ' + p.id + ' → ' + (maxId + 1)); p.id = ++maxId; }
      usedIds.add(p.id);
      clean.push(p);
    });

    plantData.length = 0;
    clean.forEach(p => plantData.push(p));

    plantData.forEach(p => {
      p._m = parseMonths(p.plantingTime);
      const w = waterInfo(p.water);
      p._w = w.level; p._wd = w.days;
      p._l = lightInfo(p.light);
      p._n = norm(p.name);
      p._e = String(p.en || '').toLowerCase();
      p._h = norm([p.name, p.en, p.desc, p.uses, CAT_NAMES[p.cat]].join(' '));
    });

    // تنبيه للمراجعة اليدوية: نباتات بنفس الاسم العلمي والتصنيف
    const groups = {};
    plantData.forEach(p => { const k = p.cat + '|' + String(p.en).toLowerCase(); (groups[k] = groups[k] || []).push(p.name + ' #' + p.id); });
    const dupGroups = Object.keys(groups).filter(k => groups[k].length > 1).map(k => groups[k].join('  |  '));

    if (removed.length) console.info('[upgrade] حُذفت نسخ مكررة تمامًا (' + removed.length + '):', removed);
    if (reassigned.length) console.info('[upgrade] أُعيد ترقيم معرّفات متعارضة (' + reassigned.length + '):', reassigned);
    if (dupGroups.length) console.info('[upgrade] نباتات محتملة التكرار (نفس الاسم العلمي) للمراجعة (' + dupGroups.length + '):', dupGroups);
  }

  /* =====================================================================
   * 3) جلب الصور: متزامن محدود، مهلة، كاش للفشل، حفظ آمن
   * ===================================================================== */
  const FAIL_KEY = 'plantImagesFail_v2';
  const FAIL_TTL = 7 * 24 * 3600 * 1000;
  const fails = readJSON(FAIL_KEY, {});
  const cacheObj = (typeof imageCache !== 'undefined') ? imageCache : readJSON('plantImagesCache', {});
  const pending = new Map();
  const jobs = [];
  let active = 0;

  function okPhoto(u) {
    if (!u || typeof u !== 'string') return false;
    const l = u.toLowerCase();
    return !/\.svg(\?|$)/.test(l) && !/illustration|drawing|diagram|\bmap\b|icon|logo/.test(l);
  }

  function saveCache() {
    if (writeJSON('plantImagesCache', cacheObj)) return;
    const keys = Object.keys(cacheObj);
    keys.slice(0, Math.ceil(keys.length / 2)).forEach(k => { delete cacheObj[k]; });
    writeJSON('plantImagesCache', cacheObj);
  }

  async function getJSON(url, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || 7000);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; } finally { clearTimeout(t); }
  }

  async function lookupImage(sci) {
    const name = String(sci).split(' ').slice(0, 2).join(' ').replace(/[()'"]/g, '').trim();
    if (!name) return null;
    const q = encodeURIComponent(name);
    let d, u;

    d = await getJSON('https://en.wikipedia.org/api/rest_v1/page/summary/' + q + '?redirect=true');
    u = d && d.thumbnail && d.thumbnail.source;
    if (okPhoto(u)) return u;

    d = await getJSON('https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=' + q +
      '&gsrlimit=1&prop=pageimages&piprop=thumbnail&pithumbsize=400&format=json&origin=*');
    if (d && d.query && d.query.pages) {
      const pg = Object.values(d.query.pages)[0];
      u = pg && pg.thumbnail && pg.thumbnail.source;
      if (okPhoto(u)) return u;
    }

    d = await getJSON('https://api.inaturalist.org/v1/taxa?q=' + q + '&per_page=1');
    u = d && d.results && d.results[0] && d.results[0].default_photo && d.results[0].default_photo.medium_url;
    if (okPhoto(u)) return u;

    d = await getJSON('https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=' + q +
      '&gsrnamespace=6&gsrlimit=3&prop=imageinfo&iiprop=url&iiurlwidth=400&format=json&origin=*');
    if (d && d.query && d.query.pages) {
      const pages = Object.values(d.query.pages);
      for (let i = 0; i < pages.length; i++) {
        u = pages[i].imageinfo && pages[i].imageinfo[0] && pages[i].imageinfo[0].thumburl;
        if (okPhoto(u)) return u;
      }
    }
    return null;
  }

  function pump() {
    while (active < 4 && jobs.length) {
      const job = jobs.shift();
      active++;
      job().then(function () { active--; pump(); }, function () { active--; pump(); });
    }
  }

  function getImage(sci) {
    const cached = cacheObj[sci];
    if (cached && okPhoto(cached)) return Promise.resolve(cached);
    if (fails[sci] && Date.now() - fails[sci] < FAIL_TTL) return Promise.resolve(null);
    if (pending.has(sci)) return pending.get(sci);
    const p = new Promise(resolve => {
      jobs.push(async function () {
        let url = null;
        try { url = await lookupImage(sci); } catch (e) { url = null; }
        if (url) { cacheObj[sci] = url; saveCache(); delete fails[sci]; }
        else { fails[sci] = Date.now(); }
        writeJSON(FAIL_KEY, fails);
        pending.delete(sci);
        resolve(url);
      });
      pump();
    });
    pending.set(sci, p);
    return p;
  }

  // يستبدل طابور الصور القديم بالطابور الجديد
  window.processImageQueue = async function () {
    while (typeof requestQueue !== 'undefined' && requestQueue.length) {
      const item = requestQueue.shift();
      const img = item.imgElement;
      getImage(item.scientificName).then(u => { img.src = u || NO_IMG; });
    }
  };

  /* =====================================================================
   * 4) الحالة والتصفية والعرض
   * ===================================================================== */
  const grid = document.getElementById('plantsGrid');
  const loader = document.getElementById('loader');
  const searchInput = document.getElementById('searchInput');
  const modalEl = document.getElementById('modal');
  const state = { cat: 'all', term: '', extra: 'all', sort: 'default', list: [], shown: 0 };
  let currentPlantId = null, pushed = false, skipPush = false, lastFocus = null;

  function favIds() { return (typeof getSavedPlants === 'function') ? getSavedPlants() : []; }

  function extraMatch(p, month) {
    switch (state.extra) {
      case 'now': return p._m.has(month);
      case 'lowWater': return p._w === 'low';
      case 'shade': return p._l.shade;
      case 'sun': return p._l.sun;
      default: return true;
    }
  }

  function compute() {
    const terms = norm(state.term).split(' ').filter(Boolean);
    const favs = favIds();
    const month = curMonth();
    let list = plantData.filter(p => {
      if (state.cat === 'favorites') { if (favs.indexOf(p.id) === -1) return false; }
      else if (state.cat !== 'all' && p.cat !== state.cat) return false;
      if (!extraMatch(p, month)) return false;
      return terms.every(t => p._h.indexOf(t) !== -1);
    });

    if (terms.length && state.sort === 'default') {
      const t0 = terms[0];
      const score = p => p._n.indexOf(t0) === 0 ? 4 : p._n.indexOf(t0) !== -1 ? 3 : p._e.indexOf(t0) !== -1 ? 2 : 1;
      list = list.map((p, i) => ({ p: p, s: score(p), i: i })).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.p);
    }
    if (state.sort === 'alpha') list = list.slice().sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    if (state.sort === 'water') {
      const order = { low: 0, mid: 1, high: 2 };
      list = list.slice().sort((a, b) => order[a._w] - order[b._w]);
    }
    return list;
  }

  const io = ('IntersectionObserver' in window) ? new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      io.unobserve(en.target);
      hydrateImg(en.target);
    });
  }, { rootMargin: '300px' }) : null;

  function hydrateImg(img) {
    const sci = img.dataset.sci;
    getImage(sci).then(u => { img.src = u || NO_IMG; });
  }

  function cardHTML(p, fav) {
    const light = p._l.shade ? '🌥️ ظل' : (p._l.sun ? '☀️ شمس' : '🌤️ معتدل');
    const now = p._m.has(curMonth()) ? '<span class="upg-now">🌱 ازرع الآن</span>' : '';
    const cached = cacheObj[p.en];
    const src = (cached && okPhoto(cached)) ? cached : LOADING_IMG;
    return '<span class="category-tag">' + esc(CAT_NAMES[p.cat] || p.cat) + '</span>' +
      '<button type="button" class="card-fav' + (fav ? ' on' : '') + '" data-fav="' + p.id + '" aria-pressed="' + (fav ? 'true' : 'false') +
      '" aria-label="' + (fav ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة') + '">' + (fav ? '♥' : '♡') + '</button>' +
      '<img src="' + src + '" data-sci="' + esc(p.en) + '" alt="' + esc(p.name) + '" referrerpolicy="no-referrer" decoding="async">' +
      '<h3>' + esc(p.name) + '</h3>' +
      '<div class="upg-meta"><span title="كمية الري">💧 ' + WATER_LABEL[p._w] + '</span><span>' + light + '</span>' + now + '</div>';
  }

  function appendBatch() {
    if (state.shown >= state.list.length) return;
    const favs = favIds();
    const frag = document.createDocumentFragment();
    const end = Math.min(state.shown + PAGE_SIZE, state.list.length);
    for (let i = state.shown; i < end; i++) {
      const p = state.list[i];
      const card = document.createElement('div');
      card.className = 'plant-card';
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', 'عرض تفاصيل ' + p.name);
      card.dataset.id = p.id;
      card.innerHTML = cardHTML(p, favs.indexOf(p.id) !== -1);
      const img = card.querySelector('img');
      img.addEventListener('error', function () {
        if (img.src === NO_IMG) return;
        if (cacheObj[p.en] === img.src) { delete cacheObj[p.en]; saveCache(); }
        img.src = NO_IMG;
      });
      if (img.src.indexOf('data:image/svg+xml') === 0) { if (io) io.observe(img); else hydrateImg(img); }
      frag.appendChild(card);
    }
    grid.appendChild(frag);
    state.shown = end;
    updateLoader();
  }

  function updateLoader() {
    const total = state.list.length;
    if (!total) {
      loader.innerHTML = '<div class="upg-empty">لا توجد نباتات مطابقة 🌿<br><button type="button" class="upg-btn" data-act="clear">مسح البحث والفلاتر</button></div>';
    } else if (state.shown < total) {
      loader.innerHTML = 'تم عرض ' + state.shown + ' من ' + total + ' نبتة <button type="button" class="upg-btn" data-act="more">عرض المزيد</button>';
    } else {
      loader.textContent = 'تم عرض ' + total + ' نبتة';
    }
    const c = $('#upgCount'); if (c) c.textContent = total + ' نبتة';
  }

  window.displayPlants = function (filterCat, searchTerm) {
    state.cat = filterCat || 'all';
    state.term = searchTerm || '';
    if (state.cat !== 'favorites') {
      try { isFavoritesOpen = false; } catch (e) { /* غير معرّف بعد */ }
      const fb = document.getElementById('favHeaderBtn');
      if (fb) { fb.style.background = '#fff0f3'; fb.style.color = '#e11d48'; }
    }
    state.list = compute();
    state.shown = 0;
    grid.innerHTML = '';
    appendBatch();
    updateLoader();
    syncChips();
    const potd = $('#potd');
    if (potd) potd.style.display = (state.cat === 'all' && !state.term && state.extra === 'all') ? '' : 'none';
  };

  function rerender() { displayPlants(state.cat, searchInput ? searchInput.value : state.term); }

  /* ---- أحداث الشبكة (تفويض واحد) ---- */
  grid.addEventListener('click', e => {
    const favBtn = e.target.closest('[data-fav]');
    if (favBtn) {
      e.stopPropagation();
      if (typeof toggleFavoritePlant === 'function') toggleFavoritePlant(Number(favBtn.dataset.fav));
      return;
    }
    const card = e.target.closest('.plant-card');
    if (card) openById(Number(card.dataset.id));
  });
  grid.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('plant-card')) {
      e.preventDefault();
      openById(Number(e.target.dataset.id));
    }
  });
  loader.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'more') appendBatch();
    if (b.dataset.act === 'clear') {
      state.extra = 'all'; state.sort = 'default';
      if (searchInput) searchInput.value = '';
      const s = $('#upgSort'); if (s) s.value = 'default';
      displayPlants('all', '');
      $$('.filter-btn').forEach(b2 => b2.classList.toggle('active', b2.dataset.cat === 'all'));
    }
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) appendBatch(); }, { rootMargin: '600px' }).observe(loader);
  }

  // مزامنة قلوب البطاقات عند تغيير المفضلة من أي مكان
  const _toggleFav = window.toggleFavoritePlant;
  if (typeof _toggleFav === 'function') {
    window.toggleFavoritePlant = function (id) {
      _toggleFav(id);
      const favs = favIds();
      $$('.card-fav').forEach(b => {
        const on = favs.indexOf(Number(b.dataset.fav)) !== -1;
        b.classList.toggle('on', on);
        b.textContent = on ? '♥' : '♡';
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (state.cat === 'favorites' && modalEl.style.display !== 'block') rerender();
    };
  }

  /* =====================================================================
   * 5) البحث (إصلاح خطأ البحث داخل المفضلة + تأخير بسيط)
   * ===================================================================== */
  if (searchInput) {
    searchInput.oninput = null;
    let tm;
    searchInput.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(rerender, 150); });
  }

  /* =====================================================================
   * 6) النافذة: روابط مباشرة لكل نبتة، زر الرجوع، Esc، قفل التمرير
   * ===================================================================== */
  function plantUrl(p) { return location.href.split('#')[0] + '#plant-' + p.id; }

  const _showModal = window.showModal;
  window.showModal = function (p, img) {
    const wasOpen = modalEl.style.display === 'block';
    if (!wasOpen) lastFocus = document.activeElement;
    currentPlantId = p.id;
    if (!skipPush) {
      try {
        if (wasOpen) history.replaceState({ plantModal: true }, '', '#plant-' + p.id);
        else { history.pushState({ plantModal: true }, '', '#plant-' + p.id); pushed = true; }
      } catch (e) { /* file:// وبعض البيئات */ }
    }
    skipPush = false;
    _showModal(p, img);
    document.body.style.overflow = 'hidden';
    document.title = p.name + ' | موسوعة النباتات';
    const mc = $('.modal-content', modalEl); if (mc) mc.scrollTop = 0;
    enhanceModal(p);
    const cb = $('.close', modalEl); if (cb) cb.focus({ preventScroll: true });
  };

  function hideModal() {
    modalEl.style.display = 'none';
    document.body.style.overflow = '';
    document.title = 'موسوعة النباتات الكبرى';
    currentPlantId = null;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) { } }
  }

  function closeModal() {
    if (modalEl.style.display !== 'block') return;
    if (pushed && history.state && history.state.plantModal) { pushed = false; history.back(); }
    else {
      hideModal();
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
    }
  }

  function openById(id) {
    const p = plantData.find(x => x.id === id);
    if (!p) return;
    const cached = cacheObj[p.en];
    showModal(p, (cached && okPhoto(cached)) ? cached : LOADING_IMG);
    if (!(cached && okPhoto(cached))) {
      getImage(p.en).then(u => {
        const mi = $('#modalData img');
        if (mi && currentPlantId === p.id) mi.src = u || NO_IMG;
      });
    }
  }
  window.openPlantById = openById;

  const closeBtn = $('.close', modalEl);
  if (closeBtn) {
    closeBtn.onclick = closeModal;
    closeBtn.setAttribute('role', 'button');
    closeBtn.setAttribute('tabindex', '0');
    closeBtn.setAttribute('aria-label', 'إغلاق');
    closeBtn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); closeModal(); } });
  }
  window.onclick = function (e) { if (e.target === modalEl) closeModal(); };
  modalEl.setAttribute('role', 'dialog');
  modalEl.setAttribute('aria-modal', 'true');

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const lm = document.getElementById('legalModal');
    if (lm && lm.style.display === 'flex' && typeof closeLegalModal === 'function') { closeLegalModal(); return; }
    closeModal();
  });

  window.addEventListener('popstate', () => {
    const m = location.hash.match(/^#plant-(\d+)$/);
    if (m) { skipPush = true; pushed = true; openById(Number(m[1])); }
    else if (modalEl.style.display === 'block') { pushed = false; hideModal(); }
  });

  /* ---- إضافات داخل النافذة: مشاركة صحيحة، تذكير الري، أفضل موعد زراعة ---- */
  function plantingTip(p) {
    const m = curMonth();
    if (!p._m.size) return '';
    if (p._m.has(m)) return '✅ <b>الوقت مناسب للزراعة الآن</b> (' + MONTHS[m - 1] + ').';
    for (let i = 1; i <= 12; i++) {
      const nm = ((m - 1 + i) % 12) + 1;
      if (p._m.has(nm)) {
        const away = i === 1 ? 'بعد شهر' : i === 2 ? 'بعد شهرين' : i <= 10 ? 'بعد ' + i + ' أشهر' : 'بعد ' + i + ' شهرًا';
        return '⏳ أقرب موعد للزراعة: <b>' + MONTHS[nm - 1] + '</b> (' + away + ').';
      }
    }
    return '';
  }

  const icsEsc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

  function downloadICS(p, days) {
    const d = new Date(); d.setDate(d.getDate() + 1);
    const pad = n => String(n).padStart(2, '0');
    const ds = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const title = '💧 ري ' + p.name;
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nabtatak//AR//EN', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT', 'UID:plant-' + p.id + '-' + Date.now() + '@nabtatak', 'DTSTAMP:' + stamp,
      'DTSTART:' + ds + 'T090000', 'RRULE:FREQ=DAILY;INTERVAL=' + days,
      'SUMMARY:' + icsEsc(title),
      'DESCRIPTION:' + icsEsc('موعد الري: ' + (p.water || '') + ' — الإضاءة: ' + (p.light || '')),
      'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(title), 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'watering-' + p.id + '.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function enhanceModal(p) {
    const url = plantUrl(p);
    const text = p.name + ' (' + p.en + ') — دليل العناية الكامل في موسوعة النباتات 🌿';

    $$('#modalData a[href*="whatsapp.com"]').forEach(a => { a.href = 'https://wa.me/?text=' + encodeURIComponent(text + '\n' + url); });
    $$('#modalData a[href*="facebook.com"]').forEach(a => { a.href = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url); });

    const wa = $('#modalData a[href*="wa.me"]');
    if (wa && navigator.share && wa.parentElement && !$('.upg-share', wa.parentElement)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'upg-share'; b.textContent = '🔗 مشاركة';
      b.addEventListener('click', () => { navigator.share({ title: p.name, text: text, url: url }).catch(function () { }); });
      wa.parentElement.insertBefore(b, wa);
    }

    const care = $('#modalData .care-info');
    if (care && !$('.upg-tip', modalEl)) {
      const tip = plantingTip(p);
      const days = p._wd;
      const box = document.createElement('div');
      box.className = 'upg-tip';
      box.innerHTML = (tip ? '<div>' + tip + '</div>' : '') +
        (days ? '<button type="button" class="upg-btn" data-ics="1">📆 أضف تذكير الري إلى التقويم (كل ' + days + (days === 1 ? ' يوم' : ' أيام') + ')</button>' : '');
      care.insertAdjacentElement('afterend', box);
      const ib = box.querySelector('[data-ics]');
      if (ib) ib.addEventListener('click', () => downloadICS(p, days));
    }
  }

  // الطباعة: افتح كل الأقسام قبل الطباعة
  const reopen = [];
  window.addEventListener('beforeprint', () => {
    $$('#modalData details').forEach(d => { if (!d.open) { d.open = true; reopen.push(d); } });
  });
  window.addEventListener('afterprint', () => { while (reopen.length) reopen.pop().open = false; });

  /* =====================================================================
   * 7) واجهة جديدة: نبتة اليوم + فلاتر ذكية + ترتيب + عشوائي + وضع ليلي
   * ===================================================================== */
  function potdPlant() {
    let key = '';
    try { key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date()); } catch (e) { key = new Date().toDateString(); }
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    return plantData[h % plantData.length];
  }

  function syncChips() {
    $$('.upg-chip').forEach(c => {
      const on = c.dataset.x === state.extra;
      c.classList.toggle('active', on);
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function applyTheme(dark) {
    document.documentElement.classList.toggle('upg-dark', dark);
    const b = $('#upgTheme'); if (b) { b.textContent = dark ? '☀️' : '🌙'; b.setAttribute('aria-label', dark ? 'الوضع النهاري' : 'الوضع الليلي'); }
    const mt = $('meta[name="theme-color"]'); if (mt) mt.setAttribute('content', dark ? '#111111' : '#f4f7f5');
  }

  function buildUI() {
    const anchor = $('.filter-bar');
    if (!anchor) return;
    const potd = potdPlant();
    const wrap = document.createElement('div');
    wrap.className = 'upg-wrap';
    wrap.innerHTML =
      '<div id="potd" class="upg-potd">' +
        '<img id="potdImg" alt="" src="' + LOADING_IMG + '" referrerpolicy="no-referrer">' +
        '<div><small>🌟 نبتة اليوم</small><h2>' + esc(potd.name) + '</h2>' +
        '<p>' + esc(potd.desc) + '</p>' +
        '<button type="button" class="upg-btn" data-open="' + potd.id + '">اعرف المزيد</button></div>' +
      '</div>' +
      '<div class="upg-bar">' +
        '<div class="upg-row" role="group" aria-label="فلاتر ذكية">' +
          '<button type="button" class="upg-chip" data-x="now">🌱 ازرع الآن (' + MONTHS[curMonth() - 1] + ')</button>' +
          '<button type="button" class="upg-chip" data-x="lowWater">💧 قليلة الري</button>' +
          '<button type="button" class="upg-chip" data-x="shade">🌥️ تتحمل الظل</button>' +
          '<button type="button" class="upg-chip" data-x="sun">☀️ تحب الشمس</button>' +
        '</div>' +
        '<div class="upg-row">' +
          '<select id="upgSort" aria-label="ترتيب النتائج">' +
            '<option value="default">الترتيب الافتراضي</option><option value="alpha">أبجدي</option><option value="water">الأقل احتياجًا للماء</option>' +
          '</select>' +
          '<button type="button" class="upg-btn" id="upgRandom">🎲 نبتة عشوائية</button>' +
          '<button type="button" class="upg-btn" id="upgTheme" aria-label="الوضع الليلي">🌙</button>' +
          '<span id="upgCount" aria-live="polite"></span>' +
        '</div>' +
      '</div>';
    anchor.insertAdjacentElement('afterend', wrap);

    getImage(potd.en).then(u => { const i = $('#potdImg'); if (i) i.src = u || NO_IMG; });

    wrap.addEventListener('click', e => {
      const chip = e.target.closest('.upg-chip');
      if (chip) { state.extra = (state.extra === chip.dataset.x) ? 'all' : chip.dataset.x; rerender(); return; }
      const op = e.target.closest('[data-open]');
      if (op) { openById(Number(op.dataset.open)); return; }
      if (e.target.closest('#upgRandom')) { openById(plantData[Math.floor(Math.random() * plantData.length)].id); return; }
           if (e.target.closest('#upgTheme')) {
        const dark = !document.documentElement.classList.contains('upg-dark');
        applyTheme(dark);
      }

    });
    $('#upgSort').addEventListener('change', e => { state.sort = e.target.value; rerender(); });

        try { localStorage.removeItem('upg_theme'); } catch (e) { }
    applyTheme(false);
  }
  /* =====================================================================
   * 8) أنماط إضافية (CSS) + إصلاحات تخطيط
   * ===================================================================== */
  function injectCSS() {
    const css = `
.upg-wrap{max-width:1100px;margin:0 auto;padding:0 16px}
.upg-potd{display:flex;gap:14px;align-items:center;background:linear-gradient(135deg,#e8f5e9,#fff);border:1px solid #cce3d4;border-radius:16px;padding:12px;margin:6px 0 14px}
.upg-potd img{width:120px;height:120px;object-fit:cover;border-radius:12px;flex:none;background:#e8f3eb}
.upg-potd small{color:#2e7d32;font-weight:700}
.upg-potd h2{margin:2px 0 4px;font-size:1.15rem;color:#1b5e20}
.upg-potd p{margin:0 0 8px;font-size:.88rem;color:#555;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.upg-bar{display:flex;flex-direction:column;gap:10px;margin-bottom:6px}
.upg-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center}
.upg-chip,.upg-btn,#upgSort{font-family:inherit;font-size:.88rem;padding:7px 14px;border-radius:999px;border:1px solid #cfd8d2;background:#fff;color:#1f3d2b;cursor:pointer}
.upg-chip.active{background:#2d6a4f;border-color:#2d6a4f;color:#fff}
.upg-btn:hover,.upg-chip:hover{border-color:#2d6a4f}
#upgCount{font-size:.85rem;color:#555}
.upg-meta{display:flex;flex-wrap:wrap;gap:6px;margin:0 10px 12px;font-size:.74rem;color:#52796f}
.upg-meta span{background:#eef6f0;border-radius:999px;padding:2px 8px}
.upg-meta .upg-now{background:#fff3cd;color:#7a5a00;font-weight:700}
.card-fav{position:absolute;top:8px;left:8px;z-index:2;width:34px;height:34px;border-radius:50%;border:none;background:rgba(255,255,255,.92);color:#777;font-size:1.2rem;line-height:1;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.2)}
.card-fav.on{color:#e11d48}
.plant-card{background:#fff}
.plant-card img{background:#e8f3eb}
.plant-card:hover{transform:translateY(-4px)}
.plant-card:focus-visible,.upg-chip:focus-visible,.upg-btn:focus-visible,.card-fav:focus-visible{outline:3px solid #f7b500;outline-offset:2px}
.upg-tip{margin-top:12px;background:#f8fbf8;border:1px dashed #b7d7c0;border-radius:12px;padding:10px;font-size:.9rem;text-align:right;display:flex;flex-direction:column;gap:8px;align-items:flex-start}
.upg-share{flex:1;background:#2d6a4f;color:#fff;border:none;border-radius:10px;padding:10px;font-weight:700;font-size:13.5px;cursor:pointer;font-family:inherit}
.upg-empty{padding:20px}
.upg-empty .upg-btn{margin-top:10px}
#loader .upg-btn{margin-inline-start:8px}
/* إصلاح تداخل زر الصعود مع زر الترجمة */
#scrollTopBtn{left:auto !important;right:16px !important}
#google_translate_element{bottom:80px !important}
body.upg-modal-open{overflow:hidden}
html.upg-dark{filter:invert(1) hue-rotate(180deg)}
html.upg-dark body{background:#e9ebee}
html.upg-dark img,html.upg-dark iframe,html.upg-dark video{filter:invert(1) hue-rotate(180deg)}
@media (max-width:600px){.upg-potd img{width:84px;height:84px}}
@media print{
  body{padding:0 !important;background:#fff !important}
  body > *:not(#modal){display:none !important}
  #modal{display:block !important;position:static !important;background:none !important;backdrop-filter:none !important}
  #modal .modal-content{box-shadow:none !important;max-height:none !important;overflow:visible !important;width:100% !important;max-width:none !important;margin:0 !important;padding:0 !important}
  #modal .close,#modal button,#modal a[target="_blank"]{display:none !important}
  #modal details{break-inside:avoid}
}
@media (prefers-reduced-motion:reduce){*{transition:none !important;animation:none !important}}
`;
    const st = document.createElement('style');
    st.id = 'upgrade-css';
    st.textContent = css;
    document.head.appendChild(st);
  }

  /* =====================================================================
   * التشغيل
   * ===================================================================== */
  repairData();
  injectCSS();
  buildUI();

  // وصف الصفحة بعدد حقيقي بدل رقم ثابت
  const md = $('meta[name="description"]');
  if (md) md.setAttribute('content', md.getAttribute('content').replace(/\d+\s*نباتاً/, plantData.length + ' نباتاً'));

  displayPlants('all', searchInput ? searchInput.value : '');

  // رابط مباشر: ...#plant-123
  const dl = location.hash.match(/^#plant-(\d+)$/);
  if (dl) { skipPush = true; pushed = false; openById(Number(dl[1])); }
})();
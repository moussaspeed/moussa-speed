/* التطبيق: التنسيقات، الهيكل، التوجيه */
(function () {
  'use strict';
  const S = window.MS_STORE;

  /* ---------- تنسيق ---------- */
  const dateFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' });
  const shortFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' });
  const weekdayFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });

  function nfmt(n) {
    return new Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0));
  }
  const money = (n) => nfmt(n) + ' ج.م';
  // صيغة العدد بالعربي: 1 / 2 / 3-10 / 11+
  function cnt(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return n + ' ' + few;
    return n + ' ' + many;
  }
  const moneyK = (n) => nfmt(n) + ' ج.م';
  const d = (iso) => dateFmt.format(new Date(iso));
  const t = (iso) => timeFmt.format(new Date(iso));
  const ds = (iso) => shortFmt.format(new Date(iso));
  const dt = (iso) => d(iso) + ' — ' + t(iso);

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }
  const pad2 = (n) => String(n).padStart(2, '0');
  const dayKey = (iso) => { const x = new Date(iso); return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate()); };

  /* ---------- أيقونات ---------- */
  const ICONS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    box: '<path d="M21 8.5v7a2 2 0 0 1-1 1.7l-7 4a2 2 0 0 1-2 0l-7-4a2 2 0 0 1-1-1.7v-7a2 2 0 0 1 1-1.7l7-4a2 2 0 0 1 2 0l7 4a2 2 0 0 1 1 1.7z"/><path d="M3.3 7.5 12 12l8.7-4.5M12 22V12"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    barcode: '<path d="M4 5v14M7.5 5v14M10 5v10M13 5v14M16.5 5v10M20 5v14"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/>',
    tag: '<path d="M20.6 13.4 12 22l-9-9V4h9l8.6 8.6a1.4 1.4 0 0 1 0 2z"/><circle cx="7.5" cy="8.5" r="1.4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8.1 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.8 2z"/>',
    printer: '<path d="M6 9V2h12v7"/><rect x="2" y="9" width="20" height="8" rx="2"/><path d="M6 14h12v8H6z"/>',
    check: '<path d="m20 6-11 11-5-5"/>',
    truck: '<path d="M14 17V5a1 1 0 0 0-1-1H2v13h12z"/><path d="M14 8h4l4 4v5h-8"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    undo: '<path d="M3 7v6h6"/><path d="M3.5 13a9 9 0 1 0 2.6-7.4L3 8.5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    filter: '<path d="M22 3H2l8 9.5V19l4 2v-8.5L22 3z"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
    down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    scale: '<path d="M12 3v18M7 21h10M5 8h14"/><path d="m5 8-3 7h6L5 8zM19 8l-3 7h6l-3-7z"/>',
    chev: '<path d="m15 18-6-6 6-6"/>',
    chevL: '<path d="m9 18 6-6-6-6"/>',
    money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4M18 10v4"/>',
    chart: '<path d="M3 3v18h18"/><path d="m7 14 3-4 3 3 4-6"/>',
    arrowUpRight: '<path d="M7 17 17 7M9 7h8v8"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.4a1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 14a1.7 1.7 0 0 0-1.6-1H1a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 3 7a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 7 3a1.7 1.7 0 0 0 1-1.6V1a2 2 0 1 1 4 0v.1A1.7 1.7 0 0 0 14 3a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 7v.1a1.7 1.7 0 0 0 1.6 1H23a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    /* العلامة الأصلية من حزمة الهوية: M مائل بخط واحد */
    speed: '<g transform="translate(3.2 4.4) scale(0.1468) translate(19.5 0)"><g transform="skewX(-11)">' +
      '<path d="M 13,100 L 13,6 L 50,74 L 87,6 L 87,100" fill="none" stroke="currentColor" stroke-width="26" ' +
      'stroke-linejoin="miter" stroke-miterlimit="30"/></g></g>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1.2"/><circle cx="3.5" cy="12" r="1.2"/><circle cx="3.5" cy="18" r="1.2"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
    camera: '<path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.8l1.2-2h7l1.2 2h1.8A2.5 2.5 0 0 1 21 8.5v9A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="3.6"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    star: '<path d="m12 3 2.6 5.6 6.1.8-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.4l6.1-.8z"/>',
    briefcase: '<rect x="2.5" y="7" width="19" height="13" rx="2"/><path d="M8.5 7V5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2M2.5 12.5h19"/>',
    doc: '<path d="M15 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6z"/><path d="M15 2v4h4M8.5 12h7M8.5 16h5"/>'
  };
  function icon(name, cls) {
    return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
  }

  /* ---------- تنبيهات ونوافذ ---------- */
  function toast(msg, type) {
    let host = document.getElementById('toasts');
    if (!host) { host = document.createElement('div'); host.id = 'toasts'; document.body.appendChild(host); }
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'warn' ? ' warn' : '');
    el.innerHTML = icon(type === 'warn' ? 'clock' : 'check') + '<span>' + esc(msg) + '</span>';
    host.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function modal(title, bodyHtml, footHtml, onMount) {
    const scrim = document.createElement('div');
    scrim.className = 'scrim';
    scrim.innerHTML = '<div class="modal"><div class="modal-head">' + esc(title) + '</div>' +
      '<div class="modal-body">' + bodyHtml + '</div>' +
      (footHtml ? '<div class="modal-foot">' + footHtml + '</div>' : '') + '</div>';
    document.body.appendChild(scrim);
    const close = () => scrim.remove();
    scrim.addEventListener('click', (e) => { if (e.target === scrim) close(); });
    if (onMount) onMount(scrim, close);
    return close;
  }

  /* ---------- هيكل الصفحة ---------- */
  const NAV = [
    { group: 'الرئيسية' },
    { id: 'ceo', label: 'صفحتي', icon: 'star', href: '#/ceo', ceo: true },
    { id: 'dashboard', label: 'لوحة التحكم', icon: 'grid', href: '#/dashboard' },
    { group: 'العمليات' },
    { id: 'shipments', label: 'الشحنات', icon: 'box', href: '#/shipments', count: true, perm: 'shipments.view' },
    { id: 'new', label: 'شحنة جديدة', icon: 'plus', href: '#/new', perm: 'shipments.create' },
    { id: 'calc', label: 'حاسبة الشحن', icon: 'scale', href: '#/calc', perms: ['shipments.create', 'rates.manage', 'money.view'] },
    { id: 'labels', label: 'البوليصات والباركود', icon: 'barcode', href: '#/labels', perm: 'shipments.view' },
    { group: 'الإدارة' },
    { id: 'couriers', label: 'المناديب', icon: 'users', href: '#/couriers', perm: 'couriers.view' },
    { id: 'merchants', label: 'التجار', icon: 'tag', href: '#/merchants', perm: 'merchants.view' },
    { id: 'users', label: 'المستخدمون', icon: 'settings', href: '#/users', perm: 'users.manage', notForAdmin: true },
    { id: 'rates', label: 'أسعار الشحن', icon: 'tag', href: '#/rates', perm: 'rates.manage' },
    { group: 'الفلوس' },
    { id: 'money', label: 'الفلوس والتحصيل', icon: 'money', href: '#/money', perm: 'money.view' },
    { id: 'pickups', label: 'طلبات الاستلام', icon: 'truck', href: '#/pickups', perm: 'pickups.manage' },
    { id: 'audit', label: 'سجل الحركات', icon: 'list', href: '#/audit', perm: 'audit.view' }
  ];

  /* الشاشات اللي كل صلاحية بتفتحها */
  const ROUTE_PERM = {
    shipments: 'shipments.view', new: 'shipments.create', labels: 'shipments.view',
    couriers: 'couriers.view', merchants: 'merchants.view', users: 'users.manage',
    rates: 'rates.manage', money: 'money.view', pickups: 'pickups.manage', audit: 'audit.view',
    calc: ['shipments.create', 'rates.manage', 'money.view'],
    ceo: 'ceo.only'
  };

  function permsOfMe() {
    const me = S.me() || {};
    return me.perms || [];
  }
  function canDo(key) {
    const me = S.me() || {};
    if (me.role === 'admin') return true;
    return permsOfMe().indexOf(key) >= 0;
  }
  function navFor(role) {
    if (role === 'admin') return NAV.filter((n) => !n.notForAdmin);
    const items = [];
    let pendingGroup = null;
    NAV.forEach((n) => {
      if (n.group) { pendingGroup = n; return; }
      if (n.ceo) return;
      if (n.perm && !canDo(n.perm)) return;
      if (n.perms && !n.perms.some(canDo)) return;
      if (pendingGroup) { items.push(pendingGroup); pendingGroup = null; }
      items.push(n);
    });
    return items;
  }

  const MERCHANT_NAV = [
    { group: 'بوابة التاجر' },
    { id: 'mhome', label: 'الرئيسية', icon: 'grid', href: '#/merchant' },
    { id: 'mship', label: 'شحناتي', icon: 'box', href: '#/merchant/shipments' },
    { id: 'mnew', label: 'شحنة جديدة', icon: 'plus', href: '#/merchant/new' },
    { id: 'mcalc', label: 'حاسبة الشحن', icon: 'scale', href: '#/merchant/calc' },
    { id: 'mpick', label: 'طلب استلام', icon: 'truck', href: '#/merchant/pickups' },
    { group: 'الحساب' },
    { id: 'statement', label: 'كشف حسابي', icon: 'money', href: '#/merchant/statement' }
  ];

  function roleLabel(role) {
    if (role === 'employee') {
      const t = S.me() && S.me().jobTitle;
      return t ? 'موظف — ' + t : 'موظف';
    }
    if (role === 'admin') {
      const t = S.me() && S.me().jobTitle;
      return t ? 'مدير الشركة — ' + t : 'مدير الشركة';
    }
    return role === 'courier' ? 'مندوب' : 'تاجر';
  }

  /* ---------- صور الناس ---------- */
  function photoSrc(owner, photo) {
    if (!owner || !photo || !photo.v) return null;
    return '/api/blobs/photo:' + owner + '?v=' + photo.v;
  }
  const initialOf = (name) => { const s = String(name || '').trim(); return s ? s.slice(0, 1) : '؟'; };

  /* مربع الصورة: صورة لو موجودة، وحرف الاسم لو مفيش */
  function av(name, photo, size, owner, cls) {
    const px = size || 34;
    const rad = Math.round(px * 0.3);
    const style = 'width:' + px + 'px;height:' + px + 'px;border-radius:' + rad + 'px;font-size:' + Math.round(px * 0.42) + 'px';
    const src = photoSrc(owner, photo);
    if (src) return '<span class="av" style="' + style + '"><img src="' + src + '" alt="" loading="lazy"></span>';
    return '<span class="av av-init' + (cls ? ' ' + cls : '') + '" style="' + style + '">' + esc(initialOf(name)) + '</span>';
  }

  /* ---------- قراءة ملف وضغطه في المتصفح قبل الرفع ---------- */
  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('مش قادرين نقرا الملف ده'));
      fr.readAsDataURL(file);
    });
  }
  function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('الملف ده مش صورة صالحة'));
      img.src = dataUrl;
    });
  }
  /* صورة مستند: تصغير لأقصى ضلع، و JPEG لحد ما تدخل في الحجم */
  async function imageToJpeg(img, maxSide, maxBytes) {
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    let q = 0.85;
    let url = c.toDataURL('image/jpeg', q);
    while (url.length > maxBytes && q > 0.4) { q -= 0.1; url = c.toDataURL('image/jpeg', q); }
    return url;
  }
  async function fileToUpload(file, opts) {
    const o = opts || {};
    const maxBytes = o.maxBytes || 150 * 1024;
    const isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name || '');
    const dataUrl = await readFileAsDataUrl(file);
    if (isPdf) {
      if (o.noPdf) throw new Error('اختار صورة مش ملف PDF');
      if (dataUrl.length > maxBytes * 1.9) throw new Error('الملف كبير — أقصى حجم ١.٥ ميجا');
      return { dataUrl, name: file.name || 'ملف.pdf', isPdf: true };
    }
    if (!/^data:image\//.test(dataUrl)) throw new Error('الملف ده مش صورة');
    const img = await loadImage(dataUrl);
    const out = await imageToJpeg(img, o.maxSide || 1600, maxBytes);
    return { dataUrl: out, name: (file.name || 'صورة').replace(/\.[^.]+$/, '') + '.jpg', isPdf: false };
  }

  function brandBlock(size) {
    return '<img class="brand-logo" src="assets/icons/logo-reversed.svg" alt="موسى سبيد — MOUSSA SPEED">' +
      (size === 'full' ? '<div class="brand-sub">نظام إدارة الشحنات</div>' : '');
  }

  function sidebar(active, nav) {
    const items0 = nav || NAV;
    const db = S.get();
    const open = db.shipments.filter((s) => s.status !== 'delivered' && s.status !== 'returned').length;
    const items = items0.map((n) => {
      if (n.group) return '<div class="nav-group">' + n.group + '</div>';
      return '<a class="nav-item' + (n.id === active ? ' active' : '') + '" href="' + n.href + '">' +
        icon(n.icon) + '<span>' + n.label + '</span>' +
        (n.count ? '<span class="count">' + open + '</span>' : '') + '</a>';
    }).join('');
    const me = S.me();
    const isAdmin = me.role === 'admin';
    return '<aside class="sidebar"><div class="brand">' + brandBlock('full') + '</div>' +
      '<nav class="nav">' + items + '</nav>' +
      (isAdmin ? '<div class="portal-card"><div class="pc-title">' + icon('truck') + ' بوابة المندوب</div>' +
      '<div class="pc-sub">شاشة الموبايل اللي المندوب بيشوف منها شحناته ويغيّر حالتها.</div>' +
      '<a class="btn btn-primary" href="#/courier">فتح بوابة المندوب</a></div>' : '') +
      '<div class="side-user">' + myPhotoBtn('mePhotoBtn2', 34) +
      '<div class="su-txt"><div class="user-name">' + esc(me.name) + '</div>' +
      '<div class="user-role">' + roleLabel(me.role) + '</div></div>' +
      '<button class="icon-btn" id="logoutBtn" title="تسجيل الخروج">' + icon('logout') + '</button></div></aside>';
  }

  /* صورتي: الضغط على صورتك في الهيدر بيفتح نفس نافذة الصورة */
  function myPhotoBtn(id, size) {
    const me = S.me() || {};
    return '<button class="me-av" id="' + id + '" type="button" title="صورتي — اضغط للتغيير" ' +
      'aria-label="صورتي — اضغط للتغيير">' + av(me.name, me.photo, size, me.photoOwner) + '</button>';
  }

  function openMyPhoto() {
    const me = S.me() || {};
    if (!me.photoOwner || !window.MS_USERS || !window.MS_USERS.photoModal) return;
    window.MS_USERS.photoModal(me.photoOwner, me.name, me.photo, () => render());
  }

  function topbar(crumb) {
    const db = S.get();
    return '<header class="topbar">' +
      '<div class="crumbs">موسى سبيد <span>/</span> <b>' + esc(crumb) + '</b></div>' +
      '<div class="top-search">' + icon('search') +
      '<input id="topSearch" placeholder="ابحث برقم البوليصة أو اسم العميل" autocomplete="off"></div>' +
      '<button class="icon-btn" id="bellBtn" title="التنبيهات">' + icon('bell') + '<span class="dot"></span></button>' +
      '<div class="user">' + myPhotoBtn('mePhotoBtn', 34) + '<div>' +
      '<div class="user-name">' + esc(S.me().name) + '</div>' +
      '<div class="user-role">' + esc(roleLabel(S.me().role)) + '</div></div></div></header>';
  }

  function renderAdmin(view, crumb, nav) {
    const app = document.getElementById('app');
    app.innerHTML = '<div class="app">' + sidebar(view.nav, nav) + '<div class="main">' + topbar(crumb) +
      '<div class="page" id="page">' + view.html + '</div></div></div>';
    const ts = document.getElementById('topSearch');
    if (ts) {
      ts.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && ts.value.trim()) {
          MS.ui.q = ts.value.trim();
          MS.ui.page = 1;
          location.hash = '#/shipments';
          render();
        }
      });
    }
    const bell = document.getElementById('bellBtn');
    if (bell) bell.addEventListener('click', notifications);
    ['mePhotoBtn', 'mePhotoBtn2'].forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', openMyPhoto);
    });
    const out = document.getElementById('logoutBtn');
    if (out) out.addEventListener('click', doLogout);
    if (view.bind) view.bind(document.getElementById('page'));
    window.scrollTo(0, 0);
  }

  /* ---------- التنبيهات ---------- */
  function notifications() {
    const db = S.get();
    const c = { review: 0, transit: 0, postponed: 0, returned: 0 };
    db.shipments.forEach((s) => { if (c[s.status] !== undefined) c[s.status]++; });
    const rows = [
      { n: c.review, t: 'شحنة قيد المراجعة محتاجة تأكيد', sub: 'لسه ما اتسلمتش للمندوب', href: '#/shipments', f: 'review' },
      { n: c.transit, t: 'شحنة في الطريق مع المناديب', sub: 'متابعة التسليم النهاردة', href: '#/shipments', f: 'transit' },
      { n: c.postponed, t: 'شحنة مؤجلة', sub: 'محتاجة إعادة جدولة', href: '#/shipments', f: 'postponed' },
      { n: c.returned, t: 'شحنة مرتجعة', sub: 'رجعت للمخزن', href: '#/shipments', f: 'returned' }
    ].filter((r) => r.n > 0);
    const body = '<div class="status-menu">' + rows.map((r) =>
      '<button class="status-opt" data-f="' + r.f + '"><span class="pill ' + r.f + '"><i></i>' + r.n + '</span>' +
      '<span>' + r.t + '<div style="font-size:10.5px;color:var(--dim);font-weight:500">' + r.sub + '</div></span></button>').join('') + '</div>';
    modal('التنبيهات', body || '<div class="empty">مفيش تنبيهات دلوقتي</div>',
      '<button class="btn" id="mc">إغلاق</button>', (scrim, done) => {
        scrim.querySelector('#mc').addEventListener('click', done);
        scrim.querySelectorAll('.status-opt').forEach((b) => b.addEventListener('click', () => {
          ui.filters = { status: b.dataset.f };
          ui.page = 1;
          done();
          location.hash = '#/shipments';
          render();
        }));
      });
  }

  /* ---------- التوجيه ---------- */
  const ui = { q: '', page: 1, perPage: 11, selected: new Set(), filters: {}, chartDays: 14 };
  /* طبع مستند لوحده: بيتحط في ورقة مستقلة، والباقي كله بيتخفي وقت الطباعة */
  function printDoc(innerHtml, pageCss) {
    const host = document.createElement('div');
    host.className = 'print-area print-doc';
    host.innerHTML = innerHtml;
    document.body.appendChild(host);
    document.body.classList.add('printing-doc');
    let pageEl = null;
    if (pageCss) {
      pageEl = document.createElement('style');
      pageEl.textContent = pageCss;
      document.head.appendChild(pageEl);
    }
    const done = () => {
      document.body.classList.remove('printing-doc');
      if (host.parentNode) host.parentNode.removeChild(host);
      if (pageEl && pageEl.parentNode) pageEl.parentNode.removeChild(pageEl);
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    setTimeout(() => { window.print(); setTimeout(done, 1800); }, 80);
  }

  window.MS = { ui, toast, modal, icon, esc, money, cnt, nfmt, d, t, ds, dt, dayKey, render, printDoc,
    av, photoSrc, initialOf, readFileAsDataUrl, loadImage, imageToJpeg, fileToUpload };

  function parse() {
    const h = (location.hash || '#/dashboard').replace(/^#\/?/, '');
    const parts = h.split('/');
    return { route: parts[0] || 'dashboard', id: parts[1] || '' };
  }

  function render() {
    const app = document.getElementById('app');
    const db = S.get();

    /* مش مسجّل دخول */
    if (!db) {
      app.innerHTML = window.MS_AUTH.login();
      window.MS_AUTH.bindLogin(app, afterAuth);
      return;
    }

    const role = db.me.role;
    const { route, id } = parse();

    /* التاجر */
    if (role === 'merchant') {
      if (route !== 'merchant') { location.hash = '#/merchant'; return; }
      const sub = id || 'home';
      let v;
      if (sub === 'shipments') v = window.MS_MERCHANT.shipments();
      else if (sub === 'new') v = window.MS_MERCHANT.newShipment();
      else if (sub === 'calc') v = window.MS_CALC.page();
      else if (sub === 'pickups') v = window.MS_MERCHANT.pickups();
      else if (sub === 'statement') v = window.MS_MONEY.statement(db.me.merchantId, {});
      else v = window.MS_MERCHANT.home();
      renderAdmin(v, v.crumb, MERCHANT_NAV);
      return;
    }

    /* المندوب: شاشة الموبايل بس */
    if (role === 'courier') {
      if (route !== 'courier') { location.hash = '#/courier'; return; }
      app.innerHTML = window.MS_COURIER.render(id);
      window.MS_COURIER.bind(id);
      window.scrollTo(0, 0);
      return;
    }

    /* الموظف: الشاشات اللي صلاحيات وظيفته بتفتحها بس */
    if (role === 'employee') {
      const need = ROUTE_PERM[route];
      const okNeed = Array.isArray(need) ? need.some(canDo) : (!need || canDo(need));
      if (!okNeed) { location.hash = '#/dashboard'; return; }
      if (route === 'courier' || route === 'statement' || route === 'merchant' || route === 'ceo') { location.hash = '#/dashboard'; return; }
      let v;
      if (route === 'shipments' && id) v = window.MS_ADMIN.shipmentDetail(id);
      else if (route === 'shipments') v = window.MS_ADMIN.shipments();
      else if (route === 'new') v = window.MS_ADMIN.newShipment();
      else if (route === 'labels') v = window.MS_ADMIN.labels();
      else if (route === 'couriers') v = window.MS_ADMIN.couriers();
      else if (route === 'merchants') v = window.MS_ADMIN.merchants();
      else if (route === 'users') v = window.MS_USERS.page({ ceo: false });
      else if (route === 'calc') v = window.MS_CALC.page();
      else if (route === 'rates') v = window.MS_ADMIN.rates(id);
      else if (route === 'audit') v = window.MS_ADMIN.audit();
      else if (route === 'money') v = window.MS_MONEY.moneyScreen();
      else if (route === 'pickups') v = window.MS_MONEY.pickupsAdmin();
      else v = window.MS_ADMIN.dashboard();
      renderAdmin(v, v.crumb, navFor('employee'));
      return;
    }

    /* الإدارة */
    if (route === 'courier') {
      app.innerHTML = window.MS_COURIER.render(id);
      window.MS_COURIER.bind(id);
      window.scrollTo(0, 0);
      return;
    }
    let view;
    if (route === 'shipments' && id) view = window.MS_ADMIN.shipmentDetail(id);
    else if (route === 'shipments') view = window.MS_ADMIN.shipments();
    else if (route === 'new') view = window.MS_ADMIN.newShipment();
    else if (route === 'labels') view = window.MS_ADMIN.labels();
    else if (route === 'couriers') view = window.MS_ADMIN.couriers();
    else if (route === 'merchants') view = window.MS_ADMIN.merchants();
    else if (route === 'calc') view = window.MS_CALC.page();
    else if (route === 'rates') view = window.MS_ADMIN.rates(id);
    else if (route === 'audit') view = window.MS_ADMIN.audit();
    else if (route === 'users') view = window.MS_USERS.page({ ceo: false });
    else if (route === 'ceo') view = window.MS_USERS.page({ ceo: true });
    else if (route === 'money') view = window.MS_MONEY.moneyScreen();
    else if (route === 'handovers') view = window.MS_MONEY.handoversScreen();
    else if (route === 'pickups') view = window.MS_MONEY.pickupsAdmin();
    else if (route === 'statement' && id) view = window.MS_MONEY.statement(id, { admin: true });
    else view = window.MS_ADMIN.dashboard();
    renderAdmin(view, view.crumb, navFor('admin'));
  }

  function afterAuth() {
    const role = S.get().me.role;
    /* صاحب الحساب بيفتح على صفحته هو */
    location.hash = role === 'courier' ? '#/courier' : (role === 'merchant' ? '#/merchant' : (role === 'admin' ? '#/ceo' : '#/dashboard'));
    render();
  }

  async function doLogout() {
    await S.logout();
    location.hash = '#/login';
    render();
  }

  /* ---------- سحب التحديثات من السيرفر ---------- */
  let polling = false;
  function startPolling() {
    if (polling) return;
    polling = true;
    setInterval(async () => {
      if (!S.get() || document.hidden) return;
      if (document.querySelector('.scrim')) return;
      const ae = document.activeElement;
      if (ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)) return;
      if (parse().route === 'new' || parse().route === 'calc') return;
      try {
        const changed = await S.pollChanges();
        if (changed) render();
      } catch (e) { /* السيرفر مشغول أو نايم — نحاول في الدورة الجاية */ }
    }, 15000);
    document.addEventListener('visibilitychange', async () => {
      if (!document.hidden && S.get()) {
        try { if (await S.pollChanges()) render(); } catch (e) {}
      }
    });
  }

  function bootError(msg) {
    document.getElementById('app').innerHTML =
      '<div class="auth-wrap"><div class="auth-card"><div class="auth-top">' +
      '<div class="auth-mark">' + icon('speed') + '</div>' +
      '<div class="auth-brand"><div class="bn">موسى سبيد</div><div class="bl">MOUSSA SPEED</div></div></div>' +
      '<div class="auth-title">السيرفر لسه بيصحى</div>' +
      '<div class="auth-note">' + esc(msg || 'النظام بيصحى دلوقتي — جرّب تاني بعد لحظة.') + '</div>' +
      '<button class="btn btn-primary auth-btn" id="retryBoot">جرّب تاني</button></div></div>';
    document.getElementById('retryBoot').addEventListener('click', () => boot());
  }

  async function boot() {
    try {
      await S.boot();
    } catch (e) {
      bootError(e && e.status === 429 ? 'محاولات كتير على السيرفر. استنى دقيقة.' : (e && e.message));
      return;
    }
    render();
    startPolling();
  }

  window.addEventListener('hashchange', render);

  document.addEventListener('DOMContentLoaded', function () { boot(); });
})();

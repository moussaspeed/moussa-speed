/* صفحة الناس: المناديب وأوراقهم، الموظفون، التجار، والشركات المتعاقدة.
   صفحة صاحب الحساب (ceo) وصفحة المستخدمين بيستخدموا نفس الكود — مفيش نسختين */
(function () {
  'use strict';
  const S = window.MS_STORE;
  const U = window.MS;

  const ROLE_LABEL = { admin: 'الإدارة', courier: 'مندوب', merchant: 'تاجر', employee: 'موظف' };
  const CONTRACT = {
    contracted: { label: 'متعاقد', pill: 'delivered' },
    expected: { label: 'متوقع', pill: 'postponed' },
    suspended: { label: 'موقوف', pill: 'returned' }
  };
  const DOC_STATUS = {
    missing: { label: 'لم يُسلّم', pill: 'plain' },
    submitted: { label: 'تم التسليم', pill: 'delivered' },
    rejected: { label: 'مرفوض', pill: 'returned' }
  };
  const TABS = [
    { key: 'couriers', label: 'المناديب' },
    { key: 'employees', label: 'الموظفون' },
    { key: 'merchants', label: 'التجار' },
    { key: 'companies', label: 'الشركات' }
  ];

  let TITLES = [];
  let CATALOGUE = [];
  let DATA = null;
  let COS = [];
  let TAB = 'couriers';
  let CEO = false;

  const titleName = (id) => { const t = TITLES.find((x) => x.id === id); return t ? t.name : ''; };
  const permLabel = (key) => { const p = CATALOGUE.find((x) => x.key === key); return p ? p.label : key; };
  const loginOf = (p) => (p.role === 'merchant' ? (p.username || '—') : (p.phone || '—'));
  const dtxt = (iso) => (iso ? U.d(iso) + ' — ' + U.t(iso) : 'لسه ما دخلش');
  const esc = U.esc;

  function docBadge(docs) {
    if (!docs || !docs.total) return '<span class="doc-badge none">مفيش أوراق مطلوبة</span>';
    if (docs.missing === 0) return '<span class="doc-badge ok">الأوراق كاملة</span>';
    return '<span class="doc-badge miss">ناقص ' + U.nfmt(docs.missing) + ' من ' + U.nfmt(docs.total) + '</span>';
  }

  function personSub(p) {
    const bits = [ROLE_LABEL[p.role] || p.kind];
    if (p.role === 'employee' || p.role === 'admin') bits.push(p.jobTitle || 'بدون مسمى');
    else if (p.kind === 'courier') bits.push(p.zone || 'بدون منطقة');
    else bits.push(loginOf(p));
    return bits.join(' · ');
  }

  function personCard(p) {
    return '<button class="pcard" data-person="' + esc(p.id) + '">' +
      U.av(p.name, p.photo, 44, p.photoOwner || null) +
      '<div class="pcard-main"><div class="pcard-name">' + esc(p.name) +
      (p.active ? '' : ' <span class="pill returned" style="font-size:9.5px;padding:1px 5px">موقوف</span>') + '</div>' +
      '<div class="pcard-sub">' + esc(personSub(p)) + '</div></div>' +
      '<div class="pcard-side">' + (p.docs ? docBadge(p.docs) : '') +
      '<span class="chev">' + U.icon('chev') + '</span></div></button>';
  }

  function companyCard(c) {
    const st = CONTRACT[c.contractStatus] || CONTRACT.expected;
    return '<button class="pcard" data-company="' + esc(c.id) + '">' +
      U.av(c.name, c.photo, 44, 'company:' + c.id) +
      '<div class="pcard-main"><div class="pcard-name">' + esc(c.name) + '</div>' +
      '<div class="pcard-sub">' + esc([c.contactName || 'بدون مسؤول', c.phone || 'بدون تليفون'].join(' · ')) + '</div></div>' +
      '<div class="pcard-side"><span class="pill ' + st.pill + '" style="font-size:10px"><i></i>' + st.label + '</span>' +
      '<span class="pcard-sub">' + U.cnt(c.orders, 'شحنة واحدة', 'شحنتين', 'شحنات', 'شحنة') + '</span></div></button>';
  }

  function tabsHtml() {
    return '<div class="tabs">' + TABS.map((t) => {
      const n = t.key === 'companies' ? COS.length : (DATA.counts[t.key] || 0);
      return '<button class="tab' + (TAB === t.key ? ' on' : '') + '" data-tab="' + t.key + '">' + t.label +
        '<span class="c">' + U.nfmt(n) + '</span></button>';
    }).join('') + '</div>';
  }

  function listHtml() {
    if (TAB === 'companies') {
      return COS.length ? COS.map(companyCard).join('') : '<div class="empty">مفيش شركات متعاقدة لسه</div>';
    }
    const KIND = { couriers: 'courier', employees: 'employee', merchants: 'merchant' };
    const list = DATA.people.filter((p) => p.kind === KIND[TAB]);
    if (!list.length) {
      return '<div class="empty">' + (TAB === 'couriers' ? 'مفيش مناديب' : TAB === 'employees' ? 'مفيش موظفين' : 'مفيش تجار') + '</div>';
    }
    return list.map(personCard).join('');
  }

  function page(opts) {
    CEO = !!(opts && opts.ceo);
    DATA = null;
    COS = [];
    TAB = 'couriers';
    const title = CEO ? 'صفحتي' : 'المستخدمون';
    const sub = CEO
      ? 'كل الناس في مكان واحد: المناديب وأوراقهم، الموظفون، التجار، والشركات المتعاقدة. الصفحة دي لحسابك إنت بس.'
      : 'كل الحسابات اللي بتدخل النظام — المناديب، الموظفون، والتجار. كل عملية هنا بتتسجل في سجل الحركات.';
    const html = '<div class="page-head"><div><h1 class="page-title">' + title + '</h1>' +
      '<div class="page-sub">' + sub + '</div></div>' +
      '<div class="actions">' +
      '<button class="btn" id="titlesBtn">' + U.icon('settings') + 'الوظائف والصلاحيات</button>' +
      '<button class="btn" id="docsBtn">' + U.icon('doc') + 'قائمة الأوراق</button>' +
      '<button class="btn" id="newCompanyBtn">' + U.icon('briefcase') + 'شركة متعاقدة</button>' +
      '<button class="btn btn-primary" id="newUser">' + U.icon('plus') + 'شخص جديد</button>' +
      '</div></div>' +
      (CEO ? myPhotoCard() : '') +
      '<div id="peopleHead"></div>' +
      '<div class="people" id="peopleBody"><div class="empty">بنحمّل…</div></div>' +
      '<div class="card" style="margin-top:14px"><div class="card-body" style="font-size:12px;color:var(--muted);line-height:1.9">' +
      '<b style="color:var(--gold)">إزاي بيشتغل:</b> المندوب بيدخل برقم موبايله، والتاجر باسم مستخدم، والموظف برقم موبايله وصلاحياته جاية من وظيفته. ' +
      'اضغط على أي شخص تشوف صورته وأوراقه وحالته، وتعدّل صورته من جوه. ' +
      'الشركات المتعاقدة كيان لوحده — بتدي أوردرات، وكل أوردر بيتحوّل لشحنات مربوطة برقم الأوردر بتاعها. ' +
      'كل حاجة هنا بتتسجل في سجل الحركات.' +
      '</div></div>';

    return {
      nav: CEO ? 'ceo' : 'users', crumb: title, html,
      bind(root) {
        bindMyPhoto(root);
        load(root);
        root.querySelector('#newUser').addEventListener('click', () => createModal());
        root.querySelector('#titlesBtn').addEventListener('click', titlesModal);
        root.querySelector('#docsBtn').addEventListener('click', () => docTypesModal());
        root.querySelector('#newCompanyBtn').addEventListener('click', () => companyModal(null, () => load(root)));
      }
    };
  }

  /* صورته هو: بتظهر في الهيدر والشريط الجانبي وكل مكان اسمه فيه */
  function myPhotoCard() {
    const me = S.me() || {};
    if (!me.photoOwner) return '';
    return '<div class="card mecard">' +
      '<div class="mecard-main">' + U.av(me.name, me.photo, 64, me.photoOwner) +
      '<div class="mecard-txt"><div class="mecard-name">' + U.esc(me.name) + '</div>' +
      '<div class="mecard-sub">صورتك دي هي اللي بتظهر في كل مكان في النظام — ' +
      (me.photo ? 'اضغط تغيير لو عايز صورة تانية.' : 'لسه مفيش صورة، ابدأ بصورة.') + '</div></div></div>' +
      '<div class="acts">' +
      '<button class="btn btn-sm" id="mePhotoBtnCard">' + U.icon('camera') + (me.photo ? 'تغيير صورتي' : 'إضافة صورتي') + '</button>' +
      (me.photo ? '<button class="btn btn-sm btn-danger" id="mePhotoDel">حذف الصورة</button>' : '') +
      '</div></div>';
  }

  function bindMyPhoto(root) {
    const me = S.me() || {};
    const btn = root.querySelector('#mePhotoBtnCard');
    if (btn) btn.addEventListener('click', () => photoModal(me.photoOwner, me.name, me.photo, () => { U.render(); }));
    const del = root.querySelector('#mePhotoDel');
    if (del) del.addEventListener('click', async () => {
      del.disabled = true;
      try { await S.removePhoto(me.photoOwner); U.toast('اتشالت صورتك'); U.render(); }
      catch (e) { del.disabled = false; U.toast(e.message || 'مش قادرين نشيل الصورة', 'warn'); }
    });
  }

  async function load(root) {
    const head = root.querySelector('#peopleHead');
    const body = root.querySelector('#peopleBody');
    try {
      const jobs = await Promise.all([S.people(CEO), S.jobTitles(), CEO ? S.companies() : Promise.resolve({ companies: [] })]);
      DATA = jobs[0];
      TITLES = (jobs[1] && jobs[1].titles) || [];
      CATALOGUE = (jobs[1] && jobs[1].catalogue) || [];
      COS = (jobs[2] && jobs[2].companies) || [];
      head.innerHTML = tabsHtml();
      body.innerHTML = listHtml();
      paintHandlers(root);
    } catch (e) {
      body.innerHTML = '<div class="empty" style="color:var(--red)">' + esc(e.message || 'تعذّر التحميل') + '</div>';
    }
  }

  function paintHandlers(root) {
    const head = root.querySelector('#peopleHead');
    const body = root.querySelector('#peopleBody');
    head.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
      TAB = b.dataset.tab;
      head.innerHTML = tabsHtml();
      body.innerHTML = listHtml();
      paintHandlers(root);
    }));
    body.querySelectorAll('[data-person]').forEach((b) => b.addEventListener('click', () => {
      const p = DATA.people.find((x) => x.id === b.dataset.person);
      if (p) personSheet(p, () => load(root));
    }));
    body.querySelectorAll('[data-company]').forEach((b) => b.addEventListener('click', () => {
      const c = COS.find((x) => x.id === b.dataset.company);
      if (c) companySheet(c.id, () => load(root));
    }));
  }

  /* ---------- ورقة الشخص ---------- */
  function personSheet(p, after) {
    const owner = p.photoOwner || (p.kind === 'courier' ? 'courier:' + p.courierId : p.kind === 'merchant' ? 'merchant:' + p.merchantId : 'user:' + p.id);
    const rows = [
      ['النوع', ROLE_LABEL[p.role] || p.kind, true],
      ['بيدخل بـ', loginOf(p), false],
      [p.role === 'merchant' ? 'التليفون' : 'المسمى الوظيفي', p.role === 'merchant' ? (p.phone || '—') : (p.jobTitle || 'بدون مسمى'), true],
      ['الحالة', p.active ? 'شغّال' : 'موقوف', true],
      ['آخر دخول', dtxt(p.lastLoginAt), true]
    ];
    if (p.email) rows.splice(2, 0, ['البريد الإلكتروني', p.email, false]);
    if (p.kind === 'courier') rows.splice(3, 0, ['المنطقة', p.zone || '—', true]);

    const body = '<div class="sheet-top">' + U.av(p.name, p.photo, 62, owner) +
      '<div><div class="sheet-name">' + esc(p.name) + '</div><div class="sheet-sub">' + esc(personSub(p)) + '</div></div></div>' +
      '<div class="acts"><button class="btn btn-sm" id="shPhoto">' + U.icon('camera') + (p.photo ? 'تغيير الصورة' : 'إضافة صورة') + '</button>' +
      (p.photo ? '<button class="btn btn-sm btn-danger" id="shPhotoDel">حذف الصورة</button>' : '') + '</div>' +
      '<div class="sheet-sec"><h4>البيانات</h4>' + rows.map(([k, v, rtl]) =>
        '<div class="kvline"><span class="k">' + k + '</span><span class="v' + (rtl ? ' rtl' : '') + '">' + esc(v) + '</span></div>').join('') + '</div>' +
      (p.docs ? '<div class="sheet-sec"><div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">' +
        '<h4 style="margin:0;flex:1">الأوراق المطلوبة</h4>' + docBadge(p.docs) + '</div>' +
        '<div id="docList"><div class="docrow-meta">بنجيب الأوراق…</div></div></div>' : '') +
      '<div class="sheet-sec"><h4>الحساب</h4><div class="acts" style="margin-top:0">' +
      '<button class="btn btn-sm" id="shEdit">تعديل البيانات</button>' +
      '<button class="btn btn-sm" id="shPin">الرقم السري</button>' +
      (p.role === 'employee' ? '<button class="btn btn-sm" id="shPerms">الصلاحيات</button>' : '') +
      (p.role === 'admin' ? '' : '<button class="btn btn-sm' + (p.active ? ' btn-danger' : '') + '" id="shToggle">' + (p.active ? 'إيقاف الحساب' : 'تفعيل الحساب') + '</button>') +
      '</div></div>';

    U.modal(p.name, body, '<button class="btn" id="shClose">إغلاق</button>', (scrim, close) => {
      scrim.querySelector('.modal').classList.add('modal-tall');
      const rerender = () => { close(); after && after(); };
      scrim.querySelector('#shClose').addEventListener('click', close);
      scrim.querySelector('#shPhoto').addEventListener('click', () => {
        photoModal(owner, p.name, p.photo, () => { close(); after && after(); });
      });
      const del = scrim.querySelector('#shPhotoDel');
      if (del) del.addEventListener('click', async () => {
        try {
          await S.removePhoto(owner);
          U.toast('تم حذف الصورة');
          rerender();
        } catch (e) { U.toast(e.message || 'تعذّر الحذف', 'warn'); }
      });
      scrim.querySelector('#shEdit').addEventListener('click', () => { close(); editModal(p, after); });
      scrim.querySelector('#shPin').addEventListener('click', () => { close(); pinModal(p); });
      const perms = scrim.querySelector('#shPerms');
      if (perms) perms.addEventListener('click', () => { close(); permsModal(p, after); });
      const tog = scrim.querySelector('#shToggle');
      if (tog) tog.addEventListener('click', () => { close(); togglePerson(p, after); });
      if (p.docs) {
        const subject = p.kind === 'courier' ? 'courier:' + p.courierId : 'user:' + p.id;
        docsBlock(scrim.querySelector('#docList'), subject, after);
      }
    });
  }

  /* ---------- الأوراق: عرض وتغيير الحالة وملفات ---------- */
  function pickFile(accept, capture, cb) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    if (capture) inp.setAttribute('capture', capture);
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0];
      inp.remove();
      if (f) cb(f);
    });
    inp.click();
  }

  async function docsBlock(host, subject, after) {
    if (!host) return;
    const draw = async () => {
      let r;
      try {
        r = await S.documents(subject);
      } catch (e) {
        host.innerHTML = '<div class="docrow-meta" style="color:var(--red)">' + esc(e.message || 'تعذّر تحميل الأوراق') + '</div>';
        return;
      }
      if (!r.docs.length) {
        host.innerHTML = '<div class="docrow-meta">مفيش أوراق مطلوبة في القائمة. اضغط «قائمة الأوراق» فوق وتضيف اللي إنت عايزه.</div>';
        return;
      }
      host.innerHTML = r.docs.map((d) => {
        const st = DOC_STATUS[d.status] || DOC_STATUS.missing;
        const meta = [st.label];
        if (d.at) meta.push(U.ds(d.at));
        if (d.note) meta.push(d.note);
        if (d.file) meta.push('ملف: ' + d.file.name);
        return '<div class="docrow" data-type="' + esc(d.typeId) + '">' +
          '<div class="docrow-main"><div class="docrow-name">' + esc(d.name) + '</div>' +
          '<div class="docrow-meta">' + esc(meta.join(' · ')) + '</div></div>' +
          '<span class="pill ' + st.pill + '" style="font-size:10px"><i></i>' + st.label + '</span>' +
          '<div class="mini">' +
          '<button class="icon-mini' + (d.status === 'submitted' ? ' on' : '') + '" data-ok title="تم التسليم">' + U.icon('check') + '</button>' +
          '<button class="icon-mini' + (d.status === 'rejected' ? ' on' : '') + '" data-no title="مرفوض">' + U.icon('x') + '</button>' +
          '<button class="icon-mini' + (d.file ? ' on' : '') + '" data-file title="' + (d.file ? 'الملف' : 'إرفاق ملف') + '">' + U.icon('file') + '</button>' +
          '</div></div>';
      }).join('');

      host.querySelectorAll('.docrow').forEach((row) => {
        const typeId = row.dataset.type;
        row.querySelector('[data-ok]').addEventListener('click', async () => {
          try {
            await S.setDocStatus(subject, typeId, 'submitted', '');
            U.toast('تم تسجيل الورقة');
            draw();
            after && after();
          } catch (e) { U.toast(e.message || 'تعذّر الحفظ', 'warn'); }
        });
        row.querySelector('[data-no]').addEventListener('click', () => rejectModal(subject, typeId, draw, after));
        row.querySelector('[data-file]').addEventListener('click', () => {
          const doc = r.docs.find((x) => x.typeId === typeId);
          if (doc && doc.file) fileSheet(subject, typeId, doc, draw, after);
          else attach(subject, typeId, draw, after);
        });
      });
    };
    draw();
  }

  function attach(subject, typeId, draw, after) {
    pickFile('image/*,application/pdf', null, async (file) => {
      U.toast('بنرفع الملف…');
      try {
        const up = await U.fileToUpload(file, { maxSide: 1700, maxBytes: 1100 * 1024 });
        await S.attachDocFile(subject, typeId, up.dataUrl, up.name);
        U.toast('تم رفع الملف');
        draw();
        after && after();
      } catch (e) { U.toast(e.message || 'تعذّر رفع الملف', 'warn'); }
    });
  }

  function fileSheet(subject, typeId, doc, draw, after) {
    const body = '<div style="font-size:12.5px;line-height:1.9">الملف المرفوع: <b>' + esc(doc.file.name) + '</b>' +
      (doc.file.at ? '<br><span style="color:var(--dim)">اترفع ' + U.ds(doc.file.at) + '</span>' : '') + '</div>';
    U.modal('ملف ' + doc.name, body,
      '<a class="btn" href="' + doc.file.url + '" target="_blank" rel="noopener">فتح الملف</a>' +
      '<button class="btn btn-danger" id="fDel">حذف الملف</button>' +
      '<button class="btn" id="fClose">إغلاق</button>',
      (scrim, close) => {
        scrim.querySelector('#fClose').addEventListener('click', close);
        scrim.querySelector('#fDel').addEventListener('click', async () => {
          try {
            await S.removeDocFile(subject, typeId);
            close();
            U.toast('تم حذف الملف');
            draw();
            after && after();
          } catch (e) { U.toast(e.message || 'تعذّر الحذف', 'warn'); }
        });
      });
  }

  function rejectModal(subject, typeId, draw, after) {
    const body = '<div style="font-size:12.5px;color:var(--muted);line-height:1.8;margin-bottom:10px">' +
      'اكتب سبب الرفض — ده اللي هيظهر لحد ما الورقة تتسلّم تاني.</div>' +
      '<input class="inp" id="rjNote" placeholder="مثال: الصورة مش واضحة" style="width:100%">' +
      '<div id="rjErr" style="display:none;color:#F87171;font-size:12px;margin-top:6px"></div>';
    U.modal('رفض الورقة', body,
      '<button class="btn" id="rjCancel">إلغاء</button><button class="btn btn-danger" id="rjOk">تسجيل الرفض</button>',
      (scrim, close) => {
        scrim.querySelector('#rjCancel').addEventListener('click', close);
        scrim.querySelector('#rjOk').addEventListener('click', async () => {
          const note = scrim.querySelector('#rjNote').value.trim();
          if (note.length < 2) {
            const e = scrim.querySelector('#rjErr');
            e.textContent = 'اكتب سبب الرفض';
            e.style.display = 'block';
            return;
          }
          try {
            await S.setDocStatus(subject, typeId, 'rejected', note);
            close();
            U.toast('تم تسجيل الرفض');
            draw();
            after && after();
          } catch (e) { U.toast(e.message || 'تعذّر الحفظ', 'warn'); }
        });
      });
  }

  /* ---------- محرر الصورة: قص مربع وتكبير قبل الرفع ---------- */
  function photoModal(owner, name, photo, done) {
    const body = '<div class="crop-wrap"><div class="crop-box" id="cropBox">' +
      '<canvas id="cropCanvas" width="512" height="512"></canvas></div></div>' +
      '<div class="crop-tools"><span>تكبير</span><input type="range" id="cropZoom" min="100" max="320" value="100" disabled>' +
      '<span id="cropHint" style="font-size:10.5px">اختار صورة الأول</span></div>' +
      '<div style="display:flex;gap:8px">' +
      '<label class="btn file-btn" style="flex:1;justify-content:center">' + U.icon('camera') + 'الكاميرا' +
      '<input type="file" accept="image/*" capture="environment" id="fCam"></label>' +
      '<label class="btn file-btn" style="flex:1;justify-content:center">' + U.icon('file') + 'من المعرض' +
      '<input type="file" accept="image/*" id="fGal"></label></div>' +
      '<div id="phErr" style="display:none;color:#F87171;font-size:12px;margin-top:8px"></div>';

    U.modal('صورة ' + name, body,
      '<button class="btn" id="phCancel">إلغاء</button><button class="btn btn-primary" id="phSave" disabled>حفظ الصورة</button>',
      (scrim, close) => {
        const cv = scrim.querySelector('#cropCanvas');
        const ctx = cv.getContext('2d');
        const zoomEl = scrim.querySelector('#cropZoom');
        const hint = scrim.querySelector('#cropHint');
        const saveBtn = scrim.querySelector('#phSave');
        const err = scrim.querySelector('#phErr');
        let img = null;
        let zoom = 1;
        let ox = 0;
        let oy = 0;
        const SIZE = 512;

        const clamp = () => {
          if (!img) return;
          const base = Math.max(SIZE / img.width, SIZE / img.height);
          const w = img.width * base * zoom;
          const h = img.height * base * zoom;
          const mx = Math.max(0, (w - SIZE) / 2);
          const my = Math.max(0, (h - SIZE) / 2);
          ox = Math.max(-mx, Math.min(mx, ox));
          oy = Math.max(-my, Math.min(my, oy));
        };
        const draw = () => {
          ctx.fillStyle = '#0B0D0F';
          ctx.fillRect(0, 0, SIZE, SIZE);
          if (!img) {
            ctx.fillStyle = '#6E757E';
            ctx.font = '700 120px Cairo, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(U.initialOf(name), SIZE / 2, SIZE / 2);
            return;
          }
          clamp();
          const base = Math.max(SIZE / img.width, SIZE / img.height);
          const w = img.width * base * zoom;
          const h = img.height * base * zoom;
          ctx.drawImage(img, (SIZE - w) / 2 + ox, (SIZE - h) / 2 + oy, w, h);
        };

        const take = async (file) => {
          err.style.display = 'none';
          try {
            const url = await U.readFileAsDataUrl(file);
            img = await U.loadImage(url);
            zoom = 1;
            ox = 0;
            oy = 0;
            zoomEl.value = 100;
            zoomEl.disabled = false;
            hint.textContent = 'اسحب الصورة تظبطها';
            saveBtn.disabled = false;
            draw();
          } catch (e) {
            err.textContent = e.message || 'الملف ده مش صورة صالحة';
            err.style.display = 'block';
          }
        };
        scrim.querySelector('#fCam').addEventListener('change', (ev) => { if (ev.target.files[0]) take(ev.target.files[0]); });
        scrim.querySelector('#fGal').addEventListener('change', (ev) => { if (ev.target.files[0]) take(ev.target.files[0]); });
        zoomEl.addEventListener('input', () => { zoom = Number(zoomEl.value) / 100; draw(); });

        let drag = null;
        const pos = (ev) => {
          const r = cv.getBoundingClientRect();
          const p = ev.touches ? ev.touches[0] : ev;
          return { x: (p.clientX - r.left) * (SIZE / r.width), y: (p.clientY - r.top) * (SIZE / r.height) };
        };
        cv.addEventListener('pointerdown', (ev) => {
          if (!img) return;
          drag = pos(ev);
          cv.setPointerCapture(ev.pointerId);
        });
        cv.addEventListener('pointermove', (ev) => {
          if (!drag || !img) return;
          const p = pos(ev);
          ox += p.x - drag.x;
          oy += p.y - drag.y;
          drag = p;
          draw();
        });
        cv.addEventListener('pointerup', () => { drag = null; });
        cv.addEventListener('pointercancel', () => { drag = null; });

        draw();
        scrim.querySelector('#phCancel').addEventListener('click', close);
        saveBtn.addEventListener('click', async () => {
          if (!img) return;
          saveBtn.disabled = true;
          saveBtn.textContent = 'بنحفظ…';
          try {
            let q = 0.86;
            let url = cv.toDataURL('image/jpeg', q);
            while (url.length > 150 * 1024 && q > 0.42) { q -= 0.08; url = cv.toDataURL('image/jpeg', q); }
            await S.setPhoto(owner, url);
            close();
            U.toast('تم حفظ الصورة');
            done && done();
          } catch (e) {
            saveBtn.disabled = false;
            saveBtn.textContent = 'حفظ الصورة';
            err.textContent = e.message || 'تعذّر حفظ الصورة';
            err.style.display = 'block';
          }
        });
      });
  }

  /* ---------- قائمة الأوراق المطلوبة ---------- */
  function docTypesModal() {
    let scope = 'courier';
    const body = '<div style="font-size:12.5px;color:var(--muted);line-height:1.8;margin-bottom:10px">' +
      'الأوراق اللي بتطلبها من الناس. اللي بتضيفه هنا بيظهر لكل مندوب (أو لكل شركة) كحاجة ناقصة لحد ما تتسلّم.</div>' +
      '<div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap">' +
      '<button class="btn btn-sm" data-scope="courier" id="scCourier">أوراق المناديب</button>' +
      '<button class="btn btn-sm" data-scope="employee" id="scEmployee">أوراق الموظفين</button>' +
      '<button class="btn btn-sm" data-scope="company" id="scCompany">أوراق الشركات</button></div>' +
      '<div id="dtList"></div>' +
      '<div style="display:flex;gap:6px;margin-top:10px"><input class="inp" id="dtNew" placeholder="اسم الورقة الجديدة" style="flex:1">' +
      '<button class="btn btn-primary" id="dtAdd">إضافة</button></div>' +
      '<div id="dtErr" style="display:none;color:#F87171;font-size:12px;margin-top:6px"></div>';

    U.modal('قائمة الأوراق', body, '<button class="btn" id="dtClose">إغلاق</button>', (scrim, close) => {
      const listEl = scrim.querySelector('#dtList');
      const err = scrim.querySelector('#dtErr');
      const fail = (m) => { err.textContent = m; err.style.display = 'block'; };
      const setScope = (s) => {
        scope = s;
        scrim.querySelector('#scCourier').className = 'btn btn-sm' + (s === 'courier' ? ' btn-primary' : '');
        scrim.querySelector('#scEmployee').className = 'btn btn-sm' + (s === 'employee' ? ' btn-primary' : '');
        scrim.querySelector('#scCompany').className = 'btn btn-sm' + (s === 'company' ? ' btn-primary' : '');
        draw();
      };
      const draw = async () => {
        err.style.display = 'none';
        listEl.innerHTML = '<div class="docrow-meta">بنحمّل…</div>';
        let types = [];
        try { types = await S.docTypes(scope); } catch (e) { fail(e.message || 'تعذّر التحميل'); return; }
        if (!types.length) {
          listEl.innerHTML = '<div class="docrow-meta">مفيش أوراق في القائمة دي. ضيف اللي إنت عايزه تحت.</div>';
          return;
        }
        listEl.innerHTML = types.map((t) =>
          '<div class="docrow" data-t="' + esc(t.id) + '"><div class="docrow-main">' +
          '<input class="inp" data-name value="' + esc(t.name) + '" style="width:100%;height:32px;font-size:12.5px"></div>' +
          '<div class="mini"><button class="icon-mini" data-save title="حفظ">' + U.icon('check') + '</button>' +
          '<button class="icon-mini" data-del title="حذف">' + U.icon('x') + '</button></div></div>').join('');
        listEl.querySelectorAll('.docrow').forEach((row) => {
          const id = row.dataset.t;
          row.querySelector('[data-save]').addEventListener('click', async () => {
            try {
              await S.updateDocType(id, { name: row.querySelector('[data-name]').value.trim() });
              U.toast('تم الحفظ');
              draw();
            } catch (e) { fail(e.message || 'تعذّر الحفظ'); }
          });
          row.querySelector('[data-del]').addEventListener('click', async () => {
            try {
              await S.deleteDocType(id);
              U.toast('اتشالت من القائمة');
              draw();
            } catch (e) { fail(e.message || 'تعذّر الحذف'); }
          });
        });
      };
      scrim.querySelector('#scCourier').addEventListener('click', () => setScope('courier'));
      scrim.querySelector('#scEmployee').addEventListener('click', () => setScope('employee'));
      scrim.querySelector('#scCompany').addEventListener('click', () => setScope('company'));
      scrim.querySelector('#dtAdd').addEventListener('click', async () => {
        const inp = scrim.querySelector('#dtNew');
        try {
          await S.createDocType(inp.value.trim(), scope);
          inp.value = '';
          U.toast('تمت الإضافة');
          draw();
        } catch (e) { fail(e.message || 'تعذّر الإضافة'); }
      });
      scrim.querySelector('#dtClose').addEventListener('click', close);
      setScope('courier');
    });
  }

  /* ---------- نماذج صغيرة مشتركة ---------- */
  function field(id, label, value, opts) {
    const o = opts || {};
    return '<label style="display:block;margin-bottom:10px"><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">' +
      label + '</div><input class="inp" id="' + id + '" value="' + esc(value || '') + '"' +
      (o.type ? ' type="' + o.type + '"' : '') +
      (o.dir ? ' dir="' + o.dir + '"' : '') +
      (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') +
      (o.maxlength ? ' maxlength="' + o.maxlength + '"' : '') +
      ' style="width:100%"></label>';
  }
  const errBox = (id) => '<div id="' + id + '" style="display:none;color:#F87171;font-size:12px;margin-top:4px"></div>';
  function showErr(scrim, id, msg) {
    const el = scrim.querySelector('#' + id);
    if (!el) return;
    el.textContent = msg;
    el.style.display = 'block';
  }
  function titleSelect(id, label, current) {
    return '<label style="display:block;margin-bottom:10px"><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">' +
      label + '</div><select class="inp" id="' + id + '" style="width:100%">' +
      '<option value="">بدون مسمى</option>' +
      TITLES.map((t) => '<option value="' + esc(t.id) + '"' + (current === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') +
      '</select></label>';
  }
  function permCheckboxes(selected) {
    return '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0 10px">' +
      CATALOGUE.map((p) =>
        '<label style="display:flex;gap:7px;align-items:flex-start;font-size:12px;cursor:pointer">' +
        '<input type="checkbox" data-perm="' + p.key + '"' + (selected.indexOf(p.key) >= 0 ? ' checked' : '') +
        ' style="margin-top:2px"><span>' + esc(p.label) +
        '<div style="font-size:10.5px;color:var(--dim);line-height:1.5">' + esc(p.hint) + '</div></span></label>').join('') +
      '</div>';
  }

  /* ---------- شخص جديد ---------- */
  function createModal() {
    let role = TAB === 'employees' ? 'employee' : (TAB === 'merchants' ? 'merchant' : 'courier');
    const body = '<div style="display:flex;gap:8px;margin-bottom:14px">' +
      '<button class="btn" data-role="courier" id="rC">مندوب</button>' +
      '<button class="btn" data-role="merchant" id="rM">تاجر</button>' +
      '<button class="btn" data-role="employee" id="rE">موظف</button></div>' +
      '<div id="cFields"></div>' + errBox('cErr');
    U.modal('شخص جديد', body,
      '<button class="btn" id="cCancel">إلغاء</button><button class="btn btn-primary" id="cSave">إنشاء الحساب</button>',
      (scrim, close) => {
        const setRole = (r) => {
          role = r;
          scrim.querySelector('#rC').className = 'btn' + (r === 'courier' ? ' btn-primary' : '');
          scrim.querySelector('#rM').className = 'btn' + (r === 'merchant' ? ' btn-primary' : '');
          scrim.querySelector('#rE').className = 'btn' + (r === 'employee' ? ' btn-primary' : '');
          scrim.querySelector('#cFields').innerHTML = r === 'employee'
            ? field('cName', 'اسم الموظف', '', { ph: 'اسم الموظف' }) +
              field('cPhone', 'رقم الموبايل (بيتسجل بيه الدخول)', '', { dir: 'ltr', ph: '01xxxxxxxxx', maxlength: 11 }) +
              titleSelect('cTitle', 'المسمى الوظيفي', '') +
              (S.me().role === 'admin' ? field('cMail', 'البريد الإلكتروني (اختياري)', '', { dir: 'ltr', ph: 'name@mail.com' }) : '') +
              field('cPin', 'الرقم السري اللي هيدخل بيه (٤-٨ أرقام)', '', { dir: 'ltr', type: 'password', maxlength: 8 })
            : r === 'courier'
            ? field('cName', 'الاسم', '', { ph: 'اسم المندوب' }) +
              field('cPhone', 'رقم الموبايل (بيتسجل بيه الدخول)', '', { dir: 'ltr', ph: '01xxxxxxxxx', maxlength: 11 }) +
              field('cZone', 'المنطقة (اختياري)', '', { ph: 'مثال: مدينة نصر' }) +
              field('cPin', 'الرقم السري اللي هيدخل بيه (٤-٨ أرقام)', '', { dir: 'ltr', type: 'password', maxlength: 8 })
            : field('cName', 'اسم التاجر / المتجر', '', { ph: 'مثال: متجر الياسمين' }) +
              field('cPhone', 'تليفون التاجر (اختياري)', '', { dir: 'ltr', ph: '01xxxxxxxxx', maxlength: 11 }) +
              field('cUser', 'اسم المستخدم للدخول (إنجليزي)', '', { dir: 'ltr', ph: 'yasmine' }) +
              field('cPin', 'الرقم السري اللي هيدخل بيه (٤-٨ أرقام)', '', { dir: 'ltr', type: 'password', maxlength: 8 });
        };
        scrim.querySelector('#rC').addEventListener('click', () => setRole('courier'));
        scrim.querySelector('#rM').addEventListener('click', () => setRole('merchant'));
        scrim.querySelector('#rE').addEventListener('click', () => setRole('employee'));
        scrim.querySelector('#cCancel').addEventListener('click', close);
        scrim.querySelector('#cSave').addEventListener('click', async () => {
          const v = (id) => { const el = scrim.querySelector('#' + id); return el ? el.value.trim() : ''; };
          const payload = { role, name: v('cName'), pin: v('cPin') };
          if (role === 'courier') { payload.phone = v('cPhone'); payload.zone = v('cZone'); }
          else if (role === 'employee') {
            payload.phone = v('cPhone');
            const ts = scrim.querySelector('#cTitle');
            if (ts && ts.value) payload.jobTitleId = ts.value;
            const cm = scrim.querySelector('#cMail');
            if (cm && cm.value.trim()) payload.email = cm.value.trim();
          } else { payload.username = v('cUser'); payload.phone2 = v('cPhone'); }
          const btn = scrim.querySelector('#cSave');
          btn.disabled = true;
          try {
            const r = await S.createUser(payload);
            close();
            U.toast('تم إنشاء حساب ' + r.user.name + ' — تقدر تضيف صورته من كارت الشخص');
            U.render();
          } catch (e) {
            btn.disabled = false;
            showErr(scrim, 'cErr', e.message || 'حصل خطأ');
          }
        });
        setRole(role);
      });
  }

  function editModal(p, after) {
    const body = field('eName', 'الاسم', p.name) +
      (p.role !== 'merchant'
        ? field('eLogin', 'رقم الموبايل (بيتسجل بيه الدخول)', p.phone, { dir: 'ltr', maxlength: 11 })
        : field('eLogin', 'اسم المستخدم للدخول', p.username, { dir: 'ltr' })) +
      ((p.role === 'employee' || p.role === 'admin') ? titleSelect('eTitle', 'المسمى الوظيفي', p.jobTitleId || '') : '') +
      (p.kind === 'courier' ? field('eZone', 'المنطقة', p.zone || '', { ph: 'مثال: مدينة نصر' }) : '') +
      (S.me().role === 'admin' ? field('eMail', 'البريد الإلكتروني (يدخل بيه بدل الموبايل)', p.email || '', { dir: 'ltr', ph: 'name@mail.com' }) : '') +
      errBox('eErr');
    U.modal('تعديل: ' + p.name, body,
      '<button class="btn" id="eCancel">إلغاء</button><button class="btn btn-primary" id="eSave">حفظ التعديل</button>',
      (scrim, close) => {
        scrim.querySelector('#eCancel').addEventListener('click', close);
        scrim.querySelector('#eSave').addEventListener('click', async () => {
          const payload = { name: scrim.querySelector('#eName').value.trim() };
          const login = scrim.querySelector('#eLogin').value.trim();
          if (p.role !== 'merchant') payload.phone = login; else payload.username = login;
          if (p.role === 'employee' || p.role === 'admin') {
            const ts = scrim.querySelector('#eTitle');
            payload.jobTitleId = ts && ts.value ? ts.value : null;
          }
          const z = scrim.querySelector('#eZone');
          if (z) payload.zone = z.value.trim();
          const em = scrim.querySelector('#eMail');
          if (em) payload.email = em.value.trim();
          const btn = scrim.querySelector('#eSave');
          btn.disabled = true;
          try {
            await S.updateUser(p.id, payload);
            close();
            U.toast('تم حفظ التعديل');
            after ? after() : U.render();
          } catch (e) {
            btn.disabled = false;
            showErr(scrim, 'eErr', e.message || 'حصل خطأ');
          }
        });
      });
  }

  function pinModal(p) {
    const body = '<div style="font-size:12.5px;color:var(--muted);line-height:1.8;margin-bottom:12px">' +
      'هتعمل رقم سري جديد لـ <b style="color:var(--fg)">' + esc(p.name) + '</b>. ' +
      'الحساب هيتقفل من كل الأجهزة اللي داخلة بيه دلوقتي، وهيدخل بالرقم الجديد.</div>' +
      field('pPin', 'الرقم السري الجديد (٤-٨ أرقام)', '', { dir: 'ltr', type: 'password', maxlength: 8 }) + errBox('pErr');
    U.modal('الرقم السري', body,
      '<button class="btn" id="pCancel">إلغاء</button><button class="btn btn-primary" id="pSave">تغيير الرقم السري</button>',
      (scrim, close) => {
        scrim.querySelector('#pCancel').addEventListener('click', close);
        scrim.querySelector('#pSave').addEventListener('click', async () => {
          const btn = scrim.querySelector('#pSave');
          btn.disabled = true;
          try {
            await S.setUserPin(p.id, scrim.querySelector('#pPin').value.trim());
            close();
            U.toast('تم تغيير الرقم السري');
          } catch (e) {
            btn.disabled = false;
            showErr(scrim, 'pErr', e.message || 'حصل خطأ');
          }
        });
      });
  }

  function permsModal(p, after) {
    const ov = p.permsOverride || {};
    const rows = CATALOGUE.map((c) => {
      const base = (p.positionPerms || []).indexOf(c.key) >= 0;
      const cur = ov[c.key] === true ? '1' : ov[c.key] === false ? '0' : '';
      return '<tr><td style="font-size:12px">' + esc(c.label) +
        '<div style="font-size:10.5px;color:var(--dim)">' + esc(c.hint) + '</div></td>' +
        '<td style="font-size:11px;color:' + (base ? 'var(--green)' : 'var(--dim)') + '">' + (base ? 'مسموح' : 'ممنوع') + '</td>' +
        '<td style="width:150px"><select class="sel" data-p="' + c.key + '" style="width:100%">' +
        '<option value=""' + (cur === '' ? ' selected' : '') + '>زي الوظيفة</option>' +
        '<option value="1"' + (cur === '1' ? ' selected' : '') + '>مسموح له</option>' +
        '<option value="0"' + (cur === '0' ? ' selected' : '') + '>ممنوع عليه</option>' +
        '</select></td></tr>';
    }).join('');
    const body = '<div style="font-size:12.5px;color:var(--muted);line-height:1.8;margin-bottom:10px">' +
      'صلاحيات <b style="color:var(--fg)">' + esc(p.name) + '</b> على وظيفة «' + esc(p.jobTitle || 'بدون') + '». ' +
      'سيبها «زي الوظيفة» إلا لو عايز تغيّرها له هو بس.</div>' +
      '<div class="tbl-wrap" style="max-height:360px"><table class="tbl"><thead><tr><th>الصلاحية</th><th>وظيفته</th><th>القرار</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' + errBox('pmErr');
    U.modal('صلاحيات ' + p.name, body,
      '<button class="btn" id="pmReset">إرجاع لصلاحيات الوظيفة</button><button class="btn" id="pmCancel">إلغاء</button>' +
      '<button class="btn btn-primary" id="pmSave">حفظ</button>',
      (scrim, close) => {
        const save = async (override) => {
          try {
            await S.updateUser(p.id, { permsOverride: override });
            close();
            U.toast('تم حفظ الصلاحيات');
            after ? after() : U.render();
          } catch (e) { showErr(scrim, 'pmErr', e.message || 'تعذّر الحفظ'); }
        };
        scrim.querySelector('#pmCancel').addEventListener('click', close);
        scrim.querySelector('#pmReset').addEventListener('click', () => save(null));
        scrim.querySelector('#pmSave').addEventListener('click', () => {
          const out = {};
          scrim.querySelectorAll('select[data-p]').forEach((sel) => {
            if (sel.value === '1') out[sel.dataset.p] = true;
            else if (sel.value === '0') out[sel.dataset.p] = false;
          });
          save(Object.keys(out).length ? out : null);
        });
      });
  }

  function togglePerson(p, after) {
    const off = p.active;
    U.modal(off ? 'إيقاف الحساب' : 'تفعيل الحساب',
      '<div style="font-size:12.5px;color:var(--muted);line-height:1.9">' +
      (off
        ? 'هيوقف <b style="color:var(--fg)">' + esc(p.name) + '</b> من الدخول على النظام فورًا، وهيتقفل من أي جهاز داخل بيه. الشحنات والفلوس اللي عليه مش هتتأثر.'
        : 'هيرجّع <b style="color:var(--fg)">' + esc(p.name) + '</b> يقدر يدخل النظام تاني بنفس الرقم السري.') + '</div>' + errBox('tErr'),
      '<button class="btn" id="tCancel">إلغاء</button><button class="btn btn-primary" id="tOk">' + (off ? 'إيقاف' : 'تفعيل') + '</button>',
      (scrim, close) => {
        scrim.querySelector('#tCancel').addEventListener('click', close);
        scrim.querySelector('#tOk').addEventListener('click', async () => {
          const btn = scrim.querySelector('#tOk');
          btn.disabled = true;
          try {
            await S.updateUser(p.id, { active: !p.active });
            close();
            U.toast(off ? 'تم إيقاف الحساب' : 'تم تفعيل الحساب');
            after ? after() : U.render();
          } catch (e) {
            btn.disabled = false;
            showErr(scrim, 'tErr', e.message || 'حصل خطأ');
          }
        });
      });
  }

  /* ---------- الوظائف والصلاحيات ---------- */
  function titlesModal() {
    const body = '<div style="font-size:12.5px;color:var(--muted);line-height:1.8;margin-bottom:12px">' +
      'كل وظيفة ليها صلاحياتها. علّم اللي الوظيفة دي تقدر تعمله، والتغيير بيسري فورًا على كل اللي شغالين بيها. ' +
      'تعديل صلاحيات الوظائف لحساب صاحب الشركة بس.</div>' +
      '<div id="tList"></div>' +
      '<div class="card" style="margin-top:10px"><div class="card-body" style="padding:12px">' +
      '<div style="font-size:12px;font-weight:700;margin-bottom:6px">وظيفة جديدة</div>' +
      '<input class="inp" id="tNew" placeholder="اسم الوظيفة" style="width:100%;margin-bottom:6px">' +
      permCheckboxes([]) +
      '<button class="btn btn-primary" id="tAdd">إضافة الوظيفة</button></div></div>' + errBox('tErr2');
    U.modal('الوظائف والصلاحيات', body, '<button class="btn" id="tClose">إغلاق</button>', (scrim, close) => {
      const listEl = scrim.querySelector('#tList');
      const draw = () => {
        listEl.innerHTML = TITLES.map((t) =>
          '<div class="card" style="margin-bottom:8px"><div class="card-body" style="padding:12px">' +
          '<div style="display:flex;gap:8px;align-items:center;margin-bottom:4px">' +
          '<input class="inp" data-tid="' + esc(t.id) + '" value="' + esc(t.name) + '" style="flex:1">' +
          '<button class="btn btn-sm" data-save="' + esc(t.id) + '">حفظ</button>' +
          '<button class="btn btn-sm btn-danger" data-del="' + esc(t.id) + '">حذف</button></div>' +
          '<div style="font-size:11px;color:var(--dim)">' + (t.perms || []).length + ' صلاحية</div>' +
          permCheckboxes(t.perms || []) + '</div></div>').join('') || '<div class="td-muted" style="font-size:12px">مفيش وظائف</div>';

        listEl.querySelectorAll('[data-save]').forEach((b) => b.addEventListener('click', async () => {
          const id = b.dataset.save;
          const card = b.closest('.card');
          const inp = card.querySelector('[data-tid="' + id + '"]');
          const perms = Array.from(card.querySelectorAll('input[data-perm]')).filter((i) => i.checked).map((i) => i.dataset.perm);
          try {
            await S.updateJobTitle(id, { name: inp.value.trim(), perms });
            const jt = await S.jobTitles();
            TITLES = jt.titles; CATALOGUE = jt.catalogue;
            U.toast('تم حفظ الوظيفة وصلاحياتها');
            draw();
          } catch (e) { showErr(scrim, 'tErr2', e.message || 'تعذّر الحفظ'); }
        }));
        listEl.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
          try {
            await S.deleteJobTitle(b.dataset.del);
            const jt = await S.jobTitles();
            TITLES = jt.titles; CATALOGUE = jt.catalogue;
            U.toast('تم حذف الوظيفة');
            draw();
          } catch (e) { showErr(scrim, 'tErr2', e.message || 'تعذّر الحذف'); }
        }));
      };
      draw();
      scrim.querySelector('#tAdd').addEventListener('click', async () => {
        const inp = scrim.querySelector('#tNew');
        const box = inp.closest('.card');
        const perms = Array.from(box.querySelectorAll('input[data-perm]')).filter((i) => i.checked).map((i) => i.dataset.perm);
        try {
          await S.createJobTitle({ name: inp.value.trim(), perms });
          inp.value = '';
          box.querySelectorAll('input[data-perm]').forEach((i) => { i.checked = false; });
          const jt = await S.jobTitles();
          TITLES = jt.titles; CATALOGUE = jt.catalogue;
          U.toast('تمت إضافة الوظيفة');
          draw();
        } catch (e) { showErr(scrim, 'tErr2', e.message || 'تعذّر الإضافة'); }
      });
      scrim.querySelector('#tClose').addEventListener('click', close);
    });
  }

  /* ---------- الشركات المتعاقدة ---------- */
  function companyFields(c) {
    const v = c || {};
    return field('coName', 'اسم الشركة (زي ما بتتعاملوا)', v.name || '', { ph: 'مثال: أوديت النيل' }) +
      field('coLegal', 'الاسم القانوني', v.legalName || '', { ph: 'شركة النيل للتجارة ش.م.م' }) +
      field('coContact', 'مسؤول التعاقد', v.contactName || '', { ph: 'اسم الشخص اللي بتتكلموا معاه' }) +
      field('coPhone', 'التليفون', v.phone || '', { dir: 'ltr' }) +
      field('coAddress', 'العنوان', v.address || '', { ph: 'العنوان أو الفرع' }) +
      '<label style="display:block;margin-bottom:10px"><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">حالة التعاقد</div>' +
      '<select class="inp" id="coStatus" style="width:100%">' +
      Object.keys(CONTRACT).map((k) => '<option value="' + k + '"' + ((v.contractStatus || 'expected') === k ? ' selected' : '') + '>' +
        CONTRACT[k].label + '</option>').join('') + '</select></label>' +
      '<label style="display:block;margin-bottom:10px"><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">تاريخ التوقيع</div>' +
      '<input class="inp" id="coSigned" type="date" value="' + esc(v.signedAt || '') + '" style="width:100%"></label>' +
      '<label style="display:block;margin-bottom:10px"><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">اللي اتفقتم عليه</div>' +
      '<textarea class="inp" id="coTerms" rows="3" style="width:100%" placeholder="مثال: توزيع أوردرات القاهرة والجيزة، التحصيل كل أسبوع">' +
      esc(v.terms || '') + '</textarea></label>';
  }

  function companyModal(c, after) {
    const readForm = (scrim) => ({
      name: scrim.querySelector('#coName').value.trim(),
      legalName: scrim.querySelector('#coLegal').value.trim(),
      contactName: scrim.querySelector('#coContact').value.trim(),
      phone: scrim.querySelector('#coPhone').value.trim(),
      address: scrim.querySelector('#coAddress').value.trim(),
      contractStatus: scrim.querySelector('#coStatus').value,
      signedAt: scrim.querySelector('#coSigned').value || null,
      terms: scrim.querySelector('#coTerms').value.trim()
    });
    U.modal(c ? 'تعديل: ' + c.name : 'شركة متعاقدة جديدة', companyFields(c) + errBox('coErr'),
      '<button class="btn" id="coCancel">إلغاء</button><button class="btn btn-primary" id="coSave">' + (c ? 'حفظ' : 'إضافة الشركة') + '</button>',
      (scrim, close) => {
        scrim.querySelector('#coCancel').addEventListener('click', close);
        scrim.querySelector('#coSave').addEventListener('click', async () => {
          const btn = scrim.querySelector('#coSave');
          btn.disabled = true;
          try {
            if (c) await S.updateCompany(c.id, readForm(scrim));
            else await S.createCompany(readForm(scrim));
            close();
            U.toast(c ? 'تم حفظ بيانات الشركة' : 'تمت إضافة الشركة');
            after && after();
          } catch (e) {
            btn.disabled = false;
            showErr(scrim, 'coErr', e.message || 'حصل خطأ');
          }
        });
      });
  }

  function companySheet(id, after) {
    U.modal('الشركة', '<div class="empty">بنجيب بيانات الشركة…</div>', '<button class="btn" id="csClose">إغلاق</button>', (scrim, close) => {
      scrim.querySelector('.modal').classList.add('modal-tall');
      scrim.querySelector('#csClose').addEventListener('click', close);
      const modalBody = scrim.querySelector('.modal-body');
      const reload = async () => {
        let d;
        try { d = await S.companyDetail(id); } catch (e) {
          modalBody.innerHTML = '<div class="empty" style="color:var(--red)">' + esc(e.message || 'تعذّر التحميل') + '</div>';
          return;
        }
        const c = d.company;
        const st = CONTRACT[c.contractStatus] || CONTRACT.expected;
        const owner = 'company:' + c.id;
        modalBody.innerHTML =
          '<div class="sheet-top">' + U.av(c.name, c.photo, 62, owner) +
          '<div><div class="sheet-name">' + esc(c.name) + '</div>' +
          '<div class="sheet-sub">' + esc(c.contactName || 'بدون مسؤول') + (c.phone ? ' · ' + esc(c.phone) : '') + '</div></div>' +
          '<span class="pill ' + st.pill + '" style="margin-inline-start:auto"><i></i>' + st.label + '</span></div>' +
          '<div class="acts"><button class="btn btn-sm" id="csPhoto">' + U.icon('camera') + (c.photo ? 'تغيير الصورة' : 'إضافة صورة') + '</button>' +
          '<button class="btn btn-sm" id="csEdit">تعديل التعاقد</button>' +
          '<button class="btn btn-sm" id="csRates">أسعار الاتفاق</button></div>' +
          '<div class="sheet-sec"><h4>التعاقد</h4>' +
          '<div class="kvline"><span class="k">الاسم القانوني</span><span class="v rtl">' + esc(c.legalName || '—') + '</span></div>' +
          '<div class="kvline"><span class="k">العنوان</span><span class="v rtl">' + esc(c.address || '—') + '</span></div>' +
          '<div class="kvline"><span class="k">تاريخ التوقيع</span><span class="v rtl">' + (c.signedAt ? U.d(c.signedAt) : '—') + '</span></div>' +
          '<div style="font-size:12px;color:var(--muted);margin-top:6px;line-height:1.8">' + esc(c.terms || 'مفيش بنود مسجّلة') + '</div></div>' +
          '<div class="sheet-sec"><div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">' +
          '<h4 style="margin:0;flex:1">أوراق الشركة</h4>' + docBadge(d.counts) + '</div>' +
          '<div id="coDocs"></div></div>' +
          '<div class="sheet-sec"><div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">' +
          '<h4 style="margin:0;flex:1">أوردراتها (' + U.cnt(d.totals.orders, 'أوردر واحد', 'أوردرين', 'أوردرات', 'أوردر') +
          ' · ' + U.cnt(d.totals.shipments, 'شحنة واحدة', 'شحنتين', 'شحنات', 'شحنة') + ')</h4>' +
          '<button class="btn btn-sm btn-primary" id="csOrder">' + U.icon('plus') + 'أوردر جديد</button></div>' +
          (d.orders.length ? d.orders.map((o) =>
            '<div class="docrow" style="display:block"><div style="display:flex;align-items:center;gap:8px">' +
            '<div class="docrow-main"><div class="docrow-name" dir="ltr" style="text-align:right">' + esc(o.ref) + '</div>' +
            '<div class="docrow-meta">' + U.ds(o.last) + ' · ' + U.cnt(o.count, 'شحنة واحدة', 'شحنتين', 'شحنات', 'شحنة') +
            ' · اتسلّم ' + U.nfmt(o.delivered) + ' · محصّل ' + U.money(o.collected) + '</div></div></div>' +
            '<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:5px">' +
            o.shipments.map((s) => '<a class="btn btn-sm" href="#/shipments/' + esc(s.id) + '">' + esc(s.id) + ' · ' + esc(s.customerName) + '</a>').join('') +
            '</div></div>').join('')
            : '<div class="docrow-meta">لسه مفيش أوردرات من الشركة دي.</div>') + '</div>';

        modalBody.querySelector('#csPhoto').addEventListener('click', () => {
          photoModal(owner, c.name, c.photo, () => { reload(); after && after(); });
        });
        modalBody.querySelector('#csEdit').addEventListener('click', () => {
          close();
          companyModal(c, () => { companySheet(id, after); after && after(); });
        });
        modalBody.querySelector('#csRates').addEventListener('click', () => ratesModal(d, reload));
        modalBody.querySelector('#csOrder').addEventListener('click', () => orderModal(d, () => { reload(); after && after(); }));
        docsBlock(modalBody.querySelector('#coDocs'), 'company:' + c.id, () => { after && after(); });
      };
      reload();
    });
  }

  function ratesModal(d, after) {
    const rows = d.rates.map((g) =>
      '<tr data-g="' + esc(g.name) + '"><td style="font-size:12px">' + esc(g.name) +
      (g.custom ? ' <span class="pill gold" style="font-size:9px">اتفاق</span>' : '') + '</td>' +
      '<td style="width:110px"><input class="inp" type="number" min="0" max="9999" value="' + g.fee + '" style="width:100%;height:32px;text-align:center"></td>' +
      '<td style="width:64px"><button class="btn btn-sm" data-save>حفظ</button></td></tr>').join('');
    U.modal('أسعار الاتفاق — ' + d.company.name,
      '<div style="font-size:12px;color:var(--muted);line-height:1.8;margin-bottom:8px">' +
      'سعر الشحن لكل محافظة لصالح الشركة دي. أي شحنة بتتعمل من الشركة بتاخد السعر من هنا، مش من سعر المكتب.</div>' +
      '<div class="tbl-wrap" style="max-height:340px"><table class="tbl"><thead><tr><th>المحافظة</th><th>السعر</th><th></th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' + errBox('rtErr'),
      '<button class="btn" id="rtClose">إغلاق</button>', (scrim, close) => {
        scrim.querySelector('#rtClose').addEventListener('click', close);
        scrim.querySelectorAll('tr[data-g]').forEach((tr) => {
          tr.querySelector('[data-save]').addEventListener('click', async () => {
            const fee = Number(tr.querySelector('input').value);
            try {
              await S.setCompanyRate(d.company.id, tr.dataset.g, fee);
              U.toast('تم حفظ سعر ' + tr.dataset.g);
              after && after();
            } catch (e) { showErr(scrim, 'rtErr', e.message || 'تعذّر الحفظ'); }
          });
        });
      });
  }

  function orderModal(d, after) {
    const govs = d.rates;
    const body = field('orRef', 'رقم الأوردر عند الشركة', '', { dir: 'ltr', ph: 'AUD-1042' }) +
      field('orName', 'اسم العميل', '', { ph: 'اسم المستلم' }) +
      field('orPhone', 'تليفون العميل', '', { dir: 'ltr', ph: '01xxxxxxxxx', maxlength: 11 }) +
      '<label style="display:block;margin-bottom:10px"><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">المحافظة</div>' +
      '<select class="inp" id="orGov" style="width:100%">' + govs.map((g) =>
        '<option value="' + esc(g.name) + '">' + esc(g.name) + ' — ' + U.money(g.fee) + '</option>').join('') + '</select></label>' +
      field('orArea', 'المنطقة', '', { ph: 'المعادي' }) +
      field('orAddr', 'العنوان', '', { ph: 'الشارع ورقم العمارة' }) +
      '<label style="display:block;margin-bottom:10px"><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">طريقة الدفع</div>' +
      '<select class="inp" id="orPay" style="width:100%"><option value="cod">الدفع عند الاستلام</option><option value="prepaid">مدفوع مقدم</option></select></label>' +
      field('orCod', 'المبلغ المطلوب تحصيله', '0', { type: 'number' }) +
      field('orPieces', 'عدد القطع', '1', { type: 'number' }) +
      field('orItem', 'المحتوى', '', { ph: 'مستندات' }) + errBox('orErr');
    U.modal('أوردر جديد من ' + d.company.name, body,
      '<button class="btn" id="orCancel">إلغاء</button><button class="btn btn-primary" id="orSave">تسجيل الشحنة</button>',
      (scrim, close) => {
        scrim.querySelector('#orCancel').addEventListener('click', close);
        scrim.querySelector('#orSave').addEventListener('click', async () => {
          const v = (id) => { const el = scrim.querySelector('#' + id); return el ? el.value.trim() : ''; };
          const btn = scrim.querySelector('#orSave');
          btn.disabled = true;
          try {
            await S.companyShipment(d.company.id, {
              orderRef: v('orRef'), customerName: v('orName'), phone: v('orPhone'),
              governorate: v('orGov'), area: v('orArea'), address: v('orAddr'),
              payment: v('orPay'), cod: Number(v('orCod')) || 0, pieces: Number(v('orPieces')) || 1, item: v('orItem')
            });
            close();
            U.toast('تم تسجيل الشحنة على الشركة');
            after && after();
          } catch (e) {
            btn.disabled = false;
            showErr(scrim, 'orErr', e.message || 'حصل خطأ');
          }
        });
      });
  }

  window.MS_USERS = { page, users: () => page({ ceo: false }), photoModal };
})();

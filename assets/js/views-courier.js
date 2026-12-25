/* بوابة المندوب — شاشة موبايل */
(function () {
  'use strict';
  const S = window.MS_STORE;
  const U = window.MS;
  const ST = S.STATUS;

  const TAB_ORDER = ['all', 'transit', 'ready', 'delivered', 'postponed', 'returned'];
  const TAB_LABEL = { all: 'الكل', transit: 'في الطريق', ready: 'جاهز', delivered: 'تم التسليم', postponed: 'مؤجل', returned: 'مرتجع' };

  function me() {
    const db = S.get();
    const id = (db.me && db.me.courierId) || U.ui.courierId || 'c1';
    return db.couriers.find((c) => c.id === id) || db.couriers[0] || { id: 'c1', name: '—', zone: '' };
  }
  function mine() {
    const c = me();
    return S.get().shipments.filter((s) => s.courierId === c.id);
  }
  const pill = (st) => '<span class="pill ' + st + '"><i></i>' + ST[st].label + '</span>';

  function head(c, extra) {
    return '<div class="m-head"><div class="m-top">' +
      '<div class="m-avatar">' + U.esc(c.name.slice(0, 2)) + '</div>' +
      '<div><div class="m-hello">مندوب — ' + U.esc(c.zone) + '</div>' +
      '<div class="m-name">' + U.esc(c.name) + '</div></div>' +
      '<button class="icon-btn" id="mBell" title="تنبيهات اليوم">' + U.icon('bell') + '<span class="dot"></span></button></div>' +
      (extra || '') + '</div>';
  }

  function card(s) {
    const prepaid = s.payment === 'prepaid';
    return '<div class="m-card s-' + s.status + '" data-id="' + s.id + '">' +
      '<div class="m-card-top"><div><div class="m-cust">' + U.esc(s.customerName) + '</div>' +
      '<div class="m-track">' + s.id + '</div></div>' + pill(s.status) + '</div>' +
      '<div class="m-addr">' + U.icon('pin') + '<span>' + U.esc(s.area && s.area !== s.governorate ? s.governorate + '، ' + s.area : s.governorate) +
      ' — ' + U.esc(s.address) + '</span></div>' +
      '<div class="m-card-foot"><span class="m-cod' + (prepaid ? ' prepaid' : '') + '">' +
      (prepaid ? 'مدفوع مقدم' : U.money(s.cod)) + (prepaid ? '' : '<small>للتحصيل</small>') + '</span>' +
      '<span class="go">تفاصيل الشحنة ' + U.icon('chevL') + '</span></div></div>';
  }

  function home() {
    const c = me();
    const list = mine();
    const tab = U.ui.courierTab || 'all';
    const today = U.dayKey(new Date());
    const counts = { all: list.length };
    S.STATUS_ORDER.forEach((k) => { counts[k] = list.filter((s) => s.status === k).length; });
    const openCount = list.filter((s) => ['ready', 'transit', 'postponed'].includes(s.status)).length;
    const deliveredToday = list.filter((s) => {
      const ev = s.history.slice().reverse().find((h) => h.status === 'delivered');
      return ev && U.dayKey(ev.at) === today;
    });
    const cash = deliveredToday.reduce((a, s) => a + (s.codCollected ? s.cod : 0), 0);

    const shown = tab === 'all' ? list.filter((s) => s.status !== 'delivered') : list.filter((s) => s.status === tab);
    const ordered = shown.slice().sort((a, b) => {
      const rank = { transit: 0, ready: 1, postponed: 2, review: 3, delivered: 4, returned: 5 };
      return (rank[a.status] - rank[b.status]) || (new Date(b.createdAt) - new Date(a.createdAt));
    });

    const tabs = TAB_ORDER.map((k) => {
      const n = counts[k] || 0;
      if (k !== 'all' && !n) return '';
      return '<button class="m-tab' + (tab === k ? ' on' : '') + '" data-tab="' + k + '">' + TAB_LABEL[k] +
        '<span class="c">' + n + '</span></button>';
    }).join('');

    const body = ordered.length
      ? ordered.map(card).join('')
      : '<div class="empty" style="padding:34px 16px"><b>مفيش شحنات في القسم ده</b>كل الشحنات اللي معاك اتحدّثت</div>';

    return '<div class="m-app">' + head(c,
      '<div class="m-summary">' +
      '<div class="m-sum"><div class="k">معاك حاليًا</div><div class="v">' + openCount + '</div></div>' +
      '<div class="m-sum"><div class="k">سلّمت اليوم</div><div class="v">' + deliveredToday.length + '</div></div>' +
      '<a class="m-sum gold" href="#/courier/cash"><div class="k">تحصيل اليوم ›</div><div class="v">' + U.nfmt(cash) + '</div></a></div>') +
      '<div class="m-tabs">' + tabs + '</div>' +
      '<div class="m-list">' + body + '</div></div>';
  }

  function detail(id) {
    const db = S.get();
    const s = db.shipments.find((x) => x.id === id);
    const c = me();
    if (!s) return '<div class="m-app">' + head(c) + '<div class="empty"><b>الشحنة غير موجودة</b></div></div>';
    const m = S.merchantById(s.merchantId);
    const prepaid = s.payment === 'prepaid';

    const kv = [
      ['العنوان', U.esc(s.area && s.area !== s.governorate ? s.governorate + '، ' + s.area : s.governorate) + '<br>' + U.esc(s.address)],
      ['المحتوى', U.esc(s.item || '—')],
      ['القطع والوزن', s.pieces + ' قطعة — ' + s.weight + ' كجم'],
      ['التاجر', U.esc(m ? m.name : '—')],
      ['طريقة الدفع', prepaid ? 'مدفوع مقدم' : 'الدفع عند الاستلام'],
      ['سعر الشحن', U.money(s.fee)]
    ].map(([k, v]) => '<div class="r"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>').join('');

    const hist = s.history.slice(-3).reverse().map((h) =>
      '<div class="m-hi"><span class="t">' + U.t(h.at) + '</span><span class="x">' +
      U.esc(h.note || ST[h.status].label) + '</span></div>').join('');

    const collected = s.codCollected;
    let actions;
    if (s.status === 'delivered') {
      actions = '<a class="m-btn ghost" href="#/courier">رجوع لقائمة الشحنات</a>';
    } else if (s.status === 'transit') {
      actions = '<button class="m-btn green" style="height:50px" data-act="delivered">' + U.icon('check') + 'تم التسليم</button>' +
        '<div class="m-btn-row">' +
        '<button class="m-btn amber" data-act="postponed">' + U.icon('clock') + 'تأجيل</button>' +
        '<button class="m-btn red" data-act="returned">' + U.icon('undo') + 'مرتجع</button></div>' +
        (prepaid ? '' : '<button class="m-btn' + (collected ? ' green' : '') + '" data-act="collect"' + (collected ? ' disabled' : '') + '>' +
          U.icon('money') + (collected ? 'تم تحصيل المبلغ' : 'تحصيل المبلغ ' + U.money(s.cod)) + '</button>');
    } else {
      actions = '<button class="m-btn primary" style="height:50px" data-act="transit">' + U.icon('truck') + 'بدء التوصيل — في الطريق</button>' +
        '<div class="m-btn-row">' +
        '<button class="m-btn green" data-act="delivered">' + U.icon('check') + 'تم التسليم</button>' +
        '<button class="m-btn amber" data-act="postponed">' + U.icon('clock') + 'تأجيل</button></div>' +
        '<div class="m-btn-row">' +
        '<button class="m-btn red" data-act="returned">' + U.icon('undo') + 'مرتجع</button>' +
        (prepaid ? ''
          : '<button class="m-btn' + (collected ? ' green' : '') + '" data-act="collect"' + (collected ? ' disabled' : '') + '>' +
            U.icon('money') + (collected ? 'تم التحصيل' : 'تحصيل ' + U.nfmt(s.cod)) + '</button>') + '</div>';
    }

    return '<div class="m-app">' + head(c) +
      '<div class="m-detail-head"><a class="m-back" href="#/courier">' + U.icon('chev') + 'رجوع للشحنات</a>' +
      '<div style="display:flex;align-items:flex-start;gap:10px"><div class="nm-wrap">' +
      '<div style="font-size:18px;font-weight:800;line-height:1.3">' + U.esc(s.customerName) + '</div>' +
      '<div class="m-track" style="margin-top:2px;white-space:nowrap">' + s.id + ' · ' + U.ds(s.createdAt) + '</div></div>' +
      pill(s.status) + '</div></div>' +
      '<div class="m-cod-box' + (prepaid ? ' prepaid' : '') + '"><div><div class="k">' +
      (prepaid ? 'الشحنة مدفوعة مقدمًا' : 'المطلوب تحصيله') + '</div>' +
      '<div class="v">' + (prepaid ? 'مدفوع مقدم' : U.nfmt(s.cod) + ' <small>ج.م</small>') + '</div></div>' +
      (prepaid ? '' : '<span class="pill ' + (collected ? 'delivered' : 'postponed') + '"><i></i>' +
        (collected ? 'تم التحصيل' : 'لم يُحصّل') + '</span>') + '</div>' +
      (prepaid ? '<div class="m-prepaid-note">' + U.icon('check') + 'الشحنة مدفوعة مقدمًا — مفيش أي مبلغ للتحصيل من العميل.</div>' : '') +
      '<div class="m-actions" style="margin-top:12px">' + actions + '</div>' +
      '<div class="m-big-card"><div class="m-kv">' + kv + '</div>' +
      '<a class="m-call" href="tel:' + U.esc(s.phone) + '"><div><div class="lbl">تليفون العميل — اضغط للاتصال</div>' +
      '<div class="num">' + U.esc(s.phone) + '</div></div>' +
      '<div class="ic">' + U.icon('phone') + '</div></a></div>' +
      (s.notes ? '<div class="m-big-card" style="background:rgba(233,180,76,.08);border-color:rgba(233,180,76,.24)">' +
        '<div style="font-size:10.5px;color:var(--amber);font-weight:700;margin-bottom:3px">ملاحظة</div>' +
        '<div style="font-size:12.5px">' + U.esc(s.notes) + '</div></div>' : '') +
      '<div class="m-big-card"><div style="font-size:11px;color:var(--dim);font-weight:700;margin-bottom:8px">آخر الحركات</div>' +
      '<div class="m-hist">' + hist + '</div></div>' +
      '<div style="height:16px"></div></div>';
  }


  /* ---------- الفلوس اللي مع المندوب ---------- */
  function cash() {
    const c = me();
    return '<div class="m-app">' + head(c) +
      '<div class="m-detail-head"><a class="m-back" href="#/courier">' + U.icon('chev') + 'رجوع للشحنات</a>' +
      '<div style="font-size:17px;font-weight:800">النقدية معاك</div></div>' +
      '<div id="cashBody"><div class="empty" style="padding:34px">بنجيب الأرقام…</div></div></div>';
  }

  function bindCash() {
    const root = document.getElementById('app');
    const body = root.querySelector('#cashBody');
    if (!body) return;

    async function load() {
      let data;
      try {
        data = await S.courierCash();
      } catch (e) {
        body.innerHTML = '<div class="empty" style="padding:30px;color:var(--red)">' + U.esc(e.message || 'تعذّر تحميل البيانات') + '</div>';
        return;
      }
      const held = data.held;
      const rows = data.shipments.length ? data.shipments.map((s) =>
        '<div class="cash-row"><div><div class="cr-id">' + s.id + '</div>' +
        '<div class="cr-cust">' + U.esc(s.customerName) + ' · ' + U.esc(s.governorate) + '</div></div>' +
        '<div class="cr-amt">' + U.money(s.cod) + '</div></div>').join('')
        : '<div class="empty" style="padding:22px">مفيش مبالغ معاك دلوقتي</div>';

      const hist = data.handovers.length ? data.handovers.map((h) =>
        '<div class="cash-row"><div><div class="cr-cust">' + U.dt(h.reportedAt) + '</div>' +
        '<div class="cr-id">' + U.nfmt(h.shipmentsCount) + ' شحنة</div></div>' +
        '<div style="text-align:left"><div class="cr-amt">' + U.money(h.amount) + '</div>' +
        '<div class="cr-state ' + h.status + '">' + (h.status === 'confirmed' ? 'اتأكد' : 'معلّق') + '</div></div></div>').join('')
        : '<div class="empty" style="padding:22px">مفيش تسليمات سابقة</div>';

      const pending = (data.handovers || []).find((h) => h.status === 'reported');
      body.innerHTML =
        '<div class="m-cod-box"><div><div class="k">المبلغ اللي معاك</div>' +
        '<div class="v">' + U.nfmt(held.amount) + ' <small>ج.م</small></div></div>' +
        '<span class="pill ' + (held.count ? 'postponed' : 'delivered') + '"><i></i>' +
        (held.count ? U.nfmt(held.count) + ' شحنة' : 'مسلّم') + '</span></div>' +
        (pending
          ? '<div class="m-prepaid-note" style="background:rgba(227,172,85,.10);border-color:rgba(227,172,85,.28);color:#F0C173">' +
            U.icon('clock') + 'سجّلت تسليم ' + U.money(pending.amount) + ' — مستني تأكيد الإدارة.</div>'
          : (held.count ? '<div class="m-actions" style="margin-top:12px"><button class="m-btn primary" id="cashGive">' +
            U.icon('money') + 'سلّمت المبلغ للشركة</button></div>' : '')) +
        '<div class="m-big-card"><div class="m-card-title">الشحنات اللي محصّلة</div>' +
        '<div class="cash-list">' + rows + '</div></div>' +
        '<div class="m-big-card"><div class="m-card-title">تسليماتك السابقة</div>' +
        '<div class="cash-list">' + hist + '</div></div>' +
        '<div style="height:16px"></div>';

      const give = body.querySelector('#cashGive');
      if (give) give.addEventListener('click', () => {
        U.modal('تسليم النقدية',
          'هتسجّل إنك سلّمت <b>' + U.money(held.amount) + '</b> (' + U.nfmt(held.count) + ' شحنة).<br>' +
          'الإدارة هتأكد الاستلام وبعدها رصيدك يبقى صفر.',
          '<button class="btn" id="mc">إلغاء</button><button class="btn btn-primary" id="ok">تأكيد التسليم</button>',
          (scrim, done) => {
            scrim.querySelector('#mc').addEventListener('click', done);
            scrim.querySelector('#ok').addEventListener('click', async () => {
              done();
              try {
                await S.reportHandover('تسليم نقدية من المندوب');
                U.toast('تم تسجيل التسليم — مستني تأكيد الإدارة');
                load();
              } catch (e) {
                U.toast(e.message || 'تعذّر تسجيل التسليم', 'warn');
              }
            });
          });
      });
    }
    load();
  }

  function bind(id) {
    const root = document.getElementById('app');
    const bell = root.querySelector('#mBell');
    if (bell) bell.addEventListener('click', () => {
      const list = mine();
      const transit = list.filter((s) => s.status === 'transit').length;
      const ready = list.filter((s) => s.status === 'ready').length;
      const cash = list.filter((s) => s.status !== 'delivered' && s.payment === 'cod' && !s.codCollected)
        .reduce((a, s) => a + s.cod, 0);
      U.modal('تنبيهات اليوم', '<div style="line-height:2">' +
        '<div>' + U.icon('truck') + ' عندك <b>' + transit + '</b> شحنة في الطريق.</div>' +
        '<div>' + U.icon('box') + ' و<b>' + ready + '</b> شحنة جاهزة للاستلام.</div>' +
        '<div>' + U.icon('money') + ' إجمالي مبالغ لسه محتاجة تحصيل: <b style="color:var(--gold)">' + U.money(cash) + '</b></div></div>',
        '<button class="btn" id="mc">تمام</button>', (scrim, done) => {
          scrim.querySelector('#mc').addEventListener('click', done);
        });
    });
    if (!id) {
      root.querySelectorAll('.m-tab').forEach((b) => b.addEventListener('click', () => {
        U.ui.courierTab = b.dataset.tab;
        window.MS.render();
      }));
      root.querySelectorAll('.m-card').forEach((el) => el.addEventListener('click', () => {
        location.hash = '#/courier/' + el.dataset.id;
      }));
      return;
    }
    const s = S.get().shipments.find((x) => x.id === id);
    if (!s) return;
    root.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
      const act = b.dataset.act;
      if (act === 'collect') {
        if (s.payment === 'prepaid' || s.codCollected) return;
        U.modal('تأكيد تحصيل المبلغ', 'تأكيد إنك استلمت <b>' + U.money(s.cod) + '</b> من ' + U.esc(s.customerName) + '؟',
          '<button class="btn" id="mc">إلغاء</button><button class="btn btn-primary" id="ok">تأكيد التحصيل</button>',
          (scrim, done) => {
            scrim.querySelector('#mc').addEventListener('click', done);
            scrim.querySelector('#ok').addEventListener('click', async () => {
              done();
              try {
                await S.collect(s.id);
                U.toast('تم تسجيل تحصيل ' + U.money(s.cod));
              } catch (e) {
                U.toast(e.message || 'تعذّر تسجيل التحصيل', 'warn');
              }
              window.MS.render();
            });
          });
        return;
      }
      if (act === 'returned') {
        U.modal('تأكيد المرتجع', 'هترجّع شحنة ' + U.esc(s.customerName) + ' للمخزن. متأكد؟',
          '<button class="btn" id="mc">إلغاء</button><button class="btn btn-danger" id="ok">تأكيد المرتجع</button>',
          (scrim, done) => {
            scrim.querySelector('#mc').addEventListener('click', done);
            scrim.querySelector('#ok').addEventListener('click', async () => {
              done();
              try {
                await S.setStatus(s.id, 'returned');
                U.toast('تم تسجيل الشحنة كمرتجع');
                location.hash = '#/courier';
              } catch (e) {
                U.toast(e.message || 'تعذّر تسجيل المرتجع', 'warn');
                window.MS.render();
              }
            });
          });
        return;
      }
      b.disabled = true;
      try {
        await S.setStatus(s.id, act);
        U.toast('تم تحديث الحالة إلى ' + ST[act].label);
        if (act === 'delivered') location.hash = '#/courier';
        else window.MS.render();
      } catch (e) {
        b.disabled = false;
        U.toast(e.message || 'تعذّر تحديث الحالة', 'warn');
      }
    }));
  }

  window.MS_COURIER = {
    render: (id) => (id === 'cash' ? cash() : (id ? detail(id) : home())),
    bind: (id) => {
      if (id === 'cash') { bindCash(); return; }
      bind(id);
    }
  };
})();

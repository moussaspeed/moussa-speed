/* شاشات الفلوس: كشف الحساب، دفتر التحصيل، طلبات الاستلام */
(function () {
  'use strict';
  const S = window.MS_STORE;
  const U = window.MS;
  const ST = S.STATUS;

  const pill = (st) => '<span class="pill ' + st + '"><i></i>' + ST[st].label + '</span>';
  const pad2 = (n) => String(n).padStart(2, '0');
  const localDate = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const today = () => localDate(new Date());
  const monthStart = () => {
    const n = new Date();
    return localDate(new Date(n.getFullYear(), n.getMonth(), 1));
  };

  function kpi(label, value, foot, ic, cls) {
    return '<div class="card kpi ' + (cls || '') + '"><div class="kpi-top"><span class="kpi-ic">' + U.icon(ic) +
      '</span>' + label + '</div><div class="kpi-value">' + value + '</div>' +
      '<div class="kpi-foot">' + (foot || '') + '</div></div>';
  }

  /* ==================== كشف الحساب ==================== */
  function payoutBlock(data) {
    const list = data.payouts || [];
    const rows = list.length ? list.map((p) =>
      '<tr><td class="mono">' + U.ds(p.at) + '</td>' +
      '<td>' + U.esc(p.method) + (p.isReversal ? ' <span class="pill returned"><i></i>قيد عكسي</span>' : '') + '</td>' +
      '<td class="num" style="font-weight:700;color:' + (p.isReversal ? 'var(--red)' : 'var(--gold)') + '">' +
      (p.isReversal ? '−' : '') + U.money(p.amount) + '</td>' +
      '<td>' + U.esc(p.note || '—') + '</td>' +
      '<td>' + U.esc(p.byName || '—') + '</td></tr>').join('')
      : '<tr><td colspan="5" style="text-align:center;color:var(--dim);padding:20px">مفيش دفعات في الفترة دي</td></tr>';
    return '<div class="card" style="margin-top:12px"><div class="card-head"><h3 class="card-title">الدفعات للتاجر</h3>' +
      '<span class="card-hint">المبالغ اللي اتدفعت للتاجر في الفترة</span></div>' +
      '<div class="tbl-wrap" style="max-height:240px"><table class="tbl"><thead><tr>' +
      '<th>التاريخ</th><th>طريقة الدفع</th><th>المبلغ</th><th>ملاحظة</th><th>سجّلها</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div></div>';
  }

  function statement(merchantId, opts) {
    const o = opts || {};
    const isAdmin = o.admin;
    const db = S.get();
    const merchant = db.merchants.find((m) => m.id === merchantId);
    const options = db.merchants.map((m) =>
      '<option value="' + m.id + '"' + (m.id === merchantId ? ' selected' : '') + '>' + U.esc(m.name) + '</option>').join('');

    const html = '<div class="page-head"><div><h1 class="page-title">كشف حساب' +
      (merchant ? ' — ' + U.esc(merchant.name) : '') + '</h1>' +
      '<div class="page-sub">الشحنات والرسوم والتحصيلات، والصافي بين الشركة والتاجر</div></div>' +
      '<div class="actions">' +
      (isAdmin ? '<select class="inp" id="stmtMerchant" style="min-width:190px">' + options + '</select>' : '') +
      '<input class="inp" type="date" id="stmtFrom" value="' + monthStart() + '" style="width:150px">' +
      '<input class="inp" type="date" id="stmtTo" value="' + today() + '" style="width:150px">' +
      '<button class="btn" id="stmtApply">' + U.icon('filter') + 'عرض</button>' +
      '<button class="btn btn-primary" id="stmtPrintBtn">' + U.icon('printer') + 'طباعة</button>' +
      '</div></div>' +
      '<div id="stmtPrint"><div id="stmtBody"><div class="empty" style="padding:40px">بنجيب كشف الحساب…</div></div></div>';

    return {
      nav: isAdmin ? 'money' : 'statement', crumb: 'كشف الحساب', html,
      bind(root) {
        const body = root.querySelector('#stmtBody');
        const from = root.querySelector('#stmtFrom');
        const to = root.querySelector('#stmtTo');
        const sel = root.querySelector('#stmtMerchant');
        let data = null;

        function paint() {
          if (!data) return;
          const t = data.totals;
          const netLabel = t.net >= 0 ? 'الشركة مدينة للتاجر' : 'التاجر مدين للشركة';
          const netCls = t.net >= 0 ? 'accent' : '';
          const rows = data.rows.length ? data.rows.map((r) =>
            '<tr><td class="mono">' + U.ds(r.createdAt) + '</td>' +
            '<td class="mono">' + r.id + '</td>' +
            '<td>' + U.esc(r.customerName) + '</td>' +
            '<td>' + U.esc(r.governorate) + '</td>' +
            '<td>' + pill(r.status) + '</td>' +
            '<td class="num">' + U.money(r.fee) + '</td>' +
            '<td class="num">' + (r.cod ? U.money(r.cod) : '—') + '</td>' +
            '<td>' + (r.codCollected ? '<span class="pill delivered"><i></i>محصّل</span>'
              : (r.cod ? '<span class="pill postponed"><i></i>لسه</span>' : '—')) + '</td></tr>').join('')
            : '<tr><td colspan="8" style="text-align:center;color:var(--dim);padding:26px">مفيش شحنات في الفترة دي</td></tr>';

          body.innerHTML =
            '<div class="stmt-head">' +
            '<div class="stmt-brand"><div class="brand-mark">' + U.icon('speed') + '</div>' +
            '<div><div class="brand-name">موسى سبيد</div><div class="brand-latin">MOUSSA SPEED</div></div></div>' +
            '<div class="stmt-meta"><div><b>' + U.esc(data.merchant.name) + '</b></div>' +
            '<div>من ' + U.d(data.from + 'T00:00:00') + ' إلى ' + U.d(data.to + 'T00:00:00') + '</div></div></div>' +
            '<div class="grid g-4" style="margin:12px 0">' +
            kpi('عدد الشحنات', U.nfmt(t.count), U.nfmt(t.delivered) + ' مسلّمة · ' + U.nfmt(t.returned) + ' مرتجع', 'box') +
            kpi('رسوم الشحن', U.money(t.fees), 'مستحقة على التاجر', 'tag') +
            kpi('تحصيلات لصالحه', U.money(t.collected), U.money(t.pending) + ' لسه متحصّلتش', 'money') +
            kpi('مدفوع للتاجر', U.money(t.paidOut || 0), 'دفعات مسجّلة في الفترة', 'download') +
            kpi('الصافي', U.money(Math.abs(t.net)), netLabel, 'chart', netCls) +
            '</div>' +
            '<div class="card"><div class="card-head"><h3 class="card-title">الشحنات في الفترة</h3>' +
            '<span class="card-hint">' + U.nfmt(t.count) + ' شحنة</span></div>' +
            '<div class="tbl-wrap" style="max-height:400px"><table class="tbl"><thead><tr>' +
            '<th>التاريخ</th><th>البوليصة</th><th>العميل</th><th>المحافظة</th><th>الحالة</th>' +
            '<th>رسوم</th><th>تحصيل</th><th>الحالة المالية</th></tr></thead><tbody>' + rows + '</tbody>' +
            '</table></div>' +
            '<div class="stmt-totals"><span>الإجمالي — ' + U.nfmt(t.count) + ' شحنة</span>' +
            '<span>رسوم: <b>' + U.money(t.fees) + '</b></span>' +
            '<span>تحصيل: <b>' + U.money(t.collected) + '</b></span>' +
            '<span class="net">الصافي: <b>' + U.money(Math.abs(t.net)) + '</b></span></div></div>' +
            payoutBlock(data) +
            '<div class="stmt-note">الصافي = التحصيلات اللي الشركة حصّلتها لصالح التاجر ناقص رسوم الشحن ناقص الدفعات اللي اتدفعت له. ' +
            'رصيد الحساب من أول التعامل: <b>' + U.money(Math.abs(data.allTime.net)) + '</b> ' +
            (data.allTime.net >= 0 ? 'لصالح التاجر' : 'لصالح الشركة') + '.</div>';
        }

        async function load() {
          try {
            data = await S.statement({
              merchantId: sel ? sel.value : undefined,
              from: from.value,
              to: to.value
            });
            paint();
          } catch (e) {
            body.innerHTML = '<div class="empty" style="padding:40px;color:var(--red)">' + U.esc(e.message || 'تعذّر تحميل الكشف') + '</div>';
          }
        }

        root.querySelector('#stmtApply').addEventListener('click', load);
        root.querySelector('#stmtPrintBtn').addEventListener('click', () => window.print());
        if (sel) sel.addEventListener('change', () => { location.hash = '#/statement/' + sel.value; });
        load();
      }
    };
  }

  /* ==================== الفلوس والتحصيل (إدارة) ==================== */
  function payoutModal(m, reload) {
    const methods = ['نقدي', 'تحويل بنكي', 'محفظة إلكترونية', 'شيك'];
    const body = '<div style="font-size:12.5px;color:var(--muted);line-height:1.8;margin-bottom:10px">' +
      'دفعة لـ <b style="color:var(--fg)">' + U.esc(m.name) + '</b>. المستحق دلوقتي: <b style="color:var(--gold)">' +
      U.money(m.net) + '</b>.</div>' +
      '<div class="grid g-2" style="gap:10px">' +
      '<div><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">المبلغ</div>' +
      '<input class="inp" id="poAmount" type="number" min="1" step="1" style="width:100%"></div>' +
      '<div><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">التاريخ</div>' +
      '<input class="inp" id="poDate" type="date" value="' + today() + '" style="width:100%"></div></div>' +
      '<div style="margin-top:10px"><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">طريقة الدفع</div>' +
      '<select class="inp" id="poMethod" style="width:100%">' +
      methods.map((x) => '<option value="' + U.esc(x) + '">' + U.esc(x) + '</option>').join('') + '</select></div>' +
      '<div style="margin-top:10px"><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">ملاحظة (اختياري)</div>' +
      '<input class="inp" id="poNote" style="width:100%"></div>' +
      '<div id="poErr" style="display:none;color:#F87171;font-size:12px;margin-top:8px"></div>';

    U.modal('دفعة لتاجر — ' + m.name, body,
      '<button class="btn" id="poCancel">إلغاء</button><button class="btn btn-primary" id="poSave">تسجيل الدفعة</button>',
      (scrim, close) => {
        const err = scrim.querySelector('#poErr');
        const send = async (allowOver) => {
          const payload = {
            merchantId: m.id,
            amount: Number(scrim.querySelector('#poAmount').value) || 0,
            method: scrim.querySelector('#poMethod').value,
            date: scrim.querySelector('#poDate').value,
            note: scrim.querySelector('#poNote').value.trim()
          };
          if (allowOver) payload.allowOver = true;
          try {
            const r = await S.createPayout(payload);
            close();
            U.toast('تم تسجيل دفعة ' + U.money(r.payout.amount));
            reload();
          } catch (e) {
            err.style.display = 'block';
            if (e.code === 'EXCEEDS_BALANCE') {
              err.innerHTML = U.esc(e.message) +
                ' <button class="btn btn-sm" id="poOver" style="margin-inline-start:6px">ادفع زيادة رغم كده</button>';
              const b = err.querySelector('#poOver');
              if (b) b.addEventListener('click', () => send(true));
              return;
            }
            err.textContent = e.message || 'تعذّر تسجيل الدفعة';
          }
        };
        scrim.querySelector('#poCancel').addEventListener('click', close);
        scrim.querySelector('#poSave').addEventListener('click', () => send(false));
      });
  }

  function moneyScreen() {
    const html = '<div class="page-head"><div><h1 class="page-title">الفلوس والتحصيل</h1>' +
      '<div class="page-sub">النقد اللي مع المناديب، مستحقات التجار، وصافي اليوم</div></div>' +
      '<div class="actions"><input class="inp" type="date" id="moneyDate" value="' + today() + '" style="width:150px">' +
      '<button class="btn" id="moneyRefresh">' + U.icon('undo') + 'تحديث</button></div></div>' +
      '<div id="moneyBody"><div class="empty" style="padding:40px">بنجيب الأرقام…</div></div>';

    return {
      nav: 'money', crumb: 'الفلوس والتحصيل', html,
      bind(root) {
        const body = root.querySelector('#moneyBody');
        const date = root.querySelector('#moneyDate');
        let data = null;

        function paint() {
          const t = data.today;
          const totals = data.totals;

          const courierRows = data.couriers.map((c) =>
            '<tr data-c="' + c.id + '"><td><div class="person">' + U.av(c.name, c.photo, 30, 'courier:' + c.id) +
            '<div><div style="font-weight:700">' + U.esc(c.name) + '</div>' +
            '<div style="font-size:11px;color:var(--dim)">' + U.esc(c.zone || '') + '</div></div></div></td>' +
            '<td class="num">' + U.nfmt(c.heldCount) + '</td>' +
            '<td class="num" style="font-weight:800;color:' + (c.held ? 'var(--gold)' : 'var(--dim)') + '">' + U.money(c.held) + '</td>' +
            '<td>' + (c.reportedCount
              ? '<span class="pill postponed"><i></i>' + U.money(c.reported) + ' معلّق</span>'
              : '<span style="color:var(--dim)">—</span>') + '</td>' +
            '<td class="ta-end"><button class="btn btn-sm" data-handover="' + c.id + '"' +
            (c.held ? '' : ' disabled') + '>سلّم المبلغ</button></td></tr>').join('');

          const merchantRows = data.merchants.map((m) =>
            '<tr><td><div style="font-weight:700">' + U.esc(m.name) + '</div>' +
            '<div style="font-size:11px;color:var(--dim)">' + U.nfmt(m.shipments) + ' شحنة</div></td>' +
            '<td class="num">' + U.money(m.fees) + '</td>' +
            '<td class="num">' + U.money(m.collected) + '</td>' +
            '<td class="num" style="color:var(--muted)">' + U.money(m.paidOut || 0) + '</td>' +
            '<td class="num" style="font-weight:800;color:' + (m.net >= 0 ? 'var(--green)' : 'var(--red)') + '">' +
            U.money(Math.abs(m.net)) + '<small style="color:var(--dim);font-weight:600"> ' + (m.net >= 0 ? 'له' : 'عليه') + '</small></td>' +
            '<td class="ta-end" style="white-space:nowrap"><button class="btn btn-sm btn-primary" data-pay="' + U.esc(m.id) + '">دفعة</button> ' +
            '<a class="btn btn-sm" href="#/statement/' + m.id + '">كشف حساب</a></td></tr>').join('');

          const poRows = (data.payouts || []).length ? data.payouts.map((p) =>
            '<tr><td class="mono">' + U.ds(p.at) + '</td>' +
            '<td>' + U.esc(p.merchantName || p.merchantId) + '</td>' +
            '<td class="num" style="font-weight:700;color:' + (p.isReversal ? 'var(--red)' : 'var(--gold)') + '">' +
            (p.isReversal ? '−' : '') + U.money(p.amount) + '</td>' +
            '<td>' + U.esc(p.method) + '</td>' +
            '<td>' + U.esc(p.byName || '—') + '</td>' +
            '<td class="ta-end">' + (p.isReversal ? '<span class="pill returned"><i></i>عكسي</span>'
              : '<button class="btn btn-sm" data-rev="' + U.esc(p.id) + '">قيد عكسي</button>') + '</td></tr>').join('')
            : '<tr><td colspan="6" style="text-align:center;color:var(--dim);padding:22px">مفيش دفعات مسجّلة</td></tr>';

          const ho = data.handovers.length ? data.handovers.map((h) =>
            '<tr><td class="mono">' + U.dt(h.reportedAt) + '</td>' +
            '<td>' + (function () {
              const cc = S.courierById(h.courierId);
              return '<div class="person">' + U.av(h.courierName || h.courierId, cc ? cc.photo : null, 28, 'courier:' + h.courierId) +
                '<div style="font-weight:700">' + U.esc(h.courierName || h.courierId) + '</div></div>';
            })() + '</td>' +
            '<td class="num">' + U.money(h.amount) + '</td>' +
            '<td>' + (h.status === 'confirmed'
              ? '<span class="pill delivered"><i></i>متأكد</span>'
              : '<span class="pill postponed"><i></i>معلّق</span>') + '</td>' +
            '<td>' + U.esc(h.reportedByName || '—') + '</td>' +
            '<td class="ta-end">' + (h.status === 'confirmed' ? '<span style="color:var(--dim);font-size:11px">' +
              U.esc(h.confirmedByName || '') + '</span>'
              : '<button class="btn btn-sm btn-primary" data-confirm="' + h.id + '">تأكيد الاستلام</button>') + '</td></tr>').join('')
            : '<tr><td colspan="6" style="text-align:center;color:var(--dim);padding:22px">مفيش تسليمات لسه</td></tr>';

          body.innerHTML =
            '<div class="grid g-4" style="margin-bottom:12px">' +
            kpi('نقد مع المناديب', U.money(totals.held), U.nfmt(data.couriers.filter((c) => c.held > 0).length) + ' مندوب', 'money', 'accent') +
            kpi('مستحق للتجار', U.money(totals.merchantDues), totals.reported ? U.money(totals.reported) + ' تسليمات معلّقة' : 'مفيش تسليمات معلّقة', 'users') +
            kpi('تحصيلات اليوم', U.money(t.collected), U.nfmt(t.collectedCount) + ' شحنة محصّلة', 'check') +
            kpi('صافي اليوم', U.money(t.net), 'رسوم ' + U.nfmt(t.created) + ' شحنة − مرتجعات ' + U.nfmt(t.returnedCount), 'chart') +
            '</div>' +
            '<div class="grid g-2" style="margin-bottom:12px">' +
            '<div class="card"><div class="card-head"><h3 class="card-title">نقد مع المناديب</h3>' +
            '<span class="card-hint">المبالغ اللي اتحصّلت ولسه ما اتسلّمتش</span></div>' +
            '<div class="tbl-wrap" style="max-height:270px"><table class="tbl"><thead><tr>' +
            '<th>المندوب</th><th>شحنات</th><th>المبلغ</th><th>تسليم معلّق</th><th></th></tr></thead>' +
            '<tbody>' + courierRows + '</tbody></table></div></div>' +
            '<div class="card"><div class="card-head"><h3 class="card-title">مستحقات التجار</h3>' +
            '<span class="card-hint">تحصيلات ناقص رسوم</span></div>' +
            '<div class="tbl-wrap" style="max-height:270px"><table class="tbl"><thead><tr>' +
            '<th>التاجر</th><th>رسوم</th><th>محصّل</th><th>مدفوع</th><th>الصافي</th><th></th></tr></thead>' +
            '<tbody>' + merchantRows + '</tbody></table></div></div></div>' +
            '<div class="card"><div class="card-head"><h3 class="card-title">تسليمات النقدية</h3>' +
            '<span class="card-hint">المندوب بيسجّل، والإدارة بتأكّد</span></div>' +
            '<div class="tbl-wrap" style="max-height:210px"><table class="tbl"><thead><tr>' +
            '<th>الوقت</th><th>المندوب</th><th>المبلغ</th><th>الحالة</th><th>سجّلها</th><th></th></tr></thead>' +
            '<tbody>' + ho + '</tbody></table></div></div>' +
            '<div class="card" style="margin-top:12px"><div class="card-head"><h3 class="card-title">دفعات التجار</h3>' +
            '<span class="card-hint">كل دفعة بتتسجل مرة واحدة، والغلط بيتصلّح بقيد عكسي</span></div>' +
            '<div class="tbl-wrap" style="max-height:240px"><table class="tbl"><thead><tr>' +
            '<th>التاريخ</th><th>التاجر</th><th>المبلغ</th><th>طريقة الدفع</th><th>سجّلها</th><th></th></tr></thead>' +
            '<tbody>' + poRows + '</tbody></table></div></div>';

          body.querySelectorAll('[data-handover]').forEach((b) => b.addEventListener('click', async () => {
            const c = data.couriers.find((x) => x.id === b.dataset.handover);
            U.modal('تسليم نقدية — ' + U.esc(c.name),
              'هتسجّل استلام <b>' + U.money(c.held) + '</b> من ' + U.esc(c.name) + ' (' + U.nfmt(c.heldCount) + ' شحنة).<br>' +
              'بعد التأكيد رصيده يبقى صفر والشحنات تتعلّم إنها اتسلمت.',
              '<button class="btn" id="mc">إلغاء</button><button class="btn btn-primary" id="ok">تأكيد الاستلام</button>',
              (scrim, done) => {
                scrim.querySelector('#mc').addEventListener('click', done);
                scrim.querySelector('#ok').addEventListener('click', async () => {
                  done();
                  try {
                    await S.createHandover(c.id, 'استلام نقدية من الإدارة');
                    U.toast('تم تسجيل استلام ' + U.money(c.held));
                    load();
                  } catch (e) { U.toast(e.message || 'تعذّر تسجيل التسليم', 'warn'); }
                });
              });
          }));

          body.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => {
            const m = data.merchants.find((x) => x.id === b.dataset.pay);
            payoutModal(m, load);
          }));
          body.querySelectorAll('[data-rev]').forEach((b) => b.addEventListener('click', () => {
            const p = (data.payouts || []).find((x) => x.id === b.dataset.rev);
            U.modal('قيد عكسي',
              '<div style="font-size:12.5px;color:var(--muted);line-height:1.9">هيتسجل قيد عكسي بمبلغ <b style="color:var(--fg)">' +
              U.money(p.amount) + '</b> لـ <b style="color:var(--fg)">' + U.esc(p.merchantName || '') + '</b>، ' +
              'فالمستحق يرجع زي ما كان. الدفعة الأصلية مش بتتمسح — التاريخ بيفضل زي ما هو.</div>' +
              '<div style="margin-top:10px"><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">سبب الإلغاء</div>' +
              '<input class="inp" id="revNote" value="إلغاء دفعة بالخطأ" style="width:100%"></div>',
              '<button class="btn" id="rvCancel">إلغاء</button><button class="btn btn-primary" id="rvOk">تسجيل القيد العكسي</button>',
              (scrim, done) => {
                scrim.querySelector('#rvCancel').addEventListener('click', done);
                scrim.querySelector('#rvOk').addEventListener('click', async () => {
                  const note = scrim.querySelector('#revNote').value.trim();
                  done();
                  try {
                    await S.reversePayout(p.id, note);
                    U.toast('تم تسجيل القيد العكسي');
                    load();
                  } catch (e) { U.toast(e.message || 'تعذّر التسجيل', 'warn'); }
                });
              });
          }));
          body.querySelectorAll('[data-confirm]').forEach((b) => b.addEventListener('click', async () => {
            b.disabled = true;
            try {
              await S.confirmHandover(b.dataset.confirm);
              U.toast('تم تأكيد الاستلام');
              load();
            } catch (e) { b.disabled = false; U.toast(e.message || 'تعذّر التأكيد', 'warn'); }
          }));
        }

        async function load() {
          try {
            data = await S.moneySummary(date.value);
            paint();
          } catch (e) {
            body.innerHTML = '<div class="empty" style="padding:40px;color:var(--red)">' + U.esc(e.message || 'تعذّر تحميل الأرقام') + '</div>';
          }
        }

        root.querySelector('#moneyRefresh').addEventListener('click', load);
        date.addEventListener('change', load);
        load();
      }
    };
  }

  /* ==================== طلبات الاستلام (إدارة) ==================== */
  const PICKUP_LABEL = { requested: 'طلب جديد', scheduled: 'اتجدول', done: 'اتنفّذ', cancelled: 'ملغي' };
  const PICKUP_PILL = { requested: 'review', scheduled: 'transit', done: 'delivered', cancelled: 'returned' };

  function pickupsAdmin() {
    const html = '<div class="page-head"><div><h1 class="page-title">طلبات الاستلام</h1>' +
      '<div class="page-sub">طلبات التجار اللي عايزين مندوب ياخد الشحنات من عندهم</div></div>' +
      '<div class="actions"><button class="btn" id="pkRefresh">' + U.icon('undo') + 'تحديث</button></div></div>' +
      '<div id="pkBody"><div class="empty" style="padding:40px">بنجيب الطلبات…</div></div>';

    return {
      nav: 'pickups', crumb: 'طلبات الاستلام', html,
      bind(root) {
        const body = root.querySelector('#pkBody');
        let list = [];

        function paint() {
          if (!list.length) {
            body.innerHTML = '<div class="card"><div class="empty" style="padding:44px"><b>مفيش طلبات استلام</b>' +
              'لما تاجر يطلب استلام شحنات من عنده هتلاقيها هنا</div></div>';
            return;
          }
          const rows = list.map((p) =>
            '<tr><td class="mono">' + U.dt(p.createdAt) + '</td>' +
            '<td><div style="font-weight:700">' + U.esc(p.merchantName) + '</div>' +
            '<div style="font-size:11px;color:var(--dim)">' + U.esc(p.contactName || '') + ' · ' + U.esc(p.phone) + '</div></td>' +
            '<td>' + U.esc(p.governorate) + (p.area ? '، ' + U.esc(p.area) : '') +
            '<div style="font-size:11px;color:var(--dim)">' + U.esc(p.address) + '</div></td>' +
            '<td class="num">' + U.nfmt(p.pieces) + '</td>' +
            '<td>' + (p.preferredDate ? U.d(p.preferredDate + 'T00:00:00') : '—') + '</td>' +
            '<td><span class="pill ' + (PICKUP_PILL[p.status] || 'plain') + '"><i></i>' + (PICKUP_LABEL[p.status] || p.status) + '</span></td>' +
            '<td class="ta-end">' + (p.status === 'requested'
              ? '<button class="btn btn-sm" data-set="scheduled" data-id="' + p.id + '">جدولة</button> ' +
                '<button class="btn btn-sm" data-set="done" data-id="' + p.id + '">تم</button>'
              : (p.status === 'scheduled'
                ? '<button class="btn btn-sm btn-primary" data-set="done" data-id="' + p.id + '">تم الاستلام</button>'
                : '<span style="color:var(--dim);font-size:11px">' + (p.handledAt ? U.ds(p.handledAt) : '') + '</span>')) +
            '</td></tr>').join('');

          body.innerHTML = '<div class="card"><div class="card-head"><h3 class="card-title">الطلبات</h3>' +
            '<span class="card-hint">' + U.nfmt(list.filter((p) => p.status === 'requested').length) + ' جديد</span></div>' +
            '<div class="tbl-wrap" style="max-height:620px"><table class="tbl"><thead><tr>' +
            '<th>الوقت</th><th>التاجر</th><th>العنوان</th><th>قطع</th><th>مطلوب يوم</th><th>الحالة</th><th></th>' +
            '</tr></thead><tbody>' + rows + '</tbody></table></div></div>';

          body.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', async () => {
            b.disabled = true;
            try {
              await S.setPickupStatus(b.dataset.id, b.dataset.set);
              U.toast('تم تحديث الطلب');
              load();
            } catch (e) { b.disabled = false; U.toast(e.message || 'تعذّر التحديث', 'warn'); }
          }));
        }

        async function load() {
          try {
            list = await S.pickups();
            paint();
          } catch (e) {
            body.innerHTML = '<div class="empty" style="padding:40px;color:var(--red)">' + U.esc(e.message || 'تعذّر تحميل الطلبات') + '</div>';
          }
        }
        root.querySelector('#pkRefresh').addEventListener('click', load);
        load();
      }
    };
  }


  /* ---------- استلام النقدية من المناديب (المكتب: إدارة وموظفين) ---------- */
  function handoversScreen() {
    const html = '<div class="page-head"><div><h1 class="page-title">استلام النقدية</h1>' +
      '<div class="page-sub">المندوب بيسجّل إنه سلّم المبلغ، وأنت بتأكّد الاستلام — الرصيد بينزل بس بعد التأكيد</div></div>' +
      '<div class="actions"><button class="btn" id="hoRefresh">' + U.icon('undo') + 'تحديث</button></div></div>' +
      '<div id="hoBody"><div class="empty" style="padding:40px">بنجيب التسليمات…</div></div>';

    return {
      nav: 'handovers', crumb: 'استلام النقدية', html,
      bind(root) {
        const body = root.querySelector('#hoBody');
        async function load() {
          try {
            const rows = await S.handovers();
            if (!rows.length) {
              body.innerHTML = '<div class="card"><div class="card-body" style="text-align:center;color:var(--dim);padding:34px">' +
                'مفيش تسليمات لسه. المندوب بيسجّل التسليم من بوابة المندوب، وهتلاقيه هنا.</div></div>';
              return;
            }
            const trs = rows.map((h) =>
              '<tr><td class="mono">' + U.dt(h.reportedAt) + '</td>' +
              '<td style="font-weight:600">' + U.esc(h.courierName || h.courierId) + '</td>' +
              '<td class="num" style="font-weight:800;color:var(--gold)">' + U.money(h.amount) + '</td>' +
              '<td>' + (h.status === 'confirmed'
                ? '<span class="pill delivered"><i></i>متأكد</span>'
                : '<span class="pill postponed"><i></i>معلّق</span>') + '</td>' +
              '<td>' + U.esc(h.reportedByName || '—') + '</td>' +
              '<td class="td-muted" style="font-size:11.5px">' + (h.status === 'confirmed' ? U.esc(h.confirmedByName || '') : '') + '</td>' +
              '<td class="ta-end">' + (h.status === 'confirmed'
                ? '<span style="color:var(--dim);font-size:11px">تم</span>'
                : '<button class="btn btn-sm btn-primary" data-confirm="' + h.id + '">تأكيد الاستلام</button>') + '</td></tr>').join('');

            body.innerHTML = '<div class="card"><div class="card-head"><h3 class="card-title">تسليمات النقدية</h3>' +
              '<span class="spacer"></span><span class="pill plain">' + rows.length + ' تسليم</span></div>' +
              '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>الوقت</th><th>المندوب</th><th>المبلغ</th>' +
              '<th>الحالة</th><th>سجّلها</th><th>أكّدها</th><th></th></tr></thead><tbody>' + trs + '</tbody></table></div></div>';

            body.querySelectorAll('[data-confirm]').forEach((b) => b.addEventListener('click', async () => {
              b.disabled = true;
              try {
                await S.confirmHandover(b.dataset.confirm);
                U.toast('تم تأكيد استلام النقدية');
                load();
              } catch (e) {
                b.disabled = false;
                U.toast(e.message || 'تعذّر التأكيد', 'warn');
              }
            }));
          } catch (e) {
            body.innerHTML = '<div class="card"><div class="card-body" style="color:var(--red)">' +
              U.esc(e.message || 'تعذّر التحميل') + '</div></div>';
          }
        }
        load();
        const rb = root.querySelector('#hoRefresh');
        if (rb) rb.addEventListener('click', load);
      }
    };
  }

  window.MS_MONEY = { statement, moneyScreen, pickupsAdmin, handoversScreen, kpi, PICKUP_LABEL, PICKUP_PILL };
})();

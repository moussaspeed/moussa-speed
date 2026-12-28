/* شاشات الإدارة */
(function () {
  'use strict';
  const S = window.MS_STORE;
  const U = window.MS;
  const ST = S.STATUS;

  const pill = (st) => '<span class="pill ' + st + '"><i></i>' + ST[st].label + '</span>';
  const place = (s) => (s.area && s.area !== s.governorate ? s.governorate + '، ' + s.area : s.governorate);

  function payLabel(s) {
    return s.payment === 'prepaid'
      ? '<span class="pill plain">مدفوع مقدم</span>'
      : '<span class="num">' + U.money(s.cod) + '</span>';
  }

  function statCounts(list) {
    const c = { review: 0, ready: 0, transit: 0, delivered: 0, postponed: 0, returned: 0 };
    list.forEach((s) => { c[s.status] = (c[s.status] || 0) + 1; });
    return c;
  }

  function lastEvent(s, st) {
    for (let i = s.history.length - 1; i >= 0; i--) if (s.history[i].status === st) return s.history[i];
    return null;
  }

  /* ---------- رسم بياني ---------- */
  function lineChart(days, width, height) {
    const db = S.get();
    const now = new Date();
    const labels = [];
    const created = [];
    const delivered = [];
    for (let i = days - 1; i >= 0; i--) {
      const dt = new Date(now); dt.setDate(now.getDate() - i);
      const k = U.dayKey(dt);
      labels.push(dt);
      created.push(db.shipments.filter((s) => U.dayKey(s.createdAt) === k).length);
      delivered.push(db.shipments.filter((s) => {
        const ev = lastEvent(s, 'delivered');
        return ev && U.dayKey(ev.at) === k;
      }).length);
    }
    const max = Math.max(4, ...created, ...delivered);
    const padR = 8, padL = 34, padT = 12, padB = 26;
    const w = width - padL - padR, h = height - padT - padB;
    const stepX = days > 1 ? w / (days - 1) : w;
    const px = (i) => padL + i * stepX;
    const py = (v) => padT + h - (v / max) * h;

    const path = (arr) => arr.map((v, i) => (i ? 'L' : 'M') + px(i).toFixed(1) + ' ' + py(v).toFixed(1)).join(' ');
    const area = path(created) + ' L' + px(days - 1).toFixed(1) + ' ' + (padT + h) + ' L' + padL + ' ' + (padT + h) + ' Z';

    let grid = '';
    for (let i = 0; i <= 4; i++) {
      const v = Math.round((max / 4) * i);
      const y = py(v);
      grid += '<line x1="' + padL + '" y1="' + y + '" x2="' + (width - padR) + '" y2="' + y + '" stroke="#1C2026" stroke-width="1"/>' +
        '<text x="' + (padL - 8) + '" y="' + (y + 4) + '" fill="#5E656E" font-size="10" text-anchor="end">' + v + '</text>';
    }
    let xlab = '';
    labels.forEach((dt, i) => {
      if (days > 10 && i % 2 !== 0 && i !== days - 1) return;
      xlab += '<text x="' + px(i) + '" y="' + (height - 8) + '" fill="#5E656E" font-size="10" text-anchor="middle">' +
        new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }).format(dt) + '</text>';
    });
    const dots = (arr, color) => arr.map((v, i) => (i === arr.length - 1
      ? '<circle cx="' + px(i) + '" cy="' + py(v) + '" r="3.5" fill="' + color + '" stroke="#0A0B0D" stroke-width="2"/>' : '')).join('');

    return '<svg viewBox="0 0 ' + width + ' ' + height + '" width="100%" height="' + height + '" style="display:block">' +
      '<defs><linearGradient id="gArea" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#E1251B" stop-opacity=".28"/><stop offset="100%" stop-color="#E1251B" stop-opacity="0"/></linearGradient></defs>' +
      grid + '<path d="' + area + '" fill="url(#gArea)"/>' +
      '<path d="' + path(delivered) + '" fill="none" stroke="#3FBE7D" stroke-width="2" stroke-linejoin="round" stroke-dasharray="4 3" opacity=".85"/>' +
      '<path d="' + path(created) + '" fill="none" stroke="#E1251B" stroke-width="2.4" stroke-linejoin="round"/>' +
      dots(created, '#E1251B') + dots(delivered, '#3FBE7D') + xlab + '</svg>';
  }

  function donut(counts, total) {
    const colors = {
      review: '#93A1B0', ready: '#4C9AFF', transit: '#E9B44C',
      delivered: '#3FBE7D', postponed: '#EE8A50', returned: '#A93A30'
    };
    const R = 52, C = 2 * Math.PI * R;
    let off = 0;
    let segs = '';
    S.STATUS_ORDER.forEach((k) => {
      const v = counts[k] || 0;
      if (!v) return;
      const len = (v / total) * C;
      segs += '<circle cx="70" cy="70" r="' + R + '" fill="none" stroke="' + colors[k] + '" stroke-width="14" ' +
        'stroke-dasharray="' + Math.max(len - 2, 0).toFixed(1) + ' ' + C.toFixed(1) + '" ' +
        'stroke-dashoffset="' + (-off).toFixed(1) + '" transform="rotate(-90 70 70)" stroke-linecap="butt"/>';
      off += len;
    });
    return '<div class="donut"><svg width="140" height="140" viewBox="0 0 140 140">' +
      '<circle cx="70" cy="70" r="' + R + '" fill="none" stroke="#1A1E23" stroke-width="14"/>' + segs + '</svg>' +
      '<div class="donut-center"><div><b>' + U.nfmt(total) + '</b><span>إجمالي الشحنات</span></div></div></div>';
  }

  /* ---------- لوحة التحكم ---------- */
  function dashboard() {
    const db = S.get();
    const all = db.shipments;
    const c = statCounts(all);
    const active = all.filter((s) => s.status !== 'delivered' && s.status !== 'returned');
    const today = U.dayKey(new Date());
    const yest = U.dayKey(new Date(Date.now() - 864e5));

    const createdToday = all.filter((s) => U.dayKey(s.createdAt) === today).length;
    const createdYest = all.filter((s) => U.dayKey(s.createdAt) === yest).length;
    const delToday = all.filter((s) => { const e = lastEvent(s, 'delivered'); return e && U.dayKey(e.at) === today; });
    const delYest = all.filter((s) => { const e = lastEvent(s, 'delivered'); return e && U.dayKey(e.at) === yest; });
    const cashToday = delToday.reduce((a, s) => a + (s.codCollected ? s.cod : 0), 0);
    const cashYest = delYest.reduce((a, s) => a + (s.codCollected ? s.cod : 0), 0);

    const delta = (now, prev, moneyMode) => {
      if (!prev && !now) return '<span class="delta">بدون تغيير</span>';
      const diff = now - prev;
      const pct = prev ? Math.round((diff / prev) * 100) : 100;
      if (diff === 0) return '<span class="delta">بدون تغيير عن أمس</span>';
      const cls = diff > 0 ? 'up' : 'down';
      return '<span class="delta ' + cls + '">' + U.icon(diff > 0 ? 'up' : 'down') +
        Math.abs(pct) + '%</span><span>عن أمس</span>';
    };

    const kpis = [
      { cls: 'accent', ic: 'box', label: 'شحنات نشطة', value: U.nfmt(active.length), foot: '<span>من إجمالي ' + U.nfmt(all.length) + ' شحنة في النظام</span>' },
      { cls: '', ic: 'clock', label: 'قيد المراجعة', value: U.nfmt(c.review), foot: '<span>محتاجة تأكيد قبل التسليم للمندوب</span>' },
      { cls: '', ic: 'check', label: 'تم التسليم اليوم', value: U.nfmt(delToday.length), foot: delta(delToday.length, delYest.length) },
      { cls: '', ic: 'money', label: 'تحصيل اليوم', value: U.money(cashToday), foot: delta(cashToday, cashYest) }
    ].filter((k) => !(S.me().role === 'employee' && k.label === 'تحصيل اليوم')).map((k) => '<div class="card kpi ' + k.cls + '"><div class="kpi-top"><span class="kpi-ic">' + U.icon(k.ic) +
      '</span>' + k.label + '</div><div class="kpi-value">' + k.value + '</div>' +
      '<div class="kpi-foot">' + k.foot + '</div></div>').join('');

    const legend = S.STATUS_ORDER.map((k) => {
      const v = c[k] || 0;
      const color = { review: '#93A1B0', ready: '#4C9AFF', transit: '#E9B44C', delivered: '#3FBE7D', postponed: '#EE8A50', returned: '#A93A30' }[k];
      return '<div class="legend-row"><i style="background:' + color + '"></i><span class="nm">' + ST[k].label +
        '</span><span class="vl">' + U.nfmt(v) + '</span><span class="pc">' + (all.length ? Math.round((v / all.length) * 100) + '%' : '—') + '</span></div>';
    }).join('');

    const latest = all.slice(0, 5).map((s) => {
      const m = S.merchantById(s.merchantId);
      const cr = S.courierById(s.courierId);
      return '<tr data-id="' + s.id + '"><td class="td-track mono">' + s.id + '</td>' +
        '<td class="td-muted">' + U.esc(m ? m.name : '—') + '</td>' +
        '<td><div class="cell-2">' + U.esc(s.customerName) + '<small>' + U.esc(s.area || s.governorate) + '</small></div></td>' +
        '<td>' + pill(s.status) + '</td>' +
        '<td class="num' + (s.payment === 'prepaid' ? ' muted' : '') + '">' + (s.payment === 'prepaid' ? 'مدفوع مقدم' : U.money(s.cod)) + '</td>' +
        '<td class="td-muted">' + U.ds(s.createdAt) + '</td></tr>';
    }).join('');

    const perf = db.couriers.map((cr) => {
      const list = all.filter((s) => s.courierId === cr.id);
      const done = list.filter((s) => s.status === 'delivered').length;
      const open = list.filter((s) => ['ready', 'transit', 'postponed'].includes(s.status)).length;
      const rate = list.length ? Math.round((done / list.length) * 100) : 0;
      return { cr, list, done, open, rate };
    }).sort((a, b) => b.done - a.done).slice(0, 4);

    const perfHtml = perf.map((p) => '<div class="crow">' +
      '<div class="avatar">' + U.esc(p.cr.name.split(' ')[0].slice(0, 2)) + '</div>' +
      '<div style="flex:1;min-width:0"><div class="person"><div><div class="nm">' + U.esc(p.cr.name) +
      '</div><div class="sb">' + U.esc(p.cr.zone) + '</div></div></div>' +
      '<div class="bar"><span style="width:' + p.rate + '%"></span></div></div>' +
      '<div class="stat"><b>' + p.done + '</b><span>من ' + p.list.length + '</span></div></div>').join('');

    const html = '<div class="page-head"><div><h1 class="page-title">لوحة التحكم</h1>' +
      '<div class="page-sub">' + new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()) +
      ' — نظرة سريعة على حركة الشحنات النهاردة</div></div>' +
      '<div class="actions"><a class="btn" href="#/shipments">' + U.icon('box') + 'كل الشحنات</a>' +
      '<a class="btn btn-primary" href="#/new">' + U.icon('plus') + 'شحنة جديدة</a></div></div>' +
      '<div class="grid g-4" style="margin-bottom:14px">' + kpis + '</div>' +
      '<div class="grid g-8-4" style="margin-bottom:14px">' +
        '<div class="card"><div class="card-head"><div><h3 class="card-title">حركة الشحنات</h3>' +
        '<div class="card-sub">عدد الشحنات الجديدة مقابل اللي تم تسليمها</div></div>' +
        '<div class="spacer"></div><div class="chart-legend"><span><i style="background:#E1251B"></i>شحنات جديدة</span>' +
        '<span><i style="background:#3FBE7D"></i>تم التسليم</span></div>' +
        '<div class="seg" id="chartSeg" style="margin-inline-start:12px"><button data-d="7">7 أيام</button>' +
        '<button data-d="14" class="on">14 يوم</button><button data-d="30">30 يوم</button></div></div>' +
        '<div class="card-body chart-box" id="chartHost">' + lineChart(U.ui.chartDays || 14, 760, 178) + '</div></div>' +
        '<div class="card"><div class="card-head"><h3 class="card-title">توزيع الحالات</h3></div>' +
        '<div class="card-body"><div class="donut-wrap">' + donut(c, all.length) + '<div class="legend-list">' + legend + '</div></div></div></div>' +
      '</div>' +
      '<div class="grid g-8-4">' +
        '<div class="card"><div class="card-head"><div><h3 class="card-title">أحدث الشحنات</h3>' +
        '<div class="card-sub">آخر 5 شحنات دخلت النظام</div></div><div class="spacer"></div>' +
        '<a class="btn btn-sm btn-ghost" href="#/shipments">عرض الكل ' + U.icon('chev') + '</a></div>' +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>رقم البوليصة</th><th>التاجر</th><th>العميل</th>' +
        '<th>الحالة</th><th>التحصيل</th><th>التاريخ</th></tr></thead><tbody>' + latest + '</tbody></table></div></div>' +
        '<div class="card"><div class="card-head"><h3 class="card-title">أداء المناديب</h3></div>' + perfHtml + '</div>' +
      '</div>';

    return {
      nav: 'dashboard', crumb: 'لوحة التحكم', html: html,
      bind(root) {
        root.querySelectorAll('tbody tr[data-id]').forEach((tr) => {
          tr.addEventListener('click', () => { location.hash = '#/shipments/' + tr.dataset.id; });
        });
        root.querySelectorAll('#chartSeg button').forEach((b) => {
          b.addEventListener('click', () => {
            U.ui.chartDays = Number(b.dataset.d);
            root.querySelectorAll('#chartSeg button').forEach((x) => x.classList.toggle('on', x === b));
            root.querySelector('#chartHost').innerHTML = lineChart(U.ui.chartDays, 760, 178);
          });
        });
      }
    };
  }

  /* ---------- قائمة الشحنات ---------- */
  function filtered() {
    const db = S.get();
    const f = U.ui.filters || {};
    const q = (U.ui.q || '').trim().toLowerCase();
    return db.shipments.filter((s) => {
      if (f.status && s.status !== f.status) return false;
      if (f.merchant && s.merchantId !== f.merchant) return false;
      if (f.courier && s.courierId !== f.courier) return false;
      if (f.gov && s.governorate !== f.gov) return false;
      if (f.from && U.dayKey(s.createdAt) < f.from) return false;
      if (f.to && U.dayKey(s.createdAt) > f.to) return false;
      if (q) {
        const m = S.merchantById(s.merchantId);
        const hay = [s.id, s.customerName, s.phone, s.area, s.governorate, m ? m.name : ''].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function shipmentsTable() {
    const db = S.get();
    const list = filtered();
    const per = U.ui.perPage;
    const pages = Math.max(1, Math.ceil(list.length / per));
    if (U.ui.page > pages) U.ui.page = pages;
    const start = (U.ui.page - 1) * per;
    const slice = list.slice(start, start + per);

    const rows = slice.map((s) => {
      const m = S.merchantById(s.merchantId);
      const cr = S.courierById(s.courierId);
      const sel = U.ui.selected.has(s.id);
      return '<tr data-id="' + s.id + '" class="' + (sel ? 'is-sel' : '') + '">' +
        '<td><input type="checkbox" class="check rowchk" data-id="' + s.id + '"' + (sel ? ' checked' : '') + '></td>' +
        '<td class="td-track mono">' + s.id + '</td>' +
        '<td class="td-muted">' + U.esc(m ? m.name : '—') + '</td>' +
        '<td><div class="cell-2">' + U.esc(s.customerName) + '<small>' + U.esc(s.phone) + '</small></div></td>' +
        '<td><div class="cell-2">' + U.esc(s.governorate) + '<small>' + U.esc(s.area) + '</small></div></td>' +
        '<td>' + (cr ? '<div class="person"><div class="avatar" style="width:24px;height:24px;border-radius:7px;font-size:10px">' +
          U.esc(cr.name.split(' ')[0].slice(0, 1)) + '</div><span class="nm">' + U.esc(cr.name) + '</span></div>'
          : '<span class="td-muted">غير معيّن</span>') + '</td>' +
        '<td class="num' + (s.payment === 'prepaid' ? ' muted' : '') + '">' + (s.payment === 'prepaid' ? 'مدفوع مقدم' : U.money(s.cod)) + '</td>' +
        '<td class="num muted">' + U.money(s.fee) + '</td>' +
        '<td>' + pill(s.status) + '</td>' +
        '<td class="td-muted" style="white-space:nowrap">' + U.ds(s.createdAt) + '</td></tr>';
    }).join('');

    const body = slice.length ? rows
      : '<tr><td colspan="10"><div class="empty"><b>مفيش شحنات مطابقة</b>جرّب تغيّر الفلاتر أو كلمة البحث</div></td></tr>';

    let pager = '';
    for (let p = 1; p <= pages; p++) {
      if (pages > 7 && p > 2 && p < pages - 1 && Math.abs(p - U.ui.page) > 1) {
        if (p === 3) pager += '<span style="color:#4A5058;padding:0 2px">…</span>';
        continue;
      }
      pager += '<button class="pg' + (p === U.ui.page ? ' active' : '') + '" data-p="' + p + '">' + p + '</button>';
    }

    return '<div class="tbl-wrap"><table class="tbl"><thead><tr>' +
      '<th style="width:34px"><input type="checkbox" class="check" id="chkAll"' + (slice.length && slice.every((s) => U.ui.selected.has(s.id)) ? ' checked' : '') + '></th>' +
      '<th>رقم البوليصة</th><th>التاجر</th><th>العميل</th><th>المحافظة</th><th>المندوب</th>' +
      '<th>مبلغ التحصيل</th><th>سعر الشحن</th><th>الحالة</th><th>التاريخ</th></tr></thead>' +
      '<tbody>' + body + '</tbody></table></div>' +
      '<div class="tbl-foot"><span>عرض ' + (list.length ? start + 1 : 0) + '–' + Math.min(start + per, list.length) +
      ' من ' + U.nfmt(list.length) + ' شحنة</span>' +
      '<div class="pager"><button class="pg" data-p="prev"' + (U.ui.page === 1 ? ' disabled' : '') + '>›</button>' +
      pager + '<button class="pg" data-p="next"' + (U.ui.page === pages ? ' disabled' : '') + '>‹</button></div></div>';
  }

  function bulkBar() {
    const n = U.ui.selected.size;
    if (!n) return '';
    return '<div class="bulkbar"><span>تم تحديد ' + U.cnt(n, 'شحنة واحدة', 'شحنتين', 'شحنات', 'شحنة') + '</span>' +
      '<span class="spacer"></span><select class="sel" id="bulkStatus">' +
      S.STATUS_ORDER.map((k) => '<option value="' + k + '">تغيير إلى: ' + ST[k].label + '</option>').join('') +
      '</select><button class="btn btn-sm btn-primary" id="bulkApply">تطبيق</button>' +
      '<button class="btn btn-sm btn-ghost" id="bulkClear">إلغاء التحديد</button></div>';
  }

  function shipments() {
    const db = S.get();
    const f = U.ui.filters || {};
    const total = db.shipments.length;
    const list = filtered();

    const opt = (arr, cur, val, lbl) => '<option value="">' + lbl + '</option>' + arr.map((x) =>
      '<option value="' + val(x) + '"' + (cur === val(x) ? ' selected' : '') + '>' + U.esc(lbl === 'كل التجار' ? x.name : (x.name || x)) + '</option>').join('');

    const html = '<div class="page-head"><div><h1 class="page-title">الشحنات</h1>' +
      '<div class="page-sub">' + U.nfmt(total) + ' شحنة في النظام — ' + U.nfmt(list.length) + ' مطابقة للفلاتر الحالية</div></div>' +
      '<div class="actions"><button class="btn" id="exportCsv">' + U.icon('download') + 'تصدير Excel</button>' +
      '<a class="btn btn-primary" href="#/new">' + U.icon('plus') + 'شحنة جديدة</a></div></div>' +
      '<div class="card"><div class="filters">' +
      '<div class="search">' + U.icon('search') + '<input id="fq" placeholder="ابحث برقم البوليصة أو اسم العميل أو التليفون" value="' + U.esc(U.ui.q || '') + '"></div>' +
      '<select class="sel" id="fstatus"><option value="">كل الحالات</option>' +
      S.STATUS_ORDER.map((k) => '<option value="' + k + '"' + (f.status === k ? ' selected' : '') + '>' + ST[k].label + '</option>').join('') + '</select>' +
      '<select class="sel" id="fmerchant"><option value="">كل التجار</option>' +
      db.merchants.map((m) => '<option value="' + m.id + '"' + (f.merchant === m.id ? ' selected' : '') + '>' + U.esc(m.name) + '</option>').join('') + '</select>' +
      '<select class="sel" id="fcourier"><option value="">كل المناديب</option>' +
      db.couriers.map((c) => '<option value="' + c.id + '"' + (f.courier === c.id ? ' selected' : '') + '>' + U.esc(c.name) + '</option>').join('') + '</select>' +
      '<select class="sel" id="fgov"><option value="">كل المحافظات</option>' +
      db.governorates.map((g) => '<option value="' + U.esc(g.name) + '"' + (f.gov === g.name ? ' selected' : '') + '>' + U.esc(g.name) + '</option>').join('') + '</select>' +
      '<select class="sel" id="fperiod"><option value="">كل الفترات</option>' +
      [['today', 'اليوم'], ['yesterday', 'أمس'], ['7', 'آخر 7 أيام'], ['30', 'آخر 30 يوم']].map(([v, l]) =>
        '<option value="' + v + '"' + (f.period === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' +
      '<button class="btn btn-sm btn-ghost" id="fclear">مسح</button></div>' +
      '<div id="bulkHost">' + bulkBar() + '</div><div id="tblHost">' + shipmentsTable() + '</div></div>';

    return {
      nav: 'shipments', crumb: 'الشحنات', html,
      bind(root) {
        const paint = () => {
          root.querySelector('#tblHost').innerHTML = shipmentsTable();
          root.querySelector('#bulkHost').innerHTML = bulkBar();
          bindTable();
        };
        const bindTable = () => {
          root.querySelectorAll('tbody tr[data-id]').forEach((tr) => {
            tr.addEventListener('click', (e) => {
              if (e.target.classList.contains('rowchk')) return;
              location.hash = '#/shipments/' + tr.dataset.id;
            });
          });
          root.querySelectorAll('.rowchk').forEach((cb) => {
            cb.addEventListener('change', () => {
              if (cb.checked) U.ui.selected.add(cb.dataset.id); else U.ui.selected.delete(cb.dataset.id);
              paint();
            });
          });
          const all = root.querySelector('#chkAll');
          if (all) all.addEventListener('change', () => {
            const list = filtered();
            const per = U.ui.perPage;
            const slice = list.slice((U.ui.page - 1) * per, (U.ui.page - 1) * per + per);
            slice.forEach((s) => all.checked ? U.ui.selected.add(s.id) : U.ui.selected.delete(s.id));
            paint();
          });
          root.querySelectorAll('.pg').forEach((b) => {
            b.addEventListener('click', () => {
              const p = b.dataset.p;
              const pages = Math.max(1, Math.ceil(filtered().length / U.ui.perPage));
              if (p === 'prev') U.ui.page = Math.max(1, U.ui.page - 1);
              else if (p === 'next') U.ui.page = Math.min(pages, U.ui.page + 1);
              else U.ui.page = Number(p);
              paint();
            });
          });
          const apply = root.querySelector('#bulkApply');
          if (apply) apply.addEventListener('click', async () => {
            const st = root.querySelector('#bulkStatus').value;
            const ids = Array.from(U.ui.selected);
            if (!ids.length) { U.toast('اختار شحنة واحدة على الأقل', 'warn'); return; }
            apply.disabled = true;
            try {
              await S.bulkStatus(ids, st);
              U.ui.selected.clear();
              U.toast('تم تغيير حالة ' + ids.length + ' شحنة إلى ' + ST[st].label);
              paint();
            } catch (e) {
              U.toast(e.message || 'تعذّر تغيير الحالة', 'warn');
            } finally { apply.disabled = false; }
          });
          const clr = root.querySelector('#bulkClear');
          if (clr) clr.addEventListener('click', () => { U.ui.selected.clear(); paint(); });
        };

        const onFilter = () => {
          const per = root.querySelector('#fperiod').value;
          const day = 864e5;
          const iso = (t) => U.dayKey(t);
          let from = '', to = '';
          if (per === 'today') { from = iso(Date.now()); to = from; }
          else if (per === 'yesterday') { from = iso(Date.now() - day); to = from; }
          else if (per === '7') { from = iso(Date.now() - 6 * day); }
          else if (per === '30') { from = iso(Date.now() - 29 * day); }
          U.ui.filters = {
            status: root.querySelector('#fstatus').value,
            merchant: root.querySelector('#fmerchant').value,
            courier: root.querySelector('#fcourier').value,
            gov: root.querySelector('#fgov').value,
            period: per, from: from, to: to
          };
          U.ui.page = 1;
          paint();
          const sub = root.querySelector('.page-sub');
          sub.textContent = U.nfmt(S.get().shipments.length) + ' شحنة في النظام — ' + U.nfmt(filtered().length) + ' مطابقة للفلاتر الحالية';
        };
        ['fstatus', 'fmerchant', 'fcourier', 'fgov', 'fperiod'].forEach((id) => {
          root.querySelector('#' + id).addEventListener('change', onFilter);
        });
        let timer;
        root.querySelector('#fq').addEventListener('input', (e) => {
          clearTimeout(timer);
          const v = e.target.value;
          timer = setTimeout(() => { U.ui.q = v; U.ui.page = 1; paint(); }, 160);
        });
        root.querySelector('#fclear').addEventListener('click', () => {
          U.ui.filters = {}; U.ui.q = ''; U.ui.page = 1; U.ui.selected.clear();
          window.MS.render();
        });
        root.querySelector('#exportCsv').addEventListener('click', () => {
          const rows = [['رقم البوليصة', 'التاجر', 'العميل', 'التليفون', 'المحافظة', 'المنطقة', 'المندوب', 'التحصيل', 'الشحن', 'الحالة', 'التاريخ']];
          filtered().forEach((s) => {
            const m = S.merchantById(s.merchantId); const c = S.courierById(s.courierId);
            rows.push([s.id, m ? m.name : '', s.customerName, s.phone, s.governorate, s.area,
              c ? c.name : '', s.payment === 'prepaid' ? 'مدفوع مقدم' : s.cod, s.fee, ST[s.status].label, U.d(s.createdAt)]);
          });
          const csv = '\ufeff' + rows.map((r) => r.map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\n');
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
          a.download = 'moussa-speed-shipments.csv';
          a.click();
          U.toast('تم تصدير ' + filtered().length + ' شحنة');
        });
        bindTable();
      }
    };
  }

  /* ---------- تفاصيل الشحنة ---------- */
  function shipmentDetail(id) {
    const db = S.get();
    const s = db.shipments.find((x) => x.id === id);
    if (!s) {
      return { nav: 'shipments', crumb: 'الشحنة', html: '<div class="empty"><b>الشحنة غير موجودة</b>رقم البوليصة ' + U.esc(id) + '</div>', bind() {} };
    }
    const m = S.merchantById(s.merchantId);
    const c = S.courierById(s.courierId);

    const kv = [
      ['العميل', U.esc(s.customerName)],
      ['التليفون', '<span class="mono" style="direction:ltr;display:inline-block">' + U.esc(s.phone) + '</span>'],
      ['المحافظة', U.esc(s.governorate)],
      ['المنطقة', U.esc(s.area && s.area !== s.governorate ? s.area : '—')],
      ['العنوان', U.esc(s.address)],
      ['المحتوى', U.esc(s.item || '—')],
      ['عدد القطع', U.nfmt(s.pieces)],
      ['الوزن', s.weight + ' كجم'],
      ['طريقة الدفع', s.payment === 'prepaid' ? 'مدفوع مقدم' : 'الدفع عند الاستلام'],
      ['مصدر الشحنة', s.companyId ? 'شركة متعاقدة — ' + U.esc(s.companyName || s.companyId) + (s.companyOrderRef ? ' · أوردر ' + U.esc(s.companyOrderRef) : '') : (m ? 'تاجر' : '—')],
      ['تاريخ الإنشاء', U.dt(s.createdAt)]
    ].map(([k, v]) => '<div><div class="k">' + k + '</div><div class="v">' + v + '</div></div>').join('');

    const tl = s.history.slice().reverse().map((h, i) => {
      const isLast = i === 0;
      return '<div class="tl-item' + (isLast ? ' on' : '') + '"><span class="tl-dot"></span>' +
        '<div class="tl-t">' + pill(h.status) + '<span class="tl-m">' + U.dt(h.at) + ' · ' + U.esc(h.by || 'النظام') + '</span></div>' +
        '<div class="tl-n">' + U.esc(h.note || ST[h.status].label) + '</div></div>';
    }).join('');

    const money = '<div class="money-row"><span class="k">' + (s.payment === 'prepaid' ? 'قيمة الطلب (مدفوع مقدم)' : 'المبلغ المطلوب تحصيله') +
      '</span><span class="v">' + (s.payment === 'prepaid' ? '—' : U.money(s.cod)) + '</span></div>' +
      '<div class="money-row"><span class="k">سعر الشحن</span><span class="v">' + U.money(s.fee) + '</span></div>' +
      '<div class="money-row"><span class="k">حالة التحصيل</span><span class="v">' +
      (s.payment === 'prepaid' ? '<span class="pill plain">مدفوع مقدم</span>' :
        (s.codCollected ? '<span class="pill delivered"><i></i>تم التحصيل</span>' : '<span class="pill postponed"><i></i>لم يُحصّل</span>')) +
      '</span></div>' +
      '<div class="money-total"><span class="k">إجمالي الشحنة</span><span class="v">' +
      U.money((s.payment === 'prepaid' ? 0 : s.cod) + s.fee) + '</span></div>';

    const courierCard = c ? '<div class="card"><div class="card-head"><h3 class="card-title">المندوب</h3></div>' +
      '<div class="card-body"><div class="person">' + U.av(c.name, c.photo, 40, 'courier:' + c.id) +
      '<div><div class="nm" style="font-size:13.5px">' + U.esc(c.name) +
      '</div><div class="sb">' + U.esc(c.zone) + '</div></div></div>' +
      '<div class="money-row" style="margin-top:8px"><span class="k">التليفون</span>' +
      '<span class="v mono" style="direction:ltr">' + U.esc(c.phone) + '</span></div>' +
      '<div class="money-row"><span class="k">شحنات معاه حاليًا</span><span class="v">' +
      db.shipments.filter((x) => x.courierId === c.id && ['ready', 'transit', 'postponed'].includes(x.status)).length + '</span></div>' +
      '<button class="btn btn-block" style="margin-top:10px" id="assignCourier">' + U.icon('users') + 'تغيير المندوب</button></div></div>'
      : '<div class="card"><div class="card-head"><h3 class="card-title">المندوب</h3></div><div class="card-body">' +
      '<div style="font-size:12.5px;color:var(--muted);margin-bottom:10px">الشحنة لسه مش متعيّنة لمندوب.</div>' +
      '<button class="btn btn-primary btn-block" id="assignCourier">' + U.icon('users') + 'تعيين مندوب</button></div></div>';

    const merchantCard = '<div class="card"><div class="card-head"><h3 class="card-title">التاجر</h3></div>' +
      '<div class="card-body"><div class="person">' + U.av(m ? m.name : '؟', m ? m.photo : null, 40, m ? 'merchant:' + m.id : null) +
      '<div><div class="nm" style="font-size:13.5px">' +
      U.esc(m ? m.name : '—') + '</div><div class="sb">' + U.esc(m ? m.city : '') + '</div></div></div>' +
      '<div class="money-row" style="margin-top:8px"><span class="k">التليفون</span>' +
      '<span class="v mono" style="direction:ltr">' + U.esc(m ? m.phone : '—') + '</span></div>' +
      '<div class="money-row"><span class="k">شحنات التاجر</span><span class="v">' +
      db.shipments.filter((x) => x.merchantId === s.merchantId).length + '</span></div></div></div>';

    const companyCard = s.companyId
      ? '<div class="card"><div class="card-head"><h3 class="card-title">الشركة المتعاقدة</h3></div>' +
        '<div class="card-body"><div class="person">' + U.av(s.companyName || '؟', null, 40, 'company:' + s.companyId) +
        '<div><div class="nm" style="font-size:13.5px">' + U.esc(s.companyName || s.companyId) + '</div>' +
        '<div class="sb">شحنة شركة — مش تاجر</div></div></div>' +
        (s.companyOrderRef ? '<div class="money-row" style="margin-top:8px"><span class="k">رقم الأوردر</span>' +
          '<span class="v mono" dir="ltr">' + U.esc(s.companyOrderRef) + '</span></div>' : '') +
        '<div class="money-row"><span class="k">سعر الشحن (اتفاق الشركة)</span><span class="v">' + U.money(s.fee) + '</span></div>' +
        '</div></div>'
      : '';

    const html = '<div class="crumbs" style="margin-bottom:10px"><a href="#/shipments">الشحنات</a> <span>/</span> <b>' + s.id + '</b></div>' +
      '<div class="detail-head"><div><div class="track-big mono">' + s.id + '</div>' +
      '<div class="page-sub">' + U.esc(s.customerName) + ' — ' + U.esc(place(s)) + '</div></div>' +
      '<div style="margin-inline-start:8px">' + pill(s.status) + '</div>' +
      '<div class="actions" style="margin-inline-start:auto">' +
      '<button class="btn" id="copyTrack">' + U.icon('copy') + 'نسخ الرقم</button>' +
      '<a class="btn" href="#/labels" id="printLabel">' + U.icon('printer') + 'طباعة البوليصة</a>' +
      '<button class="btn" id="printPickup">' + U.icon('printer') + 'إيصال استلام</button>' +
      '<button class="btn" id="printDelivery"' + (window.MS_RECEIPTS.canDeliver(s) ? '' : ' disabled title="بيتطبع لما الشحنة تكون في الطريق أو اتسلّمت"') +
      '>' + U.icon('printer') + 'إيصال تسليم</button>' +
      '<button class="btn btn-primary" id="changeStatus">' + U.icon('check') + 'تغيير الحالة</button></div></div>' +
      '<div class="grid g-7-5"><div class="stack">' +
      '<div class="card"><div class="card-head"><h3 class="card-title">بيانات الشحنة</h3>' +
      '<span class="spacer"></span><span class="pill plain">' + (s.payment === 'prepaid' ? 'مدفوع مقدم' : 'الدفع عند الاستلام') + '</span></div>' +
      '<div class="card-body"><div class="kv">' + kv + '</div>' +
      (s.notes ? '<div style="margin-top:12px;background:rgba(233,180,76,.08);border:1px solid rgba(233,180,76,.22);border-radius:10px;padding:10px 12px">' +
        '<div style="font-size:10.5px;color:var(--amber);font-weight:700;margin-bottom:2px">ملاحظات</div>' +
        '<div style="font-size:12.5px">' + U.esc(s.notes) + '</div></div>' : '') + '</div></div>' +
      '<div class="card"><div class="card-head"><div><h3 class="card-title">سجل الحالة</h3>' +
      '<div class="card-sub">' + U.cnt(s.history.length, 'حركة واحدة', 'حركتين', 'حركات', 'حركة') + ' مسجّلة على الشحنة</div></div></div>' +
      '<div class="card-body"><div class="timeline">' + tl + '</div></div></div>' +
      '</div><div class="stack">' +
      '<div class="card"><div class="card-head"><h3 class="card-title">المبالغ</h3></div>' +
      '<div class="card-body">' + money + '</div></div>' + courierCard + (s.companyId ? companyCard : merchantCard) + '</div></div>';

    return {
      nav: 'shipments', crumb: 'الشحنة ' + s.id, html,
      bind(root) {
        root.querySelector('#copyTrack').addEventListener('click', () => {
          navigator.clipboard.writeText(s.id).then(() => U.toast('تم نسخ رقم البوليصة ' + s.id));
        });
        root.querySelector('#printLabel').addEventListener('click', () => { U.ui.labelId = s.id; });
        root.querySelector('#printPickup').addEventListener('click', () => window.MS_RECEIPTS.printPickup(s));
        root.querySelector('#printDelivery').addEventListener('click', () => window.MS_RECEIPTS.printDelivery(s));
        const openStatus = () => {
          const body = '<div class="status-menu">' + S.STATUS_ORDER.map((k) =>
            '<button class="status-opt" data-st="' + k + '">' + pill(k) + '<span class="k">' +
            (k === s.status ? 'الحالة الحالية' : 'تحويل') + '</span></button>').join('') + '</div>';
          const close = U.modal('تغيير حالة الشحنة ' + s.id, body, '<button class="btn" id="mc">إلغاء</button>',
            (scrim, done) => {
              scrim.querySelector('#mc').addEventListener('click', done);
              scrim.querySelectorAll('.status-opt').forEach((b) => {
                b.addEventListener('click', async () => {
                  done();
                  try {
                    await S.setStatus(s.id, b.dataset.st);
                    U.toast('تم تحديث حالة ' + s.id + ' إلى ' + ST[b.dataset.st].label);
                    window.MS.render();
                  } catch (e) {
                    U.toast(e.message || 'تعذّر تحديث الحالة', 'warn');
                  }
                });
              });
            });
        };
        root.querySelector('#changeStatus').addEventListener('click', openStatus);
        const openAssign = () => {
          const body = '<div class="status-menu">' + db.couriers.map((cr) =>
            '<button class="status-opt" data-c="' + cr.id + '">' + U.av(cr.name, cr.photo, 26, 'courier:' + cr.id) +
            '<span>' + U.esc(cr.name) + '</span>' +
            '<span class="k">' + U.esc(cr.zone) + '</span></button>').join('') + '</div>';
          U.modal('تعيين مندوب للشحنة', body, '<button class="btn" id="mc">إلغاء</button>', (scrim, done) => {
            scrim.querySelector('#mc').addEventListener('click', done);
            scrim.querySelectorAll('.status-opt').forEach((b) => {
              b.addEventListener('click', async () => {
                done();
                try {
                  await S.assignCourier(s.id, b.dataset.c);
                  U.toast('تم تعيين المندوب');
                  window.MS.render();
                } catch (e) {
                  U.toast(e.message || 'تعذّر تعيين المندوب', 'warn');
                }
              });
            });
          });
        };
        const ab = root.querySelector('#assignCourier');
        if (ab) ab.addEventListener('click', openAssign);
      }
    };
  }

  /* ---------- شحنة جديدة ---------- */
  function newShipment() {
    const db = S.get();
    const govOpts = db.governorates.map((g) => '<option value="' + U.esc(g.name) + '">' + U.esc(g.name) + ' — ' + g.fee + ' ج.م</option>').join('');
    const merOpts = db.merchants.map((m) => '<option value="' + m.id + '">' + U.esc(m.name) + '</option>').join('');
    const courierOpts = '<option value="">بدون تعيين — هيتعيّن بعد المراجعة</option>' +
      db.couriers.map((c) => '<option value="' + c.id + '">' + U.esc(c.name) + ' — ' + U.esc(c.zone) + '</option>').join('');

    const html = '<div class="page-head"><div><h1 class="page-title">شحنة جديدة</h1>' +
      '<div class="page-sub">سجّل شحنة جديدة وهتظهر في قائمة الشحنات بحالة «قيد المراجعة»</div></div>' +
      '<div class="actions"><a class="btn btn-ghost" href="#/shipments">رجوع للشحنات</a></div></div>' +
      '<form id="newForm" novalidate><div class="grid g-7-5"><div class="card"><div class="card-body" style="padding:14px 16px">' +
      '<div class="section-title">بيانات التاجر والعميل</div>' +
      '<div class="form-grid">' +
      '<div class="field"><label for="merchant">التاجر <span class="req">*</span></label>' +
      '<select class="inp" id="merchant" name="merchant">' + merOpts + '</select></div>' +
      '<div class="field"><label for="customerName">اسم العميل <span class="req">*</span></label>' +
      '<input class="inp" id="customerName" placeholder="مثال: محمد عبد الحميد"><div class="err-msg">اكتب اسم العميل</div></div>' +
      '<div class="field"><label for="phone">تليفون العميل <span class="req">*</span></label>' +
      '<input class="inp" id="phone" inputmode="numeric" placeholder="01xxxxxxxxx" style="direction:ltr;text-align:right">' +
      '<div class="err-msg">رقم غير صحيح — لازم 11 رقم ويبدأ بـ 01</div></div>' +
      '<div class="field"><label for="gov">المحافظة <span class="req">*</span></label>' +
      '<select class="inp" id="gov">' + govOpts + '</select></div>' +
      '<div class="field"><label for="area">المنطقة / الحي</label>' +
      '<input class="inp" id="area" placeholder="مثال: مدينة نصر"></div>' +
      '<div class="field"><label for="item">محتوى الشحنة</label>' +
      '<input class="inp" id="item" placeholder="مثال: طقم أدوات مطبخ"></div>' +
      '<div class="field full"><label for="address">العنوان بالتفصيل <span class="req">*</span></label>' +
      '<textarea class="inp" id="address" rows="2" style="min-height:54px" placeholder="الشارع، رقم العمارة، الدور، علامة مميزة"></textarea>' +
      '<div class="err-msg">اكتب عنوان واضح للمندوب</div></div></div>' +
      '<div class="section-title" style="margin-top:14px">تفاصيل الشحنة والمبالغ</div>' +
      '<div class="form-grid">' +
      '<div class="field"><label for="pieces">عدد القطع</label><input class="inp" id="pieces" type="number" min="1" value="1"></div>' +
      '<div class="field"><label for="weight">الوزن (كجم)</label><input class="inp" id="weight" type="number" min="0.1" step="0.1" value="1"></div>' +
      '<div class="field"><label for="payment">طريقة الدفع <span class="req">*</span></label>' +
      '<select class="inp" id="payment"><option value="cod">الدفع عند الاستلام (COD)</option>' +
      '<option value="prepaid">مدفوع مقدم</option></select></div>' +
      '<div class="field" id="codField"><label for="cod">المبلغ المطلوب تحصيله</label>' +
      '<div class="inp-suffix"><input class="inp" id="cod" type="number" min="0" step="1" placeholder="0" onfocus="this.select()">' +
      '<span class="sfx">ج.م</span></div><div class="err-msg">أدخل مبلغ صحيح</div></div>' +
      '<div class="field"><label for="fee">سعر الشحن <span class="req">*</span></label>' +
      '<div class="inp-suffix"><input class="inp" id="fee" type="number" min="0" step="1" onfocus="this.select()">' +
      '<span class="sfx">ج.م</span></div>' +
      '<div class="fee-note" id="feeNote">' + U.icon('tag') + '<span>سعر المحافظة من الجدول: <b id="feeAuto">45</b> ج.م</span></div></div>' +
      '<div class="field"><label for="courier">المندوب</label><select class="inp" id="courier">' + courierOpts + '</select></div>' +
      '<div class="field full"><label for="notes">ملاحظات للمندوب</label>' +
      '<textarea class="inp" id="notes" rows="2" placeholder="مثال: الاتصال قبل الوصول"></textarea></div></div>' +
      '</div></div>' +
      '<div class="stack"><div class="card"><div class="card-head"><h3 class="card-title">ملخص الشحنة</h3></div>' +
      '<div class="card-body">' +
      '<div class="money-row"><span class="k">المحافظة</span><span class="v" id="sumGov">القاهرة</span></div>' +
      '<div class="money-row"><span class="k">سعر الشحن</span><span class="v" id="sumFee">45 ج.م</span></div>' +
      '<div class="money-row"><span class="k">مبلغ التحصيل</span><span class="v" id="sumCod">0 ج.م</span></div>' +
      '<div class="money-total"><span class="k">الإجمالي</span><span class="v" id="sumTotal">45 ج.م</span></div>' +
      '<div style="font-size:11px;color:var(--dim);margin-top:10px;line-height:1.6">الإجمالي = سعر الشحن + مبلغ التحصيل. الشحنة المدفوعة مقدمًا مبلغ تحصيلها صفر.</div>' +
      '<button class="btn btn-primary btn-block" style="margin-top:14px;height:42px" type="submit" id="saveBtn">' +
      U.icon('check') + 'حفظ الشحنة</button>' +
      '<a class="btn btn-block" style="margin-top:8px" href="#/shipments">إلغاء</a></div></div>' +
      '<div class="card"><div class="card-head"><h3 class="card-title">إرشاد سريع</h3></div><div class="card-body" style="font-size:12px;color:var(--muted);line-height:1.7">' +
      'الشحنة بتتسجل <b style="color:var(--text-2)">قيد المراجعة</b> لحد ما تتأكد من بيانات العميل، وبعدين بتبقى <b style="color:var(--text-2)">جاهز للاستلام</b> والمندوب بيستلمها ويحدّث حالتها من الموبايل.</div></div>' +
      '</div></div></form>';

    return {
      nav: 'new', crumb: 'شحنة جديدة', html,
      bind(root) {
        const $ = (id) => root.querySelector('#' + id);
        const govFee = (name) => S.govFee(name);
        const money = (n) => U.money(n);

        function sync(updateFee) {
          const gov = $('gov').value;
          if (updateFee) $('fee').value = govFee(gov);
          const fee = Number($('fee').value || 0);
          const cod = $('payment').value === 'prepaid' ? 0 : Number($('cod').value || 0);
          $('codField').style.opacity = $('payment').value === 'prepaid' ? '.45' : '1';
          $('cod').disabled = $('payment').value === 'prepaid';
          $('sumGov').textContent = gov;
          $('sumFee').textContent = money(fee);
          $('sumCod').textContent = $('payment').value === 'prepaid' ? 'مدفوع مقدم' : money(cod);
          $('sumTotal').textContent = money(fee + cod);
          $('feeAuto').textContent = govFee(gov);
        }
        $('gov').addEventListener('change', () => sync(true));
        ['fee', 'cod'].forEach((id) => $(id).addEventListener('input', () => sync(false)));
        $('payment').addEventListener('change', () => sync(false));
        sync(true);

        root.querySelector('#newForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          let ok = true;
          const setErr = (id, bad) => {
            const f = $(id).closest('.field');
            f.classList.toggle('bad', bad);
            $(id).classList.toggle('err', bad);
            if (bad) ok = false;
          };
          setErr('customerName', !$('customerName').value.trim());
          const phone = $('phone').value.replace(/\s/g, '');
          setErr('phone', !/^01[0-9]{9}$/.test(phone));
          setErr('address', !$('address').value.trim());
          if (!ok) {
            const first = root.querySelector('.field.bad .inp');
            if (first) first.focus();
            U.toast('راجع الحقول المطلوبة', 'warn');
            return;
          }
          const btn = $('saveBtn');
          btn.disabled = true;
          let created = null;
          try {
            created = await S.addShipment({
            merchantId: $('merchant').value,
            customerName: $('customerName').value.trim(),
            phone: phone,
            governorate: $('gov').value,
            area: $('area').value.trim(),
            address: $('address').value.trim(),
            item: $('item').value.trim(),
            pieces: $('pieces').value,
            weight: $('weight').value,
            payment: $('payment').value,
            cod: $('cod').value,
            fee: $('fee').value,
            courierId: $('courier').value || null,
            notes: $('notes').value.trim()
            });
          } catch (err) {
            btn.disabled = false;
            U.toast(err.message || 'تعذّر حفظ الشحنة', 'warn');
            return;
          }
          U.toast('تم إنشاء الشحنة ' + created.id);
          location.hash = '#/shipments/' + created.id;
        });
      }
    };
  }

  /* ---------- البوليصة ---------- */
  function labelHtml(s, compact, mini) {
    if (!s) return '';
    const m = S.merchantById(s.merchantId);
    const c = S.courierById(s.courierId);
    const prepaid = s.payment === 'prepaid';
    return '<div class="ship-label' + (compact ? ' sl-compact' : '') + (mini ? ' sl-mini' : '') + '">' +
      '<div class="sl-top"><div class="sl-brand"><div class="sl-mark">' + U.icon('speed') + '</div>' +
      '<div><div class="sl-name">موسى سبيد</div><div class="sl-latin">MOUSSA SPEED</div></div></div>' +
      '<div class="sl-type">بوليصة شحن<br>' + U.ds(s.createdAt) + '</div></div>' +
      '<div class="sl-body">' +
      (mini ? '' : '<div class="sl-row"><div class="sl-k">المرسل</div><div class="sl-v">' + U.esc(m ? m.name : '—') + '</div></div>') +
      '<div class="sl-row"><div class="sl-k">' + (mini ? 'المستلم' : 'المستلم') + '</div><div class="sl-v">' + U.esc(s.customerName) +
      '<div class="sl-v sm" style="direction:ltr;text-align:right">' + U.esc(s.phone) + '</div></div></div>' +
      '<div class="sl-row"><div class="sl-k">العنوان</div><div class="sl-v sm">' + U.esc(place(s)) +
      ' — ' + U.esc(s.address) + '</div></div>' +
      '<div class="sl-grid"><div><div class="k">عدد القطع</div><div class="v">' + s.pieces + '</div></div>' +
      '<div><div class="k">الوزن</div><div class="v">' + s.weight + ' كجم</div></div>' +
      '<div><div class="k">المندوب</div><div class="v">' + U.esc(c ? c.name.split(' ')[0] : '—') + '</div></div></div>' +
      '<div class="sl-cod' + (prepaid ? ' prepaid' : '') + '"><span class="k">' +
      (prepaid ? 'طريقة الدفع' : 'المطلوب تحصيله') + '</span><span class="v">' +
      (prepaid ? 'مدفوع مقدم' : U.money(s.cod)) + '</span></div></div>' +
      '<div class="sl-bar"><div class="sl-barcode">' + window.MS_BARCODE(s.id) +
      '<div class="sl-track">' + s.id + '</div></div>' +
      '<div class="sl-sort"><div class="k">فرز</div><div class="v">' + U.esc(c ? c.code : '—') + '</div></div></div></div>';
  }

  function labels() {
    const db = S.get();
    const list = db.shipments || [];

    /* مفيش شحنات خالص: نقولها بوضوح بدل ما الشاشة تفضل فاضية أو تضرب */
    if (!list.length) {
      const html = '<div class="page-head"><div><h1 class="page-title">البوليصات والباركود</h1>' +
        '<div class="page-sub">البوليصة بتتطبع من هنا بعد ما تعمل شحنة</div></div></div>' +
        '<div class="card"><div class="card-body" style="text-align:center;padding:40px 18px">' +
        '<div style="font-size:15px;font-weight:800;margin-bottom:6px">مفيش شحنات لسه</div>' +
        '<div style="font-size:12.5px;color:var(--muted);line-height:1.8;margin-bottom:14px">' +
        'البوليصة بتطلع من شحنة. اعمل شحنة جديدة الأول، وبعدها هتلاقي بوليصتها هنا جاهزة للطباعة.</div>' +
        '<a class="btn btn-primary" href="#/new">' + U.icon('plus') + 'شحنة جديدة</a></div></div>';
      return { nav: 'labels', crumb: 'البوليصات والباركود', html, bind() {} };
    }

    const id = U.ui.labelId || list[0].id;
    const s = list.find((x) => x.id === id) || list[0];
    const sheet = list.slice(0, 6);

    const html = '<div class="page-head"><div><h1 class="page-title">البوليصات والباركود</h1>' +
      '<div class="page-sub">بوليصات جاهزة للطباعة — الباركود Code 39</div></div>' +
      '<div class="actions"><button class="btn btn-primary" id="printNow">' + U.icon('printer') + 'طباعة</button></div></div>' +
      '<div class="grid g-7-5"><div class="card"><div class="card-head"><h3 class="card-title">معاينة البوليصة</h3>' +
      '<span class="spacer"></span><span class="pill plain">A5 — 148×210 مم</span></div>' +
      '<div class="card-body" style="background:#0D0F12;padding:12px"><div style="max-width:322px;margin:0 auto">' + labelHtml(s) + '</div></div></div>' +
      '<div class="stack"><div class="card"><div class="card-head"><h3 class="card-title">اختيار الشحنة</h3></div>' +
      '<div class="card-body"><div class="field"><label>رقم البوليصة</label>' +
      '<select class="inp" id="pickShip">' + list.slice(0, 60).map((x) =>
        '<option value="' + x.id + '"' + (x.id === s.id ? ' selected' : '') + '>' + x.id + ' — ' +
        U.esc(x.customerName) + ' (' + U.esc(x.governorate) + ')</option>').join('') + '</select></div>' +
      '<div class="field" style="margin-top:10px"><label>عدد الملصقات في الورقة</label>' +
      '<select class="inp" id="perSheet"><option value="1">1 في الصفحة</option><option value="2">2 في الصفحة</option></select></div>' +
      '<button class="btn btn-primary btn-block" style="margin-top:12px" id="print2">' + U.icon('printer') + 'طباعة البوليصة</button>' +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h3 class="card-title">ورقة بوليصات</h3></div>' +
      '<div class="card-body" style="font-size:12px;color:var(--muted);line-height:1.7">' +
      'تقدر تطبع لحد 6 بوليصات مرة واحدة لشحنات النهاردة، أو تختار شحنة معينة وتطبعها لوحدها.</div>' +
      '<button class="btn btn-block" style="margin-top:10px" id="printSheet">' + U.icon('barcode') + 'طباعة ورقة ' + sheet.length + ' بوليصات</button></div></div>' +
      '</div>' +
      '<div class="card" id="sheetCard" style="margin-top:10px"><div class="card-head"><div><h3 class="card-title">ورقة بوليصات جاهزة</h3>' +
      '<div class="card-sub">آخر ' + sheet.length + ' شحنات — جاهزة للطباعة</div></div><span class="spacer"></span>' +
      '<button class="btn btn-sm" id="printSheet2">' + U.icon('printer') + 'طباعة</button></div>' +
      '<div class="card-body" style="padding:12px"><div class="sheet-grid">' + sheet.map((x) => labelHtml(x, true, true)).join('') + '</div></div></div>' +
      '<div id="printArea" class="print-area"></div>';

    return {
      nav: 'labels', crumb: 'البوليصات والباركود', html,
      bind(root) {
        const area = root.querySelector('#printArea');
        const perSheet = root.querySelector('#perSheet');

        function doPrint(html, perPage) {
          area.className = 'print-area' + (perPage === 2 ? ' two-up' : '');
          area.innerHTML = html;
          document.body.classList.add('printing-label');
          const done = () => {
            document.body.classList.remove('printing-label');
            area.innerHTML = '';
            window.removeEventListener('afterprint', done);
          };
          window.addEventListener('afterprint', done);
          setTimeout(() => { window.print(); setTimeout(done, 1500); }, 60);
        }

        const one = () => doPrint('<div class="print-label">' + labelHtml(s) + '</div>', Number(perSheet.value) || 1);
        const many = () => doPrint(sheet.map((x) => '<div class="print-label">' + labelHtml(x) + '</div>').join(''), Number(perSheet.value) || 1);

        root.querySelector('#pickShip').addEventListener('change', (e) => {
          U.ui.labelId = e.target.value;
          window.MS.render();
        });
        root.querySelector('#printNow').addEventListener('click', one);
        root.querySelector('#print2').addEventListener('click', one);
        root.querySelector('#printSheet').addEventListener('click', many);
        root.querySelector('#printSheet2').addEventListener('click', many);
      }
    };
  }

  /* ---------- المناديب ---------- */
  function couriers() {
    const db = S.get();
    const cards = db.couriers.map((c) => {
      const list = db.shipments.filter((s) => s.courierId === c.id);
      const done = list.filter((s) => s.status === 'delivered').length;
      const open = list.filter((s) => ['ready', 'transit', 'postponed'].includes(s.status)).length;
      const cash = list.filter((s) => s.codCollected).reduce((a, s) => a + s.cod, 0);
      const rate = list.length ? Math.round((done / list.length) * 100) : 0;
      const papers = c.docs && c.docs.total
        ? (c.docs.missing
          ? '<span class="doc-badge miss">ناقص ' + U.nfmt(c.docs.missing) + ' ورقة</span>'
          : '<span class="doc-badge ok">الأوراق كاملة</span>')
        : '';
      return '<div class="card"><div class="card-body">' +
        '<div class="person">' + U.av(c.name, c.photo, 44, 'courier:' + c.id) + '<div><div class="nm" style="font-size:13.5px">' + U.esc(c.name) +
        '</div><div class="sb">' + U.esc(c.zone) + '</div></div>' +
        '<a class="icon-btn" href="tel:' + c.phone + '" style="margin-inline-start:auto">' + U.icon('phone') + '</a></div>' +
        (papers ? '<div style="margin-top:8px">' + papers + '</div>' : '') +
        '<div class="grid g-3" style="gap:8px;margin-top:12px">' +
        '<div style="background:#0E1114;border:1px solid var(--line-soft);border-radius:9px;padding:8px 10px">' +
        '<div style="font-size:10px;color:var(--dim)">معاه حاليًا</div><div style="font-size:15px;font-weight:800">' + open + '</div></div>' +
        '<div style="background:#0E1114;border:1px solid var(--line-soft);border-radius:9px;padding:8px 10px">' +
        '<div style="font-size:10px;color:var(--dim)">سلّم</div><div style="font-size:15px;font-weight:800">' + done + '</div></div>' +
        '<div style="background:#0E1114;border:1px solid var(--line-soft);border-radius:9px;padding:8px 10px">' +
        '<div style="font-size:10px;color:var(--dim)">نسبة التسليم</div><div style="font-size:15px;font-weight:800">' + rate + '%</div></div></div>' +
        '<div style="margin-top:10px;font-size:11.5px;color:var(--muted);display:flex;justify-content:space-between">' +
        '<span>إجمالي محصّل</span><b style="color:var(--gold)">' + U.money(cash) + '</b></div>' +
        '<a class="btn btn-sm btn-block" style="margin-top:10px" href="#/shipments">شحنات المندوب</a></div></div>';
    }).join('');

    const html = '<div class="page-head"><div><h1 class="page-title">المناديب</h1>' +
      '<div class="page-sub">' + db.couriers.length + ' مندوب — اضغط على أي مندوب عشان تشوف شحناته</div></div></div>' +
      '<div class="grid g-4">' + cards + '</div>';

    return {
      nav: 'couriers', crumb: 'المناديب', html,
      bind(root) {
        root.querySelectorAll('.card').forEach((card, i) => {
          const a = card.querySelector('a[href="#/shipments"]');
          if (a) a.addEventListener('click', () => {
            U.ui.filters = { courier: db.couriers[i].id };
            U.ui.page = 1;
          });
        });
      }
    };
  }

  /* ---------- أسعار الشحن ---------- */
  function rates(focusGov) {
    const db = S.get();
    let focus = focusGov ? String(focusGov) : '';
    try { focus = decodeURIComponent(focus); } catch (e) { /* خليه زي ما هو */ }
    const rows = db.governorates.map((g, i) => {
      const count = db.shipments.filter((s) => s.governorate === g.name).length;
      return '<tr' + (g.name === focus ? ' class="hl"' : '') + ' data-gov="' + U.esc(g.name) + '">' +
        '<td class="td-muted" style="width:40px">' + (i + 1) + '</td>' +
        '<td style="font-weight:600">' + U.esc(g.name) + '</td>' +
        '<td class="td-muted">' + count + ' شحنة</td>' +
        '<td style="width:130px"><div class="inp-suffix"><input class="inp rateInp" data-gov="' + U.esc(g.name) +
        '" type="number" min="0" step="5" value="' + g.fee + '" style="height:32px"><span class="sfx">ج.م</span></div></td>' +
        '<td style="width:90px"><span class="pill plain">' + (g.fee <= 50 ? 'محلي' : g.fee <= 70 ? 'قريب' : 'بعيد') + '</span></td></tr>';
    }).join('');

    const html = '<div class="page-head"><div><h1 class="page-title">أسعار الشحن</h1>' +
      '<div class="page-sub">سعر الشحن لكل محافظة — بيتحدّث تلقائيًا في فورم الشحنة الجديدة</div></div>' +
      '<div class="actions"><button class="btn btn-primary" id="saveRates">' + U.icon('check') + 'حفظ الأسعار</button></div></div>' +
      '<div class="grid g-7-5"><div class="card"><div class="card-head"><h3 class="card-title">جدول المحافظات</h3>' +
      '<span class="spacer"></span><span class="pill plain">' + db.governorates.length + ' محافظة</span></div>' +
      '<div class="tbl-wrap" style="max-height:484px"><table class="tbl"><thead><tr><th>#</th><th>المحافظة</th>' +
      '<th>شحنات</th><th>سعر الشحن</th><th>التصنيف</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>' +
      '<div class="stack"><div class="card"><div class="card-head"><h3 class="card-title">ملاحظات</h3></div>' +
      '<div class="card-body" style="font-size:12.5px;color:var(--muted);line-height:1.8">' +
      'السعر ده للشحنة حتى 5 كجم. الشحنات الأثقل بتتحسب بزيادة عن كل كيلو حسب اتفاقك مع المندوب.<br><br>' +
      'الأسعار دي مبدئية وتقدر تعدّلها في أي وقت — التعديل بيسري على الشحنات الجديدة، والشحنات القديمة بتحتفظ بسعرها.' +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h3 class="card-title">أرخص وأغلى محافظة</h3></div><div class="card-body">' +
      '<div class="money-row"><span class="k">أرخص</span><span class="v">' +
      U.esc(db.governorates.slice().sort((a, b) => a.fee - b.fee)[0].name) + ' — ' +
      Math.min.apply(null, db.governorates.map((g) => g.fee)) + ' ج.م</span></div>' +
      '<div class="money-row"><span class="k">أغلى</span><span class="v">' +
      U.esc(db.governorates.slice().sort((a, b) => b.fee - a.fee)[0].name) + ' — ' +
      Math.max.apply(null, db.governorates.map((g) => g.fee)) + ' ج.م</span></div>' +
      '<div class="money-row"><span class="k">متوسط السعر</span><span class="v">' +
      Math.round(db.governorates.reduce((a, g) => a + g.fee, 0) / db.governorates.length) + ' ج.م</span></div>' +
      '</div></div></div></div>';

    return {
      nav: 'rates', crumb: 'أسعار الشحن', html,
      bind(root) {
        root.querySelector('#saveRates').addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          const changed = [];
          root.querySelectorAll('.rateInp').forEach((inp) => {
            const g = S.get().governorates.find((x) => x.name === inp.dataset.gov);
            if (g && Number(inp.value) !== g.fee) changed.push([inp.dataset.gov, inp.value]);
          });
          if (!changed.length) { U.toast('مفيش تغييرات للحفظ'); return; }
          btn.disabled = true;
          try {
            for (const [name, fee] of changed) await S.setGovFee(name, fee);
            U.toast('تم حفظ ' + changed.length + ' سعر جديد');
          } catch (err) {
            U.toast(err.message || 'تعذّر حفظ الأسعار', 'warn');
          } finally { btn.disabled = false; }
        });

        /* جاي من الحاسبة: نوديه على سطر المحافظة اللي هو شغال عليها */
        if (focus) {
          const row = root.querySelector('tr.hl');
          const inp = row && row.querySelector('.rateInp');
          if (row) row.scrollIntoView({ block: 'center' });
          if (inp) { inp.focus(); inp.select(); }
        }
      }
    };
  }


  /* ---------- سجل الحركات (Audit) ---------- */
  const ACTION_LABEL = {
    login: 'تسجيل دخول',
    login_failed: 'محاولة دخول فاشلة',
    status_change: 'تغيير حالة',
    collect: 'تحصيل مبلغ',
    courier_assign: 'تعيين مندوب',
    shipment_create: 'إنشاء شحنة',
    rate_change: 'تعديل سعر محافظة'
  };
  const ROLE_LABEL = { admin: 'إدارة', courier: 'مندوب', merchant: 'تاجر' };

  function auditRow(e) {
    const when = U.dt(e.at);
    const who = U.esc(e.userName || '—');
    const role = ROLE_LABEL[e.role] || (e.role ? U.esc(e.role) : '—');
    const act = ACTION_LABEL[e.action] || U.esc(e.action);
    const target = e.entityId
      ? (e.entity === 'shipment'
        ? '<a href="#/shipments/' + U.esc(e.entityId) + '" style="color:var(--gold)">' + U.esc(e.entityId) + '</a>'
        : U.esc(e.entityId))
      : '—';
    const val = (v) => (v == null ? '—' : (S.STATUS[v] ? S.STATUS[v].label : U.esc(String(v))));
    const change = (e.from || e.to)
      ? '<span class="chg">' + val(e.from) + ' ← ' + val(e.to) + '</span>'
      : '<span class="chg">—</span>';
    return '<tr data-a="' + U.esc(e.action) + '"><td class="mono">' + when + '</td>' +
      '<td><div style="font-weight:700">' + who + '</div><div style="font-size:11px;color:var(--dim)">' + role + '</div></td>' +
      '<td>' + act + '</td><td>' + target + '</td><td>' + change + '</td>' +
      '<td class="mono" style="color:var(--dim);font-size:11px">' + U.esc(e.ip || '—') + '</td></tr>';
  }

  function audit() {
    const db = S.get();
    const actions = Object.keys(ACTION_LABEL);
    const html = '<div class="page-head"><div><h1 class="page-title">سجل الحركات</h1>' +
      '<div class="page-sub">كل تغيير حالة وكل تحصيل، مين عمله وإمتى — من السيرفر مباشرة</div></div>' +
      '<div class="actions"><select class="inp" id="auditFilter" style="min-width:180px">' +
      '<option value="">كل الحركات</option>' +
      actions.map((a) => '<option value="' + a + '">' + ACTION_LABEL[a] + '</option>').join('') +
      '</select><button class="btn" id="auditRefresh">' + U.icon('undo') + 'تحديث</button></div></div>' +
      '<div class="card"><div class="card-head"><h3 class="card-title">آخر ٢٠٠ حركة</h3>' +
      '<span class="card-hint" id="auditCount">…</span></div>' +
      '<div class="tbl-wrap" style="max-height:600px"><table class="tbl"><thead><tr>' +
      '<th>الوقت</th><th>مين</th><th>الحركة</th><th>الشحنة</th><th>التغيير</th><th>IP</th>' +
      '</tr></thead><tbody id="auditRows"><tr><td colspan="6" style="text-align:center;color:var(--dim);padding:26px">بنجيب البيانات…</td></tr></tbody></table></div></div>';

    return {
      nav: 'audit', crumb: 'سجل الحركات', html,
      bind(root) {
        const rows = root.querySelector('#auditRows');
        const count = root.querySelector('#auditCount');
        const filter = root.querySelector('#auditFilter');
        let all = [];

        function paint() {
          const f = filter.value;
          const list = f ? all.filter((e) => e.action === f) : all;
          count.textContent = list.length + ' حركة';
          rows.innerHTML = list.length
            ? list.map(auditRow).join('')
            : '<tr><td colspan="6" style="text-align:center;color:var(--dim);padding:26px">مفيش حركات مسجّلة</td></tr>';
        }

        async function load() {
          try {
            all = await S.audit(200);
            paint();
          } catch (e) {
            rows.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--red);padding:26px">' +
              U.esc(e.message || 'تعذّر تحميل السجل') + '</td></tr>';
          }
        }
        filter.addEventListener('change', paint);
        root.querySelector('#auditRefresh').addEventListener('click', load);
        load();
      }
    };
  }


  /* ---------- التجار (متابعة شحنات العملاء والتجار، من غير فلوس) ---------- */
  function merchants() {
    const db = S.get();
    const rows = db.merchants.map((m) => {
      const list = db.shipments.filter((s) => s.merchantId === m.id);
      const c = {};
      S.STATUS_ORDER.forEach((k) => { c[k] = list.filter((s) => s.status === k).length; });
      const open = c.review + c.ready + c.transit + c.postponed;
      return '<tr><td><div class="person"><div class="avatar" style="width:30px;height:30px;border-radius:9px;font-size:11px">' +
        U.esc((m.name || '؟').slice(0, 2)) + '</div><div><div class="nm" style="font-size:12.5px">' + U.esc(m.name) +
        '</div><div class="sb">' + U.esc(m.id) + '</div></div></div></td>' +
        '<td class="td-muted" dir="ltr" style="text-align:end">' + U.esc(m.phone || '—') + '</td>' +
        '<td class="num">' + list.length + '</td>' +
        '<td class="num" style="font-weight:700">' + open + '</td>' +
        '<td class="num">' + c.delivered + '</td>' +
        '<td class="num">' + (c.postponed + c.returned) + '</td>' +
        '<td class="ta-end"><button class="btn btn-sm" data-m="' + U.esc(m.id) + '">شحنات التاجر</button></td></tr>';
    }).join('');

    const html = '<div class="page-head"><div><h1 class="page-title">التجار</h1>' +
      '<div class="page-sub">متابعة شحنات كل تاجر وحالتها — اضغط على أي تاجر عشان تشوف شحناته</div></div></div>' +
      '<div class="card"><div class="card-head"><h3 class="card-title">قائمة التجار</h3><span class="spacer"></span>' +
      '<span class="pill plain">' + db.merchants.length + ' تاجر</span></div>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>التاجر</th><th style="text-align:end">التليفون</th>' +
      '<th>شحنات</th><th>شغّالة</th><th>اتسلّمت</th><th>مؤجلة/مرتجعة</th><th></th></tr></thead>' +
      '<tbody>' + (rows || '<tr><td colspan="7" class="td-muted">مفيش تجار</td></tr>') + '</tbody></table></div></div>';

    return {
      nav: 'merchants', crumb: 'التجار', html,
      bind(root) {
        root.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => {
          U.ui.filters = { merchant: b.dataset.m };
          U.ui.page = 1;
          location.hash = '#/shipments';
          U.render();
        }));
      }
    };
  }

  window.MS_ADMIN = { dashboard, shipments, shipmentDetail, newShipment, labels, couriers, merchants, rates, audit, labelHtml, pill };
})();

/* بوابة التاجر */
(function () {
  'use strict';
  const S = window.MS_STORE;
  const U = window.MS;
  const ST = S.STATUS;

  const pill = (st) => '<span class="pill ' + st + '"><i></i>' + ST[st].label + '</span>';
  const kpi = (label, value, foot, ic, cls) =>
    '<div class="card kpi ' + (cls || '') + '"><div class="kpi-top"><span class="kpi-ic">' + U.icon(ic) +
    '</span>' + label + '</div><div class="kpi-value">' + value + '</div>' +
    '<div class="kpi-foot">' + (foot || '') + '</div></div>';

  const mine = () => S.get().shipments;

  function detailModal(s) {
    const rows = [
      ['العميل', U.esc(s.customerName)],
      ['التليفون', '<span dir="ltr">' + U.esc(s.phone) + '</span>'],
      ['العنوان', U.esc(s.governorate) + (s.area && s.area !== s.governorate ? '، ' + U.esc(s.area) : '') + ' — ' + U.esc(s.address)],
      ['المحتوى', U.esc(s.item || '—')],
      ['القطع والوزن', s.pieces + ' قطعة — ' + s.weight + ' كجم'],
      ['طريقة الدفع', s.payment === 'prepaid' ? 'مدفوع مقدم' : 'الدفع عند الاستلام'],
      ['رسوم الشحن', U.money(s.fee)],
      ['المطلوب تحصيله', s.payment === 'prepaid' ? '—' : U.money(s.cod)],
      ['حالة التحصيل', s.payment === 'prepaid' ? 'مدفوع مقدم' : (s.codCollected ? 'تم التحصيل' : 'لسه')]
    ].map(([k, v]) => '<div><div class="k">' + k + '</div><div class="v">' + v + '</div></div>').join('');
    const hist = s.history.slice().reverse().map((h) =>
      '<div class="tl-item"><div class="tl-dot ' + h.status + '"></div><div class="tl-body"><div class="tl-top">' +
      '<span class="tl-status">' + ST[h.status].label + '</span><span class="tl-time">' + U.dt(h.at) + '</span></div>' +
      '<div class="tl-note">' + U.esc(h.note || '') + '</div></div></div>').join('');
    U.modal('شحنة ' + s.id, '<div class="kv">' + rows + '</div><div style="margin-top:12px;font-size:11px;color:var(--dim);font-weight:700">الحركات</div>' +
      '<div class="timeline">' + hist + '</div>', '<button class="btn" id="mc">إغلاق</button>',
      (scrim, done) => { scrim.querySelector('#mc').addEventListener('click', done); });
  }

  /* ---------- الرئيسية ---------- */
  function home() {
    const list = mine();
    const c = { review: 0, ready: 0, transit: 0, delivered: 0, postponed: 0, returned: 0 };
    list.forEach((s) => { c[s.status] = (c[s.status] || 0) + 1; });
    const latest = list.slice(0, 6);
    const rows = latest.map((s) =>
      '<tr data-id="' + s.id + '"><td class="mono">' + U.ds(s.createdAt) + '</td>' +
      '<td class="mono">' + s.id + '</td><td>' + U.esc(s.customerName) + '</td>' +
      '<td>' + U.esc(s.governorate) + '</td><td>' + pill(s.status) + '</td>' +
      '<td class="num">' + U.money(s.fee) + '</td></tr>').join('');

    const html = '<div class="page-head"><div><h1 class="page-title">أهلًا ' + U.esc(S.me().name) + '</h1>' +
      '<div class="page-sub">شحناتك، حسابك، وطلبات الاستلام — كله في مكان واحد</div></div>' +
      '<div class="actions"><a class="btn btn-primary" href="#/merchant/new">' + U.icon('plus') + 'شحنة جديدة</a>' +
      '<a class="btn" href="#/merchant/pickups">' + U.icon('truck') + 'طلب استلام</a></div></div>' +
      '<div class="grid g-4" style="margin-bottom:12px">' +
      kpi('شحناتي', U.nfmt(list.length), U.nfmt(c.delivered) + ' مسلّمة', 'box', 'accent') +
      kpi('قيد المراجعة', U.nfmt(c.review), 'مستنية تأكيد الشركة', 'clock') +
      kpi('في الطريق', U.nfmt(c.transit), U.nfmt(c.postponed) + ' مؤجلة', 'truck') +
      kpi('مستحق لي', '<span id="mNet">…</span>', 'تحصيلات ناقص رسوم', 'money') +
      '</div>' +
      '<div class="card"><div class="card-head"><div><h3 class="card-title">أحدث شحناتي</h3>' +
      '<div class="card-sub">آخر ٦ شحنات</div></div>' +
      '<a class="btn btn-sm" href="#/merchant/shipments">عرض الكل</a></div>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>التاريخ</th><th>البوليصة</th><th>العميل</th>' +
      '<th>المحافظة</th><th>الحالة</th><th>رسوم</th></tr></thead><tbody>' + (rows ||
        '<tr><td colspan="6" style="text-align:center;color:var(--dim);padding:24px">مفيش شحنات لسه — ابدأ بشحنة جديدة</td></tr>') +
      '</tbody></table></div></div>';

    return {
      nav: 'mhome', crumb: 'الرئيسية', html,
      bind(root) {
        root.querySelectorAll('tbody tr[data-id]').forEach((tr) => tr.addEventListener('click', () => {
          const s = mine().find((x) => x.id === tr.dataset.id);
          if (s) detailModal(s);
        }));
        S.statement({}).then((d) => {
          const el = document.getElementById('mNet');
          if (el) el.textContent = U.money(Math.abs(d.allTime.net));
        }).catch(() => { const el = document.getElementById('mNet'); if (el) el.textContent = '—'; });
      }
    };
  }

  /* ---------- شحناتي ---------- */
  function shipments() {
    const html = '<div class="page-head"><div><h1 class="page-title">شحناتي</h1>' +
      '<div class="page-sub">كل شحنة بعتها للشركة وحالتها دلوقتي</div></div>' +
      '<div class="actions"><a class="btn btn-primary" href="#/merchant/new">' + U.icon('plus') + 'شحنة جديدة</a></div></div>' +
      '<div class="card"><div class="filters">' +
      '<div class="top-search" style="width:260px">' + U.icon('search') +
      '<input id="mQ" placeholder="بوليصة أو اسم العميل أو تليفون" autocomplete="off"></div>' +
      '<select class="inp" id="mStatus" style="width:170px"><option value="">كل الحالات</option>' +
      S.STATUS_ORDER.map((k) => '<option value="' + k + '">' + ST[k].label + '</option>').join('') + '</select>' +
      '<select class="inp" id="mPeriod" style="width:150px"><option value="30">آخر ٣٠ يوم</option>' +
      '<option value="90">آخر ٩٠ يوم</option><option value="0">كل الفترات</option></select>' +
      '<span class="filters-count" id="mCount"></span></div>' +
      '<div class="tbl-wrap" style="max-height:560px"><table class="tbl"><thead><tr>' +
      '<th>التاريخ</th><th>البوليصة</th><th>العميل</th><th>المحافظة</th><th>الحالة</th>' +
      '<th>رسوم</th><th>تحصيل</th><th></th></tr></thead><tbody id="mRows"></tbody></table></div></div>';

    return {
      nav: 'mship', crumb: 'شحناتي', html,
      bind(root) {
        const q = root.querySelector('#mQ');
        const st = root.querySelector('#mStatus');
        const per = root.querySelector('#mPeriod');
        const rows = root.querySelector('#mRows');
        const count = root.querySelector('#mCount');

        function paint() {
          const term = q.value.trim().toLowerCase();
          const days = Number(per.value);
          const cutoff = days ? Date.now() - days * 86400000 : 0;
          const list = mine().filter((s) => {
            if (st.value && s.status !== st.value) return false;
            if (cutoff && new Date(s.createdAt).getTime() < cutoff) return false;
            if (!term) return true;
            return (s.id + ' ' + s.customerName + ' ' + s.phone).toLowerCase().includes(term);
          });
          count.textContent = U.nfmt(list.length) + ' شحنة';
          rows.innerHTML = list.length ? list.slice(0, 200).map((s) =>
            '<tr data-id="' + s.id + '"><td class="mono">' + U.ds(s.createdAt) + '</td>' +
            '<td class="mono">' + s.id + '</td><td>' + U.esc(s.customerName) + '</td>' +
            '<td>' + U.esc(s.governorate) + '</td><td>' + pill(s.status) + '</td>' +
            '<td class="num">' + U.money(s.fee) + '</td>' +
            '<td class="num">' + (s.payment === 'prepaid' ? '<span class="pill plain">مدفوع مقدم</span>' : U.money(s.cod)) + '</td>' +
            '<td class="ta-end"><button class="btn btn-sm" data-view="' + s.id + '">تفاصيل</button></td></tr>').join('')
            : '<tr><td colspan="8" style="text-align:center;color:var(--dim);padding:26px">مفيش نتايج</td></tr>';
          rows.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', (e) => {
            e.stopPropagation();
            const s = mine().find((x) => x.id === b.dataset.view);
            if (s) detailModal(s);
          }));
        }
        q.addEventListener('input', paint);
        st.addEventListener('change', paint);
        per.addEventListener('change', paint);
        paint();
      }
    };
  }

  /* ---------- شحنة جديدة ---------- */
  function newShipment() {
    const db = S.get();
    const govs = db.governorates.map((g) => '<option value="' + U.esc(g.name) + '">' + U.esc(g.name) + '</option>').join('');
    const html = '<div class="page-head"><div><h1 class="page-title">شحنة جديدة</h1>' +
      '<div class="page-sub">السعر بيتحدد من جدول أسعارك — هتشوفه قبل ما تحفظ</div></div></div>' +
      '<form id="mNewForm" class="grid g-7-5">' +
      '<div class="stack"><div class="card"><div class="card-head"><h3 class="card-title">بيانات الشحنة</h3></div>' +
      '<div class="card-body"><div class="form-grid">' +
      '<div class="field"><label for="cName">اسم العميل <span class="req">*</span></label>' +
      '<input class="inp" id="cName" autocomplete="off"><div class="err-msg">اكتب اسم العميل</div></div>' +
      '<div class="field"><label for="cPhone">تليفون العميل <span class="req">*</span></label>' +
      '<input class="inp" id="cPhone" inputmode="numeric" dir="ltr" placeholder="01xxxxxxxxx"><div class="err-msg">رقم غير صحيح</div></div>' +
      '<div class="field"><label for="cGov">المحافظة <span class="req">*</span></label>' +
      '<select class="inp" id="cGov">' + govs + '</select></div>' +
      '<div class="field"><label for="cArea">المنطقة</label><input class="inp" id="cArea" autocomplete="off"></div>' +
      '<div class="field full"><label for="cAddr">العنوان بالتفصيل <span class="req">*</span></label>' +
      '<input class="inp" id="cAddr" autocomplete="off"><div class="err-msg">اكتب العنوان</div></div>' +
      '<div class="field full"><label for="cItem">المحتوى</label><input class="inp" id="cItem" autocomplete="off" placeholder="مثال: ملابس"></div>' +
      '<div class="field"><label for="cPieces">عدد القطع</label><input class="inp" id="cPieces" type="number" min="1" value="1"></div>' +
      '<div class="field"><label for="cWeight">الوزن (كجم)</label><input class="inp" id="cWeight" type="number" min="0.1" step="0.1" value="1"></div>' +
      '<div class="field"><label for="cPay">طريقة الدفع</label><select class="inp" id="cPay">' +
      '<option value="cod">الدفع عند الاستلام</option><option value="prepaid">مدفوع مقدم</option></select></div>' +
      '<div class="field"><label for="cCod">مبلغ التحصيل</label><input class="inp" id="cCod" type="number" min="0" value="0"></div>' +
      '<div class="field full"><label for="cNotes">ملاحظات</label><input class="inp" id="cNotes" autocomplete="off"></div>' +
      '</div></div></div></div>' +
      '<div class="stack"><div class="card"><div class="card-head"><h3 class="card-title">حاسبة السعر</h3></div>' +
      '<div class="card-body"><div class="money-row"><span class="k">المحافظة</span><span class="v" id="calcGov">—</span></div>' +
      '<div class="money-row"><span class="k">سعر الشحن ليك</span><span class="v" id="calcFee">—</span></div>' +
      '<div class="money-row"><span class="k">مبلغ التحصيل</span><span class="v" id="calcCod">—</span></div>' +
      '<div class="money-total"><span class="k">الإجمالي</span><span class="v" id="calcTotal">—</span></div>' +
      '<div style="font-size:11px;color:var(--dim);margin-top:10px;line-height:1.7" id="calcNote">السعر من جدول أسعارك المتفق عليه مع الشركة.</div>' +
      '<button class="btn btn-primary btn-block" style="margin-top:14px;height:42px" type="submit" id="mSave">' +
      U.icon('check') + 'إرسال الشحنة</button>' +
      '<a class="btn btn-block" style="margin-top:8px" href="#/merchant">إلغاء</a></div></div></div></form>';

    return {
      nav: 'mnew', crumb: 'شحنة جديدة', html,
      bind(root) {
        const $ = (id) => root.querySelector('#' + id);
        let rates = [];

        function calc() {
          const g = $('cGov').value;
          const r = rates.find((x) => x.name === g);
          const fee = r ? r.fee : 0;
          const prepaid = $('cPay').value === 'prepaid';
          const cod = prepaid ? 0 : Number($('cCod').value || 0);
          $('cCod').disabled = prepaid;
          $('cCod').style.opacity = prepaid ? '.45' : '1';
          $('calcGov').textContent = g;
          $('calcFee').textContent = U.money(fee);
          $('calcCod').textContent = prepaid ? 'مدفوع مقدم' : U.money(cod);
          $('calcTotal').textContent = U.money(fee + cod);
          $('calcNote').textContent = r && r.custom
            ? 'ده سعرك المتفق عليه مع الشركة للمحافظة دي.'
            : 'السعر الافتراضي للمحافظة دي.';
        }

        ['cGov', 'cPay', 'cCod'].forEach((id) => $(id).addEventListener('input', calc));
        ['cGov', 'cPay'].forEach((id) => $(id).addEventListener('change', calc));

        S.merchantRates().then((r) => {
          rates = r.rates;
          calc();
        }).catch((e) => U.toast(e.message || 'تعذّر تحميل الأسعار', 'warn'));

        root.querySelector('#mNewForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const setErr = (id, bad) => {
            const f = $(id).closest('.field');
            if (f) f.classList.toggle('bad', bad);
            return !bad;
          };
          let ok = true;
          if (!setErr('cName', !$('cName').value.trim())) ok = false;
          const phone = $('cPhone').value.replace(/\s/g, '');
          if (!setErr('cPhone', !/^01[0-9]{9}$/.test(phone))) ok = false;
          if (!setErr('cAddr', !$('cAddr').value.trim())) ok = false;
          if (!ok) { U.toast('راجع الحقول المطلوبة', 'warn'); return; }

          const btn = $('mSave');
          btn.disabled = true;
          try {
            const created = await S.merchantCreateShipment({
              customerName: $('cName').value.trim(),
              phone: phone,
              governorate: $('cGov').value,
              area: $('cArea').value.trim(),
              address: $('cAddr').value.trim(),
              item: $('cItem').value.trim(),
              pieces: $('pieces') ? $('pieces').value : $('cPieces').value,
              weight: $('cWeight').value,
              payment: $('cPay').value,
              cod: $('cCod').value,
              notes: $('cNotes').value.trim()
            });
            U.toast('تم إرسال الشحنة ' + created.id);
            location.hash = '#/merchant/shipments';
          } catch (err) {
            btn.disabled = false;
            U.toast(err.message || 'تعذّر إرسال الشحنة', 'warn');
          }
        });
      }
    };
  }

  /* ---------- طلب استلام ---------- */
  function pickups() {
    const db = S.get();
    const govs = db.governorates.map((g) => '<option value="' + U.esc(g.name) + '">' + U.esc(g.name) + '</option>').join('');
    const html = '<div class="page-head"><div><h1 class="page-title">طلب استلام</h1>' +
      '<div class="page-sub">قولنا نبعت مندوب ياخد الشحنات من عندك</div></div></div>' +
      '<div class="grid g-7-5"><div class="stack"><div class="card"><div class="card-head"><h3 class="card-title">طلب جديد</h3></div>' +
      '<div class="card-body"><div class="form-grid">' +
      '<div class="field"><label for="pName">اسم المسؤول</label><input class="inp" id="pName" value="' + U.esc(S.me().name) + '"></div>' +
      '<div class="field"><label for="pPhone">تليفون للتواصل <span class="req">*</span></label>' +
      '<input class="inp" id="pPhone" dir="ltr" inputmode="numeric" placeholder="01xxxxxxxxx"><div class="err-msg">رقم غير صحيح</div></div>' +
      '<div class="field"><label for="pGov">المحافظة</label><select class="inp" id="pGov">' + govs + '</select></div>' +
      '<div class="field"><label for="pArea">المنطقة</label><input class="inp" id="pArea"></div>' +
      '<div class="field full"><label for="pAddr">العنوان <span class="req">*</span></label>' +
      '<input class="inp" id="pAddr" placeholder="المخزن أو المكان اللي المندوب ياخد منه"><div class="err-msg">اكتب العنوان</div></div>' +
      '<div class="field"><label for="pPieces">عدد الشحنات</label><input class="inp" id="pPieces" type="number" min="1" value="1"></div>' +
      '<div class="field"><label for="pDate">مطلوب يوم</label><input class="inp" id="pDate" type="date"></div>' +
      '<div class="field full"><label for="pNotes">ملاحظات</label><input class="inp" id="pNotes" placeholder="مثال: بعد العصر"></div>' +
      '</div><button class="btn btn-primary" style="margin-top:12px;height:40px" id="pSend">' + U.icon('truck') + 'إرسال الطلب</button>' +
      '</div></div></div>' +
      '<div class="stack"><div class="card"><div class="card-head"><h3 class="card-title">طلباتي</h3>' +
      '<span class="card-hint" id="pkCount">…</span></div><div id="pkList" class="pk-list">' +
      '<div class="empty" style="padding:30px">بنجيب الطلبات…</div></div></div></div></div>';

    return {
      nav: 'mpick', crumb: 'طلب استلام', html,
      bind(root) {
        const $ = (id) => root.querySelector('#' + id);
        const list = $('pkList');
        const count = $('pkCount');

        async function load() {
          try {
            const rows = await S.pickups();
            count.textContent = U.nfmt(rows.length) + ' طلب';
            list.innerHTML = rows.length ? rows.map((p) =>
              '<div class="pk-item"><div class="pk-top"><b>' + U.nfmt(p.pieces) + ' شحنة</b>' +
              '<span class="pill ' + (window.MS_MONEY.PICKUP_PILL[p.status] || 'plain') + '"><i></i>' +
              (window.MS_MONEY.PICKUP_LABEL[p.status] || p.status) + '</span></div>' +
              '<div class="pk-addr">' + U.esc(p.governorate) + (p.area ? '، ' + U.esc(p.area) : '') + ' — ' + U.esc(p.address) + '</div>' +
              '<div class="pk-when">' + U.dt(p.createdAt) + (p.preferredDate ? ' · مطلوب ' + U.d(p.preferredDate + 'T00:00:00') : '') + '</div></div>').join('')
              : '<div class="empty" style="padding:30px">مفيش طلبات لسه</div>';
          } catch (e) {
            list.innerHTML = '<div class="empty" style="padding:30px;color:var(--red)">' + U.esc(e.message) + '</div>';
          }
        }

        $('pSend').addEventListener('click', async () => {
          const bad = !/^01[0-9]{9}$/.test($('pPhone').value.replace(/\s/g, ''));
          $('pPhone').closest('.field').classList.toggle('bad', bad);
          const noAddr = !$('pAddr').value.trim();
          $('pAddr').closest('.field').classList.toggle('bad', noAddr);
          if (bad || noAddr) { U.toast('راجع التليفون والعنوان', 'warn'); return; }
          const btn = $('pSend');
          btn.disabled = true;
          try {
            await S.createPickup({
              contactName: $('pName').value.trim(),
              phone: $('pPhone').value.replace(/\s/g, ''),
              governorate: $('pGov').value,
              area: $('pArea').value.trim(),
              address: $('pAddr').value.trim(),
              pieces: $('pPieces').value,
              preferredDate: $('pDate').value,
              notes: $('pNotes').value.trim()
            });
            U.toast('تم إرسال طلب الاستلام');
            $('pAddr').value = ''; $('pNotes').value = ''; $('pPieces').value = 1;
            load();
          } catch (e) {
            U.toast(e.message || 'تعذّر إرسال الطلب', 'warn');
          } finally { btn.disabled = false; }
        });

        load();
      }
    };
  }

  window.MS_MERCHANT = { home, shipments, newShipment, pickups };
})();

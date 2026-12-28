/* حاسبة الشحن — شاشة الكاونتر: بتحسب بس، مش بتعمل شحنة ولا بتسجّل أي مبلغ */
(function () {
  'use strict';
  const U = window.MS;
  const S = window.MS_STORE;

  const MAX_COD_DIGITS = 7;
  const MAX_WEIGHT = 200;

  /* اللي بيسعّر الشحنات هو اللي يشوف الحاسبة */
  function canPrice() {
    const me = S.me() || {};
    if (me.role === 'admin') return true;
    const perms = me.perms || [];
    return ['shipments.create', 'rates.manage', 'money.view'].some((k) => perms.indexOf(k) >= 0);
  }
  function canSetRates() {
    const me = S.me() || {};
    return me.role === 'admin' || (me.perms || []).indexOf('rates.manage') >= 0;
  }

  function page() {
    const me = S.me() || {};
    const isMerchant = me.role === 'merchant';
    const st = {
      options: null,
      gov: '',
      party: '',
      prepaid: false,
      codRaw: '',
      wRaw: '1',
      override: null,
      field: 'cod'
    };
    let seq = 0;
    let timer = null;

    const html =
      '<div class="calc">' +
        '<div class="calc-head"><h1 class="page-title">حاسبة الشحن</h1>' +
          '<div class="page-sub">' + (isMerchant
            ? 'احسب شحن أي أوردر بسعرك المتفق — مش بيتسجل ولا بيعمل شحنة'
            : 'حساب سريع — مش بيتسجل ولا بيعمل شحنة') + '</div></div>' +

        '<div class="calc-picks' + (isMerchant ? ' one' : '') + '">' +
          '<label class="calc-lab">المحافظة<select class="inp" id="kGov"></select></label>' +
          (isMerchant ? '' : '<label class="calc-lab">الجهة<select class="inp" id="kParty"></select></label>') +
        '</div>' +

        '<div class="seg calc-pay" id="kPay">' +
          '<button type="button" data-pay="cod" class="on">الدفع عند الاستلام</button>' +
          '<button type="button" data-pay="prepaid">مدفوع مقدم</button>' +
        '</div>' +

        '<div class="calc-result">' +
          '<div class="cr-total"><span id="kTotalLbl">الإجمالي</span><b id="kTotal">—</b></div>' +
          '<div class="cr-grid">' +
            '<div><span>سعر الشحن</span><b id="kFee">—</b><i id="kFeeSrc"></i></div>' +
            '<div><span>المندوب بيحصّل من العميل</span><b id="kCollect">—</b><i id="kCollectSrc"></i></div>' +
          '</div>' +
          '<div class="cr-note" id="kNote" hidden></div>' +
        '</div>' +

        '<div class="seg calc-which" id="kWhich">' +
          '<button type="button" data-f="cod" class="on">المبلغ المطلوب تحصيله</button>' +
          '<button type="button" data-f="weight">الوزن</button>' +
        '</div>' +
        '<div class="calc-display" id="kDisplay"><b id="kDispVal">0</b><span id="kDispUnit">ج.م</span></div>' +
        '<div class="keypad" id="kPad">' +
          ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) =>
            '<button type="button" data-k="' + n + '">' + n + '</button>').join('') +
          '<button type="button" data-k="00" class="fn" id="kFnKey">00</button>' +
          '<button type="button" data-k="0">0</button>' +
          '<button type="button" data-k="back" class="fn" id="kBack">مسح</button>' +
        '</div>' +

        (isMerchant ? '' : '<div class="calc-ovr">' +
          '<div class="ovr-head">' +
            '<div class="ovr-t">سعر مخصوص للمرة دي</div>' +
            '<button class="btn btn-sm" id="kOvrClear" hidden>رجّع سعر القائمة</button>' +
          '</div>' +
          '<div class="ovr-s">السعر اللي هنا للحساب بس — مش بيغيّر قائمة أسعارك ومش بيتسجل.</div>' +
          '<div class="inp-suffix"><input class="inp" id="kOvr" type="number" inputmode="numeric" min="0" max="9999" placeholder="اكتب سعر تاني لو عايز"><span class="sfx">ج.م</span></div>' +
          (canSetRates() ? '<button class="calc-link" id="kRateLink">تغيير سعر المحافظة في «أسعار الشحن»</button>' : '') +
        '</div>') +

        '<div class="calc-err" id="kErr" hidden></div>' +
      '</div>';

    /* ---------- قيم الحقول ---------- */
    const codVal = () => (st.prepaid ? 0 : (Number(st.codRaw) || 0));
    const wVal = () => {
      const n = Number(st.wRaw);
      return Number.isFinite(n) && n > 0 ? n : 1;
    };
    const money = (n) => U.money(n);

    /* ---------- رسم ---------- */
    function paintDisplay(root) {
      const val = root.querySelector('#kDispVal');
      const unit = root.querySelector('#kDispUnit');
      const fnKey = root.querySelector('#kFnKey');
      if (st.field === 'weight') {
        const shown = (st.wRaw === '' || Number(st.wRaw) === 0) ? '1' : st.wRaw;
        val.textContent = shown;
        unit.textContent = 'كجم';
        fnKey.textContent = '٫';
        fnKey.dataset.k = '.';
      } else {
        val.textContent = U.nfmt(codVal());
        unit.textContent = 'ج.م';
        fnKey.textContent = '00';
        fnKey.dataset.k = '00';
      }
      root.querySelectorAll('#kWhich button').forEach((b) => {
        b.classList.toggle('on', b.dataset.f === st.field);
        b.disabled = b.dataset.f === 'cod' && st.prepaid;
      });
    }

    function paintQuote(root, q) {
      root.querySelector('#kTotal').textContent = money(q.total);
      /* فوق ٥ كجم: الرقم مش سعر نهائي، والزيادة بالاتفاق مع المكتب */
      root.querySelector('#kTotalLbl').textContent = q.overWeight
        ? 'الإجمالي لحد ' + q.freeWeight + ' كجم'
        : 'الإجمالي';
      const feeEl = root.querySelector('#kFee');
      feeEl.textContent = money(q.fee);
      feeEl.classList.toggle('ovr', q.override != null);

      /* منين السعر — عشان مايتلخبطش سعر القائمة بسعر مخصوص */
      const src = root.querySelector('#kFeeSrc');
      if (q.override != null) {
        src.textContent = 'سعر مخصوص للمرة دي — القائمة ' + money(q.rate.fee);
      } else if (q.rate.agreed) {
        const lbl = isMerchant ? 'سعرك المتفق' : q.rate.label;
        src.textContent = lbl + (q.rate.diff ? ' — القائمة ' + money(q.rate.listFee) : '');
      } else if (q.party) {
        src.textContent = 'سعر المحافظة — مفيش سعر متفق للجهة';
      } else {
        src.textContent = 'من قائمة أسعار المحافظات';
      }

      root.querySelector('#kCollect').textContent = q.prepaid ? 'مدفوع مقدم' : money(q.cod);
      root.querySelector('#kCollectSrc').textContent = q.prepaid
        ? 'مفيش تحصيل من العميل'
        : (!q.party ? 'بيتحصّل من العميل عند التسليم'
          : (q.party.kind === 'merchant'
            ? (isMerchant ? 'هيوصلك ' + money(q.net) + ' بعد خصم الشحن'
              : 'التاجر هيوصله ' + money(q.net) + ' بعد خصم الشحن')
            : 'بسعر متفق مع الشركة'));

      const note = root.querySelector('#kNote');
      if (q.overWeight) {
        note.hidden = false;
        note.className = 'cr-note warn';
        note.textContent = 'الوزن ' + q.weight + ' كجم — السعر لحد ' + q.freeWeight +
          ' كجم بس، والزيادة فوق كده بالاتفاق مع المكتب. الرقم فوق مش سعر نهائي للشحنة دي.';
      } else {
        note.hidden = true;
        note.className = 'cr-note';
        note.textContent = '';
      }
      root.querySelector('#kErr').hidden = true;
    }

    function showErr(root, msg) {
      const el = root.querySelector('#kErr');
      el.hidden = false;
      el.textContent = msg || 'مش قادرين نحسب دلوقتي';
    }

    /* ---------- الحساب ---------- */
    function refresh(root) {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const my = ++seq;
        try {
          const q = await S.calcQuote({
            governorate: st.gov,
            party: st.party,
            weight: wVal(),
            cod: codVal(),
            prepaid: st.prepaid ? 1 : 0,
            fee: st.override
          });
          if (my !== seq) return;
          paintQuote(root, q);
        } catch (e) {
          if (my !== seq) return;
          showErr(root, e && e.message);
        }
      }, 160);
    }

    return {
      nav: 'calc', crumb: 'حاسبة الشحن', html,
      async bind(root) {
        /* القوائم من السيرفر: نفس أسعار المحافظات و«أسعار الشحن» اللي بيشتغل بيها النظام */
        let opts;
        try {
          opts = await S.calcOptions();
        } catch (e) {
          showErr(root, (e && e.message) || 'مش قادرين نحمّل الأسعار');
          return;
        }
        st.options = opts;
        st.gov = (opts.governorates[0] || {}).name || '';

        const govSel = root.querySelector('#kGov');
        govSel.innerHTML = opts.governorates.map((g) =>
          '<option value="' + U.esc(g.name) + '">' + U.esc(g.name) + ' — ' + U.nfmt(g.fee) + ' ج.م</option>').join('');

        const partySel = root.querySelector('#kParty');
        if (partySel) partySel.innerHTML = '<option value="">بدون جهة (سعر المحافظة)</option>' +
          (opts.merchants.length ? '<optgroup label="تجار">' + opts.merchants.map((m) =>
            '<option value="merchant:' + U.esc(m.id) + '">' + U.esc(m.name) + '</option>').join('') + '</optgroup>' : '') +
          (opts.companies.length ? '<optgroup label="شركات متعاقدة">' + opts.companies.map((c) =>
            '<option value="company:' + U.esc(c.id) + '">' + U.esc(c.name) + '</option>').join('') + '</optgroup>' : '');

        function syncRateLink() {
          const link = root.querySelector('#kRateLink');
          if (link) link.dataset.gov = st.gov;
        }

        govSel.addEventListener('change', () => {
          st.gov = govSel.value;
          syncRateLink();
          refresh(root);
        });
        if (partySel) partySel.addEventListener('change', () => {
          st.party = partySel.value;
          refresh(root);
        });

        /* الدفع عند الاستلام / مدفوع مقدم */
        root.querySelectorAll('#kPay button').forEach((b) => {
          b.addEventListener('click', () => {
            st.prepaid = b.dataset.pay === 'prepaid';
            root.querySelectorAll('#kPay button').forEach((x) => x.classList.toggle('on', x === b));
            if (st.prepaid && st.field === 'cod') st.field = 'weight';
            paintDisplay(root);
            refresh(root);
          });
        });

        /* أي خانة الكيبورد بيكتب فيها */
        root.querySelectorAll('#kWhich button').forEach((b) => {
          b.addEventListener('click', () => {
            if (b.disabled) return;
            st.field = b.dataset.f;
            paintDisplay(root);
          });
        });

        /* الكيبورد الكبير */
        root.querySelector('#kPad').addEventListener('click', (e) => {
          const btn = e.target.closest('button[data-k]');
          if (!btn) return;
          const k = btn.dataset.k;
          if (st.field === 'weight') {
            if (k === 'back') st.wRaw = st.wRaw.slice(0, -1) || '0';
            else if (k === '.') { if (st.wRaw.indexOf('.') < 0) st.wRaw = (st.wRaw || '0') + '.'; }
            else if (/^[0-9]+$/.test(k)) {
              const next = (st.wRaw === '0' ? '' : st.wRaw) + k;
              if (Number(next) <= MAX_WEIGHT) st.wRaw = next;
            }
            if (st.wRaw.length > 5) st.wRaw = st.wRaw.slice(0, 5);
          } else {
            if (st.prepaid) return;
            if (k === 'back') st.codRaw = st.codRaw.slice(0, -1);
            else if (/^[0-9]+$/.test(k)) {
              const next = (st.codRaw + k).replace(/^0+(?=\d)/, '');
              if (next.length <= MAX_COD_DIGITS) st.codRaw = next;
            }
          }
          paintDisplay(root);
          refresh(root);
        });

        /* السعر المخصوص للمرة دي */
        const ovr = root.querySelector('#kOvr');
        const clearBtn = root.querySelector('#kOvrClear');
        if (ovr && clearBtn) {
        ovr.addEventListener('input', () => {
          const raw = String(ovr.value || '').trim();
          if (raw === '') st.override = null;
          else st.override = Math.max(0, Math.min(9999, Math.round(Number(raw) || 0)));
          clearBtn.hidden = st.override == null;
          refresh(root);
        });
        clearBtn.addEventListener('click', () => {
          ovr.value = '';
          st.override = null;
          clearBtn.hidden = true;
          refresh(root);
        });
        }

        /* تغيير السعر الحقيقي من شاشة أسعار الشحن — مش من هنا */
        const link = root.querySelector('#kRateLink');
        if (link) {
          link.addEventListener('click', () => {
            location.hash = '#/rates/' + encodeURIComponent(st.gov);
          });
        }

        syncRateLink();
        paintDisplay(root);
        refresh(root);
      }
    };
  }

  window.MS_CALC = { page };
})();

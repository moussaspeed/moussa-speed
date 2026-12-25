/* إيصالات الاستلام والتسليم — مستندات للطباعة بهوية SHEAR */
(function () {
  'use strict';
  const S = window.MS_STORE;
  const U = window.MS;

  const LOGO = 'assets/icons/logo-primary.svg';

  /* رقم الإيصال مشتق من رقم البوليصة: ثابت، وبيتعاد طبعه بنفس الرقم دايمًا */
  const pickupNo = (id) => 'PR-' + id;
  const deliveryNo = (id) => 'DR-' + id;

  const num = (n) => new Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0));

  function head(title, no, dateIso, sub) {
    return '<div class="rc-head">' +
      '<img class="rc-logo" src="' + LOGO + '" alt="موسى سبيد — MOUSSA SPEED">' +
      '<div class="rc-head-l"><div class="rc-title">' + U.esc(title) + '</div>' +
      '<div class="rc-no">رقم الإيصال: <b dir="ltr">' + U.esc(no) + '</b></div>' +
      '<div class="rc-date">التاريخ: ' + U.d(dateIso) + '</div>' +
      (sub ? '<div class="rc-date">' + U.esc(sub) + '</div>' : '') + '</div></div>';
  }

  function foot(leftLabel, leftValue, rightLabel, rightValue) {
    return '<div class="rc-foot">' +
      '<div class="rc-sign"><div class="rc-sign-k">' + U.esc(leftLabel) + '</div>' +
      '<div class="rc-sign-line"></div>' + (leftValue ? '<div class="rc-sign-v">' + U.esc(leftValue) + '</div>' : '') + '</div>' +
      '<div class="rc-sign"><div class="rc-sign-k">' + U.esc(rightLabel) + '</div>' +
      '<div class="rc-sign-line"></div>' + (rightValue ? '<div class="rc-sign-v">' + U.esc(rightValue) + '</div>' : '') + '</div>' +
      '</div>';
  }

  /* ---------- إيصال استلام: التاجر بيسلّم شحنات للمكتب ---------- */
  function pickupHtml(shipments, opts) {
    const list = Array.isArray(shipments) ? shipments.filter(Boolean) : [shipments].filter(Boolean);
    if (!list.length) return '';
    const o = opts || {};
    const first = list[0];
    const merchant = S.merchantById(first.merchantId);
    const pieces = list.reduce((a, s) => a + (Number(s.pieces) || 0), 0);
    const collect = list.reduce((a, s) => a + (s.payment === 'prepaid' ? 0 : Number(s.cod) || 0), 0);
    const fees = list.reduce((a, s) => a + (Number(s.fee) || 0), 0);
    const receivedBy = o.receivedBy || (S.me() ? S.me().name : '');

    const rows = list.map((s, i) =>
      '<tr><td>' + (i + 1) + '</td>' +
      '<td class="mono" dir="ltr">' + U.esc(s.id) + '</td>' +
      '<td>' + U.esc(s.customerName) + '</td>' +
      '<td>' + U.esc(s.governorate) + '</td>' +
      '<td class="n">' + (Number(s.pieces) || 0) + '</td>' +
      '<td class="n">' + (s.payment === 'prepaid' ? 'مدفوع مقدم' : num(s.cod) + ' ج.م') + '</td>' +
      '<td class="n">' + num(s.fee) + ' ج.م</td></tr>').join('');

    return '<div class="rc">' +
      head('إيصال استلام شحنات', pickupNo(first.id), o.date || new Date().toISOString(),
        list.length > 1 ? list.length + ' شحنات' : '') +
      '<div class="rc-sec"><div class="rc-sec-t">بيانات التاجر</div>' +
      '<div class="rc-grid"><div><span class="k">التاجر</span><span class="v">' + U.esc(merchant ? merchant.name : '—') + '</span></div>' +
      '<div><span class="k">التليفون</span><span class="v mono" dir="ltr">' + U.esc(merchant && merchant.phone ? merchant.phone : '—') + '</span></div>' +
      '<div><span class="k">عدد الشحنات</span><span class="v">' + list.length + '</span></div>' +
      '<div><span class="k">عدد القطع</span><span class="v">' + pieces + '</span></div></div></div>' +
      '<table class="rc-tbl"><thead><tr><th>#</th><th>البوليصة</th><th>العميل</th><th>المحافظة</th>' +
      '<th>قطع</th><th>المطلوب تحصيله</th><th>سعر الشحن</th></tr></thead><tbody>' + rows + '</tbody>' +
      '<tfoot><tr><td colspan="4">الإجمالي</td><td class="n">' + pieces + '</td>' +
      '<td class="n">' + num(collect) + ' ج.م</td><td class="n">' + num(fees) + ' ج.م</td></tr></tfoot></table>' +
      '<div class="rc-totals"><div><span class="k">إجمالي المطلوب تحصيله</span><span class="v">' + num(collect) + ' ج.م</span></div>' +
      '<div><span class="k">إجمالي رسوم الشحن</span><span class="v">' + num(fees) + ' ج.م</span></div></div>' +
      foot('توقيع التاجر', merchant ? merchant.name : '', 'استلمها بالمكتب', receivedBy) +
      '<div class="rc-note">هذا الإيصال يثبت تسليم الشحنات المذكورة أعلاه لمكتب موسى سبيد، والأرقام المذكورة هي المسجّلة على النظام في تاريخ الإصدار.</div>' +
      '</div>';
  }

  /* ---------- إيصال تسليم: العميل بيستلم شحنته ---------- */
  function deliveryHtml(s, opts) {
    if (!s) return '';
    const o = opts || {};
    const merchant = S.merchantById(s.merchantId);
    const courier = S.courierById(s.courierId);
    const prepaid = s.payment === 'prepaid';
    const collected = prepaid ? 0 : Number(s.cod) || 0;

    return '<div class="rc">' +
      head('إيصال تسليم شحنة', deliveryNo(s.id), o.date || new Date().toISOString()) +
      '<div class="rc-track"><span class="k">رقم البوليصة</span><span class="v mono" dir="ltr">' + U.esc(s.id) + '</span></div>' +
      '<div class="rc-sec"><div class="rc-sec-t">بيانات المستلم</div>' +
      '<div class="rc-grid"><div><span class="k">العميل</span><span class="v">' + U.esc(s.customerName) + '</span></div>' +
      '<div><span class="k">التليفون</span><span class="v mono" dir="ltr">' + U.esc(s.phone) + '</span></div>' +
      '<div class="wide"><span class="k">العنوان</span><span class="v">' + U.esc((s.area && s.area !== s.governorate ? s.governorate + '، ' + s.area : s.governorate) + ' — ' + s.address) + '</span></div>' +
      '<div><span class="k">التاجر</span><span class="v">' + U.esc(merchant ? merchant.name : '—') + '</span></div>' +
      '<div><span class="k">عدد القطع</span><span class="v">' + (Number(s.pieces) || 0) + '</span></div>' +
      '<div><span class="k">الوزن</span><span class="v">' + s.weight + ' كجم</span></div>' +
      '<div><span class="k">المندوب</span><span class="v">' + U.esc(courier ? courier.name : '—') + '</span></div>' +
      '<div><span class="k">طريقة الدفع</span><span class="v">' + (prepaid ? 'مدفوع مقدمًا' : 'الدفع عند الاستلام') + '</span></div></div></div>' +
      '<div class="rc-cod"><div class="rc-cod-row"><span class="k">' + (prepaid ? 'المبلغ المحصّل' : 'المبلغ المحصّل نقدًا') + '</span>' +
      '<span class="v">' + num(collected) + ' ج.م</span></div>' +
      '<div class="rc-cod-note">' + (prepaid ? 'الشحنة مدفوعة مقدمًا — لا يوجد مبلغ للتحصيل.' : 'تم تحصيل المبلغ نقدًا عند التسليم.') + '</div></div>' +
      foot('توقيع العميل', s.customerName, 'المندوب', courier ? courier.name : '') +
      '<div class="rc-note">بالتوقيع أعلاه يقرّ العميل باستلام الشحنة المذكورة في حالة سليمة. أي ملاحظة على الشحنة تُكتب قبل التوقيع.</div>' +
      '</div>';
  }

  /* التسليم متاح لما الشحنة تكون في الطريق أو اتسلّمت بس */
  const canDeliver = (s) => !!s && (s.status === 'transit' || s.status === 'delivered');

  const A5 = '@page{size:A5 portrait;margin:0}';
  function printPickup(s) { U.printDoc(pickupHtml([s]), A5); }
  function printDelivery(s) {
    if (!canDeliver(s)) {
      U.toast('إيصال التسليم بيتطبع لما الشحنة تكون في الطريق أو اتسلّمت', 'warn');
      return false;
    }
    U.printDoc(deliveryHtml(s), A5);
    return true;
  }

  window.MS_RECEIPTS = { pickupHtml, deliveryHtml, pickupNo, deliveryNo, canDeliver, printPickup, printDelivery };
})();

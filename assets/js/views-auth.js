/* شاشة الدخول + بوابة التاجر (هوك للمرحلة الجاية) */
(function () {
  'use strict';
  const U = window.MS;

  function mark() {
    return '<div class="auth-mark">' + U.icon('speed') + '</div>' +
      '<div class="auth-brand"><div class="bn">موسى سبيد</div><div class="bl">MOUSSA SPEED</div></div>';
  }

  function login() {
    return '<div class="auth-wrap"><div class="auth-card">' +
      '<div class="auth-top">' + mark() + '</div>' +
      '<div class="auth-title">تسجيل الدخول</div>' +
      '<div class="auth-sub">ادخل برقم الموبايل والرقم السري بتاعك</div>' +
      '<form id="loginForm" autocomplete="off">' +
      '<label class="auth-field"><span>رقم الموبايل أو اسم المستخدم</span>' +
      '<input id="lgId" class="inp" inputmode="text" autocomplete="username" placeholder="01xxxxxxxxx" dir="ltr"></label>' +
      '<label class="auth-field"><span>الرقم السري</span>' +
      '<input id="lgPin" class="inp" type="password" inputmode="numeric" autocomplete="current-password" placeholder="••••" dir="ltr"></label>' +
      '<div class="auth-err" id="lgErr"></div>' +
      '<button class="btn btn-primary auth-btn" type="submit" id="lgBtn">دخول</button>' +
      '</form>' +
      '<details class="auth-demo"><summary>حسابات للتجربة</summary>' +
      '<div class="demo-row"><b>الإدارة</b><span>01000000000 · 1234</span></div>' +
      '<div class="demo-row"><b>مندوب (محمود سيد)</b><span>01012340001 · 1111</span></div>' +
      '<div class="demo-row"><b>تاجر (متجر الياسمين)</b><span>m1 · 9001</span></div>' +
      '<div class="demo-note">غيّر الأرقام دي قبل التشغيل الحقيقي.</div>' +
      '</details>' +
      '</div></div>';
  }

  function bindLogin(root, onDone) {
    const form = root.querySelector('#loginForm');
    const err = root.querySelector('#lgErr');
    const btn = root.querySelector('#lgBtn');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const id = root.querySelector('#lgId').value.trim();
      const pin = root.querySelector('#lgPin').value.trim();
      if (!id || !pin) { err.textContent = 'اكتب رقم الموبايل والرقم السري'; return; }
      btn.disabled = true;
      btn.textContent = 'بيدخل…';
      try {
        await window.MS_STORE.login(id, pin);
        onDone();
      } catch (ex) {
        err.textContent = ex.message || 'تعذّر الدخول';
        btn.disabled = false;
        btn.textContent = 'دخول';
      }
    });
    const first = root.querySelector('#lgId');
    if (first) first.focus();
  }

  /* بوابة التاجر: هتتبني في المرحلة الجاية */
  function merchant() {
    const db = window.MS_STORE.get();
    const mine = db.shipments;
    const open = mine.filter((s) => s.status !== 'delivered' && s.status !== 'returned').length;
    return '<div class="auth-wrap"><div class="auth-card auth-wide">' +
      '<div class="auth-top">' + mark() + '</div>' +
      '<div class="auth-title">بوابة التاجر</div>' +
      '<div class="auth-sub">أهلًا ' + U.esc(db.me.name) + '</div>' +
      '<div class="m-summary" style="margin:18px 0">' +
      '<div class="m-sum"><div class="k">شحناتك</div><div class="v">' + mine.length + '</div></div>' +
      '<div class="m-sum"><div class="k">شغّالة حاليًا</div><div class="v">' + open + '</div></div>' +
      '</div>' +
      '<div class="auth-note">شاشات التاجر (الشحنات، كشف الحساب، التحصيلات) هتتفتح في المرحلة الجاية. ' +
      'الحساب شغّال دلوقتي وبيشوف شحناته هو بس — جرّب تفتح أي شحنة مش بتاعتك وهتلاقي السيرفر رافض.</div>' +
      '<button class="btn auth-btn" id="lgOut">تسجيل الخروج</button>' +
      '</div></div>';
  }

  function bindMerchant(root, onOut) {
    const b = root.querySelector('#lgOut');
    if (b) b.addEventListener('click', onOut);
  }

  window.MS_AUTH = { login, bindLogin, merchant, bindMerchant };
})();

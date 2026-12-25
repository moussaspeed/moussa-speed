/* شاشة المستخدمين: إضافة وإدارة حسابات الإدارة والمناديب والتجار */
(function () {
  'use strict';
  const S = window.MS_STORE;
  const U = window.MS;

  const ROLE_LABEL = { admin: 'إدارة', courier: 'مندوب', merchant: 'تاجر' };

  function loginOf(u) {
    return u.role === 'courier' ? (u.phone || '—') : (u.username || '—');
  }

  function dtxt(iso) {
    if (!iso) return 'لسه ما دخلش';
    return U.d(iso) + ' — ' + U.t(iso);
  }

  function row(u) {
    return '<tr data-id="' + U.esc(u.id) + '">' +
      '<td><div class="person"><div class="avatar" style="width:30px;height:30px;border-radius:9px;font-size:11px">' +
      U.esc((u.name || '؟').slice(0, 2)) + '</div><div><div class="nm" style="font-size:12.5px">' +
      U.esc(u.name) + '</div><div class="sb">' + U.esc(u.id) + '</div></div></div></td>' +
      '<td><span class="pill ' + (u.role === 'admin' ? 'plain' : u.role === 'courier' ? 'transit' : 'ready') + '">' +
      ROLE_LABEL[u.role] + '</span></td>' +
      '<td class="td-muted" dir="ltr" style="text-align:end">' + U.esc(loginOf(u)) + '</td>' +
      '<td>' + (u.active
        ? '<span class="pill delivered"><i></i>شغّال</span>'
        : '<span class="pill returned"><i></i>موقوف</span>') + '</td>' +
      '<td class="td-muted" style="font-size:11.5px">' + U.esc(dtxt(u.lastLoginAt)) + '</td>' +
      '<td style="width:230px"><div style="display:flex;gap:6px;justify-content:flex-end">' +
      '<button class="btn btn-sm" data-act="edit">تعديل</button>' +
      '<button class="btn btn-sm" data-act="pin">الرقم السري</button>' +
      (u.role === 'admin' ? '' :
        '<button class="btn btn-sm' + (u.active ? ' btn-danger' : '') + '" data-act="toggle">' +
        (u.active ? 'إيقاف' : 'تفعيل') + '</button>') +
      '</div></td></tr>';
  }

  function users() {
    const db = S.get();
    const html = '<div class="page-head"><div><h1 class="page-title">المستخدمون</h1>' +
      '<div class="page-sub">كل الحسابات اللي بتدخل النظام — الإدارة، المناديب، والتجار. كل عملية هنا بتتسجل في سجل الحركات.</div></div>' +
      '<div class="actions"><button class="btn btn-primary" id="newUser">' + U.icon('plus') + 'مستخدم جديد</button></div></div>' +
      '<div class="card"><div class="card-head"><h3 class="card-title">الحسابات</h3><span class="spacer"></span>' +
      '<span class="pill plain" id="uCount">…</span></div>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>الاسم</th><th>النوع</th>' +
      '<th style="text-align:end">بيدخل بـ</th><th>الحالة</th><th>آخر دخول</th><th></th></tr></thead>' +
      '<tbody id="uBody"><tr><td colspan="6" class="td-muted">بنحمّل…</td></tr></tbody></table></div></div>' +
      '<div class="card" style="margin-top:14px"><div class="card-body" style="font-size:12px;color:var(--muted);line-height:1.9">' +
      '<b style="color:var(--gold)">إزاي الحسابات بتشتغل:</b> المندوب بيدخل برقم موبايله والرقم السري. ' +
      'التاجر بيدخل باسم مستخدم والرقم السري. الرقم السري من ٤ لـ ٨ أرقام، وبيتخزن مشفّر — ' +
      'لو حد نسي رقمه، الإدارة بتعمله رقم جديد من هنا والحساب بيخرج من كل الأجهزة.' +
      '</div></div>';

    return {
      nav: 'users', crumb: 'المستخدمون', html,
      bind(root) {
        load(root);
        const nb = root.querySelector('#newUser');
        if (nb) nb.addEventListener('click', () => createModal());
      }
    };
  }

  async function load(root) {
    const body = root.querySelector('#uBody');
    const count = root.querySelector('#uCount');
    try {
      const r = await S.users();
      const list = r.users || [];
      count.textContent = list.length + ' حساب';
      body.innerHTML = list.length ? list.map(row).join('') : '<tr><td colspan="6" class="td-muted">مفيش حسابات</td></tr>';
      body.querySelectorAll('tr[data-id]').forEach((tr) => {
        const u = list.find((x) => x.id === tr.dataset.id);
        tr.querySelectorAll('button[data-act]').forEach((b) => {
          b.addEventListener('click', () => {
            const act = b.dataset.act;
            if (act === 'edit') editModal(u);
            else if (act === 'pin') pinModal(u);
            else if (act === 'toggle') toggleUser(u);
          });
        });
      });
    } catch (e) {
      body.innerHTML = '<tr><td colspan="6" class="td-muted">' + U.esc(e.message || 'تعذّر التحميل') + '</td></tr>';
    }
  }

  function field(id, label, value, opts) {
    const o = opts || {};
    return '<label style="display:block;margin-bottom:10px"><div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">' +
      label + '</div><input class="inp" id="' + id + '" value="' + U.esc(value || '') + '"' +
      (o.type ? ' type="' + o.type + '"' : '') +
      (o.dir ? ' dir="' + o.dir + '"' : '') +
      (o.ph ? ' placeholder="' + U.esc(o.ph) + '"' : '') +
      (o.maxlength ? ' maxlength="' + o.maxlength + '"' : '') +
      ' style="width:100%"></label>';
  }

  function errBox(id) {
    return '<div id="' + id + '" style="display:none;color:#F87171;font-size:12px;margin-top:4px"></div>';
  }

  function showErr(scrim, id, msg) {
    const el = scrim.querySelector('#' + id);
    if (!el) return;
    el.textContent = msg;
    el.style.display = 'block';
  }

  function createModal() {
    let role = 'courier';
    const body = '<div style="display:flex;gap:8px;margin-bottom:14px">' +
      '<button class="btn" data-role="courier" id="rC">مندوب</button>' +
      '<button class="btn" data-role="merchant" id="rM">تاجر</button></div>' +
      '<div id="cFields">' +
      field('cName', 'الاسم', '', { ph: 'اسم المندوب أو التاجر' }) +
      field('cPhone', 'رقم الموبايل (بيتسجل بيه الدخول)', '', { dir: 'ltr', ph: '01xxxxxxxxx', maxlength: 11 }) +
      field('cZone', 'المنطقة (اختياري)', '', { ph: 'مثال: مدينة نصر' }) +
      field('cPin', 'الرقم السري اللي هيدخل بيه (٤-٨ أرقام)', '', { dir: 'ltr', type: 'password', maxlength: 8 }) +
      '</div>' + errBox('cErr');
    const foot = '<button class="btn" id="cCancel">إلغاء</button>' +
      '<button class="btn btn-primary" id="cSave">إنشاء الحساب</button>';

    U.modal('مستخدم جديد', body, foot, (scrim, close) => {
      const setRole = (r) => {
        role = r;
        scrim.querySelector('#rC').className = 'btn' + (r === 'courier' ? ' btn-primary' : '');
        scrim.querySelector('#rM').className = 'btn' + (r === 'merchant' ? ' btn-primary' : '');
        scrim.querySelector('#cFields').innerHTML = r === 'courier'
          ? field('cName', 'الاسم', scrim.querySelector('#cName') ? scrim.querySelector('#cName').value : '', { ph: 'اسم المندوب' }) +
            field('cPhone', 'رقم الموبايل (بيتسجل بيه الدخول)', '', { dir: 'ltr', ph: '01xxxxxxxxx', maxlength: 11 }) +
            field('cZone', 'المنطقة (اختياري)', '', { ph: 'مثال: مدينة نصر' }) +
            field('cPin', 'الرقم السري اللي هيدخل بيه (٤-٨ أرقام)', '', { dir: 'ltr', type: 'password', maxlength: 8 })
          : field('cName', 'اسم التاجر / المتجر', scrim.querySelector('#cName') ? scrim.querySelector('#cName').value : '', { ph: 'مثال: متجر الياسمين' }) +
            field('cPhone', 'تليفون التاجر (اختياري)', '', { dir: 'ltr', ph: '01xxxxxxxxx', maxlength: 11 }) +
            field('cUser', 'اسم المستخدم للدخول (إنجليزي)', '', { dir: 'ltr', ph: 'yasmine' }) +
            field('cPin', 'الرقم السري اللي هيدخل بيه (٤-٨ أرقام)', '', { dir: 'ltr', type: 'password', maxlength: 8 });
      };
      scrim.querySelector('#rC').addEventListener('click', () => setRole('courier'));
      scrim.querySelector('#rM').addEventListener('click', () => setRole('merchant'));
      scrim.querySelector('#cCancel').addEventListener('click', close);
      scrim.querySelector('#cSave').addEventListener('click', async () => {
        const v = (id) => { const el = scrim.querySelector('#' + id); return el ? el.value.trim() : ''; };
        const payload = { role, name: v('cName'), pin: v('cPin') };
        if (role === 'courier') { payload.phone = v('cPhone'); payload.zone = v('cZone'); }
        else { payload.username = v('cUser'); payload.phone2 = v('cPhone'); }
        const btn = scrim.querySelector('#cSave');
        btn.disabled = true;
        try {
          const r = await S.createUser(payload);
          close();
          U.toast('تم إنشاء حساب ' + r.user.name);
          U.render();
        } catch (e) {
          btn.disabled = false;
          showErr(scrim, 'cErr', e.message || 'حصل خطأ');
        }
      });
    });
  }

  function editModal(u) {
    const body = field('eName', 'الاسم', u.name) +
      (u.role === 'courier'
        ? field('eLogin', 'رقم الموبايل (بيتسجل بيه الدخول)', u.phone, { dir: 'ltr', maxlength: 11 })
        : field('eLogin', 'اسم المستخدم للدخول', u.username, { dir: 'ltr' })) +
      errBox('eErr');
    const foot = '<button class="btn" id="eCancel">إلغاء</button>' +
      '<button class="btn btn-primary" id="eSave">حفظ التعديل</button>';
    U.modal('تعديل: ' + u.name, body, foot, (scrim, close) => {
      scrim.querySelector('#eCancel').addEventListener('click', close);
      scrim.querySelector('#eSave').addEventListener('click', async () => {
        const payload = { name: scrim.querySelector('#eName').value.trim() };
        const login = scrim.querySelector('#eLogin').value.trim();
        if (u.role === 'courier') payload.phone = login; else payload.username = login;
        const btn = scrim.querySelector('#eSave');
        btn.disabled = true;
        try {
          await S.updateUser(u.id, payload);
          close();
          U.toast('تم حفظ التعديل');
          U.render();
        } catch (e) {
          btn.disabled = false;
          showErr(scrim, 'eErr', e.message || 'حصل خطأ');
        }
      });
    });
  }

  function pinModal(u) {
    const body = '<div style="font-size:12.5px;color:var(--muted);line-height:1.8;margin-bottom:12px">' +
      'هتعمل رقم سري جديد لـ <b style="color:var(--fg)">' + U.esc(u.name) + '</b>. ' +
      'الحساب هيتقفل من كل الأجهزة اللي داخلة بيه دلوقتي، وهيدخل بالرقم الجديد.</div>' +
      field('pPin', 'الرقم السري الجديد (٤-٨ أرقام)', '', { dir: 'ltr', type: 'password', maxlength: 8 }) +
      errBox('pErr');
    const foot = '<button class="btn" id="pCancel">إلغاء</button>' +
      '<button class="btn btn-primary" id="pSave">تغيير الرقم السري</button>';
    U.modal('الرقم السري', body, foot, (scrim, close) => {
      scrim.querySelector('#pCancel').addEventListener('click', close);
      scrim.querySelector('#pSave').addEventListener('click', async () => {
        const btn = scrim.querySelector('#pSave');
        btn.disabled = true;
        try {
          await S.setUserPin(u.id, scrim.querySelector('#pPin').value.trim());
          close();
          U.toast('تم تغيير الرقم السري');
        } catch (e) {
          btn.disabled = false;
          showErr(scrim, 'pErr', e.message || 'حصل خطأ');
        }
      });
    });
  }

  function toggleUser(u) {
    const off = u.active;
    U.modal(off ? 'إيقاف الحساب' : 'تفعيل الحساب',
      '<div style="font-size:12.5px;color:var(--muted);line-height:1.9">' +
      (off
        ? 'هيوقف <b style="color:var(--fg)">' + U.esc(u.name) + '</b> من الدخول على النظام فورًا، وهيتقفل من أي جهاز داخل بيه. الشحنات والفلوس اللي عليه مش هتتأثر، وتقدر ترجّعه في أي وقت.'
        : 'هيرجّع <b style="color:var(--fg)">' + U.esc(u.name) + '</b> يقدر يدخل النظام تاني بنفس الرقم السري.') +
      '</div>' + errBox('tErr'),
      '<button class="btn" id="tCancel">إلغاء</button>' +
      '<button class="btn btn-primary" id="tOk">' + (off ? 'إيقاف' : 'تفعيل') + '</button>',
      (scrim, close) => {
        scrim.querySelector('#tCancel').addEventListener('click', close);
        scrim.querySelector('#tOk').addEventListener('click', async () => {
          const btn = scrim.querySelector('#tOk');
          btn.disabled = true;
          try {
            await S.updateUser(u.id, { active: !u.active });
            close();
            U.toast(off ? 'تم إيقاف الحساب' : 'تم تفعيل الحساب');
            U.render();
          } catch (e) {
            btn.disabled = false;
            showErr(scrim, 'tErr', e.message || 'حصل خطأ');
          }
        });
      });
  }

  window.MS_USERS = { users };
})();

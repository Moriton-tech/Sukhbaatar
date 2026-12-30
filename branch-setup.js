/* Салбарын нэвтрэлт: нууц үгийг сервер шалгана */
(function () {
  'use strict';
  var U = window.BRANCH.ls + 'user', US = window.BRANCH.ls + 'users';
  window.doLogin = function () {
    var n = document.getElementById('login-user'), p = document.getElementById('login-pw'), e = document.getElementById('login-err'), b = document.getElementById('login-btn');
    if (!n.value.trim()) { e.textContent = 'Нэвтрэх нэрээ бичнэ үү'; return; } if (!p.value) { e.textContent = 'Нууц үг оруулна уу'; return; }
    if (!window.__brLogin) { e.textContent = 'Интернэт холболтоо шалгаад дахин нээнэ үү.'; return; }
    b.disabled = true; e.textContent = '';
    window.__brLogin(n.value, p.value).then(function (r) {
      var us = r.users.map(function (u) { delete u.pwHash; delete u.pw; return u; });
      if (r.me.core && !us.some(function (u) { return u.name === 'Админ'; })) us.push({ name: 'Админ', role: 'Админ', pages: ALL_PAGES.map(function (x) { return x.id; }).filter(function (x) { return x !== 'my'; }), labEdit: true, dxApprove: false, editData: true, ms: Date.now() });
      localStorage.setItem(US, JSON.stringify(us)); localStorage.setItem(U, JSON.stringify({ name: r.me.name, role: r.me.role, loginAt: Date.now() })); p.value = ''; location.reload();
    }).catch(function (x) { b.disabled = false; e.textContent = x.message; p.value = ''; });
  };
  window.logout = function () { if (!confirm('Гарах уу?')) return; window.__brLogout().then(function () { location.reload(); }, function (e) { toast(e.message, 'err'); }); };
  var pw = document.getElementById('login-pw'), nm = document.getElementById('login-user');
  [pw, nm].forEach(function (x) { x.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); window.doLogin(); } }, true); });
  /* үндсэн админы эрхийг анхны нэвтрэлтээр салбарын жагсаалтад бүртгэнэ */
  window.addEventListener('firebase-ready', function () { try { var me = STATE.user; if (!me || me.name !== 'Админ') return; window.__fbDocIfExists('users', 'Админ').then(function (d) { if (d) return; var u = (STATE.users || []).filter(function (x) { return x.name === 'Админ'; })[0]; if (u) window.__fbSetDoc(window.__fbColDoc('users', 'Админ'), Object.assign({}, u, { _updatedAt: Date.now(), _writer: 'setup' })); }); } catch (e) { console.error(e); } });
})();

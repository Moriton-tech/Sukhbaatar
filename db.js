/* Салбарын мэдээллийн сан: Supabase (moriton-core). Програмын бусад хэсэг window.__fb* нэрээр дууддаг тул нэрсийг хэвээр үлдээв.
   Нэвтрэлтийг сервер шалгана. Сервер зөвхөн энэ салбарын бичлэгийг өгнө. */
(function () {
  'use strict';
  var B = window.BRANCH, PX = B.ls, sup = window.supabase;
  function errEl(t) { var e = document.getElementById('login-err'); if (e) e.textContent = t; }
  if (!sup) { document.addEventListener('DOMContentLoaded', function () { errEl('Интернэт холболтоо шалгаад дахин нээнэ үү.'); }); return; }
  var sb = sup.createClient(B.url, B.key, { auth: { storageKey: PX + 'auth', persistSession: true, autoRefreshToken: true } });
  var hasSession = false; try { hasSession = !!localStorage.getItem(PX + 'auth'); if (!hasSession) localStorage.removeItem(PX + 'user'); } catch (e) {}
  var clone = function (o) { return o == null ? o : JSON.parse(JSON.stringify(o)); };
  var store = {}, revs = {}, last = 0, cL = [], dL = [], me = null, queue = {}, started = false, online = null;
  try { queue = JSON.parse(localStorage.getItem(PX + 'queue') || '{}') || {}; } catch (e) {}
  function saveQueue() { try { localStorage.setItem(PX + 'queue', JSON.stringify(Object.keys(queue).reduce(function (o, k) { o[k] = { c: queue[k].c, i: queue[k].i, d: queue[k].d, x: queue[k].x }; return o; }, {}))); } catch (e) {} }
  function col(c) { return store[c] || (store[c] = {}); }
  function conn(ok) { if (online === ok) return; online = ok; try { if (window.__fbNoteConn) window.__fbNoteConn(!ok); } catch (e) {} }

  function cmp(a, op, b) { switch (op) { case '==': return a === b; case '!=': return a !== b; case '>=': return a >= b; case '<=': return a <= b; case '>': return a > b; case '<': return a < b; case 'in': return Array.isArray(b) && b.indexOf(a) >= 0; case 'array-contains': return Array.isArray(a) && a.indexOf(b) >= 0; } return true; }
  function run(c, s) {
    var ds = Object.keys(col(c)).map(function (id) { return { id: id, data: col(c)[id] }; });
    (s.where || []).forEach(function (w) { ds = ds.filter(function (d) { var v = d.data[w[0]]; return v !== undefined && cmp(v, w[1], w[2]); }); });
    if (s.orderField) { var f = s.orderField, k = s.dir === 'asc' ? 1 : -1; ds = ds.filter(function (d) { return d.data[f] !== undefined; }).sort(function (a, b) { var x = a.data[f], y = b.data[f]; return x < y ? -k : x > y ? k : 0; }); }
    return s.limitN ? ds.slice(0, s.limitN) : ds;
  }
  function Snap(c, id) { var d = col(c)[id]; return { id: id, exists: function () { return d !== undefined; }, data: function () { return clone(d); } }; }
  function safe(f) { try { f(); } catch (e) { console.error('[DB]', e); } }
  /* changed = {col: {id: 1}} */
  function notify(changed) {
    cL.forEach(function (L) {
      var ids = changed[L.c]; if (!ids) return;
      var now = run(L.c, L.s).map(function (d) { return d.id; }), set = {}, ch = []; now.forEach(function (i) { set[i] = 1; });
      Object.keys(ids).forEach(function (i) { if (set[i]) ch.push({ type: L.ids[i] ? 'modified' : 'added', docId: i, data: clone(col(L.c)[i]) }); });
      Object.keys(L.ids).forEach(function (i) { if (!set[i]) ch.push({ type: 'removed', docId: i, data: {} }); });
      now.forEach(function (i) { if (!L.ids[i] && !ids[i]) ch.push({ type: 'added', docId: i, data: clone(col(L.c)[i]) }); });
      L.ids = set; if (ch.length) setTimeout(function () { safe(function () { L.cb(ch, now, false, false, false); }); }, 0);
    });
    dL.forEach(function (L) { if (changed[L.c] && changed[L.c][L.i]) setTimeout(function () { safe(function () { L.cb(Snap(L.c, L.i)); }); }, 0); });
  }
  function apply(rows, quiet) {
    var ch = {}, n = 0;
    rows.forEach(function (r) {
      var k = r.col + '\n' + r.id, rev = Number(r.rev); if (rev > last) last = rev;
      if (revs[k] >= rev || queue[k]) return;           // мэдэгдэж байгаа, эсвэл энд хараахан илгээгдээгүй өөрчлөлттэй
      revs[k] = rev; if (r.deleted) { if (col(r.col)[r.id] === undefined) return; delete col(r.col)[r.id]; } else col(r.col)[r.id] = r.data;
      (ch[r.col] || (ch[r.col] = {}))[r.id] = 1; n++;
    });
    if (n && !quiet) notify(ch);
  }
  function fetchFrom(rev, quiet) {
    return sb.from('branch_docs').select('col,id,data,deleted,rev').eq('branch_id', B.id).gt('rev', rev).order('rev', { ascending: true }).limit(1000).then(function (r) {
      if (r.error) throw r.error; apply(r.data, quiet);
      return r.data.length >= 1000 ? fetchFrom(Number(r.data[r.data.length - 1].rev), quiet) : null;
    });
  }
  var busy = null, again = false;
  function sync() { if (!started) return Promise.resolve(); if (busy) { again = true; return busy; } busy = fetchFrom(Math.max(0, last - 200)).then(function () { conn(true); }, function () { conn(false); }).then(function () { busy = null; if (again) { again = false; return sync(); } }); return busy; }

  /* бичих: сүлжээ тасарвал хадгалаад дахин илгээнэ */
  function send(k) {
    var q = queue[k]; if (!q || q.busy) return; q.busy = true;
    sb.from('branch_docs').upsert({ branch_id: B.id, col: q.c, id: q.i, data: q.d, deleted: !!q.x }, { onConflict: 'branch_id,col,id' }).select('rev').then(function (r) {
      q.busy = false;
      if (r.error) {
        if (!r.error.code || /fetch|network/i.test(r.error.message || '')) { conn(false); return; }   // дараа дахин
        if (/^PGRST30|^401/.test(r.error.code)) { sb.auth.refreshSession(); return; }
        if (queue[k] === q) { delete queue[k]; saveQueue(); } delete revs[k]; (q.no || []).forEach(function (f) { f(new Error(r.error.message)); }); last = 0; sync(); return;
      }
      conn(true); revs[k] = Number(r.data[0].rev); if (queue[k] === q) { delete queue[k]; saveQueue(); } (q.ok || []).forEach(function (f) { f(); }); if (queue[k]) send(k);
    }, function () { q.busy = false; conn(false); });
  }
  function write(c, i, d, x) {
    i = String(i); var k = c + '\n' + i, ch = {}, old = clone(col(c)[i]) || {}; if (x) delete col(c)[i]; else col(c)[i] = clone(d);
    ch[c] = {}; ch[c][i] = 1; notify(ch);
    return new Promise(function (ok, no) { var p = queue[k]; queue[k] = { c: c, i: i, d: x ? old : clone(d), x: x, ok: [ok], no: [no] }; if (p) { queue[k].ok = (p.ok || []).concat(ok); queue[k].no = (p.no || []).concat(no); } saveQueue(); if (p && p.busy) { var t = setInterval(function () { if (!p.busy) { clearInterval(t); send(k); } }, 50); } else send(k); });
  }
  setInterval(function () { if (started) Object.keys(queue).forEach(send); }, 5000);
  window.addEventListener('beforeunload', function (e) { if (Object.keys(queue).length) { e.preventDefault(); e.returnValue = ''; } });

  /* ── програмын дууддаг нэрс ── */
  window.__fbDeviceId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  window.__fbColDoc = function (c, i) { return { c: c, i: String(i) }; };
  window.__fbDocFor = function (k) { return { c: 'clinic', i: k }; };
  window.__fbSetDoc = function (r, d) { return write(r.c, r.i, d, false); };
  window.__fbDeleteDoc = function (r) { return write(r.c, r.i, null, true); };
  window.__fbGetDoc = function (r) { return sync().then(function () { return Snap(r.c, r.i); }); };
  window.__fbColQuery = function (c) { return sync().then(function () { return Object.keys(col(c)).map(function (i) { return Snap(c, i); }); }); };
  window.__fbQuery = function (c, w, o) { o = o || {}; return sync().then(function () { return { docs: run(c, { where: w, orderField: o.orderField, dir: o.dir || 'asc', limitN: o.limitN }).map(function (d) { return clone(d.data); }), fromCache: online === false }; }); };
  window.__fbDocIfExists = function (c, i) { var d = col(c)[i]; return Promise.resolve(d === undefined ? null : clone(d)); };
  window.__fbColListen = function (c, cb, onErr, o) {
    var w = o && o.orderField && o.limitN, L = { c: c, cb: cb, ids: {}, s: { where: o && o.where, orderField: w ? o.orderField : null, limitN: w ? o.limitN : null } }, ds = run(c, L.s);
    ds.forEach(function (d) { L.ids[d.id] = 1; }); cL.push(L);
    var first = ds.map(function (d) { return { type: 'added', docId: d.id, data: clone(d.data) }; });
    /* энэ төхөөрөмж дээр үлдсэн ч сервер дээр байхгүй (өөр газар устгасан) бичлэгийг хасна; илгээгдээгүй нь col()-д байгаа тул хасагдахгүй */
    try { if (c === 'users') { var nm = {}; Object.keys(col(c)).forEach(function (i) { nm[col(c)[i].name] = 1; }); STATE.users = STATE.users.filter(function (u) { return nm[u.name] || (me && u.name === me.name); }); } else (STATE[c] || []).forEach(function (r) { if (r && r.id && col(c)[String(r.id)] === undefined) first.push({ type: 'removed', docId: String(r.id), data: {} }); }); } catch (e) {}
    setTimeout(function () { safe(function () { if (window.__fbNoteConn) window.__fbNoteConn(online === false); }); safe(function () { cb(first, Object.keys(L.ids), true, false, true); }); }, 0);
    return function () { cL = cL.filter(function (x) { return x !== L; }); };
  };
  window.__fbDocListen = window.__fbOnSnapshot = function (r, cb) { var L = { c: r.c, i: r.i, cb: cb }; dL.push(L); setTimeout(function () { safe(function () { cb(Snap(r.c, r.i)); }); }, 0); return function () { dL = dL.filter(function (x) { return x !== L; }); }; };
  window.__fbEnsureAuth = function () { return sb.auth.getSession().then(function (r) { if (!r.data.session) throw new Error('Дахин нэвтэрнэ үү'); return r.data.session.user.id; }); };
  window.__fbTokenCheck = function () { return sb.auth.getSession().then(function (r) { return r.data.session ? { ok: true, expires: new Date(r.data.session.expires_at * 1000).toISOString() } : { ok: false, reason: 'нэвтрэлт байхгүй' }; }); };
  var bucket = function () { return sb.storage.from('branch-files'); }, full = function (p) { return B.id + '/' + p; };
  window.__fbUploadImage = function (path, dataUrl) {
    var m = /^data:([^;]+);base64,(.*)$/.exec(dataUrl), s = atob(m[2]), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return bucket().upload(full(path), new Blob([u], { type: m[1] }), { contentType: m[1], upsert: true }).then(function (r) { if (r.error) throw r.error; return bucket().createSignedUrl(full(path), 315360000); }).then(function (r) { if (r.error) throw r.error; return r.data.signedUrl; });
  };
  window.__fbDeletePath = function (p) { return bucket().remove([full(p)]).then(function (r) { if (r.error) throw r.error; }); };
  window.__fbDeleteImageByUrl = function (url) { var m = /\/branch-files\/([^?]+)/.exec(String(url)); return m ? bucket().remove([decodeURIComponent(m[1])]).then(function () {}, function () {}) : Promise.resolve(); };
  window.__fbAuthInfo = function () { return { ready: !!window.__fbReady, uid: me ? me.name : null, anonymous: false, bucket: 'branch-files', projectId: 'moriton-core', online: navigator.onLine }; };
  window.__fbPersistenceCheck = function () { return Promise.resolve({ ok: true, detail: 'Supabase' }); };
  window.__fbResetCache = function () { return Promise.resolve(); };

  /* ── нэвтрэлт ── */
  function login(name) {
    var n = String(name).trim().replace(/\s+/g, ' '); if (/^\d{8}$/.test(n)) return Promise.resolve('u' + n);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(B.id + '|' + n.toLowerCase())).then(function (b) { return 'b' + Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join('').slice(0, 24); });
  }
  function rpc(f, a) { a.p_branch = B.id; return sb.rpc(f, a).then(function (r) { if (r.error) throw new Error(String(r.error.message).replace(/^[A-Z_]+: /, '')); return r.data; }); }
  window.__brLogin = function (name, pw) {
    return login(name).then(function (l) { return sb.auth.signInWithPassword({ email: l + '@moriton.mn', password: pw }); }).then(function (r) {
      if (r.error) throw new Error(/invalid login/i.test(r.error.message) ? 'Нэр эсвэл нууц үг буруу байна' : /fetch|network/i.test(r.error.message) ? 'Сервертэй холбогдож чадсангүй' : r.error.message);
      return rpc('branch_me', {});
    }).then(function (m) { if (!m) return sb.auth.signOut().then(function () { throw new Error('Танд энэ салбарт нэвтрэх эрх алга'); }); me = m; return fetchFrom(0, true).then(function () { return { me: m, users: Object.keys(col('users')).map(function (i) { return clone(col('users')[i]); }) }; }); });
  };
  window.__brLogout = function () { return (Object.keys(queue).length ? Promise.reject(new Error('Хадгалагдаагүй бичлэг байна. Интернэтээ шалгаад түр хүлээнэ үү.')) : sb.auth.signOut({ scope: 'local' })).then(function () { Object.keys(localStorage).filter(function (k) { return k.indexOf(PX) === 0; }).forEach(function (k) { localStorage.removeItem(k); }); }); };
  window.__brUserSave = function (name, role, pw) {
    return login(name).then(function (l) {
      if (l[0] !== 'b') throw new Error('Нэр нь утасны дугаар байж болохгүй');
      var a = { p_login: l, p_name: name, p_role: role, p_password: pw || '' };
      if (!pw) return rpc('branch_user_save', a); if (pw.length < 6) throw new Error('Нууц үг хамгийн багадаа 6 тэмдэгт');
      var tmp = sup.createClient(B.url, B.key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: PX + 'tmp' } });
      return tmp.auth.signUp({ email: l + '@moriton.mn', password: pw }).then(function (r) { if (r.error && !/already/i.test(r.error.message)) throw new Error(r.error.message); return rpc('branch_user_save', a); });
    });
  };
  window.__brUserRemove = function (name) { return login(name).then(function (l) { return rpc('branch_user_remove', { p_login: l }); }); };

  /* ── эхлэл: нэвтэрсэн байвал датагаа татаж дуусаад програмыг эхлүүлнэ ── */
  function kick() { try { localStorage.removeItem(PX + 'user'); localStorage.removeItem(PX + 'auth'); } catch (e) {} location.reload(); }
  function start() {
    return rpc('branch_me', {}).then(function (m) {
      if (!m) { kick(); return; } me = m;
      return fetchFrom(0, true).then(function () {
        Object.keys(queue).forEach(function (k) { var q = queue[k]; if (q.x) delete col(q.c)[q.i]; else col(q.c)[q.i] = clone(q.d); });
        started = true; conn(true); window.__fbReady = true; window.dispatchEvent(new Event('firebase-ready')); Object.keys(queue).forEach(send);
        sb.channel('br-' + B.key8).on('postgres_changes', { event: '*', schema: 'public', table: 'branch_docs', filter: 'branch_id=eq.' + B.id }, function () { sync(); }).subscribe(function (s) { if (s === 'SUBSCRIBED') sync(); });
        setInterval(sync, 30000); document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); }); window.addEventListener('online', sync);
      });
    }).catch(function (e) { conn(false); console.warn('[DB]', e.message); setTimeout(start, 4000); });
  }
  if (hasSession) { var go = function () { sb.auth.getSession().then(function (r) { if (r.data.session) start(); else if (navigator.onLine) kick(); else setTimeout(go, 4000); }); }; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go(); }
})();

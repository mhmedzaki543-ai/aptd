(async function () {
  var out = {};
  function fakeFire(opts) {
    var docs = {};
    function path(a) { return Array.prototype.slice.call(a, 1).join('/'); }
    var mod = {
      doc: function () { return { path: path(arguments) }; },
      collection: function () { return { path: path(arguments) }; },
      setDoc: function (ref, d) {
        if (opts && opts.refuse && opts.refuse.test(ref.path)) return Promise.reject(new Error('Missing or insufficient permissions.'));
        docs[ref.path] = JSON.parse(JSON.stringify(d));
        return Promise.resolve(true);
      },
      getDoc: function (ref) { var d = docs[ref.path]; return Promise.resolve({ exists: function () { return d !== undefined; }, data: function () { return d; } }); },
      getDocs: function (col) {
        var rows = [];
        Object.keys(docs).forEach(function (p) {
          if (p.indexOf(col.path + '/') === 0 && p.slice(col.path.length + 1).indexOf('/') < 0) {
            rows.push({ id: p.split('/').pop(), data: function () { return docs[p]; } });
          }
        });
        return Promise.resolve({ forEach: function (cb) { rows.forEach(cb); } });
      },
      deleteDoc: function (ref) { delete docs[ref.path]; return Promise.resolve(true); }
    };
    return { mod: mod, docs: docs };
  }
  function q(id, stem, file, by, pool) {
    return { id: id, stem: stem, file: file, part: 1, level: 'easy', pool: pool || 'curriculum', by: by,
             options: ['a','b','c','d'], answer: 0, why: ['r','w','w','w'], concept: 'c', keys: [], tip: 't' };
  }
  function shared(f) { return Object.keys(f.docs).filter(function (k) { return k.indexOf('sharedBank/') === 0; }).length; }
  function wipe() {
    ['aptd.bank.v2','aptd.shared.bankcache.v1','aptd.shared.backfill.v1','aptd.shared.state.v1',
     'aptd.shared.meta.v1','aptd.shared.instrshare.v1','aptd.instr.shared.v1']
      .forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
  }

  var coach = { id: 'u-coach', name: 'Coach', login: 'mhmedzaki543@gmail.com' };
  var member = { id: 'u-m', name: 'M', login: 'm@example.com' };

  /* ---- the dashboard delete: one file, by author, out of the pool ---- */
  var f = fakeFire();
  wipe();
  Bank.clear();
  f.docs['sharedBank/s1'] = { by: 'u-coach', item: q('s1', 'Book question one about needs assessment.', 'TDBoK-assigned.pdf', 'u-coach') };
  f.docs['sharedBank/s2'] = { by: 'u-coach', item: q('s2', 'Book question two about evaluation design.', 'TDBoK-assigned.pdf', 'u-coach') };
  f.docs['sharedBank/s3'] = { by: 'u-coach', item: q('s3', 'A section question about delivery.', '3.1.2 part.pdf', 'u-coach', 'file') };
  f.docs['sharedBank/s4'] = { by: 'u-m', item: q('s4', 'A member question about coaching practice.', 'member-file.pdf', 'u-m', 'file') };

  Store._testSession('firebase', coach, f.mod, {});
  out.files = await Shared.poolFiles('u-coach');
  out.memberFiles = await Shared.poolFiles('u-m');
  out.before = shared(f);
  var s3item = JSON.parse(JSON.stringify(f.docs['sharedBank/s3'].item));
  var del = await Shared.deletePoolFile('3.1.2 part.pdf', 'u-coach');
  out.deleted = del;
  out.after = shared(f);
  out.bookLeft = Object.keys(f.docs).filter(function (k) { return k.indexOf('sharedBank/') === 0 && f.docs[k].item.file === 'TDBoK-assigned.pdf'; }).length;
  out.otherAuthorLeft = Object.keys(f.docs).filter(function (k) { return k.indexOf('sharedBank/') === 0 && f.docs[k].by === 'u-m'; }).length;

  /* a member who had adopted it drops it on the next load */
  Store._testSession('firebase', member, f.mod, {});
  try { localStorage.removeItem('aptd.bank.v2'); } catch (e) {}
  Bank.clear();
  Bank.merge([s3item], { file: 'Shared', published: true, exact: true });
  out.memberHadIt = Bank.items().filter(function (x) { return x.id === 's3'; }).length;
  await Shared.syncBank();
  out.memberAfterSync = Bank.items().filter(function (x) { return x.id === 's3'; }).length;

  /* ---- a refused result write is shown, not swallowed ---- */
  var f2 = fakeFire({ refuse: /\/results\// });
  wipe();
  Bank.clear();
  Bank.add([{ id: 'rv1', stem: 'Which step comes first when a team scopes a learning need in practice?',
              file: 'TDBoK-assigned.pdf', part: 1, level: 'easy', pool: 'curriculum', domain: 'professional',
              stmt: '2.1.1', options: ['Check the cause first','Book a course','Change the target','Wait a month'],
              answer: 0, why: ['r','w','w','w'], concept: 'c', keys: [], tip: 't' }], 'easy');
  Store._testSession('firebase', member, f2.mod, {});
  App.s.user = { name: 'M', login: 'm@example.com' };
  App.s.results = []; App.s.openResult = null; App.s.exam = null;
  App.s.one.phase = 'setup'; App.s.one.files = []; App.s.one.count = 1;
  App.go('sets');
  App.s.one.setOpen = null;
  document.querySelector('[data-act="sets:open:0"]').click();
  document.querySelector('[data-act="sets:go:0"]').click();
  await new Promise(function (r) { setTimeout(r, 400); });
  document.querySelector('[data-act="exam:pick:' + App.s.exam.questions[0].answer + '"]').click();
  document.querySelector('[data-act="exam:check"]').click();
  document.querySelector('[data-act="exam:finish"]').click();
  document.querySelector('[data-act="dialog:ok"]').click();
  for (var i = 0; i < 40 && App.s.view !== 'results'; i++) { await new Promise(function (r) { setTimeout(r, 100); }); }
  out.refusedView = App.s.view;
  out.refusedShown = (App.s.results || []).length;
  out.refusedToast = (document.getElementById('toast') || {}).textContent || '';
  out.refusedSaved = Object.keys(f2.docs).filter(function (k) { return k.indexOf('/results/') >= 0; }).length;

  Store._testSession('local', null);
  Bank.clear();
  try { localStorage.removeItem('aptd.bank.v2'); } catch (e) {}
  return out;
})()

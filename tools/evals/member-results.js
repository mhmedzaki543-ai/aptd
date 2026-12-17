(async function(){
    var out = {};
    function fakeFire() {
      var docs = {};
      function path(a) { return Array.prototype.slice.call(a, 1).join('/'); }
      var mod = {
        doc: function () { return { path: path(arguments) }; },
        collection: function () { return { path: path(arguments) }; },
        setDoc: function (ref, d) { docs[ref.path] = JSON.parse(JSON.stringify(d)); return Promise.resolve(true); },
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
    var f = fakeFire();
    var member = { id: 'u-m', name: 'M', login: 'm@example.com' };
    ['aptd.bank.v2','aptd.shared.bankcache.v1','aptd.shared.backfill.v1','aptd.shared.state.v1',
     'aptd.shared.meta.v1','aptd.shared.instrshare.v1','aptd.instr.shared.v1']
      .forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    Bank.clear();
    Bank.add([{ id: 'mr1', stem: 'Which step comes first when a team scopes a learning need in practice?',
                file: 'TDBoK-assigned.pdf', part: 1, level: 'easy', pool: 'curriculum', domain: 'professional',
                stmt: '2.1.1', options: ['Check the cause first','Book a course','Change the target','Wait a month'],
                answer: 0, why: ['r','w','w','w'], concept: 'c', keys: [], tip: 't' }], 'easy');

    Store._testSession('firebase', member, f.mod, {});
    /* the device list is shared by every run on this browser, so start empty */
    try { await Store.clearResults(); } catch (e) {}
    App.s.user = { name: 'M', login: 'm@example.com' };
    App.s.results = []; App.s.openResult = null; App.s.exam = null;
    App.s.one.phase = 'setup'; App.s.one.files = []; App.s.one.count = 1;
    App.go('sets');
    App.s.one.setOpen = null;
  document.querySelector('[data-act="sets:open:0"]').click();
  document.querySelector('[data-act="sets:go:0"]').click();
    await new Promise(function (r) { setTimeout(r, 400); });
    out.phase = App.s.view;

    document.querySelector('[data-act="exam:pick:' + App.s.exam.questions[0].answer + '"]').click();
    document.querySelector('[data-act="exam:check"]').click();
    var fin = document.querySelector('[data-act="exam:finish"]');
    out.hasFinish = !!fin;
    if (fin) fin.click();
    /* finishing asks first, in a dialog */
    var ok = document.querySelector('[data-act="dialog:ok"]');
    out.hasConfirm = !!ok;
    if (ok) ok.click();
    for (var i = 0; i < 40 && !(App.s.results || []).length; i++) { await new Promise(function (r) { setTimeout(r, 100); }); }

    out.mine = Object.keys(f.docs).filter(function (k) { return /^users\/u-m\/results\//.test(k); }).length;
    out.others = Object.keys(f.docs).filter(function (k) {
      return k.indexOf('/results/') >= 0 && k.indexOf('users/u-m/') !== 0;
    }).length;
    out.inApp = (App.s.results || []).length;
    out.view = App.s.view;
    out.tabShows = document.body.innerText.indexOf('1 / 1') >= 0;
    var r = (App.s.results || [])[0] || {};
    out.shape = { id: !!r.id, pct: r.pct, correct: r.correct, total: r.total, answers: (r.answers || []).length,
                  byDomain: !!(r.byDomain && r.byDomain.professional && r.byDomain.professional.t === 1) };
    var back = await Store.listResults();
    out.readBack = (back || []).length;

    Store._testSession('local', null);
    Bank.clear();
    try { localStorage.removeItem('aptd.bank.v2'); } catch (e) {}
    return out;
  })()

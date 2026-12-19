/* ==========================================================================
   APTD Prep — the two screens that talk to Gemini: the key card in Settings,
   and the upload + generate card in the library. Bilingual strings live here
   so this feature stays in one file.
   ========================================================================== */
(function () {
  var A = window.App, s = A.s;
  function tr(en, ar) { return s.lang === "ar" ? ar : en; }

  /* ---------------------------------------------------------------- settings */
  /* the assigned parts of the book: the whole-curriculum exam is generated
     from these and from nothing else */
  /* His own standing instructions for generation. The site's fixed rules are
     sent first and win on any conflict; these follow them. Saved on this
     device only, and the card says whether they are active. */
  /* his own daily token limit. Google never reports what is left, so this is a
     guard rail built on our own count of each response, and the card says so. */
  /* Backup and restore: one JSON file with the bank, his instructions, the
     sources, the settings and the results. Works with no account and no network. */
  A.backupCard = function () {
    var pending = A.s.backupPending || null;
    var msg = A.s.backupMsg || "";
    var modeLine = (function () {
      var cloud = false;
      try { cloud = !!(window.Store && Store.mode && Store.mode() === "firebase"); } catch (e) {}
      return cloud
        ? tr("This device is signed in, so an import also goes to your account and the other devices see it.",
             "الجهاز ده داخل بحساب، فالاستيراد بيروح على حسابك كمان والأجهزة التانية بتشوفه.")
        : tr("This device keeps its own copy in this browser. Export here, import on the other device.",
             "الجهاز ده بيحفظ نسخته في المتصفح. صدّر من هنا واستورد على الجهاز التاني.");
    })();
    return '<div class="card"><div class="card-title">' + tr("Backup and restore", "نسخة احتياطية واسترجاع") + "</div>" +
      '<div class="tiny muted" style="margin-block-end:6px">' + A.esc(modeLine) + "</div>" +
      '<div class="card-sub">' + tr("One file with your questions, your instructions, your sources, your settings and your results. Import it on another device to carry everything over. Nothing leaves this browser.",
                                    "ملف واحد فيه أسئلتك وتعليماتك ومصادرك وإعداداتك ونتايجك. استورده على جهاز تاني وينقلك كل حاجة. مفيش حاجة بتطلع من المتصفح ده.") + "</div>" +
      '<div class="row-wrap" style="gap:8px;margin-block-start:12px">' +
        '<button class="btn btn-primary" data-act="bk:export">' + tr("Export everything", "صدّر كل حاجة") + "</button>" +
        '<label class="btn" style="cursor:pointer">' + tr("Import a backup", "استورد نسخة") +
          '<input type="file" accept="application/json,.json" id="bkFile" style="display:none" data-file="backup"></label>' +
      "</div>" +
      (msg ? '<div class="tiny" style="margin-block-start:10px">' + A.esc(msg) + "</div>" : "") +
      (pending
        ? '<div class="one-key" style="margin-block-start:12px">' +
            '<div class="tiny"><b>' + A.esc(tr("Ready to import", "جاهز للاستيراد")) + "</b></div>" +
            '<div class="tiny muted" style="margin-block-start:6px">' +
              A.esc(tr(pending.add + " new question(s) will be added, " + pending.skip + " already here will be skipped.",
                       "هيتضاف " + pending.add + " سؤال جديد، و" + pending.skip + " موجودين بالفعل هيتخطوا.")) +
              (pending.resultsAdd ? "<br>" + A.esc(tr(pending.resultsAdd + " result(s) will be added to your history.",
                                                        "هيتضاف " + pending.resultsAdd + " نتيجة لتاريخك.")) : "") +
              (pending.settingsChange.length ? "<br>" + A.esc(tr("These settings will be replaced: " + pending.settingsChange.join(", "),
                                                                  "الإعدادات دي هتتبدل: " + pending.settingsChange.join(", "))) : "") +
            "</div>" +
            '<div class="row" style="gap:8px;margin-block-start:10px">' +
              '<button class="btn btn-sm btn-primary" data-act="bk:apply">' + tr("Import and merge", "استورد ودمج") + "</button>" +
              '<button class="btn btn-sm btn-ghost" data-act="bk:cancel">' + tr("Cancel", "إلغاء") + "</button>" +
            "</div>" +
          "</div>"
        : "") +
      "</div>";
  };

  /* Whether his own data follows the account or stays in this browser. In
     local mode it says so plainly; in firebase mode it says what is waiting
     and what failed, because a failed send must never look like a saved one. */
  A.syncCard = function () {
    if (!window.Sync) return "";
    var st = Sync.status();
    if (st.mode !== "firebase") {
      return '<div class="card"><div class="card-title">' + tr("Where your data lives", "بياناتك فين") + "</div>" +
        '<div class="card-sub">' + tr("On this device only. Your questions, instructions, sources and settings stay in this browser and are not uploaded anywhere. Use Export everything above to carry them to another device.",
                                      "على الجهاز ده بس. أسئلتك وتعليماتك ومصادرك وإعداداتك بتفضل في المتصفح ده ومش بتترفع لأي مكان. استخدم \"صدّر كل حاجة\" فوق عشان تنقلهم لجهاز تاني.") + "</div>" +
        "</div>";
    }
    var last = st.lastAt ? new Date(st.lastAt).toLocaleString(s.lang === "ar" ? "ar" : "en") : "";
    /* the button has to say what it is doing, and what it did: a card that
       looks the same before and after a press tells him nothing */
    var lf = st.lastFlush || null;
    var busyLine = st.busy
      ? '<div class="tiny" style="margin-block-start:8px"><b>' +
        A.esc(tr("Sending now… " + (st.pending ? st.pending + " item(s) left to send." : "finishing up."),
                 (st.bank && st.bank.total
                   ? "بيترفع دلوقتي… اترفع " + st.bank.done + " من " + st.bank.total + " سؤال."
                   : (st.pending
                     ? "بيتظبط… فاضل " + st.pending + " إعداد."
                     : "بيخلص.")))) + "</b></div>"
      : "";
    var resultLine = "";
    if (!st.busy && lf) {
      if (lf.error) resultLine = tr("The last attempt stopped: " + lf.error, "آخر محاولة وقفت: " + lf.error);
      else if (lf.local) resultLine = tr("This device is not signed in, so nothing was sent.", "الجهاز مش داخل بحساب، فمفيش حاجة اترفعت.");
      else if (lf.alreadyRunning) resultLine = tr("A send was already running; this press did nothing new.", "كان فيه رفع شغال بالفعل؛ الضغطة دي ما عملتش حاجة جديدة.");
      else if (lf.nothing) resultLine = tr("Nothing was waiting to be sent.", "مفيش حاجة كانت مستنية تترفع.");
      else if (lf.failed) resultLine = tr("Sent " + lf.sent + " of " + lf.asked + "; " + lf.failed + " was refused: " + (lf.errors || []).join(" · "),
                                          "اترفع " + lf.sent + " من " + lf.asked + "؛ و" + lf.failed + " اترفضوا: " + (lf.errors || []).join(" · "));
      else resultLine = tr("Sent " + lf.sent + " item(s) to your account.", "اترفع " + lf.sent + " حاجة على حسابك.");
    }
    var line = !st.signedIn
      ? tr("Sign in to carry your data with your account.", "سجّل دخولك عشان بياناتك تمشي مع حسابك.")
      : st.failed
        ? tr(st.failed + " item(s) could not be sent. They are safe on this device and will be tried again.",
             st.failed + " حاجة مااترفعتش. موجودة على الجهاز ده وهنحاول تاني.")
        : st.pending
          ? tr(st.pending + " item(s) waiting to be sent.", st.pending + " حاجة مستنية تترفع.")
          : tr("Everything is saved to your account.", "كل حاجة محفوظة على حسابك.");
    return '<div class="card"><div class="card-title">' + tr("Your data and your account", "بياناتك وحسابك") + "</div>" +
      '<div class="card-sub">' + A.esc(line) + (last ? " " + A.esc(tr("Last saved to your account: " + last, "آخر حفظ على حسابك: " + last)) : "") + "</div>" +
      (st.failed && st.failedReason ? '<div class="tiny" style="margin-block-start:8px" dir="ltr">' + A.esc(st.failedReason) + "</div>" : "") +
      (st.backingOff ? '<div class="tiny" style="margin-block-start:8px">' + A.esc(st.backoffKind === "offline"
        ? tr("This network cannot reach Firebase right now, so the saves are waiting on this device. Nothing is lost. The next automatic try is in " + Math.max(1, Math.round((st.nextTryAt - Date.now()) / 60000)) + " minute(s), and pressing the button tries again at once.",
             "الشبكة اللي انت عليها مش واصلة لـ Firebase دلوقتي، فالحفظ مستني على الجهاز ده. مفيش حاجة ضاعت. المحاولة الجاية بعد " + Math.max(1, Math.round((st.nextTryAt - Date.now()) / 60000)) + " دقيقة، والزرار بيجرب تاني فورًا.")
        : st.backoffKind === "rules"
        ? tr("Your account refused these saves. Nothing is lost: they stay on this device. The next automatic try is in " + Math.max(1, Math.round((st.nextTryAt - Date.now()) / 60000)) + " minute(s), and any change to your account settings starts it at once.",
             "حسابك رفض الحفظ. مفيش حاجة ضاعت: كله على الجهاز ده. المحاولة الجاية بعد " + Math.max(1, Math.round((st.nextTryAt - Date.now()) / 60000)) + " دقيقة، وأي تغيير في إعدادات حسابك هيبدأ المحاولة فورًا.")
        : tr("The account did not answer. The next automatic try is in " + Math.max(1, Math.round((st.nextTryAt - Date.now()) / 60000)) + " minute(s).",
             "الحساب ماردّش. المحاولة الجاية بعد " + Math.max(1, Math.round((st.nextTryAt - Date.now()) / 60000)) + " دقيقة.")) + "</div>" : "") +
      (st.carried ? '<div class="tiny" style="margin-block-start:8px">' + A.esc(tr(st.carried + " past result(s) from this device were carried over to your account.",
                                                                        "اتنقل " + st.carried + " نتيجة قديمة من الجهاز ده على حسابك.")) + "</div>" : "") +
      (st.conflicts ? '<div class="tiny" style="margin-block-start:8px">' + A.esc(tr("This device and your account held different settings for: " + st.conflictNames.join(", ") + ". Your account's setting is the one in use, and this device's old value is kept on this device.",
                                                                                    "الجهاز ده وحسابك كان فيهم إعدادات مختلفة لـ: " + st.conflictNames.join(", ") + ". إعداد حسابك هو المستخدم، وقيمة الجهاز القديمة محفوظة على الجهاز ده.")) + "</div>" : "") +
      busyLine +
      (resultLine ? '<div class="tiny" style="margin-block-start:8px" dir="auto">' + A.esc(resultLine) + "</div>" : "") +
      /* the normal path needs no button: a device converges on its own. It is
         here only for the case where something is stuck and he wants to push */
      ((st.busy || st.failed || st.pending)
        ? '<div class="row-wrap" style="gap:8px;margin-block-start:12px">' +
            '<button class="btn btn-sm" data-act="sync:now"' + (st.busy ? " disabled" : "") + ">" +
            tr(st.busy ? "Sending…" : "Try again now", st.busy ? "بيترفع…" : "جرّب ترفع دلوقتي") + "</button>" +
          "</div>"
        : "") +
      "</div></div>";
  };

  /* The only screen a member gets besides the exam and their results: their own
     Gemini key, and their own sources. The coach's published book is listed as
     fixed and cannot be removed by anyone. */
  A.viewAccount = function () {
    /* the book's state in the centre is read once, then the card shows it */
    if (window.Shared && Shared.isAdmin && Shared.isAdmin() && Shared.bookInfo && !Shared.bookInfoKnown()) {
      Shared.bookInfo().then(function () { A.render(); });
    }
    var src = (window.Bank && Bank.sources) ? Bank.sources() : [];
    var rows = src.map(function (x) {
      var locked = (window.Shared && Shared.isLocked && Shared.isLocked(x.file));
      return '<div class="lrow"><div class="grow"><div class="ttl">' + A.esc(x.file) +
        (locked ? ' <span class="badge neutral tiny">' + tr("Fixed", "ثابت") + "</span>" : "") + "</div>" +
        '<div class="meta">' + A.esc(tr(x.count + " question(s)", x.count + " سؤال")) + "</div></div>" +
        (locked
          ? '<span class="tiny muted">' + tr("Published by your coach", "منشور من المدرب") + "</span>"
          : '<button class="btn btn-sm btn-ghost" data-act="acct:delsrc:' + A.esc(x.file) + '">' + tr("Remove", "امسح") + "</button>") +
        "</div>";
    }).join("");
    return '<div class="page-head"><div><h1>' + tr("My account", "حسابي") + "</h1>" +
        '<p>' + tr("Your own key, and the sources you brought. Questions from everyone land in one shared bank.",
                    "مفتاحك، والمصادر اللي جبتها. أسئلة الكل بتتجمع في بنك واحد مشترك.") + "</p></div></div>" +
      '<div class="stack">' +
        (window.Shared && Shared.state && Shared.state() && Shared.state().ok === false && Shared.state().error
          ? '<div class="card" style="border-color:var(--danger,#dc2626)"><div class="card-title">' +
              tr("The coach's setup did not load", "إعدادات المدرب ماجتش") + "</div>" +
              '<div class="card-sub">' + A.esc(tr("Your questions from everyone are missing until this works. The reason the site got: ",
                                                  "أسئلة الجميع ناقصة لحد ما ده يشتغل. السبب اللي الموقع جاله: ") + Shared.state().error) + "</div>" +
              '<div class="row" style="margin-block-start:10px"><button class="btn btn-sm" data-act="acct:retry">' +
                tr("Try again", "جرّب تاني") + "</button></div></div>"
          : "") +
        (window.Shared && Shared.state && Shared.state() && Shared.state().backfillFailed
          ? '<div class="card" style="border-color:var(--danger,#dc2626)"><div class="card-title">' +
              tr("Some of your questions did not reach the shared pool", "شوية أسئلة من عندك موصلتش لأسئلة الجميع") + "</div>" +
              '<div class="card-sub">' + A.esc(tr(Shared.state().backfillFailed + " question(s) were refused. They stay on your account, and the site tries again on the next load. What it got: " + (Shared.state().backfillError || "no reason given"),
                                                       Shared.state().backfillFailed + " سؤال اترفضوا. هما لسه على حسابك، والموقع بيحاول تاني مع كل تحميل. اللي جاله: " + (Shared.state().backfillError || "مفيش سبب واضح"))) + "</div></div>"
          : "") +
        (window.Shared && Shared.isAdmin && Shared.isAdmin() ? A.bookCentreCard() : "") +
        A.geminiCard() +
        /* the backup belongs with his own data, and a member has no Settings to
           find it in: here it is on the screen he actually has */
        A.backupCard() +
        '<div class="card"><div class="card-title">' + tr("Your sources", "مصادرك") + "</div>" +
          '<div class="card-sub">' + tr("The coach's published book is fixed: it cannot be removed or replaced. Anything you upload is yours to remove.",
                                        "كتاب المدرب ثابت: ماينفعش يتمسح أو يتبدل. أي حاجة ترفعها انت تقدر تمسحها.") + "</div>" +
          '<div class="stack" style="margin-block-start:12px">' + (rows || '<div class="tiny muted">' + tr("Nothing yet.", "مفيش حاجة لسه.") + "</div>") + "</div></div>" +
        A.syncCard() +
      "</div>";
  };

  /* The owner's one control for the book in the centre: it takes the file once
     and says, plainly, whether the centre already holds it. Nothing here is a
     silent background step. */
  A.bookCentreCard = function () {
    var now = (window.Shared && Shared.bookInfoNow) ? Shared.bookInfoNow() : null;
    var known = (window.Shared && Shared.bookInfoKnown) ? Shared.bookInfoKnown() : false;
    var state = "";
    if (!known) {
      state = '<div class="tiny muted">' + tr("Checking the centre…", "بيتأكد من المركز…") + "</div>";
    } else if (now && now.name) {
      state = '<div class="row-wrap" style="gap:8px;align-items:center;margin-block-start:4px">' +
          '<span class="badge ok">' + tr("In the centre", "في المركز") + "</span>" +
          '<span class="small" dir="' + A.dirOf(now.name) + '">' + A.esc(now.name) + "</span>" +
          '<span class="tiny muted">' + A.esc(tr((now.chars || 0).toLocaleString() + " characters", (now.chars || 0).toLocaleString() + " حرف")) + "</span>" +
        "</div>" +
        '<div class="tiny muted" style="margin-block-start:8px">' +
          A.esc(tr("Every colleague generates whole-curriculum questions from this copy. Nobody uploads the book again, including you.",
                   "كل زميل بيولّد أسئلة المنهج كامل من النسخة دي. محدش هيرفع الكتاب تاني، ولا انت.")) + "</div>";
    } else {
      state = '<div class="row" style="gap:8px;align-items:center;margin-block-start:4px">' +
          '<label class="btn btn-sm btn-primary" for="seedBookFile">' + A.icon("upload", 14) + " " +
            tr("Put the book in the centre", "حط المنهج في المركز") + "</label>" +
          '<input type="file" id="seedBookFile" class="hide" data-file="seedbook" accept=".pdf,.docx,.txt">' +
          '<span class="tiny muted">' + tr("Once, and never again.", "مرة واحدة وخلاص.") + "</span>" +
        "</div>" +
        '<div class="tiny muted" style="margin-block-start:8px">' +
          A.esc(tr("Colleagues cannot generate whole-curriculum questions until the book is here. They never upload it themselves.",
                   "زمايلك مايقدروش يولّدوا أسئلة المنهج كامل غير لما الكتاب يبقى هنا. هما عمرهم ما هيرفعوه بنفسهم.")) + "</div>";
    }
    return '<div class="card"><div class="card-title">' + tr("The book in the centre", "كتاب المنهج في المركز") + "</div>" +
      '<div class="card-sub">' + tr("One copy of the book's text, written once by you and read by every account.",
                                    "نسخة واحدة من نص الكتاب، بتتكتب مرة واحدة منك وبتتقرأ من كل حساب.") + "</div>" +
      '<div style="margin-block-start:10px">' + state + "</div></div>";
  };

  A.tokenCard = function () {
    var u = window.Gemini && Gemini.usageState ? Gemini.usageState() : { spent: 0, limit: 500000, pct: 0, level: "ok" };
    var tone = u.level === "over" ? "var(--bad)" : (u.level === "warn" ? "var(--warn)" : "var(--muted)");
    return '<div class="card"><div class="card-title">' + tr("Daily token guard", "حد التوكنز اليومي") + "</div>" +
      '<div class="card-sub">' + tr("A warning line appears near the generator at 80% and turns red at 95%. It never stops a run on its own. Google does not report your remaining quota, so this is our own count from each response plus the quota error, not an official figure.",
                                    "بيظهر تحذير جنب زر البدء عند 80% وبيبقى أحمر عند 95%. مش بيوقف أي اختبار لوحده. جوجل مش بتقول الحصة الفاضلة، فالرقم ده عددنا إحنا من كل رد ومعاه خطأ الحصة، مش رقم رسمي.") + "</div>" +
      '<div class="row-wrap" style="gap:10px;align-items:end;margin-block-start:12px">' +
        '<div class="field" style="flex:0 0 180px"><label for="tokLimit">' + tr("Limit per day", "الحد في اليوم") + "</label>" +
          '<input class="input" id="tokLimit" type="text" inputmode="numeric" pattern="[0-9]*" dir="ltr" value="' + u.limit + '"></div>' +
        '<button class="btn" data-act="tok:save">' + tr("Save", "حفظ") + "</button>" +
        '<button class="btn btn-ghost" data-act="tok:reset">' + tr("Reset today's count", "صفّر عدّاد النهاردة") + "</button>" +
      "</div>" +
      '<div class="tiny" style="margin-block-start:8px;color:' + tone + '">' +
        A.esc(tr("Used today: " + u.spent.toLocaleString() + " of " + u.limit.toLocaleString() + " (" + u.pct + "%).",
                 "المستخدم النهاردة: " + u.spent.toLocaleString() + " من " + u.limit.toLocaleString() + " (" + u.pct + "%).")) +
      "</div></div>";
  };

  /* The coach's published setup, as this account sees it: his instructions are
     read-only and labelled, and this person's own notes sit underneath. */
  A.coachCard = function () {
    if (!window.Shared) return "";
    var instr = Shared.inheritedInstr();
    var scope = Shared.inheritedScope();
    var m = Shared.meta();
    if (!instr && !scope && !m) return "";
    var when = m && m.publishedAt ? new Date(m.publishedAt).toLocaleString(s.lang === "ar" ? "ar" : "en") : "";
    var who = (m && (m.publishedName || "")) || "";
    var own = "";
    try { own = localStorage.getItem("aptd.instr.v1") || ""; } catch (e) {}
    var status = String(own || "").trim()
      ? tr("You also have your own notes. Both are sent, the coach's first.", "عندك ملاحظاتك كمان. الاتنين بيتبعتوا، بتاعت المدرب الأول.")
      : tr("These are sent with every generation, before your own notes.", "دي بتتبعت مع كل توليد، قبل ملاحظاتك.");
    var scopeLines = scope ? scope.split("\n").filter(function (x) { return x.trim(); }).length : 0;
    return '<div class="card"><div class="card-title">' + tr("From your coach", "من المدرب") + "</div>" +
      '<div class="card-sub">' + A.esc(tr("Read-only. Published for everyone by the account owner; you cannot change or delete it.",
                                          "للقراءة بس. منشورة للكل من صاحب الحساب؛ ماينفعش تعدلها أو تمسحها.")) +
        (when ? " " + A.esc(tr("Published " + when + (who ? " by " + who : "") + ".", "اتنشرت " + when + (who ? " بواسطة " + who : "") + ".")) : "") + "</div>" +
      (instr
        ? '<div class="field" style="margin-block-start:12px"><div class="tiny muted">' + tr("The coach's instructions", "تعليمات المدرب") + "</div>" +
            '<div class="input" dir="auto" style="width:100%;white-space:pre-wrap;background:var(--surface-2);color:var(--ink-2);min-height:64px">' + A.esc(instr) + "</div>" +
            '<div class="tiny muted" style="margin-block-start:6px">' + A.esc(status) + "</div></div>"
        : "") +
      (scope
        ? '<div class="tiny muted" style="margin-block-start:10px">' + A.esc(tr("Assigned parts come from the coach: " + scopeLines + " line(s).",
                                                                                "الأجزاء المطلوبة جاية من المدرب: " + scopeLines + " سطر.")) + "</div>"
        : "") +
      "</div>";
  };

  A.instrCard = function () {
    var raw = "";
    try { raw = localStorage.getItem("aptd.instr.v1") || ""; } catch (e) { raw = ""; }
    var lines = raw.split("\n").filter(function (x) { return x.trim(); }).length;
    var state = lines
      ? tr("Active: " + lines + " line(s) are sent with every generation, after the fixed rules.", lines + " سطر بيتنقلوا مع كل توليد، بعد القواعد الثابتة.")
      : tr("Nothing set. Generation uses the fixed rules only.", "مفيش حاجة محددة. التوليد بيستخدم القواعد الثابتة بس.");
    var inherited = (window.Shared && Shared.hasInherited && Shared.hasInherited());
    return '<div class="card"><div class="card-title">' + (inherited ? tr("Your own notes", "ملاحظاتك") : tr("Your instructions", "تعليماتك")) + "</div>" +
      '<div class="card-sub">' + (inherited
        ? tr("Your own notes, sent after the coach's instructions above. Leave it empty to use only his. Kept with your account.",
             "ملاحظاتك، بتتبعت بعد تعليمات المدرب فوق. سيبه فاضي لو عايز تستخدم بتاعته بس. بتتحفظ مع حسابك.")
        : tr("How you want your questions written: wording, focus, level of detail. They are sent after the fixed rules, and the fixed rules win wherever the two disagree. Kept with your account.",
             "عايز أسئلتك تتكتب إزاي: الألفاظ، التركيز، مستوى التفصيل. بتتبعت بعد القواعد الثابتة، والقواعد الثابتة هي اللي تكسب لو حصل تعارض. بتتحفظ مع حسابك.")) + "</div>" +
      '<div class="field" style="margin-block-start:12px"><textarea class="input" id="instrBox" rows="4" dir="auto" style="width:100%;font-family:inherit">' + A.esc(raw) + "</textarea></div>" +
      ((window.Shared && A.isAdmin && A.isAdmin())
        ? '<label class="lrow" style="cursor:pointer;margin-block-start:10px"><div class="grow"><div class="ttl">' +
            '<input type="checkbox" data-act="instr:share"' + (Shared.instrShared() ? " checked" : "") + "> " +
            tr("Share my instructions with everyone", "شارك تعليماتي مع الجميع") + "</div>" +
            '<div class="meta">' + tr("On: every account sees them, read-only, labelled as coming from the coach. Off: nobody sees them.",
                                      "مفتوح: كل الحسابات بتشوفها للقراءة بس، ومكتوب إنها من المدرب. مقفول: محدش بيشوفها.") + "</div></div></label>"
        : "") +
      '<div class="row" style="gap:8px"><button class="btn btn-sm" data-act="instr:save">' + tr("Save", "حفظ") + "</button>" +
      '<button class="btn btn-sm btn-ghost" data-act="instr:clear">' + tr("Clear", "مسح") + "</button>" +
      '<span class="tiny muted">' + A.esc(state) + "</span></div></div>";
  };

  A.scopeCard = function () {
    var raw = "";
    try { raw = localStorage.getItem("aptd.scope.v1") || ""; } catch (e) { raw = ""; }
    var parts = (window.EXAM_SCOPE && window.EXAM_SCOPE.parts) || [];
    var state = raw.trim()
      ? tr(raw.trim().split("\n").filter(function (x) { return x.trim(); }).length + " assigned part(s) set here.", "فيه أجزاء محددة هنا.")
      : (parts.length ? tr(parts.length + " assigned part(s) come from the build.", "فيه أجزاء محددة من الملف.") : tr("Not set, which is fine: the whole file you upload is used.", "مش محدد، وده عادي: بيستخدم الملف اللي رفعته كله."));
    var openLines = raw.trim().split("\n").filter(function (x) { return x.trim() && x.indexOf("=>") < 0; }).length;
    return '<div class="card"><div class="card-title">' + tr("Assigned parts of the book", "أجزاء المنهج المطلوبة") + "</div>" +
      '<div class="card-sub">' + tr("Optional. Leave it empty when you upload only your assigned parts: the whole file is used and the questions are split 20/50/30 across the domains and areas it contains. Fill it only when you upload the full book: one part per line, as first words of the part => first words of the next part.",
                                     "اختياري. سيبه فاضي لو بترفع أجزاءك المحددة بس: بيستخدم الملف كله والأسئلة بتتقسم 20/50/30 على المجالات والأجزاء اللي فيه. املأه بس لو رفعت الكتاب كامل: جزء في كل سطر، أول كلمات الجزء => أول كلمات الجزء اللي بعده.") + "</div>" +
      '<div class="field" style="margin-block-start:12px"><textarea class="input" id="scopeBox" rows="4" dir="auto" style="width:100%;font-family:inherit">' + A.esc(raw) + "</textarea></div>" +
      '<div class="row" style="gap:8px"><button class="btn btn-sm" data-act="scope:save">' + tr("Save", "حفظ") + "</button>" +
      '<button class="btn btn-sm btn-ghost" data-act="scope:clear">' + tr("Clear", "مسح") + "</button>" +
      '<span class="tiny muted">' + A.esc(state) + "</span></div>" +
      (openLines ? '<div class="tiny" style="margin-block-start:6px;color:var(--warn,#b45309)">' + tr(openLines + " line(s) have no end marker, so they include everything up to the next assigned part. Add \"=> first words of the next part\" to stop each one exactly.",
                                                                                            openLines + " سطر ملوش علامة نهاية، فبيدخل كل حاجة لحد الجزء المحدد اللي بعده. ضيف \"=> أول كلمات الجزء اللي بعده\" عشان تقفل كل واحد بالظبط.") + "</div>" : "") + "</div>";
  };

  A.geminiCard = function () {
    var has = window.Gemini && Gemini.hasKey();
    return '<div class="card"><div class="row-wrap" style="justify-content:space-between;gap:10px">' +
      '<div><div class="card-title">' + tr("Gemini key", "مفتاح Gemini") + "</div>" +
      '<div class="card-sub">' + tr("Questions are generated with your own Gemini key. Signed in, it is kept in your own account and follows you to your other devices; signed out, it stays in this browser. It is never in the site's files and never sent anywhere except Google's API.",
                                    "الأسئلة بتتولّد بمفتاح Gemini بتاعك. وانت داخل بحساب، المفتاح بيتحفظ في حسابك وبيمشي معاك على أجهزتك التانية؛ ووانت مش داخل، بيفضل في المتصفح ده. مش في ملفات الموقع ومش بيتبعت لأي مكان غير واجهة جوجل.") + "</div></div>" +
      '<span class="badge ' + (has ? "ok" : "warn") + '">' + (has ? tr("key saved", "المفتاح محفوظ") : tr("no key yet", "لسه مفيش مفتاح")) + "</span></div>" +
      (function () {
        var cloud = false, uid = false;
        try { cloud = !!(window.Store && Store.mode && Store.mode() === "firebase"); uid = !!(window.Store && Store.currentUser && Store.currentUser()); } catch (e) {}
        var old = (window.Gemini && Gemini.browserKey) ? Gemini.browserKey() : "";
        if (!cloud || !uid || has || !old) return "";
        return '<div class="one-key" style="margin-block-start:10px"><div class="tiny">' +
          tr("A key from before is still saved in this browser. Move it to your account and you will not need it again on any device.",
             "في مفتاح متحفظ على المتصفح ده من قبل. انقله على حسابك ومش هتحتاجه تاني على أي جهاز.") + "</div>" +
          '<div class="row" style="margin-block-start:8px"><button class="btn btn-sm btn-primary" data-act="gem:adopt">' +
          tr("Move it to my account", "انقله على حسابي") + "</button></div></div>";
      })() +
      (window.Gemini && Gemini.keySaveError && Gemini.keySaveError()
        ? '<div class="tiny" style="color:var(--bad);margin-block-start:8px">' +
          A.esc(tr("The account refused the key: " + Gemini.keySaveError() + ". It stays in this browser until the account accepts it.",
                   "الحساب رفض المفتاح: " + Gemini.keySaveError() + ". هيفضل في المتصفح ده لحد ما الحساب يقبله.")) + "</div>"
        : "") +
      '<div class="grid cols-2" style="margin-block-start:12px;gap:10px">' +
        '<div class="field"><label for="gk">' + tr("API key", "مفتاح الـ API") + "</label>" +
          '<input class="input" id="gk" type="password" autocomplete="off" spellcheck="false" dir="ltr" placeholder="AIza...">' +
          '<div class="tiny muted" style="margin-block-start:4px">' + tr("Paste a key from Google AI Studio.", "الصق مفتاح من Google AI Studio.") + "</div></div>" +
        (A.isMember && A.isMember()
          ? '<div class="field"><label>' + tr("Model", "الموديل") + '</label><div class="input" style="display:flex;align-items:center;background:var(--surface-2);color:var(--muted)">' +
              A.esc(Gemini.model()) + "</div>" +
              '<div class="tiny muted" style="margin-block-start:4px">' + tr("Set by your coach.", "محدد من المدرب.") + "</div></div>"
          : '<div class="field"><label for="gm">' + tr("Model", "الموديل") + "</label>" +
              '<select class="input" id="gm">' + Gemini.MODELS.map(function (m) {
                return '<option value="' + m.id + '"' + (Gemini.model() === m.id ? " selected" : "") + ">" + A.esc(m.label) + "</option>";
              }).join("") + "</select>" +
              '<div class="tiny muted" style="margin-block-start:4px" dir="ltr">' + A.esc(Gemini.endpoint()) + "</div></div>") +
      "</div>" +
      '<div class="row-wrap" style="gap:8px;margin-block-start:10px">' +
        '<button class="btn btn-primary" data-act="gem:save">' + tr("Save", "حفظ") + "</button>" +
        '<button class="btn" data-act="gem:test">' + tr("Test the key", "جرّب المفتاح") + "</button>" +
        '<button class="btn btn-ghost" data-act="gem:clear">' + tr("Remove the key", "امسح المفتاح") + "</button>" +
        '<span class="tiny" id="gemMsg"></span>' +
      "</div></div>";
  };

  /* ---------------------------------------------------------------- library */
  A.genCard = function () {
    var g = s.gen || {};
    var busy = !!g.busy;
    return '<div class="card" style="margin-block-end:16px">' +
      '<div class="row-wrap" style="justify-content:space-between;gap:10px">' +
        '<div><div class="card-title">' + tr("Add material and generate questions", "ضيف مادة وولّد أسئلة") + "</div>" +
        '<div class="card-sub">' + tr("PDF, DOCX or TXT. You can pick several files at once.", "PDF أو DOCX أو TXT. تقدر تختار كذا ملف مرة واحدة.") + "</div></div>" +
        '<label class="btn btn-primary' + (busy ? " disabled" : "") + '" for="genFiles" style="cursor:pointer">' +
          A.icon("upload", 15) + " " + tr("Choose files", "اختار ملفات") + "</label>" +
        '<input type="file" id="genFiles" class="hide" data-file="gen" multiple accept=".pdf,.docx,.txt">' +
      "</div>" +
      '<div id="genProg" style="margin-block-start:12px">' + A.genProgress() + "</div></div>";
  };

  A.genProgress = function () {
    var g = s.gen || {};
    if (!g.files || !g.files.length) {
      return '<div class="tiny muted">' + tr("Nothing chosen yet.", "لسه مفيش حاجة متختارة.") + "</div>";
    }
    var names = g.files.map(function (f) { return A.esc(f.name); }).join(" · ");
    var bar = g.total ? Math.round((g.index / g.total) * 100) : 0;
    return '<div class="tiny muted" style="margin-block-end:6px">' + names + "</div>" +
      (g.total
        ? '<div class="bar"><span style="width:' + bar + '%"></span></div>' +
          '<div class="row-wrap" style="justify-content:space-between;margin-block-start:6px">' +
            '<span class="tiny muted">' + tr("part " + Math.min(g.index, g.total) + " of " + g.total, "جزء " + Math.min(g.index, g.total) + " من " + g.total) + "</span>" +
            '<span class="tiny"><b>' + (g.items || 0) + "</b> " + tr("questions", "سؤال") + "</span></div>"
        : "") +
      (g.message ? '<div class="tiny" style="margin-block-start:6px">' + A.esc(g.message) + "</div>" : "") +
      (g.failed && g.failed.length
        ? '<div class="tiny" style="color:var(--warn);margin-block-start:6px">' +
          tr(g.failed.length + " part(s) failed: " + (g.failed[0].message || ""), "فشل " + g.failed.length + " جزء: " + (g.failed[0].message || "")) + "</div>" +
          '<button class="btn btn-sm btn-ghost" style="margin-block-start:6px" data-act="gem:retry">' + tr("Retry the failed parts", "أعد المحاولة للأجزاء اللي فشلت") + "</button>"
        : "") +
      (g.busy ? "" : (g.items
        ? '<button class="btn btn-primary btn-sm" style="margin-block-start:8px" data-act="gem:keep">' + tr("Keep these " + g.items + " questions", "احفظ الـ " + g.items + " سؤال") + "</button>"
        : ""));
  };

  /* ---------------------------------------------------------------- actions */
  A.genStart = function () {
    var g = s.gen || {};
    if (!window.Gemini.hasKey()) { A.toast(tr("Add your Gemini key in Settings first.", "ضيف مفتاح Gemini في الإعدادات الأول.")); A.go("settings"); return; }
    if (!g.files || !g.files.length) { A.toast(tr("Choose at least one file.", "اختار ملف واحد على الأقل.")); return; }
    s.gen = { files: g.files, busy: true, index: 0, total: 0, items: 0, failed: [], message: tr("Reading the files…", "بيقرأ الملفات…") };
    paint();

    var all = [], failed = [];
    var chain = Promise.resolve();
    g.files.forEach(function (f, i) {
      chain = chain.then(function () {
        s.gen.message = tr("Reading " + f.name + " (" + (i + 1) + " of " + g.files.length + ")…", "بيقرأ " + f.name + " (" + (i + 1) + " من " + g.files.length + ")…");
        paint();
        Bank.touch(f.name);
        return Gemini.extract(f).then(function (r) { return r.text || ""; }).then(function (text) {
          var cs = Gemini.chunks(text, 6000);
          if (!cs.length) return;
          s.gen.total = (s.gen.total || 0) + cs.length;
          s.gen.message = tr("Generating…", "بيولّد…");
          paint();
          var job = { chunks: cs, items: [], seen: {}, index: 0, failed: [],
                      level: (s.gem && s.gem.level) || "medium",
                      outLang: (s.gem && s.gem.lang) || (s.lang === "ar" ? "ar" : "en"),
                      file: f.name,
                      sourceId: "gen-" + Date.now().toString(36) + "-" + i,
                      sourceName: f.name.slice(0, 120) };
          return Gemini.run(job, function (e) {
            s.gen.index = e.index; s.gen.items = all.length + e.items; s.gen.failed = job.failed || [];
            s.gen.message = e.phase === "batch-failed" ? tr("A part failed, continuing with the rest.", "جزء فشل، وبيكمّل الباقي.") : tr("Generating…", "بيولّد…");
            paint();
          }).then(function (out) {
            Bank.add(out.items, job.level);      /* straight into the saved bank */
            all = all.concat(out.items);
            failed = failed.concat(out.failed || []);
          });
        });
      });
    });
    chain.then(function () {
      s.gen.busy = false;
      s.gen.items = all.length;
      s.gen.failed = failed;
      s.gen.job = { items: all, failed: failed };
      s.gen.message = all.length
        ? tr("Done. They are saved to this source.", "خلص. اتحفظوا على المصدر ده.")
        : tr("No valid questions came back. Check the key and try again.", "مفيش أسئلة صالحة رجعت. راجع المفتاح وجرّب تاني.");
      paint();
    }).catch(function (err) {
      s.gen.busy = false;
      s.gen.message = err.message || String(err);
      paint();
    });
  };

  A.genKeep = function () {
    var g = s.gen || {};
    var items = (g.job && g.job.items) || [];
    if (!items.length) return;
    Store.importBank(items).then(function () {
      A.toast(tr(items.length + " questions added.", items.length + " سؤال اتضافوا."));
      setTimeout(function () { window.location.reload(); }, 700);
    }).catch(function (e) { A.toast(e.message || String(e)); });
  };

  function paint() {
    var box = document.getElementById("genProg");
    if (box) box.innerHTML = A.genProgress();
    else A.render();
  }

  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    var p = node.getAttribute("data-act").split(":");
    if (p[0] === "scope") {
      if (p[1] === "save") {
        var sbox = document.getElementById("scopeBox");
        try { localStorage.setItem("aptd.scope.v1", sbox ? sbox.value : ""); } catch (e) {}
        A.toast(tr("Scope saved.", "الأجزاء اتحفظت.")); A.render();
      }
      if (p[1] === "clear") {
        try { localStorage.removeItem("aptd.scope.v1"); } catch (e) {}
        A.toast(tr("Scope cleared.", "الأجزاء اتمسحت.")); A.render();
      }
      return;
    }
    if (p[0] === "instr" && p[1] === "share" && window.Shared) {
      var on = node.checked;
      Shared.setInstrShared(on).then(function () {
        A.toast(on ? tr("Your instructions are shared now.", "تعليماتك بقت مشتركة.") : tr("Sharing is off; nobody sees them.", "المشاركة اتقفلت؛ محدش بيشوفها."));
        A.render();
      });
      return;
    }
    if (p[0] === "acct" && p[1] === "retry" && window.Shared) {
      A.toast(tr("Trying again...", "بنجرب تاني..."));
      Shared.onLoad().then(function () { A.render(); });
      return;
    }
    if (p[0] === "acct" && p[1] === "delsrc") {
      var f = act.slice("acct:delsrc:".length);
      if (window.Shared && Shared.isLocked && Shared.isLocked(f)) {
        A.toast(tr("That source is fixed and cannot be removed.", "المصدر ده ثابت وماينفعش يتمسح."));
        return;
      }
      if (Bank.clearSource(f)) { A.toast(tr("Removed.", "اتمسح.")); A.render(); }
      return;
    }
    if (p[0] === "sync" && p[1] === "now" && window.Sync) {
      /* paint the working state first: the press must show something at once,
         then the same card reports what the attempt actually did */
      var pr = Sync.flush();
      A.render();
      Promise.resolve(pr).then(function () { A.render(); }).catch(function () { A.render(); });
      return;
    }
    if (p[0] === "bk") {
      if (p[1] === "export") {
        var grab = (Backup.collectAll ? Backup.collectAll() : Promise.resolve(Backup.collect()));
        grab.then(function (payload) {
        var blob = new Blob([JSON.stringify(payload, null, 1)], { type: "application/json" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url; a.download = Backup.fileName(); document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
          var n = (payload.questions || []).length;
          A.s.backupMsg = tr("Saved " + Backup.fileName() + " with " + n + " question(s).",
                             "اتحفظ ملف " + Backup.fileName() + " وفيه " + n + " سؤال.");
          A.render();
        });
        return;
      }
      if (p[1] === "apply" && A.s.backupPending) {
        var pending = A.s.backupPending.payload;
        A.s.backupPending = null;
        A.s.backupMsg = tr("Importing…", "بيستورد…");
        A.render();
        Promise.resolve(Backup.apply(pending)).then(function (out) {
          A.s.backupMsg = out && out.ok
            ? tr("Added " + out.add + " question(s) and " + out.resultsAdd + " result(s); " + out.skip + " were already here." +
                 (out.cloud ? " " + out.cloud + " also went to your account." : ""),
                 "اتضاف " + out.add + " سؤال و" + out.resultsAdd + " نتيجة؛ و" + out.skip + " كانوا موجودين بالفعل." +
                 (out.cloud ? " و" + out.cloud + " اترفعوا على حسابك كمان." : ""))
            : tr("That file could not be imported.", "الملف ده مااتسوردش.");
          A.render();
        }).catch(function () {
          A.s.backupMsg = tr("That file could not be imported.", "الملف ده مااتسوردش.");
          A.render();
        });
        return;
      }
      if (p[1] === "cancel") { A.s.backupPending = null; A.s.backupMsg = ""; A.render(); }
      return;
    }
    if (p[0] === "tok") {
      if (p[1] === "save") {
        var tb = document.getElementById("tokLimit");
        var v = parseInt(String((tb || {}).value || "").replace(/[^0-9]/g, ""), 10);
        Gemini.setDailyLimit(v || Gemini.DEFAULT_LIMIT);
        A.toast(tr("Daily limit saved.", "الحد اليومي اتحفظ.")); A.render();
      }
      if (p[1] === "reset") {
        Gemini.resetUsage();
        A.toast(tr("Today's count is back to zero.", "عدّاد النهاردة رجع صفر.")); A.render();
      }
      return;
    }
    if (p[0] === "instr") {
      if (p[1] === "save") {
        var ibox = document.getElementById("instrBox");
        try { localStorage.setItem("aptd.instr.v1", ibox ? ibox.value : ""); } catch (e) {}
        if (window.Shared && Shared.syncSharedInstr) { try { Shared.syncSharedInstr(); } catch (e) {} }
        A.toast(tr("Your instructions are saved.", "تعليماتك اتحفظت.")); A.render();
      }
      if (p[1] === "clear") {
        try { localStorage.removeItem("aptd.instr.v1"); } catch (e) {}
        A.toast(tr("Your instructions are cleared.", "تعليماتك اتمسحت.")); A.render();
      }
      return;
    }
    if (p[0] !== "gem") return;
    if (p[1] === "save") {
      var k = (document.getElementById("gk") || {}).value || "";
      var m = (document.getElementById("gm") || {}).value || "";
      Gemini.setKey(k); if (m) Gemini.setModel(m);
      var cloudNow = false, uidNow = false;
      try { cloudNow = !!(window.Store && Store.mode && Store.mode() === "firebase"); uidNow = !!(window.Store && Store.currentUser && Store.currentUser()); } catch (e) {}
      A.toast(cloudNow && uidNow
        ? tr("Saved in your account.", "اتحفظ على حسابك.")
        : tr("Saved in this browser.", "اتحفظ في المتصفح ده."));
      A.render(); return;
    }
    if (p[1] === "adopt") {
      Promise.resolve(Gemini.adoptBrowserKey()).then(function (ok) {
        A.toast(ok ? tr("Moved to your account.", "اتنقل على حسابك.") : tr("Nothing to move.", "مفيش حاجة تتنقل."));
        A.render();
      });
      return;
    }
    if (p[1] === "clear") { Gemini.setKey(""); A.toast(tr("Key removed.", "المفتاح اتمسح.")); A.render(); return; }
    if (p[1] === "test") {
      var msg = document.getElementById("gemMsg");
      if (msg) msg.innerHTML = '<span class="muted">' + tr("Checking…", "بيجرّب…") + "</span>";
      Gemini.test().then(function (r) {
        if (msg) msg.innerHTML = '<span style="color:var(--ok);font-weight:650">' + tr("Working: ", "شغّال: ") + A.esc(r.text) + "</span>";
      }).catch(function (err) {
        if (msg) msg.innerHTML = '<span style="color:var(--bad);font-weight:650">' + A.esc(err.message || String(err)) + "</span>";
      });
      return;
    }
    if (p[1] === "retry") { A.genStart(); return; }
    if (p[1] === "keep") { A.genKeep(); return; }
  });

  document.addEventListener("change", function (e) {
    if (e.target && e.target.getAttribute && e.target.getAttribute("data-file") === "seedbook") {
      var sb = (e.target.files || [])[0];
      if (!sb) return;
      var out = A.s.one && A.s.one.book;
      Gemini.extract(sb).then(function (r) {
        var text = (r && r.text) || "";
        if (!String(text).trim()) { A.toast(tr("That file has no text the site can read.", "الملف ده مفيهوش نص ينفع الموقع يقراه.")); return null; }
        return Store.saveBookText(text, sb.name).then(function (r) {
          A.toast(tr("The book is in the centre now. Nobody uploads it again.", "المنهج بقى في المركز. محدش هيرفعه تاني."));
          if (window.Shared && Shared.bookInfoReset) Shared.bookInfoReset();
          if (window.Shared && Shared.bookInfo) Shared.bookInfo().then(function () { A.render(); });
          if (A.s.one) { A.s.one.book = null; A.s.one.bookLoaded = false; }
          A.render();
          return r;
        });
      }).catch(function (err) { A.toast((err && err.message) || String(err)); });
      return;
    }
    if (e.target && e.target.getAttribute && e.target.getAttribute("data-file") === "backup") {
      var bf = e.target.files && e.target.files[0];
      if (!bf) return;
      var reader = new FileReader();
      reader.onload = function () {
        var payload = null;
        try { payload = JSON.parse(String(reader.result || "{}")); } catch (err) { payload = null; }
        Promise.resolve(Backup.preview(payload)).then(function (p) {
          if (!p || !p.ok) { A.s.backupMsg = tr("That is not a backup file.", "ده مش ملف نسخة احتياطية."); A.s.backupPending = null; A.render(); return; }
          A.s.backupPending = { payload: payload, add: p.add, skip: p.skip, resultsAdd: p.resultsAdd, settingsChange: p.settingsChange };
          A.s.backupMsg = "";
          A.render();
        }).catch(function () {
          A.s.backupMsg = tr("That is not a backup file.", "ده مش ملف نسخة احتياطية.");
          A.s.backupPending = null;
          A.render();
        });
      };
      reader.readAsText(bf);
      return;
    }
    if (!e.target.getAttribute || e.target.getAttribute("data-file") !== "gen") return;
    var files = Array.prototype.slice.call(e.target.files || []);
    if (!files.length) return;
    files.forEach(function (f) { Bank.touch(f.name); });
    s.gen = { files: files, busy: false, index: 0, total: 0, items: 0, failed: [], message: "" };
    A.render();
    A.genStart();
  });
})();

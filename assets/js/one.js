/* ==========================================================================
   APTD Prep — the one page.
   Setup (upload, count, difficulty, optional timer) -> generation -> exam ->
   result. Everything else in the app is behind this file: the shell renders
   this view and nothing else.
   ========================================================================== */
(function () {
  var A = window.App, s = A.s;

  s.one = s.one || { phase: "setup", files: [], count: 10, level: "mixed", timer: true, mode: "immediate", src: "new", srcTouched: false, outLang: null, setOpen: null, setSel: {}, scope: "curriculum", plan: null, kind: "curriculum", adv: false, bankKey: "", savedUsed: 0, shuffle: true,
    timeMode: "none", timeMin: 60,
    arc: [], arcAsk: null, arcLoaded: false, poolOpen: false, poolAsk: null,
    book: null, bookLoaded: false };
  /* the last time setting is remembered on the device, like the other controls */
  try {
    var savedTime = JSON.parse(localStorage.getItem("aptd.time.v1") || "null");
    if (savedTime && savedTime.mode) { s.one.timeMode = savedTime.mode === "custom" ? "custom" : "none"; }
    if (savedTime && savedTime.min) { s.one.timeMin = Math.max(1, Math.min(600, parseInt(savedTime.min, 10) || 60)); }
  } catch (e) {}

  function tr(en, ar) { return s.lang === "ar" ? ar : en; }
  /* the generation language: his pick, defaulting to the interface language */
  function outLang(o) { return (o && o.outLang) || (s.lang === "ar" ? "ar" : "en"); }
  function one() { return s.one; }

  /* A message is kept in both languages, so switching the site's language never
     leaves the other one's words on the screen. */
  function say(o, en, ar) { o.message = { en: en, ar: ar }; return o.message; }
  function msgText(o) {
    var m = o && o.message;
    if (m && typeof m === "object") return (s.lang === "ar" ? (m.ar || m.en) : (m.en || m.ar)) || "";
    return m || "";
  }

  /* a file in the generate selection is either one just picked ({name, file})
     or one taken back out of the archive ({name, text}) */
  function nameOf(x) { return String((x && x.name) || ""); }
  function keptText(x) { return (x && typeof x.text === "string") ? x.text : ""; }
  function textOf(x) {
    var have = keptText(x);
    if (have) return Promise.resolve(have);
    var f = (x && x.file) ? x.file : x;
    if (!f || !window.Gemini || !Gemini.extract) return Promise.resolve("");
    return Gemini.extract(f).then(function (r) { return (r && r.text) || ""; }).catch(function () { return ""; });
  }

  /* the files already uploaded keep their text on the device, so one can be
     generated from again without finding it on disk */
  function loadArchive() {
    if (!window.Archive) { one().arc = []; one().arcLoaded = true; return Promise.resolve([]); }
    return Archive.list().then(function (l) {
      one().arc = l || []; one().arcLoaded = true; return one().arc;
    }).catch(function () { one().arc = []; return []; });
  }
  function archiveEntry(e) {
    if (!window.Archive || !e || !e.file || keptText(e)) return;
    Gemini.extract(e.file).then(function (r) {
      var text = (r && r.text) || "";
      if (!String(text).trim()) return null;
      e.text = text;
      return Archive.put({ name: e.name, text: text, size: (e.file && e.file.size) || 0, pages: (r && r.pages) || null });
    }).then(function () {
      /* the owner's device sends the book to the centre once, by itself */
      if (window.Shared && Shared.seedBook) { try { Shared.seedBook(); } catch (x) {} }
      return loadArchive();
    }).then(function () { repaintQuiet(); }).catch(function () {});
  }
  /* a background repaint must never steal the cursor from a field he is in */
  function repaintQuiet() {
    var a = document.activeElement;
    if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA")) return;
    paint();
  }
  function paint() {
    var host = document.getElementById("oneBody");
    if (host) { host.innerHTML = A.oneBody(); }
    else A.render();
  }

  /* ---------------------------------------------------------------- setup */
  /* Advanced options: one line that opens. Closed by default, so the screen
     carries only what starting an exam needs. */
  A.oneSetup = function () {
    var o = one();
    /* the archive of files already uploaded is read once per visit to this side */
    /* the archive is read on the part side in both modes: on the generate side
       it is a picker, on the saved side it is a record of what he already has */
    if (!o.arcLoaded && window.Archive) {
      o.arcLoaded = true;
      loadArchive().then(function () { repaintQuiet(); });
    }
    /* and so is the book the centre holds, if there is one */
    if (o.kind !== "part" && !o.bookLoaded && window.Shared && Shared.bookInfo) {
      o.bookLoaded = true;
      Shared.bookInfo().then(function (b) { o.book = b; repaintQuiet(); });
    }
    var hasKey = window.Gemini && Gemini.hasKey();
    var names = (o.files || []).map(function (f) { return A.esc(nameOf(f)); }).join(" · ");
    var key = Bank.keyOf((o.files || []).map(function (f) { return nameOf(f); }));
    /* the count belongs to the file he last worked with, so it is still there
       when he comes back to generate from the same file without re-attaching it.
       It is only ever shown as that file's own count: never on the whole
       curriculum side, and never while an outline is the chosen source. */
    var attached = !!(o.files && o.files.length);
    if (attached) {
      o.lastKey = key;
      o.lastName = (o.files || []).map(function (f) { return nameOf(f); }).join(" \u00b7 ");
    }
    var outlineChosen = o.kind === "part" && !attached && ((fillState().picks || []).length > 0);
    var saved = 0, savedOf = "";
    if (o.kind === "part" && !outlineChosen) {
      if (attached) { saved = Bank.count(key); savedOf = o.lastName || ""; }
      else if (o.lastKey) { saved = Bank.count(o.lastKey); savedOf = o.lastName || ""; }
    }

    return '<div class="one-card">' +
      "<h1>" + tr("APTD practice", "تدريب APTD") + "</h1>" +
      '<p class="sub">' + (o.kind === "part"
        ? tr("Questions on one part of the curriculum.", "أسئلة على جزء معين من المنهج.")
        : (ownerNeedsBook(o)
            ? tr("Questions on the whole curriculum.", "أسئلة على المنهج كامل.")
            : tr("Questions on the whole curriculum. Nothing to upload.", "أسئلة على المنهج كامل. مفيش حاجة تترفع."))) + "</p>" +

      /* the panel comes first: he sets the exam, and only then picks what to
         generate from. It is the same block as the library's, with the same
         one count, so nothing here is a second copy of a setting. */
      setBox(o, { noStart: true }) +

      /* then one clear choice: the whole curriculum, or one part of it */
      '<div class="seg seg-wide">' +
        '<button data-act="one:kind:curriculum" aria-pressed="' + (o.kind !== "part") + '">' + tr("Whole curriculum", "المنهج كامل") + "</button>" +
        '<button data-act="one:kind:part" aria-pressed="' + (o.kind === "part") + '">' + tr("A specific part", "جزء معين") + "</button>" +
      "</div>" +

      /* uploading belongs to making questions, and to nothing else: the
         saved side has nothing to upload, everything it can use is there. */
      (o.kind === "part" ?
        '<label class="drop" for="oneFiles">' +
          A.icon("upload", 22) +
          '<b>' + tr("Upload the file you want to be tested on", "ارفع الملف اللي عايز تتاختبر فيه") + "</b>" +
          '<span class="tiny muted">' + tr("PDF, DOCX or TXT · several files at once", "PDF أو DOCX أو TXT · كذا ملف مرة واحدة") + "</span>" +
        "</label>" +
        '<input type="file" id="oneFiles" class="hide" data-file="one" multiple accept=".pdf,.docx,.txt">'
        : "") +

      (o.kind === "part" ? statementsBlock(o) : "") +
      (o.kind !== "part" ? bookList(o) : "") +

      /* what the exam will cover, said plainly on the whole-curriculum side */
      (o.kind !== "part" && scopeParts().parts.length ?
        '<div class="tiny muted one-scope-note">' + A.esc((function () {
          var sc = scopeParts();
          var open = scopeOpenEnd(sc.parts);
          return tr("Exam scope: " + sc.parts.length + " assigned part(s) of the book.", "المجال: " + sc.parts.length + " جزء محدد من الكتاب.") +
            (open ? tr(" " + open + " have no end marker, so they run on to the next assigned part.",
                       " " + open + " ملهمش علامة نهاية، فبيمتدوا للجزء المحدد اللي بعدهم.") : "");
        })()) + "</div>" : "") +

      '<div class="one-field"><label for="oneNote">' + tr("Notes for this exam only", "ملاحظات للامتحان ده") +
        ' <span class="tiny muted">' + tr("(optional, not saved)", "(اختياري، مش بيتحفظ)") + "</span></label>" +
        '<textarea class="input" id="oneNote" rows="2" dir="auto" style="min-height:58px" data-bind="oneNote" placeholder="' +
          tr("Anything you want this exam to do, like focus on one area.", "أي حاجة عايز الاختبار ده يعملها، زي التركيز على مجال معين.") + '">' + A.esc(o.note || "") + "</textarea></div>" +

      ((o.count || 0) > 200
        ? '<div class="tiny muted" style="margin-block:0 12px">' +
            tr("Over 200 questions runs in batches and can take a while. Everything generated is saved to your bank as it goes, so stopping or running out of quota keeps what was made and you can carry on later.",
               "أكتر من 200 سؤال بيتم على دفعات وممكن ياخد وقت. كل اللي بيتولّد بيتحفظ في بنكك أول بأول، فلو وقفت أو الحصة خلصت اللي اتعمل بيفضل زي ما هو وتقدر تكمل بعدين.") +
          "</div>"
        : "") +

      (hasKey ? "" :
        '<div class="tiny one-nokey">' +
          tr("No Gemini key on this device yet. ", "مفيش مفتاح Gemini على الجهاز ده لسه. ") +
          '<button class="linkish" data-act="nav:account">' + tr("Add it in your account", "ضيفه من حسابك") + "</button>" +
        "</div>") +

      '<button class="btn btn-primary btn-lg btn-block" data-act="one:start"' +
        (((o.files && o.files.length) ||
          (o.kind === "part" ? (fillState().picks || []).length : (o.book && o.book.name))) ? "" : " disabled") + ">" +
        tr("Start", "ابدأ") + "</button>" +

      (saved > 0
        ? '<div class="one-foot"><span class="one-saved">' +
            (attached
              ? tr(saved + " questions already saved for this source", saved + " سؤال محفوظ للمصدر ده")
              : tr(saved + " questions already saved from " + A.esc(savedOf), saved + " سؤال محفوظ من " + A.esc(savedOf))) +
          "</span></div>"
        : "") +
      (msgText(o) ? '<div class="one-msg">' + A.esc(msgText(o)) + "</div>" : "") +
      "</div>";
  };

  /* The book from the centre: a colleague generates whole-curriculum
     questions from it without ever uploading anything. Hidden once this device
     already holds the book itself. */
  /* the book's name as this device knows it: the centre's, never a guess */
  function bookFileName(o) {
    var n = "";
    try { n = String(localStorage.getItem("aptd.book.name.v1") || ""); } catch (e) { n = ""; }
    if (!n && o && o.book && o.book.name) n = o.book.name;
    return n;
  }

  /* the owner, looking at a centre that has no book yet: he is the one who can
     fix it, so his screen says so instead of claiming there is nothing to do */
  function ownerNeedsBook(o) {
    return !!(window.Shared && Shared.isAdmin && Shared.isAdmin()) &&
      !!o.bookLoaded && !(o.book && o.book.name);
  }

  function bookList(o) {
    var b = o.book;
    if (!b || !b.name) {
      /* the centre holds no book: say what is missing and who can fix it,
         in words a colleague can act on, and never ask them to upload it */
      if (!o.bookLoaded) return "";
      /* the owner is never less capable than a member: he can put the book in
         the centre from here and generate from it in the same breath */
      var owner = !!(window.Shared && Shared.isAdmin && Shared.isAdmin());
      if (owner) {
        return '<div class="bank-list"><div class="bank-head">' + tr("The book", "المنهج") + "</div>" +
          '<div class="bank-row"><div class="tiny" style="line-height:1.6;margin-block-end:10px">' +
            A.esc(tr("The book is not in the centre yet. Put it there once from here and generate from it straight away; every account then has it.",
                     "الكتاب لسه مش في المركز. حطه هناك مرة واحدة من هنا وولّد منه على طول؛ وبعدها كل الحسابات عندها الكتاب.")) +
          "</div>" +
          '<div class="row" style="gap:8px;align-items:center">' +
            '<label class="btn btn-sm btn-primary" for="ownerBookFile">' + A.icon("upload", 14) + " " +
              tr("Put the book in the centre", "حط المنهج في المركز") + "</label>" +
            '<input type="file" id="ownerBookFile" class="hide" data-file="ownerbook" accept=".pdf,.docx,.txt">' +
            '<span class="tiny muted">' + tr("Once, and never again.", "مرة واحدة وخلاص.") + "</span>" +
          "</div></div></div>";
      }
      return '<div class="bank-list"><div class="bank-head">' + tr("The book", "المنهج") + "</div>" +
        '<div class="bank-row"><div class="tiny" style="line-height:1.6">' +
          A.esc(tr("The book is not in the centre yet, so there is nothing to generate the whole curriculum from.",
                   "الكتاب لسه مش في المركز، فمفيش حاجة يتولّد منها المنهج كامل.")) +
          '<br>' + A.esc(tr("Your coach puts it there once from their account. You do not upload anything.",
                            "المدرب بيحطه هناك مرة واحدة من حسابه. انت مش محتاج ترفع أي حاجة.")) +
        "</div></div></div>";
    }
    /* the whole curriculum is this book, so its row stays on the screen and
       shows whether it is attached, never silently missing */
    var picked = (o.files || []).some(function (x) { return nameOf(x) === b.name; });
    return '<div class="bank-list"><div class="bank-head">' + tr("The book", "المنهج") + "</div>" +
      '<div class="bank-row' + (picked ? " bank-row-on" : "") + '"><div class="bank-line">' +
        '<label class="bank-pick"><input type="checkbox" data-act="one:book"' + (picked ? " checked" : "") + ">" +
          '<span class="bank-name" dir="' + A.dirOf(b.name) + '">' + A.esc(b.name) + "</span>" +
          '<span class="bank-count">' + tr("from the centre, no upload", "من المركز، من غير رفع") + "</span></label>" +
      "</div></div></div>";
  }


  /* ---------------------------------------------------------------- generating */
  /* Arabic counts seconds in three shapes: one, two, and the plural that runs
     from three to ten; eleven and up take the singular again */
  function secsWord(n) {
    n = Math.max(0, Math.round(n || 0));
    if (n === 0) return tr("0 seconds", "0 ثانية");
    if (n === 1) return tr("1 second", "ثانية واحدة");
    if (n === 2) return tr("2 seconds", "ثانيتين");
    if (n <= 10) return tr(n + " seconds", n + " ثواني");
    return tr(n + " seconds", n + " ثانية");
  }
  A.oneGen = function () {
    var o = one();
    var failed = !!(o.genFill && o.genFail);
    /* the part-side run keeps its own counters on the fill state; the page
       reads them here so the numbers on it are the run's, not a guess */
    if (o.genFill) {
      var f = fillState();
      /* what this run has already saved, plus what the statement in flight has
         kept so far: the model reports its kept items as they land, so the page
         moves inside a single statement too */
      o.items = (f.written || 0) + (o.genGot || 0);
      o.index = f.done || 0;
      o.total = Math.max(1, ((f.only || f.picks || []).length) || 1);
      /* the bar counts the questions this run actually wrote, not the
         statements it walked: a run that came back short never reads as a
         finished bar */
      o.genPct = Math.max(0, Math.min(100, Math.round((o.items / Math.max(1, o.genTarget || o.items || 1)) * 100)));
    }
    var pct = o.genFill ? (o.genPct || 0) : (o.total ? Math.round((o.index / o.total) * 100) : 0);
    var genLine = (function () {
      if (!o.genFill || failed) return "";
      var tgt = Math.max(1, o.genTarget || o.items || 0);
      var got = o.items || 0;
      var secs = Math.max(0, o.elapsed || 0);
      if (got < 1 || secs < 2) {
        return '<div class="tiny muted" style="margin-block-start:6px">' +
          A.esc(tr("Still working: " + secsWord(secs) + " so far, the estimate starts once the first question is in.",
                   "لسه بيشتغل: عدّى " + secsWord(secs) + "، والتقدير يبدأ لما أول سؤال يخلص.")) + "</div>";
      }
      /* a run can write past the count it was given when a round came back
         short: the page says both numbers rather than hiding the overshoot
         behind the asked-for count */
      if (got >= tgt) {
        return '<div class="tiny muted" style="margin-block-start:6px">' +
          A.esc(tr(got + " written · " + tgt + " asked for · putting the exam together…",
                   "اتكتب " + got + " سؤال · المطلوب " + tgt + " · بجهّز الامتحان…")) + "</div>";
      }
      var left = Math.max(0, tgt - got);
      var secsLeft = Math.round((secs / got) * left);
      var label = secsLeft < 60 ? secsWord(secsLeft)
        : tr(Math.max(1, Math.round(secsLeft / 30) / 2) + " min", Math.max(1, Math.round(secsLeft / 30) / 2) + " دقيقة");
      return '<div class="tiny muted" style="margin-block-start:6px">' +
        A.esc(tr(got + " of " + tgt + " written · about " + label + " left",
                 got + " من " + tgt + " اتكتبوا · فاضل حوالي " + label)) + "</div>";
    })();
    /* a run that stopped keeps its page: the reason, what it managed to write,
       and one way out. «وقّف» is his own choice and leaves at once; a failure is
       the app's and stays until he presses Back */
    var errLine = failed
      ? '<div class="fill-err" style="margin-block-start:10px"><span class="small" dir="auto">' +
        A.esc(o.genErr || tr("The run stopped before it wrote anything.", "التجهيز وقف قبل ما يكتب أي سؤال.")) + "</span></div>" +
        (o.items ? '<div class="tiny muted" style="margin-block-start:6px">' +
          A.esc(tr(o.items + " written and saved before it stopped.", "اتكتب " + o.items + " واتحفظوا قبل ما يقف.")) + "</div>" : "")
      : "";
    return '<div class="one-card">' +
      "<h1>" + tr(failed ? "The run stopped" : "Writing your questions", failed ? "التجهيز وقف" : "بيجهّز أسئلتك") + "</h1>" +
      '<p class="sub">' + (failed
        ? tr("What it wrote is saved. This is why it stopped.", "اللي اتكتب محفوظ. ده السبب إنه وقف.")
        : (o.genFill
          ? tr("This runs on the statements you ticked.", "بيشتغل على البيانات اللي علّمت عليها.")
          : tr("This runs on the material you uploaded.", "بيشتغل على المادة اللي رفعتها."))) + "</p>" +
      '<div class="bar" style="margin-block-start:16px"><span style="width:' + pct + '%"></span></div>' +
      (o.genFill ? '<div class="tiny muted" style="text-align:end;margin-block-start:4px"><span dir="ltr">' + pct + "%</span></div>" : "") +
      '<div class="row-wrap" style="justify-content:space-between;margin-block-start:8px">' +
        '<span class="tiny muted">' + A.esc(o.genFill
          ? (o.total > 1
              ? tr("statement " + Math.min(o.index, o.total) + " of " + o.total, "بيان " + Math.min(o.index, o.total) + " من " + o.total)
              : tr("one statement", "بيان واحد"))
          : (o.total ? tr("part " + Math.min(o.index, o.total) + " of " + o.total, "جزء " + Math.min(o.index, o.total) + " من " + o.total) : tr("reading the files…", "بيقرأ الملفات…"))) +
          ' · <span class="js-gen-live">' + A.esc(tr("working…", "بيشتغل…")) + "</span>" +
          (o.elapsed ? ' · ' + A.esc(secsWord(o.elapsed)) : "") +
          (o.model ? ' · ' + A.esc(String(o.model).replace(/-/g, " ")) + (o.attempt ? tr(" (retry)", " (إعادة)") : "") : "") +
          (o.models && Object.keys(o.models).length
            ? ' · <span dir="ltr">' + A.esc(["hard", "medium", "easy"].filter(function (k) { return o.models[k]; }).map(function (k) { return k + ": " + o.models[k]; }).join(" · ")) + "</span>"
            : "") + "</span>" +
        (o.genFill && !failed ? '<button class="btn btn-sm" data-act="fill:stop">' + tr("Stop", "وقّف") + "</button>" : "") +
        (failed ? '<button class="btn btn-sm" data-act="fill:back">' + tr("Back", "رجوع") + "</button>" : "") +
        '<span class="tiny"><b>' + (o.items || 0) + "</b> " + tr("questions", "سؤال") +
          (o.repaired ? ' <span class="muted">· ' + tr(o.repaired + " repaired", o.repaired + " اتصلحوا") + "</span>" : "") +
          (o.rejected ? ' <span class="muted">· ' + tr(o.rejected + " rejected", o.rejected + " مرفوض") +
            /* the rule names are the app's own English keys: they belong on the
               English screen, not inside an Arabic sentence */
            ((A.s && A.s.lang) === "ar" ? ""
              : (o.reasons && o.reasons.length
                  ? " (" + o.reasons.map(function (x) { return A.esc(x.reason) + " ×" + x.count; }).join(", ") + ")"
                  : "")) + "</span>" : "") + "</span></div>" +
      errLine + genLine +
      (function () {
        if (!window.Gemini || !Gemini.usageState) return "";
        var u = Gemini.usageState();
        var tone = u.level === "over" ? "color:var(--bad)" : (u.level === "warn" ? "color:var(--warn)" : "color:var(--muted)");
        var run = o.tokens ? o.tokens.total : 0;
        return '<div class="tiny" style="margin-block-start:8px;' + tone + '">' +
          A.esc(tr("Tokens today: " + u.spent.toLocaleString() + " of " + u.limit.toLocaleString() + " (" + u.pct + "%)",
                   "توكنز النهاردة: " + u.spent.toLocaleString() + " من " + u.limit.toLocaleString() + " (" + u.pct + "%)")) +
          (run ? A.esc(tr(" · this run: " + run.toLocaleString(), " · الاختبار ده: " + run.toLocaleString())) : "") + "</div>";
      })() +
      (o.quotaSkipped && o.quotaSkipped.length
        ? '<div class="tiny muted" style="margin-block-start:6px">' + A.esc(tr(
            "Out of quota on " + o.quotaSkipped.length + " model(s), so they are skipped for now: " + o.quotaSkipped.join(", ") + ". It carries on with the next one.",
            "الحصة خلصت على " + o.quotaSkipped.length + " موديل، فبيتخطاهم دلوقتي: " + o.quotaSkipped.join(", ") + ". بيكمل باللي بعده.")) + "</div>"
        : "") +
      (o.failed && o.failed.length
        ? '<div class="one-msg">' + A.esc(tr(o.failed.length + " part(s) failed: " + (o.failed[0].message || ""),
                                              "فشل " + o.failed.length + " جزء: " + (o.failed[0].message || ""))) + "</div>" +
          '<div class="row" style="gap:8px"><button class="btn" data-act="one:retry">' + tr("Retry", "أعد المحاولة") + "</button>" +
          '<button class="btn btn-primary" data-act="one:go">' + tr("Start with what we have", "ابدأ باللي موجود") + "</button></div>"
        : "") +
      "</div>";
  };

  /* ---------------------------------------------------------------- exam */
  A.oneExam = function () {
    var st = s.oneExam;
    if (!st) return A.oneSetup();
    var q = st.questions[st.idx];
    var picked = st.answers[st.idx];
    var checked = !!st.checked[st.idx];

    var opts = q.options.map(function (text, i) {
      var cls = "opt", sel = picked === i;
      if (checked) {
        if (i === q.answer) cls += " correct";
        else if (sel) cls += " wrong";
        else cls += " dim";
      } else if (sel) cls += " sel";
      return '<button class="' + cls + '" data-act="one:pick:' + i + '"' + (checked ? " disabled" : "") + ">" +
        '<span class="k">' + "ABCD"[i] + '</span><span class="tx" dir="' + A.dirOf(text) + '">' + A.esc(text) + "</span></button>";
    }).join("");

    var fb = "";
    if (checked) {
      var ok = picked === q.answer;
      fb = '<div class="fb ' + (ok ? "ok" : "bad") + '">' +
        '<div class="fb-head">' + A.icon(ok ? "check" : "x", 18) + (ok ? tr("Correct", "صح") : tr("Not quite", "مش دقيق")) + "</div>" +
        '<div class="fb-why"><b>' + tr("Why the answer is right", "ليه الإجابة صح") + ":</b> " +
          '<span dir="' + A.dirOf(q.why[q.answer]) + '">' + A.esc(q.why[q.answer]) + "</span></div>" +
        (picked != null && !ok ? '<div class="fb-why"><b>' + tr("Why yours is not", "ليه اختيارك مش الأفضل") + ":</b> " +
          '<span dir="' + A.dirOf(q.why[picked]) + '">' + A.esc(q.why[picked]) + "</span></div>" : "") +
        '<div class="fb-why"><b>' + tr("The other options", "الاختيارات التانية") + ":</b>" +
          [0, 1, 2, 3].filter(function (i) { return i !== q.answer && i !== picked; }).map(function (i) {
            return '<div class="fb-other"><span class="k">' + "ABCD"[i] + '</span><span dir="' + A.dirOf(q.why[i]) + '">' + A.esc(q.why[i]) + "</span></div>";
          }).join("") + "</div>" +
        (q.concept ? '<div class="fb-idea"><div class="fb-idea-label">' + tr("The idea behind it", "الفكرة من السؤال") + '</div><span dir="' + A.dirOf(q.concept) + '">' + A.esc(q.concept) + "</span></div>" : "") +
        (q.keys && q.keys.length ? '<div class="keys"><div class="keys-label">' + A.icon("spark", 12) + " " + tr("Key words", "كلمات مفتاحية") + '</div><div class="keys-row">' +
          q.keys.map(function (k) {
            var term = typeof k === "string" ? k : ((k && k.term) || "");
            var gloss = (k && k.gloss) || "";
            return '<span class="key" dir="' + A.dirOf(term) + '">' + A.esc(term) +
              (gloss ? ' <i class="gloss" dir="' + A.dirOf(gloss) + '">' + A.esc(gloss) + "</i>" : "") + "</span>";
          }).join("") + "</div></div>" : "") +
        "</div>";
    }

    return '<div class="one-card">' +
      '<div class="row-wrap" style="justify-content:space-between;gap:10px">' +
        '<div class="tiny muted">' + tr("Question " + (st.idx + 1) + " of " + st.questions.length, "سؤال " + (st.idx + 1) + " من " + st.questions.length) + "</div>" +
        '<div class="row" style="gap:8px">' +
          (s.one.timer ? '<span class="timer js-one-timer">' + A.icon("clock", 14) + ' <span class="js-one-timer-text">' + A.fmtClock(A.oneRemaining()) + "</span></span>" : "") +
          A.qLangSwitch(A.qLangNow(q)) +
        "</div></div>" +
      '<div class="bar" style="margin-block-start:10px"><span style="width:' + Math.round(((st.idx + 1) / st.questions.length) * 100) + '%"></span></div>' +
      '<div class="qstem" dir="' + A.dirOf(q.stem) + '" style="margin-block-start:16px">' + A.esc(q.stem) + "</div>" +
      '<div class="opts">' + opts + "</div>" + fb +
      '<div class="row" style="margin-block-start:16px;justify-content:space-between">' +
        '<button class="btn" data-act="one:prev"' + (st.idx === 0 ? " disabled" : "") + ">" + A.icon("left") + " " + tr("Back", "السابق") + "</button>" +
        (checked
          ? (st.idx < st.questions.length - 1
              ? '<button class="btn btn-primary" data-act="one:next">' + tr("Next", "التالي") + " " + A.icon("right") + "</button>"
              : '<button class="btn btn-primary" data-act="one:finish">' + tr("See the result", "شوف النتيجة") + "</button>")
          : '<button class="btn btn-primary" data-act="one:check"' + (picked == null ? " disabled" : "") + ">" + tr("Check", "تحقق") + "</button>") +
      "</div>" +
      '<div class="row" style="margin-block-start:10px;justify-content:center">' +
        '<a class="small muted" data-act="one:quit" style="cursor:pointer">' + tr("Start over", "ابدأ من جديد") + "</a></div>" +
      "</div>";
  };

  /* ---------------------------------------------------------------- result */
  A.oneResult = function () {
    var r = s.oneResult;
    if (!r) return A.oneSetup();
    var wrong = r.answers.filter(function (a) { return !a.ok; });
    var rows = wrong.map(function (a, i) {
      return '<details class="review-item"><summary>' +
        '<span class="badge bad">' + (i + 1) + "</span>" +
        '<span style="flex:1 1 auto;min-width:0"><span class="small" dir="' + A.dirOf(a.stem) + '" style="font-weight:650;display:block">' + A.esc(a.stem) + "</span></span></summary>" +
        '<div class="review-body">' +
          (a.opts || []).map(function (text, oi) {
            var cls = "opt-line" + (oi === a.correct ? " is-answer" : (oi === a.chosen ? " is-picked-wrong" : ""));
            return '<div class="' + cls + '"><span class="mk">' + "ABCD"[oi] + '</span><span class="tx" dir="' + A.dirOf(text) + '">' + A.esc(text) +
              '<span class="why" dir="' + A.dirOf((a.whys && a.whys[oi]) || "") + '">' + A.esc((a.whys && a.whys[oi]) || "") + "</span></span></div>";
          }).join("") +
          (a.concept ? '<div class="fb-idea"><div class="fb-idea-label">' + tr("The idea behind it", "الفكرة من السؤال") + '</div><span dir="' + A.dirOf(a.concept) + '">' + A.esc(a.concept) + "</span></div>" : "") +
        "</div></details>";
    }).join("");

    return '<div class="one-card">' +
      "<h1>" + tr("Result", "النتيجة") + "</h1>" +
      '<div class="one-score"><b>' + r.correct + "</b><span>/" + r.total + "</span></div>" +
      '<p class="sub">' + tr(r.correct + " of " + r.total + " correct.", r.correct + " من " + r.total + " صح.") + "</p>" +
      (wrong.length
        ? '<div class="section-label" style="margin-block:16px 8px">' + tr("What you got wrong", "اللي غلطت فيه") + "</div>" + rows
        : '<div class="card"><div class="empty"><b>' + tr("Nothing wrong. Every answer was right.", "مفيش غلط. كل الإجابات صح.") + "</b></div></div>") +
      '<button class="btn btn-primary btn-lg btn-block" style="margin-block-start:16px" data-act="one:again">' + tr("New exam", "اختبار جديد") + "</button>" +
      "</div>";
  };

  /* Open on the saved pools whenever there is anything to practise from, until
     the person chooses otherwise. A member who just adopted the coach's bank
     should not land on an empty "generate" card. */
  /* ------------------------------------------------------------- المكتبة
     Every set he has generated, one card each: the part's name (or the whole
     curriculum), how many questions it holds, and a button that sits it as it
     is. Nothing here is published or shared; it is his own bank, grouped. */
  function setRows() {
    var bookFile = (window.Bank && Bank.curriculumFile) ? Bank.curriculumFile() : "";
    var mine = (window.Bank && Bank.poolItems) ? Bank.poolItems("curriculum-mine") : [];
    var everyone = (window.Bank && Bank.poolItems) ? Bank.poolItems("curriculum-all") : [];
    /* the outline is the spine of the library: code -> its place, and the name
       a statement card carries (the same name generation gives it) */
    var idx = {}, titleOf = {};
    ((window.TAXONOMY && TAXONOMY.statements) || []).forEach(function (st, i) {
      idx[st.code] = i;
      titleOf[st.code] = st.en || "";
    });
    function stmtName(code) {
      return code + " — " + String(titleOf[code] || "").replace(/\s+/g, " ").slice(0, 70);
    }
    /* which statement a stored part belongs to, if any. It is decided by the
       statement codes inside its own questions, never by its file name: a card
       whose questions mostly carry one code belongs under that statement, and
       only a card whose questions carry no code at all stays unclassified. */
    function codeOfFile(items) {
      var tally = {}, best = "", n = 0;
      (items || []).forEach(function (q) {
        var c = String((q && q.stmt) || "");
        if (!c || idx[c] == null) return;
        tally[c] = (tally[c] || 0) + 1;
        n++;
        if (tally[c] > (tally[best] || 0)) best = c;
      });
      return (best && tally[best] * 2 >= n) ? best : "";
    }
    var groups = {}, order = [];
    (window.Bank ? Bank.items() : []).forEach(function (q) {
      var f = String((q && (q.file || q.sourceName)) || "").trim();
      /* the book is not a part: the whole curriculum has its own two cards */
      if (!f || f === bookFile) return;
      if (!groups[f]) { groups[f] = { key: f, kind: "file", file: f, count: 0, items: [] }; order.push(f); }
      groups[f].count++;
      groups[f].items.push(q);
    });
    var stmtRows = {}, loose = [];
    order.forEach(function (f) {
      var g = groups[f];
      var code = codeOfFile(g.items);
      if (!code) { loose.push(g); return; }
      var row = stmtRows[code] ||
        (stmtRows[code] = { key: "stmt:" + code, kind: "stmt", code: code, file: stmtName(code), count: 0, files: [] });
      row.count += g.count;
      if (row.files.indexOf(f) < 0) row.files.push(f);
    });
    var rows = [];
    /* his own whole-curriculum questions, then everyone's, then the statements
       in outline order, then anything that belongs to no statement */
    if (mine.length) rows.push({ key: "__mine", kind: "mine", file: "", count: mine.length });
    if (everyone.length) rows.push({ key: "__shared", kind: "shared", file: "", count: everyone.length });
    Object.keys(stmtRows).map(function (c) { return stmtRows[c]; })
      .sort(function (a, b) { return codeCmp(a.code, b.code); })
      .forEach(function (r) { rows.push(r); });
    loose.sort(function (a, b) { return b.count - a.count; })
      .forEach(function (r) { rows.push(r); });
    return rows;
  }

  /* the name on the card, and what its buttons mean */
  function setName(r) {
    if (r.kind === "mine") return tr("My questions", "أسئلتي");
    if (r.kind === "shared") return tr("Everyone's questions", "أسئلة الجميع");
    return r.file;
  }
  function rowItems(r) {
    if (!window.Bank) return [];
    if (r.kind === "mine") return Bank.poolItems("curriculum-mine");
    if (r.kind === "shared") return Bank.poolItems("curriculum-all");
    var names = r.kind === "stmt" ? (r.files || []) : [r.file];
    return Bank.items().filter(function (q) {
      return names.indexOf(String((q && (q.file || q.sourceName)) || "")) >= 0;
    });
  }

  /* One small box for the whole page: the same controls the New exam screen
     has, applied to whichever card he starts. The cards stay cards. */
  /* One panel for every exam setting, laid out as a grid: one cell per setting,
     its label above its own control, equal columns, and the stepper with its
     quick buttons on their own line under the count. The same block sits at the
     top of «اختبار جديد» and in المكتبة, with the same single count. */
  function setBox(o, opts) {
    opts = opts || {};
    var t = o.timeMode === "custom" ? (o.timeMin || 60) : 0;
    var lang = outLang(o);
    var n = (o.setSel ? Object.keys(o.setSel).filter(function (k) { return o.setSel[k]; }).length : 0);
    function cell(label, control, extra) {
      return '<div class="set-cell"><span class="set-label">' + label + "</span>" + control + (extra || "") + "</div>";
    }
    function seg(act, items) {
      return '<div class="seg seg-sm">' + items.map(function (it) {
        return '<button data-act="' + act + ":" + it[0] + '" aria-pressed="' + (!!it[2]) + '">' + it[1] + "</button>";
      }).join("") + "</div>";
    }
    return '<div class="card set-box">' +
      '<div class="set-box-head"><b>' + tr("Exam settings", "إعدادات الاختبار") + "</b>" +
        '<span class="tiny muted">' + tr("These apply to whichever exam you start.", "دي بتتطبق على أي امتحان تبدأه.") + "</span></div>" +
      '<div class="set-grid">' +

        '<div class="set-cell set-cell-count"><span class="set-label">' + tr("Questions", "عدد الأسئلة") + "</span>" +
          '<div class="count-ctl">' +
            '<button class="count-step" type="button" data-act="one:step:-1" aria-label="' + tr("One fewer", "أقل بواحد") + '">&minus;</button>' +
            '<input class="input count-input" id="setCount" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" spellcheck="false" dir="ltr" value="' +
              (o.count || 10) + '" data-bind="oneCount" aria-label="' + tr("Number of questions", "عدد الأسئلة") + '">' +
            '<button class="count-step" type="button" data-act="one:step:1" aria-label="' + tr("One more", "أكتر بواحد") + '">+</button>' +
          "</div>" +
          '<div class="count-presets">' + [25, 50, 100].map(function (v) {
            return '<button class="btn btn-sm" type="button" data-act="one:count:' + v + '">' + v + "</button>";
          }).join("") + "</div></div>" +

        cell(tr("Time", "الوقت"),
          seg("sets:time", [["none", tr("No limit", "بلا حد"), !(t > 0)], ["custom", tr("Custom", "مخصص"), t > 0]]),
          (t > 0 ? '<input class="input set-num" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" spellcheck="false" dir="ltr" value="' +
            t + '" data-bind="setTimeMin" aria-label="' + tr("Minutes", "دقايق") + '" placeholder="' + tr("minutes", "دقايق") + '">' : "")) +

        cell(tr("Order", "الترتيب"),
          seg("one:shuffle", [["on", tr("Shuffled", "عشوائي"), o.shuffle !== false],
                              ["off", tr("In order", "بالترتيب"), o.shuffle === false]])) +

        cell(tr("Questions in", "لغة الأسئلة"),
          seg("one:out", [["ar", tr("Arabic", "عربي"), lang === "ar"],
                          ["en", "EN", lang !== "ar"]])) +

        cell(tr("Feedback", "التصحيح"),
          seg("one:mode", [["immediate", tr("After each", "بعد كل سؤال"), o.mode !== "end"],
                           ["end", tr("At the end", "في الآخر"), o.mode === "end"]])) +

        (opts.noStart ? "" :
          '<div class="set-cell set-cell-start"><span class="set-label">&nbsp;</span>' +
            '<button class="btn btn-primary" data-act="sets:startsel"' + (n ? "" : " disabled") + ">" +
              (n ? tr("Start the ticked (" + n + ")", "ابدأ اللي علّمت عليه (" + n + ")")
                 : tr("Start the ticked", "ابدأ اللي علّمت عليه")) + "</button></div>") +

      "</div></div>";
  }

  /* -------------------------------------------- generating for statements
     Generation lives in one place: «جزء معين». He ticks the statements he
     wants, presses one «ولّد», and the run walks exactly those, topping each up
     to the single shared count without repeating anything already saved. It
     says where it is, it can be stopped, and the place it reached is kept on
     the device so closing the page and coming back carries on. */
  var FILL_LS = "aptd.fill.v1";
  var fillBusy = false, fillTimer = null;
  function fillState() {
    var o = one();
    if (!o.fill) {
      var saved = null;
      try { saved = JSON.parse(localStorage.getItem(FILL_LS) || "null"); } catch (e) { saved = null; }
      o.fill = (saved && typeof saved === "object" && saved.picks) ? saved
        : { on: false, target: 0, idx: 0, done: 0, left: 0, code: "", written: 0, fails: 0, note: "", picks: [] };
    }
    if (!o.fill.picks) o.fill.picks = [];
    return o.fill;
  }
  function fillSave() {
    try { localStorage.setItem(FILL_LS, JSON.stringify(fillState())); } catch (e) {}
  }
  function fillName(st) {
    return st.code + " — " + String(st.en || "").replace(/\s+/g, " ").slice(0, 70);
  }
  /* exactly the ticked statements, in outline order: one list, the same one he
     sees on the screen */
  function fillQueue(f) {
    var stmts = (window.TAXONOMY && TAXONOMY.statements) || [];
    var picks = f.picks || [];
    /* «ابدأ» generates only the ticked statements that hold nothing yet */
    var only = f.only;
    return stmts.filter(function (st) { return picks.indexOf(st.code) >= 0 && (!only || only.indexOf(st.code) >= 0); })
      .map(function (st) { return { kind: "stmt", code: st.code, st: st }; });
  }
  function fillKick() {
    if (!fillState().on || fillBusy || fillTimer) return;
    fillTimer = setTimeout(function () { fillTimer = null; fillTick(); }, 600);
  }
  function fillTick() {
    var o = one(), f = fillState();
    if (!f.on || fillBusy) return;
    if (!window.Gemini || !Gemini.hasKey()) {
      f.on = false; f.thenStart = false; f.only = null;
      f.note = tr("Add your Gemini key first.", "ضيف مفتاح Gemini الأول."); fillSave(); paint(); return;
    }
    var target = Math.max(1, Math.min(200, f.target || o.count || 10));
    var queue = fillQueue(f);
    var step = null;
    f.attempts = f.attempts || {};
    while (f.idx < queue.length) {
      var it = queue[f.idx];
      var nm = fillName(it.st);
      var have = (window.Bank && Bank.count(nm)) || 0;
      /* a statement gets a run, and one more if the first came back short. It
         never spins on the same statement: a model that keeps repeating itself
         would otherwise keep the run going for ever and the exam never start */
      var tried = f.attempts[it.code] || 0;
      /* «ابدأ» means new questions, even for a statement that already holds
         some: what is saved is only there to keep the new ones from repeating.
         Each run asks for the full count again; the count on the line is what
         this run wrote, not what the statement holds. */
      var wrote = (f.byCode && f.byCode[it.code]) || 0;
      /* one run per statement per press, and a second only when the first came
         back short of the count; what is already saved never stops a run */
      if (tried < 1 || (tried < 2 && wrote < target)) {
        /* the retry asks for what this run is still short, not the whole count
           again: a first run that wrote four of five is followed by a request
           for one, never another five. Saved stock is not subtracted either */
        step = { kind: "stmt", code: it.code, name: nm, need: tried < 1 ? target : Math.max(1, target - wrote) };
        break;
      }
      f.idx++; f.done++;
    }
    if (!step) {
      f.on = false;
      /* nothing written and a reason: say the reason, not "done" */
      if (!f.written && f.why) { f.note = causeLine(f.why, f.whyMsg); f.error = true; }
      else { f.note = "done"; f.error = false; }
      fillSave();
      A.stopFillPage();
      /* a run that failed keeps its own page: the reason, what it wrote, and
         Back. «وقّف» is his choice and leaves at once; this is the app's */
      var short = (f.written || 0) < Math.max(1, o.genTarget || 0);
      if (o.genFill && f.why && short) {
        o.genFail = true;
        o.genErr = runStopLine(f.why);
        o.elapsed = Math.round((Date.now() - (o.genAt || Date.now())) / 1000);
        paint(); return;
      }
      if (f.thenStart) { f.thenStart = false; f.only = null; fillSave(); beginFromTicks(); return; }
      o.genFill = false; o.genFail = false; o.genErr = "";
      o.phase = "setup";
      paint(); return;
    }
    f.code = step.name;
    f.left = Math.max(0, queue.length - f.idx);
    fillSave();
    fillBusy = true;
    paint();
    /* the slices are already on this screen: use them, and only read the book
       again when they are not there yet */
    var textP = Promise.resolve(null).then(function () {
      if (o.slices && o.slices.list && o.slices.list.length) return o.slices;
      return Shared.bookText().then(function (b) {
        var text = (b && b.text) || "";
        o.slices = text ? A.bookSlices(text) : { list: [] };
        return o.slices;
      });
    }).then(function (sl) {
      var hit = null;
      ((sl && sl.list) || []).forEach(function (r) { if (r.code === step.code) hit = r; });
      return (hit && hit.text) || "";
    });
    textP.then(function (text) {
      if (!text) throw new Error(tr("That statement is not in the book.", "البيان ده مش موجود في الكتاب."));
      var job = {
        chunks: Gemini.chunks(text, 6000), items: [], seen: {}, index: 0, failed: [],
        level: o.level, count: step.need, outLang: outLang(o),
        /* this statement's share of the run's 50/30/20, dealt once in partStart
           so the one mixed request asks for its own levels */
        mixPlan: (f.plans || {})[step.code] || null,
        file: step.name, seed: Date.now(), spread: true, cover: true,
        avoid: recentStems(step.name), avoidAll: allStems(step.name), note: "",
        integrate: 0,
        sourceId: "fill-stmt-" + Date.now().toString(36), sourceName: step.name
      };
      return Gemini.run(job, function (ev) {
        if (o.genFill && ev) {
          o.genGot = Math.max(0, ev.items || 0);
          o.genSlot = ev.index || 0; o.genSlots = ev.total || 0;
        }
        paint();
      }).then(function (out) {
        o.genGot = 0; o.genSlot = 0; o.genSlots = 0;
        /* the count is what he asked for, not a ceiling to overshoot: anything
           past what this statement still needs is dropped here, never saved,
           never handed to the exam and never counted twice against his tokens */
        var already = (f.byCode && f.byCode[step.code]) || 0;
        var room = Math.max(0, Math.max(1, f.target || o.count || 10) - already);
        var keep = (out && out.items || []).filter(function (q) { return q && q.stem; }).slice(0, room);
        var added = (window.Bank && Bank.add && keep.length) ? Bank.add(keep, o.level) : 0;
        f.written = (f.written || 0) + added;
        /* the run's own items, kept for the exam that opens next: the library
           groups a statement card by the codes inside its questions, so a
           freshly written set can sit under another statement's card and the
           ticked statements then look empty even though it was saved */
        f.fresh = f.fresh || []; f.byCode = f.byCode || {};
        keep.forEach(function (q) { f.fresh.push(q); });
        f.byCode[step.code] = already + added;
        f.fails = 0;
        f.attempts = f.attempts || {};
        f.attempts[step.code] = (f.attempts[step.code] || 0) + 1;
        if (!added) {
          f.idx++; f.done++;
          /* keep the reason the batch failed: the run collects it, and the
             line the user sees must name it instead of guessing */
          var lastFail = (out && out.failed && out.failed.length) ? out.failed[out.failed.length - 1] : null;
          f.why = (out && out.stats && out.stats.fatalCode) || (lastFail && lastFail.code) || "";
          f.whyMsg = (out && out.stats && out.stats.fatal) || (lastFail && lastFail.message) || "";
        } else { f.why = ""; f.whyMsg = ""; }
        fillSave();
      });
    }).then(function () {
      fillBusy = false; fillSave(); paint();
      if (fillState().on) setTimeout(fillTick, 500);
    }).catch(function (err) {
      fillBusy = false;
      var code = (err && err.code) || "";
      f.fails = (f.fails || 0) + 1;
      f.why = code; f.whyMsg = (err && err.message) || String(err);
      f.note = causeLine(code, f.whyMsg); f.error = true;
      /* a reason that will not change by waiting ends the run now, and says so;
         a network blip is retried on its own */
      var fatal = code === "no-key" || code === "quota" || code === "model" || code === "request";
      fillSave(); paint();
      if (fatal || f.fails >= 5) {
        f.on = false;
        if (f.thenStart && f.written > 0) { f.thenStart = false; f.only = null; fillSave(); beginFromTicks(); return; }
        f.thenStart = false; f.only = null; fillSave(); paint(); return;
      }
      setTimeout(fillTick, 45000);
    });
  }
  A.fillKick = fillKick;

  /* «ابدأ» on the part side: the ticked statements are the source. Those that
     already hold questions are sat as they are; those that hold none are
     generated first with the panel's count, then the exam opens on all of
     them. If it cannot start it says why in one line, never silence. */
  /* One plain line for a failed run, in his language, naming the cause. No
     code, no HTTP number, no English sentence on an Arabic screen. Every
     failure the app can hit has a line here, so nothing ever ends silently. */
  var CAUSES = {
    "no-key": ["Add your Gemini key first.", "ضيف مفتاح Gemini الأول."],
    quota: ["Gemini's quota is used up for now. Nothing that was written is lost: try again in a while or tomorrow.",
            "حصة Gemini خلصت دلوقتي. اللي اتكتب مش ضايع: جرّب تاني بعد شوية أو بكرة."],
    model: ["No model on your key could answer. Check the model on My account.",
            "مفيش موديل على مفتاحك ردّ. راجع الموديل في «حسابي»."],
    request: ["Gemini refused the request itself, so nothing was written.", "Gemini رفض الطلب نفسه، فمفيش حاجة اتكتبت."],
    timeout: ["Gemini did not answer in time. What came back before that is saved.",
              "Gemini ما ردّش في الوقت. اللي رجع قبل كده محفوظ."],
    busy: ["Gemini is busy right now. Try again in a minute.", "Gemini مشغول دلوقتي. جرّب تاني بعد دقيقة."],
    network: ["The connection to Gemini failed. Check the network and try again.",
              "الاتصال بـGemini فشل. راجع الشبكة وجرّب تاني."]
  };
  function causePair(code) {
    var hit = CAUSES[String(code || "")] ||
      ["Gemini came back with nothing for the ticked statements. Try again, or tick another statement.",
       "Gemini رجع من غير أسئلة للبيانات اللي علّمت عليها. جرّب تاني، أو علّم على بيان تاني."];
    return { en: hit[0], ar: hit[1] };
  }
  function causeLine(code) { var p = causePair(code); return tr(p.en, p.ar); }
  /* the app already classified the refusal; the run page says only that the
     request stopped and that what was written is kept. It does not decide how
     long it lasts or what kind of refusal it was */
  function runStopLine(code) {
    if (code === "quota") return tr("Gemini stopped this request for now. What it wrote is saved.",
      "Gemini وقف الطلب ده مؤقتًا. اللي اتكتب محفوظ.");
    return causeLine(code);
  }
  /* one line when a level holds fewer than the exam asked for: said plainly,
     never quietly filled from another level */
  function levelPair(short, got, want) {
    if (!short || !short.length) return { en: "", ar: "" };
    /* no level filter any more: the only shortfall there is, is not enough saved */
    if (short.length === 1 && short[0].level === "any") {
      return {
        en: "Only " + got + " of the " + want + " you asked for: that is every saved question there is.",
        ar: "فيه " + got + " بس من " + want + " اللي طلبتهم: ده كل المحفوظ."
      };
    }
    var en = short.map(function (x) {
      return x.got + " " + ({ hard: "hard", medium: "medium", easy: "easy" }[x.level] || x.level) + " of " + x.want;
    }).join(", ");
    var ar = short.map(function (x) {
      return x.got + " " + ({ hard: "صعب", medium: "متوسط", easy: "سهل" }[x.level] || x.level) + " من " + x.want;
    }).join("، ");
    return {
      en: "Only " + got + " of the " + want + " you asked for: the saved questions hold " + en + ".",
      ar: "فيه " + got + " بس من " + want + " اللي طلبتهم: المحفوظ فيه " + ar + "."
    };
  }
  function levelLine(short, got, want) {
    var p = levelPair(short, got, want);
    return p.en ? tr(p.en, p.ar) : "";
  }
  function tickedItems() {
    var picks = fillState().picks || [], pool = [];
    setRows().forEach(function (r) {
      if (r.kind === "stmt" && picks.indexOf(String(r.code)) >= 0) pool = pool.concat(rowItems(r));
    });
    return pool;
  }
  /* overlapping cards can offer the same question twice: dedupe on its own id,
     or its normalised stem when it has none, before the count is applied */
  function uniqQuestions(list) {
    var out = [], seen = {};
    (list || []).forEach(function (q) {
      if (!q) return;
      var k = q.id || (window.Bank && Bank.norm ? Bank.norm(q.stem) : String(q.stem || ''));
      if (!k || seen[k]) return;
      seen[k] = 1; out.push(q);
    });
    return out;
  }
  function beginFromTicks() {
    var o = one(), f = fillState();
    /* a run that just wrote questions opens on those and nothing else; a
       start with no run behind it sits what is saved for the ticked
       statements, as before. A fresh run that wrote nothing never falls back
       to saved questions: it says what happened and stays put. */
    var ranFresh = !!(f.byCode && Object.keys(f.byCode).length);
    var fresh = (f.fresh && f.fresh.length) ? f.fresh.slice() : null;
    if (ranFresh && !fresh) {
      f.note = f.why ? causeLine(f.why, f.whyMsg)
        : tr("No questions came back for the ticked statements.", "مرجعتش أسئلة للبيانات اللي علّمت عليها.");
      f.error = true;
      A.stopFillPage();
      if (o.genFill) { o.genFail = true; o.genErr = f.note; o.elapsed = Math.round((Date.now() - (o.genAt || Date.now())) / 1000); }
      else { o.phase = "setup"; }
      fillSave(); paint(); return;
    }
    var pool = fresh || tickedItems();
    if (!pool.length) {
      f.note = f.why ? causeLine(f.why, f.whyMsg)
        : tr("No questions came back for the ticked statements.", "مرجعتش أسئلة للبيانات اللي علّمت عليها.");
      f.error = true;
      A.stopFillPage();
      if (o.genFill) { o.genFail = true; o.genErr = f.note; o.elapsed = Math.round((Date.now() - (o.genAt || Date.now())) / 1000); }
      else { o.phase = "setup"; }
      fillSave(); paint(); return;
    }
    /* the true number he asked for: statements that ran times the count, so a
       shortfall is reported against the request and never against what
       happened to survive */
    var ranN = fresh ? Math.max(1, Object.keys(f.byCode || {}).length) : 1;
    var want0 = fresh
      ? Math.max(1, ranN * Math.max(1, f.target || o.count || 10))
      : Math.max(1, o.count || pool.length);
    var lv = Bank.pickLevel(pool, want0, "any", outLang(o));
    if (!lv.items.length) {
      f.note = f.why ? causeLine(f.why, f.whyMsg)
        : tr("The ticked statements hold no questions at this level yet.", "البيانات اللي علّمت عليها مفيهاش أسئلة بالمستوى ده لسه.");
      f.error = true;
      A.stopFillPage();
      if (o.genFill) { o.genFail = true; o.genErr = f.note; o.elapsed = Math.round((Date.now() - (o.genAt || Date.now())) / 1000); }
      else { o.phase = "setup"; }
      fillSave(); paint(); return;
    }
    var notice = levelLine(lv.short, lv.items.length, want0);
    f.note = ""; f.error = false; fillSave();
    o.genFill = false; o.genFail = false; o.genErr = "";
    /* the run's own total, so three statements at two each sit six, not two */
    A.oneBegin(lv.items, notice, lv.items.length);
  }
  function partStart() {
    var o = one(), f = fillState();
    /* «ابدأ» on «اختبار جديد» means new questions, even for a statement that
       already holds some: what is saved is only used to keep the new ones from
       repeating. Sitting saved questions is the Library's own start. */
    var empties = (f.picks || []).slice();
    if (!empties.length) { beginFromTicks(); return; }
    if (!window.Gemini || !Gemini.hasKey()) {
      f.note = tr("Add your Gemini key first.", "ضيف مفتاح Gemini الأول."); fillSave(); paint(); return;
    }
    f.on = true; f.thenStart = true; f.only = empties;
    f.target = Math.max(1, Math.min(200, o.count || 10));
    /* the 50/30/20 is planned once for the whole run and then dealt across the
       statements, so three statements at two each plan 3 hard, 2 medium and 1
       easy between them instead of 1 hard and 1 medium three times. One call
       per statement then asks for exactly its own share. */
    (function () {
      var picksN = Math.max(1, empties.length), tot = f.target * picksN;
      var g = { hard: Math.floor(tot * 0.6), medium: Math.floor(tot * 0.4), easy: 0 };
      var leftN = tot - g.hard - g.medium - g.easy;
      var rem = [{ k: "hard", r: tot * 0.5 - g.hard }, { k: "medium", r: tot * 0.3 - g.medium }, { k: "easy", r: tot * 0.2 - g.easy }]
        .sort(function (a, b) { return b.r - a.r; });
      for (var z = 0; z < leftN; z++) g[rem[z % 3].k]++;
      var seq = [];
      for (var a1 = 0; a1 < g.hard; a1++) seq.push("hard");
      for (var a2 = 0; a2 < g.medium; a2++) seq.push("medium");
      for (var a3 = 0; a3 < g.easy; a3++) seq.push("easy");
      f.plans = {};
      empties.forEach(function (code, i) {
        var pl = { hard: 0, medium: 0, easy: 0 };
        for (var k = i; k < seq.length; k += picksN) pl[seq[k]]++;
        f.plans[code] = pl;
      });
    })();
    f.startedAt = Date.now();
    f.idx = 0; f.done = 0; f.written = 0; f.fails = 0; f.note = ""; f.code = "";
    f.why = ""; f.whyMsg = ""; f.error = false; f.attempts = {};
    f.fresh = []; f.byCode = {};
    f.left = empties.length;
    /* the run gets its own page from the first second: the builder is for
       choosing, this page is for waiting */
    o.genFill = true;
    o.phase = "gen";
    o.index = 0; o.total = empties.length; o.items = 0; o.elapsed = 0;
    o.genGot = 0; o.genSlot = 0; o.genSlots = 0; o.genFail = false; o.genErr = "";
    o.genAt = Date.now(); o.genTarget = Math.max(1, f.target) * empties.length;
    A.startFillPage();
    fillSave(); paint();
    setTimeout(fillTick, 200);
  }
  /* entering «اختبار جديد» chooses nothing for him */
  A.oneEnter = function () {
    var o = one();
    if (o.phase && o.phase !== "setup") return;
    var f = fillState();
    if (f.on) return;
    f.picks = []; f.only = null; f.thenStart = false; f.note = ""; f.error = false; f.why = ""; f.whyMsg = ""; fillSave();
    o.files = []; o.setSel = {}; o.stmtQ = ""; o.message = "";
  };

  /* the run's own line, on the screen that starts it: where it is, and how to
     stop it. Nothing to type here — the count is the one shared number. */
  function fillProgress() {
    var f = fillState();
    if (!f.on) {
      if (f.note === "done") {
        return '<div class="fill-line"><span class="tiny muted">' +
          A.esc(tr("Done: every ticked statement now holds " + (f.target || 0) + ".",
                   "خلص: كل بيان علّمت عليه بقى فيه " + (f.target || 0) + ".")) + "</span></div>";
      }
      if (f.note) return '<div class="fill-line' + (f.error ? " fill-err" : "") + '"><span class="' +
        (f.error ? "small" : "tiny muted") + '" dir="auto">' + A.esc(f.note) + "</span></div>";
      return "";
    }
    return '<div class="fill-line">' +
      '<b>' + tr("Generating", "بيتولّد") + "</b>" +
      '<span class="tiny muted" dir="auto">' + A.esc(f.code || "") + "</span>" +
      '<span class="tiny muted">' + A.esc(tr("done " + f.done + " · " + f.written + " written · " + f.left + " left",
                                              "خلّص " + f.done + " · كتب " + f.written + " · فاضل " + f.left)) + "</span>" +
      '<button class="btn btn-sm" data-act="fill:stop">' + tr("Stop", "وقّف") + "</button>" +
      "</div>";
  }

  function poolQuestions(o) {
    var list = (window.Bank && Bank.poolItems) ? Bank.poolItems("curriculum-all") : [];
    if (!list.length) {
      return '<div class="q-list"><div class="q-empty">' + tr("Nothing in the pool yet.", "مفيش حاجة في أسئلة الجميع لسه.") + "</div></div>";
    }
    var rows = list.map(function (q, i) {
      if (o.poolAsk && o.poolAsk.id === q.id) {
        return '<div class="q-row q-ask"><span class="q-stem">' + A.esc(tr("Delete this question for everyone?", "تحذف السؤال ده من عند الجميع؟")) + "</span>" +
          '<button class="btn btn-sm" data-act="one:qdelok">' + tr("Delete", "احذف") + "</button>" +
          '<button class="btn btn-sm btn-ghost" data-act="one:qdelcancel">' + tr("Cancel", "إلغاء") + "</button></div>";
      }
      return '<div class="q-row"><span class="q-num">' + (i + 1) + "</span>" +
        '<span class="q-stem" dir="' + A.dirOf(q.stem) + '">' + A.esc(String(q.stem || "").slice(0, 220)) + "</span>" +
        '<button class="q-del" data-act="one:qdel:' + i + '" aria-label="' + tr("Delete this question", "احذف السؤال ده") + '">&times;</button></div>';
    }).join("");
    return '<div class="q-list">' + rows + "</div>";
  }


  A.viewSets = function () {
    var o = one();
    /* the library is its own screen now, so it fetches the bank and the pool
       itself: without this a device whose questions arrive after the first
       paint showed an empty library until he left the page and came back */
    if (!o.setsLoaded && window.Shared && Shared.onLoad && window.Store &&
        Store.mode && Store.mode() === "firebase") {
      o.setsLoaded = true;
      try {
        var pending = Shared.onLoad();
        if (pending && pending.then) pending.then(function () { repaintQuiet(); }).catch(function () {});
      } catch (e) {}
    }
    /* the library lists every statement, so it needs the book's slices here
       too: an empty statement is filled from this page */
    if (!o.slices && !o.slicesLoading && window.Shared && Shared.bookText) {
      o.slicesLoading = true;
      Shared.bookText().then(function (b) {
        o.slices = (b && b.text) ? A.bookSlices(b.text) : { list: [], missing: [], found: 0, total: 0 };
        o.slicesLoading = false;
        repaintQuiet();
      }).catch(function () { o.slicesLoading = false; });
    }
    var rows = setRows();
    /* the delete inside the pool is the owner's, and only his: a member never
       sees the list at all, even on a device the owner has used */
    var owner = !!(window.Shared && Shared.isAdmin && Shared.isAdmin());
    o.setOrder = rows.map(function (r) { return r.key; });
    /* the pool cards hold questions on the whole curriculum: say so once,
       with the weights the exam itself uses */
    function poolNote() {
      var lab = { personal: tr("Personal", "شخصية"), professional: tr("Professional", "مهنية"), organizational: tr("Organizational", "تنظيمية") };
      var w = window.Engine.DOMAINS.map(function (d) { return lab[d.id] + " " + d.weight + "%"; }).join(" \u00b7 ");
      return '<div class="pool-note"><div>' + tr("(Questions on the whole curriculum)", "(أسئلة على المنهج كله)") + "</div><div>" + A.esc(w) + "</div></div>";
    }
    function cardHtml(r, i) {
      var name = setName(r);
      /* a card sits, shows its questions, and can be deleted: it does not
         generate, because generation lives in one place */
      /* a statement card is a part card: same look, same controls */
      return '<div class="card set-card set-card-' + (r.kind === "stmt" ? "file stmt" : r.kind) + '">' +
        '<div class="set-line">' +
          '<label class="set-pick"><input type="checkbox" data-act="sets:toggle:' + i + '"' +
            (o.setSel && o.setSel[r.key] ? " checked" : "") + "></label>" +
          '<div class="set-name" dir="' + A.dirOf(name) + '">' + A.esc(name) + "</div>" +
          '<div class="set-count">' + A.esc(r.count + " " + tr(r.count === 1 ? "question" : "questions", "سؤال")) + "</div>" +
        "</div>" +
        (r.kind === "mine" || r.kind === "shared" ? poolNote() : "") +
        '<div class="row-wrap" style="gap:8px;margin-block-start:12px">' +
          '<button class="btn btn-primary btn-sm" data-act="sets:test:' + i + '">' + tr("Test me", "اختبرني") + "</button>" +
          (r.kind === "shared" && owner
            ? '<button class="btn btn-sm btn-ghost" data-act="sets:q" aria-expanded="' + (o.poolOpen ? "true" : "false") + '">' +
              (o.poolOpen ? tr("Hide questions", "اخفي الأسئلة") : tr("Show questions", "اعرض الأسئلة")) + "</button>"
            : "") +
          (r.kind === "file" || r.kind === "stmt"
            ? '<button class="btn btn-sm btn-ghost" data-act="sets:del:' + i + '" aria-label="' + tr("Delete this set", "احذف المجموعة دي") + '">' + A.icon("trash", 15) + "</button>"
            : "") +
        "</div>" +
        (r.kind === "shared" && owner && o.poolOpen ? poolQuestions(o) : "") +
        "</div>";
    }
    var cards = {};
    rows.forEach(function (r, i) { cards[r.key] = cardHtml(r, i); });
    /* Every statement in the outline appears here, not only the ones that hold
       questions: an empty statement is dimmed, says so, and one tap opens it in
       «جزء معين». The three domain groups are closed by default, so the page
       stays short even with all 44 inside them. */
    var statements = (window.TAXONOMY && TAXONOMY.statements) || [];
    var stmtByCode = {};
    rows.forEach(function (r, i) { if (r.kind === "stmt") stmtByCode[r.code] = cardHtml(r, i); });
    /* the library is a status page: a statement with nothing in it says so and
       stays still. Nothing here navigates and nothing here generates. */
    function emptyCard(st) {
      var name = st.code + " — " + String(st.en || "").replace(/\s+/g, " ").slice(0, 70);
      return '<div class="card set-card set-card-empty">' +
        '<div class="set-line">' +
          '<div class="set-name" dir="' + A.dirOf(name) + '">' + A.esc(name) + "</div>" +
          '<div class="set-count">' + A.esc(tr("no questions yet", "مفيش أسئلة لسه")) + "</div>" +
        "</div></div>";
    }
    var top = [], groups = { personal: [], professional: [], organizational: [] }, other = [];
    rows.forEach(function (r) {
      if (r.kind === "mine" || r.kind === "shared") { top.push(r); return; }
      if (r.kind === "stmt") return;               /* placed with its statement below */
      other.push(r);
    });
    statements.forEach(function (st) {
      var g = groups[st.domain];
      if (g) g.push(st);
    });
    function section(title, body, ready, total, open) {
      if (!total) return "";
      var count = ready + " " + tr("of", "من") + " " + total + " " + tr("have questions", "عندها أسئلة");
      return '<details class="set-group"' + (open ? " open" : "") + '><summary class="set-group-head">' +
        "<b>" + A.esc(title) + '</b><span class="tiny muted">' + A.esc(count) + "</span></summary>" +
        '<div class="stack">' + body + "</div></details>";
    }
    function domSection(dom) {
      var list = groups[dom] || [];
      var ready = list.filter(function (st) { return !!stmtByCode[st.code]; }).length;
      var body = list.map(function (st) {
        return stmtByCode[st.code] || emptyCard(st);
      }).join("");
      return section(Engine.domainName(dom), body, ready, list.length, false);
    }
    var otherBody = other.map(function (r) { return cards[r.key]; }).join("");
    var grouped =
      top.map(function (r) { return cards[r.key]; }).join("") +
      STMT_DOMAINS.map(domSection).join("") +
      section(tr("Not tied to a statement", "مش مرتبطة ببيان"), otherBody, other.length, other.length, true);
    /* which store this device is on, said where he looks first: an empty
       library on a new device is not lost work, it is a device with its own
       browser storage, and the line that says so is worth the space */
    var whereLine = (function () {
      var cloud = false;
      try { cloud = !!(window.Store && Store.mode && Store.mode() === "firebase"); } catch (e) {}
      var n = 0;
      try { n = (window.Bank && Bank.items) ? Bank.items().length : 0; } catch (e) { n = 0; }
      if (n > 0) return "";
      return cloud
        ? tr("This device is signed in, and its account holds nothing yet. Import a backup from Account to bring your questions over.",
             "الجهاز ده داخل بحساب، والحساب لسه فيه صفر أسئلة. استورد نسخة احتياطية من «حسابي» وينتقل شغلك هنا.")
        : tr("This device keeps its own questions in this browser and holds none yet. Account > Backup and restore carries them from another device.",
             "الجهاز ده بيحفظ أسئلته في المتصفح بتاعه ولسه فيه صفر أسئلة. من «حسابي» > «نسخة احتياطية واسترجاع» تنقل شغلك من جهاز تاني.");
    })();
    return '<div class="page-head"><div><h1>' + tr("Library", "المكتبة") + "</h1>" +
        '<p>' + tr("Every set you generated, ready to sit. Nothing here is shared with anyone.",
                   "كل مجموعة ولّدتها، جاهزة تمتحن فيها. مفيش حاجة هنا بتتشارك مع حد.") + "</p>" +
        (whereLine ? '<p class="tiny muted" style="margin-block-start:6px">' + A.esc(whereLine) + "</p>" : "") +
        "</div>" +
        '<button class="btn btn-primary" data-act="nav:builder">' + A.icon("plus") + " " + tr("New exam", "اختبار جديد") + "</button></div>" +
      setBox(o) +
      /* the outline is always on the page: an empty library still shows all 44
         statements, dimmed, so there is always a place to start from */
      '<div class="stack">' + grouped + "</div>";
  };

  A.oneBody = function () {
    var phase = one().phase;
    if (phase === "gen") return A.oneGen();
    if (phase === "exam") return A.oneExam();
    if (phase === "result") return A.oneResult();
    return A.oneSetup();
  };

  /* ---------------------------------------------------------------- timer */
  A.oneRemaining = function () {
    var st = s.oneExam;
    if (!st || !st.deadline) return 0;
    return Math.max(0, Math.round((st.deadline - Date.now()) / 1000));
  };
  A.oneTick = function () {
    if (!s.one.timer || !s.oneExam || !s.oneExam.deadline) return;
    var left = A.oneRemaining();
    Array.prototype.forEach.call(document.querySelectorAll(".js-one-timer-text"), function (n) { n.textContent = A.fmtClock(left); });
    if (left <= 0) { clearInterval(A.oneTimerId); A.oneFinish(); }
  };
  /* a generation can take minutes on one excerpt: the screen keeps saying how
     long it has been and how many questions have landed, so it never looks
     frozen even when nothing comes back for a while */
  A.genTick = function () {
    var o = one();
    if (o.phase !== "gen") { clearInterval(A.genTickId); A.genTickId = null; return; }
    var host = document.querySelector(".js-gen-live");
    if (!host) return;
    var secs = Math.max(0, Math.round((Date.now() - (o.genStartedAt || Date.now())) / 1000));
    var reqs = (o.tokens && o.tokens.requests) || 0;
    host.textContent = tr(secs + "s · " + (o.items || 0) + " kept" + (reqs ? " · " + reqs + " requests" : ""),
                          secs + " ثانية · " + (o.items || 0) + " سؤال" + (reqs ? " · " + reqs + " طلب" : ""));
  };
  A.startGenTick = function () {
    clearInterval(A.genTickId);
    one().genStartedAt = Date.now();
    A.genTickId = setInterval(A.genTick, 1000);
  };

  /* the part-side run page: one repaint a second, so the seconds and the
     estimate move even while one model call is in flight */
  A.startFillPage = function () {
    clearInterval(A.fillPageId);
    A.fillPageId = setInterval(function () {
      var o = one();
      if (!o.genFill || !fillState().on) { clearInterval(A.fillPageId); A.fillPageId = null; return; }
      o.elapsed = Math.round((Date.now() - (o.genAt || Date.now())) / 1000);
      paint();
    }, 1000);
  };
  A.stopFillPage = function () { clearInterval(A.fillPageId); A.fillPageId = null; };

  A.startOneTimer = function () {
    clearInterval(A.oneTimerId);
    if (!s.one.timer) return;
    A.oneTimerId = setInterval(A.oneTick, 1000);
  };

  /* ---------------------------------------------------------------- start */
  /* one place that changes the count: it clamps to 1..1000, stores the value,
     and puts the stored value back in the field so the two never disagree */
  function setCount(n) {
    var v = Math.max(1, Math.min(1000, parseInt(n, 10) || 1));
    one().count = v;
    /* one stored number, two fields: whichever screen is open shows it */
    ["oneCount", "setCount"].forEach(function (id) {
      var box = document.getElementById(id);
      if (box && box.value !== String(v)) box.value = String(v);
    });
    paint();
    return v;
  }

  A.setOneCount = setCount;

  function saveTime() {
    try { localStorage.setItem("aptd.time.v1", JSON.stringify({ mode: one().timeMode, min: one().timeMin })); } catch (e) {}
  }
  function setTimeMode(mode) {
    one().timeMode = mode === "custom" ? "custom" : "none";
    saveTime(); paint();
  }
  function setTimeMin(n) {
    var v = Math.max(1, Math.min(600, parseInt(n, 10) || 60));
    one().timeMin = v;
    var box = document.getElementById("oneMinutes");
    if (box && box.value !== String(v)) box.value = String(v);
    saveTime(); paint();
    return v;
  }
  A.setOneTime = function (mode, min) { one().timeMode = mode === "custom" ? "custom" : "none"; setTimeMin(min || 60); };

  A.oneStart = function () {
    /* the source kind is the scope: no second control, no way for the two to
       disagree */
    one().scope = one().kind === "part" ? "part" : "curriculum";
    var o = one();
    /* the file path is its own card: nothing left over from a part run shows
       through it */
    o.genFill = false; o.genFail = false; o.genErr = "";

    /* option 2: generate new items from the files he uploaded */
    /* the whole curriculum is the book in the centre: if nothing is attached,
       the book is the source, so this never dies on an empty file list */
    if ((!o.files || !o.files.length) && o.kind !== "part" && o.book && o.book.name &&
        window.Shared && Shared.bookText) {
      var wantBook = o.book.name;
      Shared.bookText().then(function (got) {
        if (!got || !got.text) {
          o.message = { en: "The book is not in the centre yet.", ar: "المنهج لسه مش في المركز." };
          paint(); return;
        }
        o.files = [{ name: got.name || wantBook, text: got.text }];
        o.scope = "curriculum";
        A.oneStart();
      });
      return;
    }
    if (!window.Gemini.hasKey()) { o.message = { en: "Add your Gemini key first.", ar: "ضيف مفتاح Gemini الأول." }; paint(); return; }
    if (!o.files || !o.files.length) { o.message = { en: "Choose a file first.", ar: "اختار ملف الأول." }; paint(); return; }

    o.phase = "gen"; o.index = 0; o.total = 0; o.items = 0; o.failed = []; o.message = "";
    A.startGenTick();
    paint();

    var files = o.files.slice();
    var seed = Date.now();
    var refused = false;
    var all = [], failed = [];
    var texts = [];

    var chain = Promise.resolve();
    files.forEach(function (f, fi) {
      chain = chain.then(function () {
        o.message = { en: "Reading " + nameOf(f) + "…", ar: "بيقرأ " + nameOf(f) + "…" };
        paint();
        return textOf(f).then(function (text) { texts.push({ name: nameOf(f), text: text || "" }); });
      });
    });

    chain = chain.then(function () {
      if (o.scope === "curriculum") {
        return curriculumRun(o, texts, seed).then(function (res) {
          if (res && res.refused) { refused = true; return; }
          all = res.items; failed = res.failed; o.failed = failed;
        });
      }
      /* the same material uploaded twice, once per language, is one source
         pair: the Arabic version carries ATD's own terms, so both are used */
      var groups = groupSources(texts);
      var work = Promise.resolve();
      groups.forEach(function (g, gi) {
        work = work.then(function () {
          var joined = g.members.map(function (m) {
            return "VERSION — " + (m.lang === "ar" ? "Arabic (official ATD wording)" : "English") + " (" + m.name + "):\n" + m.text;
          }).join("\n\n");
          var cs = Gemini.chunks(joined, 6000);
          if (!cs.length) return;
          var fileLabel = g.members.map(function (m) { return m.name; }).join(" + ").slice(0, 160);
          /* the same file is the same source, identified by its name. What it
             already has is reused; only the shortfall is generated, so the same
             file can never produce a second, duplicate set. */
          var have = 0;
          g.members.forEach(function (m) { have += Bank.count(m.name) || 0; });
          var want = Math.max(1, o.count || 10);
          /* a statement is one card that grows: asking for 10 again on the same
             statement adds 10 more that it does not already hold, rather than
             reusing what is there and looking like nothing happened */
          var need = o.stmtCode ? want : want - have;
          o.reused = (o.reused || 0) + Math.min(have, want);
          if (need <= 0) {
            var reuse = Bank.pickExam((function () { var m = {}; g.members.forEach(function (x) { m[x.name] = { all: true }; }); return m; })(),
                                      want, "any", outLang(o));
            all = all.concat(reuse.items || []);
            o.items = all.length;
            paint();
            return;
          }
          o.total = (o.total || 0) + cs.length;
          paint();
          var job = {
            chunks: cs, items: [], seen: {}, index: 0, failed: [],
            level: o.level, count: Math.max(1, need),
            /* this run's own 50/30/20, so the single mixed request knows what
               to ask for instead of asking one level */
            mixPlan: (function () {
              var t = Math.max(1, need), out = { hard: Math.floor(t * 0.6), medium: Math.floor(t * 0.4), easy: 0 };
              var leftN = t - out.hard - out.medium;
              var rem = [{ k: "hard", r: t * 0.6 - out.hard }, { k: "medium", r: t * 0.4 - out.medium }]
                .sort(function (a, b) { return b.r - a.r; });
              for (var z = 0; z < leftN; z++) out[rem[z % 2].k]++;
              return out;
            })(),
            outLang: outLang(o),
            file: fileLabel,
            seed: seed + gi * 7,
            pairTerms: !!g.pair,
            /* a statement covers its whole slice, not just its opening pages */
            spread: !!o.stmtCode,
            avoid: recentStems(fileLabel),
            avoidAll: allStems(fileLabel),
            note: o.note || "",
            stmtSlice: stmtSlice(seed + gi * 7),
            sourceId: "gen-" + Date.now().toString(36) + "-" + gi,
            sourceName: fileLabel
          };
          return Gemini.run(job, function (e) {
            o.index = e.index; o.items = all.length + e.items;
            o.rejected = e.rejected || 0; o.dupes = e.dupes || 0;
            o.repaired = e.repaired || 0; o.reasons = e.reasons || [];
            o.elapsed = e.elapsed || 0; o.model = e.model || ""; o.attempt = e.attempt || 0;
            o.models = e.models || null; o.gate = e.gate || null;
            o.quotaSkipped = e.quotaSkipped || []; o.tokens = e.tokens || null;
            if (e.reasons && e.reasons.length && window.console) {
              console.log("[generation] dropped so far: " + e.rejected + " · top reasons: " +
                e.reasons.map(function (x) { return x.reason + " (" + x.count + ")"; }).join(" · "));
            }
            paint();
          }).then(function (out) {
            Bank.add(out.items, o.level);
            all = all.concat(out.items);
            failed = failed.concat(out.failed || []);
            o.failed = failed;
            paint();
          });
        });
      });
      return work;
    });

    chain.then(function () {
      o.items = all.length;
      /* a scope refusal already set its own message; leave it alone */
      if (refused) { o.refused = false; o.phase = "setup"; paint(); return; }
      if (!all.length) {
        o.phase = "setup";
        o.message = failed.length
          ? causePair(failed[0].code)
          : { en: "No new questions came back. Everything this material could ask may already be saved.",
              ar: "مفيش أسئلة جديدة رجعت. يمكن كل اللي المادة دي تسأل عنه محفوظ بالفعل." };
        paint(); return;
      }
      var seenNow = {};
      var merged = all.filter(function (q) {
        var h = Bank.norm(q.stem);
        if (seenNow[h]) return false;
        seenNow[h] = 1; return true;
      });
      var notice = "";
      var nb = { en: "", ar: "" };
      function add(en, ar) { notice += (notice ? " " : "") + tr(en, ar); nb.en += (nb.en ? " " : "") + en; nb.ar += (nb.ar ? " " : "") + ar; }
      if (merged.length < o.count) {
        add("You asked for " + o.count + " new questions and " + merged.length + " came back that were not already saved.",
            "طلبت " + o.count + " سؤال جديد ورجع " + merged.length + " مش محفوظين قبل كده.");
      }
      if (o.plan && o.plan.length) {
        var bd = A.curriculumBreakdown(merged, o.plan);
        var line = bd.map(function (x) {
          return Engine.domainName(x.domain) + " " + x.got + "/" + x.want;
        }).join(" · ");
        notice += (notice ? " " : "") + line;
        nb.en += (nb.en ? " " : "") + line;
        nb.ar += (nb.ar ? " " : "") + line;
        o.plan = null;
      }
      if (o.dupes) {
        add(o.dupes + " were dropped as repeats of questions you already have.",
            o.dupes + " اتشالوا لأنهم مكررين لأسئلة عندك بالفعل.");
      }
      if (o.tokens && o.tokens.total) {
        add("This run used about " + o.tokens.total.toLocaleString() + " tokens (" + o.tokens.requests + " requests).",
            "الاختبار ده استخدم حوالي " + o.tokens.total.toLocaleString() + " توكن (" + o.tokens.requests + " طلب).");
      }
      /* the run wrote a mix; the exam takes only the level it was set to */
      var lvm = Bank.pickLevel(merged, Math.max(1, o.count || merged.length), "any", outLang(o));
      if (lvm.items.length) {
        merged = lvm.items;
        var ll = levelPair(lvm.short, lvm.items.length, Math.max(1, o.count || merged.length));
        if (ll.en) add(ll.en, ll.ar);
      }
      o.noticeBoth = (nb.en || nb.ar) ? nb : null;
      A.oneBegin(merged, notice);
    }).catch(function (err) {
      o.phase = "setup";
      o.message = (err && err.code) ? causePair(err.code) : (err.message || String(err));
      paint();
    });
  };

  /* ------------------------------------------------------------------------
     The book cut into the 44 outline statements, on this device.
     The handbook prints each statement as a body heading: the code, then its
     own ATD sentence. Three things have to be handled or the cut goes wrong:
     form feeds and control characters sit in front of some headings, the
     contents pages list every code with a dash (those are not headings), and a
     cross-reference like "[See 3.3.5.3]" mentions a code without being one.
     ---------------------------------------------------------------------- */
  function normBook(t) {
    return String(t || "")
      .replace(/\r\n?/g, "\n")
      /* form feeds and control characters sit in front of some headings */
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
      /* the browser's own extraction uses no-break spaces and zero-width marks */
      .replace(/[\u00A0\u2007\u202F\u2009\u2028]/g, " ")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      /* ligatures, which some extractions keep as one glyph */
      .replace(/\uFB00/g, "ff").replace(/\uFB01/g, "fi").replace(/\uFB02/g, "fl")
      .replace(/\uFB03/g, "ffi").replace(/\uFB04/g, "ffl")
      /* a word hyphenated across a line end, and a code split across one */
      .replace(/([A-Za-z])-\n\s*([a-z])/g, "$1$2")
      .replace(/(\d+(?:\.\d+)*\.)\n\s*(\d)/g, "$1$2");
    /* runs of spaces are kept: the reader uses two spaces where a paragraph
       broke, and that is how a heading is told apart from a mention */
  }
  function flat(t) {
    return String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
  }
  function codeRe(code) {
    return new RegExp("(^|[^0-9.])" + String(code).replace(/\./g, "\\.") + "(?![0-9])");
  }
  /* The book cut into the 44 outline statements, on this device.
     The handbook prints each statement as a heading: the code at the start of a
     line, then its own sentence. What arrives from the browser's PDF reader is
     rougher than a clean text file, so the heading is matched as a code at the
     start of a line rather than by the sentence after it, and three things are
     handled: no-break spaces and ligatures, a code split across a line break,
     and the contents pages at the front, which list every code with a dash.
     A cross-reference like "[See 3.3.5.3]" never starts a line, so it never
     starts a slice. */
  A.bookSlices = function (text) {
    var body = normBook(text);
    var rows = (window.TAXONOMY && TAXONOMY.statements) || [];
    var known = {};
    rows.forEach(function (st) { known[st.code] = st; });

    /* the reader sometimes breaks a code across two lines, anywhere in it */
    body = body.replace(/(\d{1,2}(?:\.\d{1,2}){1,2})\n\s*(\d{1,2})/g, function (all, a, b) {
      return known[a + b] ? a + b : all;
    });

    /* What the browser's PDF reader gives is not a tidy text file: it hands back
       a few very long lines, one per stretch of page, with two spaces where a
       paragraph broke. So a heading is a code at a boundary (a line start or two
       spaces), followed by its own title, and never a code followed by a dash,
       which is how the contents pages list it. A cross-reference reads "see
       1.2.1" with a single space, so it is not at a boundary and never starts a
       slice; a sub-heading is "1.2.1.1", so the code must not be followed by a
       dot or a digit. */
    /* the text after the code is a lookahead, not part of the match: a match
       that swallowed it would hide the next heading further down the line */
    var re = /(^|[\n\f]|[ ]{2,})[ \t]*(\d{1,2}(?:\.\d{1,2}){2})(?![\d.])([ \t]+)(?=([^\n]{0,220}))/g;
    var cands = {}, m;
    while ((m = re.exec(body)) !== null) {
      var code = m[2];
      if (!known[code]) continue;
      var after = String(m[4] || "").replace(/\s+/g, " ").trim();
      if (/^[\u2014\u2013-]/.test(after)) continue;          /* a contents entry */
      if (after.length < 8) continue;                        /* a bare code */
      var at = m.index + m[0].indexOf(code, m[1].length);
      var head = flat(known[code].en || "").slice(0, 24);
      var strong = !!head && flat(after).indexOf(head) === 0;
      (cands[code] = cands[code] || []).push({ code: code, at: at, strong: strong, after: after });
    }

    /* the first heading is where the body starts: everything before it is the
       contents, whatever shape the entry took */
    var firstAt = -1;
    Object.keys(cands).forEach(function (c) {
      cands[c].forEach(function (x) { if (firstAt < 0 || x.at < firstAt) firstAt = x.at; });
    });

    var found = [], seen = {};
    Object.keys(cands).forEach(function (c) {
      var list = cands[c].filter(function (x) { return x.at >= firstAt; });
      if (!list.length) return;
      /* the title match wins; otherwise the first heading-shaped place */
      var pick = null;
      list.forEach(function (x) { if (!pick && x.strong) pick = x; });
      if (!pick) pick = list[0];
      if (seen[c]) return;
      seen[c] = 1;
      found.push({ code: c, at: pick.at });
    });
    found.sort(function (a, b) { return a.at - b.at; });

    /* why a statement could not be cut, in words he can act on */
    var why = {};
    rows.forEach(function (st) {
      if (seen[st.code]) return;
      if (!codeRe(st.code).test(body)) { why[st.code] = "absent"; return; }
      var inBody = firstAt < 0, k2 = body.indexOf(st.code);
      while (k2 >= 0 && !inBody) {
        if (k2 >= firstAt) inBody = true;
        k2 = body.indexOf(st.code, k2 + st.code.length);
      }
      why[st.code] = inBody ? "inline" : "contents";
    });

    var list = rows.map(function (st) {
      var hit = null;
      found.forEach(function (f) { if (f.code === st.code) hit = f; });
      return { code: st.code, title: st.en || "", ar: st.ar || "", domain: st.domain || "",
               found: !!hit, at: hit ? hit.at : -1, text: "", chars: 0, why: why[st.code] || "" };
    });
    /* each slice runs to the next heading in the document, in book order */
    found.forEach(function (f, k) {
      var end = k + 1 < found.length ? found[k + 1].at : body.length;
      list.forEach(function (r) {
        if (r.code !== f.code) return;
        r.text = body.slice(f.at, end).trim();
        r.chars = r.text.length;
      });
    });
    var missing = list.filter(function (r) { return !r.found; }).map(function (r) { return r.code; });
    return { list: list, missing: missing, found: list.length - missing.length, total: list.length, why: why };
  };

  /* «جزء معين» also offers the book's own 44 statements, so a part can be a
     statement rather than a file he has to find. The list says which are in
     this book and which are not, and the ones that are not are refused one by
     one rather than quietly taking the whole book. 44 rows is too long to put
     on the page, so they sit under the three domains in outline order, closed
     until he opens one, with a search box that matches a code or a title. */
  var STMT_DOMAINS = ["personal", "professional", "organizational"];
  /* a statement of about 1,200 characters cannot carry ten good questions: the
     count is suggested from the text itself rather than forced, and the reason
     is said on the row and again when the count is lowered */
  var STMT_THIN = 3000;
  function stmtCap(chars) {
    return Math.max(2, Math.min(10, Math.floor((chars || 0) / 450)));
  }
  /* one order for the statement codes, in both screens: every segment compared
     as a number (so 1.1.5 comes before 1.1.10), then the book's own outline
     position as the tie-break, then the code itself so it is always total */
  function codeParts(code) {
    return String(code || "").split(/[^0-9]+/).filter(function (x) { return x !== ""; })
      .map(function (x) { return parseInt(x, 10); });
  }
  function codeCmp(a, b) {
    var x = codeParts(a), y = codeParts(b);
    /* a code that does not parse into numbers keeps its place rather than
       jumping: sort() is stable, so returning 0 leaves the order as it was */
    if (!x.length || !y.length) return 0;
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      if (x[i] === undefined) return -1;
      if (y[i] === undefined) return 1;
      if (x[i] !== y[i]) return x[i] - y[i];
    }
    return String(a) < String(b) ? -1 : (String(a) > String(b) ? 1 : 0);
  }
  A.codeCmp = codeCmp;

  function stmtHay(r) {
    return String((r && r.code) || "") + " " + String((r && r.title) || "") + " " +
      String((r && r.ar) || "");
  }
  function stmtMatch(r, q) { return !q || stmtHay(r).toLowerCase().indexOf(q) >= 0; }

  /* how many questions the library already files under a statement: the same
     count the library's own card shows, taken from setRows() rather than a
     second tally that could drift from it */
  function libCounts() {
    var by = {};
    try {
      setRows().forEach(function (r) { if (r.kind === "stmt") by[r.code] = r.count; });
    } catch (e) {}
    return by;
  }

  /* said once, above the list, and only when the typed number is above what a
     ticked statement can carry: the number itself is never changed */
  function shortLine(o, sl, picks) {
    var want = o.count || 10, n = 0, low = 99;
    (sl.list || []).forEach(function (r) {
      if (!r.found || !(r.chars > 0 && r.chars < STMT_THIN)) return;
      if (picks.indexOf(String(r.code)) < 0) return;
      var cap = stmtCap(r.chars);
      if (want > cap) { n++; if (cap < low) low = cap; }
    });
    if (!n) return "";
    var ar = function (x) { return String(x).replace(/[0-9]/g, function (d) { return "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".charAt(+d); }); };
    return '<div class="tiny muted stmt-short" dir="auto">' + A.esc(tr(
      n + (n === 1 ? " short statement" : " short statements") + ", best up to " + low + " each. Generating with the number you typed.",
      ar(n) + " " + (n === 1 ? "بيان قصير" : n === 2 ? "بيانين قصيرين" : n <= 10 ? "بيانات قصيرة" : "بيان قصير") +
        "، الأفضل لكل واحد لحد " + ar(low) + " — هولّد بالرقم اللي انت كاتبه")) + "</div>";
  }

  function statementsBlock(o) {
    if (!o.slices && !o.slicesLoading && window.Shared && Shared.bookText) {
      o.slicesLoading = true;
      Shared.bookText().then(function (b) {
        o.slices = (b && b.text) ? A.bookSlices(b.text) : { list: [], missing: [], found: 0, total: 0 };
        o.slicesLoading = false;
        repaintQuiet();
      }).catch(function () { o.slicesLoading = false; });
    }
    var sl = o.slices;
    if (!sl) {
      return '<div class="bank-list"><div class="bank-head">' + tr("From the book", "من الكتاب") + "</div>" +
        '<div class="tiny muted" style="padding:8px 2px">' + tr("Reading the book…", "بيقرأ الكتاب…") + "</div></div>";
    }
    if (!sl.total) return "";
    var q = flat(o.stmtQ || "").toLowerCase();
    var lib = libCounts();
    var f = fillState();
    var picks = f.picks || [];
    fillKick();
    var groups = STMT_DOMAINS.map(function (dom) {
      var rows = sl.list.filter(function (r) { return (r.domain || "") === dom; })
        .sort(function (a, b) { return codeCmp(a.code, b.code); });
      if (!rows.length) return "";
      var ready = 0;
      var open = false;
      var body = rows.map(function (r) {
        if (r.found) ready++;
        var hit = stmtMatch(r, q);
        if (hit && q) open = true;
        var whyLine = "";
        if (!r.found) {
          var w = r.why;
          whyLine = '<span class="stmt-why tiny muted" dir="auto">' + A.esc(
            w === "absent" ? tr("the code is not in the file's text at all", "الكود مش موجود في نص الملف خالص")
            : w === "contents" ? tr("it appears only on the contents page", "بيظهر في صفحة المحتويات بس")
            : w === "twice" ? tr("it appears more than once, but never as a heading", "بيظهر أكتر من مرة، بس مش كعنوان")
            : tr("it appears in the text, but not as a heading", "بيظهر في النص، بس مش كعنوان")) + "</span>";
        }
        var thin = r.found && r.chars > 0 && r.chars < STMT_THIN;
        var held = (lib[String(r.code)] || 0);
        var ticked = picks.indexOf(String(r.code)) >= 0;
        return '<div class="stmt-row' + (r.found ? "" : " is-missing") + (ticked ? " is-ticked" : "") + '"' +
          (hit ? "" : ' style="display:none"') + ' data-q="' + A.esc(stmtHay(r).toLowerCase()) + '">' +
          (r.found
            ? '<label class="stmt-tick"><input type="checkbox" data-act="fill:pick:' + A.esc(r.code) + '"' +
                (ticked ? " checked" : "") + ' aria-label="' + A.esc(tr("Pick " + r.code, "علّم على " + r.code)) + '"></label>'
            : '<span class="stmt-tick"></span>') +
          '<span class="stmt-code" dir="ltr">' + A.esc(r.code) + "</span>" +
          '<span class="stmt-name" dir="' + A.dirOf(r.title) + '">' + A.esc(r.title) + whyLine + "</span>" +
          (r.found
            ? '<span class="stmt-held tiny' + (held ? " has" : "") + '" title="' +
                A.esc(tr("Questions already in the library for this statement", "أسئلة موجودة في المكتبة للبيان ده")) + '">' + held + "</span>"
            : '<span class="badge warn tiny">' + tr("not in the book", "مش موجود في الكتاب") + "</span>") +
          "</div>";
      }).join("");
      return '<details class="stmt-group"' + (open ? " open" : "") + ' data-dom="' + dom + '">' +
        '<summary class="stmt-group-head"><b>' + A.esc(Engine.domainName(dom)) + "</b>" +
          '<span class="tiny muted">' + ready + " / " + rows.length + "</span></summary>" +
        '<div class="stmt-rows">' + body + "</div></details>";
    }).join("");
    return '<div class="bank-list stmt-list">' +
        '<div class="bank-head">' + tr("From the book: " + sl.found + " of " + sl.total + " statements ready",
                                       "من الكتاب: " + sl.found + " من " + sl.total + " بيان جاهز") + "</div>" +
        '<div class="stmt-acts">' +
          '<button class="btn btn-sm btn-ghost" data-act="fill:all">' + tr("Tick every statement", "علّم الكل") + "</button>" +
          (picks.length
            ? '<button class="btn btn-sm btn-ghost" data-act="fill:none">' + tr("Clear the ticks", "شيل العلامات") + "</button>"
            : "") +
          '<button class="btn btn-primary btn-sm" data-act="fill:start"' + (picks.length && !f.on ? "" : " disabled") + ">" +
            (picks.length
              ? tr("Generate for the ticked (" + picks.length + ") · " + (o.count || 10) + " each",
                   "ولّد للبيانات المعلَّمة (" + picks.length + ") · " + (o.count || 10) + " لكل واحد")
              : tr("Generate for the ticked", "ولّد للبيانات المعلَّمة")) + "</button>" +
          '<span class="tiny muted">' + A.esc(tr("the count is the one on the panel", "العدد هو اللي في اللوحة")) + "</span>" +
        "</div>" +
        shortLine(o, sl, picks) +
        fillProgress() +
        '<div class="stmt-search"><input class="input" id="stmtQ" type="search" autocomplete="off" spellcheck="false" dir="auto"' +
          ' data-bind="stmtQ" value="' + A.esc(o.stmtQ || "") + '" placeholder="' +
          tr("Search a code or a title", "ابحث بكود أو عنوان") + '" aria-label="' +
          tr("Search the statements", "ابحث في البيانات") + '"></div>' +
        (o.stmtNote
          ? '<div class="tiny muted stmt-note" dir="auto">' + A.esc(tr(o.stmtNote.en || "", o.stmtNote.ar || "")) + "</div>"
          : "") +
        (sl.missing.length
          ? '<div class="tiny muted stmt-missing">' + tr("Not found in this book: " + sl.missing.join(", "),
                                                         "مش موجودين في الكتاب ده: " + sl.missing.join(", ")) +
            '<button class="btn btn-sm btn-ghost" data-act="one:stmtreport">' +
              tr("Copy a report on the missing ones", "انسخ تقرير بالبيانات الناقصة") + "</button></div>"
          : "") +
        '<div class="stmt-groups">' + groups + "</div></div>";
  }

  /* the assigned parts, from the Settings box if he filled it, else the file */
  function scopeParts() {
    var fromFile = (window.EXAM_SCOPE && window.EXAM_SCOPE.parts) || [];
    var raw = null;
    try { raw = localStorage.getItem("aptd.scope.v1"); } catch (e) { raw = null; }
    if (!raw) return { parts: fromFile, label: (window.EXAM_SCOPE && window.EXAM_SCOPE.label) || "", source: "file" };
    var parts = [];
    raw.split("\n").forEach(function (line) {
      line = String(line || "").trim();
      if (!line) return;
      var bits = line.split("=>");
      var start = (bits[0] || "").trim();
      var end = (bits[1] || "").trim();
      if (start) parts.push({ start: start, end: end || "" });
    });
    return { parts: parts, label: "", source: "settings" };
  }

  /* keep only the assigned parts of the merged book, in the order they appear.
     A part with no end marker stops at the next part's start, so material
     between two assigned parts cannot ride along. Only the very last part can
     stay open, and the Settings card says so. */
  function applyScope(text, parts) {
    var body = String(text || "");
    var found = [];
    (parts || []).forEach(function (pt) {
      var i = body.indexOf(pt.start);
      if (i >= 0) found.push({ pt: pt, i: i });
    });
    var out = [];
    found.forEach(function (f) {
      var j = -1;
      if (f.pt.end) {
        var e = body.indexOf(f.pt.end, f.i + f.pt.start.length);
        if (e > f.i) j = e;
      }
      if (j < 0) {
        found.forEach(function (g) {
          if (g.i > f.i && (j < 0 || g.i < j)) j = g.i;
        });
      }
      out.push(body.slice(f.i, j > f.i ? j : body.length));
    });
    return out.join("\n\n");
  }

  /* parts with no end marker run on to the next assigned part, so anything
     sitting between two of them comes along. The card says how many are open. */
  function scopeOpenEnd(parts) {
    return (parts || []).filter(function (x) { return x && x.start && !x.end; }).length;
  }

  A.applyScope = applyScope;
  A.scopeParts = scopeParts;
  A.scopeOpenEnd = scopeOpenEnd;

  /* The whole curriculum: the handbook's own domain weights, an even spread
     across the areas inside each domain, generated to that plan and then
     checked area by area. */
  function curriculumRun(o, texts, seed) {
    var all = [], failed = [];
    var whole = (texts || []).map(function (t) { return t.text || ""; }).join("\n\n");
    var sc = scopeParts();
    /* The uploaded file is the source. Assigned-parts markers are optional: he
       uploads only his parts, so nothing is sliced and nothing is refused.
       When markers are set (someone uploaded the full book) they still slice. */
    var source = whole;
    if (sc.parts.length) {
      var scoped = applyScope(whole, sc.parts);
      if (!scoped) {
        o.phase = "setup";
        o.message = { en: "None of the assigned parts were found in this file, so nothing is generated. Clear the assigned-parts box, or check its markers against the file you uploaded.",
                      ar: "مفيش جزء من الأجزاء المحددة موجود في الملف ده، فمفيش توليد. امسح خانة الأجزاء المحددة، أو راجع علاماتها مع الملف اللي رفعته." };
        o.refused = true;
        paint();
        return Promise.resolve({ items: [], failed: [], refused: true });
      }
      source = scoped;
      o.scopeState = tr("Scope: " + sc.parts.length + " assigned part(s) only.", "المجال: " + sc.parts.length + " جزء محدد بس.") +
        (scopeOpenEnd(sc.parts) ? tr(" " + scopeOpenEnd(sc.parts) + " part(s) have no end marker.", " " + scopeOpenEnd(sc.parts) + " جزء ملهمش علامة نهاية.") : "");
    } else {
      o.scopeState = tr("Scope: the whole file you uploaded.", "المجال: الملف اللي رفعته كله.");
    }
    var cov = Engine.coverageOf(source);
    o.coverage = cov;
    var cs = Gemini.chunks(source, 6000);
    if (!cs.length) {
      o.phase = "setup";
      o.message = { en: "No readable text in those files.", ar: "مفيش نص مقروء في الملفات دي." };
      paint();
      return Promise.resolve();
    }
    /* one item in four of a whole-curriculum run joins two different domains.
       That share is carved out here, so the three domains divide what is left
       and the run is not simply longer. */
    var integTotal = (o.count || 0) >= 4 ? Math.max(1, Math.round((o.count || 0) * 0.25)) : 0;
    var planCount = Math.max(1, (o.count || 10) - integTotal);
    var plan = Engine.planFor(planCount, cov);
    o.plan = plan;
    var want = {};
    Engine.planTargets(planCount, cov).forEach(function (t) { want[t.cap] = t.n; });
    var fileLabel = (o.files || []).map(function (f) { return f.name; }).join(" + ").slice(0, 160);
    var chain = Promise.resolve();

    plan.forEach(function (dom, di) {
      var n = dom.n;
      if (!n) return;
      chain = chain.then(function () {
        var capPlan = dom.perCap.filter(function (c) { return c.n > 0; })
          .map(function (c) { return "- " + c.cap + " (" + Engine.capName(c.cap) + "): " + c.n; }).join("\n");
        var job = {
          chunks: cs, items: [], seen: {}, index: 0, failed: [],
          level: o.level, count: n, outLang: outLang(o),
          file: fileLabel, seed: seed + di * 11,
          capPlan: capPlan, domainTarget: dom.domain,
          avoid: recentStems(fileLabel),
          avoidAll: allStems(fileLabel),
          note: o.note || "",
          stmtSlice: stmtSlice(seed + di * 11),
          sourceId: "gen-cur-" + dom.domain,
          sourceName: fileLabel
        };
        return Gemini.run(job, function (e) {
          o.index = e.index; o.total = e.total; o.items = all.length + e.items;
          o.rejected = e.rejected || 0; o.dupes = e.dupes || 0;
          paint();
        }).then(function (out) {
          Bank.add(out.items, o.level);
          all = all.concat(out.items);
          failed = failed.concat(out.failed || []);
          o.failed = failed;
          paint();
        });
      });
    });

    /* top up any capability that came back short */
    return chain.then(function () {
      var have = {};
      all.forEach(function (q) { have[q.cap] = (have[q.cap] || 0) + 1; });
      var short = Object.keys(want).filter(function (c) { return (have[c] || 0) < want[c]; });
      var top = Promise.resolve();
      short.slice(0, 8).forEach(function (c, si) {
        top = top.then(function () {
          var need = want[c] - (have[c] || 0);
          if (need <= 0) return;
          var job = {
            chunks: cs, items: [], seen: {}, index: 0, failed: [],
            level: o.level, count: need, outLang: outLang(o),
            file: fileLabel, seed: seed + 97 + si,
            capTarget: c, avoid: recentStems(fileLabel),
            stmtSlice: stmtSlice(seed + 97 + si),
            sourceId: "gen-top-" + c, sourceName: fileLabel
          };
          return Gemini.run(job, function (e) { o.items = all.length + e.items; paint(); }).then(function (out) {
            Bank.add(out.items, o.level);
            all = all.concat(out.items);
            have[c] = (have[c] || 0) + out.items.length;
          });
        });
      });
      return top;
    }).then(function () {
      /* the integration share, in its own run: an item that joins two different
         domains, on handbook content that genuinely connects them. It is the
         whole curriculum's rule only; a statement set has no second domain. */
      if (!integTotal) return;
      var ics = Gemini.chunks(source, 6000);
      if (!ics.length) return;
      o.message = { en: "Writing " + integTotal + " question(s) that join two domains…",
                    ar: "بيكتب " + integTotal + " سؤال يربط بين مجالين…" };
      paint();
      var ijob = {
        chunks: ics, items: [], seen: {}, index: 0, failed: [],
        level: o.level, count: integTotal, outLang: outLang(o),
        file: fileLabel, seed: seed + 991, spread: true, integrate: integTotal,
        avoid: recentStems(fileLabel), avoidAll: allStems(fileLabel),
        note: o.note || "",
        sourceId: "gen-int-" + Date.now().toString(36), sourceName: fileLabel
      };
      return Gemini.run(ijob, function (e) { o.items = all.length + e.items; paint(); }).then(function (out) {
        Bank.add(out.items, o.level);
        all = all.concat(out.items);
        failed = failed.concat(out.failed || []);
      });
    }).then(function () { return { items: all, failed: failed }; });
  }

  /* how many of each domain the exam actually got, for the plain line after */
  A.curriculumBreakdown = function (items, plan) {
    var have = {};
    (items || []).forEach(function (q) { have[q.domain] = (have[q.domain] || 0) + 1; });
    return (plan || []).map(function (d) {
      return { domain: d.domain, want: d.n, got: have[d.domain] || 0 };
    });
  };

  /* the most recent stems already saved for this material, so the model can
     be told exactly what not to write again */
  /* every saved stem for this file: the local similarity gate gets all of it,
     which costs no tokens because the comparison runs here */
  function allStems(fileLabel) {
    var out = [];
    try {
      var srcs = Bank.sources();
      var want = String(fileLabel || "").split(" + ");
      srcs.forEach(function (src) {
        if (want.indexOf(src.file) < 0) return;
        out = out.concat(src.stems || []);
      });
    } catch (e) { return []; }
    return out;
  }

  /* the prompt list stays small for token cost: the most recent stems plus a
     random sample of the older ones, because the full list is tested in JS */
  function recentStems(fileLabel, n) {
    var all = allStems(fileLabel);
    var cap = n || 40;
    if (all.length <= cap) return all;
    var keep = Math.ceil(cap / 2);
    var older = all.slice(0, all.length - keep).slice();
    for (var k = older.length - 1; k > 0; k--) {
      var j = Math.floor(Math.random() * (k + 1));
      var t = older[k]; older[k] = older[j]; older[j] = t;
    }
    return older.slice(0, cap - keep).concat(all.slice(-keep));
  }

  /* a different slice of the statement list on every run, so a second run
     aims at ground the first one did not touch */
  function stmtSlice(seed) {
    var T = window.TAXONOMY || { statements: [] };
    var codes = (T.statements || []).map(function (x) { return x.code + " = " + (x.en || ""); });
    if (!codes.length) return null;
    var per = Math.min(14, codes.length);
    var startAt = Math.abs(seed || 0) % codes.length;
    var out = [];
    for (var i = 0; i < per; i++) out.push(codes[(startAt + i) % codes.length]);
    return out;
  }

  /* is this file Arabic or English, by its own characters? */
  function langOf(text) {
    var ar = (String(text || "").match(/[\u0600-\u06FF]/g) || []).length;
    var la = (String(text || "").match(/[A-Za-z]/g) || []).length;
    if (ar + la < 40) return null;          /* too little text to tell */
    return ar > la ? "ar" : "en";
  }
  function nameStem(n) {
    return String(n || "").toLowerCase()
      .replace(/\.[a-z0-9]+$/, "")
      .replace(/\b(ar|en|ara|eng|arabic|english|version|copy|final|v\d+|\u0639\u0631\u0628\u064a|\u0627\u0644\u0639\u0631\u0628\u064a\u0629|\u0627\u0646\u062c\u0644\u064a\u0632\u064a|\u0627\u0644\u0625\u0646\u062c\u0644\u064a\u0632\u064a\u0629|\u0646\u0633\u062e\u0629)\b/g, " ")
      .replace(/[^a-z0-9\u0600-\u06FF ]+/g, " ")
      .replace(/\s+/g, " ").trim();
  }
  /* one source when the names clearly line up and the languages differ.
     Unsure means not paired: each file is then used on its own. */
  function sameName(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.length > 6 && b.length > 6 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0)) return true;
    var ta = a.split(" "), tb = b.split(" ");
    var seen = {}, both = 0, uniq = {};
    ta.forEach(function (w) { seen[w] = 1; });
    ta.concat(tb).forEach(function (w) { uniq[w] = 1; });
    tb.forEach(function (w) { if (seen[w]) both++; });
    return both / Object.keys(uniq).length >= 0.6;
  }

  function groupSources(texts) {
    var items = (texts || []).filter(function (t) { return t.text && t.text.trim(); }).map(function (t) {
      return { name: t.name, text: t.text, lang: langOf(t.text), stem: nameStem(t.name), used: false };
    });
    var groups = [];
    items.forEach(function (a, i) {
      if (a.used) return;
      var members = [a];
      a.used = true;
      items.forEach(function (b, j) {
        if (i === j || b.used) return;
        if (a.lang && b.lang && a.lang !== b.lang && sameName(a.stem, b.stem)) {
          members.push(b); b.used = true;
        }
      });
      groups.push({ members: members, pair: members.length > 1 });
    });
    return groups;
  }

  A.groupSources = groupSources;   /* exposed for the tests */

  A.one = function () { return s.one; };

  A.oneBegin = function (items, notice, total) {
    var o = one();
    var seenStem = {};
    items = (items || []).filter(function (q) {
      var h = Bank.norm(q && q.stem);
      if (!h || seenStem[h]) return false;
      seenStem[h] = 1; return true;
    });
    /* the exam is the app's own exam view: feedback, key words, language
       switch and the optional timer all live there already */
    var chosen = items.slice();
    if (o.shuffle !== false) {
      for (var sk = chosen.length - 1; sk > 0; sk--) {
        var sj = Math.floor(Math.random() * (sk + 1));
        var st = chosen[sk]; chosen[sk] = chosen[sj]; chosen[sj] = st;
      }
    }
    var keep = Math.max(1, Math.min(total || o.count || 10, chosen.length));
    var pool = chosen.slice(0, keep).map(function (q, i) {
      /* the right answer was always in the same place, so the options are
         shuffled here, once per exam. Each option carries its own reason and
         its own id along with its text, and the key is wherever that text
         landed: the index moves, the words never do. */
      var opts = (q.options || []).slice();
      var order = opts.map(function (_, k) { return k; });
      if (order.length > 1) {
        for (var ok = order.length - 1; ok > 0; ok--) {
          var oj = Math.floor(Math.random() * (ok + 1));
          var ot = order[ok]; order[ok] = order[oj]; order[oj] = ot;
        }
      }
      var whys = (q.why || []).slice();
      var base = q.oids || opts.map(function (_, n) { return (q.id || "one-" + i) + "#" + n; });
      var ans = (typeof q.answer === "number" && q.answer >= 0 && q.answer < order.length)
        ? order.indexOf(q.answer) : q.answer;
      return {
        id: q.id || ("one-" + i), pair: q.pair || q.id || ("one-" + i), lang: q.lang || "en",
        domain: q.domain, cap: (q.stmt || "").split(".").slice(0, 2).join(".") || q.cap || "2.2",
        stmt: q.stmt || null, keys: q.keys, tip: q.tip, concept: q.concept, stem: q.stem,
        options: order.map(function (k) { return opts[k]; }),
        why: order.map(function (k) { return whys[k]; }),
        answer: ans,
        oids: order.map(function (k) { return base[k]; }),
        sourceId: q.sourceId, sourceName: q.sourceName || q.file, file: q.file, part: q.part
      };
    });
    if (!pool.length) { o.phase = "setup"; o.message = { en: "No questions came back.", ar: "مفيش أسئلة رجعت." }; paint(); return; }
    if (window.Bank) Bank.markUsed(pool);
    o.message = "";   /* never leave a stale "reading…" line on the card */
    s.qLang = null;
    s.exam = {
      questions: pool, answers: [], checked: {}, flags: {}, idx: 0,
      startedAt: Date.now(),
      durationSec: o.timeMode === "custom" ? Math.max(60, Math.round((o.timeMin || 60) * 60)) : 0,
      noTimer: o.timeMode !== "custom", timeMode: o.timeMode === "custom" ? "custom" : "none",
      timeUp: false, timeChoice: null, timeNote: "",
      mode: o.mode === "end" ? "end" : "immediate", lang: pool[0].lang,
      notice: notice || "",
      noticeBoth: o.noticeBoth || null,
      domains: Engine.DOMAINS.map(function (d) { return d.id; }), caps: Engine.ALL_CAPS.slice()
    };
    o.phase = "exam";
    A.go("exam");
  };

  A.oneBeginOld = function (items) {
    var o = one();
    var want = Math.max(1, Math.min(o.count || 10, items.length));
    var pool = items.slice(0, want).map(function (q, i) {
      return {
        id: q.id || ("one-" + i), pair: q.pair || q.id || ("one-" + i), lang: q.lang || "en",
        domain: q.domain, cap: (q.stmt || "").split(".").slice(0, 2).join(".") || q.cap || "2.2",
        stmt: q.stmt, keys: q.keys, tip: q.tip, concept: q.concept, stem: q.stem,
        options: q.options.slice(), why: q.why.slice(), answer: q.answer,
        oids: q.oids || [0, 1, 2, 3].map(function (n) { return (q.id || "one-" + i) + "#" + n; }),
        sourceId: q.sourceId, sourceName: q.sourceName
      };
    });
    s.oneExam = {
      questions: pool, answers: [], checked: {}, idx: 0,
      deadline: o.timer ? Date.now() + Math.max(1, o.count) * 75 * 1000 : null
    };
    o.phase = "exam";
    A.startOneTimer();
    paint();
  };

  A.oneFinish = function () {
    var st = s.oneExam;
    if (!st) return;
    clearInterval(A.oneTimerId);
    var answers = st.questions.map(function (q, i) {
      var chosen = st.answers[i] == null ? null : st.answers[i];
      return {
        qid: q.id, stem: q.stem, opts: q.options, whys: q.why, chosen: chosen, correct: q.answer,
        ok: chosen === q.answer, concept: q.concept, keys: q.keys, tip: q.tip, stmt: q.stmt, cap: q.cap,
        lang: q.lang, pair: q.pair, sourceName: q.sourceName
      };
    });
    var correct = answers.filter(function (a) { return a.ok; }).length;
    s.oneResult = { total: answers.length, correct: correct, answers: answers };
    one().phase = "result";
    paint();
  };

  /* ---------------------------------------------------------------- events */
  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    var p = node.getAttribute("data-act").split(":");
    if (p[0] !== "one") return;
    var o = one();
    var st = s.oneExam;

    if (p[1] === "count") { setCount(parseInt(p[2], 10) || 10); return; }
    if (p[1] === "level") { o.level = p[2]; paint(); return; }
    if (p[1] === "shuffle") { o.shuffle = p[2] !== "off"; paint(); return; }
    if (p[1] === "time") { setTimeMode(p[2]); return; }
    if (p[1] === "tstep") { setTimeMin((one().timeMin || 60) + (parseInt(p[2], 10) || 1)); return; }
    if (p[1] === "tpreset") { setTimeMin(parseInt(p[2], 10) || 60); return; }
    if (p[1] === "mode") { o.mode = p[2]; paint(); return; }
    if (p[1] === "out") { o.outLang = p[2]; o.message = ""; paint(); return; }
    if (p[1] === "qdel") {
      var qq = (window.Bank && Bank.poolItems) ? Bank.poolItems("curriculum-all")[parseInt(p[2], 10)] : null;
      if (!qq) return;
      o.poolAsk = { id: qq.id, stem: qq.stem };
      paint(); return;
    }
    if (p[1] === "qdelcancel") { o.poolAsk = null; paint(); return; }
    if (p[1] === "qdelok") {
      var ask = o.poolAsk;
      o.poolAsk = null;
      if (!ask) return;
      Shared.deleteQuestion(ask.id).then(function (r) {
        o.message = (r && r.error) ? tr("Could not delete it: " + r.error, "مقدرتش أحذفه: " + r.error) : "";
        paint();
      });
      return;
    }
    /* the evidence, in his hand: which codes are missing, why, and the text
       around each one, so the matcher can be fixed against his own file */
    if (p[1] === "stmtreport") {
      Shared.bookText().then(function (b) {
        var txt = (b && b.text) || "";
        var sl = A.bookSlices(txt);
        var out = [];
        sl.missing.forEach(function (code) {
          var row = null;
          sl.list.forEach(function (r) { if (r.code === code) row = r; });
          var at = txt.indexOf(code);
          var snip = at < 0 ? "not in the text" : txt.slice(Math.max(0, at - 40), at + code.length + 40).replace(/\s+/g, " ");
          out.push(code + " | " + ((row && row.why) || "absent") + " | " + snip);
        });
        var report = "APTD statements: " + sl.missing.length + " of " + sl.total + " not cut" +
          "\n" + out.join("\n");
        try { navigator.clipboard.writeText(report); A.toast(tr("Copied.", "اتنسخ.")); }
        catch (e) { A.toast(report.slice(0, 140)); }
      }).catch(function () { A.toast(tr("Could not read the book.", "مقدرتش أقرأ الكتاب.")); });
      return;
    }
    if (p[1] === "book") {
      var bookName = (o.book && o.book.name) || "";
      if (!bookName) return;
      if ((o.files || []).some(function (x) { return nameOf(x) === bookName; })) {
        o.files = (o.files || []).filter(function (x) { return nameOf(x) !== bookName; });
        o.message = ""; paint(); return;
      }
      Shared.bookText().then(function (got) {
        if (!got || !got.text) {
          o.message = { en: "The book is not in the centre yet.", ar: "المنهج لسه مش في المركز." };
          paint(); return;
        }
        o.files = (o.files || []).concat([{ name: got.name || bookName, text: got.text }]);
        /* the book is the whole curriculum: picking it means that scope */
        o.scope = "curriculum";
        o.message = ""; paint();
      });
      return;
    }
    if (p[1] === "scope") { o.scope = p[2]; o.message = ""; paint(); return; }
    if (p[1] === "kind") {
      /* the whole curriculum, or one part of it. Nothing else changes. */
      o.kind = p[2] === "part" ? "part" : "curriculum";
      o.scope = o.kind === "part" ? "part" : "curriculum";
      o.stmtCode = "";
      o.stmtNote = null;
      o.message = "";
      paint(); return;
    }
    if (p[1] === "step") {
      var by = parseInt(p[2], 10) || 1;
      if (e.shiftKey) by *= 10;
      setCount((one().count || 0) + by);
      return;
    }
    if (p[1] === "start") {
      var ci = document.getElementById("setCount");
      if (ci) { var cv = parseInt(String(ci.value).replace(/[^0-9]/g, ""), 10); if (!isNaN(cv)) one().count = Math.max(1, Math.min(1000, cv)); }
      var o3 = one();
      if (o3.kind === "part" && !(o3.files && o3.files.length)) {
        var fs3 = fillState();
        if (fs3.on) {
          /* a run is already marked on: never a silent return. If it is really
             running, say so; if it is only marked on (the page was closed
             mid-run), pick it back up */
          if (fillBusy) A.toast(tr("Generation is already running. Press Stop first.", "التوليد شغال بالفعل. دوس وقّف الأول."));
          else { fs3.thenStart = true; fillSave(); fillKick(); A.toast(tr("Carrying on with the run…", "بيكمّل التوليد…")); }
          return;
        }
        if (!(fillState().picks || []).length) { A.toast(tr("Tick a statement first.", "علّم على بيان الأول.")); return; }
        partStart(); return;
      }
      A.oneStart(); return;
    }
    if (p[1] === "retry") { A.oneStart(); return; }
    if (p[1] === "go") { A.oneBegin((o.job && o.job.items) || []); return; }
    if (p[1] === "pick") { if (!st || st.checked[st.idx]) return; st.answers[st.idx] = parseInt(p[2], 10); paint(); return; }
    if (p[1] === "check") { if (!st || st.answers[st.idx] == null) return; st.checked[st.idx] = true; paint(); return; }
    if (p[1] === "next") { if (st && st.idx < st.questions.length - 1) { st.idx++; paint(); } return; }
    if (p[1] === "prev") { if (st && st.idx > 0) { st.idx--; paint(); } return; }
    if (p[1] === "finish") { A.oneFinish(); return; }
    if (p[1] === "again") { s.oneExam = null; s.oneResult = null; o.phase = "setup"; o.items = 0; o.failed = []; o.note = ""; paint(); return; }
    if (p[1] === "quit") {
      if (!window.confirm(tr("Start over and lose this exam?", "تبدأ من جديد وتضيع الاختبار ده؟"))) return;
      clearInterval(A.oneTimerId);
      s.oneExam = null; o.phase = "setup"; o.note = ""; paint(); return;
    }
  });

  /* a row that is a button by role (an empty statement in the library) answers
     the keyboard the same way a real button does */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var node = e.target && e.target.closest ? e.target.closest('[role="button"][data-act]') : null;
    if (!node) return;
    e.preventDefault();
    node.click();
  });

  /* the statement ticks and the one «ولّد» that runs them */
  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    var p = node.getAttribute("data-act").split(":");
    if (p[0] !== "fill") return;
    var f = fillState();
    var code = p.slice(2).join(":");
    if (p[1] === "pick") {
      var has = f.picks.indexOf(code) >= 0;
      var want = (node.type === "checkbox") ? !!node.checked : !has;
      if (want && !has) f.picks.push(code);
      if (!want && has) f.picks = f.picks.filter(function (x) { return x !== code; });
      fillSave(); paint();
      return;
    }
    if (p[1] === "all") {
      var o = one();
      var list = ((o.slices && o.slices.list) || []).filter(function (r) { return r.found; });
      f.picks = list.map(function (r) { return r.code; });
      fillSave(); paint();
      return;
    }
    if (p[1] === "none") { f.picks = []; fillSave(); paint(); return; }
    if (p[1] === "start") {
      var o2 = one();
      if (!f.picks.length) { A.toast(tr("Tick at least one statement first.", "علّم على بيان واحد على الأقل الأول.")); return; }
      if (!window.Gemini || !Gemini.hasKey()) {
        A.toast(tr("Add your Gemini key first.", "ضيف مفتاح Gemini الأول."));
        return;
      }
      f.only = null; f.thenStart = false;
      o2.genFill = false; o2.genFail = false; o2.genErr = "";
      f.on = true; f.target = Math.max(1, Math.min(200, o2.count || 10));
      f.idx = 0; f.done = 0; f.written = 0; f.fails = 0; f.note = ""; f.code = "";
      f.why = ""; f.whyMsg = ""; f.error = false; f.attempts = {};
      f.left = f.picks.length;
      fillSave(); paint();
      setTimeout(fillTick, 300);
      return;
    }
    if (p[1] === "back") {
      var ob = one();
      A.stopFillPage();
      ob.genFill = false; ob.genFail = false; ob.genErr = "";
      if (ob.phase === "gen") ob.phase = "setup";
      f.note = ""; f.error = false; fillSave(); paint(); return;
    }
    if (p[1] === "stop") {
      f.on = false; f.thenStart = false; f.only = null; f.note = ""; f.error = false;
      A.stopFillPage();
      var os = one();
      os.genFill = false; os.genFail = false; os.genErr = "";
      if (os.phase === "gen") os.phase = "setup";
      fillSave(); paint(); return;
    }
  });

  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    var p = node.getAttribute("data-act").split(":");
    if (p[0] !== "sets") return;
    var o = one();
    /* the pool toggle sits on the book's own card and needs no set index */
    if (p[1] === "q") { o.poolOpen = !o.poolOpen; o.poolAsk = null; A.render(); return; }
    /* starting the ticked cards needs no single card, so it runs before the
       index is resolved (the button carries no index) */
    if (p[1] === "startsel") { startSelected(); return; }
    if (p[1] === "time") { setTimeMode(p[2]); return; }
    var row = setRows()[parseInt(p[2], 10)];
    if (!row) return;
    var file = row.file;
    var isBook = row.kind === "mine" || row.kind === "shared";
    /* sit what is there, as it is: no model, no regeneration */
    function beginSet(wantN) {
      var want = Math.max(1, wantN || 1);
      var got = (row.kind === "file" || row.kind === "stmt")
        ? Bank.pickExam((function () {
            var m = {};
            (row.kind === "stmt" ? (row.files || []) : [file]).forEach(function (f) { m[f] = { all: true }; });
            return m;
          })(), want, "any", outLang(o))
        : { items: [] };
      var items = (got && got.items) || [];
      /* the set is his own bank: if the picker's own filters come back empty,
         sit the questions the card counts, as they are, rather than refusing */
      if (!items.length && !got.levelShort) {
        items = rowItems(row).slice(0, want);
      }
      if (!items.length) {
        A.toast(rowItems(row).length
          ? tr("That set holds no questions at this level yet.", "المجموعة دي مفيهاش أسئلة بالمستوى ده لسه.")
          : tr("That set has no questions yet.", "المجموعة دي مفيش فيها أسئلة لسه."));
        return;
      }
      got.items = items;
      var notice = got.levelShort && got.levelShort.length
        ? levelLine(got.levelShort, got.items.length, want)
        : (got.items.length < want
          ? tr("This set has " + got.items.length + " of the " + want + " you asked for.", "المجموعة دي فيها " + got.items.length + " من " + want + " اللي طلبتهم.")
          : "");
      A.oneBegin(got.items, notice);
    }
    /* a card can be ticked, and the ticks can be sat as one exam. Only the
       ticked cards contribute, and each brings its own questions: a part card
       its file, a whole-curriculum card the book's questions. */
    function selectedRows() {
      return setRows().filter(function (r) { return !!(o.setSel && o.setSel[r.key]); });
    }
    function startSelected() {
      var rows = selectedRows();
      if (!rows.length) { A.toast(tr("Tick at least one card first.", "علّم على مجموعة واحدة على الأقل.")); return; }
      var pool = [];
      rows.forEach(function (r) { pool = pool.concat(rowItems(r)); });
      pool = uniqQuestions(pool);
      if (!pool.length) { A.toast(tr("Those cards have no questions yet.", "المجموعات دي مفيش فيها أسئلة لسه.")); return; }
      var want = Math.max(1, o.count || pool.length);
      var lv = Bank.pickLevel(pool, want, "any", outLang(o));
      var sitting = uniqQuestions(lv.items);
      if (!sitting.length) { A.toast(tr("Those cards hold no questions at this level yet.", "المجموعات دي مفيهاش أسئلة بالمستوى ده لسه.")); return; }
      /* the line counts what the exam actually holds, not what the pool offered */
      A.oneBegin(sitting, sitting.length < want
        ? tr("You asked for " + want + " and the ticked cards hold " + sitting.length + ".",
             "طلبت " + want + " والكروت اللي علّمت عليها فيها " + sitting.length + ".")
        : "");
    }
    if (p[1] === "toggle") {
      o.setSel = o.setSel || {};
      if (o.setSel[row.key]) delete o.setSel[row.key]; else o.setSel[row.key] = 1;
      A.render();
      return;
    }
    if (p[1] === "startsel") { startSelected(); return; }
    if (p[1] === "test" || p[1] === "open" || p[1] === "go") {
      var held = Math.max(1, row.count || 1);
      /* he asked for a number: sit that many if the set has them, and say the
         shortfall if it does not. Capping it at the set's size quietly turned
         "10" into whatever the card happened to hold. */
      var wantN = Math.max(1, o.count || held);
      o.count = wantN;
      beginSet(wantN);
      return;
    }
    if (p[1] === "del") {
      var name = isBook ? tr("the whole curriculum", "المنهج كامل") : file;
      A.confirm({
        title: tr("Delete this set?", "تحذف المجموعة دي؟"),
        body: tr("The questions in " + name + " are removed from your account. Nothing else is touched.",
                 "الأسئلة اللي في " + name + " هتتشال من حسابك. مفيش حاجة تانية هتتأثر."),
        ok: tr("Delete", "احذف"), danger: true,
        onOk: function () {
          (row.kind === "stmt" ? (row.files || []) : [file]).forEach(function (f) {
            Bank.clearSource(f, { force: true });
            if (window.Archive) Archive.del(f).catch(function () {});
          });
          A.toast(tr("Deleted.", "اتحذفت."));
          A.render();
        }
      });
      return;
    }
    /* generating more for a set is not offered here: generation lives in one
       place, and the library carries no button of its own for it */
  });

  /* the note is typed freely, so keep it on every keystroke rather than on blur */
  document.addEventListener("input", function (e) {
    var bind = e.target && e.target.getAttribute && e.target.getAttribute("data-bind");
    if (bind === "oneNote") { one().note = e.target.value || ""; return; }
    if (bind === "stmtQ") {
      /* filter the rows in place rather than re-render, so typing never loses
         the caret; a search opens the domain groups that hold a match and
         closing it puts them all back to closed */
      one().stmtQ = e.target.value || "";
      var sq = flat(one().stmtQ).toLowerCase();
      Array.prototype.forEach.call(document.querySelectorAll(".stmt-group"), function (g) {
        var any = 0;
        Array.prototype.forEach.call(g.querySelectorAll(".stmt-row"), function (r) {
          var hay = String(r.getAttribute("data-q") || "");
          var hit = !sq || hay.indexOf(sq) >= 0;
          r.style.display = hit ? "" : "none";
          if (hit) any++;
        });
        g.style.display = any ? "" : "none";
        if (sq) { if (any) g.setAttribute("open", ""); }
        else g.removeAttribute("open");
      });
      return;
    }
    if (bind === "oneMinutes") {
      var dig = String(e.target.value || "").replace(/[^0-9]/g, "").slice(0, 3);
      if (dig !== e.target.value) e.target.value = dig;
      var mv = parseInt(dig, 10);
      if (!isNaN(mv) && mv >= 1) one().timeMin = Math.min(600, mv);
      return;
    }
    if (bind === "setTimeMin") {
      var tdig = String(e.target.value || "").replace(/[^0-9]/g, "").slice(0, 3);
      if (tdig !== e.target.value) e.target.value = tdig;
      var tn = parseInt(tdig, 10);
      /* keep what he has typed so far and never repaint here: a repaint
         rebuilds the field and drops the caret after every digit */
      if (!isNaN(tn) && tn >= 1) { one().timeMin = Math.min(600, tn); saveTime(); }
      return;
    }
    if (bind === "oneCount") {
      /* keep only digits, and store what he has typed so far (never a re-render
         here, or the field would lose focus and the caret) */
      var digits = String(e.target.value || "").replace(/[^0-9]/g, "").slice(0, 4);
      if (digits !== e.target.value) e.target.value = digits;
      var n = parseInt(digits, 10);
      if (!isNaN(n) && n >= 1) one().count = Math.min(1000, n);
    }
  });

  document.addEventListener("blur", function (e) {
    if (!e.target || !e.target.getAttribute) return;
    if (e.target.getAttribute("data-bind") === "oneCount") {
      /* clamp to 1..1000 and write the clamped value back into the field */
      var raw = String(e.target.value || "").replace(/[^0-9]/g, "");
      var n = parseInt(raw, 10);
      setCount(isNaN(n) ? 1 : n);
    }
  }, true);

  document.addEventListener("change", function (e) {
    var t2 = e.target;
    if (!t2.getAttribute) return;
    if (t2.getAttribute("data-file") === "ownerbook") {
      var ob = (t2.files || [])[0];
      if (!ob) return;
      var oo = one();
      oo.message = { en: "Reading " + ob.name + "…", ar: "بيقرأ " + ob.name + "…" };
      paint();
      Gemini.extract(ob).then(function (r) {
        var text = (r && r.text) || "";
        if (!String(text).trim()) {
          oo.message = { en: "That file has no text the site can read.", ar: "الملف ده مفيهوش نص ينفع الموقع يقراه." };
          paint(); return null;
        }
        return Store.saveBookText(text, ob.name).then(function () {
          if (window.Shared && Shared.bookInfoReset) Shared.bookInfoReset();
          oo.book = { name: ob.name, chars: text.length };
          oo.bookLoaded = true;
          oo.files = (oo.files || []).concat([{ name: ob.name, text: text }]);
          oo.message = "";
          if (window.Archive) Archive.put({ name: ob.name, text: text, size: ob.size || 0 }).catch(function () {});
          A.toast(tr("The book is in the centre now, and it is ready to generate from.",
                     "المنهج بقى في المركز، وجاهز تولّد منه."));
          paint();
        });
      }).catch(function (err) { oo.message = (err && err.message) || String(err); paint(); });
      return;
    }
    if (t2.getAttribute("data-file") === "one") {
      var files = Array.prototype.slice.call(t2.files || []);
      if (!files.length) return;
      /* the book belongs to the whole curriculum: it is never a part, and the
         part side says so instead of quietly adding it */
      var bookN = bookFileName(one());
      var isBook = function (f) { return !!bookN && f.name === bookN; };
      var parts = files.filter(function (f) { return !isBook(f); });
      var refusedBook = parts.length !== files.length;
      one().files = parts.map(function (f) { return { name: f.name, file: f }; });
      one().stmtCode = "";
      one().message = refusedBook
        ? tr("That is the book. It belongs to the whole curriculum, not to a part.",
             "ده كتاب المنهج. مكانه في المنهج كامل مش في جزء معين.")
        : "";
      if (!parts.length) { paint(); return; }
      parts.forEach(function (f) { Bank.touch(f.name); });   /* saved source at once, 0 questions or not */
      paint();
      archiveEntry(one().files[one().files.length - 1]);      /* keep the text for later runs */
      return;
    }
    if (t2.getAttribute("data-bind") === "setTimeMin") { setTimeMin(one().timeMin); return; }
    if (t2.getAttribute("data-bind") === "oneCount") { setCount(one().count); return; }
    if (t2.getAttribute("data-bind") === "oneMinutes") { setTimeMin(one().timeMin); return; }
    if (t2.getAttribute("data-bind") === "oneNote") { one().note = t2.value || ""; return; }
  });
})();

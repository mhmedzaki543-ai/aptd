/* ==========================================================================
   APTD Prep — the taxonomy from Zaki's own study-group outline.
   Source: "Study Group Outline & Timing 13th cohort - APTD", 5 pages,
   22 areas and 44 numbered statements. The first two parts of a code are the
   area (2.8) and match the capability codes used across the app.
   ========================================================================== */
window.TAXONOMY = (function () {
  var rows = [
    { code: "1.1.5", letter: "1.1.A", area: "1.1", domain: "personal", en: "Skill in conceiving, developing, and delivering information in various formats and media.", ar: "مهارة تصوّر وإعداد وتقديم المعلومات في صيغ ووسائط متعددة." },
    { code: "1.2.1", letter: "1.2.A", area: "1.2", domain: "personal", en: "Knowledge of theories of emotional intelligence.", ar: "معرفة نظريات الذكاء العاطفي." },
    { code: "1.3.1", letter: "1.3.A", area: "1.3", domain: "personal", en: "Knowledge of theories, methods, and techniques to build and manage professional relationships.", ar: "معرفة نظريات وأساليب وتقنيات بناء وإدارة العلاقات المهنية." },
    { code: "1.3.2", letter: "1.3.B", area: "1.3", domain: "personal", en: "Knowledge of methods and criteria for establishing and managing collaboration among various units.", ar: "معرفة أساليب ومعايير إرساء وإدارة التعاون بين الوحدات المختلفة." },
    { code: "1.3.9", letter: "1.3.C", area: "1.3", domain: "personal", en: "Knowledge of principles and techniques for providing feedback.", ar: "معرفة مبادئ وتقنيات تقديم التغذية الراجعة." },
    { code: "1.3.10", letter: "1.3.D", area: "1.3", domain: "personal", en: "Knowledge of theories of leadership.", ar: "معرفة نظريات القيادة." },
    { code: "1.4.3", letter: "1.4.A", area: "1.4", domain: "personal", en: "Knowledge of methods and techniques to foster cultural awareness, encourage cultural sensitivity, and broaden viewpoints.", ar: "معرفة أساليب وتقنيات تعزيز الوعي الثقافي وتشجيع الحساسية الثقافية وتوسيع وجهات النظر." },
    { code: "1.5.1", letter: "1.5.A", area: "1.5", domain: "personal", en: "Knowledge of project management principles and processes.", ar: "معرفة مبادئ وعمليات إدارة المشروعات." },
    { code: "1.6.3", letter: "1.6.A", area: "1.6", domain: "personal", en: "Knowledge of laws, regulations, and ethical issues related to the development of instructional content.", ar: "معرفة القوانين واللوائح والقضايا الأخلاقية المتعلقة بتطوير المحتوى التدريبي." },
    { code: "2.1.1", letter: "2.1.C", area: "2.1", domain: "professional", en: "Knowledge of the foundational learning theories of behaviorism, cognitivism, and constructivism.", ar: "معرفة نظريات التعلّم الأساسية: السلوكية والمعرفية والبنائية." },
    { code: "2.1.2", letter: "2.1.A", area: "2.1", domain: "professional", en: "Knowledge of the principles and applications of cognitive science for learning.", ar: "معرفة مبادئ علم الإدراك وتطبيقاته في التعلّم." },
    { code: "2.1.3", letter: "2.1.B", area: "2.1", domain: "professional", en: "Knowledge of theories and models of adult learning.", ar: "معرفة نظريات ونماذج تعلّم الكبار." },
    { code: "2.2.1", letter: "2.2.G", area: "2.2", domain: "professional", en: "Knowledge of instructional design models and processes.", ar: "معرفة نماذج وعمليات التصميم التعليمي." },
    { code: "2.2.3", letter: "2.2.E", area: "2.2", domain: "professional", en: "Knowledge of methods and techniques for defining learning and behavioral outcome statements.", ar: "معرفة أساليب وتقنيات صياغة نواتج التعلّم والسلوك." },
    { code: "2.2.5", letter: "2.2.D", area: "2.2", domain: "professional", en: "Knowledge of the criteria used to assess the quality and relevance of instructional content in relation to a desired learning or behavioral outcome.", ar: "معرفة معايير تقييم جودة وملاءمة المحتوى التدريبي بالنسبة لناتج تعلّم أو سلوك مستهدف." },
    { code: "2.2.7", letter: "2.2.A", area: "2.2", domain: "professional", en: "Knowledge of instructional modalities.", ar: "معرفة وسائل التدريس." },
    { code: "2.2.8", letter: "2.2.C", area: "2.2", domain: "professional", en: "Knowledge of methods and techniques for planning, designing, and developing instructional content.", ar: "معرفة أساليب وتقنيات تخطيط وتصميم وتطوير المحتوى التدريبي." },
    { code: "2.2.10", letter: "2.2.B", area: "2.2", domain: "professional", en: "Knowledge of types and applications of instructional methods and techniques.", ar: "معرفة أنواع وتطبيقات طرق وتقنيات التدريس." },
    { code: "2.2.13", letter: "2.2.F", area: "2.2", domain: "professional", en: "Knowledge of how design thinking and rapid prototyping can be applied to the development of learning and talent development solutions.", ar: "معرفة كيفية تطبيق التفكير التصميمي والنماذج الأولية السريعة في تطوير حلول التعلّم وتطوير المواهب." },
    { code: "2.2.14", letter: "2.2.H", area: "2.2", domain: "professional", en: "Knowledge of how formal and informal learning experiences influence and/or support individual and group development.", ar: "معرفة كيف تؤثر خبرات التعلّم الرسمية وغير الرسمية في تطوير الأفراد والجماعات." },
    { code: "2.3.3", letter: "2.3.A", area: "2.3", domain: "professional", en: "Knowledge of facilitation methods and techniques.", ar: "معرفة أساليب وتقنيات التيسير." },
    { code: "2.4.6", letter: "2.4.B", area: "2.4", domain: "professional", en: "Knowledge of existing learning technologies and support systems.", ar: "معرفة تقنيات التعلّم وأنظمة الدعم القائمة." },
    { code: "2.4.8", letter: "2.4.C", area: "2.4", domain: "professional", en: "Knowledge of communication technologies and their applications.", ar: "معرفة تقنيات التواصل وتطبيقاتها." },
    { code: "2.4.12", letter: "2.4.D", area: "2.4", domain: "professional", en: "Knowledge of functions, features, limitations, and practical applications of the technologies available to support learning and talent development solutions.", ar: "معرفة وظائف وخصائص وحدود وتطبيقات التقنيات المتاحة لدعم حلول التعلّم وتطوير المواهب." },
    { code: "2.4.14", letter: "2.4.A", area: "2.4", domain: "professional", en: "Knowledge of techniques and approaches to leverage social media platforms and tools to support knowledge sharing, idea exchange, and learning.", ar: "معرفة تقنيات وأساليب استخدام منصات وأدوات التواصل الاجتماعي لدعم مشاركة المعرفة وتبادل الأفكار والتعلّم." },
    { code: "2.5.4", letter: "2.5.A", area: "2.5", domain: "professional", en: "Knowledge of methods and techniques for disseminating and/or sharing knowledge across individuals, groups, and organizations.", ar: "معرفة أساليب وتقنيات نشر ومشاركة المعرفة بين الأفراد والجماعات والمنظمات." },
    { code: "2.6.4", letter: "2.6.B", area: "2.6", domain: "professional", en: "Knowledge of career development methods and techniques.", ar: "معرفة أساليب وتقنيات التطوير المهني." },
    { code: "2.6.7", letter: "2.6.A", area: "2.6", domain: "professional", en: "Knowledge of leadership development practices and techniques.", ar: "معرفة ممارسات وتقنيات تطوير القيادة." },
    { code: "2.7.2", letter: "2.7.A", area: "2.7", domain: "professional", en: "Skill in helping individuals or teams identify goals, develop realistic action plans, seek development opportunities, and monitor progress and accountability.", ar: "مهارة مساعدة الأفراد أو الفرق على تحديد الأهداف وبناء خطط عمل واقعية وطلب فرص التطوير ومتابعة التقدم والمساءلة." },
    { code: "2.8.1", letter: "2.8.A", area: "2.8", domain: "professional", en: "Knowledge of models and methods to evaluate the impact of learning and talent development solutions.", ar: "معرفة نماذج وطرق قياس أثر حلول التعلّم وتطوير المواهب." },
    { code: "2.8.2", letter: "2.8.B", area: "2.8", domain: "professional", en: "Knowledge of qualitative and quantitative data collection methods, techniques, and tools.", ar: "معرفة أساليب وتقنيات وأدوات جمع البيانات النوعية والكمية." },
    { code: "3.1.2", letter: "3.1.A", area: "3.1", domain: "organizational", en: "Knowledge of business strategies and factors that influence an organization's competitive position in the industry.", ar: "معرفة استراتيجيات الأعمال والعوامل التي تؤثر في المركز التنافسي للمنظمة في القطاع." },
    { code: "3.2.4", letter: "3.2.A", area: "3.2", domain: "organizational", en: "Knowledge of needs assessment approaches and techniques.", ar: "معرفة أساليب وتقنيات تقييم الاحتياج." },
    { code: "3.3.6", letter: "3.3.A", area: "3.3", domain: "organizational", en: "Knowledge of work roles, relationships, and reporting structures within an organization.", ar: "معرفة أدوار العمل والعلاقات وهياكل التقارير داخل المنظمة." },
    { code: "3.3.7", letter: "3.3.B", area: "3.3", domain: "organizational", en: "Knowledge of strategies and techniques for building, supporting, and/or promoting an organizational culture that values talent and learning as drivers of competitive advantage.", ar: "معرفة استراتيجيات وتقنيات بناء ودعم ثقافة تنظيمية تقدّر المواهب والتعلّم كمحركين للميزة التنافسية." },
    { code: "3.4.1", letter: "3.4.A", area: "3.4", domain: "organizational", en: "Knowledge of talent management functions.", ar: "معرفة وظائف إدارة المواهب." },
    { code: "3.4.12", letter: "3.4.C", area: "3.4", domain: "organizational", en: "Knowledge of approaches for identifying and developing high-potential talent.", ar: "معرفة أساليب تحديد وتطوير المواهب عالية الإمكانات." },
    { code: "3.4.13", letter: "3.4.B", area: "3.4", domain: "organizational", en: "Knowledge of methods to identify critical requirements of tasks, jobs, and roles.", ar: "معرفة أساليب تحديد المتطلبات الحرجة للمهام والوظائف والأدوار." },
    { code: "3.5.2", letter: "3.5.A", area: "3.5", domain: "organizational", en: "Knowledge of performance analysis methods and techniques.", ar: "معرفة أساليب وتقنيات تحليل الأداء." },
    { code: "3.5.3", letter: "3.5.B", area: "3.5", domain: "organizational", en: "Knowledge of how human interactions with work environments, tools, equipment, and technology affect individual and organizational performance.", ar: "معرفة كيف تؤثر تفاعلات الإنسان مع بيئة العمل والأدوات والمعدات والتكنولوجيا في أداء الفرد والمنظمة." },
    { code: "3.6.2", letter: "3.6.A", area: "3.6", domain: "organizational", en: "Knowledge of how change affects people and organizations.", ar: "معرفة كيف يؤثر التغيير في الأفراد والمنظمات." },
    { code: "3.7.5", letter: "3.7.A", area: "3.7", domain: "organizational", en: "Knowledge of data visualization, including principles, methods, types, and applications.", ar: "معرفة تصوّر البيانات: المبادئ والأساليب والأنواع والتطبيقات." },
    { code: "3.8.3", letter: "3.8.A", area: "3.8", domain: "organizational", en: "Knowledge of techniques to promote, support, and/or generate innovation and creativity.", ar: "معرفة تقنيات تعزيز ودعم وتوليد الابتكار والإبداع." },
    { code: "3.8.4", letter: "3.8.B", area: "3.8", domain: "organizational", en: "Knowledge of emerging learning technologies and support systems.", ar: "معرفة تقنيات التعلّم الناشئة وأنظمة الدعم." },
  ];
  var byCode = {};
  var byLetter = {};
  var byArea = {};
  rows.forEach(function (r) {
    byCode[r.code] = r;
    byLetter[r.letter] = r;
    (byArea[r.area] = byArea[r.area] || []).push(r);
  });
  /* Named lists the book states in full, kept with the book's own wording and
     the section they come from. An item that asks "which category" must be
     anchored to one of these, never to a list the model invents. */
  var lists = [
    {
      id: "3.5.3.1",
      statement: "3.5.3",
      title: "Categories affecting an employee's ability to perform as expected",
      source: "TDBoK 3.5.3.1",
      items: [
        "Workplace and structure",
        "Work processes",
        "Management and organizational support",
        "Technology and resources",
        "Human resources and selection",
        "Learning and development",
        "Personal motivation"
      ]
    }
  ];
  var byListId = {};
  lists.forEach(function (l) { byListId[l.id] = l; });

  return {
    statements: rows,
    lists: lists,
    byListId: byListId,
    byCode: byCode,
    byLetter: byLetter,
    byArea: byArea,
    areas: Object.keys(byArea),
    /* both codes, because the handbook uses letters and his outline uses digits */
    both: function (code) {
      var r = byCode[code] || byLetter[code];
      return r ? r.code + " / " + r.letter : (code || "");
    },
    digit: function (codeOrLetter) {
      var r = byCode[codeOrLetter] || byLetter[codeOrLetter];
      return r ? r.code : (codeOrLetter || "");
    },
    letter: function (codeOrLetter) {
      var r = byCode[codeOrLetter] || byLetter[codeOrLetter];
      return r ? r.letter : "";
    },
    label: function (code, lang) {
      var r = byCode[code] || byLetter[code];
      if (!r) return code || "";
      return r.code + " / " + r.letter + " — " + (lang === "ar" ? r.ar : r.en);
    },
    short: function (code, lang) {
      var r = byCode[code];
      if (!r) return code || "";
      return lang === "ar" ? r.ar : r.en;
    }
  };
})();

/* ==========================================================================
   APTD Prep — built-in sample bank, part 1
   Personal capabilities (5 items) + Professional capabilities (7 items).
   Written in the APTD item style: short scenario, four options, one best answer.
   Each item exists twice, English and Arabic, with the same answer key.
   ref = the APTD Detailed Content Outline code. page stays null until a real
   book is ingested and the page can be verified.
   ========================================================================== */
window.SAMPLE_BANK = window.SAMPLE_BANK || [];

window.SAMPLE_BANK.push(

/* ---------------- 1.3.C feedback ---------------- */
{
  id: "s-1.3-01-en", pair: "s-1.3-01", lang: "en", domain: "personal", cap: "1.3", stmt: "1.3.9", keys: ["specific feedback", "strengths applied to future work", "engagement"], concept: "Feedback works when it is specific and points at something the person can use next, not at how they felt in the past.",
  stem: "A learning specialist is coaching a new team leader who gives her team almost only corrective feedback. The team is competent but disengaged. Which change is most likely to raise engagement?",
  options: [
    "Praise the team more often, without tying the praise to specific work",
    "Point out each person's strengths and show how they can be applied to upcoming work",
    "Save all feedback for the annual review so it stays fair and complete",
    "Stop giving corrective feedback until engagement improves"
  ],
  answer: 1,
  why: [
    "Praise that is not tied to specific work is heard as generic and fades quickly; it does not show people where they add value.",
    "Specific, forward-looking feedback that connects a strength to real upcoming work tells people why they matter, which is what sustains engagement.",
    "Delayed feedback breaks the link between the action and its consequence and removes the chance to adjust.",
    "Corrective feedback is still needed; withdrawing it leaves the performance problem untouched."
  ],
  ref: "1.3.9 Knowledge of principles and techniques for providing feedback.", page: null, src: "sample"
},
{
  id: "s-1.3-01-ar", pair: "s-1.3-01", lang: "ar", domain: "personal", cap: "1.3", stmt: "1.3.9", keys: ["تغذية راجعة محددة", "توظيف نقاط القوة", "الاندماج الوظيفي"], concept: "التغذية الراجعة بتفيد لما تكون محددة وبتوجّه الشخص لحاجة يستخدمها بعد كده، مش لحاجة حصلت خلاص.",
  stem: "أخصائي تعلّم بيوجّه قائد فريق جديد بيدي لفريقه تغذية راجعة تصحيحية بس. الفريق كفء لكنه فاقد الحماس. أنهي تغيير أقرب لرفع الحماس؟",
  options: [
    "يمدح الفريق أكتر بشكل عام من غير ما يربط المدح بعمل محدد",
    "يوضّح نقاط قوة كل شخص ويبيّن إزاي يستخدمها في الشغل اللي جاي",
    "يأجّل كل التغذية الراجعة للتقييم السنوي علشان تكون عادلة وكاملة",
    "يبطّل التغذية الراجعة التصحيحية لحد ما الحماس يتحسن"
  ],
  answer: 1,
  why: [
    "المدح غير المرتبط بعمل محدد بيتفهم ككلام عام وبينسى بسرعة، ومش بيوضّح للناس قيمتهم.",
    "التغذية الراجعة المحددة اللي بتربط نقطة القوة بشغل حقيقي جاي بتوضّح للشخص قيمته، وده اللي بيحافظ على الحماس.",
    "تأجيل التغذية الراجعة بيقطع العلاقة بين الفعل ونتيجته وبيضيّع فرصة التعديل.",
    "التغذية الراجعة التصحيحية لسه مطلوبة، وإلغاؤها بيسيب مشكلة الأداء زي ما هي."
  ],
  ref: "1.3.9 معرفة مبادئ وتقنيات تقديم التغذية الراجعة.", page: null, src: "sample"
},

/* ---------------- 1.2.A emotional intelligence ---------------- */
{
  id: "s-1.2-01-en", pair: "s-1.2-01", lang: "en", domain: "personal", cap: "1.2", stmt: "1.2.1", keys: ["self-regulation", "name the concern", "invite input"], concept: "Self-regulation means noticing the feeling, naming what is happening, and choosing the response instead of reacting.",
  stem: "During a workshop, a participant challenges the design in front of the group and calls it a waste of time. The facilitator feels angry. Which response best shows emotional self-regulation?",
  options: [
    "Defend the design immediately so the group does not lose confidence in it",
    "Acknowledge the concern, ask what would make the session useful, and adjust what can be adjusted",
    "Ignore the comment and continue exactly as planned",
    "Close the discussion and only speak to the participant privately afterwards"
  ],
  answer: 1,
  why: [
    "A defensive reaction models the behaviour that shuts dialogue down and usually escalates the conflict.",
    "Regulating the reaction, naming the concern and inviting input protects both the relationship and the learning.",
    "Ignoring the objection leaves it unanswered and signals that input is not welcome.",
    "A private word may help later, but refusing to address a live concern in the room throws away the chance to use it."
  ],
  ref: "1.2.1 Knowledge of theories of emotional intelligence.", page: null, src: "sample"
},
{
  id: "s-1.2-01-ar", pair: "s-1.2-01", lang: "ar", domain: "personal", cap: "1.2", stmt: "1.2.1", keys: ["ضبط الانفعال", "تسمية الاعتراض", "دعوة المدخلات"], concept: "ضبط الانفعال معناه تلاحظ الإحساس، وتسمّي اللي بيحصل، وتختار ردك بدل ما ترد بسرعة.",
  stem: "أثناء ورشة، مشارك بيعترض على التصميم قدام المجموعة ويقول إنه مضيعة وقت. المدرّب حس بالغضب. أنهي رد بيوضّح أقوى قدرة على ضبط الانفعال؟",
  options: [
    "يدافع عن التصميم فورًا علشان المجموعة متفقدش الثقة فيه",
    "يعترف بالاعتراض، ويسأل إيه اللي هيخلي الجلسة مفيدة، ويعدّل اللي ينفع يتعدّل",
    "يتجاهل التعليق ويكمّل بالظبط زي ما مخطط",
    "يقفل النقاش ويتكلم مع المشارك على انفراد بعد الجلسة بس"
  ],
  answer: 1,
  why: [
    "الرد الدفاعي بيعطي نموذج للسلوك اللي بيقفل الحوار وبيزوّد التصعيد غالبًا.",
    "ضبط رد الفعل وتسمية الاعتراض ودعوة المدخلات بيحمي العلاقة والتعلّم في نفس الوقت.",
    "تجاهل الاعتراض بيسيبه من غير إجابة وبيبعت إشارة إن المدخلات مش مرحّب بها.",
    "الكلام على انفراد ممكن يفيد بعدين، لكن رفض معالجة اعتراض قايم في القاعة بيضيّع فرصة استخدامه."
  ],
  ref: "1.2.1 معرفة نظريات الذكاء العاطفي.", page: null, src: "sample"
},

/* ---------------- 1.5.A project management ---------------- */
{
  id: "s-1.5-01-en", pair: "s-1.5-01", lang: "en", domain: "personal", cap: "1.5", stmt: "1.5.1", keys: ["scope creep", "change control", "impact assessment"], concept: "A plan stays honest when any change to scope goes through an impact check and a recorded decision.",
  stem: "Halfway through a leadership programme, a business unit asks for two extra modules that were never in the approved plan. The sponsor is supportive. What should the project lead do first?",
  options: [
    "Add the modules and absorb the extra work inside the existing timeline",
    "Assess the impact on scope, timeline, budget and resources, then take it through change control with the sponsor",
    "Refuse, because the plan has already been approved",
    "Start building the modules and tell the sponsor afterwards"
  ],
  answer: 1,
  why: [
    "Absorbing new scope silently is scope creep: it puts the delivery date and quality at risk and hides the real cost.",
    "Assessing the impact and recording the decision through change control keeps the plan honest and the sponsor accountable.",
    "Refusing outright ignores a legitimate business need and damages the partnership.",
    "Starting before agreement commits resources that were never approved."
  ],
  ref: "1.5.1 Knowledge of project management principles and processes.", page: null, src: "sample"
},
{
  id: "s-1.5-01-ar", pair: "s-1.5-01", lang: "ar", domain: "personal", cap: "1.5", stmt: "1.5.1", keys: ["زحف النطاق", "إدارة التغيير", "تقدير الأثر"], concept: "الخطة بتفضل صادقة لما أي تغيير في النطاق يعدّي على تقدير أثر وقرار مسجّل.",
  stem: "في نص برنامج قيادة، وحدة أعمال طلبت وحدتين زيادة مش موجودين في الخطة المعتمدة. الراعي مؤيد للطلب. يعمل إيه قائد المشروع الأول؟",
  options: [
    "يضيف الوحدتين ويستوعب الشغل الزيادة جوه نفس الجدول",
    "يقدّر الأثر على النطاق والجدول والميزانية والموارد، وبعدين يمشي الطلب في إجراءات التغيير مع الراعي",
    "يرفض، لأن الخطة معتمدة خلاص",
    "يبدأ يبني الوحدات ويبلّغ الراعي بعدين"
  ],
  answer: 1,
  why: [
    "استيعاب نطاق جديد في السر اسمه زحف النطاق: بيحط موعد التسليم والجودة في خطر وبيخفي التكلفة الحقيقية.",
    "تقدير الأثر وتسجيل القرار من خلال إدارة التغيير بيخلي الخطة صادقة والراعي مسؤول عن قراره.",
    "الرفض المباشر بيتجاهل احتياج حقيقي للعمل وبيضر الشراكة.",
    "البدء قبل الاتفاق بيخصص موارد ما اتوافقش عليها."
  ],
  ref: "1.5.1 معرفة مبادئ وعمليات إدارة المشروعات.", page: null, src: "sample"
},

/* ---------------- 1.6.A copyright ---------------- */
{
  id: "s-1.6-01-en", pair: "s-1.6-01", lang: "en", domain: "personal", cap: "1.6", stmt: "1.6.3", keys: ["licence terms", "external commercial use", "written permission"], concept: "A licence is permission for a stated use. Anything outside that use needs its own permission.",
  stem: "An organisation bought a commercially produced video course for internal use. A colleague now wants to include it in a paid course sold to external clients. What is the correct step?",
  options: [
    "Use it, because the organisation has already paid for a licence",
    "Use only the parts the colleague thinks are most relevant",
    "Check the licence terms and get written permission or a new licence before any external use",
    "Re-record the same content with a company presenter and use that instead"
  ],
  answer: 2,
  why: [
    "A licence is granted for a stated use; internal use does not automatically extend to paid external delivery.",
    "Using only part of a work is still using the work; the restriction follows the content, not the length.",
    "The licence defines what is allowed, and commercial external use almost always needs explicit permission.",
    "Re-recording someone else's content without permission still infringes the same rights."
  ],
  ref: "1.6.3 Knowledge of laws, regulations, and ethical issues related to the development of instructional content.", page: null, src: "sample"
},
{
  id: "s-1.6-01-ar", pair: "s-1.6-01", lang: "ar", domain: "personal", cap: "1.6", stmt: "1.6.3", keys: ["شروط الترخيص", "استخدام تجاري خارجي", "إذن مكتوب"], concept: "الترخيص إذن لاستخدام محدد، وأي استخدام برّاه محتاج إذن خاص بيه.",
  stem: "منظمة اشترت كورس فيديو تجاري للاستخدام الداخلي. زميل عايز يحطه في كورس مدفوع لجمهور خارجي. الخطوة الصح إيه؟",
  options: [
    "يستخدمه، لأن المنظمة دفعت تمن ترخيص خلاص",
    "يستخدم الأجزاء اللي شايفها أهم بس",
    "يراجع شروط الترخيص وياخد إذن مكتوب أو ترخيص جديد قبل أي استخدام خارجي",
    "يعيد تسجيل نفس المحتوى بمقدّم من الشركة ويستخدمه هو"
  ],
  answer: 2,
  why: [
    "الترخيص بيتمنح لاستخدام محدد، والاستخدام الداخلي مش بيمتد تلقائيًا للتسليم الخارجي المدفوع.",
    "استخدام جزء من العمل لسه استخدام للعمل، والقيد بيتعلق بالمحتوى مش بطوله.",
    "الترخيص هو اللي بيحدد المسموح، والاستخدام التجاري الخارجي غالبًا محتاج إذن صريح.",
    "إعادة تسجيل محتوى شخص آخر من غير إذن لسه بتعتبر تعدي على نفس الحقوق."
  ],
  ref: "1.6.3 معرفة القوانين واللوائح والقضايا الأخلاقية المتعلقة بتطوير المحتوى التدريبي.", page: null, src: "sample"
},

/* ---------------- 1.4.A cultural awareness ---------------- */
{
  id: "s-1.4-01-en", pair: "s-1.4-01", lang: "en", domain: "personal", cap: "1.4", stmt: "1.4.3", keys: ["participation pattern", "adapt the method", "small-group work"], concept: "Cultural awareness in a session means adapting how people take part, not lowering what they learn.",
  stem: "The same leadership workshop runs in three countries. In one country participants rarely speak in plenary but discuss intensively in small groups. What is the best adjustment?",
  options: [
    "Keep the format identical everywhere so the programme stays comparable",
    "Add more plenary discussion so participants get used to speaking up",
    "Shift the balance toward small-group and paired work, and collect questions in writing",
    "Translate the slides into the local language and change nothing else"
  ],
  answer: 2,
  why: [
    "Identical delivery ignores how this group actually participates and produces less learning.",
    "Pushing a format the group avoids can raise discomfort and silence rather than build the skill.",
    "Adapting the method to the group's communication pattern keeps the same objectives while making participation possible.",
    "Language is only one dimension; the participation pattern is what is limiting the session."
  ],
  ref: "1.4.3 Knowledge of methods and techniques to foster cultural awareness, encourage cultural sensitivity, and broaden viewpoints.", page: null, src: "sample"
},
{
  id: "s-1.4-01-ar", pair: "s-1.4-01", lang: "ar", domain: "personal", cap: "1.4", stmt: "1.4.3", keys: ["نمط المشاركة", "تكييف الطريقة", "العمل في مجموعات"], concept: "الوعي الثقافي في الجلسة معناه تكييف طريقة المشاركة، مش تقليل اللي بيتعلموه.",
  stem: "نفس ورشة القيادة بتتقدم في تلات بلاد. في بلد منهم المشاركين نادرًا ما بيتكلموا في الجلسة العامة، لكن بيناقشوا بكثافة في مجموعات صغيرة. أحسن تعديل إيه؟",
  options: [
    "يسيب الشكل زي ما هو في كل مكان علشان البرنامج يفضل قابل للمقارنة",
    "يزوّد النقاش العام علشان المشاركين يتعودوا يتكلموا",
    "يميل بالميزان ناحية الشغل في مجموعات صغيرة وثنائيات، ويجمع الأسئلة كتابة",
    "يترجم السلايدات للغة المحلية ومش يغيّر حاجة تانية"
  ],
  answer: 2,
  why: [
    "التقديم المتطابق بيتجاهل طريقة مشاركة المجموعة دي فعليًا وبيطلع تعلّم أقل.",
    "الدفع ناحية شكل المجموعة بتتجنبه بيرفع الانزعاج وبيزوّد الصمت بدل ما يبني المهارة.",
    "تكييف الطريقة مع نمط تواصل المجموعة بيحافظ على نفس الأهداف وبيخلي المشاركة ممكنة.",
    "اللغة بعد واحد بس؛ نمط المشاركة هو اللي مقيّد الجلسة."
  ],
  ref: "1.4.3 معرفة أساليب وتقنيات تعزيز الوعي الثقافي وتشجيع الحساسية الثقافية وتوسيع وجهات النظر.", page: null, src: "sample"
},

/* ---------------- 2.1.C learning theories ---------------- */
{
  id: "s-2.1-01-en", pair: "s-2.1-01", lang: "en", domain: "professional", cap: "2.1", stmt: "2.1.1", keys: ["stimulus-response", "reinforcement", "practice to criterion"], concept: "Behaviourism shapes behaviour through practice and reinforcement; the other theories explain how people think and build meaning.",
  stem: "A design lets learners attempt a task, receive immediate feedback, and repeat until the behaviour is consistent. Which learning theory does this design most reflect?",
  options: ["Behaviourism", "Cognitivism", "Constructivism", "Humanism"],
  answer: 0,
  why: [
    "Practice, feedback and reinforcement until the response is consistent is the behaviourist stimulus-response loop.",
    "Cognitivism focuses on how information is processed, stored and organised in memory, not on shaping a response.",
    "Constructivism has learners build meaning from experience and prior knowledge; it is not built on repetition to a criterion.",
    "Humanism centres on the whole person, self-direction and growth rather than shaping behaviour."
  ],
  ref: "2.1.1 Knowledge of the foundational learning theories of behaviorism, cognitivism, and constructivism.", page: null, src: "sample"
},
{
  id: "s-2.1-01-ar", pair: "s-2.1-01", lang: "ar", domain: "professional", cap: "2.1", stmt: "2.1.1", keys: ["مثير واستجابة", "التعزيز", "التدريب حتى الإتقان"], concept: "المذهب السلوكي بيشكّل السلوك بالتدريب والتعزيز، والنظريات التانية بتفسّر إزاي الناس بتفكر وتبني المعنى.",
  stem: "تصميم بيخلي المتعلم يحاول مهمة، يستقبل تغذية راجعة فورية، ويكرر لحد ما السلوك يبقى ثابت. التصميم ده بيعكس أنهي نظرية تعلّم أكتر؟",
  options: ["المذهب السلوكي", "المذهب المعرفي", "المذهب البنائي", "المذهب الإنساني"],
  answer: 0,
  why: [
    "التدريب والتغذية الراجعة والتعزيز لحد ثبات الاستجابة هو حلقة المثير والاستجابة السلوكية.",
    "المذهب المعرفي بيركز على إزاي المعلومة بتتعالج وتتخزن وتتنظم في الذاكرة، مش على تشكيل استجابة.",
    "المذهب البنائي بيخلي المتعلم يبني المعنى من الخبرة والمعرفة السابقة، ومش مبني على التكرار لحد معيار.",
    "المذهب الإنساني بيركز على الشخص ككل وعلى التوجيه الذاتي والنمو، مش على تشكيل السلوك."
  ],
  ref: "2.1.1 معرفة نظريات التعلّم الأساسية: السلوكية والمعرفية والبنائية.", page: null, src: "sample"
},

/* ---------------- 2.2.G ADDIE vs SAM ---------------- */
{
  id: "s-2.2-01-en", pair: "s-2.2-01", lang: "en", domain: "professional", cap: "2.2", stmt: "2.2.13", keys: ["rapid prototyping", "successive approximation", "unclear requirements"], concept: "When the client cannot describe the end product, short prototype-and-review cycles find the answer faster than a long plan.",
  stem: "A client cannot describe the finished product and expects to react to early drafts. Which design approach fits best?",
  options: [
    "Complete a full analysis phase and sign off a detailed design before anything is shown",
    "Successive approximation: build rapid prototypes, review them in short cycles, and refine as you go",
    "A single plan with one sign-off at the very end of the build",
    "Build the whole course, then collect feedback after the pilot delivery"
  ],
  answer: 1,
  why: [
    "A full upfront design assumes requirements can be specified in advance, which this client cannot do.",
    "SAM is built for exactly this: prototype, review, refine, so the design converges as the client sees it.",
    "One late sign-off maximises the cost of every misunderstanding.",
    "Building everything before feedback is the most expensive way to discover a mismatch."
  ],
  ref: "2.2.13 Knowledge of how design thinking and rapid prototyping can be applied to the development of learning and talent development solutions.", page: null, src: "sample"
},
{
  id: "s-2.2-01-ar", pair: "s-2.2-01", lang: "ar", domain: "professional", cap: "2.2", stmt: "2.2.13", keys: ["نموذج أولي سريع", "التقريب المتتابع", "متطلبات غير واضحة"], concept: "لما العميل مش قادر يوصف المنتج النهائي، دورات قصيرة من نموذج أولي ومراجعة بتوصل للحل أسرع من خطة طويلة.",
  stem: "عميل مش قادر يوصف المنتج النهائي وبيتوقع يتفاعل مع نسخ أولية. أنهي منهج تصميم يناسبه أكتر؟",
  options: [
    "يكمّل مرحلة تحليل كاملة ويعتمد تصميم تفصيلي قبل ما يترى أي حاجة",
    "التقريب المتتابع (SAM): يبني نماذج أولية سريعة، يراجعها في دورات قصيرة، ويحسّن مع كل دورة",
    "خطة واحدة باعتماد واحد في آخر التنفيذ",
    "يبني الكورس كله، وبعدين يجمع التغذية الراجعة بعد التجربة"
  ],
  answer: 1,
  why: [
    "التصميم الكامل من الأول بيفترض إن المتطلبات تقدر تتحدد مقدمًا، والعميل ده مش قادر يعمل كده.",
    "SAM معمول بالظبط للحالة دي: نموذج أولي، مراجعة، تحسين، لحد ما التصميم يستقر مع رؤية العميل.",
    "اعتماد واحد متأخر بيضاعف تكلفة أي سوء فهم.",
    "بناء كل حاجة قبل التغذية الراجعة أغلى طريقة لاكتشاف عدم التطابق."
  ],
  ref: "2.2.13 معرفة كيفية تطبيق التفكير التصميمي والنماذج الأولية السريعة في تطوير حلول التعلّم وتطوير المواهب.", page: null, src: "sample"
},

/* ---------------- 2.2.E objectives ---------------- */
{
  id: "s-2.2-02-en", pair: "s-2.2-02", lang: "en", domain: "professional", cap: "2.2", stmt: "2.2.3", keys: ["observable action", "condition", "measurable criterion"], concept: "An objective is measurable when it names an action you can see and a result you can count.",
  stem: "Which learning objective is written so that achievement can be observed and measured?",
  options: [
    "\"Understand the performance management cycle\"",
    "\"Appreciate why feedback matters\"",
    "\"Given a completed appraisal form, identify the three errors that would make it non-compliant\"",
    "\"Be familiar with the appraisal policy\""
  ],
  answer: 2,
  why: [
    "\"Understand\" names an internal state; two people can disagree about whether it was reached.",
    "\"Appreciate\" cannot be observed or scored.",
    "It states the condition (a completed form) and an observable action with a countable result (identify the three errors).",
    "\"Be familiar\" describes a feeling of recognition, not a performance you can measure."
  ],
  ref: "2.2.3 Knowledge of methods and techniques for defining learning and behavioral outcome statements.", page: null, src: "sample"
},
{
  id: "s-2.2-02-ar", pair: "s-2.2-02", lang: "ar", domain: "professional", cap: "2.2", stmt: "2.2.3", keys: ["فعل قابل للملاحظة", "الشرط", "معيار قابل للقياس"], concept: "الهدف قابل للقياس لما يسمّي فعل تقدر تشوفه ونتيجة تقدر تعدّها.",
  stem: "أنهي هدف تعلّمي مكتوب بشكل يخلي تحقيقه قابل للملاحظة والقياس؟",
  options: [
    "\"يفهم دورة إدارة الأداء\"",
    "\"يقدّر أهمية التغذية الراجعة\"",
    "\"بمعطى نموذج تقييم مكتمل، يحدد الأخطاء التلاتة اللي تخليه غير مطابق\"",
    "\"يكون على دراية بسياسة التقييم\""
  ],
  answer: 2,
  why: [
    "\"يفهم\" بيسمّي حالة داخلية، واتنين ممكن يختلفوا لو اتوصلت ولا لأ.",
    "\"يقدّر\" مش قابل للملاحظة ولا للتصحيح.",
    "بيحدد الشرط (نموذج مكتمل) وفعل قابل للملاحظة بنتيجة قابلة للعد (تحديد الأخطاء التلاتة).",
    "\"على دراية\" بيوصف إحساس بالمعرفة مش أداء تقدر تقيسه."
  ],
  ref: "2.2.3 معرفة أساليب وتقنيات صياغة نواتج التعلّم والسلوك.", page: null, src: "sample"
},

/* ---------------- 2.2.B methods ---------------- */
{
  id: "s-2.2-03-en", pair: "s-2.2-03", lang: "en", domain: "professional", cap: "2.2", stmt: "2.2.10", keys: ["deliberate practice", "role play", "rubric feedback"], concept: "Skills are built by practising them under realistic pressure with feedback, not by hearing about them.",
  stem: "Supervisors need to be able to run a difficult performance conversation without escalating it. Which method is most likely to build that skill?",
  options: [
    "A lecture on the organisation's conversation model",
    "Structured role play with feedback against a short rubric",
    "A written quiz on the steps of the model",
    "A reading list sent a week before the session"
  ],
  answer: 1,
  why: [
    "A lecture can explain the model but gives no practice in using it under pressure.",
    "Role play with rubric-based feedback is deliberate practice of the skill in conditions close to the real conversation.",
    "A quiz tests recall of the steps, not the ability to hold the conversation.",
    "Reading builds familiarity with the model and no fluency in performing it."
  ],
  ref: "2.2.10 Knowledge of types and applications of instructional methods and techniques.", page: null, src: "sample"
},
{
  id: "s-2.2-03-ar", pair: "s-2.2-03", lang: "ar", domain: "professional", cap: "2.2", stmt: "2.2.10", keys: ["تدريب مقصود", "تمثيل الأدوار", "تغذية راجعة بمعايير"], concept: "المهارات بتتبني بالتدريب عليها تحت ضغط واقعي مع تغذية راجعة، مش بالكلام عنها.",
  stem: "المشرفين محتاجين يقدروا يديروا محادثة أداء صعبة من غير ما تتصعّد. أنهي طريقة أقرب لبناء المهارة دي؟",
  options: [
    "محاضرة عن نموذج المحادثة المعتمد في المنظمة",
    "تمثيل أدوار منظم مع تغذية راجعة على أساس معايير قصيرة",
    "اختبار كتابي على خطوات النموذج",
    "قائمة قراءة تتبعت قبل الجلسة بأسبوع"
  ],
  answer: 1,
  why: [
    "المحاضرة تقدر تشرح النموذج لكنها مش بتدي تدريب على استخدامه تحت ضغط.",
    "تمثيل الأدوار مع تغذية راجعة بمعايير هو تدريب مقصود على المهارة في ظروف قريبة من المحادثة الحقيقية.",
    "الاختبار بيقيس تذكّر الخطوات مش القدرة على إدارة المحادثة.",
    "القراءة بتبني معرفة بالنموذج مش طلاقة في أدائه."
  ],
  ref: "2.2.10 معرفة أنواع وتطبيقات طرق وتقنيات التدريس.", page: null, src: "sample"
},

/* ---------------- 2.3.A facilitation ---------------- */
{
  id: "s-2.3-01-en", pair: "s-2.3-01", lang: "en", domain: "professional", cap: "2.3", stmt: "2.3.3", keys: ["acknowledge and bridge", "group energy", "virtual facilitation"], concept: "A facilitator works with the energy in the room instead of against it.",
  stem: "In a virtual session, responses dry up and several participants start discussing an unrelated project in the chat. What is the most effective move?",
  options: [
    "Remind everyone of the ground rules agreed at the start",
    "Pause, acknowledge the project they raised, and ask how it connects to the decision this session is asking them to make",
    "Speed up to get through the remaining content on time",
    "Mute the chat and continue with the presentation"
  ],
  answer: 1,
  why: [
    "A rules reminder addresses the behaviour and not the cause, and often sounds like a reprimand.",
    "Acknowledging the topic and bridging it back to the session's decision uses the energy in the room instead of fighting it.",
    "Rushing covers content while losing the group, which is the outcome the session exists to avoid.",
    "Muting removes the only signal that the group has disengaged."
  ],
  ref: "2.3.3 Knowledge of facilitation methods and techniques.", page: null, src: "sample"
},
{
  id: "s-2.3-01-ar", pair: "s-2.3-01", lang: "ar", domain: "professional", cap: "2.3", stmt: "2.3.3", keys: ["الاعتراف والربط", "طاقة المجموعة", "التيسير الافتراضي"], concept: "الميسّر بيشتغل مع طاقة القاعة مش ضدها.",
  stem: "في جلسة أونلاين، الردود وقفت وكذا مشارك بدأوا يتكلموا في الشات عن مشروع تاني خالص. أكتر تصرف فعّال إيه؟",
  options: [
    "يفكّر الكل بقواعد الجلسة اللي اتُفق عليها في الأول",
    "يوقف شوية، يعترف بالمشروع اللي فتحوه، ويسأل إزاي يتصل بالقرار اللي الجلسة بتطلب منهم ياخدوه",
    "يسرّع علشان يخلّص المحتوى الباقي في الوقت",
    "يقفل الشات ويكمّل العرض"
  ],
  answer: 1,
  why: [
    "التذكير بالقواعد بيتعامل مع السلوك مش السبب، وغالبًا بيتفهم كلومة عتاب.",
    "الاعتراف بالموضوع وربطه بقرار الجلسة بيستخدم طاقة القاعة بدل ما يحاربها.",
    "الاستعجال بيغطي المحتوى وبيخسر المجموعة، وده عكس اللي الجلسة موجودة علشانه.",
    "قفل الشات بيشيل الإشارة الوحيدة إن المجموعة فصلت."
  ],
  ref: "2.3.3 معرفة أساليب وتقنيات التيسير.", page: null, src: "sample"
},

/* ---------------- 2.4.B technology ---------------- */
{
  id: "s-2.4-01-en", pair: "s-2.4-01", lang: "en", domain: "professional", cap: "2.4", stmt: "2.4.6", keys: ["authoring tool", "LMS", "completion tracking"], concept: "Each tool has a job: authoring tools make content, an LMS delivers it and records who finished.",
  stem: "A team must build a branching interactive scenario, then assign it to 500 learners and track who completes it. Which pairing fits the two jobs?",
  options: [
    "An authoring tool to build the scenario, and an LMS to assign it and track completion",
    "An LMS to build the scenario, and a spreadsheet to track completion",
    "A web-conferencing tool for both jobs",
    "A survey tool to build the scenario, and an authoring tool to track completion"
  ],
  answer: 0,
  why: [
    "Authoring tools are built for interactive content, and an LMS handles enrolment, delivery and completion data.",
    "An LMS manages and tracks learning; it is not where a branching scenario is authored.",
    "Web conferencing delivers live sessions; it neither authors a scenario nor tracks completion.",
    "Survey tools collect responses; they do not build branching interactions or hold learner records."
  ],
  ref: "2.4.6 Knowledge of existing learning technologies and support systems.", page: null, src: "sample"
},
{
  id: "s-2.4-01-ar", pair: "s-2.4-01", lang: "ar", domain: "professional", cap: "2.4", stmt: "2.4.6", keys: ["أداة تأليف", "نظام إدارة التعلّم", "متابعة الإكمال"], concept: "كل أداة ليها شغلة: أدوات التأليف بتعمل المحتوى، ونظام إدارة التعلّم بيوصّله وبيسجّل مين خلّص.",
  stem: "فريق محتاج يبني سيناريو تفاعلي متفرّع، وبعدين يوزّعه على ٥٠٠ متعلم ويتابع مين خلّص. أنهي ثنائي يناسب المهمتين؟",
  options: [
    "أداة تأليف لبناء السيناريو، ونظام إدارة تعلّم (LMS) لتوزيعه ومتابعة الإكمال",
    "نظام LMS لبناء السيناريو، وجدول بيانات لمتابعة الإكمال",
    "أداة اجتماعات أونلاين للمهمتين",
    "أداة استبيانات لبناء السيناريو، وأداة تأليف لمتابعة الإكمال"
  ],
  answer: 0,
  why: [
    "أدوات التأليف معمولة للمحتوى التفاعلي، ونظام LMS بيتولى التسجيل والتسليم وبيانات الإكمال.",
    "نظام LMS بيدير التعلّم ويتابعه، لكنه مش مكان تأليف سيناريو متفرّع.",
    "أدوات الاجتماعات بتقدّم جلسات مباشرة، ومش بتؤلّف سيناريو ولا بتتابع إكمال.",
    "أدوات الاستبيان بتجمع ردود، ومش بتبني تفاعلات متفرّعة ولا بتحفظ سجلات المتعلمين."
  ],
  ref: "2.4.6 معرفة تقنيات التعلّم وأنظمة الدعم القائمة.", page: null, src: "sample"
}
);

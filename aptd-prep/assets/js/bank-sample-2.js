/* ==========================================================================
   APTD Prep — built-in sample bank, part 2
   Professional capabilities (6 items) + Organizational capabilities (7 items).
   ========================================================================== */
window.SAMPLE_BANK = window.SAMPLE_BANK || [];

window.SAMPLE_BANK.push(

/* ---------------- 2.1.A cognitive load ---------------- */
{
  id: "s-2.1-02-en", pair: "s-2.1-02", lang: "en", domain: "professional", cap: "2.1", stmt: "2.1.2", keys: ["working memory", "chunking", "cognitive load"], concept: "Working memory holds only a few things at once, so long content has to be broken into pieces with practice between them.",
  stem: "New hires must learn a 40-step system procedure. Retention is poor after one long uninterrupted demonstration. What is the most likely explanation?",
  options: [
    "The learners are not motivated by the topic",
    "The demonstration exceeds working-memory capacity, so it needs chunking and practice in parts",
    "The trainer's presentation style is not engaging enough",
    "The procedure is too simple to need training"
  ],
  answer: 1,
  why: [
    "Motivation does not explain why recall fails specifically on a long, dense demonstration.",
    "Forty steps delivered in one pass overload working memory; chunking with practice in between manages the load.",
    "Style affects attention, but the failure follows the structure and length of the content.",
    "It contradicts the reported difficulty: the procedure is hard, not too simple."
  ],
  ref: "2.1.2 Knowledge of the principles and applications of cognitive science for learning.", page: null, src: "sample"
},
{
  id: "s-2.1-02-ar", pair: "s-2.1-02", lang: "ar", domain: "professional", cap: "2.1", stmt: "2.1.2", keys: ["الذاكرة العاملة", "التقسيم لكتل", "الحمل المعرفي"], concept: "الذاكرة العاملة بتشيل حاجات قليلة في نفس الوقت، فالمحتوى الطويل لازم يتقسّم مع تدريب بين الأجزاء.",
  stem: "موظفين جدد لازم يتعلموا إجراء نظام من ٤٠ خطوة. الاستيعاب ضعيف بعد عرض واحد طويل من غير توقف. التفسير الأقرب إيه؟",
  options: [
    "المتعلمين مش متحمسين للموضوع",
    "العرض بيتجاوز سعة الذاكرة العاملة، فمحتاج تقسيم لكتل وتدريب على أجزاء",
    "أسلوب تقديم المدرّب مش جاذب كفاية",
    "الإجراء بسيط أكتر من إنه يحتاج تدريب"
  ],
  answer: 1,
  why: [
    "الحماس مش بيفسّر فشل التذكر تحديدًا بعد عرض طويل ومكثف.",
    "٤٠ خطوة في مرة واحدة بتحمّل الذاكرة العاملة أكتر من طاقتها؛ التقسيم مع تدريب بين الكتل بيدير الحمل.",
    "الأسلوب بيأثر على الانتباه، لكن الفشل تابع لبنية المحتوى وطوله.",
    "ده بيتناقض مع الصعوبة المذكورة: الإجراء صعب مش بسيط."
  ],
  ref: "2.1.2 معرفة مبادئ علم الإدراك وتطبيقاته في التعلّم.", page: null, src: "sample"
},

/* ---------------- 2.2.A modalities ---------------- */
{
  id: "s-2.2-04-en", pair: "s-2.2-04", lang: "en", domain: "professional", cap: "2.2", stmt: "2.2.7", keys: ["self-paced", "scale", "completion evidence"], concept: "Pick the delivery method from the reach, the time and the evidence you need, not from habit.",
  stem: "A workforce of 2,000 people across six time zones needs a new compliance programme within eight weeks, with proof that everyone completed it. Which modality fits best?",
  options: [
    "Instructor-led classroom sessions repeated in every location",
    "Self-paced online modules with a short knowledge check and completion tracking",
    "A single live webinar for the whole population",
    "Printed manuals distributed to each site"
  ],
  answer: 1,
  why: [
    "Classroom delivery cannot reach 2,000 people across six time zones in eight weeks, and it produces no automatic completion record.",
    "Self-paced online delivery scales to everyone, and the knowledge check gives both evidence of completion and a record.",
    "One webinar cannot be attended live across six time zones and does not confirm that anyone learned.",
    "Printing distributes content but gives no completion evidence and no consistency of message."
  ],
  ref: "2.2.7 Knowledge of instructional modalities.", page: null, src: "sample"
},
{
  id: "s-2.2-04-ar", pair: "s-2.2-04", lang: "ar", domain: "professional", cap: "2.2", stmt: "2.2.7", keys: ["ذاتي التقدم", "التوسّع", "دليل الإكمال"], concept: "اختار وسيلة التقديم على أساس الانتشار والوقت والدليل اللي محتاجه، مش على أساس التعوّد.",
  stem: "٢٠٠٠ موظف في ست مناطق زمنية محتاجين برنامج التزام جديد خلال تمن أسابيع، مع إثبات إن الكل خلّص. أنهي وسيلة أنسب؟",
  options: [
    "جلسات تدريب مباشرة تتكرر في كل موقع",
    "وحدات أونلاين ذاتية التقدم مع اختبار معرفة قصير ومتابعة للإكمال",
    "ويبينار واحد مباشر للجميع",
    "أدلة مطبوعة تتوزع على كل موقع"
  ],
  answer: 1,
  why: [
    "التدريب المباشر مش هيوصل لـ٢٠٠٠ شخص في ست مناطق زمنية خلال تمن أسابيع، ومش بيدي سجل إكمال تلقائي.",
    "التعلّم الذاتي أونلاين بيتوسّع للجميع، واختبار المعرفة بيدي دليل إكمال وسجل في نفس الوقت.",
    "ويبينار واحد مش هيتحضر مباشر عبر ست مناطق زمنية ومش بيتأكد إن حد تعلّم.",
    "الطباعة بتوزّع المحتوى لكن من غير دليل إكمال ومن غير توحيد للرسالة."
  ],
  ref: "2.2.7 معرفة وسائل التدريس.", page: null, src: "sample"
},

/* ---------------- 2.5.A knowledge management ---------------- */
{
  id: "s-2.5-01-en", pair: "s-2.5-01", lang: "en", domain: "professional", cap: "2.5", stmt: "2.5.4", keys: ["communities of practice", "knowledge sharing", "facilitator"], concept: "Knowledge stays alive when people keep using it together, not when it is filed away.",
  stem: "After a successful training programme, the practices it taught fade within three months. Which action is most likely to keep the knowledge alive across the organisation?",
  options: [
    "Add a refresher course to the annual training calendar",
    "Set up practitioner communities with a shared space, a regular cadence and named facilitators",
    "Send the full slide deck to everyone who attended",
    "Ask participants to train a colleague when they return to work"
  ],
  answer: 1,
  why: [
    "A once-a-year refresher does not support application in the weeks where the knowledge is lost.",
    "Communities of practice keep the knowledge in use: people ask, answer and share, which is what makes it stick and spread.",
    "Sharing the deck makes the content available but gives nobody a reason or a way to apply it.",
    "Asking people to train others with no structure or support usually produces one informal session and then stops."
  ],
  ref: "2.5.4 Knowledge of methods and techniques for disseminating and/or sharing knowledge across individuals, groups, and organizations.", page: null, src: "sample"
},
{
  id: "s-2.5-01-ar", pair: "s-2.5-01", lang: "ar", domain: "professional", cap: "2.5", stmt: "2.5.4", keys: ["مجتمعات الممارسة", "مشاركة المعرفة", "ميسّر"], concept: "المعرفة بتفضل حية لما الناس تفضل تستخدمها مع بعض، مش لما تتخزن وخلاص.",
  stem: "بعد برنامج تدريبي ناجح، الممارسات اللي اتعلّمها بتتلاشى في خلال تلات شهور. أنهي إجراء أقرب لإبقاء المعرفة حية في المنظمة؟",
  options: [
    "يضيف كورس تنشيطي في خطة التدريب السنوية",
    "يعمل مجتمعات ممارسة بمساحة مشتركة ومواعيد منتظمة وميسّرين محددين",
    "يبعت العرض الكامل لكل اللي حضروا",
    "يطلب من المشاركين يدرّبوا زميل لما يرجعوا الشغل"
  ],
  answer: 1,
  why: [
    "تنشيط مرة في السنة مش بيدعم التطبيق في الأسابيع اللي المعرفة بتضيع فيها.",
    "مجتمعات الممارسة بتخلي المعرفة مستخدمة: الناس بتسأل وبتجاوب وبتشارك، وده اللي بيخليها تثبت وتنتشر.",
    "مشاركة العرض بتخلي المحتوى متاح لكن مش بتدي حد سبب ولا طريقة للتطبيق.",
    "طلب تدريب الآخرين من غير هيكل ولا دعم غالبًا بينتج جلسة غير رسمية واحدة وبعدين بيقف."
  ],
  ref: "2.5.4 معرفة أساليب وتقنيات نشر ومشاركة المعرفة بين الأفراد والجماعات والمنظمات.", page: null, src: "sample"
},

/* ---------------- 2.6.A mentoring ---------------- */
{
  id: "s-2.6-01-en", pair: "s-2.6-01", lang: "en", domain: "professional", cap: "2.6", stmt: "2.6.7", keys: ["mentoring", "two-way experience", "coaching"], concept: "Mentoring is a two-way exchange of experience; coaching is a shorter, goal-focused conversation.",
  stem: "A company wants people in its leadership programme to learn from experienced people inside and outside the organisation, and to share their own experience in return. Which term best describes the programme being built?",
  options: ["Coaching", "Mentoring", "Job rotation", "Job sharing"],
  answer: 1,
  why: [
    "Coaching is a short, goal-focused relationship aimed at a specific performance outcome, not long-term experience exchange.",
    "Mentoring pairs people with more experienced others for guidance and two-way sharing of experience, which is what is described.",
    "Job rotation moves people through roles; it is a development assignment, not a relationship.",
    "Job sharing splits one role between two people; it involves no experienced advisor."
  ],
  ref: "2.6.7 Knowledge of leadership development practices and techniques.", page: null, src: "sample"
},
{
  id: "s-2.6-01-ar", pair: "s-2.6-01", lang: "ar", domain: "professional", cap: "2.6", stmt: "2.6.7", keys: ["الإرشاد", "تبادل الخبرة", "الكوتشينج"], concept: "الإرشاد تبادل خبرة في الاتجاهين، والكوتشينج محادثة أقصر مركّزة على هدف.",
  stem: "شركة عايزة الناس في برنامج القيادة يتعلموا من أشخاص ذوي خبرة جوه المنظمة وبرّاها، ويشاركوا خبرتهم هم كمان في المقابل. أنهي وصف أدق للبرنامج؟",
  options: ["كوتشينج", "إرشاد (منتورينج)", "تناوب وظيفي", "مشاركة وظيفة"],
  answer: 1,
  why: [
    "الكوتشينج علاقة قصيرة وموجّهة لهدف أداء محدد، مش تبادل خبرة طويل المدى.",
    "الإرشاد بيوصّل الشخص بشخص أكتر خبرة للتوجيه وتبادل الخبرة في الاتجاهين، وده اللي الوصف بيقوله.",
    "التناوب الوظيفي بينقل الناس بين وظائف؛ مهمة تطوير مش علاقة.",
    "مشاركة الوظيفة بتقسم وظيفة واحدة بين شخصين، ومفيش فيها مستشار خبير."
  ],
  ref: "2.6.7 معرفة ممارسات وتقنيات تطوير القيادة.", page: null, src: "sample"
},

/* ---------------- 2.7.A coaching ---------------- */
{
  id: "s-2.7-01-en", pair: "s-2.7-01", lang: "en", domain: "professional", cap: "2.7", stmt: "2.7.2", keys: ["goal setting", "action plan", "accountability"], concept: "Coaching helps a person find their own answer and commit to it; telling them your answer does not.",
  stem: "A high performer says she wants to move into a team lead role but has no plan. Which approach best describes coaching her?",
  options: [
    "Tell her the path you took into leadership and recommend the same courses",
    "Ask what success in the role looks like for her, help her set her own goals and actions, and agree how you will both check progress",
    "Recommend her for promotion now so she learns on the job",
    "Send her the leadership competency framework and let her decide what to do with it"
  ],
  answer: 1,
  why: [
    "Telling your own path substitutes your experience for her goals and decisions.",
    "Coaching helps the person identify goals, build their own realistic action plan and stay accountable, which is exactly the gap she described.",
    "Recommending promotion before she has a plan is a decision made for her and risks setting her up to fail.",
    "A framework is a reference, not a coaching process; it leaves her exactly where she started, without a plan."
  ],
  ref: "2.7.2 Skill in helping individuals or teams identify goals, develop realistic action plans, seek development opportunities, and monitor progress and accountability.", page: null, src: "sample"
},
{
  id: "s-2.7-01-ar", pair: "s-2.7-01", lang: "ar", domain: "professional", cap: "2.7", stmt: "2.7.2", keys: ["تحديد الأهداف", "خطة عمل", "المساءلة"], concept: "الكوتشينج بيساعد الشخص يوصل لإجابته هو ويلتزم بيها، أما إنك تقوله إجابتك فمش بيعمل كده.",
  stem: "موظفة أداؤها عالي بتقول إنها عايزة تنتقل لدور قائد فريق لكن معندهاش خطة. أنهي وصف أدق لكوتشينجها؟",
  options: [
    "يحكيلها الطريق اللي هو مشاه للقيادة ويرشّحلها نفس الكورسات",
    "يسألها النجاح في الدور ده معناه إيه بالنسبالها، ويساعدها تحدد أهدافها وخطواتها، ويتفقوا إزاي يتابعوا التقدم",
    "يرشّحها للترقية دلوقتي علشان تتعلم على الشغل",
    "يبعتلها إطار الكفاءات القيادية ويسيبها تقرر تعمل إيه"
  ],
  answer: 1,
  why: [
    "حكاية طريقه الشخصي بتحل خبرته محل أهدافها وقراراتها.",
    "الكوتشينج بيساعد الشخص يحدد أهدافه ويبني خطة واقعية بنفسه ويفضل مسؤول، وده بالظبط الناقص اللي هي وصفته.",
    "الترقية قبل وجود خطة قرار بيتاخد بدالها وبيحطها في موقف فشل محتمل.",
    "الإطار مرجع مش عملية كوتشينج، وبيسيبها في نفس نقطة البداية من غير خطة."
  ],
  ref: "2.7.2 مهارة مساعدة الأفراد أو الفرق على تحديد الأهداف وبناء خطط عمل واقعية وطلب فرص التطوير ومتابعة التقدم والمساءلة.", page: null, src: "sample"
},

/* ---------------- 2.8.A evaluating impact ---------------- */
{
  id: "s-2.8-01-en", pair: "s-2.8-01", lang: "en", domain: "professional", cap: "2.8", stmt: "2.8.1", keys: ["level 3 behaviour", "on-the-job application", "observation"], concept: "Reaction, learning, behaviour and results are four different questions; satisfaction scores only answer the first.",
  stem: "A sales training programme ends with high satisfaction scores, but the sales director wants to know whether behaviour on the job changed. What should be measured?",
  options: [
    "Reaction scores from the end-of-course survey",
    "Whether participants apply the new approach in live customer conversations, observed or sampled after the course",
    "The number of people who completed the course",
    "The cost of the programme per participant"
  ],
  answer: 1,
  why: [
    "Reaction scores measure how people felt about the course, which is the level already reported.",
    "Behaviour on the job is the level that answers the director's question, and it needs observation or sampling after the course.",
    "Completion counts tell you who attended, not whether anything changed.",
    "Cost per participant is an efficiency figure and says nothing about behaviour."
  ],
  ref: "2.8.1 Knowledge of models and methods to evaluate the impact of learning and talent development solutions.", page: null, src: "sample"
},
{
  id: "s-2.8-01-ar", pair: "s-2.8-01", lang: "ar", domain: "professional", cap: "2.8", stmt: "2.8.1", keys: ["المستوى الثالث السلوك", "التطبيق في العمل", "الملاحظة"], concept: "رد الفعل والتعلّم والسلوك والنتائج أربع أسئلة مختلفة، ودرجات الرضا بجاوب على الأول بس.",
  stem: "برنامج تدريب مبيعات خلص بدرجات رضا عالية، لكن مدير المبيعات عايز يعرف إذا كان السلوك في الشغل اتغير. يتقاس إيه؟",
  options: [
    "درجات رد الفعل من استبيان آخر الكورس",
    "هل المشاركين بيطبّقوا الأسلوب الجديد في محادثات حقيقية مع العملاء، بالملاحظة أو بالعينة بعد الكورس",
    "عدد اللي خلّصوا الكورس",
    "تكلفة البرنامج لكل مشارك"
  ],
  answer: 1,
  why: [
    "درجات رد الفعل بتقيس إحساس الناس عن الكورس، وده المستوى اللي اتقاس خلاص.",
    "السلوك في الشغل هو المستوى اللي بيجاوب على سؤال المدير، ومحتاج ملاحظة أو عينة بعد الكورس.",
    "أعداد الإكمال بتقول مين حضر مش إذا كان فيه تغيير.",
    "التكلفة للفرد رقم كفاءة ومش بيقول حاجة عن السلوك."
  ],
  ref: "2.8.1 معرفة نماذج وطرق قياس أثر حلول التعلّم وتطوير المواهب.", page: null, src: "sample"
},

/* ---------------- 3.1.A business insight ---------------- */
{
  id: "s-3.1-01-en", pair: "s-3.1-01", lang: "en", domain: "organizational", cap: "3.1", stmt: "3.1.2", keys: ["external driver", "competitive position", "industry shift"], concept: "External forces reshape what the business must be good at, so they reshape what learning must deliver.",
  stem: "A talent development team is choosing the measures it will use to show its contribution to the business. Which is an external factor that should shape those measures?",
  options: [
    "The industry's move to automated service channels",
    "The CEO's personal preference for classroom training",
    "Last year's training budget",
    "The number of trainers on the team"
  ],
  answer: 0,
  why: [
    "A shift in how the industry serves customers changes the capabilities the business needs, so it should shape what TD measures.",
    "A personal preference is internal and may not reflect the market the business competes in.",
    "A past budget is an internal constraint, not an external driver of strategy.",
    "Team size is a resource fact, not a factor in the organisation's competitive position."
  ],
  ref: "3.1.2 Knowledge of business strategies and factors that influence an organization's competitive position in the industry.", page: null, src: "sample"
},
{
  id: "s-3.1-01-ar", pair: "s-3.1-01", lang: "ar", domain: "organizational", cap: "3.1", stmt: "3.1.2", keys: ["محرك خارجي", "المركز التنافسي", "تحوّل القطاع"], concept: "القوى الخارجية بتعيد تشكيل اللي لازم العمل يبقى شاطر فيه، فبتعيد تشكيل اللي التعلّم لازم يقدمه.",
  stem: "فريق تطوير المواهب بيختار المقاييس اللي هيوضّح بيها مساهمته في الأعمال. أنهي عامل خارجي لازم يشكّل المقاييس دي؟",
  options: [
    "تحوّل القطاع لقنوات خدمة آلية",
    "تفضيل الرئيس التنفيذي الشخصي للتدريب المباشر",
    "ميزانية التدريب بتاعة السنة اللي فاتت",
    "عدد المدربين في الفريق"
  ],
  answer: 0,
  why: [
    "تغيّر طريقة خدمة العملاء في القطاع بيغيّر القدرات اللي العمل محتاجها، فلازم يشكّل اللي بيتقاس.",
    "التفضيل الشخصي عامل داخلي وممكن ميعكسش السوق اللي المنظمة بتنافس فيه.",
    "الميزانية السابقة قيد داخلي مش محرك خارجي للاستراتيجية.",
    "حجم الفريق حقيقة عن الموارد مش عامل في المركز التنافسي."
  ],
  ref: "3.1.2 معرفة استراتيجيات الأعمال والعوامل التي تؤثر في المركز التنافسي للمنظمة في القطاع.", page: null, src: "sample"
},

/* ---------------- 3.2.A needs assessment ---------------- */
{
  id: "s-3.2-01-en", pair: "s-3.2-01", lang: "en", domain: "organizational", cap: "3.2", stmt: "3.2.4", keys: ["needs assessment", "performance gap", "root cause"], concept: "A request is not a need. Assessing the gap first decides whether training can close it.",
  stem: "A department head asks for \"a two-day course\" because complaints are rising. What should the TD professional do first?",
  options: [
    "Design the two-day course as requested",
    "Assess the performance gap and its causes before deciding whether training is the answer",
    "Send a survey asking staff whether they want the course",
    "Benchmark what other companies do for the same complaint"
  ],
  answer: 1,
  why: [
    "Building the requested course assumes training is the cause before the problem is understood.",
    "A needs assessment establishes the gap, its causes and whether a learning solution can close it, which is the decision at stake.",
    "Asking whether people want a course measures appetite, not the cause of the complaints.",
    "Benchmarking can inform later, but it does not tell you what is wrong here."
  ],
  ref: "3.2.4 Knowledge of needs assessment approaches and techniques.", page: null, src: "sample"
},
{
  id: "s-3.2-01-ar", pair: "s-3.2-01", lang: "ar", domain: "organizational", cap: "3.2", stmt: "3.2.4", keys: ["تقييم الاحتياج", "فجوة الأداء", "السبب الجذري"], concept: "الطلب مش احتياج. تقييم الفجوة الأول هو اللي بيحدد إذا كان التدريب يقدر يقفلها.",
  stem: "مدير إدارة بيطلب \"كورس يومين\" لأن الشكاوى بتزيد. أخصائي تطوير المواهب يعمل إيه الأول؟",
  options: [
    "يصمم كورس اليومين زي ما اتطلب",
    "يقيّم فجوة الأداء وأسبابها قبل ما يقرر إذا كان التدريب هو الحل",
    "يبعت استبيان يسأل الموظفين عايزين الكورس ولا لأ",
    "يعمل مقارنة باللي شركات تانية بتعمله لنفس الشكوى"
  ],
  answer: 1,
  why: [
    "بناء الكورس المطلوب بيفترض إن التدريب هو السبب قبل فهم المشكلة.",
    "تقييم الاحتياج بيحدد الفجوة وأسبابها وإذا كان حل تعلّمي يقدر يقفلها، وده القرار المطروح.",
    "السؤال عن الرغبة بيقيس الإقبال مش سبب الشكاوى.",
    "المقارنة بتفيد بعدين، لكن مش بتقول إيه الغلط هنا."
  ],
  ref: "3.2.4 معرفة أساليب وتقنيات تقييم الاحتياج.", page: null, src: "sample"
},

/* ---------------- 3.3.B learning culture ---------------- */
{
  id: "s-3.3-01-en", pair: "s-3.3-01", lang: "en", domain: "organizational", cap: "3.3", stmt: "3.3.7", keys: ["accountability", "performance review", "culture follows rewards"], concept: "Culture follows what the organisation measures and rewards, not what it announces.",
  stem: "Which action is most likely to have a lasting effect on whether an organisation values learning?",
  options: [
    "Running a well-received learning festival once a year",
    "Holding managers accountable for developing their people, and building that into how performance is reviewed",
    "Adding more courses to the catalogue",
    "Rewarding attendance at training with gift vouchers"
  ],
  answer: 1,
  why: [
    "A one-off event raises awareness for a week and changes nothing about what the organisation rewards.",
    "Culture follows what is measured and rewarded; making managers accountable embeds learning in how work is done.",
    "A bigger catalogue increases supply and does not by itself change demand or behaviour.",
    "Vouchers reward attendance, not application, and stop when the vouchers stop."
  ],
  ref: "3.3.7 Knowledge of strategies and techniques for building, supporting, and/or promoting an organizational culture that values talent and learning as drivers of competitive advantage.", page: null, src: "sample"
},
{
  id: "s-3.3-01-ar", pair: "s-3.3-01", lang: "ar", domain: "organizational", cap: "3.3", stmt: "3.3.7", keys: ["المساءلة", "مراجعة الأداء", "الثقافة تتبع المكافآت"], concept: "الثقافة بتمشي ورا اللي المنظمة بتقيسه وبتكافئه، مش ورا اللي بتعلنه.",
  stem: "أنهي إجراء أقرب إن يكون له أثر باقي على تقدير المنظمة للتعلّم؟",
  options: [
    "عمل مهرجان تعلّم سنوي بيتلقى استحسان",
    "مساءلة المديرين عن تطوير فريقهم، ودمج ده في طريقة مراجعة الأداء",
    "زيادة عدد الكورسات في الكتالوج",
    "مكافأة الحضور بكوبونات هدايا"
  ],
  answer: 1,
  why: [
    "حدث لمرة واحدة بيرفع الوعي أسبوع ومش بيغيّر اللي المنظمة بتكافئه.",
    "الثقافة بتمشي ورا اللي بيتقاس ويتكافئ؛ مساءلة المديرين بتدمج التعلّم في طريقة الشغل.",
    "كتالوج أكبر بيزوّد العرض ومش بيغيّر الطلب ولا السلوك لوحده.",
    "الكوبونات بتكافئ الحضور مش التطبيق، وبتقف لما الكوبونات تقف."
  ],
  ref: "3.3.7 معرفة استراتيجيات وتقنيات بناء ودعم ثقافة تنظيمية تقدّر المواهب والتعلّم كمحركين للميزة التنافسية.", page: null, src: "sample"
},

/* ---------------- 3.4.B job analysis ---------------- */
{
  id: "s-3.4-01-en", pair: "s-3.4-01", lang: "en", domain: "organizational", cap: "3.4", stmt: "3.4.13", keys: ["job analysis", "tasks and conditions", "role requirements"], concept: "Job analysis describes the work itself: tasks, conditions and what a person must be able to do.",
  stem: "An organisation is creating a new field-service role and needs to state exactly what a person in it must be able to do. Which method gives that?",
  options: [
    "A job analysis that captures the tasks, conditions and requirements of the role",
    "A survey of current employees' satisfaction",
    "An analysis of competitor job advertisements",
    "A review of the training courses already in the catalogue"
  ],
  answer: 0,
  why: [
    "Job analysis identifies the tasks, conditions and requirements, which is the definition the new role needs.",
    "A satisfaction survey describes how people feel, not what the role requires.",
    "Advertisements show how others describe similar roles; they do not establish the requirements here.",
    "The existing catalogue shows what is available to teach, not what the role demands."
  ],
  ref: "3.4.13 Knowledge of methods to identify critical requirements of tasks, jobs, and roles.", page: null, src: "sample"
},
{
  id: "s-3.4-01-ar", pair: "s-3.4-01", lang: "ar", domain: "organizational", cap: "3.4", stmt: "3.4.13", keys: ["التحليل الوظيفي", "المهام والظروف", "متطلبات الدور"], concept: "التحليل الوظيفي بيوصف الشغل نفسه: المهام والظروف واللي الشخص لازم يقدر يعمله.",
  stem: "منظمة بتعمل دور جديد لخدمة العملاء الميدانية ومحتاجة تحدد بالظبط الشخص في الدور ده لازم يقدر يعمل إيه. أنهي طريقة بتدي ده؟",
  options: [
    "تحليل وظيفي بيسجّل مهام الدور وظروفه ومتطلباته",
    "استبيان عن رضا الموظفين الحاليين",
    "تحليل إعلانات وظائف المنافسين",
    "مراجعة الكورسات الموجودة في الكتالوج"
  ],
  answer: 0,
  why: [
    "التحليل الوظيفي بيحدد المهام والظروف والمتطلبات، وده التعريف اللي الدور الجديد محتاجه.",
    "استبيان الرضا بيوصف إحساس الناس مش متطلبات الدور.",
    "الإعلانات بتوضّح إزاي غيرك بيوصف أدوار مشابهة، ومش بتثبت المتطلبات هنا.",
    "الكتالوج بيوضّح المتاح للتدريس مش اللي الدور بيطلبه."
  ],
  ref: "3.4.13 معرفة أساليب تحديد المتطلبات الحرجة للمهام والوظائف والأدوار.", page: null, src: "sample"
},

/* ---------------- 3.5.A performance improvement ---------------- */
{
  id: "s-3.5-01-en", pair: "s-3.5-01", lang: "en", domain: "organizational", cap: "3.5", stmt: "3.5.2", keys: ["electronic performance support", "job aid", "rarely used task"], concept: "When a task is rare and the need is short, support at the moment of work beats training.",
  stem: "Operators of a complex machine perform a rarely used procedure with frequent errors. The machine will be replaced within a year, and turnover in the role is high. Which solution is most likely to improve performance?",
  options: [
    "A two-day classroom course on the procedure",
    "An electronic performance support system that steps operators through the procedure at the machine",
    "A written exam to confirm who knows the procedure",
    "A quarterly refresher webinar"
  ],
  answer: 1,
  why: [
    "Classroom training decays quickly for a procedure that is rarely used, and it has to be repeated for every new hire.",
    "Support at the point of work removes the need to recall a rare procedure, survives high turnover and does not depend on the machine's long-term future.",
    "An exam identifies who is failing; it does not fix the performance.",
    "A quarterly webinar still relies on memory between sessions and costs more than a job aid for a short-lived need."
  ],
  ref: "3.5.2 Knowledge of performance analysis methods and techniques.", page: null, src: "sample"
},
{
  id: "s-3.5-01-ar", pair: "s-3.5-01", lang: "ar", domain: "organizational", cap: "3.5", stmt: "3.5.2", keys: ["دعم الأداء الإلكتروني", "مهمة مساندة", "مهمة نادرة الاستخدام"], concept: "لما المهمة نادرة والاحتياج قصير، الدعم وقت الشغل بيكسب التدريب.",
  stem: "مشغّلو ماكينة معقدة بينفذوا إجراء نادر الاستخدام بأخطاء متكررة. الماكينة هتتغير خلال سنة، ودوران الموظفين في الدور عالي. أنهي حل أقرب لتحسين الأداء؟",
  options: [
    "كورس مباشر يومين على الإجراء",
    "نظام دعم أداء إلكتروني بيمشي المشغّل خطوة بخطوة على الإجراء عند الماكينة",
    "اختبار كتابي يتأكد مين عارف الإجراء",
    "ويبينار تنشيطي كل تلات شهور"
  ],
  answer: 1,
  why: [
    "تدريب القاعة بيتلاشى بسرعة لإجراء نادر الاستخدام، ولازم يتكرر مع كل موظف جديد.",
    "الدعم عند نقطة العمل بيشيل الحاجة لتذكر إجراء نادر، وبيصمد مع دوران الموظفين، ومش معتمد على عمر الماكينة.",
    "الاختبار بيحدد مين فاشل، لكنه مش بيصلح الأداء.",
    "الويبينار الدوري لسه معتمد على الذاكرة بين الجلسات وبيتكلف أكتر من مهمة مساندة لاحتياج قصير الأجل."
  ],
  ref: "3.5.2 معرفة أساليب وتقنيات تحليل الأداء.", page: null, src: "sample"
},

/* ---------------- 3.6.A change management ---------------- */
{
  id: "s-3.6-01-en", pair: "s-3.6-01", lang: "en", domain: "organizational", cap: "3.6", stmt: "3.6.2", keys: ["self-correction", "flexibility", "change support structure"], concept: "Change rarely goes to plan, so the plan needs room to learn and correct itself.",
  stem: "What is the best reason for giving a change programme a support structure that balances a firm plan with flexibility?",
  options: [
    "It lets the team learn as it goes and correct itself quickly",
    "It allows leadership to change direction without notice",
    "It covers for delays in delivery",
    "It keeps the approach predictable for everyone"
  ],
  answer: 0,
  why: [
    "A plan with room to adjust lets the team test, learn and self-correct, which is what keeps a change on course.",
    "Leadership changing direction without notice is a risk the structure is meant to absorb, not its purpose.",
    "Covering for delays is a symptom of a weak plan, not a reason to build flexibility in.",
    "Predictability alone is served by a rigid plan; flexibility exists to handle what the plan could not foresee."
  ],
  ref: "3.6.2 Knowledge of how change affects people and organizations.", page: null, src: "sample"
},
{
  id: "s-3.6-01-ar", pair: "s-3.6-01", lang: "ar", domain: "organizational", cap: "3.6", stmt: "3.6.2", keys: ["التصحيح الذاتي", "المرونة", "هيكل دعم التغيير"], concept: "التغيير نادرًا ما يمشي زي الخطة، فالخطة محتاجة مساحة تتعلم وتصحّح نفسها.",
  stem: "إيه أحسن سبب إن برنامج تغيير ياخد هيكل دعم بيوازن بين خطة ثابتة ومرونة؟",
  options: [
    "بيخلي الفريق يتعلم أثناء التنفيذ ويصحّح نفسه بسرعة",
    "بيسمح للقيادة تغيّر الاتجاه من غير إشعار",
    "بيغطي على التأخير في التسليم",
    "بيخلي النهج متوقع للجميع"
  ],
  answer: 0,
  why: [
    "الخطة اللي فيها مساحة للتعديل بتخلي الفريق يجرّب ويتعلم ويصحّح، وده اللي بيحافظ على مسار التغيير.",
    "تغيير القيادة للاتجاه من غير إشعار خطر المفروض الهيكل يمتصه، مش هدفه.",
    "تغطية التأخير عرض لخطة ضعيفة مش سبب لبناء مرونة.",
    "التوقع لوحده بتوفره الخطة الجامدة؛ المرونة موجودة للتعامل مع اللي الخطة مقدرتش تتوقعه."
  ],
  ref: "3.6.2 معرفة كيف يؤثر التغيير في الأفراد والمنظمات.", page: null, src: "sample"
},

/* ---------------- 3.7.A data visualisation ---------------- */
{
  id: "s-3.7-01-en", pair: "s-3.7-01", lang: "en", domain: "organizational", cap: "3.7", stmt: "3.7.5", keys: ["100% stacked column", "share over time", "chart choice"], concept: "The chart should match the question: shares over time need a stacked view, not a pile of pie charts.",
  stem: "A TD manager must show how the share of learning hours split across three delivery modes changed over twelve months. Which chart shows that best?",
  options: [
    "A separate pie chart for each month",
    "A 100% stacked column chart with one column per month",
    "A single line showing total learning hours",
    "A table of the raw monthly numbers"
  ],
  answer: 1,
  why: [
    "Twelve pie charts make the reader compare slices across separate circles, which is hard to do accurately.",
    "A 100% stacked column shows the share of each mode and how it moved month by month in one view.",
    "A total line hides the split across modes, which is the question being asked.",
    "A raw table gives the numbers but makes the reader do the comparison in their head."
  ],
  ref: "3.7.5 Knowledge of data visualization, including principles, methods, types, and applications.", page: null, src: "sample"
},
{
  id: "s-3.7-01-ar", pair: "s-3.7-01", lang: "ar", domain: "organizational", cap: "3.7", stmt: "3.7.5", keys: ["أعمدة مكدّسة ١٠٠٪", "النسبة عبر الزمن", "اختيار الرسم"], concept: "الرسم لازم يطابق السؤال: النسب عبر الزمن محتاجة رسم مكدّس، مش كومة رسومات دائرية.",
  stem: "مدير تطوير مواهب محتاج يوضّح إزاي نسبة ساعات التعلّم اتوزعت على تلات وسائل تغيّرت خلال ١٢ شهر. أنهي رسم بياني يوضّح ده أحسن؟",
  options: [
    "رسم دائري منفصل لكل شهر",
    "أعمدة مكدّسة بنسبة ١٠٠٪ بعمود لكل شهر",
    "خط واحد لإجمالي ساعات التعلّم",
    "جدول بالأرقام الشهرية الخام"
  ],
  answer: 1,
  why: [
    "١٢ رسم دائري بيخلي القارئ يقارن أجزاء في دوائر منفصلة، وده صعب يتعمل بدقة.",
    "الأعمدة المكدّسة ١٠٠٪ بتوضّح نسبة كل وسيلة وإزاي اتحركت شهر بشهر في نظرة واحدة.",
    "خط الإجمالي بيخفي التوزيع على الوسائل، وهو السؤال المطروح.",
    "الجدول الخام بيدي الأرقام لكن بيحمّل القارئ المقارنة في دماغه."
  ],
  ref: "3.7.5 معرفة تصوّر البيانات: المبادئ والأساليب والأنواع والتطبيقات.", page: null, src: "sample"
}
);

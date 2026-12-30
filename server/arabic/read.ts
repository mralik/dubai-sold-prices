// Reads a question written in Arabic.
//
// It turns the words into the English ones the question reader already knows, so
// both languages go through the same plan, checks and refusals. It isn't a
// translator: it only knows the words below and the place names. A word it
// doesn't know stays in Arabic, so the reader reports it instead of dropping it.

import { hasArabic, matchKey, plainLetters, westernDigits, withoutThe } from "./letters";
import { PLACE_KEYS } from "./names";

/** English words -> the Arabic ways to say them, separated by "|". Spelling variants are handled by matchKey. */
const VOCABULARY: Record<string, string> = {
  // Homes
  "apartments": "شقة|شقق|شقه سكنية|شقق سكنية|شقتين", "villas": "فيلا|فلل|فيلات|فله|فلة", "townhouses": "تاون هاوس|تاونهاوس|تاون هاوسز|منازل تاون هاوس|منزل تاون هاوس|تاون هاوسات",
  "studio": "استوديو|ستوديو|استديو|استوديوهات|ستوديوهات", "studio apartments": "شقة استوديو|شقق استوديو|شقق استديو|شقق ستوديو", "penthouses": "بنتهاوس|بنت هاوس|بنتهاوسات", "duplex": "دوبلكس|دوبلكسات",
  "homes": "منزل|منازل|بيت|بيوت|مسكن|مساكن|سكن|عقار سكني|عقارات سكنية|وحدات سكنية|وحدة سكنية|وحدات|وحدة", "properties": "عقار|عقارات|عقارية|عقاري|سوق العقارات|سوق العقاري|سوق",
  "hotel apartments": "شقق فندقية|شقة فندقية", "offices": "مكتب|مكاتب", "shops": "محل|محلات|متجر|متاجر", "land": "أرض|أراضي|قطعة أرض", "warehouses": "مستودع|مستودعات", "commercial": "تجاري|تجارية",
  // Bedrooms
  "1 bed": "غرفة|غرفة نوم|غرفة واحدة|غرفة نوم واحدة|غرفة وصالة|غرفة نوم وصالة|غرفة واحدة وصالة|غرفة وحدة|غرفة نوم وحدة",
  "2 bed": "غرفتين|غرفتان|غرفتي نوم|غرفتين نوم|غرفتا نوم|غرفتين وصالة|غرفتي نوم وصالة|غرفتان وصالة", "bed": "غرف|غرف نوم|غرف وصالة|غرف نوم وصالة|غرف أو أكثر|غرف نوم أو أكثر|غرف نوم فأكثر|غرف فأكثر",
  // Off-plan and ready
  "off-plan": "على الخارطة|على الخريطة|عالخارطة|عالخريطة|على المخطط|قيد الإنشاء|تحت الإنشاء|أوف بلان|اوفبلان|بيع على الخارطة",
  "not off-plan": "ليست على الخارطة|ليس على الخارطة|غير الخارطة|بدون الخارطة|ما عدا على الخارطة", "ready": "جاهز|جاهزة|جاهزين|ثانوي|سوق ثانوي|سوق ثانوية|إعادة بيع|معاد بيعها", "not ready": "غير جاهز|غير جاهزة|ليست جاهزة",
  // Measures
  "price": "سعر|أسعار|ثمن|أثمان|تكلفة|كلفة|تكلف|يكلف|قيمة|قيم|سعرها|أسعارها|سعره", "sale price": "سعر بيع|أسعار بيع|سعر شراء|أسعار شراء|قيمة بيع",
  "price per sq ft": "سعر قدم|سعر قدم مربع|سعر قدم مربعة|أسعار قدم مربع|أسعار قدم مربعة|سعر متر|سعر قدم المربع", "per sq ft": "للقدم|للقدم المربع|للقدم المربعة|بالقدم المربع|بالقدم المربعة|لكل قدم مربع|لكل قدم مربعة|لكل قدم",
  "how much": "كم|بكم|كام|قديش|أديش|بقديش|بكام|كم سعر|كم يبلغ|كم يكلف|كم تكلف|كم بلغ|كم كان|كم كانت", "how many": "كم عدد|عدد كم", "number of": "عدد", "volume": "حجم|حجم المبيعات|حجم التداول|حجم التداولات",
  "how many sales": "كم صفقة|كم عملية بيع|كم بيعة|كم صفقة بيع|كم مبيعة|كم عدد صفقات|كم عدد صفقات بيع|كم عدد عمليات البيع", "number of sales": "عدد صفقات|عدد مبيعات|عدد صفقات بيع|عدد عمليات البيع",
  "how many contracts": "كم عقد|كم عدد عقود", "number of contracts": "عدد عقود",
  "median": "وسيط|وسيطة|وسطي", "average": "متوسط|معدل|متوسطة|متوسطات", "typical": "معتاد|نموذجي",
  "sold": "بيعت|بيع|تباع|يباع|باع|باعت|انباعت|انباع|مباعة|مبيعة|مباع|تم بيع|تم بيعها|بيعها|تنباع|ينباع", "sales": "مبيعات|صفقة|صفقات|معاملة|معاملات|تصرفات|صفقات بيع|صفقة بيع|عمليات بيع|عملية بيع|بيوع|بيوعات", "for sale": "للبيع",
  "recorded": "مسجلة|سجلت|تسجيل|مسجل|تم تسجيلها",
  // Rents and yields
  "i have": "عندي|معي|لدي", "hi": "السلام عليكم|سلام عليكم|سلام|مرحبا|هلا|صباح الخير|مساء الخير", "can i": "أقدر|اقدر|ممكن|يمكنني|أستطيع", "rent": "أأجر|أستأجر|نستأجر|استأجر|إيجار|إيجارات|أجار|أجارات|أجرة|تأجير|استئجار|إيجارها|إيجاري|إيجارية|قيمة إيجارية|سعر إيجار|أسعار إيجار|أسعار إيجارات|بدل إيجار", "rented": "تؤجر|يؤجر|أجرت|مؤجرة|تأجرت|تستأجر", "ejari": "نظام إيجاري",
  "yearly rent": "إيجار سنوي|إيجارات سنوية|أجرة سنوية", "monthly rent": "إيجار شهري|إيجارات شهرية|أجرة شهرية",
  "contracts": "عقد|عقود|اتفاقيات", "rent contracts": "عقود إيجار|عقد إيجار|عقود إيجارات", "new contracts": "عقود جديدة|عقد جديد", "new rent contracts": "عقود إيجار جديدة|عقود إيجارات جديدة", "new rents": "إيجارات جديدة|إيجار جديد",
  "renewed contracts": "عقود مجددة|عقد مجدد|عقود متجددة|تجديد عقود", "renewed rent contracts": "عقود إيجار مجددة", "renewed": "مجددة|تجديد|تجديدات|مجدد|متجددة", "new": "جديد|جديدة|جدد",
  "rental yield": "عائد|عوائد|عائد إيجاري|عوائد إيجارية|عائد إيجارات|عائد على الإيجار|عائد استثماري|عوائد استثمارية|عائد على الاستثمار|عائد الاستثمار|عائد من الإيجار|مردود|مردود إيجاري",
  "gross rental yield": "عائد إجمالي|إجمالي عائد|إجمالي عائد إيجاري|عائد إيجاري إجمالي", "net rental yield": "صافي عائد|صافي عائد إيجاري|عائد صافي|عائد إيجاري صافي|صافي العوائد",
  // Changes and comparisons
  "changed": "تغير|تغيرت|تغيرات|يتغير|تتغير|تطور|تطورت|ارتفع|ارتفعت|ارتفاع|زاد|زادت|انخفض|انخفضت|انخفاض|نزل|نزلت|هبط|هبطت|صعدت|تراجع|تراجعت", "trend": "اتجاه|اتجاهات|منحنى|حركة",
  "over time": "مع الوقت|مع مرور الوقت|على مدى الوقت|بمرور الوقت", "month by month": "شهر بشهر|شهرا بشهر|كل شهر|شهري|شهرية|بشكل شهري|حسب الشهر", "monthly": "شهريا|في الشهر|بالشهر",
  "year by year": "سنة بسنة|عام بعام|عاما بعد عام|سنة بعد سنة|كل سنة|كل عام|حسب السنة|على مر السنين|على مر السنوات|على مدى السنوات|عبر السنين|عبر السنوات", "yearly": "سنوي|سنوية|سنويا|بشكل سنوي", "a year": "في السنة|بالسنة",
  "compare": "قارن|قارني|مقارنة|مقارنة بين|قارن بين|قارني بين|فرق|فرق بين|أيهما أغلى|أيهما أرخص|أيهما أعلى|أيهما أقل|أيهما", "vs": "مقابل|ضد|مقارنة مع|مقارنة ب",
  "more expensive than": "أغلى من", "cheaper than": "أرخص من", "higher than": "أعلى من", "lower than": "أدنى من", "less than": "أقل من|دون", "more than": "أكثر من|يتجاوز|تتجاوز|يزيد عن|تزيد عن|يزيد على|تزيد على", "larger than": "أكبر من|أوسع من", "smaller than": "أصغر من", "at least": "على الأقل|لا يقل عن|لا تقل عن|كحد أدنى|بحد أدنى|ابتداء من|بدءا من", "around": "حوالي|نحو|تقريبا|بحدود|في حدود", "under": "تحت|لا يتجاوز|لا تتجاوز|بحد أقصى|بميزانية|ميزانية", "over": "فوق",
  "cheapest": "أرخص|أقل سعر|أقل سعرا", "most expensive": "أغلى|أغلى سعر", "best": "أفضل|أحسن", "highest": "أعلى", "lowest": "أدنى|أقل", "largest": "أكبر", "smallest": "أصغر", "most popular": "أكثر|أكثر مبيعا|أكثر طلبا|أكثر نشاطا|أنشط|أشهر", "by area": "حسب المنطقة|حسب المناطق|حسب منطقة|في كل منطقة|لكل منطقة", "active": "نشاطا|نشاط|مبيعا",
  "most sales": "أكثر صفقات|أكثر صفقات بيع|أكثر مبيعات|أكثر عدد صفقات|أكثر عدد مبيعات|أعلى مبيعات|أعلى عدد صفقات|أعلى عدد من صفقات|أعلى عدد مبيعات|أعلى عدد صفقات بيع|أكبر عدد صفقات|أكبر عدد من صفقات|أكبر عدد مبيعات|أكبر عدد من مبيعات|أكبر عدد صفقات بيع|أكبر عدد من صفقات بيع",
  // Dates
  "last": "آخر|ماضي|ماضية|أخير|أخيرة|سابق|سابقة|فائت|فائتة|منصرم|منصرمة", "last 12 months": "آخر سنة|آخر عام|اثني عشر شهرا الماضية", "last year": "عام ماضي|سنة ماضية|عام سابق|سنة سابقة|سنة فائتة|عام فائت|سنة اللي فاتت|سنة اللي راحت",
  "last month": "شهر ماضي|شهر سابق|شهر فائت|آخر شهر", "this year": "هذا العام|هذه السنة|عام حالي|سنة حالية|سنة هذي|هالسنة|منذ بداية العام|منذ بداية السنة", "months": "أشهر|شهور|شهرا", "month": "شهر", "2 months": "شهرين|شهران", "years": "سنوات|سنين|أعوام", "year": "سنة|عام|عاما",
  "2 years": "سنتين|عامين|سنتان|عامان", "quarter": "ربع|ربع سنة", "half": "نصف|نص", "first": "أول|أولى", "second": "ثاني|ثانية", "third": "ثالث|ثالثة", "fourth": "رابع|رابعة", "since": "منذ|منذ بداية|من بداية|من سنة|من عام",
  "until": "حتى|لغاية|لحد", "to": "إلى", "from": "من", "between": "بين|ما بين", "recently": "مؤخرا|حديثا", "now": "هالأيام|هاليومين|هالفترة|الآن|حاليا|حالي|حالية|حتى الآن|لحد الآن|اليوم",
  "january": "يناير|كانون الثاني", "february": "فبراير|شباط", "march": "مارس|آذار", "april": "أبريل|إبريل|نيسان", "may": "مايو|أيار", "june": "يونيو|حزيران", "july": "يوليو|تموز", "august": "أغسطس|آب", "september": "سبتمبر|أيلول", "october": "أكتوبر|تشرين الأول", "november": "نوفمبر|تشرين الثاني", "december": "ديسمبر|كانون الأول",
  // Numbers and units
  "1": "واحد|واحدة", "2": "اثنين|اثنان|اثنتين|ثنتين", "3": "ثلاث|ثلاثة", "4": "أربع|أربعة", "5": "خمس|خمسة", "6": "ست|ستة", "7": "سبع|سبعة", "8": "ثمان|ثماني|ثمانية", "9": "تسع|تسعة", "10": "عشر|عشرة", "11": "أحد عشر|احدى عشر", "12": "اثني عشر|اثنا عشر|اثنتي عشرة",
  "million": "مليون|ملايين", "2 million": "مليونين|مليونان", "0.5 million": "نصف مليون", "thousand": "ألف|آلاف", "aed": "درهم|دراهم|درهما", "sq ft": "قدم|قدم مربع|قدم مربعة", "sq m": "متر|متر مربع|أمتار مربعة",
  // Places
  "area": "منطقة|حي", "areas": "مناطق|أحياء", "community": "مجتمع|مجمع سكني", "project": "مشروع", "projects": "مشاريع", "tower": "برج|تاور", "towers": "أبراج|تاورز", "building": "مبنى|بناية|عمارة", "buildings": "مباني|مبان|بنايات|عمارات", "dubai": "دبي|إمارة دبي", "uae": "الإمارات|دولة الإمارات",
  // Things the data can't answer
  "forecast": "توقع|توقعات|متوقع|متوقعة|تنبؤ|تنبؤات|سوف|سترتفع|سيرتفع|ستنخفض|سينخفض|ستزيد|سيزيد|هل سترتفع|هل ستنخفض|راح ترتفع|راح تزيد|راح تنزل", "next year": "عام قادم|سنة قادمة|عام مقبل|سنة مقبلة|سنة جاية|سنة الجاية", "in the future": "مستقبل|في المستقبل|مستقبلا",
  "should i": "هل أشتري|هل يجب|هل أنصح|تنصحني|تنصحوني|أشتري|هل يستحق", "invest": "استثمار|أستثمر|استثمر|هل أستثمر|للاستثمار", "mortgage": "رهن|رهن عقاري|تمويل|تمويل عقاري", "loan": "قرض|قروض", "cash buyers": "مشترين نقدا|مشترين كاش|مشترون نقدا|شراء نقدي|شراء كاش", "cash": "كاش|نقدا|نقدي", "gift": "هبة|هبات",
  "service charges": "رسوم خدمة|رسوم خدمات|رسوم الخدمات", "fees": "رسوم|عمولة|عمولات", "maintenance fees": "رسوم صيانة", "who bought": "من اشترى|مين اشترى", "who sold": "من باع|مين باع", "who owns": "من يملك|من مالك|مين مالك|من هو مالك|من هم ملاك",
  "short term": "قصير الأجل|قصيرة الأجل|قصير المدى", "daily": "يومي|يومية|يوميا", "weekly": "أسبوعي|أسبوعية|أسبوعيا", "holiday homes": "بيوت عطلات|بيوت عطل|بيت عطلات",
  "rent index": "مؤشر إيجارات|مؤشر إيجار|مؤشر إيجاري|حاسبة إيجار|حاسبة إيجارات|مؤشر ريرا", "rera": "ريرا|مؤسسة التنظيم العقاري", "my landlord": "مالك|موجر|مؤجر|صاحب البيت|صاحب العقار|مالك العقار|مالك البيت", "allowed increase": "زيادة قانونية|زيادة مسموحة|زيادة المسموح بها|نسبة زيادة|زيادة",
  "evict": "إخلاء", "bed space": "سرير|سكن مشترك|بيد سبيس", "partition": "بارتيشن|بارتشن", "room for rent": "غرفة للإيجار|غرفة للايجار|غرف للإيجار", "labour camps": "سكن عمال|مساكن عمال",
  // Topics the data doesn't cover
  "schools": "مدرسة|مدارس", "restaurants": "مطعم|مطاعم", "weather": "طقس|جو", "metro": "مترو|محطة مترو", "traffic": "زحمة|ازدحام|مرور", "electricity": "كهرباء|كهرباء وماء|كهرباء والماء|ديوا", "bills": "فاتورة|فواتير",
  "parking": "موقف سيارة|مواقف|مواقف سيارات", "developers": "مطور|مطورين|مطور عقاري|مطورين عقاريين", "golden visa": "إقامة ذهبية|فيزا ذهبية", "residency": "إقامة", "tax": "ضريبة|ضرائب", "down payment": "دفعة أولى|دفعة مقدمة", "furniture": "أثاث|تأثيث", "hospitals": "مستشفى|مستشفيات",
  "sharjah": "شارقة", "abu dhabi": "أبوظبي|أبو ظبي", "ajman": "عجمان", "ras al khaimah": "رأس خيمة|راس خيمة", "riyadh": "رياض", "doha": "دوحة",
  // Budgets
  "where can i buy": "أين أشتري|وين أشتري|أين يمكنني شراء|وين يمكنني شراء|أين يمكنني أن أشتري|أين أستطيع شراء|أين أستطيع أن أشتري|أين أقدر أشتري|وين أقدر أشتري|وين ممكن أشتري|أين يمكن شراء|وين فيني أشتري",
  "what can i get": "ماذا يمكنني أن أشتري|ماذا يمكنني شراء|ماذا أستطيع أن أشتري|ماذا أشتري|شو أقدر أشتري|شو بقدر أشتري|شو فيني أشتري|وش أقدر أشتري|ايش أقدر أشتري", "budget": "ميزانيتي|ميزانيتنا|حدود ميزانيتي", "max": "كحد أقصى|حد أقصى|على الأكثر", "purchase": "شراء|للشراء", "or less": "أو أقل|فأقل|فما دون", "or more": "أو أكثر|فأكثر|فما فوق|وأكثر|وما فوق",
  // Asking prices
  "asking price": "سعر مطلوب|سعر معروض|سعر عرض|مطلوب|معروض|معروضة|يطلب|تطلب|طالب|طالبين|عرض", "seller": "بائع", "fair": "عادل|عادلة|مناسب|مناسبة|منطقي|منطقية|معقول|معقولة|واقعي", "good": "جيد|جيدة|ممتاز|ممتازة|كويس|كويسة|زين|زينة|لقطة|صفقة جيدة",
  "too high": "كثير|كثيرة|مبالغ|مبالغ فيه|مبالغ به|مرتفع|مرتفعة|عالي|عالية|غالي|غالية|غال", "cheap": "رخيص|رخيصة|منخفض|منخفضة", "size": "مساحة|مساحتها|مساحته",
  "tenants": "مستأجر|مستأجرين|مستأجرون", "cheques": "شيك|شيكات", "pay": "أدفع|ادفع|يدفع|ندفع|دفع", "value": "مبلغ",
  // Words that only phrase a question
  "what is": "ما|ماهو|ما هو|ما هي|ماهي|شو|وش|ايش|إيش|شنو", "what": "ماذا|أي|أية", "is": "هل|يكون|تكون", "how": "كيف|شلون", "where": "أين|وين", "which": "مين|أيهم|التي|الذي|اللي|الذين", "show": "اعرض|أظهر|أرني|وريني|اعطني|أعطني|عطني|هات|اعرضي", "want": "أريد|أبغى|ابغي|أبي|ودي|بدي|عايز|أبحث|أبحث عن|أود|معرفة|أعرف", "please": "من فضلك|لو سمحت|رجاء",
  "in": "في|ب|داخل|ضمن|خلال|فترة|خلال فترة", "about": "عن|حول", "for": "ل|لي|لكل|حق", "with": "مع|ذات|ذو", "and": "و", "or": "أو|أم|ولا", "all": "كل|جميع|كافة", "any": "أي نوع", "was": "وصل|وصلت|كان|كانت|بلغ|بلغت|تم|هو|هي|يبلغ|تبلغ", "that": "أن|أنه|هذا|هذه|ذلك|تلك|بأن", "on": "على", "data": "بيانات|معلومات|سجلات|إحصائيات|أرقام", "actual": "فعلي|فعلية|حقيقي|حقيقية|فعليا|فعلا",
  "": "نوم|صالة|وصالة|بها|فيها|منها|لها|عند|يا|قد|لقد|مربع|مربعة",
};

const phrases = new Map<string, string>(PLACE_KEYS);
// Everyday words win over a building with the same name.
for (const [english, arabic] of Object.entries(VOCABULARY)) for (const word of arabic.split("|")) phrases.set(matchKey(word), english);
const LONGEST = Math.max(...[...phrases.keys()].map((key) => key.split(" ").length));

/** Letters written together with the next word: و and, ب in, ل for, ف then, ك as. */
const PREFIXES: [letters: string, english: string][] = [["", ""], ["و", "and"], ["ب", "in"], ["لل", "for"], ["ل", "for"], ["ف", ""], ["ك", ""], ["وب", "and in"], ["ولل", "and for"], ["ول", "and for"]];

function withPrefixes(word: string): { key: string; before: string }[] {
  return PREFIXES.filter(([letters]) => word.startsWith(letters) && word.length - letters.length >= (letters ? 2 : 1))
    .map(([letters, before]) => ({ key: withoutThe(word.slice(letters.length)), before }));
}

interface Piece { english: string; start: number; end: number }

export interface ArabicReading {
  english: string;
  /** The visitor's own words for a phrase of the English question, or null. */
  original(phrase: string): string | null;
  /** The visitor's question with the words behind one English phrase replaced. */
  replace(phrase: string, replacement: string): string;
  /** The visitor's question with each place, in the order given, written as PLACE1, PLACE2. Null when one can't be found in it. */
  hidePlaces(places: string[]): string | null;
}

/** Word order that differs between the languages. Applied in order. */
const REORDER: [RegExp, string][] = [
  [/\b(\d+) 1 bed\b/g, "$1 bed"], // "3 غرفة"
  [/\bprice 1 bed\b/g, "price of 1 bed"],
  [/\b(months|years) (\d+) last\b/g, "last $2 $1"],
  [/\b(\d+) (months?|years?) last\b/g, "last $1 $2"],
  [/\blast (months|years) (\d+)\b/g, "last $2 $1"],
  [/\b(year|month|quarter) last\b/g, "last $1"],
  [/\bquarter (first|second|third|fourth)\b/g, "$1 quarter"],
  [/\bhalf (first|second)\b/g, "$1 half"],
  [/\b(quarter|half) (?:from|since|in|for) (?:year )?(?=20\d\d)/g, "$1 of "],
  [/\byear (?=20\d\d)/g, ""],
  [/\bmonth (?=(?:january|february|march|april|may|june|july|august|september|october|november|december)\b)/g, ""],
  [/\b(\d+) million and half\b/g, "$1.5 million"],
  // "من 2020" on its own means "since 2020".
  [/\bfrom (20\d\d)\b(?! (?:to|until|and)\b)/g, "since $1"],
  // "كم شقة بيعت" asks for a number, "بكم بيعت الشقق" for a price.
  [/\bhow much (?=(?:apartments|villas|townhouses|homes|properties|studio)\b.*\b(?:sold|sales)\b)/g, "how many "],
];

/** Null when the question has no Arabic in it. */
export function readArabic(question: string): ArabicReading | null {
  if (!hasArabic(question)) return null;
  // Arabic words, Arabic digits, or anything else between spaces.
  const tokens = [...question.matchAll(/[\u0621-\u065F\u0670-\u06D3]+|[\u0660-\u0669\u06F0-\u06F9٫٬]+|[^\s\u0600-\u06FF]+|،/gu)]
    .map((match) => ({ text: match[0], plain: plainLetters(match[0]), key: matchKey(match[0]), start: match.index, end: match.index + match[0].length }));
  const pieces: Piece[] = [];
  for (let i = 0; i < tokens.length;) {
    const token = tokens[i]!;
    let found: { english: string; size: number } | null = null;
    if (token.key) {
      // Longest name first. Dashes and brackets inside a name don't count as words, hence the extra room.
      for (let size = Math.min(LONGEST + 3, tokens.length - i); size > 0 && !found; size--) {
        const words = tokens.slice(i, i + size);
        if (!words.at(-1)!.key || !words.some((word) => hasArabic(word.text))) continue;
        const rest = words.slice(1).map((word) => word.key).filter(Boolean);
        for (const { key, before } of withPrefixes(hasArabic(token.text) ? token.plain : token.key)) {
          const english = phrases.get([key, ...rest].join(" "));
          if (english === undefined) continue;
          found = { english: `${before} ${english}`.trim(), size };
          break;
        }
      }
    }
    // "أقل من مليون" means one million.
    if (found && /^(?:in |for )?million$/.test(found.english) && !/\d$/.test(pieces.at(-1)?.english ?? "")) found.english = found.english.replace("million", "1 million");
    const last = tokens[i + (found?.size ?? 1) - 1]!;
    pieces.push({ english: found ? found.english : token.text === "،" ? "," : westernDigits(token.text), start: token.start, end: last.end });
    i += found?.size ?? 1;
  }
  const joined = pieces.map((piece) => piece.english).filter(Boolean).join(" ").replace(/ ,/g, ",");
  const english = REORDER.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), joined);

  const spanOf = (phrase: string, after = 0): { start: number; end: number } | null => {
    const wanted = ` ${phrase.toLowerCase().trim()} `;
    let best: { start: number; end: number; size: number } | null = null;
    for (let from = 0; from < pieces.length; from++) {
      if (pieces[from]!.start < after) continue;
      for (let to = from; to < pieces.length && (!best || to - from < best.size); to++) {
        const text = ` ${pieces.slice(from, to + 1).map((piece) => piece.english).filter(Boolean).join(" ").toLowerCase()} `;
        if (text.includes(wanted)) { best = { start: pieces[from]!.start, end: pieces[to]!.end, size: to - from }; break; }
      }
    }
    return best;
  };
  return {
    english,
    original: (phrase) => { const span = spanOf(phrase); return span && question.slice(span.start, span.end); },
    replace: (phrase, replacement) => { const span = spanOf(phrase); return span ? `${question.slice(0, span.start)}${replacement}${question.slice(span.end)}` : replacement; },
    hidePlaces: (places) => {
      let [text, end] = ["", 0];
      for (const [i, name] of places.entries()) {
        const span = spanOf(name, end);
        if (!span) return null;
        text += `${question.slice(end, span.start)}PLACE${i + 1}`;
        end = span.end;
      }
      return text + question.slice(end);
    },
  };
}

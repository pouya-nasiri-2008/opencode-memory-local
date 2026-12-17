// Multilingual concept groups and script-aware phonetic skeletons.
//
// The goal is not machine translation: it is to let a memory written in any
// supported language be found from a question in another one, locally and
// without a model call. Two mechanisms cooperate:
//
//  1. Curated concept groups (the list below) for common everyday words.
//  2. Consonant skeletons for loanwords across scripts
//     (پلاگین == plugin == плагин, دیتابیس == database, گیتهب == github).
//
// Users can extend the groups at runtime; see buildLexicon() in core.ts.

export const CONCEPT_GROUPS: string[][] = [
  // memory
  ["memory", "memories", "remember", "حافظه", "ذاكرة", "bellek", "hafıza",
    "بیرەوەری", "بیرگە", "حافظە", "bîr", "bîranîn", "հիշողություն", "μνήμη", "память",
    "memoria", "mémoire", "gedächtnis", "speicher"],
  // plugin (previously only matched via consonant skeletons)
  ["plugin", "plugins", "plug-in", "پلاگین", "плагин", "eklenti", "إضافة",
    "پێوەکراو", "plugîn", "հավելված", "πρόσθετο", "complemento", "extensión",
    "extension", "erweiterung"],
  // project
  ["project", "projects", "پروژه", "مشروع", "proje", "پرۆژە", "նախագիծ",
    "έργο", "проект", "proyecto", "projet", "projekt"],
  // install
  ["install", "installed", "installation", "نصب", "تثبيت", "kurulum",
    "yükleme", "دامەزراندن", "sazkirin", "տեղադրում", "εγκατάσταση",
    "установка", "instalación", "installation"],
  // version
  ["version", "versions", "نسخه", "إصدار", "sürüm", "وەشان", "versiyon",
    "տարբերակ", "έκδοση", "версия", "versión", "version"],
  // release / publish
  ["release", "publish", "published", "released", "انتشار", "ریلیز", "نشر",
    "yayın", "yayınlama", "بڵاوکردنەوە", "weşandin", "հրապարակում",
    "δημοσίευση", "публикация", "publicación", "publication",
    "veröffentlichung"],
  // update
  ["update", "updated", "upgrade", "به‌روزرسانی", "بروزرسانی", "آپدیت",
    "تحديث", "güncelleme", "نوێکردنەوە", "nûjenkirin", "թարմացում",
    "ενημέρωση", "обновление", "actualización", "mise à jour",
    "aktualisierung"],
  // error
  ["error", "errors", "خطا", "ارور", "خطأ", "hata", "هەڵە", "xeletî",
    "սխալ", "σφάλμα", "ошибка", "erreur", "fehler"],
  // problem
  ["problem", "issue", "issues", "مشکل", "مشكلة", "sorun", "کێشە",
    "pirsgirêk", "խնդիր", "πρόβλημα", "проблема", "problema", "problème"],
  // missing / lost (found by live use: «آیکن‌های گمشده» missed "missing icons";
  // the skeleton of گمشده matches no English word, so it needs a group)
  ["missing", "lost", "gone", "disappeared", "گمشده", "گم‌شده", "ناپدید",
    "مفقود", "ضائع", "kayıp", "անհետացած", "χαμένος",
    "потерянный", "perdido", "perdu", "verloren"],
  // settings / configuration
  ["config", "configuration", "settings", "تنظیمات", "کانفیگ", "إعدادات",
    "ayarlar", "ڕێکخستن", "mîheng", "կարգավորումներ", "ρυθμίσεις",
    "настройки", "ajustes", "configuración", "paramètres",
    "einstellungen"],
  // file
  ["file", "files", "فایل", "ملف", "dosya", "پەڕگە", "pel", "ֆայլ",
    "αρχείο", "файл", "archivo", "fichier", "datei"],
  // folder / directory
  ["folder", "directory", "پوشه", "دایرکتوری", "مجلد", "klasör", "بوخچە",
    "peldank", "պանակ", "φάκελος", "папка", "carpeta", "dossier", "ordner"],
  // user
  ["user", "users", "کاربر", "یوزر", "مستخدم", "kullanıcı", "بەکارهێنەر",
    "bikarhêner", "օգտատեր", "χρήστης", "пользователь", "usuario",
    "utilisateur", "benutzer"],
  // app / program
  ["app", "application", "program", "برنامه", "اپلیکیشن", "تطبيق", "برنامج",
    "uygulama", "بەرنامە", "bername", "ծրագիր", "εφαρμογή", "приложение",
    "программа", "aplicación", "programa", "application", "programme",
    "anwendung", "programm"],
  // tool
  ["tool", "tools", "ابزار", "أداة", "araç", "ئامراز", "amûr", "գործիք",
    "εργαλείο", "инструмент", "herramienta", "outil", "werkzeug"],
  // device
  ["device", "devices", "دستگاه", "جهاز", "cihaz", "ئامێر", "cîhaz",
    "συσκευή", "устройство", "dispositivo", "appareil", "gerät"],
  // local
  ["local", "locally", "محلی", "yerel", "محلي", "locale", "lokal"],
  // save
  ["save", "saved", "store", "stored", "ذخیره", "حفظ", "kaydet", "پاشەکەوت", "tomar", "պահել",
    "αποθήκευση", "сохранить", "guardar", "enregistrer", "speichern"],
  // search / find
  ["search", "find", "جستجو", "جست‌وجو", "جستوجو", "بحث", "arama", "گەڕان",
    "lêgerîn", "որոնում", "αναζήτηση", "поиск", "buscar", "rechercher",
    "suchen"],
  // delete / remove
  ["delete", "remove", "حذف", "پاک", "silme", "سڕینەوە", "jêbirin", "ջնջել",
    "διαγραφή", "удалить", "eliminar", "supprimer", "löschen"],
  // note
  ["note", "notes", "یادداشت", "نوت", "ملاحظة", "notlar", "تێبینی", "նշում",
    "σημείωση", "заметка", "nota", "notiz"],
  // network
  ["network", "شبکه", "شبكة", "redes", "تۆڕ", "tor", "ցանց", "δίκτυο",
    "сеть", "réseau", "netzwerk"],
  // language
  ["language", "زبان", "لغة", "diller", "ziman", "լեզու", "γλώσσα", "язык",
    "idioma", "langue", "sprache"],
  // prefer (everyday preferences were found missing by real-world testing:
  // an English "prefers short answers" missed the Persian equivalent)
  ["prefer", "prefers", "preferred", "preferring", "ترجیح", "تفضيل", "يفضل",
    "tercih", "پەسەند", "tercîh", "նախընտրում", "προτιμώ", "προτίμηση",
    "предпочитает", "предпочитаю", "prefiere", "prefiero", "preferir",
    "préfère", "préférer", "bevorzugt", "bevorzuge", "bevorzugen"],
  // short / brief / concise
  ["short", "shorter", "brief", "briefly", "concise", "concisely", "کوتاه",
    "مختصر", "قصير", "kısa", "özlü", "کورت", "kurt", "kurte", "կարճ",
    "σύντομος", "κοντός", "короткий", "краткий", "corto", "breve", "court",
    "bref", "kurz"],
  // long (kept separate from short: antonyms must not share a group)
  ["long", "longer", "longest", "بلند", "طولانی", "طويل", "uzun", "درێژ",
    "dirêj", "երկար", "μακρύς", "длинный", "largo", "lang"],
  // answer / reply
  ["answer", "answers", "answered", "answering", "response", "responses",
    "reply", "replies", "پاسخ", "جواب", "إجابة", "رد", "cevap", "yanıt",
    "وەڵام", "bersiv", "պատասխան", "απάντηση", "ответ", "respuesta",
    "réponse", "antwort"],
  // Persian (specific language, distinct from the generic "language")
  ["persian", "farsi", "فارسی", "الفارسية", "فارسية", "Farsça", "farisî",
    "farsî", "պարսկերեն", "περσικά", "персидский", "персидская", "persa",
    "persan", "persisch"],
  // simple / plain
  ["simple", "plain", "simply", "ساده", "روان", "بسيط", "sade", "سادە",
    "պարզ", "απλός", "простой", "просто", "sencillo", "einfach"],
  // now / currently
  ["now", "currently", "presently", "at the moment", "right now", "الان",
    "فعلا", "فعلی", "اکنون", "در حال حاضر", "الآن", "حاليا", "şimdi", "şu anda",
    "şu an", "ئێستا", "niha", "հիմա", "ներկայումս", "τώρα", "προς το παρόν",
    "сейчас", "в настоящее время", "ahora", "actualmente", "maintenant",
    "actuellement", "jetzt", "derzeit", "aktuell"],
  // today (separate from now/currently and from yesterday/tomorrow)
  ["today", "امروز", "اليوم", "bugün", "ئەمرۆ", "îro", "այսօր", "σήμερα",
    "сегодня", "hoy", "aujourd'hui", "heute"],
  // yesterday
  ["yesterday", "دیروز", "أمس", "dün", "دوێنێ", "doh", "երեկ", "χθες",
    "вчера", "ayer", "hier", "gestern"],
  // tomorrow
  ["tomorrow", "فردا", "غدا", "yarın", "سبەینێ", "siba", "վաղը", "αύριο",
    "завтра", "mañana", "demain", "morgen"],
  // always (antonym of never: deliberately a separate group)
  ["always", "همیشه", "دائما", "hep", "her zaman", "هەمیشە", "herdem",
    "միշտ", "πάντα", "всегда", "siempre", "toujours", "immer", "stets"],
  // never
  ["never", "هرگز", "أبدا", "asla", "هەرگیز", "qet", "երբեք", "ποτέ",
    "никогда", "nunca", "jamais", "nie", "niemals"],
  // status / latest / recent state of things
  ["status", "state", "latest", "newest", "recent", "new", "وضعیت", "آخرین",
    "تازه‌ترین", "جدیدترین", "جدید", "تازه", "الحالة", "الحالي", "أحدث", "durum", "güncel",
    "en son", "دۆخ", "نوێترین", "rewşa", "herî dawî", "վիճակ", "վերջին",
    "κατάσταση", "τελευταίο", "статус", "состояние", "последний", "estado",
    "último", "statut", "dernier", "letzte"],
  // build / make / create
  ["build", "built", "make", "made", "create", "created", "making", "ساخت",
    "ساخته", "ساختن", "ایجاد", "بناء", "صنع", "إنشاء", "inşa", "yapım",
    "بیناتن", "دروستکردن", "çêkirin", "կառուցում", "ստեղծում", "κατασκευή",
    "δημιουργία", "строительство", "создание", "построил", "создал",
    "construcción", "creado", "construction", "créé", "bau", "gebaut",
    "erstellt"],
  // car / automobile
  ["car", "cars", "automobile", "automobiles", "auto", "ماشین", "خودرو",
    "سيارة", "araba", "maşın", "ئۆتۆمبێل", "erebe", "մեքենա", "αυτοκίνητο",
    "машина", "coche", "carro", "voiture", "auto"],
  // fast / quick
  ["fast", "quick", "rapid", "speedy", "سریع", "تند", "سريع", "hızlı",
    "çabuk", "خێرا", "bilez", "արագ", "γρήγορος", "быстрый", "rápido",
    "rapide", "schnell"],
  // buy / purchase
  ["buy", "buys", "bought", "buying", "purchase", "purchased", "خریدن",
    "خرید", "خریدیم", "بخرم", "بخر", "بخریم", "میخرم", "خریداری", "شراء", "اشترى", "satın", "کڕین", "kirîn", "գնում",
    "αγορά", "покупка", "купил", "compra", "compró", "achat", "acheté",
    "kauf", "gekauft"],
  // begin / start
  ["begin", "begins", "began", "start", "starts", "started", "beginning",
    "شروع", "آغاز", "بدء", "بدأ", "başla", "başlangıç", "دەستپێکردن",
    "destpêkirin", "սկիզբ", "սկսել", "αρχή", "ξεκίνημα", "начало",
    "начался", "inicio", "comenzó", "début", "commencé", "beginn", "begann"],
  // difficult / hard
  ["difficult", "hard", "tough", "دشوار", "سخت", "صعب", "zor", "دژوار",
    "dijwar", "դժվար", "δύσκολος", "трудный", "difícil", "difficile",
    "schwierig", "schwer"],
  // use / usage
  ["use", "uses", "used", "using", "usage", "استفاده", "کاربرد", "استعمال",
    "استخدام", "kullanım", "kullanıyor", "بەکارهێنان", "bikaranîn",
    "օգտագործում", "χρήση", "χρησιμοποιεί", "использование", "использует",
    "uso", "utiliza", "utilise", "verwendung", "nutzt", "benutzt"],
  // next / step (found by live use: «قدم بعدی چیه؟» missed the handoff)
  ["next", "step", "قدم", "بعدی", "گام", "التالي", "خطوة", "sonraki", "adım",
    "دواتر", "هەنگاو", "հաջորդ", "քայլ", "επόμενο", "βήμα", "следующий",
    "шаг", "siguiente", "paso", "suivant", "étape", "nächster", "schritt"],
  // decision / decided
  ["decision", "decided", "decide", "deciding", "تصمیم", "تصمیمی", "تصمیمگیری", "مقرر",
    "قرار", "karar", "بڕیار", "biryar", "որոշում", "απόφαση", "решение",
    "решил", "decisión", "decidió", "décision", "décidé", "entscheidung",
    "entschied"],
  // computer
  ["computer", "کامپیوتر", "حاسوب", "bilgisayar", "کۆمپیوتەر", "kompûter",
    "համակարգիչ", "υπολογιστής", "компьютер", "computadora", "ordenador",
    "ordinateur", "rechner"],
  // laptop
  ["laptop", "notebook", "لپ‌تاپ", "لپ تاپ", "dizüstü", "لاپتۆپ",
    "նոթբուք", "φορητός", "ноутбук", "portátil", "portable"],
  // phone / mobile
  ["phone", "phones", "mobile", "گوشی", "موبایل", "هاتف", "telefon", "مۆبایل",
    "تەلەفۆن", "mobîl", "հեռախոս", "τηλέφωνο", "телефон", "teléfono",
    "téléphone"],
  // password
  ["password", "رمز", "پسورد", "şifre", "parola", "تێپەڕوشە",
    "գաղտնաբառ", "κωδικός", "пароль", "contraseña", "passwort"],
  // key
  ["key", "keys", "کلید", "مفتاح", "anahtar", "کلیل", "kilîd", "բանալի",
    "κλειδί", "ключ", "clave", "llave", "clef", "schlüssel"],
  // image / picture
  ["image", "images", "picture", "photo", "تصویر", "عکس", "صورة", "resim",
    "fotoğraf", "وێنە", "wêne", "նկար", "εικόνα", "изображение", "фото",
    "imagen", "foto", "bild"],
  // icon (its skeleton is only "kn", below the length-4 skeleton bridge,
  // so Persian spellings آیکن/آیکون need this group; found by live use)
  ["icon", "icons", "آیکون", "آیکن", "أيقونة", "simge", "ئایکۆن",
    "պատկերակ", "εικονίδιο", "значок", "icono", "icône", "symbol"],
  // video
  ["video", "videos", "ویدیو", "فيديو", "vidéo", "vídeo", "βίντεο", "видео",
    "վիդեո"],
  // game
  ["game", "games", "بازی", "لعبة", "oyun", "یاری", "lîstik", "խաղ", "παιχνίδι",
    "игра", "juego", "jeu", "spiel"],
  // message
  ["message", "messages", "پیام", "رسالة", "mesaj", "نامە", "peyam",
    "հաղորդագրություն", "μήνυμα", "сообщение", "mensaje", "nachricht"],
  // time
  ["time", "times", "زمان", "وقت", "zaman", "کات", "ժամանակ", "χρόνος", "время",
    "tiempo", "temps", "zeit"],
  // date
  ["date", "dates", "تاریخ", "تاريخ", "tarih", "بەروار", "tarîx", "ամսաթիվ",
    "ημερομηνία", "дата", "fecha", "datum"],
  // path / route
  ["path", "paths", "route", "مسیر", "مسار", "yol", "ڕێگا", "ուղի", "διαδρομή",
    "путь", "ruta", "chemin", "pfad"],
  // name
  ["name", "names", "نام", "اسم", "isim", "ناو", "անուն", "όνομα", "имя", "nombre",
    "nom"],
  // open
  ["open", "باز", "فتح", "açmak", "کردنەوە", "vekirin", "բացել", "άνοιγμα",
    "открыть", "abrir", "ouvrir", "öffnen"],
  // close
  ["close", "بستن", "إغلاق", "kapat", "داخستن", "girtin", "փակել",
    "κλείσιμο", "закрыть", "cerrar", "fermer", "schließen"],
  // restart / reboot
  ["restart", "reboot", "ری‌استارت", "ریاستارت", "ڕیستارت",
    "վերագործարկում", "επανεκκίνηση", "перезагрузка", "reiniciar",
    "redémarrer", "neustart"],
  // fix / correct
  ["fix", "correct", "درست", "تعمیر", "إصلاح", "düzelt", "چاککردن",
    "rastkirin", "ուղղել", "διόρθωση", "исправить", "arreglar", "corriger",
    "reparieren"],
  // warning
  ["warning", "هشدار", "تحذير", "uyarı", "ئاگاداری", "hişyarî",
    "նախազգուշացում", "προειδοποίηση", "предупреждение", "advertencia",
    "avertissement", "warnung"],
  // browser
  ["browser", "مرورگر", "متصفح", "tarayıcı", "وێبگەڕ", "gerok",
    "բրաուզեր", "περιηγητής", "браузер", "navegador", "navigateur"],
  // screen / display
  ["screen", "display", "صفحه", "نمایشگر", "شاشة", "ekran", "شاشە",
    "էկրան", "οθόνη", "экран", "pantalla", "écran", "bildschirm"],
  // keyboard
  ["keyboard", "کیبورد", "klavye", "کیبۆرد", "ստեղնաշար", "πληκτρολόγιο",
    "клавиатура", "teclado", "clavier", "tastatur"],
  // library
  ["library", "کتابخانه", "مكتبة", "kütüphane", "کتێبخانه", "pirtûkxane",
    "գրադարան", "βιβλιοθήκη", "библиотека", "biblioteca", "bibliothèque",
    "bibliothek"],
  // university (found by live use: «دانشگاه» missed "university student")
  ["university", "universities", "college", "دانشگاه", "جامعة", "üniversite",
    "زانکۆ", "համալսարան", "πανεπιστήμιο", "университет", "universidad",
    "université", "universität"],
  // module
  ["module", "ماژول", "وحدة", "modül", "مۆدیوول", "modûl", "մոդուլ",
    "μονάδα", "модуль", "módulo", "modul"],
  // function
  ["function", "تابع", "دالة", "fonksiyon", "فەنکشن", "ֆունկցիա",
    "συνάρτηση", "функция", "función", "fonction", "funktion"],
  // variable
  ["variable", "متغیر", "متغير", "değişken", "گۆڕاو", "guherbar",
    "փոփոխական", "μεταβλητή", "переменная"],
  // log
  ["log", "logs", "لاگ", "سجل", "günlük", "kayıt", "لۆگ", "մատյան",
    "журнал", "registro", "journal", "protokoll"],
  // power / electricity
  ["power", "برق", "توان", "طاقة", "güç", "وزە", "hêz", "հզորություն",
    "ισχύς", "питание", "мощность", "energía", "alimentation", "strom"],
  // audio / sound
  ["audio", "sound", "صدا", "صوت", "sesler", "دەنگ", "deng", "ձայն",
    "ήχος", "звук", "sonido", "son", "ton"],
  // translate / translation
  ["translate", "translation", "ترجمه", "ترجمة", "çeviri", "وەرگێڕان",
    "werger", "թարգմանություն", "μετάφραση", "перевод", "traducción",
    "traduction", "übersetzung"],
  // repository / repo
  ["repository", "repo", "مخزن", "ریپو", "مستودع", "depo", "պահոց",
    "αποθετήριο", "репозиторий", "repositorio", "dépôt"],
  // tag / label
  ["tag", "tags", "تگ", "برچسب", "وسم", "etiket", "تاگ", "պիտակ", "ετικέτα",
    "тег", "etiqueta", "étiquette", "etikett"],
  // internet
  ["internet", "اینترنت", "إنترنت", "ئینتەرنێت", "ինտերնետ",
    "διαδίκτυο", "интернет"],
  // battery
  ["battery", "باتری", "بطارية", "batarya", "batarî", "մարտկոց",
    "μπαταρία", "батарея", "batería", "batterie", "akku"],
  // code
  ["code", "کد", "كود", "kod", "کۆد", "կոդ", "κώδικας", "код", "código"],
  // branch
  ["branch", "شاخه", "برنچ", "فرع", "dal", "ветка", "rama", "branche",
    "zweig"],
  // command
  ["command", "دستور", "أمر", "komut", "فەرمان", "հրաման", "εντολή",
    "команда", "comando", "commande", "befehl"],
  // vpn
  ["vpn", "وی‌پی‌ان", "ویپیان", "فیلترشکن"],
  // wifi / wireless
  ["wifi", "wi-fi", "wireless", "وای‌فای", "وای فای", "واي فاي"],
  // bluetooth
  ["bluetooth", "بلوتوث", "блютус"],
  // terminal
  ["terminal", "ترمینال", "терминал", "τερματικό"],
  // commit
  ["commit", "کامیت", "коммит", "committer"],
  // git
  ["git", "گیت"],
  // github
  ["github", "گیتهب", "گیتهاب", "гитхаб"],
  // steam
  ["steam", "استیم"],
  // telegram
  ["telegram", "تلگرام"],
  // deepseek
  ["deepseek", "دیپسیک", "دیپ سیک"],
  // email
  ["email", "ایمیل", "إيميل", "correo", "courriel", "e-mail"],
  // json
  ["json", "جیسون"],
  // python
  ["python", "پایتون", "пайтон"],
  // javascript
  ["javascript", "جاوااسکریپت"],
  // typescript
  ["typescript", "تایپ‌اسکریپت"],
  // linux
  ["linux", "لینوکس", "линукс", "λίνουξ"],
  // windows
  ["windows", "ویندوز", "виндовс"],
  // json/yaml config files keep their own words: not translated on purpose.
]

// Letters from many scripts mapped to a coarse Latin sound. Vowels are dropped
// later, so the mapping only needs to be good for consonants and vowel-ish
// separators. It is deliberately approximate: we want "same sound", not
// spelling.
const SCRIPT_LATIN: Record<string, string> = {
  // Latin diacritics (also useful when skeleton() gets raw text)
  á: "a", à: "a", â: "a", ä: "a", å: "a", ã: "a", é: "e", è: "e",
  ê: "e", ë: "e", í: "i", ì: "i", î: "i", ï: "i", ó: "o", ò: "o",
  ô: "o", ö: "o", õ: "o", ú: "u", ù: "u", û: "u", ü: "u", ñ: "n",
  ç: "c", ş: "s", ğ: "g", ı: "i", ř: "r", č: "c", š: "s", ž: "z",
  ł: "l", ń: "n", ś: "s", ź: "z", ż: "z", ą: "a", ę: "e", ø: "o",
  œ: "oe", æ: "ae", ß: "ss",
  // Cyrillic
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh",
  з: "z", и: "i", й: "j", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts",
  ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu",
  я: "ya", і: "i", ї: "ji", є: "je", ґ: "g", ђ: "dj", љ: "lj",
  њ: "nj", ћ: "c", џ: "dz", ј: "j",
  // Greek
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th",
  ι: "i", κ: "k", λ: "l", μ: "m", ν: "n", ξ: "x", ο: "o", π: "p",
  ρ: "r", σ: "s", ς: "s", τ: "t", υ: "y", φ: "f", χ: "ch", ψ: "ps",
  ω: "o", ά: "a", έ: "e", ή: "i", ί: "i", ό: "o", ύ: "y", ώ: "o",
  ϊ: "i", ϋ: "y", ΐ: "i", ΰ: "y",
  // Armenian
  ա: "a", բ: "b", գ: "g", դ: "d", ե: "e", զ: "z", է: "e", ը: "e",
  թ: "t", ժ: "zh", ի: "i", լ: "l", խ: "kh", ծ: "ts", կ: "k", հ: "h",
  ձ: "dz", ղ: "gh", ճ: "ch", մ: "m", յ: "j", ն: "n", շ: "sh", ո: "o",
  չ: "ch", պ: "p", ջ: "j", ռ: "r", ս: "s", վ: "v", տ: "t", ր: "r",
  ց: "ts", ւ: "v", փ: "p", ք: "k", օ: "o", ֆ: "f",
  // Hebrew
  א: "a", ב: "b", ג: "g", ד: "d", ה: "h", ו: "v", ז: "z", ח: "kh",
  ט: "t", י: "j", כ: "k", ך: "k", ל: "l", מ: "m", ם: "m", נ: "n",
  ן: "n", ס: "s", ע: "a", פ: "p", ף: "f", צ: "ts", ץ: "ts", ק: "k",
  ר: "r", ש: "sh", ת: "t",
  // Arabic / Persian
  ا: "a", أ: "a", إ: "i", آ: "a", ب: "b", ت: "t", ث: "s", ج: "j",
  ح: "h", خ: "kh", د: "d", ذ: "z", ر: "r", ز: "z", س: "s", ش: "sh",
  ص: "s", ض: "z", ط: "t", ظ: "z", ع: "a", غ: "gh", ف: "f", ق: "gh",
  ك: "k", ک: "k", ل: "l", م: "m", ن: "n", ه: "h", ة: "h", و: "v",
  ؤ: "v", ي: "y", ی: "y", ئ: "y", ى: "y", پ: "p", چ: "ch", ژ: "zh",
  گ: "g", ڕ: "r", ڵ: "l", ێ: "e", ۆ: "o", ە: "e", ھ: "h", ء: "",
  // Devanagari consonants and independent vowels
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "ng", च: "ch", छ: "chh",
  ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh",
  ण: "n", त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p",
  फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l",
  व: "v", श: "sh", ष: "sh", स: "s", ह: "h", अ: "a", आ: "a",
  इ: "i", ई: "i", उ: "u", ऊ: "u", ए: "e", ऐ: "ai", ओ: "o",
  औ: "au",
}

// Fold sounds that are written differently across languages:
// computer/компьютер, telephone/телефон, browser/браузер.
function foldLatin(latin: string): string {
  return latin
    .replace(/ph/g, "f")
    .replace(/[cq]/g, "k")
    .replace(/w/g, "v")
    .replace(/z/g, "s")
    .replace(/x/g, "ks")
    .replace(/[aeiouy]/g, "")
    .replace(/(.)\1+/g, "$1")
}

const skeletonCache = new Map<string, string>()

// Consonant skeleton: server == سرور == сервер, plugin == پلاگین == плагин.
export function skeleton(word: string): string {
  const lower = word.toLowerCase()
  const cached = skeletonCache.get(lower)
  if (cached !== undefined) return cached
  let latin = ""
  for (const ch of lower) {
    if (/[a-z0-9]/.test(ch)) latin += ch
    else latin += SCRIPT_LATIN[ch] ?? ""
  }
  const out = foldLatin(latin)
  if (skeletonCache.size > 10_000) skeletonCache.clear()
  skeletonCache.set(lower, out)
  return out
}

// Short words are only safe as cross-language synonyms when they are written
// in another script or are consonant-only acronyms (vpn, git, hub). Otherwise
// common words like "red", "not" or "tor" would create false matches.
export function isDistinctiveTerm(term: string): boolean {
  if (/[^\x00-\x7f]/.test(term)) return true
  if (term.length >= 4) return true
  return term.length === 3 && !/[aeiou]/.test(term)
}

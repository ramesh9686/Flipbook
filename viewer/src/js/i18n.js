/**
 * Lightweight zero-dependency i18n dictionary for the Flipbook viewer UI.
 * Supports English, Hindi, Tamil, Spanish, and Arabic (auto-enables RTL!).
 */
export const LANGUAGES = [
  { code: "en", label: "English", dir: "ltr" },
  { code: "hi", label: "हिन्दी", dir: "ltr" },
  { code: "ta", label: "தமிழ்", dir: "ltr" },
  { code: "es", label: "Español", dir: "ltr" },
  { code: "ar", label: "العربية", dir: "rtl" },
];

const STRINGS = {
  en: {
    contents: "Contents",
    bookmarks: "Bookmarks",
    search: "Search",
    customize: "Customize",
    shareTitle: "Share & Embed",
    allPages: "All Pages",
    pageText: "Page Text",
    shortcuts: "Keyboard Shortcuts",
    searchPlaceholder: "Search words or phrases…",
    copy: "Copy",
    copyIframe: "Copy iframe",
    resetDefaults: "Reset defaults",
    continueOn: "Continue on page {p}?",
    resumeBtn: "Resume",
    dismissBtn: "Dismiss",
  },
  hi: {
    contents: "विषय-सूची",
    bookmarks: "बुकमार्क",
    search: "खोजें",
    customize: "कस्टमाइज़",
    shareTitle: "शेयर और एम्बेड",
    allPages: "सभी पृष्ठ",
    pageText: "पृष्ठ पाठ",
    shortcuts: "कीबोर्ड शॉर्टकट",
    searchPlaceholder: "शब्द या वाक्य खोजें…",
    copy: "कॉपी करें",
    copyIframe: "iframe कॉपी करें",
    resetDefaults: "डिफ़ॉल्ट रीसेट करें",
    continueOn: "पृष्ठ {p} से जारी रखें?",
    resumeBtn: "जारी रखें",
    dismissBtn: "बंद करें",
  },
  ta: {
    contents: "பொருளடக்கம்",
    bookmarks: "புத்தகக்குறிகள்",
    search: "தேடு",
    customize: "தனிப்பயனாக்கு",
    shareTitle: "பகிர் & உட்பொதி",
    allPages: "அனைத்து பக்கங்கள்",
    pageText: "பக்க உரை",
    shortcuts: "விசைப்பலகை குறுக்குவழிகள்",
    searchPlaceholder: "சொல் அல்லது வாக்கியத்தை தேடு…",
    copy: "நகலெடு",
    copyIframe: "iframe நகலெடு",
    resetDefaults: "மீட்டமை",
    continueOn: "பக்கம் {p}-இல் தொடரவா?",
    resumeBtn: "தொடர்",
    dismissBtn: "மூடு",
  },
  es: {
    contents: "Contenido",
    bookmarks: "Marcadores",
    search: "Buscar",
    customize: "Personalizar",
    shareTitle: "Compartir e insertar",
    allPages: "Todas las páginas",
    pageText: "Texto de página",
    shortcuts: "Atajos de teclado",
    searchPlaceholder: "Buscar palabras o frases…",
    copy: "Copiar",
    copyIframe: "Copiar iframe",
    resetDefaults: "Restablecer",
    continueOn: "¿Continuar en la página {p}?",
    resumeBtn: "Continuar",
    dismissBtn: "Cerrar",
  },
  ar: {
    contents: "المحتويات",
    bookmarks: "الإشارات",
    search: "بحث",
    customize: "تخصيص",
    shareTitle: "مشاركة وتضمين",
    allPages: "جميع الصفحات",
    pageText: "نص الصفحة",
    shortcuts: "اختصارات لوحة المفاتيح",
    searchPlaceholder: "ابحث عن كلمات أو عبارات…",
    copy: "نسخ",
    copyIframe: "نسخ iframe",
    resetDefaults: "إعادة الضبط",
    continueOn: "المتابعة من الصفحة {p}؟",
    resumeBtn: "متابعة",
    dismissBtn: "إغلاق",
  },
};

export function t(lang, key, vars = {}) {
  const dict = STRINGS[lang] || STRINGS.en;
  let value = dict[key] || STRINGS.en[key] || key;
  for (const [k, v] of Object.entries(vars)) {
    value = value.replaceAll(`{${k}}`, String(v));
  }
  return value;
}

export function applyLanguage(lang) {
  const meta = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];
  document.documentElement.lang = meta.code;
  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  setText("tab-toc", t(meta.code, "contents"));
  const bmTab = document.getElementById("tab-bookmarks");
  if (bmTab && bmTab.firstChild) {
    bmTab.firstChild.textContent = `${t(meta.code, "bookmarks")} `;
  }
  setText("share-modal-title", t(meta.code, "shareTitle"));
  setText("grid-modal-title", t(meta.code, "allPages"));
  setText("text-modal-title", t(meta.code, "pageText"));
  setText("shortcuts-title", t(meta.code, "shortcuts"));
  setText("btn-copy-share", t(meta.code, "copy"));
  setText("btn-copy-embed", t(meta.code, "copyIframe"));
  setText("btn-reset-settings", t(meta.code, "resetDefaults"));
  const searchInput = document.getElementById("search-input");
  if (searchInput) searchInput.placeholder = t(meta.code, "searchPlaceholder");
  return meta;
}

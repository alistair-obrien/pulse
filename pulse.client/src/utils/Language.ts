export const languages = {
    en: "English", ja: "日本語", ar: "العربية", bn: "বাংলা", de: "Deutsch",
    es: "Español", fa: "فارسی", fil: "Filipino", fr: "Français", hi: "हिन्दी",
    id: "Bahasa Indonesia", it: "Italiano", ko: "한국어", ms: "Bahasa Melayu",
    nl: "Nederlands", pl: "Polski", pt: "Português (Brasil)", ru: "Русский",
    sv: "Svenska", th: "ไทย", tr: "Türkçe", uk: "Українська", ur: "اردو",
    vi: "Tiếng Việt", "zh-Hans": "简体中文", "zh-Hant": "繁體中文"
} as const;

export type Language = keyof typeof languages;
const key = "pulse:language";
const catalogs = import.meta.glob<Record<string, string>>("../locales/*.json", { import: "default" });
let messages: Record<string, string> = {};
export let language: Language = "en";
export let locale = "en-GB";

export async function setLanguage(code: Language, save = true) {
    const next = code === "en" ? {} : await catalogs[`../locales/${code}.json`]();
    if (save) localStorage.setItem(key, code);
    messages = next;
    language = code;
    // Reports always use Gregorian periods, even when the locale defaults to another calendar.
    locale = code === "en" ? "en-GB" : code === "pt" ? "pt-BR" : code + "-u-ca-gregory";
    document.documentElement.lang = code;
    document.documentElement.dir = ["ar", "fa", "ur"].includes(code) ? "rtl" : "ltr";
}

export async function loadLanguage() {
    const saved = localStorage.getItem(key);
    if (saved && Object.hasOwn(languages, saved)) await setLanguage(saved as Language, false);
}

export function numericInput(input: string) {
    return input.trim().normalize("NFKC").replace(/[,٫]/, ".")
        .replace(/[٠-٩۰-۹০-৯०-९๐-๙]/g, digit => {
            const zero = ["٠", "۰", "০", "०", "๐"].find(start => digit >= start && digit.charCodeAt(0) < start.charCodeAt(0) + 10)!;
            return String(digit.charCodeAt(0) - zero.charCodeAt(0));
        });
}

export function t(message: string, value?: string | number) {
    const text = Object.hasOwn(messages, message) ? messages[message] : message;
    return value == null ? text : text.replaceAll("{0}", () => String(value));
}

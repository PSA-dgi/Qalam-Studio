import { useStudio } from "./store/studio";

export interface I18n {
  locale: "en" | "fa";
  setLocale: (locale: "en" | "fa") => void;
  rtl: boolean;
  dir: "ltr" | "rtl";
  /** Inline translation helper: tr("English", "فارسی"). */
  tr: (en: string, fa: string) => string;
}

export function useI18n(): I18n {
  const locale = useStudio((s) => s.locale);
  const setLocale = useStudio((s) => s.setLocale);
  const rtl = locale === "fa";
  return {
    locale,
    setLocale,
    rtl,
    dir: rtl ? "rtl" : "ltr",
    tr: (en, fa) => (rtl ? fa : en),
  };
}

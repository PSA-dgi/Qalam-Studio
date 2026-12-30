import { useMemo, useRef, useState } from "react";
import { METRIC_PRESETS, PACKS, RECOMMENDED_PACKS, setsForPack, type ScriptPack } from "../data/sets";
import { slotsForProject } from "../lib/coverage";
import { parseProjectFile } from "../lib/projectIO";
import { useI18n } from "../i18n";
import { cn } from "../lib/cn";
import { DEFAULT_PROJECT_DRAFT, defaultMeta, useStudio } from "../store/studio";
import { notify } from "../store/toast";
import type { LayoutOptions, Project } from "../types";
import { Brand, Button, Card, SelectChevron, inputClass, selectClass } from "./ui";
import { Icon, type IconName } from "./Icon";

const SAMPLE_GLYPH: Record<string, string> = {
  latin: "Aa",
  arabic: "س",
  "urdu-pashto": "ٹ",
  cyrillic: "Д",
  greek: "Ω",
  hebrew: "א",
  devanagari: "न",
  bengali: "অ",
  gurmukhi: "ਸ",
  gujarati: "ક",
  tamil: "த",
  telugu: "తె",
  kannada: "ಕ",
  malayalam: "മ",
  thai: "ก",
  lao: "ກ",
  armenian: "Ա",
  georgian: "ქ",
  ethiopic: "ሰ",
  hangul: "한",
  japanese: "あ",
  chinese: "我",
  math: "∑",
  custom: "★",
};

const GROUP_TITLES: Array<{ id: ScriptPack["group"]; en: string; fa: string }> = [
  { id: "core", en: "Core scripts", fa: "خطوط اصلی" },
  { id: "middle-east", en: "Middle East & North Africa", fa: "خاورمیانه و شمال آفریقا" },
  { id: "south-asia", en: "South Asia & South-East Asia", fa: "جنوب و جنوب‌شرق آسیا" },
  { id: "east-asia", en: "East Asia", fa: "شرق آسیا" },
  { id: "technical", en: "Technical", fa: "فنی" },
];

const DRAFT_OPTIONS: LayoutOptions = {
  autoLigatures: true,
  autoConjuncts: true,
  autoKerning: true,
  autoMarks: true,
  inkWidth: 46,
  pressure: true,
};

function inferMetricPreset(packs: string[]): string {
  const asia = ["hangul", "japanese", "chinese"];
  if (packs.length > 0 && packs.every((p) => asia.includes(p))) return "cjk";
  if (packs.length > 0 && packs.every((p) => p === "math")) return "math";
  if (!packs.includes("latin") && packs.some((p) => p === "arabic" || p === "urdu-pashto" || p === "hebrew")) return "arabic";
  if (!packs.includes("latin") && packs.some((p) => p === "thai" || p === "lao" || p === "devanagari")) return "indic";
  return "latin";
}

export function Welcome() {
  const { tr, rtl, locale, setLocale } = useI18n();
  const createProject = useStudio((s) => s.createProject);
  const loadProject = useStudio((s) => s.loadProject);
  const fileRef = useRef<HTMLInputElement>(null);

  const draft = DEFAULT_PROJECT_DRAFT;
  const [familyName, setFamilyName] = useState(draft.meta.familyName);
  const [styleName, setStyleName] = useState(draft.meta.styleName);
  const [version, setVersion] = useState(draft.meta.version);
  const [designer, setDesigner] = useState(draft.meta.designer);
  const [license, setLicense] = useState(draft.meta.license);
  const [description, setDescription] = useState(draft.meta.description);
  const [packs, setPacks] = useState<string[]>([...draft.packs]);
  const [metricsId, setMetricsId] = useState<string>("latin");
  const [metricsTouched, setMetricsTouched] = useState(false);
  const [error, setError] = useState("");

  const packCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const pack of PACKS) {
      const uniq = new Set<number>();
      for (const set of setsForPack(pack.id)) for (const cp of set.cps) uniq.add(cp);
      map.set(pack.id, uniq.size);
    }
    return map;
  }, []);

  const catalogSize = useMemo(() => {
    const uniq = new Set<number>();
    for (const pack of PACKS) for (const set of setsForPack(pack.id)) for (const cp of set.cps) uniq.add(cp);
    return uniq.size;
  }, []);

  const metrics = (METRIC_PRESETS.find((m) => m.id === metricsId) ?? METRIC_PRESETS[0]).metrics;

  const draftProject: Project = useMemo(
    () => ({
      meta: defaultMeta(),
      metrics,
      packs,
      customChars: [],
      options: DRAFT_OPTIONS,
    }),
    [packs, metrics],
  );
  const slotTotal = useMemo(() => slotsForProject(draftProject).slots.length, [draftProject]);

  const togglePack = (id: string): void => {
    const next = packs.includes(id) ? packs.filter((p) => p !== id) : [...packs, id];
    setPacks(next);
    setError("");
    if (!metricsTouched) setMetricsId(inferMetricPreset(next));
  };

  const selectRecommended = (): void => {
    setPacks([...RECOMMENDED_PACKS]);
    if (!metricsTouched) setMetricsId(inferMetricPreset(RECOMMENDED_PACKS));
  };

  const submit = (): void => {
    if (!familyName.trim()) {
      setError(tr("Give your typeface a family name first.", "ابتدا یک نام برای خانوادهٔ فونت انتخاب کنید."));
      return;
    }
    if (!packs.length) {
      setError(tr("Select at least one script pack to capture.", "دست‌کم یک بستهٔ خطی برای ثبت انتخاب کنید."));
      return;
    }
    createProject({
      meta: {
        familyName: familyName.trim(),
        styleName: styleName.trim() || "Regular",
        version: version.trim() || "1.000",
        designer: designer.trim(),
        license: license.trim(),
        description: description.trim(),
      },
      metrics,
      packs,
    });
  };

  const handleImport = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    try {
      const parsed = parseProjectFile(await file.text());
      loadProject(parsed.project, parsed.glyphs);
      notify(
        tr(`Opened “${parsed.project.meta.familyName}” with ${Object.keys(parsed.glyphs).length} captured glyphs.`, `پروژهٔ «${parsed.project.meta.familyName}» با ${Object.keys(parsed.glyphs).length} گلیف ذخیره‌شده باز شد.`),
        "success",
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      notify(tr(`Could not open that project file. ${message}`, `فایل پروژه باز نشد. ${message}`), "error");
    }
  };

  return (
    <div className="paper-grain relative min-h-screen overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -top-24 end-[-6rem] hidden select-none font-display text-[500px] leading-none text-rust/[0.055] xl:block">
        ق
      </div>
      <div aria-hidden className="pointer-events-none absolute start-[-9rem] top-[44rem] hidden h-[26rem] w-[26rem] rounded-full border border-dashed border-rust/20 lg:block" />
      <div className="relative mx-auto max-w-[1440px] px-5 pb-12 sm:px-8 xl:px-12">
        <div className="flex items-center justify-between gap-4 py-6">
          <Brand tone="light" />
          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] font-semibold text-muted sm:block">{tr("Working language", "زبان رابط")}</span>
            <div className="flex rounded-full border border-line bg-paper-light/70 p-1" role="group" aria-label={tr("Interface language", "زبان رابط کاربری")}>
              <button
                type="button"
                onClick={() => setLocale("en")}
                aria-pressed={locale === "en"}
                className={cn("rounded-full px-3 py-1.5 text-[11px] font-bold transition", locale === "en" ? "bg-ink text-paper-light" : "text-ink-soft hover:bg-ink/5")}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLocale("fa")}
                aria-pressed={locale === "fa"}
                className={cn("rounded-full px-3 py-1.5 text-[11px] font-bold transition", locale === "fa" ? "bg-ink text-paper-light" : "text-ink-soft hover:bg-ink/5")}
                lang="fa"
              >
                فارسی
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-10 pb-8 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] xl:gap-16">
          {/* ---------------- Hero ---------------- */}
          <section className="pt-3 lg:pt-12">
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-paper-light/65 px-3 py-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-rust" />
              <span className="text-[10.5px] font-bold uppercase tracking-[0.15em] text-ink-soft">{tr("Browser-only font studio", "کارگاه فونت‌سازی در مرورگر")}</span>
            </div>
            <h1 className="mt-6 font-display text-[46px] font-semibold leading-[0.96] tracking-[-0.035em] text-ink sm:text-[62px] xl:text-[78px]">
              {tr("Your handwriting,", "دست‌خط شما،")}
              <br />
              <span className="underline-ink italic text-rust">{tr("set in type.", "به «فونت» تبدیل می‌شود.")}</span>
            </h1>
            <p className="mt-6 max-w-[35rem] text-[14.5px] leading-[1.75] text-ink-soft">
              {tr(
                "Draw each letter once. Qalam turns your strokes into real OpenType outlines, wires up Persian, Arabic and Indic shaping, and hands you a font you can install, embed and share — without leaving this tab.",
                "هر نویسه را یک‌بار بنویسید. «قلم» ضربه‌های شما را به خطوط واقعی OpenType تبدیل می‌کند، شکل‌دهی فارسی، عربی و خطوط هندی را می‌سازد و فونتی می‌دهد که می‌توانید نصب، جاسازی یا منتشر کنید — بدون خروج از همین زبانه.",
              )}
            </p>

            <div className="mt-7 grid gap-2.5 sm:grid-cols-2">
              {(
                [
                  ["shield", tr("Nothing leaves your browser", "هیچ داده‌ای از مرورگر خارج نمی‌شود"), tr("No account, upload, server or database.", "بدون حساب، آپلود، سرور یا پایگاه داده.")],
                  ["layers", tr("Real shaping, not pictures", "شکل‌دهی واقعی، نه تصویر"), tr("GSUB/GPOS built for each enabled script.", "جداول GSUB/GPOS برای هر خط ساخته می‌شود.")],
                  ["pen", tr("Mouse, touch or stylus", "ماوس، لمس یا قلم"), tr("Pressure, smoothing and contour editing.", "فشار، هموارسازی و ویرایش کانتور.")],
                  ["download", tr("Fonts you can install", "فونتی برای نصب"), tr("TTF first, plus OTF, WOFF and a ZIP kit.", "TTF اصلی، همراه OTF، WOFF و بستهٔ ZIP.")],
                ] as Array<[IconName, string, string]>
              ).map(([icon, title, body]) => (
                <div key={title} className="flex gap-3 rounded-2xl border border-line/70 bg-paper-light/40 p-3.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-paper-light text-rust">
                    <Icon name={icon} size={15} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-extrabold leading-snug text-ink">{title}</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{body}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 rounded-[26px] border border-line bg-paper-light/55 p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <p className="eyebrow text-muted">{tr("Specimens you can build", "نمونه‌هایی که می‌توانید بسازید")}</p>
                <span className="text-[11px] font-semibold text-muted tnum">{PACKS.length - 1} {tr("script packs", "بستهٔ خطی")}</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
                <Specimen script="فارسی" dir="rtl" sample="سلام دنیا" />
                <Specimen script="देवनागरी" sample="नमस्ते" />
                <Specimen script="Latin" sample="Aa Bb Cc" className="font-display italic" />
                <Specimen script=" العربية" dir="rtl" sample="كتابخانه" />
                <Specimen script="ไทย" sample="สวัสดี" />
                <Specimen script="数学" sample="∫₀∞ e⁻ˣ²" className="font-display" />
              </div>
              <p className="mt-4 border-t border-line/70 pt-3 text-[11px] leading-relaxed text-muted">
                {tr(
                  "Persian, Arabic, Urdu, Pashto, Hebrew, eight Indic scripts, Thai, Lao, Armenian, Georgian, Ethiopic, Hangul, Kana and curated CJK — plus full math and physics notation.",
                  "فارسی، عربی، اردو، پشتو، عبری، هشت خط هندی، تایلندی، لائو، ارمنی، گرجی، اتیوپیایی، هانگول، کانا و مجموعه‌های منتخب CJK — همراه با نمادهای کامل ریاضی و فیزیک.",
                )}
              </p>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-2 border-t border-line/80 pt-5 text-[11px] font-semibold text-muted">
              <span className="flex items-center gap-2"><strong className="font-display text-xl font-semibold tracking-tight text-ink tnum">{PACKS.length - 1}</strong> {tr("script packs", "بستهٔ خطی")}</span>
              <span className="flex items-center gap-2"><strong className="font-display text-xl font-semibold tracking-tight text-ink tnum">{catalogSize.toLocaleString("en-US")}</strong> {tr("catalogued characters", "نویسهٔ فهرست‌شده")}</span>
              <span className="flex items-center gap-2"><strong className="font-display text-xl font-semibold tracking-tight text-ink tnum">0</strong> {tr("servers involved", "سرور")}</span>
            </div>
          </section>

          {/* ---------------- Create form ---------------- */}
          <section aria-labelledby="create-title" className="lg:pt-8">
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-line/80 bg-paper/40 px-6 py-4 sm:px-7">
                <div>
                  <p className="eyebrow text-rust">{tr("New project", "پروژهٔ جدید")}</p>
                  <h2 id="create-title" className="mt-1 font-display text-[26px] font-semibold tracking-[-0.02em] text-ink">
                    {tr("Start a typeface", "شروع یک فونت")}
                  </h2>
                </div>
                <span className="hidden items-center gap-1.5 rounded-full border border-line bg-paper-light/70 px-3 py-1.5 text-[10.5px] font-bold text-ink-soft sm:inline-flex">
                  <Icon name="shield" size={13} className="text-moss" />
                  {tr("Stays in memory", "فقط در حافظه")}
                </span>
              </div>

              <form
                className="px-6 py-6 sm:px-7"
                onSubmit={(event) => {
                  event.preventDefault();
                  submit();
                }}
              >
                <div className="space-y-4">
                  <div>
                    <label htmlFor="family" className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-soft">
                      {tr("Font family name", "نام خانوادهٔ فونت")} <span className="text-rust">*</span>
                    </label>
                    <input
                      id="family"
                      value={familyName}
                      onChange={(e) => {
                        setFamilyName(e.target.value);
                        setError("");
                      }}
                      className={cn(inputClass, "h-12 font-display text-[20px] font-semibold tracking-[-0.01em]")}
                      placeholder={tr("e.g. My Hand", "مثلاً دست‌خط من")}
                      maxLength={100}
                      autoComplete="off"
                      aria-required="true"
                    />
                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                      {tr("Shown as the font family name on desktop and the web.", "به‌عنوان نام خانوادهٔ فونت در سیستم و وب نمایش داده می‌شود.")}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="style" className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-soft">{tr("Style", "سبک")}</label>
                      <input id="style" value={styleName} onChange={(e) => setStyleName(e.target.value)} className={inputClass} placeholder="Regular" maxLength={60} autoComplete="off" />
                    </div>
                    <div>
                      <label htmlFor="version" className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-soft">{tr("Version", "نسخه")}</label>
                      <input id="version" value={version} onChange={(e) => setVersion(e.target.value)} className={cn(inputClass, "tnum")} placeholder="1.000" maxLength={16} autoComplete="off" dir="ltr" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="designer" className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-soft">{tr("Designer", "طراح")}</label>
                      <input id="designer" value={designer} onChange={(e) => setDesigner(e.target.value)} className={inputClass} placeholder={tr("Your name (optional)", "نام شما (اختیاری)")} maxLength={120} autoComplete="off" />
                    </div>
                    <div>
                      <label htmlFor="license" className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-soft">{tr("License", "مجوز")}</label>
                      <input id="license" value={license} onChange={(e) => setLicense(e.target.value)} className={inputClass} placeholder="SIL OFL 1.1" maxLength={200} autoComplete="off" />
                    </div>
                  </div>

                  <details className="group rounded-2xl border border-line/80 bg-paper/35 px-4 py-3 open:bg-paper-light/50">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[12px] font-bold text-ink-soft marker:hidden">
                      <span className="flex items-center gap-2">
                        <Icon name="keyboard" size={14} className="text-muted" />
                        {tr("Description & vertical metrics", "توضیحات و معیارهای عمودی")}
                      </span>
                      <Icon name="chevronDown" size={15} className="text-muted transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="mt-4 space-y-3">
                      <div>
                        <label htmlFor="description" className="mb-1.5 block text-[11px] font-bold text-ink-soft">{tr("Description (name table, optional)", "توضیحات (اختیاری)")}</label>
                        <textarea
                          id="description"
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          rows={2}
                          maxLength={300}
                          className="w-full resize-none rounded-xl border border-line bg-paper-light/80 px-3 py-2 text-[12.5px] leading-relaxed text-ink focus:border-rust focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="metrics" className="mb-1.5 block text-[11px] font-bold text-ink-soft">{tr("Metric preset", "پیش‌تنظیم معیارها")}</label>
                        <div className="relative">
                          <select
                            id="metrics"
                            value={metricsId}
                            onChange={(e) => {
                              setMetricsId(e.target.value);
                              setMetricsTouched(true);
                            }}
                            className={cn(selectClass, "pe-9")}
                          >
                            {METRIC_PRESETS.map((preset) => (
                              <option key={preset.id} value={preset.id}>
                                {rtl ? preset.labelFa : preset.label}
                              </option>
                            ))}
                          </select>
                          <SelectChevron />
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                          {METRIC_PRESETS.find((m) => m.id === metricsId)?.hint}
                        </p>
                      </div>
                    </div>
                  </details>
                </div>

                <fieldset className="mt-7">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <legend className="text-[11.1px] font-extrabold uppercase tracking-[0.12em] text-ink-soft">
                      {tr("Choose scripts to capture", "خطوطی را که می‌خواهید ثبت کنید انتخاب کنید")} <span className="text-rust">*</span>
                    </legend>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={selectRecommended} className="rounded-full px-2.5 py-1 text-[11px] font-bold text-rust transition hover:bg-rust-soft">
                        {tr("Recommended", "پیشنهادی")}
                      </button>
                      <span className="text-line">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          setPacks([]);
                          setError("");
                        }}
                        className="rounded-full px-2.5 py-1 text-[11px] font-bold text-ink-soft transition hover:bg-ink/5"
                      >
                        {tr("Clear", "پاک‌کردن")}
                      </button>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                    {tr("Pick any combination. You can add single characters later with the Unicode composer.", "هر ترکیبی را انتخاب کنید. بعداً می‌توانید نویسه‌ها را با «ترکیب‌گر یونیکد» اضافه کنید.")}
                  </p>

                  <div className="thin-scrollbar mt-4 max-h-[24rem] space-y-4 overflow-y-auto pe-1">
                    {GROUP_TITLES.map((group) => {
                      const groupPacks = PACKS.filter((p) => p.group === group.id && p.id !== "custom");
                      if (!groupPacks.length) return null;
                      return (
                        <div key={group.id}>
                          <p className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted">
                            {rtl ? group.fa : group.en}
                            <span className="h-px flex-1 bg-line/70" />
                          </p>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {groupPacks.map((pack) => {
                              const on = packs.includes(pack.id);
                              return (
                                <button
                                  key={pack.id}
                                  type="button"
                                  aria-pressed={on}
                                  title={rtl ? `${pack.labelFa} — ${pack.description}` : `${pack.label} — ${pack.description}`}
                                  onClick={() => togglePack(pack.id)}
                                  className={cn(
                                    "group relative flex min-h-[68px] flex-col items-start gap-1 rounded-2xl border px-3 pb-2.5 pt-2 text-start transition-all duration-200",
                                    on
                                      ? "border-rust/50 bg-rust-soft/80 shadow-[0_0_0_1px_rgba(201,80,42,0.16)_inset]"
                                      : "border-line bg-paper-light/45 hover:border-ink/25 hover:bg-paper-light",
                                  )}
                                >
                                  <span className="flex w-full items-start justify-between gap-2">
                                    <span
                                      className={cn(
                                        "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-[20px] font-semibold leading-none",
                                        on ? "bg-paper-light text-rust-dark" : "bg-paper-deep/60 text-ink-soft",
                                        (pack.id === "math" || pack.id === "japanese" || pack.id === "chinese") && "font-display",
                                      )}
                                      style={{ fontFamily: 'Vazirmatn Variable, Manrope Variable, "Noto Sans", sans-serif' }}
                                      aria-hidden
                                    >
                                      {SAMPLE_GLYPH[pack.id] ?? "Aa"}
                                    </span>
                                    <span className={cn("flex h-4 w-4 items-center justify-center rounded-full border", on ? "border-rust bg-rust text-white" : "border-line bg-paper-light")}>
                                      {on ? <Icon name="check" size={10} strokeWidth={2.6} /> : null}
                                    </span>
                                  </span>
                                  <span className={cn("line-clamp-2 text-[11.5px] font-extrabold leading-[1.3]", on ? "text-rust-dark" : "text-ink")}>{rtl ? pack.labelFa : pack.label}</span>
                                  <span className={cn("text-[10px] font-semibold leading-none", on ? "text-rust-dark/70" : "text-muted")}>
                                    {(packCounts.get(pack.id) ?? 0).toLocaleString("en-US")} {tr("chars", "نویسه")}
                                  </span>
                                  {pack.recommended ? (
                                    <span className="pointer-events-none absolute end-2 top-[2.85rem] h-1 w-1 rounded-full bg-rust/70" aria-hidden />
                                  ) : null}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line/80 bg-paper/45 px-3.5 py-2.5">
                    <span className="text-[11.5px] font-semibold text-ink-soft">
                      {packs.length ? (
                        <>
                          <strong className="text-ink">{packs.length}</strong> {tr("packs selected", "بسته انتخاب شد")} · <strong className="text-ink tnum">{slotTotal.toLocaleString("en-US")}</strong>{" "}
                          {tr("glyph slots tracked", "جایگاه گلیف")}
                        </>
                      ) : (
                        tr("No script selected yet", "هنوز خطی انتخاب نشده")
                      )}
                    </span>
                    <span className="text-[10.5px] font-semibold text-muted">{tr("including positional forms", "شامل شکل‌های جایگاهی")}</span>
                  </div>
                </fieldset>

                {error ? (
                  <div role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-[12px] font-semibold text-danger">
                    <Icon name="alert" size={15} className="mt-0.5 shrink-0" />
                    {error}
                  </div>
                ) : null}

                <Button type="submit" size="lg" full iconRight={rtl ? "arrowLeft" : "arrowRight"} className="mt-6 h-[52px] text-[14px]" disabled={!packs.length}>
                  {tr("Create project & open the writing table", "ساخت پروژه و بازکردن میز نوشتن")}
                </Button>
                <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-[11px] leading-relaxed text-muted">
                  <Icon name="info" size={12} className="shrink-0" />
                  {tr("Work stays in this tab. Export a project file to save or resume it later.", "کار فقط در همین زبانه می‌ماند. برای ذخیره یا ادامهٔ بعدی، فایل پروژه را خروجی بگیرید.")}
                </p>

                <div className="my-6 flex items-center gap-3">
                  <span className="h-px flex-1 bg-line/80" />
                  <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted">{tr("Or resume", "یا ادامه دهید")}</span>
                  <span className="h-px flex-1 bg-line/80" />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[12.5px] font-extrabold text-ink">{tr("Already have a project file?", "فایل پروژه‌ای دارید؟")}</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{tr("Open a .json project saved earlier — JSON schema v1.", "فایل .json ذخیره‌شده را باز کنید — طرح‌وارهٔ ۱.")}</p>
                  </div>
                  <Button variant="outline" icon="upload" onClick={() => fileRef.current?.click()}>
                    {tr("Import project", "ورود پروژه")}
                  </Button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      void handleImport(file);
                      event.target.value = "";
                    }}
                  />
                </div>
              </form>
            </Card>

            <p className="mt-4 text-center text-[11px] leading-relaxed text-muted">
              {tr(
                "Qalam Studio is free software, MIT-licensed. Your glyphs are never uploaded.",
                "«قلم» نرم‌افزاری آزاد با مجوز MIT است. گلیف‌های شما هرگز آپلود نمی‌شوند.",
              )}
            </p>
          </section>
        </div>
      </div>

      <footer className="relative border-t border-line/80">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-5 py-4 text-[11px] text-muted sm:px-8 xl:px-12">
          <span>© {new Date().getFullYear()} Qalam Studio · v1.0.0</span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>{tr("In-memory state only", "ذخیره‌سازی فقط در حافظه")}</span>
            <span aria-hidden>·</span>
            <span>{tr("Real TTF / OTF / WOFF", "TTF / OTF / WOFF واقعی")}</span>
            <span aria-hidden>·</span>
            <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-moss" /> {tr("Ready offline", "آمادهٔ استفادهٔ آفلاین")}</span>
          </span>
        </div>
      </footer>

      <span className="sr-only" aria-live="polite">
        {rtl ? "زبان رابط فارسی است" : "Interface language is English"}
      </span>
    </div>
  );
}

function Specimen({ script, sample, dir, className }: { script: string; sample: string; dir?: "rtl" | "ltr"; className?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-muted" dir={dir}>
        {script}
      </p>
      <p className={cn("mt-1.5 truncate text-[27px] font-medium leading-tight text-ink sm:text-[30px]", className)} dir={dir ?? "ltr"} style={{ fontFamily: 'Vazirmatn Variable, "Fraunces Variable", Georgia, serif' }}>
        {sample}
      </p>
    </div>
  );
}

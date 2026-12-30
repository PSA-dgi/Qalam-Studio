import { useEffect, useMemo, useRef, useState } from "react";
import { getPack } from "../data/sets";
import { useI18n } from "../i18n";
import { slotsForProject } from "../lib/coverage";
import { buildFont } from "../lib/fontBuilder";
import { textCoverageInfo } from "../lib/validation";
import { glyphKey, requiredForms } from "../lib/unicode";
import { isDrawableCodePoint, isSpaceCodePoint } from "../data/sets";
import { charName } from "../lib/names";
import { cn } from "../lib/cn";
import { useStudio } from "../store/studio";
import { Button, Card, Divider, PageHeader, SectionLabel, textareaClass } from "./ui";
import { Icon } from "./Icon";

const FORMULAS = ["E = mc²", "∫₀∞ e^(−x²) dx = √π/2", "∇·E = ρ/ε₀", "iℏ ∂ψ/∂t = Ĥψ"];

const SYSTEM_STACK = '"Vazirmatn Variable", "Noto Naskh Arabic", "Noto Sans", "DejaVu Sans", Tahoma, sans-serif';

interface PreviewInfo {
  glyphCount: number;
  cmapCount: number;
  buildTimeMs: number;
  gsubFeatures: string[];
  gposFeatures: string[];
}

type PreviewMode = "font" | "compare" | "system";

function initialTextFor(packs: string[]): string {
  if (packs.includes("arabic")) return "سلام دنیا — کتابخانه";
  if (packs.includes("greek")) return "Ξεσκεπάζω την ψυχοφθόρα βδελυγμία.";
  if (packs.includes("cyrillic")) return "Съешь ещё этих мягких французских булок.";
  if (packs.includes("devanagari")) return "नमस्ते दुनिया। यह मेरी हस्तलिखित लिपि है।";
  if (packs.includes("hiragana") || packs.includes("japanese")) return "こんにちは世界。手書きのフォントです。";
  if (packs.includes("hebrew")) return "שָׁלוֹם עוֹלָם";
  if (packs.includes("latin")) return "The quick brown fox jumps over the lazy dog. 0123456789";
  return getPack(packs[0] ?? "")?.sample ?? "Handwriting";
}

export function Preview() {
  const { tr } = useI18n();
  const project = useStudio((s) => s.project);
  const glyphs = useStudio((s) => s.glyphs);
  const openGlyph = useStudio((s) => s.openGlyph);
  const setActiveSet = useStudio((s) => s.setActiveSet);
  const addCustomChar = useStudio((s) => s.addCustomChar);

  const [text, setText] = useState(() => initialTextFor(project?.packs ?? []));
  const [size, setSize] = useState(60);
  const [mode, setMode] = useState<PreviewMode>("compare");
  const [fontFamily, setFontFamily] = useState<string | null>(null);
  const [info, setInfo] = useState<PreviewInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const faceRef = useRef<FontFace | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    if (!project) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    const timer = window.setTimeout(async () => {
      try {
        const result = buildFont(project, glyphs, { ttf: true });
        const family = `QalamPreview${Date.now().toString(36)}${(seqRef.current += 1)}`;
        const buffer = result.ttf.buffer.slice(result.ttf.byteOffset, result.ttf.byteOffset + result.ttf.byteLength) as ArrayBuffer;
        const face = new FontFace(family, buffer);
        await face.load();
        if (cancelled) return;
        document.fonts.add(face);
        if (faceRef.current) {
          try {
            document.fonts.delete(faceRef.current);
          } catch {
            /* the old preview face may already be gone */
          }
        }
        faceRef.current = face;
        setFontFamily(family);
        setInfo({
          glyphCount: result.glyphCount,
          cmapCount: result.cmapCount,
          buildTimeMs: result.buildTimeMs,
          gsubFeatures: result.layout.gsubFeatures,
          gposFeatures: result.layout.gposFeatures,
        });
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      }
    }, 420);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [project, glyphs]);

  useEffect(
    () => () => {
      if (faceRef.current) {
        try {
          document.fonts.delete(faceRef.current);
        } catch {
          /* ignore */
        }
      }
    },
    [],
  );

  const table = useMemo(() => (project ? slotsForProject(project) : null), [project]);
  const sampleItems = useMemo(() => {
    if (!project) return [];
    const items: Array<{ id: string; label: string; tag: string; text: string; formula?: boolean }> = [];
    for (const packId of project.packs) {
      const pack = getPack(packId);
      if (!pack) continue;
      items.push({ id: packId, label: pack.label, tag: pack.sampleLabel, text: pack.sample });
      if (packId === "math") {
        for (const f of FORMULAS) items.push({ id: `formula-${f}`, label: f, tag: tr("Formula", "فرمول"), text: f, formula: true });
      }
    }
    return items;
  }, [project, tr]);

  if (!project || !table) return null;

  const builtStack = `${fontFamily ? `"${fontFamily}", ` : ""}${SYSTEM_STACK}`;
  const placeholder = tr("Type here in any script — Persian, English, Hindi, Hebrew, Thai, math…", "اینجا به هر خطی بنویسید — فارسی، انگلیسی، هندی، عبری، تایلندی، ریاضی…");
  const displayText = text.length ? text : placeholder;
  const coverage = textCoverageInfo(text, project, glyphs);
  const missingUnique = [...new Set(coverage.missing)];
  const hasInk = Object.keys(glyphs).length > 0;

  const openMissing = (cp: number): void => {
    const slots = table.byCodePoint.get(cp);
    if (slots?.length) {
      const target = slots.find((s) => !glyphs[s.key]) ?? slots[0];
      setActiveSet(target.setIds[0]);
      openGlyph(target.key);
      return;
    }
    if (!isDrawableCodePoint(cp) || isSpaceCodePoint(cp)) return;
    const result = addCustomChar(cp);
    if (result.ok) {
      const forms = requiredForms(cp);
      setActiveSet("custom");
      openGlyph(glyphKey(cp, forms[0] ?? "base"));
    }
  };

  const panels = mode === "compare" ? (["font", "system"] as const) : ([mode] as const);

  return (
    <>
      <PageHeader
        eyebrow={tr("Type tester", "آزمایشگر حروف")}
        title={tr("Live preview", "پیش‌نمایش زنده")}
        description={tr(
          "This is not an image: every keystroke is rendered by your browser with a real TTF compiled from the glyphs in this tab. GSUB joining rules, GPOS mark anchors, ligatures and BiDi ordering all come from the exported tables, so what you see here matches the installed font.",
          "این یک تصویر نیست: هر نویسه با یک فایل TTF واقعی که در همین زبانه از گلیف‌های شما ساخته شده رندر می‌شود. قواعد اتصال GSUB، لنگرهای GPOS، لیگاچرها و ترتیب دوجهته همگی از جدول‌های خروجی می‌آیند؛ پس آنچه می‌بینید با فونت نصب‌شده یکسان است.",
        )}
        actions={
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-paper-light/70 px-3 py-1.5 text-[10.5px] font-bold text-ink-soft" aria-live="polite">
            <span className={cn("h-1.5 w-1.5 rounded-full", error ? "bg-danger" : loading ? "animate-pulse-soft bg-gold" : "bg-moss")} aria-hidden />
            {error
              ? tr("Preview build failed", "ساخت پیش‌نمایش ناموفق")
              : loading
                ? tr("Building preview font…", "در حال ساخت فونت پیش‌نمایش…")
                : info
                  ? tr(`Real TTF loaded · ${info.glyphCount} glyphs`, `TTF واقعی بارگذاری شد · ${info.glyphCount} گلیف`)
                  : tr("Preview font", "فونت پیش‌نمایش")}
          </span>
        }
      />

      {error ? (
        <div role="alert" className="mt-5 flex items-start gap-2.5 rounded-2xl border border-danger/25 bg-danger-soft px-4 py-3 text-[12px] font-semibold leading-relaxed text-danger">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{tr(`The preview font could not be built: ${error}`, `فونت پیش‌نمایش ساخته نشد: ${error}`)}</span>
        </div>
      ) : null}

      <Card className="mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/80 bg-paper/35 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={tr("Preview layer", "لایهٔ پیش‌نمایش")}>
            {(
              [
                ["font", tr("Your font", "فونت شما")],
                ["compare", tr("Compare", "مقایسه")],
                ["system", tr("System fallback", "فونت سیستم")],
              ] as Array<[PreviewMode, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={mode === id}
                onClick={() => setMode(id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors",
                  mode === id ? "border-ink bg-ink text-paper-light" : "border-line bg-paper-light/55 text-ink-soft hover:border-ink/25 hover:bg-paper-light",
                )}
              >
                {id === "font" ? <Icon name="sparkle" size={13} /> : id === "system" ? <Icon name="type" size={13} /> : <Icon name="eye" size={13} />}
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 text-[10.5px] font-semibold text-muted">
            <span className="hidden sm:inline">font-size {size}px</span>
            <span className="tnum">{text.length.toLocaleString("en-US")} {tr("characters", "نویسه")}</span>
          </div>
        </div>

        <div className={cn("grid", panels.length === 2 && "md:grid-cols-2")}>
          {panels.map((panel) => {
            const isFont = panel === "font";
            return (
              <div key={panel} className={cn("min-w-0 px-5 py-7 sm:px-7 sm:py-9", panels.length === 2 && !isFont && "border-t border-line/75 md:border-s md:border-t-0 md:border-line/75")}>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted">
                    <span className={cn("h-1.5 w-1.5 rounded-full", isFont ? "bg-rust" : "bg-ink/25")} aria-hidden />
                    {isFont ? tr("Your font", "فونت شما") : tr("System fallback", "فونت سیستم")}
                  </span>
                  {isFont ? (
                    <span className="text-[10px] font-semibold text-muted">{fontFamily ? tr("loaded from generated TTF", "بارگذاری از TTF ساخته‌شده") : tr("building…", "در حال ساخت…")}</span>
                  ) : (
                    <span className="text-[10px] font-semibold text-muted">{tr("separate reference stack", "پشتهٔ مرجع جداگانه")}</span>
                  )}
                </div>
                <div
                  dir="auto"
                  lang="und"
                  className={cn("whitespace-pre-wrap break-words", !text.trim() && "text-muted/55")}
                  style={{
                    fontFamily: isFont ? builtStack : SYSTEM_STACK,
                    fontWeight: isFont ? 400 : 500,
                    fontSize: `${size}px`,
                    lineHeight: 1.6,
                    unicodeBidi: "plaintext",
                    overflowWrap: "anywhere",
                  }}
                >
                  {displayText}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <SectionLabel>{tr("Type your own text", "متن خود را بنویسید")}</SectionLabel>
            <span className="text-[10.5px] font-semibold text-muted">{tr("BiDi-aware · Press sample chips to try scripts", "آگاه به دوجهته · برای آزمودن خط‌ها نمونه‌ها را بزنید")}</span>
          </div>
          <label htmlFor="preview-text" className="sr-only">
            {tr("Text to preview", "متن برای پیش‌نمایش")}
          </label>
          <textarea
            id="preview-text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={4}
            dir="auto"
            spellCheck={false}
            placeholder={placeholder}
            className={cn(textareaClass, "mt-3 resize-y font-medium")}
            lang="und"
          />
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
            <label htmlFor="preview-size" className="flex flex-1 items-center gap-3">
              <span className="shrink-0 text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-muted">{tr("Size", "اندازه")}</span>
              <input id="preview-size" type="range" min={24} max={132} step={2} value={size} onChange={(event) => setSize(Number(event.target.value))} className="min-w-0 flex-1" />
              <span className="w-12 shrink-0 text-end text-[11.5px] font-bold text-ink tnum">{size}px</span>
            </label>
            <Button
              variant="ghost"
              size="sm"
              icon="x"
              disabled={!text}
              onClick={() => setText("")}
            >
              {tr("Clear text", "پاک‌کردن متن")}
            </Button>
          </div>

          <Divider className="my-4" />

          {!hasInk ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-gold/30 bg-gold-soft/60 px-3.5 py-3 text-[11.5px] leading-relaxed text-[#6c531f]">
              <Icon name="info" size={15} className="mt-0.5 shrink-0" />
              <span>
                {tr(
                  "No glyphs are captured yet, so the compiled font only contains .notdef and space glyphs. Draw characters in the Character map or Draw tabs; this preview reloads automatically after each change.",
                  "هنوز گلیفی ثبت نشده؛ فونت ساخته‌شده فقط .notdef و فاصله دارد. نویسه‌ها را در نقشهٔ نویسه‌ها یا طراحی رسم کنید؛ این پیش‌نمایش پس از هر تغییر خودکار بازبارگذاری می‌شود.",
                )}
              </span>
            </div>
          ) : null}

          <div className="mt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionLabel>{tr("Coverage for this sample", "پوشش این نمونه")}</SectionLabel>
              <span className="text-[10.5px] font-semibold text-muted tnum">
                {coverage.covered.length} {tr("covered", "پوشش‌داده‌شده")} · {missingUnique.length} {tr("missing characters", "نویسهٔ ناموجود")}
              </span>
            </div>
            {missingUnique.length === 0 ? (
              <p className="mt-2 flex items-start gap-2 rounded-xl border border-moss/20 bg-moss-soft/55 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-moss">
                <Icon name="check" size={15} className="mt-0.5 shrink-0" />
                {text.trim()
                  ? tr("Every character in this sample is covered by captured glyph slots.", "همهٔ نویسه‌های این نمونه با جایگاه‌های ثبت‌شده پوشش داده شده‌اند.")
                  : tr("Type something to check character coverage.", "برای بررسی پوشش نویسه‌ها چیزی بنویسید.")}
              </p>
            ) : (
              <>
                <p className="mt-2 text-[11px] leading-relaxed text-muted">
                  {tr("These characters are not drawn yet (or belong to a script pack that is not enabled). Click a chip to open the matching capture slot.", "این نویسه‌ها هنوز رسم نشده‌اند (یا به بستهٔ خطی فعال‌نشده تعلق دارند). برای بازکردن جایگاه ثبت، روی یکی از تراشه‌ها بزنید.")}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {missingUnique.slice(0, 26).map((cp) => (
                    <button
                      key={cp}
                      type="button"
                      onClick={() => openMissing(cp)}
                      title={`${charName(cp)} · U+${cp.toString(16).toUpperCase().padStart(4, "0")}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-warn/25 bg-warn-soft/70 px-2 py-1 text-[11.5px] font-bold text-warn transition-colors hover:border-warn/45 hover:bg-warn-soft"
                    >
                      <span className="font-sans text-[15px] font-semibold leading-none" dir="auto">{isDrawableCodePoint(cp) && !isSpaceCodePoint(cp) ? String.fromCodePoint(cp) : "�"}</span>
                      <span className="font-mono text-[9.5px]">U+{cp.toString(16).toUpperCase().padStart(4, "0")}</span>
                    </button>
                  ))}
                  {missingUnique.length > 26 ? <span className="inline-flex items-center rounded-lg border border-line px-2 py-1 text-[10.5px] font-semibold text-muted">+{missingUnique.length - 26} {tr("more", "بیشتر")}</span> : null}
                </div>
              </>
            )}
          </div>
          <p className="mt-4 text-[10.5px] leading-relaxed text-muted">
            {tr("Preview builds are debounced for 420 ms while you draw. Typing here never edits glyphs and never leaves the tab.", "ساخت پیش‌نمایش هنگام رسم با تأخیر ۴۲۰ میلی‌ثانیه‌ای انجام می‌شود. تایپ در اینجا گلیف‌ها را تغییر نمی‌دهد و از زبانه خارج نمی‌شود.")}
          </p>
        </Card>

        <Card className="flex min-h-0 flex-col p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <SectionLabel>{tr("Samples from enabled packs", "نمونه‌ها از بسته‌های فعال")}</SectionLabel>
            <span className="text-[10.5px] font-semibold text-muted tnum">{sampleItems.length}</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            {tr("Click a sample to load it into the tester. Formulas are plain text with real math glyphs; no MATH table is used.", "برای بارگذاری در آزمایشگر روی نمونه‌ای بزنید. فرمول‌ها متن ساده با گلیف‌های واقعی ریاضی‌اند؛ جدول MATH استفاده نمی‌شود.")}
          </p>
          <div className="thin-scrollbar mt-3 max-h-[25rem] space-y-2 overflow-y-auto pe-1.5">
            {sampleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setText(item.text)}
                className={cn(
                  "block w-full rounded-2xl border px-3.5 py-3 text-start transition-all duration-200 hover:-translate-y-0.5",
                  item.formula ? "border-gold/25 bg-gold-soft/35 hover:border-gold/45" : "border-line bg-paper-light/50 hover:border-ink/25 hover:bg-paper-light",
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">{item.formula ? tr("Formula", "فرمول") : item.tag}</span>
                  {item.formula ? <Icon name="code" size={12} className="shrink-0 text-gold" /> : null}
                </span>
                <span
                  className={cn("mt-1.5 block truncate text-[17px] leading-snug text-ink", item.formula && "font-display")}
                  dir="auto"
                  style={{ fontFamily: '"Vazirmatn Variable", "Noto Naskh Arabic", "Fraunces Variable", serif' }}
                >
                  {item.formula ? item.label : item.text}
                </span>
              </button>
            ))}
          </div>
          <div className="mt-4 border-t border-line/70 pt-3">
            {info ? (
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
                <span className="flex justify-between gap-2"><span className="text-muted">{tr("Glyphs in preview", "گلیف در پیش‌نمایش")}</span><strong className="text-ink tnum">{info.glyphCount}</strong></span>
                <span className="flex justify-between gap-2"><span className="text-muted">{tr("Cmap entries", "ورودی cmap")}</span><strong className="text-ink tnum">{info.cmapCount}</strong></span>
                <span className="flex justify-between gap-2"><span className="text-muted">{tr("GSUB features", "ویژگی‌های GSUB")}</span><strong className="text-ink">{info.gsubFeatures.length || "—"}</strong></span>
                <span className="flex justify-between gap-2"><span className="text-muted">{tr("GPOS features", "ویژگی‌های GPOS")}</span><strong className="text-ink">{info.gposFeatures.length || "—"}</strong></span>
              </div>
            ) : (
              <p className="text-[11px] text-muted">{tr("Preview stats appear after the first build.", "آمار پس از نخستین ساخت نمایش داده می‌شود.")}</p>
            )}
          </div>
        </Card>
      </div>

      <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
        <Icon name="info" size={13} className="mt-0.5 shrink-0" />
        {tr(
          "Without a drawn glyph the browser shows the .notdef box for that character; the comparison panel shows the same text in a different font. Arabic/Persian text is shaped right-to-left, Devanagari clusters are reordered by the browser shaper, and mixed-direction lines use their first strong character.",
          "بدون گلیف رسم‌شده، مرورگر برای آن نویسه جعبهٔ .notdef را نشان می‌دهد؛ پنل مقایسه همان متن را با فونتی دیگر نمایش می‌دهد. متن فارسی/عربی راست‌به‌چپ شکل می‌گیرد، خوشه‌های دواناگری توسط شکل‌دهندهٔ مرورگر بازچینش می‌شوند و خطوط ترکیبی جهت را از نخستین نویسهٔ قوی می‌گیرند.",
        )}
      </p>
    </>
  );
}


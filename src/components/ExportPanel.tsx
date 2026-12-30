import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { buildCssSnippet, buildFont, fileStemFor, type FontBuildResult } from "../lib/fontBuilder";
import { downloadBytes, downloadText, formatBytes } from "../lib/download";
import { makeExportZip } from "../lib/exportBundle";
import { buildProjectFile } from "../lib/projectIO";
import { cn } from "../lib/cn";
import { useStudio } from "../store/studio";
import { notify } from "../store/toast";
import type { LayoutOptions } from "../types";
import { Badge, Button, Card, Divider, PageHeader, SectionLabel, Switch } from "./ui";
import { Icon, type IconName } from "./Icon";

type OptionalFormat = "otf" | "woff";

const AUTOMATION: Array<{ key: keyof LayoutOptions; icon: IconName; en: string; fa: string; description: string }> = [
  { key: "autoLigatures", icon: "sparkle", en: "Standard ligatures (liga)", fa: "لیگاچرهای استاندارد (liga)", description: "Builds fi, fl, ff, ffi and ffl from drawn f/i/l outlines when every component is present." },
  { key: "autoConjuncts", icon: "layers", en: "Indic conjuncts & half forms", fa: "پیوندها و نیم‌شکل‌های هندی", description: "Builds half-form ligatures, curated akhn ligatures and nukta compositions for Indic packs." },
  { key: "autoKerning", icon: "move", en: "Optical kerning pairs", fa: "جفت‌های کرنینگ اپتیکی", description: "Adds a curated Latin pair list to GPOS kern and the legacy kern table." },
  { key: "autoMarks", icon: "type", en: "Mark positioning (GPOS mark)", fa: "جایگذاری نشانه‌ها (GPOS mark)", description: "Builds mark-to-base anchors for drawn nonspacing marks. Turn off only for a cmap-only test font; complex scripts need this." },
];

export function ExportPanel() {
  const { tr, rtl } = useI18n();
  const project = useStudio((s) => s.project);
  const glyphs = useStudio((s) => s.glyphs);
  const setOption = useStudio((s) => s.setOption);
  const runSeqRef = useRef(0);
  const [formats, setFormats] = useState<Record<OptionalFormat, boolean>>({ otf: true, woff: true });
  const [result, setResult] = useState<FontBuildResult | null>(null);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setResult(null);
    setError("");
    setBuilding(false);
    runSeqRef.current += 1;
  }, [project, glyphs, formats]);

  const drawnCount = useMemo(() => Object.values(glyphs).filter((g) => g.strokes.length > 0).length, [glyphs]);
  const zipBundle = useMemo(() => (result && project ? makeExportZip(project, glyphs, result) : null), [result, project, glyphs]);

  if (!project) return null;

  const fileStem = fileStemFor(project);
  const css = result ? buildCssSnippet(project, result) : "";

  const toggleFormat = (id: OptionalFormat): void => setFormats((prev) => ({ ...prev, [id]: !prev[id] }));

  const runBuild = (): void => {
    if (!project || building || drawnCount === 0) return;
    setBuilding(true);
    setError("");
    const seq = (runSeqRef.current += 1);
    window.setTimeout(() => {
      try {
        const built = buildFont(project, glyphs, { ttf: true, otf: formats.otf, woff: formats.woff });
        if (seq !== runSeqRef.current) return;
        setResult(built);
        setBuilding(false);
        notify(
          tr(`Built ${built.formats.join(" + ")}: ${built.glyphCount} glyphs, ${built.cmapCount} cmap entries in ${built.buildTimeMs} ms.`, `${built.formats.join(" + ")} ساخته شد: ${built.glyphCount} گلیف، ${built.cmapCount} ورودی cmap در ${built.buildTimeMs} میلی‌ثانیه.`),
          "success",
        );
      } catch (err) {
        if (seq !== runSeqRef.current) return;
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        setBuilding(false);
        notify(tr(`Font build failed: ${message}`, `ساخت فونت ناموفق بود: ${message}`), "error");
      }
    }, 40);
  };

  const saveProject = (): void => {
    downloadText(buildProjectFile(project, glyphs), `${fileStem}.qalam.json`, "application/json");
    notify(tr("Project JSON exported. Import it from the sidebar or welcome screen to resume.", "فایل JSON پروژه خروجی گرفته شد. برای ادامه از نوار کناری یا صفحهٔ آغازین وارد کنید."), "success");
  };

  return (
    <>
      <PageHeader
        eyebrow={tr("Delivery", "تحویل")}
        title={tr("Export", "خروجی")}
        description={tr(
          "Compile this project into real, installable font files without leaving the tab. TTF is always the primary build; OTF (CFF) and WOFF 1.0 are optional companions. Every download is produced from the glyphs in memory right now, and the ZIP includes a CSS example, a README, a license/metadata file and the editable project source.",
          "این پروژه را بدون خروج از زبانه به فایل‌های واقعی و قابل نصب فونت تبدیل کنید. TTF همیشه خروجی اصلی است؛ OTF (CFF) و WOFF 1.0 همراهان اختیاری‌اند. هر دانلود از گلیف‌های همین لحظهٔ حافظه ساخته می‌شود و بستهٔ ZIP شامل نمونهٔ CSS، راهنما، فایل مجوز/فراداده و منبع قابل‌ویرایش پروژه است.",
        )}
        actions={
          <Button variant="outline" icon="save" onClick={saveProject}>
            {tr("Save project JSON", "ذخیرهٔ JSON پروژه")}
          </Button>
        }
      />

      {drawnCount === 0 ? (
        <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-gold/30 bg-gold-soft/60 px-4 py-3.5 text-[12px] leading-relaxed text-[#6c531f]">
          <Icon name="info" size={16} className="mt-0.5 shrink-0" />
          <span>
            {tr(
              "No drawn glyphs are stored yet. A font containing only .notdef and automatic spaces can still be built for testing, but it will not render words. Draw at least one glyph first.",
              "هنوز هیچ گلیف ترسیم‌شده‌ای ذخیره نشده است. فونتی که فقط .notdef و فاصله‌های خودکار دارد برای آزمایش ساخته می‌شود، اما واژه‌ها را نمایش نمی‌دهد. ابتدا دست‌کم یک گلیف رسم کنید.",
            )}
          </span>
        </div>
      ) : null}

      <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
        <div className="space-y-4">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionLabel>{tr("Formats to compile", "قالب‌های خروجی")}</SectionLabel>
              <span className="text-[10.5px] font-semibold text-muted">{tr("TTF is always included", "TTF همیشه همراه است")}</span>
            </div>
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              <FormatOption
                checked
                locked
                icon="file"
                title="TrueType"
                extension=".ttf"
                badge={tr("Primary", "اصلی")}
                description={tr("Real glyf/loca, cmap format 4 + 12, head/hhea/hmtx/maxp/name/OS/2/post, GSUB, GPOS, GDEF and kern tables.", "خروجی اصلی با glyf/loca واقعی، cmap قالب ۴ و ۱۲، جدول‌های سرصفحه و معیارها، و GSUB، GPOS، GDEF و kern.")}
              />
              <FormatOption
                checked={formats.otf}
                onToggle={() => toggleFormat("otf")}
                icon="layers"
                title="OpenType (CFF)"
                extension=".otf"
                description={tr("CFF outlines from opentype.js with the same GSUB/GPOS/GDEF tables injected into the SFNT.", "خطوط CFF با opentype.js و همان جدول‌های GSUB/GPOS/GDEF تزریق‌شده در SFNT.")}
              />
              <FormatOption
                checked={formats.woff}
                onToggle={() => toggleFormat("woff")}
                icon="globe"
                title="WOFF 1.0"
                extension=".woff"
                description={tr("Per-table zlib compression of the built TTF, ready for @font-face and older web pipelines.", "فشرده‌سازی zlib هر جدول از TTF ساخته‌شده، آمادهٔ @font-face و وب.")}
              />
              <FormatOption
                checked={false}
                unavailable
                icon="alert"
                title="WOFF 2.0"
                extension=".woff2"
                badge={tr("Not generated", "تولید نمی‌شود")}
                description={tr("Browser-side WOFF 2 requires a native/WASM Brotli transform outside this bundle. Compress the exported TTF externally if you need it.", "WOFF 2 در مرورگر به تبدیل Brotli بومی/واسم خارج از این بسته نیاز دارد. در صورت نیاز TTF خروجی را بیرون از اینجا فشرده کنید.")}
              />
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/75 bg-paper/40 px-3.5 py-3">
              <div>
                <p className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-muted">{tr("Project snapshot", "نمای کلی پروژه")}</p>
                <p className="mt-1 text-[12px] font-semibold text-ink">
                  {project.meta.familyName} {project.meta.styleName} · v{project.meta.version} · {tr("output stem", "نام پایه")} <span className="font-mono text-[11px]">{fileStem}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="rust">{drawnCount} {tr("drawn glyphs", "گلیف ترسیم‌شده")}</Badge>
                <Badge>{project.options.inkWidth} {tr("ink units", "واحد مرکب")}</Badge>
                <Badge tone={project.options.pressure ? "moss" : "neutral"}>{project.options.pressure ? tr("pressure on", "فشار روشن") : tr("fixed width", "عرض ثابت")}</Badge>
                <Badge>{Object.keys(glyphs).length} {tr("stored records", "رکورد ذخیره‌شده")}</Badge>
              </div>
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <SectionLabel>{tr("Layout automation", "اتوماسیون چیدمان")}</SectionLabel>
              <span className="text-[10.5px] font-semibold text-muted">{tr("Applied at build time", "هنگام ساخت اعمال می‌شود")}</span>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {AUTOMATION.map((item) => (
                <div key={item.key} className="rounded-2xl border border-line/75 bg-paper-light/45 p-3.5">
                  <div className="mb-2 flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-paper-light text-rust">
                      <Icon name={item.icon} size={14} />
                    </span>
                    <SectionLabel className="text-[10px]">{tr("Engine", "موتور")}</SectionLabel>
                  </div>
                  <Switch
                    checked={Boolean(project.options[item.key])}
                    onChange={(next) => setOption(item.key, next as never)}
                    label={rtl ? item.fa : item.en}
                    description={item.description}
                  />
                </div>
              ))}
            </div>
            <p className="mt-3 text-[10.5px] leading-relaxed text-muted">
              {tr(
                "Automation never invents invisible glyphs: a ligature is generated only when every component is drawn, and a script whose prerequisites are missing is reported as a warning in Validate rather than silently claimed.",
                "اتوماسیون هرگز گلیف نامرئی نمی‌سازد: لیگاچر تنها وقتی ساخته می‌شود که همهٔ اجزا رسم شده باشند و خطی که پیش‌نیازش کم است در بخش اعتبارسنجی به‌عنوان هشدار گزارش می‌شود.",
              )}
            </p>
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <SectionLabel>{tr("Build", "ساخت")}</SectionLabel>
                <p className="mt-1 text-[12px] font-semibold text-ink">{tr("Compile from the current in-memory glyphs.", "ساخت از گلیف‌های کنونی در حافظه.")}</p>
              </div>
              <Button size="lg" icon={building ? "shield" : "download"} onClick={runBuild} disabled={building || drawnCount === 0} aria-busy={building}>
                {building ? tr("Compiling…", "در حال ساخت…") : tr("Build real font files", "ساخت فایل‌های واقعی فونت")}
              </Button>
            </div>
            <p className="mt-2.5 text-[10.5px] leading-relaxed text-muted">
              {tr(
                "Everything is calculated locally. The TTF build, optional CFF conversion and WOFF compression run in this tab; changing any glyph or automation option clears the result so downloads always match the current project.",
                "همه‌چیز به‌صورت محلی محاسبه می‌شود. ساخت TTF، تبدیل اختیاری CFF و فشرده‌سازی WOFF در همین زبانه اجرا می‌شوند؛ با تغییر هر گلیف یا گزینهٔ اتوماسیون، نتیجه پاک می‌شود تا دانلودها همیشه با پروژهٔ کنونی یکسان باشند.",
              )}
            </p>
            {error ? (
              <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-2xl border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12px] font-semibold leading-relaxed text-danger">
                <Icon name="alert" size={15} className="mt-0.5 shrink-0" />
                {tr(`Font build failed: ${error}`, `ساخت فونت ناموفق بود: ${error}`)}
              </div>
            ) : null}
          </Card>
        </div>

        <div className="space-y-4">
          {result ? (
            <>
              <Card className="overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line/80 bg-moss-soft/45 px-5 py-4 sm:px-6">
                  <div>
                    <p className="eyebrow text-moss">{tr("Build complete", "ساخت کامل شد")}</p>
                    <h2 className="mt-1 font-display text-[25px] font-semibold leading-tight tracking-[-0.02em] text-ink">{result.fileStem}</h2>
                    <p className="mt-1 text-[11.5px] font-semibold text-ink-soft">
                      {result.glyphCount} {tr("glyphs", "گلیف")} · {result.cmapCount} cmap · {result.buildTimeMs} ms · {result.formats.join(" + ")}
                    </p>
                  </div>
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-moss/20 bg-paper-light text-moss">
                    <Icon name="check" size={19} />
                  </span>
                </div>
                <div className="space-y-2 p-5 sm:p-6">
                  <FileRow
                    icon="file"
                    title={`${result.fileStem}.ttf`}
                    description={tr("TrueType — install this on desktop or use it on the web.", "TrueType — روی سیستم نصب یا در وب استفاده کنید.")}
                    bytes={formatBytes(result.ttf.length)}
                    primary
                    onDownload={() => {
                      downloadBytes(result.ttf, `${result.fileStem}.ttf`, "font/ttf");
                      notify(tr("TTF download started.", "دانلود TTF آغاز شد."), "success");
                    }}
                    downloadLabel={tr("Download TTF", "دانلود TTF")}
                  />
                  {result.otf ? (
                    <FileRow
                      icon="layers"
                      title={`${result.fileStem}.otf`}
                      description={tr("OpenType CFF companion, same shaping tables.", "همراه OpenType CFF با همان جدول‌های شکل‌دهی.")}
                      bytes={formatBytes(result.otf.length)}
                      onDownload={() => {
                        downloadBytes(result.otf!, `${result.fileStem}.otf`, "font/otf");
                        notify(tr("OTF download started.", "دانلود OTF آغاز شد."), "success");
                      }}
                      downloadLabel={tr("Download OTF", "دانلود OTF")}
                    />
                  ) : null}
                  {result.woff ? (
                    <FileRow
                      icon="globe"
                      title={`${result.fileStem}.woff`}
                      description={tr("WOFF 1.0 web font, zlib-compressed per table.", "فونت وب WOFF 1.0 با فشرده‌سازی zlib هر جدول.")}
                      bytes={formatBytes(result.woff.length)}
                      onDownload={() => {
                        downloadBytes(result.woff!, `${result.fileStem}.woff`, "font/woff");
                        notify(tr("WOFF download started.", "دانلود WOFF شد."), "success");
                      }}
                      downloadLabel={tr("Download WOFF", "دانلود WOFF")}
                    />
                  ) : null}
                  {zipBundle ? (
                    <FileRow
                      icon="download"
                      title={zipBundle.zipName}
                      description={tr("Complete kit: fonts, CSS example, README, LICENSE.txt, metadata.json and project.qalam.json.", "بستهٔ کامل: فونت‌ها، نمونهٔ CSS، README، LICENSE.txt، metadata.json و project.qalam.json.")}
                      bytes={formatBytes(zipBundle.bytes.length)}
                      accent
                      onDownload={() => {
                        downloadBytes(zipBundle.bytes, zipBundle.zipName, "application/zip");
                        notify(tr("ZIP kit download started.", "دانلود بستهٔ ZIP آغاز شد."), "success");
                      }}
                      downloadLabel={tr("Download ZIP kit", "دانلود بستهٔ ZIP")}
                    />
                  ) : null}
                </div>
                {result.errors.length ? (
                  <div className="mx-5 mb-5 flex items-start gap-2 rounded-2xl border border-warn/25 bg-warn-soft/60 px-3.5 py-3 text-[11.5px] leading-relaxed text-warn sm:mx-6">
                    <Icon name="alert" size={14} className="mt-0.5 shrink-0" />
                    <span>{result.errors.join(" · ")}</span>
                  </div>
                ) : null}
              </Card>

              <Card className="p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <SectionLabel>{tr("OpenType tables & features", "جدول‌ها و ویژگی‌های OpenType")}</SectionLabel>
                  <Badge tone="dark">{result.formats.join(" · ")}</Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {result.tables.map((table) => (
                    <span key={table} className="rounded-md border border-line bg-paper/50 px-2 py-1 font-mono text-[10px] font-bold text-ink-soft">{table}</span>
                  ))}
                </div>
                <Divider className="my-4" />
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[11.5px]">
                  <Stat label="GSUB" value={result.layout.gsubFeatures.join(", ") || "—"} />
                  <Stat label="GPOS" value={result.layout.gposFeatures.join(", ") || "—"} />
                  <Stat label={tr("GSUB scripts", "خط‌های GSUB")} value={result.layout.gsubScripts.join(", ") || "—"} />
                  <Stat label={tr("GPOS scripts", "خط‌های GPOS")} value={result.layout.gposScripts.join(", ") || "—"} />
                  <Stat label={tr("Kerning pairs", "جفت‌های کرنینگ")} value={String(result.layout.kernPairs.length)} />
                  <Stat label={tr("Synthetic glyphs", "گلیف‌های ساخته‌شده")} value={String(result.layout.syntheticCount)} />
                </dl>
                <p className="mt-3 text-[10.5px] leading-relaxed text-muted">
                  {tr(
                    "Synthetic glyphs are ligatures, half forms, conjuncts and automatic spaces generated from your drawings. The full table manifest and per-script notes are written into the ZIP README.txt.",
                    "گلیف‌های ساخته‌شده شامل لیگاچرها، نیم‌شکل‌ها، پیوندها و فاصله‌های خودکارند که از رسم‌های شما تولید شده‌اند. فهرست کامل جدول‌ها و یادداشت‌های هر خط در README.txt بستهٔ ZIP نوشته می‌شود.",
                  )}
                </p>
              </Card>

              <Card className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SectionLabel>{tr("@font-face example", "نمونهٔ @font-face")}</SectionLabel>
                  <Button
                    variant="outline"
                    size="sm"
                    icon="code"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(css);
                        notify(tr("CSS copied to clipboard.", "CSS در حافظهٔ موقت کپی شد."), "success");
                      } catch {
                        notify(tr("Clipboard is unavailable here — select the CSS below and copy it manually.", "حافظهٔ موقت در دسترس نیست — CSS زیر را انتخاب و دستی کپی کنید."), "error");
                      }
                    }}
                  >
                    {tr("Copy CSS", "کپی CSS")}
                  </Button>
                </div>
                <pre className="thin-scrollbar mt-3 max-h-[17rem] overflow-auto rounded-2xl border border-line bg-[#1c1b18] p-4 font-mono text-[10.8px] leading-relaxed text-paper/85" dir="ltr">
                  <code>{css}</code>
                </pre>
                <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                  {tr(
                    "Keep the CSS next to the exported font files. The same file is included in the ZIP exactly as shown.",
                    "فایل CSS را کنار فایل‌های خروجی فونت نگه دارید. همین فایل دقیقاً در بستهٔ ZIP نیز هست.",
                  )}
                </p>
              </Card>
            </>
          ) : (
            <Card className="flex min-h-[22rem] flex-col items-center justify-center px-6 py-12 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-line bg-paper-light text-rust">
                <Icon name="download" size={24} />
              </span>
              <h2 className="mt-4 font-display text-[25px] font-semibold tracking-[-0.02em] text-ink">{tr("No build yet", "هنوز ساخته نشده")}</h2>
              <p className="mx-auto mt-2 max-w-sm text-[12.5px] leading-relaxed text-ink-soft">
                {tr(
                  "Choose the companion formats and build. Your downloads appear here with file sizes, table details and a ready-to-use @font-face block.",
                  "قالب‌های همراه را انتخاب و ساخته کنید. دانلودها همراه با اندازهٔ فایل‌ها، جزئیات جدول‌ها و یک بلوک @font-face آماده اینجا ظاهر می‌شوند.",
                )}
              </p>
              <p className="mt-5 flex items-center gap-1.5 text-[10.5px] font-semibold text-muted">
                <Icon name="shield" size={13} className="text-moss" />
                {tr("Output is deterministic for the same project state.", "برای حالت یکسان پروژه، خروجی قطعی و یکسان است.")}
              </p>
            </Card>
          )}

          <Card className="p-5 sm:p-6">
            <SectionLabel>{tr("Saving & resuming", "ذخیره و ادامه")}</SectionLabel>
            <p className="mt-2 text-[11.5px] leading-relaxed text-ink-soft">
              {tr(
                "Qalam Studio keeps everything in memory for this tab only. Export the project JSON before closing or reloading; import it from the sidebar or the welcome screen to continue exactly where you left off. No account, upload, cookie, localStorage or IndexedDB is used.",
                "«قلم» همه‌چیز را فقط در حافظهٔ همین زبانه نگه می‌دارد. پیش از بستن یا بازبارگذاری، JSON پروژه را خروجی بگیرید و برای ادامه از نوار کناری یا صفحهٔ آغازین واردش کنید. هیچ حساب، آپلود، کوکی، localStorage یا IndexedDB به کار نمی‌رود.",
              )}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" icon="save" onClick={saveProject}>
                {tr("Save project JSON", "ذخیرهٔ JSON پروژه")}
              </Button>
              <Badge tone="moss">{tr("No backend", "بدون سرور")}</Badge>
              <Badge tone="moss">{tr("No database", "بدون پایگاه داده")}</Badge>
              <Badge tone="moss">{tr("Offline capable", "قابل استفادهٔ آفلاین")}</Badge>
            </div>
          </Card>
        </div>
      </div>
      <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
        <Icon name="info" size={13} className="mt-0.5 shrink-0" />
        {tr(
          "The exported TTF is a real TrueType font with checksummed tables, not a renamed collection or an image. If your operating system refuses a file, open Validate to see the build report. License compliance for exported fonts is the designer's responsibility.",
          "فایل TTF خروجی یک فونت واقعی TrueType با جدول‌های دارای جمع کنترلی است، نه مجموعه‌ای تغییرنام‌یافته یا تصویر. اگر سیستم‌عامل فایل را نپذیرفت، گزارش ساخت را در بخش اعتبارسنجی ببینید. رعایت مجوز فونت‌های خروجی بر عهدهٔ طراح است.",
        )}
      </p>
    </>
  );
}

function FormatOption({
  checked,
  locked,
  unavailable,
  icon,
  title,
  extension,
  badge,
  description,
  onToggle,
}: {
  checked: boolean;
  locked?: boolean;
  unavailable?: boolean;
  icon: IconName;
  title: string;
  extension: string;
  badge?: string;
  description: string;
  onToggle?: () => void;
}) {
  return (
    <label
      className={cn(
        "flex items-start gap-3 rounded-2xl border px-3.5 py-3.5 transition-colors",
        unavailable ? "cursor-not-allowed border-line/70 bg-paper/30 opacity-75" : locked ? "border-rust/35 bg-rust-soft/35" : checked ? "cursor-pointer border-rust/35 bg-rust-soft/35 hover:border-rust/50" : "cursor-pointer border-line bg-paper-light/45 hover:border-ink/25 hover:bg-paper-light",
      )}
    >
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 shrink-0"
        checked={checked}
        disabled={locked || unavailable}
        onChange={() => onToggle?.()}
        aria-label={`${title} (${extension})`}
      />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-extrabold text-ink">
            <Icon name={icon} size={14} className="text-rust" />
            {title} <span className="font-mono text-[10.5px] font-semibold text-muted">{extension}</span>
          </span>
          {badge ? <Badge tone={unavailable ? "neutral" : "rust"}>{badge}</Badge> : null}
        </span>
        <span className="mt-1.5 block text-[11px] leading-relaxed text-ink-soft">{description}</span>
      </span>
    </label>
  );
}

function FileRow({
  icon,
  title,
  description,
  bytes,
  primary,
  accent,
  downloadLabel,
  onDownload,
}: {
  icon: IconName;
  title: string;
  description: string;
  bytes: string;
  primary?: boolean;
  accent?: boolean;
  downloadLabel: string;
  onDownload: () => void;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3 rounded-2xl border px-3.5 py-3.5", primary ? "border-rust/30 bg-rust-soft/30" : accent ? "border-moss/25 bg-moss-soft/35" : "border-line/75 bg-paper-light/45")}>
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full border bg-paper-light", primary ? "border-rust/25 text-rust" : accent ? "border-moss/25 text-moss" : "border-line text-ink-soft")}>
        <Icon name={icon} size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-all text-[12px] font-extrabold leading-snug text-ink">{title}</p>
        <p className="mt-0.5 text-[10.8px] leading-relaxed text-muted">{description}</p>
        <p className="mt-1 font-mono text-[10px] font-bold text-ink-soft">{bytes}</p>
      </div>
      <Button variant={accent ? "dark" : primary ? "primary" : "outline"} size="sm" icon="download" onClick={onDownload} className="self-center">
        {downloadLabel}
      </Button>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 border-b border-line/60 pb-2">
      <dt className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-muted">{label}</dt>
      <dd className="mt-1 break-words text-[11.5px] font-bold text-ink">{value}</dd>
    </div>
  );
}


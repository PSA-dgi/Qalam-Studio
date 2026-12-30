import { useEffect, useMemo, useRef, useState } from "react";
import type { FontBuildIssue } from "../types";
import { useI18n } from "../i18n";
import { validateProject, type MissingGlyphInfo, type ValidationCheck, type ValidationReport } from "../lib/validation";
import { cn } from "../lib/cn";
import { useStudio } from "../store/studio";
import { Badge, Button, Card, Divider, EmptyState, PageHeader, ProgressBar, SectionLabel } from "./ui";
import { Icon, type IconName } from "./Icon";

interface MissingGroup {
  key: string;
  label: string;
  setId: string;
  packId: string;
  items: MissingGlyphInfo[];
}

function groupMissing(missing: MissingGlyphInfo[]): MissingGroup[] {
  const map = new Map<string, MissingGroup>();
  for (const m of missing) {
    const key = `${m.packId}:${m.setId}:${m.form}`;
    const g = map.get(key) ?? { key, label: m.setLabel, setId: m.setId, packId: m.packId, items: [] };
    g.items.push(m);
    map.set(key, g);
  }
  return [...map.values()];
}

const SEVERITY_META: Record<FontBuildIssue["severity"], { tone: "danger" | "warn" | "neutral"; icon: IconName; en: string; fa: string }> = {
  error: { tone: "danger", icon: "x", en: "Error", fa: "خطا" },
  warning: { tone: "warn", icon: "alert", en: "Warning", fa: "هشدار" },
  info: { tone: "neutral", icon: "info", en: "Note", fa: "یادداشت" },
};

const CHECK_META: Record<ValidationCheck["status"], { tone: "moss" | "warn" | "danger"; icon: IconName; en: string; fa: string }> = {
  pass: { tone: "moss", icon: "check", en: "Pass", fa: "قبول" },
  warn: { tone: "warn", icon: "alert", en: "Review", fa: "بازبینی" },
  fail: { tone: "danger", icon: "x", en: "Fail", fa: "رد" },
};

export function Validate() {
  const { tr, rtl } = useI18n();
  const project = useStudio((s) => s.project);
  const glyphs = useStudio((s) => s.glyphs);
  const openGlyph = useStudio((s) => s.openGlyph);
  const setActiveSet = useStudio((s) => s.setActiveSet);
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [running, setRunning] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const runSeq = useRef(0);

  const run = (): void => {
    if (!project) return;
    const seq = (runSeq.current += 1);
    setRunning(true);
    window.setTimeout(() => {
      const result = validateProject(project, glyphs);
      if (runSeq.current !== seq) return;
      setReport(result);
      setRunning(false);
    }, 60);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => run(), 320);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, glyphs]);

  const missingGroups = useMemo(() => (report ? groupMissing(report.missingGlyphs) : []), [report]);
  const captured = Object.keys(glyphs).length;

  if (!project) return null;

  const checksPassed = report ? report.checks.filter((c) => c.status === "pass").length : 0;
  const checkTotal = report?.checks.length ?? 0;
  const toggleGroup = (key: string): void => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const openMissing = (m: MissingGlyphInfo): void => {
    setActiveSet(m.packId === "custom" ? "custom" : m.setId);
    openGlyph(m.key);
  };

  return (
    <>
      <PageHeader
        eyebrow={tr("Quality", "کیفیت")}
        title={tr("Validation", "اعتبارسنجی")}
        description={tr(
          "A preflight for the real font build: missing characters, empty glyphs, contour integrity, metric sanity, positional forms, cmap coverage and the GSUB/GPOS features promised for every claimed script. Missing characters are reported per set; errors do not block export, but they should be resolved first.",
          "بازرسی پیش از ساخت واقعی فونت: نویسه‌های ناموجود، گلیف‌های خالی، سلامت کانتور، درستی معیارها، شکل‌های جایگاهی، پوشش cmap و ویژگی‌های GSUB/GPOS وعده‌داده‌شده برای هر خط. نویسه‌های ناموجود به‌تفکیک مجموعه گزارش می‌شوند؛ خطاها مانع خروجی نیستند، اما بهتر است ابتدا رفع شوند.",
        )}
        actions={
          <Button variant="outline" icon="redo" onClick={run} disabled={running}>
            {running ? tr("Validating…", "در حال بررسی…") : tr("Re-run validation", "اجرای دوباره")}
          </Button>
        }
      />

      {!report ? (
        <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true" aria-live="polite">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i} className="h-[116px] animate-pulse-soft p-5">
              <div className="h-2.5 w-20 rounded-full bg-paper-deep" />
              <div className="mt-5 h-7 w-28 rounded-lg bg-paper-deep" />
              <div className="mt-3 h-2 w-full rounded-full bg-paper-deep/70" />
            </Card>
          ))}
          <span className="sr-only">{tr("Running preflight checks…", "در حال اجرای بررسی‌های پیش از پرواز…")}</span>
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label={tr("Checks passed", "بررسی‌های قبول‌شده")} value={`${checksPassed} / ${checkTotal}`} icon="shield" tone="moss" foot={tr(`${checksPassed} of ${checkTotal} automated checks are green.`, `${checksPassed} از ${checkTotal} بررسی خودکار سبز است.`)} />
            <SummaryCard label={tr("Errors", "خطاها")} value={String(report.counts.error)} icon="x" tone={report.counts.error ? "danger" : "moss"} foot={tr("Missing glyphs and forms, cmap or build failures.", "گلیف‌ها و شکل‌های ناموجود، cmap یا خطای ساخت.")} />
            <SummaryCard label={tr("Warnings", "هشدارها")} value={String(report.counts.warning)} icon="alert" tone={report.counts.warning ? "warn" : "moss"} foot={tr("Layout features, overlaps and unusual metrics.", "ویژگی‌های چیدمان، هم‌پوشانی و معیارهای غیرمعمول.")} />
            <SummaryCard label={tr("Captured coverage", "پوشش ثبت‌شده")} value={`${report.coverage.percentCaptured}%`} icon="grid" tone="rust" foot={tr(`${captured} glyphs stored · ${report.coverage.captured}/${report.coverage.total} slots · ${report.coverage.percentComplete}% complete.`, `${captured} گلیف ذخیره‌شده · ${report.coverage.captured}/${report.coverage.total} جایگاه · ${report.coverage.percentComplete}% کامل.`)} progress={report.coverage.percentCaptured} />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
            <Card className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <SectionLabel>{tr("Preflight checks", "بررسی‌های پیش از پرواز")}</SectionLabel>
                <span className="text-[10.5px] font-semibold text-muted">
                  {running ? tr("Re-checking…", "بررسی دوباره…") : tr("Live · rebuilt from current glyph set", "زنده · بازساخته از گلیف‌های کنونی")}
                </span>
              </div>
              <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {report.checks.map((check) => {
                  const meta = CHECK_META[check.status];
                  return (
                    <li key={check.id} className="flex items-start gap-2.5 rounded-2xl border border-line/75 bg-paper-light/45 px-3.5 py-3">
                      <span className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border", meta.tone === "moss" && "border-moss/20 bg-moss-soft text-moss", meta.tone === "warn" && "border-warn/20 bg-warn-soft text-warn", meta.tone === "danger" && "border-danger/20 bg-danger-soft text-danger")}>
                        <Icon name={meta.icon} size={13} />
                      </span>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 text-[12px] font-extrabold leading-snug text-ink">
                          {check.label}
                          <span className={cn("text-[9.5px] font-bold uppercase tracking-[0.1em]", meta.tone === "moss" && "text-moss", meta.tone === "warn" && "text-warn", meta.tone === "danger" && "text-danger")}>
                            {rtl ? meta.fa : meta.en}
                          </span>
                        </p>
                        <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">{check.detail}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>

            <Card className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <SectionLabel>{tr("Built layout tables", "جدول‌های چیدمان ساخته‌شده")}</SectionLabel>
                {report.build ? <span className="text-[10.5px] font-semibold text-muted tnum">{report.build.buildTimeMs} ms</span> : null}
              </div>
              {report.build ? (
                <>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-[11.5px]">
                    <div className="rounded-xl border border-line/75 bg-paper-light/45 px-3 py-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">GSUB</p>
                      <p className="mt-1 text-[13px] font-extrabold text-ink">{report.build.gsubFeatures.length} {tr("features", "ویژگی")}</p>
                      <p className="mt-1 text-[10.5px] leading-relaxed text-muted">{report.build.gsubFeatures.join(", ") || tr("none", "هیچ")}</p>
                    </div>
                    <div className="rounded-xl border border-line/75 bg-paper-light/45 px-3 py-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">GPOS</p>
                      <p className="mt-1 text-[13px] font-extrabold text-ink">{report.build.gposFeatures.length} {tr("features", "ویژگی")}</p>
                      <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
                        {report.build.gposFeatures.join(", ") || tr("none", "هیچ")}
                        {report.build.kernPairs ? ` · ${report.build.kernPairs} ${tr("kern pairs", "جفت کرنینگ")}` : ""}
                      </p>
                    </div>
                  </div>
                  <Divider className="my-4" />
                  <SectionLabel>{tr("Features per script tag", "ویژگی‌ها به‌ازای برچسب خط")}</SectionLabel>
                  <div className="mt-2.5 max-h-[15rem] space-y-1.5 overflow-y-auto pe-1">
                    {Object.entries(report.build.presentByScript)
                      .sort(([a], [b]) => a.localeCompare(b))
                      .map(([tag, f]) => (
                        <div key={tag} className="flex items-center justify-between gap-3 rounded-xl border border-line/60 bg-paper/35 px-3 py-2">
                          <span className="font-mono text-[11px] font-bold text-ink">{tag.trim() || tag}</span>
                          <span className="flex flex-wrap justify-end gap-1">
                            {f.gsub.length ? f.gsub.map((x) => <Badge key={`g-${x}`} tone="rust">{x}</Badge>) : null}
                            {f.gpos.length ? f.gpos.map((x) => <Badge key={`p-${x}`} tone="moss">{x}</Badge>) : null}
                            {!f.gsub.length && !f.gpos.length ? <span className="text-[10.5px] text-muted">{tr("no layout rules", "بدون قاعدهٔ چیدمان")}</span> : null}
                          </span>
                        </div>
                      ))}
                  </div>
                  <p className="mt-3 text-[10.5px] leading-relaxed text-muted">
                    {tr("Red chips are GSUB features; green chips are GPOS features. GSUB: ", "تراشه‌های قرمز ویژگی‌های GSUB و تراشه‌های سبز ویژگی‌های GPOS هستند. GSUB: ")}
                    {report.build.gsubScripts.join(", ") || "—"}; GPOS: {report.build.gposScripts.join(", ") || "—"}.
                  </p>
                </>
              ) : (
                <p className="mt-4 rounded-2xl border border-dashed border-line px-4 py-5 text-[12px] leading-relaxed text-muted">
                  {tr("No font was built, so there are no layout tables to show.", "فونتی ساخته نشد، بنابراین جدول چیدمانی برای نمایش نیست.")}
                </p>
              )}
            </Card>
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Card className="flex min-h-0 flex-col p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <SectionLabel>{tr("Missing-glyph report", "گزارش گلیف‌های ناموجود")}</SectionLabel>
                <span className="rounded-full border border-line bg-paper/60 px-2.5 py-1 text-[10.5px] font-bold text-ink-soft tnum">{report.missingGlyphs.length} {tr("slots missing", "جایگاه ناموجود")}</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                {tr("Only captured glyphs enter the exported cmap. Click any missing slot below to draw it immediately; grouped by set and required form.", "فقط گلیف‌های ثبت‌شده به cmap خروجی راه می‌یابند. برای رسم فوری، روی هر جایگاه ناموجود بزنید؛ گروه‌بندی بر پایهٔ مجموعه و شکل لازم است.")}
              </p>
              {missingGroups.length === 0 ? (
                <p className="mt-4 flex items-center gap-2 rounded-2xl border border-moss/20 bg-moss-soft/55 px-4 py-4 text-[12px] font-semibold text-moss">
                  <Icon name="check" size={16} />
                  {tr("No missing character slots. Every required glyph is captured.", "هیچ جایگاه نویسه‌ای ناموجود نیست. همهٔ گلیف‌های لازم ثبت شده‌اند.")}
                </p>
              ) : (
                <div className="thin-scrollbar mt-3 max-h-[28rem] space-y-3 overflow-y-auto pe-1">
                  {missingGroups.map((group) => {
                    const isOpen = expanded.has(group.key);
                    const shown = isOpen ? group.items : group.items.slice(0, 42);
                    return (
                      <div key={group.key} className="rounded-2xl border border-line/75 bg-paper-light/45 px-3.5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11.5px] font-extrabold text-ink">{group.label}</p>
                          <span className="text-[10px] font-bold text-muted tnum">{group.items.length}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {shown.map((m) => (
                            <button
                              key={m.key}
                              type="button"
                              onClick={() => openMissing(m)}
                              title={`${m.ch} · U+${m.hex}${m.form !== "base" ? ` · ${m.form}` : ""} — ${tr("draw now", "رسم فوری")}`}
                              className="inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg border border-line bg-paper-light px-1.5 text-[16px] font-medium leading-none text-ink transition-colors hover:border-rust/45 hover:bg-rust-soft focus-visible:border-rust focus-visible:bg-rust-soft"
                              style={{ fontFamily: '"Vazirmatn Variable", "Noto Naskh Arabic", "Noto Sans", serif' }}
                            >
                              <span dir={rtl ? "rtl" : "ltr"}>{m.ch}</span>
                              {m.form !== "base" && m.form !== "isol" ? <span className="font-sans text-[8px] font-bold uppercase text-muted">{m.form[0]}</span> : null}
                            </button>
                          ))}
                          {group.items.length > 42 ? (
                            <button type="button" onClick={() => toggleGroup(group.key)} className="inline-flex h-8 items-center rounded-lg border border-line px-2 text-[10.5px] font-bold text-ink-soft transition-colors hover:border-ink/25 hover:bg-paper-light">
                              {isOpen ? tr("Collapse", "بستن") : `+${group.items.length - 42} ${tr("more", "بیشتر")}`}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card className="flex min-h-0 flex-col p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <SectionLabel>{tr("All findings", "همهٔ یافته‌ها")}</SectionLabel>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="danger">{report.counts.error} {tr("errors", "خطا")}</Badge>
                  <Badge tone="warn">{report.counts.warning} {tr("warnings", "هشدار")}</Badge>
                  <Badge>{report.counts.info} {tr("notes", "یادداشت")}</Badge>
                </div>
              </div>
              {report.issues.length === 0 ? (
                <div className="mt-4 flex flex-col items-start gap-3 rounded-2xl border border-moss/20 bg-moss-soft/55 px-4 py-5 text-moss">
                  <p className="flex items-center gap-2 text-[12.5px] font-extrabold">
                    <Icon name="check" size={16} /> {tr("Nothing to report", "چیزی برای گزارش نیست")}
                  </p>
                  <p className="text-[11.5px] leading-relaxed text-moss/90">{tr("The current font build is clean by the checks above.", "ساخت فونت کنونی بر پایهٔ بررسی‌های بالا بی‌ایراد است.")}</p>
                </div>
              ) : (
                <div className="thin-scrollbar mt-3 max-h-[28rem] space-y-2 overflow-y-auto pe-1.5">
                  {report.issues.map((issue, index) => {
                    const meta = SEVERITY_META[issue.severity];
                    return (
                      <div key={index} className="flex items-start gap-2.5 rounded-2xl border border-line/75 bg-paper-light/45 px-3.5 py-3">
                        <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", meta.tone === "danger" && "border-danger/20 bg-danger-soft text-danger", meta.tone === "warn" && "border-warn/20 bg-warn-soft text-warn", meta.tone === "neutral" && "border-line bg-paper text-ink-soft")}>
                          <Icon name={meta.icon} size={11} />
                        </span>
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] font-bold text-muted">
                            <span className={cn(meta.tone === "danger" && "text-danger", meta.tone === "warn" && "text-warn")}>{rtl ? meta.fa : meta.en}</span>
                            <span aria-hidden>·</span>
                            <span className="font-mono text-[9.5px]">{issue.category}</span>
                            {issue.script ? (
                              <>
                                <span aria-hidden>·</span>
                                <span className="font-mono text-[9.5px]">{issue.script.trim()}</span>
                              </>
                            ) : null}
                          </p>
                          <p className="mt-1 break-words text-[11.5px] leading-relaxed text-ink-soft">{issue.message}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="mt-3 text-[10.5px] leading-relaxed text-muted">
                {tr("A full report lists at most one issue per checked item or set. Layout warnings explain exactly which drawn forms are still needed to complete a GSUB/GPOS contract; they never claim shaping that was not built.", "گزارش کامل برای هر مورد یا مجموعه حداکثر یک یافته فهرست می‌کند. هشدارهای چیدمان دقیقاً می‌گویند چه شکل‌هایی برای تکمیل قرارداد GSUB/GPOS لازم است؛ هیچ‌گاه شکل‌دهی‌ای که ساخته نشده ادعا نمی‌شود.")}
              </p>
            </Card>
          </div>

          {report.build?.missingFeatures.length ? (
            <Card className="mt-4 p-5 sm:p-6">
              <SectionLabel>{tr("Shaping work still to draw", "کار شکل‌دهی باقی‌مانده برای رسم")}</SectionLabel>
              <div className="mt-3 grid gap-2 lg:grid-cols-2">
                {report.build.missingFeatures.map((m) => (
                  <div key={`${m.packId}-${m.scriptTag}-${m.table}-${m.feature}`} className="rounded-2xl border border-warn/25 bg-warn-soft/35 px-3.5 py-3">
                    <p className="flex flex-wrap items-center gap-2 text-[11.5px] font-extrabold text-ink">
                      <Badge tone={m.optional ? "gold" : "warn"}>{m.table} · {m.feature}</Badge>
                      <span className="font-mono text-[10px] text-muted">{m.scriptTag.trim()}</span>
                      <span className="text-[10.5px] font-semibold text-muted">{m.packId}</span>
                    </p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-ink-soft">{m.hint}</p>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </>
      )}

      {!running && report && report.issues.length === 0 && report.missingGlyphs.length === 0 ? (
        <div className="mt-4">
          <EmptyState icon="shield" title={tr("This font build is clean", "این ساخت فونت بی‌ایراد است")} body={tr("All automated checks passed. Move to Export to download real TTF, OTF, WOFF and the installable ZIP kit.", "همهٔ بررسی‌های خودکار قبول شدند. به خروجی بروید تا TTF، OTF، WOFF واقعی و بستهٔ ZIP دریافت کنید.")} />
        </div>
      ) : null}
    </>
  );
}

function SummaryCard({ label, value, icon, tone, foot, progress }: { label: string; value: string; icon: IconName; tone: "moss" | "danger" | "warn" | "rust"; foot: string; progress?: number }) {
  const toneClass = tone === "moss" ? "bg-moss-soft text-moss border-moss/20" : tone === "danger" ? "bg-danger-soft text-danger border-danger/20" : tone === "warn" ? "bg-warn-soft text-warn border-warn/20" : "bg-rust-soft text-rust-dark border-rust/20";
  return (
    <Card className="flex flex-col justify-between p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-muted">{label}</p>
        <span className={cn("flex h-8 w-8 items-center justify-center rounded-full border", toneClass)}>
          <Icon name={icon} size={15} />
        </span>
      </div>
      <p className="mt-3 font-display text-[34px] font-semibold leading-none tracking-[-0.02em] text-ink tnum">{value}</p>
      {progress !== undefined ? <ProgressBar value={progress} className="mt-3" label={label} /> : null}
      <p className="mt-2.5 text-[10.5px] leading-relaxed text-muted">{foot}</p>
    </Card>
  );
}

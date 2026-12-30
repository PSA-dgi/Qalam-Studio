import { useMemo, useRef } from "react";
import { setsForPack } from "../data/sets";
import { useI18n } from "../i18n";
import { perPackCoverage, computeCoverage, slotsForProject } from "../lib/coverage";
import { downloadText } from "../lib/download";
import { fileStemFor } from "../lib/fontBuilder";
import { buildProjectFile, parseProjectFile } from "../lib/projectIO";
import { cn } from "../lib/cn";
import { useStudio, type TabId } from "../store/studio";
import { notify } from "../store/toast";
import { Brand, ProgressBar } from "./ui";
import { Icon, type IconName } from "./Icon";

export const NAV_ITEMS: Array<{ id: TabId; icon: IconName; en: string; fa: string }> = [
  { id: "glyphs", icon: "grid", en: "Character map", fa: "نقشهٔ نویسه‌ها" },
  { id: "draw", icon: "pen", en: "Draw", fa: "طراحی" },
  { id: "preview", icon: "eye", en: "Preview", fa: "پیش‌نمایش" },
  { id: "validate", icon: "shield", en: "Validate", fa: "اعتبارسنجی" },
  { id: "export", icon: "download", en: "Export", fa: "خروجی" },
];

export function Sidebar() {
  const { tr, rtl, locale, setLocale } = useI18n();
  const project = useStudio((s) => s.project);
  const glyphs = useStudio((s) => s.glyphs);
  const tab = useStudio((s) => s.tab);
  const setTab = useStudio((s) => s.setTab);
  const activeSetId = useStudio((s) => s.activeSetId);
  const setActiveSet = useStudio((s) => s.setActiveSet);
  const closeProject = useStudio((s) => s.closeProject);
  const loadProject = useStudio((s) => s.loadProject);
  const fileRef = useRef<HTMLInputElement>(null);

  const packStats = useMemo(() => (project ? perPackCoverage(project, glyphs) : []), [project, glyphs]);
  const overall = useMemo(() => (project ? computeCoverage(slotsForProject(project).slots, glyphs) : null), [project, glyphs]);

  if (!project || !overall) return null;

  const handleImport = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    try {
      const parsed = parseProjectFile(await file.text());
      loadProject(parsed.project, parsed.glyphs);
      notify(tr("Project imported.", "پروژه وارد شد."), "success");
    } catch (err) {
      notify(tr(`Could not open that project file. ${err instanceof Error ? err.message : String(err)}`, `فایل پروژه باز نشد. ${err instanceof Error ? err.message : String(err)}`), "error");
    }
  };

  const exportProject = (): void => {
    downloadText(buildProjectFile(project, glyphs), `${fileStemFor(project)}.qalam.json`, "application/json");
    notify(tr("Project JSON exported. Keep it to resume later.", "فایل JSON پروژه خروجی گرفته شد."), "success");
  };

  const newProject = (): void => {
    const count = Object.keys(glyphs).length;
    if (count > 0 && !window.confirm(tr(`Start a new project? ${count} captured glyph(s) will be discarded unless you exported the project JSON first.`, `پروژهٔ جدید؟ ${count} گلیف ثبت‌شده از بین می‌رود، مگر آنکه ابتدا خروجی JSON گرفته باشید.`))) return;
    closeProject();
  };

  return (
    <aside className="sticky top-0 hidden h-screen w-[268px] shrink-0 flex-col bg-night text-paper lg:flex" aria-label={tr("Project sidebar", "نوار کناری پروژه")}>
      <div className="px-5 pb-5 pt-6">
        <Brand tone="dark" />
        <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.045] p-3.5">
          <p className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-paper/40">{tr("Typeface in progress", "فونت در حال ساخت")}</p>
          <p className="mt-1.5 truncate font-display text-[21px] font-semibold leading-tight tracking-[-0.015em] text-paper-light" title={project.meta.familyName}>
            {project.meta.familyName}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-bold text-paper/70">{project.meta.styleName || "Regular"}</span>
            <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-bold text-paper/70 tnum">v{project.meta.version}</span>
            {project.meta.designer ? <span className="truncate text-[10px] text-paper/40">{project.meta.designer}</span> : null}
          </div>
        </div>
      </div>

      <nav className="px-3" aria-label={tr("Studio sections", "بخش‌های کارگاه")}>
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const active = tab === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setTab(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start text-[12.5px] font-bold transition-colors",
                    active ? "bg-paper-light text-ink shadow-[0_10px_30px_-16px_rgba(0,0,0,0.8)]" : "text-paper/65 hover:bg-white/[0.06] hover:text-paper",
                  )}
                >
                  <span className={cn("flex h-7 w-7 items-center justify-center rounded-lg transition-colors", active ? "bg-rust-soft text-rust-dark" : "bg-white/[0.05] text-paper/55 group-hover:text-paper")}>
                    <Icon name={item.icon} size={15} />
                  </span>
                  <span className="min-w-0 flex-1">{rtl ? item.fa : item.en}</span>
                  {active ? <span className="h-1.5 w-1.5 rounded-full bg-rust" aria-hidden /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mx-5 mt-5 rounded-2xl border border-white/10 bg-white/[0.045] p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-paper/45">{tr("Captured", "ثبت‌شده")}</span>
          <span className="font-display text-[25px] font-semibold leading-none text-paper-light tnum">{overall.percentCaptured}%</span>
        </div>
        <ProgressBar value={overall.percentCaptured} className="mt-3 h-1.5 bg-white/10" barClassName="bg-rust" label={tr("Overall captured coverage", "پوشش کلی ثبت‌شده")} />
        <div className="mt-2.5 flex justify-between text-[10.5px] font-semibold text-paper/45">
          <span className="tnum">
            {overall.captured.toLocaleString("en-US")} / {overall.total.toLocaleString("en-US")} {tr("slots", "جایگاه")}
          </span>
          <span className="tnum">{overall.percentComplete}% {tr("complete", "تکمیل")}</span>
        </div>
      </div>

      <div className="thin-scrollbar mt-4 min-h-0 flex-1 overflow-y-auto px-5 pb-2">
        <p className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-paper/35">{tr("Scripts in this project", "خطوط این پروژه")}</p>
        <div className="mt-2.5 space-y-1.5">
          {packStats.map(({ pack, stats }) => {
            const isActive = setsForPack(pack.id).some((set) => set.id === activeSetId);
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => {
                  const firstSet = setsForPack(pack.id)[0];
                  setActiveSet(firstSet ? firstSet.id : "custom");
                  setTab("glyphs");
                }}
                title={rtl ? pack.labelFa : pack.label}
                className={cn(
                  "group w-full rounded-xl border px-2.5 py-2 text-start transition-colors",
                  isActive ? "border-white/15 bg-white/[0.08]" : "border-transparent hover:bg-white/[0.05]",
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-[11.5px] font-bold text-paper/80 group-hover:text-paper">{rtl ? pack.labelFa : pack.label}</span>
                    {pack.id === "custom" ? <Icon name="sparkle" size={11} className="shrink-0 text-gold" /> : null}
                  </span>
                  <span className="shrink-0 text-[10px] font-bold text-paper/40 tnum">{stats.percentCaptured}%</span>
                </span>
                <ProgressBar value={stats.percentCaptured} className="mt-1.5 h-1 bg-white/[0.08]" barClassName={pack.id === "custom" ? "bg-gold" : "bg-paper/55 group-hover:bg-rust"} label={`${pack.label} coverage`} />
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-white/10 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={exportProject} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-[11px] font-bold text-paper/70 transition hover:bg-white/[0.07] hover:text-paper">
            <Icon name="save" size={13} /> {tr("Save project", "ذخیرهٔ پروژه")}
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-[11px] font-bold text-paper/70 transition hover:bg-white/[0.07] hover:text-paper">
            <Icon name="upload" size={13} /> {tr("Import", "ورود")}
          </button>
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
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setLocale(locale === "en" ? "fa" : "en");
            }}
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-[11px] font-bold text-paper/55 transition hover:bg-white/[0.07] hover:text-paper"
            aria-label={tr("Switch interface language to Persian", "تغییر زبان رابط به انگلیسی")}
          >
            <Icon name="globe" size={13} /> {locale === "en" ? "فارسی" : "English"}
          </button>
          <button type="button" onClick={newProject} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-[11px] font-bold text-paper/55 transition hover:bg-white/[0.07] hover:text-paper">
            <Icon name="plus" size={13} /> {tr("New", "جدید")}
          </button>
          <button
            type="button"
            onClick={() => setTab("about")}
            aria-current={tab === "about" ? "page" : undefined}
            className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-[11px] font-bold transition", tab === "about" ? "bg-white/10 text-paper" : "text-paper/55 hover:bg-white/[0.07] hover:text-paper")}
          >
            <Icon name="info" size={13} /> {tr("About", "درباره")}
          </button>
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-paper/35">
          <Icon name="shield" size={11} className="mt-0.5 shrink-0" />
          {tr("Session lives in memory only — save the project JSON before closing.", "نشست فقط در حافظه است — پیش از بستن، JSON پروژه را ذخیره کنید.")}
        </p>
      </div>
    </aside>
  );
}

export function MobileNav() {
  const { tr, rtl, locale, setLocale } = useI18n();
  const project = useStudio((s) => s.project);
  const tab = useStudio((s) => s.tab);
  const setTab = useStudio((s) => s.setTab);
  if (!project) return null;
  return (
    <div className="border-b border-line bg-paper-light/80 backdrop-blur lg:hidden">
      <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3 sm:px-6">
        <Brand tone="light" compact />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[17px] font-semibold leading-tight tracking-[-0.01em]">{project.meta.familyName}</p>
          <p className="text-[10.5px] font-semibold text-muted">{project.meta.styleName} · v{project.meta.version}</p>
        </div>
        <button
          type="button"
          onClick={() => setLocale(locale === "en" ? "fa" : "en")}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-paper-light px-3 py-1.5 text-[11px] font-bold text-ink-soft"
        >
          <Icon name="globe" size={13} /> {locale === "en" ? "فارسی" : "EN"}
        </button>
      </div>
      <div className="no-scrollbar flex gap-1 overflow-x-auto px-3 pb-2 sm:px-5" role="tablist" aria-label={tr("Studio sections", "بخش‌های کارگاه")}>
        {[...NAV_ITEMS, { id: "about" as TabId, icon: "info" as IconName, en: "About", fa: "درباره" }].map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-[11.5px] font-bold transition-colors",
                active ? "bg-ink text-paper-light" : "text-ink-soft hover:bg-ink/[0.06]",
              )}
            >
              <Icon name={item.icon} size={14} />
              {rtl ? item.fa : item.en}
            </button>
          );
        })}
      </div>
    </div>
  );
}

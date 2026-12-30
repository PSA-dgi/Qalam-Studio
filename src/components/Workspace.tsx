import { useEffect } from "react";
import { useI18n } from "../i18n";
import { useStudio } from "../store/studio";
import { Sidebar, MobileNav, NAV_ITEMS } from "./Sidebar";
import { GlyphMap } from "./GlyphMap";
import { DrawStudio } from "./DrawStudio";
import { Preview } from "./Preview";
import { Validate } from "./Validate";
import { ExportPanel } from "./ExportPanel";
import { About } from "./About";

export function Workspace() {
  const { dir, rtl } = useI18n();
  const project = useStudio((s) => s.project);
  const tab = useStudio((s) => s.tab);

  useEffect(() => {
    document.documentElement.lang = rtl ? "fa" : "en";
    document.documentElement.dir = rtl ? "rtl" : "ltr";
  }, [rtl]);

  useEffect(() => {
    if (project) {
      document.title = `${project.meta.familyName} ${project.meta.styleName} — Qalam Studio`;
    }
    return () => {
      document.title = "Qalam Studio — Your handwriting, set in type";
    };
  }, [project]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        // Ctrl/Cmd+S is intentionally not persisted to disk automatically:
        // exporting the project file is always an explicit action in the UI.
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!project) return null;

  const renderTab = () => {
    switch (tab) {
      case "glyphs":
        return <GlyphMap />;
      case "draw":
        return <DrawStudio />;
      case "preview":
        return <Preview />;
      case "validate":
        return <Validate />;
      case "export":
        return <ExportPanel />;
      case "about":
        return <About />;
      default:
        return <GlyphMap />;
    }
  };

  const activeLabel = NAV_ITEMS.find((n) => n.id === tab);
  const skipLabel = rtl ? "رفتن به محتوای اصلی" : "Skip to main content";

  return (
    <div dir={dir} className="flex min-h-screen w-full bg-paper text-ink lg:h-screen lg:overflow-hidden">
      <a href="#studio-main" className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[200] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-[12px] focus:font-bold focus:text-paper-light">
        {skipLabel}
      </a>
      <Sidebar />
      <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:min-h-0">
        <MobileNav />
        <main id="studio-main" tabIndex={-1} className="thin-scrollbar relative min-w-0 flex-1 overflow-y-auto bg-paper px-4 pb-12 pt-5 focus:outline-none sm:px-7 sm:pt-7 xl:px-10 xl:pt-9">
          <div key={tab} className="animate-fade-up mx-auto w-full max-w-[1380px]">
            {renderTab()}
          </div>
        </main>
        <div className="pointer-events-none fixed bottom-4 end-4 z-30 hidden items-center gap-2 rounded-full border border-line bg-paper-light/85 px-3 py-1.5 text-[10px] font-bold text-muted shadow-sm backdrop-blur lg:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-moss" />
          {rtl ? "فقط در حافظهٔ این زبانه" : "In-memory session"} · Qalam v1.0.0
          {activeLabel ? <span className="sr-only">{rtl ? activeLabel.fa : activeLabel.en}</span> : null}
        </div>
      </div>
    </div>
  );
}


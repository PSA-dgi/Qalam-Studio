import { useEffect, useMemo, useState } from "react";
import type { GlyphStatus, Tool } from "../types";
import { getPack } from "../data/sets";
import { useI18n } from "../i18n";
import { defaultAdvanceForSlot, formLabel, slotStatus, slotsForProject } from "../lib/coverage";
import { charName } from "../lib/names";
import { bboxOfStrokes, newStrokeId, transformStrokes } from "../lib/strokes";
import { isMn } from "../lib/unicode";
import { cn } from "../lib/cn";
import { useStudio, type TabId } from "../store/studio";
import { notify } from "../store/toast";
import { GlyphCanvas, type CanvasLabels } from "./GlyphCanvas";
import { Button, Card, Divider, EmptyState, IconButton, Kbd, PageHeader, SectionLabel, Switch, inputClass } from "./ui";

const TOOLS: Array<{ id: Tool; icon: "pen" | "select" | "erase" | "pan"; en: string; fa: string; key: string }> = [
  { id: "pen", icon: "pen", en: "Pen", fa: "قلم", key: "B" },
  { id: "select", icon: "select", en: "Move", fa: "جابه‌جایی", key: "V" },
  { id: "erase", icon: "erase", en: "Erase", fa: "پاک‌کن", key: "E" },
  { id: "pan", icon: "pan", en: "Pan", fa: "دست", key: "H" },
];

const STATUS_LABEL: Record<GlyphStatus, { en: string; fa: string; tone: string; dot: string }> = {
  missing: { en: "Missing", fa: "ناموجود", tone: "border-line bg-paper/70 text-ink-soft", dot: "bg-line" },
  drawn: { en: "Drawn", fa: "ترسیم‌شده", tone: "border-gold/25 bg-gold-soft text-[#74561f]", dot: "bg-gold" },
  review: { en: "Needs review", fa: "نیاز به بازبینی", tone: "border-warn/20 bg-warn-soft text-warn", dot: "bg-warn" },
  complete: { en: "Complete", fa: "کامل", tone: "border-moss/20 bg-moss-soft text-moss", dot: "bg-moss" },
};

function cpLabel(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
}

export function DrawStudio() {
  const { tr, rtl } = useI18n();
  const studio = useStudio();
  const { project, glyphs, activeKey, activeSetId, history, redoStack } = studio;
  const setActiveKey = studio.setActiveKey;
  const setTab = studio.setTab;

  const [tool, setTool] = useState<Tool>("pen");
  const [contourEdit, setContourEdit] = useState(false);
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [pendingAdvance, setPendingAdvance] = useState(0);

  const table = useMemo(() => (project ? slotsForProject(project) : null), [project]);

  const currentSlot = useMemo(() => {
    if (!table || !table.slots.length) return null;
    const byKey = activeKey ? table.byKey.get(activeKey) : undefined;
    if (byKey) return byKey;
    const setAvailable = activeSetId && table.slots.some((s) => s.setIds.includes(activeSetId));
    const firstSet = setAvailable ? activeSetId : table.slots[0].setIds[0];
    return table.slots.find((s) => s.setIds.includes(firstSet) && !glyphs[s.key]) ?? table.slots.find((s) => s.setIds.includes(firstSet)) ?? table.slots[0];
  }, [table, activeKey, activeSetId, glyphs]);

  useEffect(() => {
    if (currentSlot && currentSlot.key !== activeKey) setActiveKey(currentSlot.key);
  }, [currentSlot, activeKey, setActiveKey]);

  useEffect(() => {
    if (!project || !currentSlot) return;
    setSelectedStrokeId(null);
    setPendingAdvance(defaultAdvanceForSlot(currentSlot, project));
    // Reset only when the targeted glyph slot changes; ink changes elsewhere must not clobber it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSlot?.key]);

  const currentGlyph = currentSlot ? glyphs[currentSlot.key] : undefined;
  const status: GlyphStatus = currentGlyph?.status ?? "missing";
  const slotDefaultAdvance = project && currentSlot ? defaultAdvanceForSlot(currentSlot, project) : 600;
  const currentAdvance = currentGlyph ? currentGlyph.advanceWidth : pendingAdvance || slotDefaultAdvance;
  const currentCharSlots = currentSlot && table ? table.byCodePoint.get(currentSlot.codePoint) ?? [currentSlot] : [];

  const setNavKey = (key: string | undefined): void => {
    if (!key) return;
    setSelectedStrokeId(null);
    setActiveKey(key);
  };

  /* --------------------------- keyboard shortcuts --------------------------- */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable));
      if (typing) return;
      const mod = event.ctrlKey || event.metaKey;
      const lower = event.key.toLowerCase();
      if (mod && lower === "z") {
        event.preventDefault();
        if (event.shiftKey) studio.redo();
        else studio.undo();
        return;
      }
      if (mod && lower === "y") {
        event.preventDefault();
        studio.redo();
        return;
      }
      if (mod || event.altKey) return;
      const key = event.key;
      if (lower === "b") {
        setTool("pen");
        return;
      }
      if (lower === "v") {
        setTool("select");
        return;
      }
      if (lower === "e") {
        setTool("erase");
        return;
      }
      if (lower === "h") {
        setTool("pan");
        return;
      }
      if (key === "Escape") {
        setSelectedStrokeId(null);
        return;
      }
      if ((key === "Delete" || key === "Backspace") && contourEdit && selectedStrokeId && currentGlyph && currentSlot) {
        event.preventDefault();
        studio.removeStrokes(currentSlot.key, [selectedStrokeId]);
        setSelectedStrokeId(null);
        return;
      }
      if (currentGlyph && currentSlot && key.startsWith("Arrow")) {
        event.preventDefault();
        const step = event.shiftKey ? 50 : 10;
        const dx = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0;
        const dy = key === "ArrowUp" ? step : key === "ArrowDown" ? -step : 0;
        if (dx || dy) studio.moveGlyphs([currentSlot.key], dx, dy, "Nudge glyph");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentGlyph, currentSlot, contourEdit, selectedStrokeId, studio]);

  if (!project || !table || !currentSlot) {
    return (
      <>
        <PageHeader eyebrow={tr("Capture", "ثبت")} title={tr("Draw", "طراحی")} />
        <EmptyState className="mt-8" icon="pen" title={tr("No glyph slots to draw", "هیچ جایگاه گلیفی برای رسم نیست")} body={tr("This project has no script sets. Create a project with at least one script pack.", "این پروژه هیچ مجموعهٔ خطی ندارد. پروژه‌ای با دست‌کم یک بستهٔ خطی بسازید.")} />
      </>
    );
  }

  const pack = currentSlot.packIds[0] && currentSlot.packIds[0] !== "custom" ? getPack(currentSlot.packIds[0]) : undefined;
  const isRtl =
    pack?.direction === "rtl" ||
    (currentSlot.codePoint >= 0x590 && currentSlot.codePoint <= 0x5ff) ||
    (currentSlot.codePoint >= 0x600 && currentSlot.codePoint <= 0x8ff);
  const packLabel = pack ? (rtl ? pack.labelFa : pack.label) : tr("Custom additions", "افزوده‌های سفارشی");
  const cp = currentSlot.codePoint;
  const char = String.fromCodePoint(cp);
  const name = charName(cp);
  const glyph = currentGlyph;
  const bbox = glyph ? bboxOfStrokes(glyph.strokes) : null;
  const statusMeta = STATUS_LABEL[status];
  const isZeroMark = (glyph?.advanceWidth ?? 0) === 0 && isMn(cp);
  const markGlyph = glyph ? isZeroMark : currentSlot.mark !== "none";

  // Navigation within the current script set, falling back to the slot's own set.
  let navSetId: string | null = activeSetId && table.slots.some((s) => s.setIds.includes(activeSetId)) ? activeSetId : currentSlot.setIds[0];
  if (navSetId && !currentSlot.setIds.includes(navSetId)) navSetId = currentSlot.setIds[0];
  const navSlots = table.slots.filter((s) => navSetId && s.setIds.includes(navSetId));
  const navIndex = Math.max(0, navSlots.findIndex((s) => s.key === currentSlot.key));
  const prevSlot = navSlots.length > 1 ? navSlots[(navIndex - 1 + navSlots.length) % navSlots.length] : undefined;
  const nextSlot = navSlots.length > 1 ? navSlots[(navIndex + 1) % navSlots.length] : undefined;
  const navPosition = navSlots.length ? `${navIndex + 1} / ${navSlots.length}` : "—";

  const chooseTool = (next: Tool): void => {
    setTool(next);
    if (next !== "select") setSelectedStrokeId(null);
  };

  const setContourMode = (next: boolean): void => {
    setContourEdit(next);
    if (next) setTool("select");
    else setSelectedStrokeId(null);
  };

  const removeStrokes = (ids: string[]): void => {
    studio.removeStrokes(currentSlot.key, ids);
    if (selectedStrokeId && ids.includes(selectedStrokeId)) setSelectedStrokeId(null);
  };

  const moveStroke = (id: string, dx: number, dy: number): void => {
    if (!glyph) return;
    const nextStrokes = glyph.strokes.map((s) => (s.id === id ? transformStrokes([s], { dx, dy })[0] : s));
    studio.setStrokes(currentSlot.key, nextStrokes, "Move contour");
  };

  const onAddStroke = (points: Parameters<typeof studio.addStroke>[2]["points"]): void => {
    studio.addStroke(currentSlot.key, { codePoint: cp, form: currentSlot.form, advanceWidth: currentAdvance }, { id: newStrokeId(), points });
  };

  const fitAdvance = (): void => {
    if (!glyph || !bbox || markGlyph) return;
    studio.setAdvance(currentSlot.key, Math.max(0, Math.round(bbox.xMax + 60)));
  };

  const transform = (opts: { sx?: number; sy?: number; rotate?: number }, label: string): void => {
    if (!glyph) return;
    studio.transformGlyphs([currentSlot.key], opts, label);
  };

  const clearGlyph = (): void => {
    if (!glyph) return;
    studio.deleteGlyph(currentSlot.key);
    setSelectedStrokeId(null);
    setContourEdit(false);
    setPendingAdvance(slotDefaultAdvance);
    notify(tr("Glyph cleared — use Undo to restore it.", "گلیف پاک شد — برای بازگرداندن از واگرد استفاده کنید."));
  };

  const canvasLabels: CanvasLabels = {
    ascender: tr("ascender", "بالاترین"),
    capHeight: tr("cap", "بلندا"),
    xHeight: tr("x-height", "ارتفاع x"),
    baseline: tr("baseline", "خط پایه"),
    descender: tr("descender", "پایین‌ترین"),
    advance: tr("advance", "پیشروی"),
    zoomIn: tr("Zoom in", "بزرگ‌نمایی"),
    zoomOut: tr("Zoom out", "کوچک‌نمایی"),
    fit: tr("Fit glyph cell in view", "تنظیم قاب گلیف در نما"),
    empty: tool === "select" ? tr("Switch to Pen (B) and draw here", "ابزار قلم (B) را انتخاب و اینجا رسم کنید") : tr("Draw here with mouse, finger or stylus", "اینجا با ماوس، انگشت یا قلم رسم کنید"),
    canvasAria: tr(
      "Writing canvas for the current glyph. Pen draws, Move drags the glyph or one contour, Erase removes strokes, Pan shifts the view.",
      "بوم نوشتن برای گلیف فعلی. قلم رسم می‌کند، جابه‌جایی گلیف یا یک کانتور را می‌کشد، پاک‌کن ضربه‌ها را برمی‌دارد و دست نما را جابه‌جا می‌کند.",
    ),
    rtlHint: tr("RTL writing", "نوشتار راست‌به‌چپ"),
    advanceWord: tr("Advance", "پیشروی"),
  };

  const lsb = bbox ? Math.round(bbox.xMin) : null;
  const rsb = bbox && glyph ? Math.round(glyph.advanceWidth - bbox.xMax) : null;
  const inkW = bbox ? Math.round(bbox.xMax - bbox.xMin) : null;
  const inkH = bbox ? Math.round(bbox.yMax - bbox.yMin) : null;
  const inkBottom = bbox ? Math.round(bbox.yMin) : null;
  const inkTop = bbox ? Math.round(bbox.yMax) : null;

  const formTabs = currentCharSlots.length > 1;
  const nextHint = currentSlot.key.endsWith(".isol")
    ? tr("Joining letters are shaped from isolated, initial, medial and final forms. Start from the isolated form, then finish the other three so the GSUB joining lookups can be built.", "حروف اتصالی از شکل‌های تنها، آغازی، میانی و پایانی ساخته می‌شوند. از شکل تنها شروع کنید و سپس سه شکل دیگر را کامل کنید تا قواعد اتصال GSUB ساخته شود.")
    : currentSlot.form === "init" || currentSlot.form === "medi" || currentSlot.form === "fina"
      ? tr("This contextual form is drawn for its own cell. Keep the joining stroke reaching the cell edge so neighbouring letters connect naturally.", "این شکل جایگاهی در سلول خودش رسم می‌شود. ضربهٔ اتصال را تا لبهٔ سلول برسانید تا حروف کناری طبیعی وصل شوند.")
      : currentSlot.mark !== "none"
        ? tr("Combining marks are drawn in their own cell and positioned by GPOS mark-to-base anchoring. Their advance stays zero.", "نشانه‌های ترکیبی در سلول خودشان رسم و با لنگر GPOS روی پایه قرار می‌گیرند. پیشروی آن‌ها صفر می‌ماند.")
        : tr("Draw on the baseline. Switch to Move (V) to drag the glyph inside its cell; the selection box appears around the ink.", "روی خط پایه رسم کنید. با ابزار جابه‌جایی (V) گلیف را در سلولش بکشید؛ کادر انتخاب دور مرکب ظاهر می‌شود.");

  return (
    <>
      <PageHeader
        eyebrow={`${tr("Capture", "ثبت")} · ${packLabel}`}
        title={
          <span className="inline-flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-sans text-[1.05em] font-semibold">{char}</span>
            <span>{formLabel(currentSlot.form, rtl ? "fa" : "en") === tr("Base", "پایه") ? tr("Base glyph", "گلیف پایه") : formLabel(currentSlot.form, rtl ? "fa" : "en")}</span>
          </span>
        }
        description={
          <>
            <span className="font-semibold text-ink-soft">{name}</span> · {cpLabel(cp)} · {currentSlot.setIds[0] === "custom" ? tr("Custom", "سفارشی") : table.byCodePoint.get(cp)?.[0]?.setLabel ?? currentSlot.setLabel}
            {navSlots.length > 1 ? <span className="tnum"> · {tr("glyph", "گلیف")} {navPosition}</span> : null}
          </>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" icon={rtl ? "arrowRight" : "arrowLeft"} onClick={() => setTab("glyphs" as TabId)}>
              {tr("All characters", "همهٔ نویسه‌ها")}
            </Button>
            <div className="flex items-center gap-1.5">
              <IconButton icon={rtl ? "arrowRight" : "arrowLeft"} label={tr("Previous glyph", "گلیف قبلی")} disabled={!prevSlot} onClick={() => setNavKey(prevSlot?.key)} />
              <span className="min-w-[4.6rem] text-center text-[10.5px] font-bold text-muted tnum">{navPosition}</span>
              <IconButton icon={rtl ? "arrowLeft" : "arrowRight"} label={tr("Next glyph", "گلیف بعدی")} disabled={!nextSlot} onClick={() => setNavKey(nextSlot?.key)} />
            </div>
          </>
        }
      />

      {formTabs ? (
        <div className="mt-5 flex flex-wrap items-center gap-1.5 rounded-2xl border border-line bg-paper-light/60 p-1.5" role="group" aria-label={tr("Positional forms for this character", "شکل‌های جایگاهی این نویسه")}>
          <span className="px-2.5 text-[10px] font-extrabold uppercase tracking-[0.13em] text-muted">{tr("Forms", "شکل‌ها")}</span>
          {currentCharSlots.map((s) => {
            const st = slotStatus(s, glyphs);
            const active = s.key === currentSlot.key;
            const sm = STATUS_LABEL[st];
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setNavKey(s.key)}
                aria-pressed={active}
                title={`${formLabel(s.form, rtl ? "fa" : "en")} — ${rtl ? sm.fa : sm.en}`}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition-colors",
                  active ? "border-ink bg-ink text-paper-light" : "border-line bg-paper-light/60 text-ink-soft hover:border-ink/25 hover:bg-paper-light",
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", sm.dot)} aria-hidden />
                {formLabel(s.form, rtl ? "fa" : "en")}
                <span className={cn("text-[10px] font-semibold", active ? "text-paper/55" : "text-muted")}>{rtl ? sm.fa : sm.en}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1fr)_372px]">
        <section className="min-w-0" aria-label={tr("Writing area", "ناحیهٔ نوشتن")}>
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-paper-light/75 px-2.5 py-2">
            <div role="group" aria-label={tr("Drawing tools", "ابزارهای ترسیم")} className="flex items-center gap-1">
              {TOOLS.map((t) => (
                <Button
                  key={t.id}
                  size="sm"
                  variant={tool === t.id ? "dark" : "ghost"}
                  icon={t.icon}
                  aria-pressed={tool === t.id}
                  title={`${rtl ? t.fa : t.en} (${t.key})`}
                  onClick={() => chooseTool(t.id)}
                >
                  {rtl ? t.fa : t.en}
                </Button>
              ))}
            </div>
            <span className="mx-0.5 hidden h-6 w-px bg-line sm:block" aria-hidden />
            <div className="flex items-center gap-1">
              <IconButton icon="undo" label={`${tr("Undo", "واگرد")} (${history[history.length - 1]?.label ?? tr("nothing to undo", "چیزی برای واگرد نیست")})`} onClick={() => studio.undo()} disabled={!history.length} tone="light" />
              <IconButton icon="redo" label={tr("Redo", "ازنو")} onClick={() => studio.redo()} disabled={!redoStack.length} tone="light" />
              <IconButton
                icon="trash"
                label={tr("Clear glyph (undoable)", "پاک‌کردن گلیف (قابل واگرد)")}
                onClick={clearGlyph}
                disabled={!glyph}
                tone="light"
              />
            </div>
            <div className="ms-auto flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={contourEdit ? "soft" : "ghost"}
                icon="layers"
                aria-pressed={contourEdit}
                disabled={!glyph}
                onClick={() => setContourMode(!contourEdit)}
              >
                {tr("Edit contours", "ویرایش کانتورها")}
              </Button>
              <span className="hidden items-center gap-1.5 text-[10.5px] font-semibold text-muted 2xl:inline-flex">
                <Kbd>B</Kbd> {tr("draw", "رسم")}
                <Kbd>V</Kbd> {tr("move", "جابه‌جایی")}
                <Kbd>E</Kbd> {tr("erase", "پاک‌کردن")}
                <Kbd>H</Kbd> {tr("pan", "دست")}
                <Kbd>Ctrl</Kbd>+<Kbd>Z</Kbd>
              </span>
            </div>
          </div>

          <div className="mt-3">
            <GlyphCanvas
              glyph={glyph}
              slotKey={currentSlot.key}
              slotAdvance={slotDefaultAdvance}
              inkWidth={project.options.inkWidth}
              pressure={project.options.pressure}
              metrics={project.metrics}
              tool={tool}
              contourEdit={contourEdit}
              selectedStrokeId={selectedStrokeId}
              onSelectStroke={setSelectedStrokeId}
              onAddStroke={onAddStroke}
              onRemoveStrokes={removeStrokes}
              onMoveGlyph={(dx, dy) => studio.moveGlyphs([currentSlot.key], dx, dy, "Move glyph")}
              onMoveStroke={moveStroke}
              isRtl={isRtl}
              labels={canvasLabels}
            />
          </div>

          <div className="mt-2.5 flex flex-wrap items-start justify-between gap-x-5 gap-y-1.5 px-1">
            <p className="max-w-[46rem] text-[11px] leading-relaxed text-muted">{nextHint}</p>
            <p className="shrink-0 text-[10.5px] font-semibold text-muted tnum">
              {tr("Ink", "مرکب")} {project.options.inkWidth} · {project.options.pressure ? tr("pressure on", "فشار روشن") : tr("fixed width", "عرض ثابت")}
              {prevSlot ? ` · ${tr("next", "بعدی")} ${String.fromCodePoint(prevSlot.codePoint)}` : ""}
            </p>
          </div>
        </section>

        {/* ----------------------------- Inspector ----------------------------- */}
        <aside aria-label={tr("Glyph inspector", "بازرس گلیف")} className="min-w-0">
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-line bg-paper-light text-[33px] leading-none" style={{ fontFamily: '"Vazirmatn Variable", "Noto Naskh Arabic", "Noto Sans", serif' }}>
                {char}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-muted">
                  {cpLabel(cp)} · {formLabel(currentSlot.form, rtl ? "fa" : "en")}
                </p>
                <p className="mt-1 break-words text-[13px] font-extrabold leading-snug text-ink" title={name}>
                  {name}
                </p>
                <span className={cn("mt-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold", statusMeta.tone)}>
                  <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)} aria-hidden />
                  {rtl ? statusMeta.fa : statusMeta.en}
                </span>
              </div>
            </div>

            <Divider className="my-4" />

            <InspectorSection title={tr("Ink & metrics", "مرکب و معیارها")}>
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <label htmlFor="advance-width" className="mb-1 block text-[10.5px] font-bold text-ink-soft">
                    {tr("Advance width (font units)", "عرض پیشروی (واحد فونت)")}
                  </label>
                  <AdvanceField
                    key={`${currentSlot.key}-${glyph ? "g" : "p"}`}
                    value={currentAdvance}
                    onCommit={(value) => {
                      if (glyph) studio.setAdvance(currentSlot.key, value);
                      else setPendingAdvance(Math.max(0, Math.min(65535, Math.round(value))));
                    }}
                  />
                </div>
                <Button variant="outline" size="sm" onClick={fitAdvance} disabled={!glyph || !bbox || markGlyph} title={tr("Set advance to the ink's right edge + 60 units, preserving a compact right sidebearing.", "عرض پیشروی را لبهٔ راست مرکب + ۶۰ واحد قرار دهید.")}>
                  {tr("Fit ink + 60", "برازش + ۶۰")}
                </Button>
              </div>
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">
                {markGlyph
                  ? tr("Combining marks keep zero advance; GPOS anchors place them on the base.", "نشانه‌های ترکیبی پیشروی صفر دارند؛ لنگرهای GPOS آن‌ها را روی پایه قرار می‌دهند.")
                  : glyph
                    ? tr("Moving the glyph or scaling it horizontally recalculates this value so the right sidebearing is preserved. Cells measured in a 1000-unit em.", "با جابه‌جایی یا تغییر اندازهٔ افقی، این مقدار بازمحاسبه می‌شود تا فاصلهٔ کناری راست حفظ شود. سلول‌ها بر پایهٔ em ۱۰۰۰ واحدی‌اند.")
                    : tr("Set the cell width before drawing, or draw a stroke first and adjust it afterwards.", "عرض سلول را پیش از رسم تنظیم کنید یا ابتدا یک ضربه بکشید و سپس تغییر دهید.")}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[11.5px]">
                <MetricRow label={tr("Left sidebearing", "فاصلهٔ کناری چپ")} value={lsb === null ? "—" : String(lsb)} hint="bbox.xMin" />
                <MetricRow label={tr("Right sidebearing", "فاصلهٔ کناری راست")} value={rsb === null ? "—" : String(rsb)} hint="advance − xMax" />
                <MetricRow label={tr("Ink width", "عرض مرکب")} value={inkW === null ? "—" : String(inkW)} />
                <MetricRow label={tr("Ink height", "ارتفاع مرکب")} value={inkH === null ? "—" : String(inkH)} />
                <MetricRow label={tr("Ink bottom / top", "پایین / بالای مرکب")} value={inkBottom === null || inkTop === null ? "—" : `${inkBottom} / ${inkTop}`} />
                <MetricRow label={tr("Glyph status", "وضعیت گلیف")} value={rtl ? statusMeta.fa : statusMeta.en} hint={`${currentGlyph?.strokes.length ?? 0} ${tr("contours", "کانتور")}`} />
              </dl>
            </InspectorSection>

            <Divider className="my-4" />

            <InspectorSection title={tr("Move & transform", "جابه‌جایی و تبدیل")} action={<span className="text-[10px] font-semibold text-muted">{tr("10-unit steps", "گام ۱۰ واحدی")}</span>}>
              <div className="flex items-start justify-between gap-3">
                <div className="grid grid-cols-3 gap-1" role="group" aria-label={tr("Nudge glyph with buttons", "جابه‌جایی گلیف با دکمه‌ها")}>
                  <span aria-hidden />
                  <IconButton icon="arrowUp" label={tr("Nudge up 10 units", "۱۰ واحد به بالا")} size="sm" disabled={!glyph} onClick={() => studio.moveGlyphs([currentSlot.key], 0, 10, "Nudge glyph up")} />
                  <span aria-hidden />
                  <IconButton icon="arrowLeft" label={tr("Nudge left 10 units", "۱۰ واحد به چپ")} size="sm" disabled={!glyph} onClick={() => studio.moveGlyphs([currentSlot.key], -10, 0, "Nudge glyph left")} />
                  <span className="flex h-8 items-center justify-center rounded-full bg-paper-deep/60 text-[10px] font-bold text-muted tnum">10</span>
                  <IconButton icon="arrowRight" label={tr("Nudge right 10 units", "۱۰ واحد به راست")} size="sm" disabled={!glyph} onClick={() => studio.moveGlyphs([currentSlot.key], 10, 0, "Nudge glyph right")} />
                  <span aria-hidden />
                  <IconButton icon="arrowDown" label={tr("Nudge down 10 units", "۱۰ واحد به پایین")} size="sm" disabled={!glyph} onClick={() => studio.moveGlyphs([currentSlot.key], 0, -10, "Nudge glyph down")} />
                  <span aria-hidden />
                </div>
                <p className="flex-1 text-[10.5px] leading-relaxed text-muted">
                  {tr("Or pick the Move tool (V) and drag anywhere inside the rust selection box. Hold Shift while dragging to snap to 10-unit steps.", "یا ابزار جابه‌جایی (V) را بردارید و داخل کادر خط‌چین بکشید. با نگه‌داشتن Shift حرکت به گام‌های ۱۰ واحدی گرد می‌شود.")}
                </p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-1.5">
                <Button variant="outline" size="sm" icon="flipH" disabled={!glyph} onClick={() => transform({ sx: -1, sy: 1 }, "Flip glyph horizontally")}>
                  {tr("Flip horizontal", "آینهٔ افقی")}
                </Button>
                <Button variant="outline" size="sm" icon="flipV" disabled={!glyph} onClick={() => transform({ sx: 1, sy: -1 }, "Flip glyph vertically")}>
                  {tr("Flip vertical", "آینهٔ عمودی")}
                </Button>
                <Button variant="outline" size="sm" icon="rotateLeft" disabled={!glyph} onClick={() => transform({ rotate: -5 }, "Rotate glyph −5°")}>
                  {tr("Rotate −5°", "چرخش −۵°")}
                </Button>
                <Button variant="outline" size="sm" icon="rotateRight" disabled={!glyph} onClick={() => transform({ rotate: 5 }, "Rotate glyph +5°")}>
                  {tr("Rotate +5°", "چرخش +۵°")}
                </Button>
                <Button variant="outline" size="sm" icon="minus" disabled={!glyph} onClick={() => transform({ sx: 0.95, sy: 0.95 }, "Scale glyph 95%")}>
                  {tr("Scale 95%", "مقیاس ۹۵٪")}
                </Button>
                <Button variant="outline" size="sm" icon="plus" disabled={!glyph} onClick={() => transform({ sx: 1.05, sy: 1.05 }, "Scale glyph 105%")}>
                  {tr("Scale 105%", "مقیاس ۱۰۵٪")}
                </Button>
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                {tr("Transforms pivot on the ink centre. Horizontal flips, rotations and scaling update the advance; every move and transform is one undo step.", "تبدیل‌ها حول مرکز مرکب انجام می‌شوند. آینهٔ افقی، چرخش و مقیاس، عرض پیشروی را به‌روز می‌کنند و هر حرکت یک مرحلهٔ واگرد است.")}
              </p>
            </InspectorSection>

            <Divider className="my-4" />

            <InspectorSection title={tr("Ink & stroke engine", "مرکب و موتور ضربه‌ها")}>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="ink-weight" className="text-[10.5px] font-bold text-ink-soft">
                    {tr("Ink weight", "ضخامت مرکب")}
                  </label>
                  <span className="rounded-full bg-paper-deep/60 px-2 py-0.5 text-[10px] font-bold text-ink-soft tnum">{project.options.inkWidth} {tr("units", "واحد")}</span>
                </div>
                <input
                  id="ink-weight"
                  type="range"
                  min={14}
                  max={120}
                  step={1}
                  value={project.options.inkWidth}
                  onChange={(event) => studio.setOption("inkWidth", Number(event.target.value))}
                  className="w-full"
                />
                <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
                  {tr("Applied to every glyph when converting centerline strokes to closed outlines. Thinner weights suit small text; heavier weights suit displays.", "هنگام تبدیل ضربه‌های خطی به کانتورهای بسته روی همهٔ گلیف‌ها اعمال می‌شود. وزن سبک برای اندازه‌های کوچک و وزن سنگین برای نمایش مناسب‌تر است.")}
                </p>
              </div>
              <div className="mt-3">
                <Switch checked={project.options.pressure} onChange={(next) => studio.setOption("pressure", next)} label={tr("Use stylus pressure", "استفاده از فشار قلم")} description={tr("Ribbons get thinner or thicker along pressure-sensitive pen strokes. Mouse input stays constant.", "ربان‌ها در طول ضربه‌های حساس به فشار نازک‌تر یا ضخیم‌تر می‌شوند. ورودی ماوس ثابت می‌ماند.")} />
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                {tr("New strokes are decimated, smoothed and simplified (Ramer–Douglas–Peucker) before being stored. Pressure values are kept per sample.", "ضربه‌های تازه پیش از ذخیره، همگن‌سازی، هموار و ساده می‌شوند (رامر–داگلاس–پوکر). مقدار فشار برای هر نمونه نگه داشته می‌شود.")}
              </p>
            </InspectorSection>

            <Divider className="my-4" />

            <InspectorSection
              title={tr("Contours", "کانتورها")}
              action={
                <Button variant={contourEdit ? "soft" : "outline"} size="sm" icon="layers" aria-pressed={contourEdit} disabled={!glyph} onClick={() => setContourMode(!contourEdit)}>
                  {contourEdit ? tr("Editing on", "ویرایش روشن") : tr("Edit", "ویرایش")}
                </Button>
              }
            >
              {glyph && glyph.strokes.length ? (
                <ul className="thin-scrollbar max-h-[13rem] space-y-1.5 overflow-y-auto pe-0.5">
                  {glyph.strokes.map((s, index) => {
                    const active = s.id === selectedStrokeId;
                    return (
                      <li key={s.id} className={cn("flex items-center gap-1.5 rounded-xl border px-2 py-1.5 transition-colors", active ? "border-rust/45 bg-rust-soft/45" : "border-line/75 bg-paper-light/50")}>
                        <button
                          type="button"
                          className="flex min-w-0 flex-1 items-center gap-2 text-start"
                          aria-pressed={active}
                          onClick={() => {
                            if (!contourEdit) setContourMode(true);
                            setTool("select");
                            setSelectedStrokeId(s.id);
                          }}
                          title={tr("Select this contour for dragging with the Move tool", "این کانتور را برای کشیدن با ابزار جابه‌جایی انتخاب کنید")}
                        >
                          <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold", active ? "bg-rust text-white" : "bg-paper-deep text-ink-soft")}>{index + 1}</span>
                          <span className="truncate text-[11.5px] font-bold text-ink">{tr("Contour", "کانتور")} {index + 1}</span>
                          <span className="ms-auto shrink-0 text-[10px] font-semibold text-muted tnum">{s.points.length} pt</span>
                        </button>
                        <IconButton icon="trash" label={tr("Delete this contour", "حذف این کانتور")} size="sm" tone="bare" onClick={() => removeStrokes([s.id])} />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed border-line bg-paper-light/40 px-3 py-4 text-center text-[11.5px] leading-relaxed text-muted">
                  {tr("No contours yet. Draw a stroke on the canvas to start this glyph.", "هنوز کانتوری نیست. برای شروع این گلیف، یک ضربه روی بوم بکشید.")}
                </p>
              )}
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                {tr("Turn on Edit, pick the Move tool and drag one contour to reposition it inside the glyph. Moving a single contour changes ink only; moving the whole glyph also recalculates its advance. Use Delete to remove the selected contour.", "ویرایش را روشن کنید، ابزار جابه‌جایی را بردارید و یک کانتور را برای جابه‌جایی درون گلیف بکشید. جابه‌جایی یک کانتور فقط مرکب را تغییر می‌دهد؛ جابه‌جایی کل گلیف عرض پیشروی را نیز بازمحاسبه می‌کند. با Delete کانتور انتخاب‌شده حذف می‌شود.")}
              </p>
            </InspectorSection>

            <Divider className="my-4" />

            <InspectorSection title={tr("Review & completion", "بازبینی و تکمیل")}>
              <div className="flex flex-wrap gap-1.5">
                {(["drawn", "review", "complete"] as const).map((st) => (
                  <Button key={st} size="sm" variant={glyph?.status === st ? "dark" : "outline"} disabled={!glyph} aria-pressed={glyph?.status === st} icon={st === "complete" ? "check" : undefined} onClick={() => studio.setStatus(currentSlot.key, st)}>
                    {st === "drawn" ? tr("Drawn", "ترسیم‌شده") : st === "review" ? tr("Needs review", "بازبینی") : tr("Complete", "کامل")}
                  </Button>
                ))}
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                {tr("Status is editorial: the glyph is exported whether it is marked Drawn, Review or Complete. Complete simply means you have checked the form against your hand.", "وضعیت سلیقه‌ای و سرمقاله‌ای است: گلیف در هر سه حالت ترسیم‌شده، بازبینی یا کامل صادر می‌شود. «کامل» یعنی شکل را با دست‌نوشتهٔ خود سنجیده‌اید.")}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/75 bg-paper-light/45 px-3 py-2.5">
                <span className="text-[11px] font-semibold text-ink-soft">
                  {navSlots.length ? (
                    <>
                      <strong className="text-ink tnum">{navSlots.filter((s) => glyphs[s.key]?.status === "complete").length}</strong> / {navSlots.length} {tr("slots complete in this set", "جایگاه در این مجموعه کامل شده")}
                    </>
                  ) : null}
                </span>
                <div className="flex items-center gap-1.5">
                  <IconButton icon={rtl ? "arrowRight" : "arrowLeft"} label={tr("Previous glyph", "گلیف قبلی")} disabled={!prevSlot} onClick={() => setNavKey(prevSlot?.key)} />
                  <IconButton icon={rtl ? "arrowLeft" : "arrowRight"} label={tr("Next glyph", "گلیف بعدی")} disabled={!nextSlot} onClick={() => setNavKey(nextSlot?.key)} size="md" />
                </div>
              </div>
            </InspectorSection>
          </Card>
        </aside>
      </div>

      <span className="sr-only" aria-live="polite">
        {glyph
          ? tr(`${name} (${cpLabel(cp)}) ${formLabel(currentSlot.form)} form has ${glyph.strokes.length} contour(s), advance ${glyph.advanceWidth}.`, `${name} (${cpLabel(cp)}) شکل ${formLabel(currentSlot.form, "fa")} دارای ${glyph.strokes.length} کانتور و پیشروی ${glyph.advanceWidth} است.`)
          : tr(`${name} (${cpLabel(cp)}) has not been drawn yet.`, `${name} (${cpLabel(cp)}) هنوز رسم نشده است.`)}
      </span>
    </>
  );
}

function InspectorSection({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-2">
        <SectionLabel>{title}</SectionLabel>
        {action}
      </div>
      {children}
    </section>
  );
}

function MetricRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 border-b border-line/55 pb-1.5">
      <dt className="truncate text-[10px] font-bold text-muted" title={label}>
        {label}
      </dt>
      <dd className="mt-0.5 flex items-baseline gap-1.5">
        <span className="truncate text-[12.5px] font-extrabold text-ink tnum">{value}</span>
        {hint ? <span className="truncate font-mono text-[9px] text-muted/75">{hint}</span> : null}
      </dd>
    </div>
  );
}

function AdvanceField({ value, onCommit }: { value: number; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => {
    setDraft(String(value));
  }, [value]);
  const commit = (): void => {
    const parsed = Number(draft);
    if (Number.isFinite(parsed)) onCommit(parsed);
    else setDraft(String(value));
  };
  return (
    <input
      id="advance-width"
      type="number"
      min={0}
      max={65535}
      step={10}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      className={cn(inputClass, "h-10 font-mono text-[13px] font-bold tnum")}
      dir="ltr"
      inputMode="numeric"
      aria-label="Advance width"
    />
  );
}


import { useEffect, useMemo, useRef, useState } from "react";
import type { GlyphSlot, GlyphStatus } from "../types";
import { useI18n } from "../i18n";
import { baseStatus, formLabel, perSetCoverage, slotStatus, slotsForProject } from "../lib/coverage";
import { glyphKey, parseCodePointInput, requiredForms } from "../lib/unicode";
import { charName } from "../lib/names";
import { cn } from "../lib/cn";
import { useStudio, type GlyphFilter } from "../store/studio";
import { notify } from "../store/toast";
import { GlyphThumb } from "./GlyphThumb";
import { ArrangeSheet } from "./ArrangeSheet";
import { Button, Card, EmptyState, PageHeader, ProgressBar, SectionLabel, inputClass } from "./ui";
import { Icon } from "./Icon";

const PAGE = 96;

const STATUS_META: Record<GlyphStatus, { en: string; fa: string; dot: string; text: string }> = {
  missing: { en: "Missing", fa: "ناموجود", dot: "bg-line", text: "text-muted" },
  drawn: { en: "Drawn", fa: "ترسیم‌شده", dot: "bg-gold", text: "text-[#7b5c1f]" },
  review: { en: "Review", fa: "نیاز به بازبینی", dot: "bg-warn", text: "text-warn" },
  complete: { en: "Complete", fa: "کامل", dot: "bg-moss", text: "text-moss" },
};

const FORM_SHORT = {
  isol: { en: "Iso", fa: "تنها" },
  init: { en: "Ini", fa: "آغازی" },
  medi: { en: "Med", fa: "میانی" },
  fina: { en: "Fin", fa: "پایانی" },
  base: { en: "Glyph", fa: "نویسه" },
} as const;

interface CharEntry {
  cp: number;
  slots: GlyphSlot[];
  status: GlyphStatus;
  name: string;
  displayGlyphKey?: string;
}

export function GlyphMap() {
  const { tr, rtl } = useI18n();
  const project = useStudio((s) => s.project);
  const glyphs = useStudio((s) => s.glyphs);
  const activeSetId = useStudio((s) => s.activeSetId);
  const setActiveSet = useStudio((s) => s.setActiveSet);
  const charSearch = useStudio((s) => s.charSearch);
  const setCharSearch = useStudio((s) => s.setCharSearch);
  const glyphFilter = useStudio((s) => s.glyphFilter);
  const setGlyphFilter = useStudio((s) => s.setGlyphFilter);
  const multiSelect = useStudio((s) => s.multiSelect);
  const toggleMulti = useStudio((s) => s.toggleMulti);
  const clearMultiSelect = useStudio((s) => s.clearMultiSelect);
  const setArrangeMode = useStudio((s) => s.setArrangeMode);
  const arrangeMode = useStudio((s) => s.arrangeMode);
  const setStatus = useStudio((s) => s.setStatus);
  const openGlyph = useStudio((s) => s.openGlyph);
  const addCustomChar = useStudio((s) => s.addCustomChar);
  const [selecting, setSelecting] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [composer, setComposer] = useState("");
  const composerRef = useRef<HTMLInputElement>(null);

  const table = useMemo(() => (project ? slotsForProject(project) : null), [project]);
  const setStats = useMemo(() => (project ? perSetCoverage(project, glyphs) : []), [project, glyphs]);
  const effectiveSetId = setStats.some((s) => s.setId === activeSetId) ? activeSetId : setStats[0]?.setId ?? null;
  const activeSet = setStats.find((s) => s.setId === effectiveSetId) ?? null;
  const activeSetPack = activeSet?.packIds[0];

  const setSlots = useMemo(() => {
    if (!table || !effectiveSetId) return [];
    return table.slots.filter((s) => s.setIds.includes(effectiveSetId));
  }, [table, effectiveSetId]);

  const charEntries = useMemo<CharEntry[]>(() => {
    const map = new Map<number, GlyphSlot[]>();
    for (const slot of setSlots) {
      const arr = map.get(slot.codePoint) ?? [];
      arr.push(slot);
      map.set(slot.codePoint, arr);
    }
    return [...map.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([cp, slots]) => {
        const status = baseStatus(slots, glyphs);
        const iso = slots.find((s) => s.inCmap && (glyphs[s.key]?.strokes.length ?? 0) > 0);
        const any = iso ?? slots.find((s) => (glyphs[s.key]?.strokes.length ?? 0) > 0);
        return { cp, slots, status, name: charName(cp), displayGlyphKey: any?.key };
      });
  }, [setSlots, glyphs]);

  const counts = useMemo(() => {
    const result: Record<GlyphFilter, number> = { all: charEntries.length, missing: 0, drawn: 0, review: 0, complete: 0 };
    for (const entry of charEntries) result[entry.status] += 1;
    return result;
  }, [charEntries]);

  const filtered = useMemo(() => {
    const query = charSearch.trim().toLowerCase();
    return charEntries.filter((entry) => {
      if (glyphFilter !== "all" && entry.status !== glyphFilter) return false;
      if (!query) return true;
      const char = String.fromCodePoint(entry.cp).toLowerCase();
      const hex4 = entry.cp.toString(16).toUpperCase().padStart(4, "0").toLowerCase();
      if (char === query || query === `${char}`) return true;
      if (query === `u+${hex4}` || query === `0x${hex4}` || hex4 === query.replace(/^u\+|^0x/, "") || hex4.endsWith(query.replace(/^u\+|^0x/, ""))) return true;
      if (entry.name.toLowerCase().includes(query)) return true;
      if (activeSet?.label.toLowerCase().includes(query)) return true;
      return entry.slots.some((s) => s.form.toLowerCase().includes(query) || formLabel(s.form).toLowerCase().includes(query));
    });
  }, [charEntries, charSearch, glyphFilter, activeSet?.label]);

  useEffect(() => {
    setLimit(PAGE);
  }, [effectiveSetId, charSearch, glyphFilter]);

  if (!project || !table || !activeSet) {
    return (
      <>
        <PageHeader eyebrow={tr("Capture", "ثبت")} title={tr("Character map", "نقشهٔ نویسه‌ها")} />
        <EmptyState className="mt-8" icon="grid" title={tr("No script set selected", "هیچ مجموعهٔ خطی انتخاب نشده")} body={tr("Return to the welcome screen and create a project with at least one script pack.", "به صفحهٔ آغازین برگردید و پروژه‌ای با دست‌کم یک بستهٔ خطی بسازید.")} />
      </>
    );
  }

  const inkWidth = project.options.inkWidth;
  const pressure = project.options.pressure;
  const nextMissing = table.slots.find((s) => !glyphs[s.key]) ?? null;
  const visible = filtered.slice(0, limit);
  const activePackLabel = activeSetPack === "custom" ? tr("Custom additions", "افزوده‌های سفارشی") : activeSet.label;

  const openSlotForChar = (entry: CharEntry, slot?: GlyphSlot): void => {
    const chosen = slot ?? entry.slots.find((s) => !glyphs[s.key]) ?? entry.slots.find((s) => glyphs[s.key]?.status !== "complete") ?? entry.slots[0];
    if (chosen) openGlyph(chosen.key);
  };

  const capturedKeysFor = (entry: CharEntry): string[] => entry.slots.filter((s) => glyphs[s.key]).map((s) => s.key);

  const onComposerSubmit = (): void => {
    const cp = parseCodePointInput(composer);
    if (cp === null) {
      notify(tr("Enter one character or a codepoint such as U+4F60.", "یک نویسه یا کد مانند U+4F60 وارد کنید."), "error");
      return;
    }
    const result = addCustomChar(cp);
    if (!result.ok) {
      notify(result.message ?? tr("That codepoint cannot be added.", "این کد قابل افزودن نیست."), "error");
      return;
    }
    const forms = requiredForms(cp);
    const key = glyphKey(cp, forms[0] ?? "base");
    setComposer("");
    openGlyph(key);
    notify(tr(`Added U+${cp.toString(16).toUpperCase().padStart(4, "0")} to the capture table.`, `کد U+${cp.toString(16).toUpperCase().padStart(4, "0")} به میز ثبت افزوده شد.`), "success");
  };

  return (
    <>
      <PageHeader
        eyebrow={tr("Capture", "ثبت")}
        title={tr("Character map", "نقشهٔ نویسه‌ها")}
        description={tr(
          "Every script pack expands into characters and required positional forms. Tiles show the aggregate state; open a character to draw one specific form. Completed work never leaves this tab.",
          "هر بستهٔ خطی به نویسه‌ها و شکل‌های جایگاهی لازم تبدیل می‌شود. کاشی‌ها وضعیت کلی را نشان می‌دهند؛ برای رسم یک شکل مشخص، نویسه را باز کنید.",
        )}
        actions={
          <>
            <Button
              variant={selecting ? "dark" : "outline"}
              icon="select"
              aria-pressed={selecting}
              onClick={() => {
                setSelecting((v) => {
                  const next = !v;
                  if (!next) clearMultiSelect();
                  return next;
                });
              }}
            >
              {selecting ? tr("Done selecting", "پایان انتخاب") : tr("Select glyphs", "انتخاب گلیف‌ها")}
            </Button>
            <Button
              icon="pen"
              disabled={!nextMissing}
              onClick={() => {
                if (!nextMissing) return;
                setActiveSet(nextMissing.setIds[0]);
                openGlyph(nextMissing.key);
              }}
            >
              {nextMissing ? tr("Draw next missing", "رسم نویسهٔ بعدی") : tr("All slots captured", "همه ثبت شدند")}
            </Button>
          </>
        }
      />

      {/* Unicode composer */}
      <Card className="mt-6 p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-paper-light text-rust">
              <Icon name="sparkle" size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-[12.5px] font-extrabold text-ink">{tr("Unicode composer", "ترکیب‌گر یونیکد")}</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
                {tr("Add any character as a hand-drawn glyph: a rare Kanji, a symbol, an emoji codepoint. Positional forms follow the script’s joining rules.", "هر نویسه را به‌عنوان گلیف دست‌نویس اضافه کنید: کانجی کم‌کاربرد، نماد یا کد ایموجی. شکل‌های جایگاهی از قواعد اتصال خط پیروی می‌کنند.")}
              </p>
            </div>
          </div>
          <form
            className="flex w-full shrink-0 gap-2 lg:w-[430px]"
            onSubmit={(event) => {
              event.preventDefault();
              onComposerSubmit();
            }}
          >
            <label htmlFor="unicode-composer" className="sr-only">
              {tr("Unicode character or codepoint", "نویسه یا کد یونیکد")}
            </label>
            <input
              id="unicode-composer"
              ref={composerRef}
              value={composer}
              onChange={(event) => setComposer(event.target.value)}
              className={cn(inputClass, "font-mono text-[12px]")}
              placeholder={tr("e.g. U+4F60 or 你", "مثلاً U+4F60 یا 你")}
              maxLength={40}
              autoComplete="off"
              spellCheck={false}
              dir="ltr"
            />
            <Button type="submit" icon="plus" disabled={!composer.trim()}>
              {tr("Add glyph", "افزودن")}
            </Button>
          </form>
        </div>
      </Card>

      <Card className="mt-4 overflow-hidden">
        {/* Script set chips */}
        <div className="border-b border-line/75 px-4 pb-3 pt-4 sm:px-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <SectionLabel>{tr("Script set", "مجموعهٔ خط")}</SectionLabel>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="font-display text-[25px] font-semibold leading-tight tracking-[-0.02em] text-ink">{activePackLabel}</h2>
                <span className="text-[11.5px] font-semibold text-muted tnum">
                  {activeSet.capturedChars} / {activeSet.totalChars} {tr("characters captured", "نویسه ثبت شد")}
                </span>
              </div>
            </div>
            <div className="w-full max-w-[260px]">
              <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-bold text-muted">
                <span>{tr("This set", "این مجموعه")}</span>
                <span className="tnum">{activeSet.stats.percentCaptured}% {tr("slots", "جایگاه")}</span>
              </div>
              <ProgressBar value={activeSet.stats.percentCaptured} label={`${activeSet.label} captured coverage`} />
            </div>
          </div>

          <div className="no-scrollbar -mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label={tr("Choose a script set", "انتخاب مجموعهٔ خط")}>
            {setStats.map((s) => {
              const active = s.setId === effectiveSetId;
              return (
                <button
                  key={s.setId}
                  type="button"
                  onClick={() => {
                    setActiveSet(s.setId);
                    setSelecting(false);
                  }}
                  aria-pressed={active}
                  title={s.label}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors",
                    active ? "border-ink bg-ink text-paper-light" : "border-line bg-paper-light/55 text-ink-soft hover:border-ink/25 hover:bg-paper-light",
                  )}
                >
                  <span className="max-w-[13rem] truncate">{rtl ? s.labelFa : s.label}</span>
                  <span className={cn("text-[10px] font-bold tnum", active ? "text-paper/55" : "text-muted")}>
                    {s.capturedChars}/{s.totalChars}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {arrangeMode && multiSelect.length > 0 ? (
          <div className="p-4 sm:p-5">
            <ArrangeSheet onDone={() => setArrangeMode(false)} />
          </div>
        ) : (
          <>
            {/* Search / filter */}
            <div className="flex flex-col gap-3 border-b border-line/75 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-[330px]">
                <Icon name="search" size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
                <label htmlFor="glyph-search" className="sr-only">
                  {tr("Search characters by name, codepoint or character", "جست‌وجوی نویسه با نام، کد یا نویسه")}
                </label>
                <input
                  id="glyph-search"
                  value={charSearch}
                  onChange={(event) => setCharSearch(event.target.value)}
                  className={cn(inputClass, "h-9 ps-9 pe-9 text-[12px]")}
                  placeholder={tr("Search name, U+0628, «ب»…", "جست‌وجوی نام، U+0628، «ب»…")}
                  autoComplete="off"
                  spellCheck={false}
                />
                {charSearch ? (
                  <button
                    type="button"
                    aria-label={tr("Clear search", "پاک‌کردن جست‌وجو")}
                    onClick={() => setCharSearch("")}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted hover:bg-ink/5 hover:text-ink"
                  >
                    <Icon name="x" size={13} />
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={tr("Filter by status", "پالایش بر اساس وضعیت")}>
                {(
                  [
                    ["all", tr("All", "همه")],
                    ["missing", tr("Missing", "ناموجود")],
                    ["drawn", tr("Drawn", "ترسیم‌شده")],
                    ["review", tr("Review", "بازبینی")],
                    ["complete", tr("Complete", "کامل")],
                  ] as Array<[GlyphFilter, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={glyphFilter === id}
                    onClick={() => setGlyphFilter(id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10.5px] font-bold transition-colors",
                      glyphFilter === id ? "border-rust/35 bg-rust-soft text-rust-dark" : "border-line bg-paper-light/50 text-ink-soft hover:bg-paper-light",
                    )}
                  >
                    {label}
                    <span className="opacity-55 tnum">{counts[id]}</span>
                  </button>
                ))}
              </div>
            </div>

            {multiSelect.length > 0 && !arrangeMode ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rust/20 bg-rust-soft/45 px-4 py-3 sm:px-5" role="status" aria-live="polite">
                <p className="text-[12px] font-extrabold text-ink">
                  {tr(`${multiSelect.length} glyph${multiSelect.length === 1 ? "" : "s"} selected`, `${multiSelect.length} گلیف انتخاب شد`)}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    icon="move"
                    disabled={multiSelect.length < 2}
                    title={multiSelect.length < 2 ? tr("Select at least two glyphs to arrange them together", "برای چیدمان همراه، دست‌کم دو گلیف انتخاب کنید") : undefined}
                    onClick={() => setArrangeMode(true)}
                  >
                    {tr("Arrange selection", "چیدمان انتخاب")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    icon="check"
                    onClick={() => {
                      setStatus(multiSelect, "complete");
                      notify(tr(`Marked ${multiSelect.length} glyph slot(s) complete.`, `${multiSelect.length} جایگاه گلیف کامل شد.`), "success");
                    }}
                  >
                    {tr("Mark complete", "کامل‌شده")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={clearMultiSelect}>
                    {tr("Clear", "پاک‌کردن")}
                  </Button>
                </div>
              </div>
            ) : null}

            {visible.length === 0 ? (
              <div className="px-5 py-12">
                <EmptyState
                  icon="search"
                  title={tr("No characters match", "نویسه‌ای یافت نشد")}
                  body={tr("Try a different search, clear the status filter, or add the character with the Unicode composer above.", "جست‌وجوی دیگری را امتحان کنید، پالایهٔ وضعیت را پاک کنید یا نویسه را با ترکیب‌گر یونیکد بالا اضافه کنید.")}
                  action={
                    <Button
                      variant="outline"
                      onClick={() => {
                        setCharSearch("");
                        setGlyphFilter("all");
                      }}
                    >
                      {tr("Reset search & filter", "بازنشانی جست‌وجو و پالایه")}
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="p-4 sm:p-5">
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 min-[1500px]:grid-cols-10" dir={rtl ? "rtl" : "ltr"}>
                  {visible.map((entry) => (
                    <GlyphTile
                      key={entry.cp}
                      entry={entry}
                      selecting={selecting}
                      selected={(() => {
                        const keys = capturedKeysFor(entry);
                        return keys.length > 0 && keys.every((k) => multiSelect.includes(k));
                      })()}
                      inkWidth={inkWidth}
                      pressure={pressure}
                      glyphs={glyphs}
                      onOpen={(slot) => openSlotForChar(entry, slot)}
                      onToggle={() => {
                        const keys = capturedKeysFor(entry);
                        if (!keys.length) {
                          openSlotForChar(entry);
                          return;
                        }
                        const all = keys.every((k) => multiSelect.includes(k));
                        if (all) keys.forEach((k) => toggleMulti(k));
                        else keys.filter((k) => !multiSelect.includes(k)).forEach((k) => toggleMulti(k));
                      }}
                    />
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[11px] font-semibold text-muted">
                  <span>
                    {tr(
                      `Showing ${Math.min(limit, filtered.length).toLocaleString("en-US")} of ${filtered.length.toLocaleString("en-US")} characters in this set`,
                      `نمایش ${Math.min(limit, filtered.length).toLocaleString("en-US")} از ${filtered.length.toLocaleString("en-US")} نویسه در این مجموعه`,
                    )}
                  </span>
                  {limit < filtered.length ? (
                    <Button variant="outline" size="sm" icon="chevronDown" onClick={() => setLimit((v) => v + PAGE)}>
                      {tr(`Show ${Math.min(PAGE, filtered.length - limit)} more`, `نمایش ${Math.min(PAGE, filtered.length - limit)} مورد بیشتر`)}
                    </Button>
                  ) : null}
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      <p className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
        <Icon name="info" size={13} className="mt-0.5 shrink-0" />
        {tr(
          "Tiles show required glyph slots. Arabic-script letters need isolated, initial, medial and final forms; use the form buttons on a tile to open a specific form. Selecting is for dragging several glyphs together in the Arrange sheet.",
          "کاشی‌ها جایگاه‌های لازم گلیف را نشان می‌دهند. حروف عربی‌نویس به شکل‌های تنها، آغازی، میانی و پایانی نیاز دارند؛ با دکمه‌های شکل روی هر کاشی شکل دلخواه را باز کنید. انتخاب چندتایی برای جابه‌جایی چند گلیف با هم در برگهٔ چیدمان است.",
        )}
      </p>
      <span className="sr-only" aria-live="polite">
        {activeSet.stats.missing === 0
          ? tr("Every glyph slot in this set is captured.", "همهٔ جایگاه‌های گلیف این مجموعه ثبت شده‌اند.")
          : tr(`${activeSet.stats.missing} glyph slots are still missing in this set.`, `${activeSet.stats.missing} جایگاه گلیف هنوز در این مجموعه ناموجود است.`)}
      </span>
    </>
  );
}

function GlyphTile({
  entry,
  selecting,
  selected,
  inkWidth,
  pressure,
  glyphs,
  onOpen,
  onToggle,
}: {
  entry: CharEntry;
  selecting: boolean;
  selected: boolean;
  inkWidth: number;
  pressure: boolean;
  glyphs: ReturnType<typeof useStudio.getState>["glyphs"];
  onOpen: (slot?: GlyphSlot) => void;
  onToggle: () => void;
}) {
  const { tr, rtl } = useI18n();
  const meta = STATUS_META[entry.status];
  const glyph = entry.displayGlyphKey ? glyphs[entry.displayGlyphKey] : undefined;
  const char = String.fromCodePoint(entry.cp);
  const multi = entry.slots.length > 1;
  const combining = entry.slots.some((s) => s.mark !== "none");
  const capturedCount = entry.slots.filter((s) => glyphs[s.key]).length;
  const anyCaptured = capturedCount > 0;
  const hex4 = entry.cp.toString(16).toUpperCase().padStart(4, "0");
  const openLabel = tr(`Draw ${entry.name} (U+${hex4})`, `طراحی ${entry.name} (U+${hex4})`);
  const statusLabel = rtl ? meta.fa : meta.en;
  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-col overflow-hidden rounded-[18px] border bg-paper-light/80 transition-all duration-200 hover:-translate-y-0.5 hover:bg-paper-light hover:shadow-[0_18px_30px_-22px_rgba(27,26,23,0.45)]",
        selected ? "border-rust/70 bg-rust-soft/35 ring-2 ring-rust/25" : anyCaptured ? "border-line" : "border-line/70 bg-paper-light/45",
      )}
    >
      {selecting && anyCaptured ? (
        <button
          type="button"
          aria-label={selected ? tr(`Deselect ${entry.name}`, `لغو انتخاب ${entry.name}`) : tr(`Select ${entry.name}`, `انتخاب ${entry.name}`)}
          aria-pressed={selected}
          onClick={onToggle}
          className={cn(
            "absolute start-1.5 top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-md border transition-colors",
            selected ? "border-rust bg-rust text-white" : "border-line bg-paper-light text-transparent hover:border-ink/40",
          )}
        >
          <Icon name="check" size={11} strokeWidth={2.8} />
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => {
          if (selecting && anyCaptured) onToggle();
          else onOpen();
        }}
        aria-label={openLabel}
        title={`${entry.name} · U+${hex4} · ${statusLabel}`}
        className="relative flex h-[96px] w-full items-center justify-center px-2 pb-1 pt-3"
      >
        {glyph && glyph.strokes.length ? (
          <GlyphThumb glyph={glyph} inkWidth={inkWidth} pressure={pressure} className="h-[68px] w-[88%] text-ink" />
        ) : (
          <span className="select-none text-center text-[36px] leading-none text-ink/40" style={{ fontFamily: '"Vazirmatn Variable", "Noto Naskh Arabic", "Noto Sans", "DejaVu Sans", serif' }} aria-hidden dir="auto">
            {combining ? `◌${char}` : char}
          </span>
        )}
        {multi ? (
          <span className={cn("absolute end-2 top-2 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold tabular-nums", entry.status === "missing" ? "bg-paper-deep/70 text-muted" : "bg-rust-soft text-rust-dark")}>
            {capturedCount}/{entry.slots.length}
          </span>
        ) : null}
      </button>
      {multi ? (
        <div className="flex items-center justify-between gap-1 border-t border-line/65 bg-paper-light/45 px-1.5 py-1.5">
          {entry.slots.map((slot) => {
            const st = statusWithGlyph(slot, glyphs);
            const short = FORM_SHORT[slot.form];
            return (
              <button
                key={slot.key}
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onOpen(slot);
                }}
                title={`${formLabel(slot.form, rtl ? "fa" : "en")} · ${statusLabelOf(st, rtl)}`}
                aria-label={tr(`Draw ${entry.name} — ${formLabel(slot.form)} form`, `طراحی ${entry.name} — شکل ${formLabel(slot.form, "fa")}`)}
                className={cn(
                  "inline-flex flex-1 items-center justify-center gap-1 rounded-md px-1 py-1 text-[9px] font-extrabold transition-colors hover:bg-rust-soft focus-visible:bg-rust-soft",
                  st === "missing" ? "text-muted" : "text-ink-soft",
                )}
              >
                <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_META[st].dot)} aria-hidden />
                <span>{rtl ? short.fa : short.en}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-1 border-t border-line/65 bg-paper-light/45 px-2.5 py-1.5">
          <span className={cn("inline-flex items-center gap-1.5 text-[9.5px] font-bold", meta.text)}>
            <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} aria-hidden />
            {statusLabel}
          </span>
          <span className="font-mono text-[9px] text-muted/80">U+{hex4}</span>
        </div>
      )}
    </article>
  );
}

function statusWithGlyph(slot: GlyphSlot, glyphs: ReturnType<typeof useStudio.getState>["glyphs"]): GlyphStatus {
  return slotStatus(slot, glyphs);
}

function statusLabelOf(status: GlyphStatus, rtl: boolean): string {
  return rtl ? STATUS_META[status].fa : STATUS_META[status].en;
}

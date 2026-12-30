import { useMemo } from "react";
import { HANGUL_SYLLABLES, HANZI_COMMON, KANJI_COMMON } from "../data/curated";
import { PACKS, setsForPack } from "../data/sets";
import { useI18n } from "../i18n";
import { Badge, Card, Divider, PageHeader, SectionLabel } from "./ui";
import { Icon, type IconName } from "./Icon";

const VERSION = "1.0.0";

const SHAPING_NOTES: Record<string, { en: string; fa: string }> = {
  latin: {
    en: "liga: fi, fl, ff, ffi, ffl whenever f/i/l are drawn; GPOS kern + legacy kern from a curated optical pair list; locl ROM maps cedilla ş ţ to comma-below ș ț only when both forms are drawn. Turkish and Serbian locl are not synthesized; Unicode ı İ and Serbian Cyrillic letters are used as typed.",
    fa: "liga برای fi/fl/ff/ffi/ffl در صورت رسم f/i/l؛ GPOS kern و kern قدیمی از فهرست جفت‌های اپتیکی؛ locl رومانیایی تنها وقتی هر دو شکل ş و ș رسم شده باشند. locl ترکی و صربی ساخته نمی‌شود.",
  },
  arabic: {
    en: "GSUB isol/init/medi/fina for every drawn joining form, rlig for lam-alef (lam.init/medi + alef.fina), calt registered with no substitutions, GPOS mark-to-base for drawn harakat. Joining follows Unicode joining types for the core Arabic/Persian/Urdu/Pashto letters; rare Extended-A letters default to dual-joining.",
    fa: "GSUB برای isol/init/medi/fina، rlig برای لام‌الف و GPOS mark برای حرکات. calt ثبت می‌شود اما جانشینی ندارد. اتصال بر پایهٔ نوع اتصال یونیکد است.",
  },
  "urdu-pashto": {
    en: "Same Arabic-script GSUB/GPOS engine as Persian/Arabic. Urdu and Pashto letters get isolated/final or all four forms according to the joining table. Arabic Supplement/Extended-A/B extra letters default to dual-joining unless in the right-joining list.",
    fa: "همان موتور GSUB/GPOS عربی. حروف اردو و پشتو شکل‌های لازم را می‌گیرند. حروف نادر افزوده پیش‌فرض دوطرفه‌اتصال‌اند.",
  },
  cyrillic: { en: "cmap only. No GSUB/GPOS is required for these characters beyond what the Latin-style kern table provides (none for Cyrillic).", fa: "فقط cmap. هیچ GSUB/GPOS ویژه‌ای برای سیریلیک ساخته نمی‌شود." },
  greek: { en: "Greek and polytonic Greek are cmap-only; combining marks, when drawn, receive the same optional mark-to-base positioning as other marks if a mark group exists. No Greek ligatures or locale forms are generated.", fa: "یونانی و چندنغمه‌ای فقط cmap هستند؛ لیگاچر یا شکل محلی یونانی ساخته نمی‌شود." },
  hebrew: { en: "GPOS mark-to-base for drawn niqqud/cantillation marks. No mark-to-mark stacking; a shin dot and dagesh drawn as one combined mark will not stack, they attach singly. Final letters are separate code points, not GSUB forms.", fa: "GPOS mark برای نقطه‌گذاری‌های رسم‌شده. چیدمان روی‌همِ نشانه‌ها پشتیبانی نمی‌شود." },
  devanagari: {
    en: "half: consonant + virama → synthesized half form; akhn: 15 curated common conjuncts when both consonants and virama are drawn; nukt: 8 precomposed base+nukta letters; GPOS mark-to-base for Mn signs and matras; dev2 and deva script tags. Reph, pre-base-matra kerning and three-consonant clusters beyond pairwise half forms are not synthesized.",
    fa: "half برای صامت+ویراما، akhn برای ۱۵ پیوند پرکاربرد، nukt برای ۸ حرف پیش‌ترکیبی، و GPOS mark. ریف و خوشه‌های سه‌صامتی ساده ساخته نمی‌شوند.",
  },
  bengali: { en: "half forms; 10 curated akhn conjuncts; nukt for ড় ঢ় য়; GPOS mark-to-base; bng2 and beng tags. Reph and conjuncts outside the curated list rely on half forms only.", fa: "نیم‌شکل‌ها، ۱۰ پیوند پرکاربرد akhn، nukt و GPOS mark. ریف ساخته نمی‌شود." },
  gurmukhi: { en: "half forms; nukt for 6 precomposed letters; GPOS mark-to-base; gur2 and guru tags. No curated akhn ligatures are generated for Gurmukhi.", fa: "نیم‌شکل، nukt برای ۶ حرف و GPOS mark. لیگاچر akhn پخته‌شده‌ای برای گورموکهی ساخته نمی‌شود." },
  gujarati: { en: "half forms for consonant + virama; GPOS mark-to-base; gjr2 and gujr tags. No nukt compositions or curated akhn ligatures are generated.", fa: "نیم‌شکل و GPOS mark. nukt و akhn ساخته نمی‌شوند." },
  tamil: { en: "half forms for consonant + virama when virama is drawn; GPOS mark-to-base; taml tag. No curated akhn ligatures; reph does not apply.", fa: "نیم‌شکل و GPOS mark با برچسب taml. akhn ساخته نمی‌شود." },
  telugu: { en: "half forms; GPOS mark-to-base; tel2 and telu tags. No nukt or akhn ligatures.", fa: "نیم‌شکل و GPOS mark. nukt/akhn ساخته نمی‌شود." },
  kannada: { en: "half forms; GPOS mark-to-base; knd2 and knda tags. No nukt or akhn ligatures.", fa: "نیم‌شکل و GPOS mark. nukt/akhn ساخته نمی‌شود." },
  malayalam: { en: "half forms for consonant + virama; GPOS mark-to-base; mlm2 and mlym tags. No reph or curated conjunct ligatures.", fa: "نیم‌شکل و GPOS mark. ریف و akhn ساخته نمی‌شوند." },
  thai: { en: "GPOS mark-to-base for drawn Mn vowels and tone marks; thai tag. No GSUB substitutions (no ccmp or contextual alternates). Spacing vowels are ordinary cmap glyphs.", fa: "GPOS mark برای مصوت‌ها و علامت‌های آهنگ؛ بدون GSUB." },
  lao: { en: "GPOS mark-to-base for drawn nonspacing marks; lao tag. No GSUB substitutions.", fa: "GPOS mark برای نشانه‌ها؛ بدون GSUB." },
  armenian: { en: "cmap only. The ligature և is available as its own Unicode code point U+0587 when drawn; no GSUB is generated.", fa: "فقط cmap. لیگاچر և به‌صورت نویسه‌ای جداگانه رسم می‌شود." },
  georgian: { en: "cmap only, covering Asomtavruli, Nuskhuri, Mkhedruli and Mtavruli code points. No casing or ligature GSUB.", fa: "فقط cmap برای چهار گونهٔ خط گرجی؛ بدون GSUB." },
  ethiopic: { en: "cmap only. Each Ethiopic syllable series is its own code point; no GSUB/GPOS is generated.", fa: "فقط cmap؛ هر هجا نویسهٔ مستقل است." },
  hangul: {
    en: `Full modern/compatibility jamo and ${[...HANGUL_SYLLABLES].length} frequency-ranked precomposed syllables in cmap. No Unicode-to-jamo composition or GSUB: jamo and syllables are independent glyphs; the composer adds syllables.`,
    fa: `جاموها و ${[...HANGUL_SYLLABLES].length} هجای پیش‌ترکیبی پرکاربرد فقط در cmap. ترکیب خودکار جامو‌ها به هجا انجام نمی‌شود؛ هجا را با ترکیب‌گر اضافه کنید.`,
  },
  japanese: {
    en: `Hiragana, Katakana, CJK punctuation/fullwidth forms and ${[...KANJI_COMMON].length} frequency-ranked Kanji in cmap. No GSUB/GPOS beyond none; add any other Kanji with the composer.`,
    fa: `هیراگانا، کاتاکانا، نشانه‌های CJK و ${[...KANJI_COMMON].length} کانجی پرکاربرد در cmap. هر کانجی دیگر را با ترکیب‌گر اضافه کنید.`,
  },
  chinese: {
    en: `CJK punctuation/fullwidth forms and ${[...HANZI_COMMON].length} frequency-ranked Hanzi in cmap. Add any of the other ~20,000+ ideographs individually with the composer; the full blocks are deliberately not listed.`,
    fa: `نشانه‌ها و ${[...HANZI_COMMON].length} هانزی پرکاربرد در cmap. هر هانزوی دیگر را با ترکیب‌گر اضافه کنید؛ کل بلوک‌ها عمداً فهرست نشده‌اند.`,
  },
  math: {
    en: "cmap glyphs for Greek/math letters, operators, arrows, relations, set theory, calculus, geometry, number forms, letterlike symbols, super/subscripts and technical symbols. Formulas are plain text; no OpenType MATH table, no automatic fraction building or stretchy brackets are generated.",
    fa: "گلیف‌های cmap برای حروف یونانی/ریاضی، عملگرها، پیکان‌ها، مجموعه‌ها، حساب، هندسه، فرم‌های عددی، نویسه‌های حرف‌گونه، بالا/زیرنویس و نمادهای فنی. فرمول‌ها متن ساده‌اند؛ جدول MATH ساخته نمی‌شود.",
  },
};

const LIMITATIONS: Array<[string, string]> = [
  ["Session memory only", "Glyphs live in a Zustand store for the current tab. There is no backend, database, localStorage, IndexedDB, cookie or autosave; export the project JSON before closing or reloading."],
  ["Only drawn glyphs are exported", "Missing slots are never filled with hidden fallbacks. A script is not claimed unless its required GSUB/GPOS rules could be built from your drawings; Validate lists exactly which forms remain."],
  ["WOFF 2 is not generated", "TTF, CFF-based OTF and WOFF 1.0 are supported. WOFF 2 needs a Brotli/WASM transform that would add megabytes to the client bundle, so it is documented as unavailable and the TTF is the source for any external WOFF 2 packer."],
  ["Arabic contextual alternates", "calt exists in GSUB with zero lookups, and optional contextual alternates are not fabricated. Only lam-alef rlig is synthesized. Tatweel is a drawable glyph, not automatic kashida. Harakat attach with single-level mark-to-base; mark-to-mark stacking for shadda + vowel sequences is not synthesized."],
  ["Joining-type boundary", "Joining types for core Persian/Arabic/Urdu/Pashto letters are explicit. Rare Arabic Supplement/Extended-A/B letters not in the right-joining list are treated as dual-joining, so the Capture table may ask for forms those characters never use."],
  ["Indic depth", "The browser engine generates half forms by scaling the drawn consonant, plus curated akhn pairs for Devanagari and Bengali and nukta composition where precomposed forms exist. Reph (Ra + virama), certain three-consonant clusters, pref/blwf/pstf/vatu/cjct transformations, eyelash-ra, Malayalam chillus as reordered forms and script-specific conjuncts outside the curated list are not synthesized. Oriya, Sinhala, Myanmar, Khmer, Tibetan and other Indic/South-East Asian blocks are not in this catalog."],
  ["Hebrew marks", "GPOS mark-to-base covers niqqud and cantillation marks one at a time. Stacking a dagesh with a vowel or a shin dot with another point may overlap."],
  ["East Asian depth", "CJK coverage is a curated, frequency-ranked starter set (360 Hangul syllables, 420 Kanji, 420 Hanzi) plus the full Kana blocks. The complete CJK Unified Ideographs, Hangul Syllables or Ethiopic blocks are intentionally not listed; add codepoints with the Unicode composer. No automatic jamo composition, vertical writing or ideographic variation sequences are supported."],
  ["Math depth", "The font has real math glyphs and cmap coverage but no OpenType MATH table. Fractions, radicals and large operators do not grow or stack automatically; write formulas linearly as in plain text."],
  ["OTF & WOFF internals", "OTF is produced via opentype.js CFF generation and then has this studio's GSUB/GPOS/GDEF/kern tables injected into its SFNT. WOFF 1.0 uses zlib compression via fflate. Both companions carry the same glyph IDs and shaping tables as the TTF; the TTF is the primary, best-tested artifact."],
  ["Fonts are not verified by an external sanitizer", "The build validates table sizes, checksums, cmap coverage, glyph IDs, metrics and shaping contracts inside the app, and the test suite shapes with HarfBuzz.js. That is not a substitute for a full FontBakery run on a production family."],
  ["Licensing is your responsibility", "Exported fonts are produced from your drawings. The license field is written into name IDs 13/14 and LICENSE.txt, but the studio does not give legal advice; keep third-party outlines and names out of your project."],
];

const SHORTCUTS: Array<[string, string]> = [
  ["B", "Pen tool"],
  ["V", "Move / select glyph"],
  ["E", "Erase strokes"],
  ["H", "Pan the canvas"],
  ["Ctrl/⌘ + Z", "Undo the last edit"],
  ["Ctrl/⌘ + Shift + Z or Ctrl + Y", "Redo"],
  ["Arrow keys", "Nudge selected glyph by 10 units"],
  ["Shift + arrows", "Nudge by 50 units"],
  ["Shift while dragging", "Snap glyph movement to 10-unit steps"],
  ["Delete / Backspace", "Delete the selected contour while editing contours"],
  ["Esc", "Deselect the active contour"],
];

const CREDITS: Array<[string, string]> = [
  ["React 19 + Vite 7 + TypeScript 5", "Static single-file build; deployable to any static host, including GitHub Pages."],
  ["Tailwind CSS v4", "Design tokens and responsive layout."],
  ["Zustand", "In-memory state and undo/redo history. No persistence middleware."],
  ["opentype.js 2", "CFF/OTF generation and parsing helpers; TTF and layout tables are written by this project."],
  ["fflate", "WOFF 1.0 table compression and the ZIP export kit."],
  ["HarfBuzz.js, fontkit (tests)", "Real shaping tests for Arabic/Persian, Devanagari, Hebrew and Thai; font parsing checks in Node."],
  ["Manrope, Fraunces, Vazirmatn", "Self-hosted interface typefaces under the SIL Open Font License 1.1."],
];

export function About() {
  const { tr, rtl } = useI18n();

  const tracked = useMemo(() => {
    const map = new Map<string, number>();
    for (const pack of PACKS) {
      const uniq = new Set<number>();
      for (const set of setsForPack(pack.id)) for (const cp of set.cps) uniq.add(cp);
      map.set(pack.id, uniq.size);
    }
    return map;
  }, []);

  const totalTracked = useMemo(() => {
    const uniq = new Set<number>();
    for (const pack of PACKS) for (const set of setsForPack(pack.id)) for (const cp of set.cps) uniq.add(cp);
    return uniq.size;
  }, []);

  return (
    <>
      <PageHeader
        eyebrow={tr("About", "درباره")}
        title={tr("Qalam Studio", "قلم استودیو")}
        description={tr(
          "A browser-only handwriting-to-font studio for Persian, Arabic-script, Latin, Cyrillic, Greek, Hebrew, eight Indic scripts, Thai, Lao, Armenian, Georgian, Ethiopic, Hangul, Kana, curated CJK and mathematical notation. Draw with mouse, finger or stylus; get a real font — no server, no account, no database.",
          "کارگاه تبدیل دست‌خط به فونت، فقط در مرورگر: فارسی، خطوط عربی، لاتین، سیریلیک، یونانی، عبری، هشت خط هندی، تایلندی، لائو، ارمنی، گرجی، اتیوپیایی، هانگول، کانا، CJK منتخب و نمادهای ریاضی. با ماوس، انگشت یا قلم بنویسید و فونت واقعی بگیرید — بدون سرور، حساب یا پایگاه داده.",
        )}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="rust">v{VERSION}</Badge>
            <Badge tone="moss">MIT</Badge>
            <Badge tone="dark">{tr("No backend", "بدون سرور")}</Badge>
          </div>
        }
      />

      {/* ---------- How it works ---------- */}
      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Card className="p-5 sm:p-6">
          <SectionLabel>{tr("What happens when you draw", "هنگام رسم چه می‌شود")}</SectionLabel>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(
              [
                ["1", tr("Capture centerlines", "ثبت خط مرکزی"), tr("Pointer samples (mouse, touch or pressure pen) are decimated, smoothed and simplified into editable centerline strokes stored in memory.", "نمونه‌های اشاره‌گر (ماوس، لمس یا قلم فشار) فشرده، هموار و ساده می‌شوند و به‌صورت ضربه‌های خط مرکزی در حافظه می‌مانند.")],
                ["2", tr("Build ink ribbons", "ساخت روبان مرکب"), tr("Every stroke becomes a closed, clockwise ink polygon with round caps and optional pressure-varying width. Closed fills keep the exported contours valid.", "هر ضربه به یک چندضلعی بسته و ساعت‌گرد با سرهای گرد و عرض اختیاری وابسته به فشار تبدیل می‌شود.")],
                ["3", tr("Wire script shaping", "سیم‌کشی شکل‌دهی خط"), tr("A glyph frame is built with implicit spaces and .notdef. Joining forms, ligatures, half forms, conjuncts, nukta, kerning and mark anchors are synthesized into binary GSUB/GPOS/GDEF tables for the enabled scripts.", "قاب گلیف با فاصله‌های خودکار و .notdef ساخته می‌شود. شکل‌های پیوسته، لیگاچرها، نیم‌شکل‌ها، پیوندها، nukta، کرنینگ و لنگرهای نشانه در جدول‌های دودویی GSUB/GPOS/GDEF ساخته می‌شوند.")],
                ["4", tr("Emit real SFNT binaries", "تولید فایل‌های واقعی SFNT"), tr("Core tables are written with checksums. TTF is built from our glyf/loca writer; OTF adds CFF; WOFF compresses each table with zlib; ZIP collects fonts, CSS, README, license, metadata and project JSON.", "جدول‌های اصلی با جمع کنترلی نوشته می‌شوند. TTF با نویسندهٔ glyf/loca ما ساخته می‌شود؛ OTF دارای CFF است؛ WOFF هر جدول را با zlib فشرده می‌کند؛ و ZIP فونت، CSS، راهنما، مجوز، فراداده و JSON پروژه را جمع می‌کند.")],
              ] as Array<[string, string, string]>
            ).map(([num, title, body]) => (
              <div key={num} className="rounded-2xl border border-line/75 bg-paper-light/45 p-4">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-ink font-display text-[15px] font-semibold text-paper-light">{num}</span>
                <p className="mt-2.5 text-[12.5px] font-extrabold text-ink">{title}</p>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-soft">{body}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11px] leading-relaxed text-muted">
            {tr("Nothing is uploaded, rendered on a server, or persisted outside this tab. Every coordinate you see in the inspector is in font units (1000-unit em by default).", "هیچ داده‌ای آپلود، روی سرور رندر یا بیرون از این زبانه ذخیره نمی‌شود. هر مختصاتی که در بازرس می‌بینید به واحد فونت است (به‌طور پیش‌فرض em ۱۰۰۰ واحدی).")}
          </p>
        </Card>

        <Card className="p-5 sm:p-6">
          <SectionLabel>{tr("Workspace shortcuts", "کلیدهای میان‌بر کارگاه")}</SectionLabel>
          <div className="mt-4 grid gap-x-4 gap-y-2 sm:grid-cols-2">
            {SHORTCUTS.map(([keys, action]) => (
              <div key={keys} className="flex items-start justify-between gap-3 border-b border-line/60 pb-2">
                <span className="text-[11.5px] leading-snug text-ink-soft">{action}</span>
                <span className="shrink-0 rounded-md border border-line bg-paper-light px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-ink" dir="ltr">{keys}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10.5px] leading-relaxed text-muted">
            {tr("Shortcuts are inactive while typing in a text field. The canvas is keyboard-focusable and zoom buttons have aria-labels; all interactive controls work without a pointer.", "میان‌برها هنگام تایپ در فیلد متنی غیرفعال‌اند. بوم با صفحه‌کلید قابل فوکوس است، دکمه‌های بزرگ‌نمایی برچسب دارند و همهٔ کنترل‌ها بدون ماوس کار می‌کنند.")}
          </p>
        </Card>
      </div>

      {/* ---------- Supported scripts ---------- */}
      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line/80 bg-paper/35 px-5 py-4 sm:px-6">
          <div>
            <SectionLabel>{tr("Supported scripts & shaping", "خطوط پشتیبانی‌شده و شکل‌دهی")}</SectionLabel>
            <p className="mt-1 text-[12px] font-semibold text-ink">{PACKS.length - 1} {tr("script packs", "بستهٔ خطی")} · {totalTracked.toLocaleString("en-US")} {tr("catalogued characters (before positional forms)", "نویسهٔ فهرست‌شده (پیش از شکل‌های جایگاهی)")}</p>
          </div>
          <span className="text-[10.5px] font-semibold text-muted">{tr("Technical shaping notes are in English", "توضیحات فنی شکل‌دهی به انگلیسی است")}</span>
        </div>
        <div className="thin-scrollbar overflow-x-auto">
          <table className="w-full min-w-[52rem] border-collapse text-start">
            <thead>
              <tr className="border-b border-line/75 text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted">
                <th className="px-5 py-3 text-start sm:px-6">{tr("Script pack", "بستهٔ خط")}</th>
                <th className="px-3 py-3 text-start">{tr("Catalogued", "فهرست‌شده")}</th>
                <th className="px-3 py-3 text-start">{tr("OpenType tags", "برچسب‌ها")}</th>
                <th className="px-3 py-3 text-start">{tr("GSUB / GPOS generated", "GSUB / GPOS تولیدشده")}</th>
              </tr>
            </thead>
            <tbody>
              {PACKS.map((pack) => {
                const note = SHAPING_NOTES[pack.id];
                return (
                  <tr key={pack.id} className="border-b border-line/55 align-top last:border-0">
                    <td className="px-5 py-4 sm:px-6">
                      <p className="text-[12.5px] font-extrabold leading-snug text-ink">{rtl ? pack.labelFa : pack.label}</p>
                      <p className="mt-1 font-mono text-[9.5px] font-semibold uppercase tracking-wide text-muted">{pack.id}</p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-4 text-[11.5px] font-bold text-ink-soft tnum">{tracked.get(pack.id)?.toLocaleString("en-US") ?? "—"}</td>
                    <td className="px-3 py-4">
                      <div className="flex max-w-[9rem] flex-wrap gap-1">
                        {pack.tags.length ? pack.tags.map((t) => <span key={t} className="rounded-md border border-line bg-paper/50 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-ink-soft">{t.trim()}</span>) : <span className="text-[11px] text-muted">—</span>}
                      </div>
                    </td>
                    <td className="max-w-[34rem] px-3 py-4 text-[11.3px] leading-relaxed text-ink-soft">{note ? (rtl ? note.fa : note.en) : (rtl ? "ترکیب‌گر یونیکد: شکل‌های الحاقی برای حروف عربی‌نویس و در غیر این صورت یک گلیف پایه." : "Unicode composer additions: joining forms are generated when the requested character is an Arabic-script letter; otherwise a single base glyph is tracked.")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ---------- Limitations ---------- */}
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <SectionLabel>{tr("Limitations — stated plainly", "محدودیت‌ها — صریح و روشن")}</SectionLabel>
            <Badge tone="warn">{tr("Never silently degraded", "هرگز بی‌صدا نادیده گرفته نمی‌شود")}</Badge>
          </div>
          <ol className="mt-4 space-y-3">
            {LIMITATIONS.map(([title, body], index) => (
              <li key={title} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-paper-light font-mono text-[10px] font-bold text-muted">{String(index + 1).padStart(2, "0")}</span>
                <div className="min-w-0">
                  <p className="text-[12px] font-extrabold leading-snug text-ink">{title}</p>
                  <p className="mt-1 text-[11.3px] leading-relaxed text-ink-soft">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-[10.5px] leading-relaxed text-muted">
            {tr("The same limitations are written into the README and the repository documentation. If a shaping feature is absent, Validate names the missing GSUB/GPOS rule instead of claiming support.", "همین محدودیت‌ها در README و مستندات مخزن نیز نوشته شده‌اند. اگر ویژگی شکل‌دهی‌ای وجود نداشته باشد، بخش اعتبارسنجی نام قاعدهٔ گمشدهٔ GSUB/GPOS را می‌گوید نه ادعای پشتیبانی.")}
          </p>
        </Card>

        <div className="space-y-4">
          <Card className="p-5 sm:p-6">
            <SectionLabel>{tr("Privacy by architecture", "حریم خصوصی بر پایهٔ معماری")}</SectionLabel>
            <ul className="mt-4 space-y-3">
              {(
                [
                  ["shield", "No network calls at runtime", "The app makes no requests after loading. Fonts, ZIPs and project JSON are produced from local memory."],
                  ["save", "No implicit persistence", "There is no localStorage, sessionStorage, IndexedDB, cookie or service worker cache for project data. Save/resume happens only through an exported project file you choose to download or import."],
                  ["keyboard", "Accessible controls", "Keyboard-operable tabs, form fields with labels, visible focus rings and reduced-motion support are included. Colour contrast targets WCAG AA for body copy."],
                ] as Array<[IconName, string, string]>
              ).map(([icon, title, body]) => (
                <li key={title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-paper-light text-moss">
                    <Icon name={icon} size={15} />
                  </span>
                  <div>
                    <p className="text-[12px] font-extrabold text-ink">{title}</p>
                    <p className="mt-0.5 text-[11.3px] leading-relaxed text-ink-soft">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-5 sm:p-6">
            <SectionLabel>{tr("Built with", "ساخته‌شده با")}</SectionLabel>
            <dl className="mt-4 space-y-3">
              {CREDITS.map(([name, body]) => (
                <div key={name}>
                  <dt className="text-[11.5px] font-extrabold text-ink">{name}</dt>
                  <dd className="mt-0.5 text-[11px] leading-relaxed text-ink-soft">{body}</dd>
                </div>
              ))}
            </dl>
            <Divider className="my-4" />
            <p className="text-[10.5px] leading-relaxed text-muted">
              Qalam Studio v{VERSION} · MIT License · repository documentation covers architecture, setup, testing and deployment. No personal data, secrets or third-party unlicensed assets are included in this application bundle.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}

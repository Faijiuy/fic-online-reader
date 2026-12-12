// Shared by the client store and the /api/reader-state route (no "use client").
export const ACCENTS = ["gold", "rose", "blue", "emerald", "violet", "coral", "tangerine", "teal", "indigo", "magenta", "sky", "cobalt", "yellow", "orange", "lime", "forest", "red", "crimson", "ruby", "pink", "blush", "brown", "chocolate", "caramel", "purple", "plum", "lavender", "lightblue", "darkblue", "vibrantblue", "custom"] as const;
export type Accent = (typeof ACCENTS)[number];
export type ThemeMode = "light" | "dark" | "system";
export const READER_THEMES = ["auto", "paper", "cream", "sepia", "sage", "slate", "night", "amoled"] as const;
export type ReaderTheme = (typeof READER_THEMES)[number];
export type ReaderFont = "serif" | "sans";
export type ReaderWidth = "narrow" | "standard" | "wide";
// Font used for Thai characters in chapters (English keeps the serif/sans choice).
export const THAI_FONTS = [
  { value: "sarabun", label: "Sarabun", note: "Looped · classic, easy to read", css: "var(--font-sarabun)" },
  { value: "noto-serif", label: "Noto Serif Thai", note: "Looped serif · book style", css: "var(--font-noto-serif-thai)" },
  { value: "noto-looped", label: "Noto Sans Thai Looped", note: "Looped · clean", css: "var(--font-noto-sans-thai-looped)" },
  { value: "plex-looped", label: "IBM Plex Thai Looped", note: "Looped · modern", css: "var(--font-plex-thai-looped)" },
  { value: "kanit", label: "Kanit", note: "Loopless · headline style", css: "var(--font-kanit-thai)" }
] as const;
export type ThaiFont = (typeof THAI_FONTS)[number]["value"];
export const thaiFontCss = (value: ThaiFont) => (THAI_FONTS.find(font => font.value === value) ?? THAI_FONTS[0]).css;
export type ReaderSettings = { theme: ReaderTheme; font: ReaderFont; fontSize: number; lineHeight: number; paragraphSpace: number; width: ReaderWidth; autoScroll: boolean; autoScrollSpeed: number; translateThai: boolean; thaiFont: ThaiFont };
export type Preferences = { mode: ThemeMode; accent: Accent; customAccent: string; reader: ReaderSettings };

export const DEFAULT_READER_SETTINGS: ReaderSettings = { theme: "auto", font: "serif", fontSize: 20, lineHeight: 1.85, paragraphSpace: 1.45, width: "standard", autoScroll: false, autoScrollSpeed: 3, translateThai: false, thaiFont: "sarabun" };
export const AUTO_SCROLL_MIN_SPEED = 1;
export const AUTO_SCROLL_MAX_SPEED = 10;
export const DEFAULT_PREFERENCES: Preferences = { mode: "dark", accent: "gold", customAccent: "#8b5cf6", reader: DEFAULT_READER_SETTINGS };

const LINE_HEIGHTS = [1.55, 1.7, 1.85, 2, 2.1];
const PARAGRAPH_SPACES = [1, 1.25, 1.45, 1.7, 2];

export function sanitizePreferences(raw: unknown): Preferences {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<Preferences> & { reader?: Partial<ReaderSettings> };
  const reader = (value.reader && typeof value.reader === "object" ? value.reader : {}) as Partial<ReaderSettings>;
  const d = DEFAULT_READER_SETTINGS;
  return {
    mode: value.mode === "light" || value.mode === "dark" || value.mode === "system" ? value.mode : DEFAULT_PREFERENCES.mode,
    accent: ACCENTS.includes(value.accent as Accent) ? (value.accent as Accent) : DEFAULT_PREFERENCES.accent,
    customAccent: typeof value.customAccent === "string" && /^#[0-9a-f]{6}$/i.test(value.customAccent) ? value.customAccent.toLowerCase() : DEFAULT_PREFERENCES.customAccent,
    reader: {
      theme: READER_THEMES.includes(reader.theme as ReaderTheme) ? (reader.theme as ReaderTheme) : "auto",
      font: reader.font === "sans" ? "sans" : "serif",
      fontSize: Math.min(28, Math.max(12, Number(reader.fontSize) || d.fontSize)),
      lineHeight: LINE_HEIGHTS.includes(Number(reader.lineHeight)) ? Number(reader.lineHeight) : d.lineHeight,
      paragraphSpace: PARAGRAPH_SPACES.includes(Number(reader.paragraphSpace)) ? Number(reader.paragraphSpace) : d.paragraphSpace,
      width: reader.width === "narrow" || reader.width === "wide" ? reader.width : "standard",
      autoScroll: reader.autoScroll === true,
      autoScrollSpeed: Math.min(AUTO_SCROLL_MAX_SPEED, Math.max(AUTO_SCROLL_MIN_SPEED, Math.round(Number(reader.autoScrollSpeed)) || d.autoScrollSpeed)),
      translateThai: reader.translateThai === true,
      thaiFont: THAI_FONTS.some(font => font.value === reader.thaiFont) ? (reader.thaiFont as ThaiFont) : d.thaiFont
    }
  };
}

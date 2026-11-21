// Turns a user-picked hex color into theme-safe accent values.
// Light mode needs a darker color (white text sits on it); dark mode needs a lighter one.
export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(((h * 60) + 360) % 360), s: s * 100, l: l * 100 };
}

export function accentVariables(hex: string, dark: boolean): { accent: string; primary: string } {
  const { h, s, l } = hexToHsl(HEX_COLOR.test(hex) ? hex : "#8b5cf6");
  const lightness = dark ? Math.min(80, Math.max(62, l)) : Math.min(46, Math.max(26, l));
  const saturation = Math.round(s < 8 ? s : Math.max(28, s));
  const primary = `${h} ${saturation}% ${Math.round(lightness)}%`;
  return { accent: `hsl(${h} ${saturation}% ${Math.round(lightness)}%)`, primary };
}

// Text and icon color for content that sits ON the accent (buttons, filled chips).
// Picks whichever of white or near-black has the higher WCAG contrast against the accent.
const LIGHT_TEXT = { css: "#ffffff", hsl: "0 0% 100%", luminance: 1 };
const DARK_TEXT = { css: "#16150f", hsl: "48 20% 8%", luminance: relativeLuminance(22, 21, 15) };

function relativeLuminance(r: number, g: number, b: number): number {
  const channel = (value: number) => { const v = value / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** `rgb` is a computed CSS color such as "rgb(214, 51, 108)" or "rgba(...)". */
export function textOnAccent(rgb: string): { css: string; hsl: string } {
  const match = rgb.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  if (!match) return LIGHT_TEXT;
  const accent = relativeLuminance(Number(match[1]), Number(match[2]), Number(match[3]));
  const contrast = (text: number) => (Math.max(accent, text) + 0.05) / (Math.min(accent, text) + 0.05);
  return contrast(LIGHT_TEXT.luminance) >= contrast(DARK_TEXT.luminance) ? LIGHT_TEXT : DARK_TEXT;
}

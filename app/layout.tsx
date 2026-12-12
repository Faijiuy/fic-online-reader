import type { Metadata } from "next";
import { IBM_Plex_Sans_Thai_Looped, Kanit, Noto_Sans_Thai_Looped, Noto_Serif_Thai, Prompt, Sarabun } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/toaster";
import "./globals.css";

const prompt = Prompt({ subsets: ["latin", "thai"], weight: ["300", "400", "500", "600", "700"], variable: "--font-prompt", display: "swap" });
const kanit = Kanit({ subsets: ["latin", "thai"], weight: ["300", "400", "500", "600", "700"], variable: "--font-kanit", display: "swap" });
// Thai reading fonts for chapter text (Reader settings → Thai font). Thai glyphs only, and not preloaded:
// the browser downloads a font only when a page actually shows Thai text in it.
const sarabun = Sarabun({ subsets: ["thai"], weight: ["400", "500", "600"], variable: "--font-sarabun", display: "swap", preload: false });
const notoSerifThai = Noto_Serif_Thai({ subsets: ["thai"], weight: ["400", "500", "600"], variable: "--font-noto-serif-thai", display: "swap", preload: false });
const notoSansThaiLooped = Noto_Sans_Thai_Looped({ subsets: ["thai"], weight: ["400", "500", "600"], variable: "--font-noto-sans-thai-looped", display: "swap", preload: false });
// Kanit again with Thai glyphs only, so choosing it as the Thai font does not change English text.
const kanitThai = Kanit({ subsets: ["thai"], weight: ["400", "500", "600"], variable: "--font-kanit-thai", display: "swap", preload: false });
const plexThaiLooped = IBM_Plex_Sans_Thai_Looped({ subsets: ["thai"], weight: ["400", "500", "600"], variable: "--font-plex-thai-looped", display: "swap", preload: false });

export const metadata: Metadata = {
  title: { default: "Fiction Library", template: "%s · Fiction Library" },
  description: "A personal library for long-form fiction.",
  authors: [{ name: "reizner" }],
  creator: "reizner"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${prompt.variable} ${kanit.variable} ${sarabun.variable} ${notoSerifThai.variable} ${notoSansThaiLooped.variable} ${plexThaiLooped.variable} ${kanitThai.variable}`} suppressHydrationWarning>
    <body>
      <ThemeProvider>
        <SiteHeader/>
        <Toaster/>
        {children}
        <footer className="site-footer">
          <div className="site-footer-inner">
            <span>Fiction Library</span>
            <span>A quiet place for the worlds you create.</span>
            <span>Created by reizner</span>
          </div>
        </footer>
      </ThemeProvider>
    </body>
  </html>;
}

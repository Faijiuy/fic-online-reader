import type { Metadata } from "next";
import { Kanit, Prompt } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/toaster";
import "./globals.css";

const prompt = Prompt({ subsets: ["latin", "thai"], weight: ["300", "400", "500", "600", "700"], variable: "--font-prompt", display: "swap" });
const kanit = Kanit({ subsets: ["latin", "thai"], weight: ["300", "400", "500", "600", "700"], variable: "--font-kanit", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Fiction Library", template: "%s · Fiction Library" },
  description: "A personal library for long-form fiction.",
  authors: [{ name: "reizner" }],
  creator: "reizner"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning>
    <body className={`${prompt.variable} ${kanit.variable}`}>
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

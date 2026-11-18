import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { BookOpen, Github, Search, Settings, Settings2, Upload } from "lucide-react";
import { Kanit } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { PWARegister } from "@/components/pwa-register";
import { Button } from "@/components/ui/button";
import "./globals.css";

const kanit = Kanit({ subsets: ["latin", "thai"], weight: ["300", "400", "500", "600", "700"], variable: "--font-kanit", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Fiction Library", template: "%s · Fiction Library" },
  description: "A personal library for long-form fiction.",
  authors: [{ name: "reizner" }],
  creator: "reizner",
  applicationName: "Fiction Library",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Fiction Library",
    statusBarStyle: "black-translucent"
  },
  formatDetection: { telephone: false }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0b0a"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning>
    <head>
      <link rel="icon" href="/icon.svg" type="image/svg+xml" />
      <link rel="apple-touch-icon" href="/icon.svg" />
      <meta name="mobile-web-app-capable" content="yes" />
    </head>
    <body className={kanit.variable}>
      <ThemeProvider>
        <PWARegister />
        <header className="site-header">
          <div className="site-header-inner">
            <Link href="/" className="brand" aria-label="Fiction Library home">
              <span className="brand-mark"><BookOpen size={19} strokeWidth={1.7}/></span>
              <span className="brand-name">Fiction <span>Library</span></span>
            </Link>
            <nav aria-label="Main navigation" className="main-nav">
              <Button asChild variant="ghost" size="sm"><Link href="/projects">Library</Link></Button>
              <Button asChild variant="ghost" size="sm"><Link href="/search"><Search size={15}/> Search</Link></Button>
              <Button asChild variant="ghost" size="sm"><Link href="/upload"><Upload size={15}/> Upload</Link></Button>
              <Button asChild variant="ghost" size="sm"><Link href="/manage"><Settings2 size={15}/> Manage</Link></Button>
              <Button asChild variant="ghost" size="icon"><Link href="/settings" aria-label="Appearance settings" title="Appearance settings"><Settings size={17}/><span className="sr-only">Settings</span></Link></Button>
              <Button asChild variant="ghost" size="icon"><a href="https://github.com/Faijiuy/fic-online-reader" target="_blank" rel="noreferrer" aria-label="GitHub"><Github size={17}/></a></Button>
            </nav>
          </div>
        </header>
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

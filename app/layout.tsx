import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Github } from "lucide-react";
import { Kanit } from "next/font/google";
import "./globals.css";

const kanit = Kanit({ subsets: ["latin", "thai"], weight: ["300", "400", "500", "600", "700"], variable: "--font-kanit", display: "swap" });

export const metadata: Metadata = { title: "Fiction Library", description: "A personal library for long-form fiction." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className={kanit.className}>
    <header className="border-b border-white/10">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5">
        <Link href="/" className="flex items-center gap-3 text-lg sm:text-xl"><BookOpen className="shrink-0 text-accent"/>Fiction Library</Link>
        <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm text-zinc-400">
          <Link href="/projects" className="py-1 hover:text-white">Projects</Link>
          <Link href="/search" className="py-1 hover:text-white">Search</Link>
          <Link href="/upload" className="py-1 hover:text-white">Upload</Link>
          <a href="https://github.com/Faijiuy/fic-online-reader" target="_blank" rel="noreferrer" aria-label="GitHub" className="py-1"><Github size={19}/></a>
        </nav>
      </div>
    </header>
    {children}
    <footer className="mt-20 border-t border-white/10 px-4 py-8 text-center text-xs text-zinc-500 sm:mt-24 sm:px-6">A private home for stories, worlds, and chapters.</footer>
  </body></html>;
}

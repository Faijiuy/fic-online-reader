"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Library, Menu, Moon, Palette, Settings2, Star, Sun, Upload } from "lucide-react";
import { useAppearance } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const links = [
  { href: "/projects", label: "Library", icon: Library },
  { href: "/favorites", label: "Favorites", icon: Star },
  { href: "/upload", label: "Publish", icon: Upload },
  { href: "/manage", label: "Manage", icon: Settings2 }
];

export function SiteHeader() {
  const pathname = usePathname();
  const { mode, setMode } = useAppearance();
  const isDark = mode === "dark" || (mode === "system" && typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const isActive = (href: string) => pathname === href || (href === "/projects" && pathname.startsWith("/projects/"));

  return <>
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="brand" aria-label="Fiction Library home">
          <span className="brand-mark"><BookOpen size={19} strokeWidth={1.8}/></span>
          <span className="brand-name">Fiction<span>Library</span></span>
        </Link>
        <nav aria-label="Main navigation" className="main-nav">
          {links.map(({ href, label, icon: Icon }) => <Button key={href} asChild variant="ghost" size="sm" className={cn("nav-link", isActive(href) ? "nav-link-active" : "")}>
            <Link href={href} aria-current={isActive(href) ? "page" : undefined}><Icon size={15}/>{label}</Link>
          </Button>)}
          <Button type="button" variant="ghost" size="icon" className="nav-theme-toggle" aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"} title={isDark ? "Switch to light mode" : "Switch to dark mode"} onClick={() => setMode(isDark ? "light" : "dark")}>
            {isDark ? <Sun size={17}/> : <Moon size={17}/>}
          </Button>
          <Button asChild variant="ghost" size="icon" className="nav-settings"><Link href="/settings" aria-label="Appearance settings" title="Appearance settings"><Palette size={17}/></Link></Button>
          <Sheet>
            <SheetTrigger asChild><Button type="button" variant="ghost" size="icon" className="nav-menu-trigger" aria-label="Open menu"><Menu size={19}/></Button></SheetTrigger>
            <SheetContent side="right" className="nav-drawer" overlayClassName="nav-drawer-overlay">
              <SheetTitle className="nav-drawer-title">Menu</SheetTitle>
              <SheetDescription className="sr-only">Navigate between the library, favorites, publishing and management pages.</SheetDescription>
              <nav aria-label="Mobile navigation" className="nav-drawer-links">
                {links.map(({ href, label, icon: Icon }) => <SheetClose asChild key={href}>
                  <Link href={href} aria-current={isActive(href) ? "page" : undefined} className={isActive(href) ? "nav-drawer-link active" : "nav-drawer-link"}><Icon size={18}/><span>{label}</span></Link>
                </SheetClose>)}
              </nav>
            </SheetContent>
          </Sheet>
        </nav>
      </div>
    </header>
  </>;
}

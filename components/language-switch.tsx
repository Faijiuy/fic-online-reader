"use client";

import Link from "next/link";
import { Languages } from "lucide-react";
import type { LinkedProject } from "@/lib/linked-project";

/** Opens the same story in its other language: that version's story page. */
export function LanguageSwitch({ linked, className = "", onNavigate }: { linked: LinkedProject; className?: string; onNavigate?: () => void }) {
  const label = linked.language === "th" ? "อ่านภาษาไทย" : linked.language === "en" ? "Read in English" : "Other language";
  return <Link href={"/projects/" + linked.slug} className={"language-switch " + className} onClick={onNavigate} title={linked.title}>
    <Languages size={16} aria-hidden="true"/>
    <span><strong>{label}</strong><small>{linked.title}</small></span>
  </Link>;
}

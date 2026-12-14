"use client";

import Link from "next/link";
import { Languages } from "lucide-react";
import { useReaderState } from "@/lib/reader-state-store";
import type { LinkedProject } from "@/lib/linked-project";

/**
 * Opens the same story in its other language: at the chapter you read most recently in that version, or its story
 * page if you have not started it. Chapters are not assumed to line up between the versions.
 */
export function LanguageSwitch({ linked, className = "", onNavigate }: { linked: LinkedProject; className?: string; onNavigate?: () => void }) {
  const { progress } = useReaderState();
  let latest: { key: string; time: number } | null = null;
  for (const [key, value] of Object.entries(progress)) {
    if (!key.startsWith(linked.slug + ":") || !(value.percent > 0)) continue;
    const time = value.updatedAt ?? 0;
    if (!latest || time > latest.time) latest = { key, time };
  }
  const href = latest ? "/read/" + latest.key.split(":").join("/") : "/projects/" + linked.slug;
  const label = linked.language === "th" ? "อ่านภาษาไทย" : linked.language === "en" ? "Read in English" : "Other language";
  return <Link href={href} className={"language-switch " + className} onClick={onNavigate} title={linked.title}>
    <Languages size={16} aria-hidden="true"/>
    <span><strong>{label}</strong><small>{latest ? "Continue where you left off" : linked.title}</small></span>
  </Link>;
}

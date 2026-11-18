"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { BookOpen, X } from "lucide-react";

export function OriginalWorkDisclaimer() {
  return <Dialog.Root>
    <Dialog.Trigger asChild>
      <button type="button" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Read the full disclaimer</button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[110] bg-black/45 backdrop-blur-sm"/>
      <Dialog.Content className="fixed left-1/2 top-1/2 z-[111] max-h-[85dvh] w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-[var(--app-border)] bg-[var(--app-panel)] p-6 text-[var(--app-fg)] shadow-2xl outline-none sm:p-9">
        <Dialog.Close aria-label="Close disclaimer" className="absolute right-4 top-4 rounded-md p-2 text-[var(--app-muted)] transition-colors hover:bg-[var(--app-soft)] hover:text-[var(--app-fg)]"><X size={18}/></Dialog.Close>
        <p className="section-eyebrow">ATTRIBUTION</p>
        <Dialog.Title className="mt-2 flex items-center gap-3 font-editorial text-3xl sm:text-4xl"><BookOpen className="h-7 w-7 shrink-0 text-primary"/>Fan-work disclaimer</Dialog.Title>
        <Dialog.Description className="sr-only">How this story uses and credits original source material.</Dialog.Description>
        <div className="mt-7 space-y-5 text-sm leading-7 text-[var(--app-muted)] sm:text-base">
          <p>This is an unofficial fan work inspired by selected plot points, ideas, characters, or settings from the original work identified on this project page. The credited author and the chapter through which source material is used are listed with the project’s attribution.</p>
          <p>I do not claim ownership of the original work or of the elements that come from it. Those original elements belong to their respective creators and rights holders.</p>
          <p>This version also contains new plotlines, details, and other original additions created for this story. Credit for those additions does not replace or transfer ownership of the original source material.</p>
          <p>This fan work is not affiliated with, sponsored by, or endorsed by the original author or rights holders.</p>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

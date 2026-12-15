"use client";

import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";

// Replaces the browser's "Please fill out this field" bubble on every form in the app: the browser still checks the
// required / maxLength / type rules, but the message is the app's own, under the first field that needs attention, and
// that field gets a red outline until it is fixed. Mounted once in the root layout; forms need no changes.

type Tip = { anchor: HTMLElement; field: HTMLElement; text: string; top: number; left: number; width: number };

function messageFor(field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
  const validity = field.validity;
  if (validity.valueMissing) {
    if (field instanceof HTMLSelectElement) return "Choose one from the list.";
    if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) return "Tick this to continue.";
    if (field instanceof HTMLInputElement && field.type === "file") return "Choose a file.";
    return "This field is required.";
  }
  if (validity.tooShort) return `Use at least ${field.getAttribute("minlength")} characters.`;
  if (validity.tooLong) return `Use at most ${field.getAttribute("maxlength")} characters.`;
  if (validity.typeMismatch && field.type === "email") return "Enter an email address.";
  if (validity.typeMismatch && field.type === "url") return "Enter a full link, starting with https://";
  if (validity.rangeUnderflow) return `Use ${field.getAttribute("min")} or more.`;
  if (validity.rangeOverflow) return `Use ${field.getAttribute("max")} or less.`;
  return field.validationMessage || "Check this field.";
}

// What the reader sees: the custom Select hides its native <select>, so the tip goes under its button.
function visibleAnchor(field: HTMLElement): HTMLElement {
  if (field.classList.contains("cselect-native")) return field.closest(".cselect")?.querySelector<HTMLElement>(".cselect-trigger") ?? field;
  if (field.offsetWidth === 0 && field.offsetHeight === 0) return (field.closest("label, .file-picker") as HTMLElement | null) ?? field.parentElement ?? field;
  return field;
}

const place = (anchor: HTMLElement) => {
  const rect = anchor.getBoundingClientRect();
  return { top: rect.bottom + 8, left: Math.max(12, rect.left), width: rect.width };
};

export function FormValidation() {
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    let shownThisSubmit = false;
    const onInvalid = (event: Event) => {
      const field = event.target as HTMLInputElement;
      if (!(field instanceof HTMLElement) || !("validity" in field)) return;
      event.preventDefault(); // no browser bubble
      // Every invalid field fires; only the first one in the form gets the message.
      if (shownThisSubmit) return;
      shownThisSubmit = true;
      queueMicrotask(() => { shownThisSubmit = false; });
      const anchor = visibleAnchor(field);
      document.querySelectorAll("[data-invalid-field]").forEach(element => element.removeAttribute("data-invalid-field"));
      anchor.setAttribute("data-invalid-field", "true");
      anchor.scrollIntoView({ block: "center", behavior: "smooth" });
      anchor.focus({ preventScroll: true });
      setTip({ anchor, field, text: messageFor(field), ...place(anchor) });
    };
    document.addEventListener("invalid", onInvalid, true);
    return () => document.removeEventListener("invalid", onInvalid, true);
  }, []);

  useEffect(() => {
    if (!tip) return;
    const { anchor, field } = tip;
    const close = () => { anchor.removeAttribute("data-invalid-field"); setTip(null); };
    // Fixed: gone as soon as the field is valid. Follows the field while the page scrolls.
    const recheck = () => { if ((field as HTMLInputElement).checkValidity?.() !== false) close(); };
    const follow = () => setTip(current => current && { ...current, ...place(current.anchor) });
    const timer = window.setTimeout(() => setTip(null), 6000);
    field.addEventListener("input", recheck);
    field.addEventListener("change", recheck);
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      window.clearTimeout(timer);
      field.removeEventListener("input", recheck);
      field.removeEventListener("change", recheck);
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [tip?.anchor, tip?.field]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!tip) return null;
  return <div className="form-tip" role="alert" style={{ top: tip.top, left: tip.left, maxWidth: `min(${Math.max(tip.width, 240)}px, calc(100vw - 24px))` }}>
    <AlertCircle size={15} aria-hidden="true"/>{tip.text}
  </div>;
}

"use client";

// On-device translation with the browser's built-in Translator API (desktop Chrome 138+).
// Nothing is sent to a server and nothing is saved: a translated chapter is kept in memory for this tab only.
import { joinMarkdownBlocks, splitBlockLines, splitMarkdownBlocks } from "@/lib/markdown-blocks";
import { stripInlineTags } from "@/lib/inline-formatting";

type Availability = "unavailable" | "downloadable" | "downloading" | "available";
type Monitor = { addEventListener(type: "downloadprogress", listener: (event: { loaded: number }) => void): void };
type TranslatorInstance = { translate(text: string, options?: { signal?: AbortSignal }): Promise<string>; destroy?(): void };
type TranslatorApi = {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<Availability>;
  create(options: { sourceLanguage: string; targetLanguage: string; monitor?: (monitor: Monitor) => void; signal?: AbortSignal }): Promise<TranslatorInstance>;
};
type DetectorApi = {
  availability(): Promise<Availability>;
  create(): Promise<{ detect(text: string): Promise<{ detectedLanguage: string; confidence: number }[]> }>;
};

const TARGET = "th";
const translatorApi = () => (globalThis as { Translator?: TranslatorApi }).Translator;
const detectorApi = () => (globalThis as { LanguageDetector?: DetectorApi }).LanguageDetector;

export function thaiTranslationSupported(): boolean {
  return typeof window !== "undefined" && !!translatorApi();
}

/** Thrown when the language model must be downloaded first and the browser wants a tap/click to allow it. */
export class NeedsUserGesture extends Error {}

/** Best guess of the chapter's language; English when the browser cannot tell. */
export async function detectLanguage(sample: string): Promise<string> {
  const api = detectorApi();
  if (!api) return "en";
  try {
    if (await api.availability() !== "available") return "en";
    const [best] = await (await api.create()).detect(sample.slice(0, 2000));
    return best && best.confidence >= 0.6 && best.detectedLanguage !== "und" ? best.detectedLanguage.split("-")[0] : "en";
  } catch {
    return "en";
  }
}

const translators = new Map<string, Promise<TranslatorInstance>>();

export async function getThaiTranslator(sourceLanguage: string, onDownload: (fraction: number) => void): Promise<TranslatorInstance> {
  const api = translatorApi();
  if (!api) throw new Error("This browser cannot translate on the device. Use desktop Chrome 138 or newer.");
  const cached = translators.get(sourceLanguage);
  if (cached) return cached;
  const availability = await api.availability({ sourceLanguage, targetLanguage: TARGET });
  if (availability === "unavailable") throw new Error(`This browser cannot translate ${languageName(sourceLanguage)} to Thai.`);
  const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  if (availability !== "available" && activation && !activation.isActive) throw new NeedsUserGesture();
  const created = api.create({
    sourceLanguage,
    targetLanguage: TARGET,
    monitor: monitor => monitor.addEventListener("downloadprogress", event => onDownload(event.loaded))
  });
  translators.set(sourceLanguage, created);
  try {
    return await created;
  } catch (error) {
    translators.delete(sourceLanguage);
    if (error instanceof DOMException && error.name === "NotAllowedError") throw new NeedsUserGesture();
    throw error;
  }
}

export type TranslatedChapter = { title: string; markdown: string };
// Only the most recently read chapters are kept, so memory stays small however many chapters are read in one tab.
export const MAX_CACHED_CHAPTERS = 30;
const translatedChapters = new Map<string, TranslatedChapter>();

export function cachedTranslation(chapterKey: string): TranslatedChapter | undefined {
  const chapter = translatedChapters.get(chapterKey);
  if (chapter) { translatedChapters.delete(chapterKey); translatedChapters.set(chapterKey, chapter); } // mark as most recent
  return chapter;
}

export function cacheTranslation(chapterKey: string, chapter: TranslatedChapter) {
  translatedChapters.delete(chapterKey);
  translatedChapters.set(chapterKey, chapter);
  while (translatedChapters.size > MAX_CACHED_CHAPTERS) translatedChapters.delete(translatedChapters.keys().next().value as string);
}

export const cachedTranslationCount = () => translatedChapters.size;

/** Forgets every translated chapter and closes the loaded translators so the browser can free the model's memory.
 *  The downloaded language pack itself stays installed in Chrome. Do not call while a translation is running. */
export function clearTranslations() {
  translatedChapters.clear();
  const loaded = [...translators.values()];
  translators.clear();
  loaded.forEach(promise => promise.then(translator => translator.destroy?.(), () => {}));
}

const HAS_LETTER = /\p{L}/u;

/**
 * Translates Markdown block by block, keeping its syntax. `onProgress` receives the chapter so far
 * (translated blocks followed by the untranslated rest) a few times a second, so the page fills in as it goes.
 */
export async function translateMarkdown(markdown: string, translator: TranslatorInstance, signal: AbortSignal, onProgress: (partial: string, fraction: number) => void): Promise<string> {
  const blocks = splitMarkdownBlocks(markdown);
  const output = blocks.map(block => block.text);
  const total = blocks.filter(block => block.translatable).length || 1;
  let done = 0;
  let lastReport = 0;
  for (let index = 0; index < blocks.length; index++) {
    if (!blocks[index].translatable) continue;
    const lines = splitBlockLines(blocks[index].text);
    const translated: string[] = [];
    for (const line of lines) {
      signal.throwIfAborted();
      translated.push(line.prefix + (HAS_LETTER.test(line.body) ? await translator.translate(stripInlineTags(line.body), { signal }) : line.body));
    }
    output[index] = translated.join("\n");
    done++;
    const now = Date.now();
    if (now - lastReport > 300) { lastReport = now; onProgress(joinMarkdownBlocks(output), done / total); }
  }
  return joinMarkdownBlocks(output);
}

export async function translateText(text: string, translator: TranslatorInstance, signal: AbortSignal): Promise<string> {
  return HAS_LETTER.test(text) ? translator.translate(text, { signal }) : text;
}

function languageName(code: string): string {
  try { return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code; } catch { return code; }
}

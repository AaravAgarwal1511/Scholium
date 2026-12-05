import { MANIFEST_BASE, QUESTION_IMAGES_URL, isSubjectCode } from "./questionImages";

/**
 * What a paper lets a student use: its printed reference material (a list of
 * formulas, the Periodic Table) and whether a calculator is allowed — all read
 * from the newest question paper of each component by past-papers'
 * scripts/build-paper-resources.js, beside the question images:
 *
 *   <subject>/resources.json
 *     { version, dpi, papers: { "<n>": { calc, src, items: [{ k, t, f, w, h }] } } }
 *   <subject>/res-P<n>-<kind>.jpg
 */

export type CalculatorRule = "none" | "scientific" | "graphic";

export interface ResourceItem {
  /** "formulae" | "periodic". */
  k: string;
  /** Title as printed: "List of formulas". */
  t: string;
  f: string;
  w: number;
  h: number;
}

export interface PaperResourcesFile {
  version: number;
  dpi: number;
  papers: Record<
    string,
    { calc: CalculatorRule | null; src?: string; items: ResourceItem[] }
  >;
}

export interface Resource {
  key: string;
  title: string;
  src: string;
  width: number;
  height: number;
}

export interface PaperResources {
  items: Resource[];
  /**
   * What the paper allows. A mock that mixes components gets the most lenient
   * of them (any paper that allows a calculator puts one in reach, and a
   * graphic display calculator beats a scientific one); unknown wording is
   * treated as allowed.
   */
  calculator: CalculatorRule;
}

/** The resources panel's tab for the calculator; every other tab is a printed item's key. */
export const CALCULATOR_TAB = "calculator";

export const NO_RESOURCES: PaperResources = { items: [], calculator: "scientific" };

/** "P4-Q010" → "4". */
export function paperOf(questionId: string): string | null {
  return /^P(\d+)-/.exec(questionId)?.[1] ?? null;
}

export function resourcesFor(
  file: PaperResourcesFile,
  subject: string,
  questionIds: string[],
  base: string = QUESTION_IMAGES_URL,
): PaperResources {
  const papers = [
    ...new Set(questionIds.map(paperOf).filter((p): p is string => !!p)),
  ].sort((a, b) => Number(a) - Number(b));
  const entries = papers
    .map((p) => [p, file.papers[p]] as const)
    .filter(([, e]) => !!e);

  const rules = entries.map(([, e]) => e.calc ?? "scientific");
  const calculator: CalculatorRule =
    rules.length === 0
      ? "scientific"
      : rules.includes("graphic")
        ? "graphic"
        : rules.includes("scientific")
          ? "scientific"
          : "none";

  // One of each kind, unless the mock spans components that print different
  // versions (0607's Core and Extended lists) — then each, named by paper.
  const byKind = new Map<string, [string, ResourceItem][]>();
  for (const [p, e] of entries) {
    for (const item of e.items) {
      byKind.set(item.k, [...(byKind.get(item.k) ?? []), [p, item]]);
    }
  }
  const items: Resource[] = [];
  for (const list of byKind.values()) {
    for (const [p, item] of list) {
      items.push({
        key: `${p}-${item.k}`,
        title: list.length > 1 ? `${item.t} (Paper ${p})` : item.t,
        src: `${base}/${subject}/${item.f}`,
        width: item.w,
        height: item.h,
      });
    }
  }
  return { items, calculator };
}

function isResourcesFile(value: unknown): value is PaperResourcesFile {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<PaperResourcesFile>;
  return typeof v.version === "number" && !!v.papers && typeof v.papers === "object";
}

const cache = new Map<string, Promise<PaperResourcesFile | null>>();

/**
 * Fetched once per subject. A subject with no resources file yet resolves to
 * null — the panel then offers just the calculator — and so does a failed
 * fetch, which is not cached.
 */
export function loadPaperResources(subject: string): Promise<PaperResourcesFile | null> {
  if (!isSubjectCode(subject)) return Promise.resolve(null);
  let pending = cache.get(subject);
  if (!pending) {
    pending = fetch(`${MANIFEST_BASE}/${subject}/resources.json`)
      .then(async (res) => {
        if (res.status === 404 || res.status === 400) return null;
        if (!res.ok) throw new Error(`resources: ${res.status}`);
        const body: unknown = await res.json();
        return isResourcesFile(body) ? body : null;
      })
      .catch(() => {
        cache.delete(subject);
        return null;
      });
    cache.set(subject, pending);
  }
  return pending;
}

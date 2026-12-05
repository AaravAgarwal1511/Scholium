import { useCallback, useEffect, useState } from "react";
import { loadManifest, type QuestionManifest } from "./questionImages";
import {
  loadPaperResources,
  NO_RESOURCES,
  resourcesFor,
  type PaperResources,
} from "./paperResources";
import type { QuestionPaper } from "./model";

/**
 * A question paper's image manifest — shared by the canvas and the question
 * navigator — with a retry for when it fails to load.
 */
export function useQuestionManifest(subject: string | null) {
  const [manifest, setManifest] = useState<QuestionManifest | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!subject) return;
    let cancelled = false;
    setFailed(false);
    loadManifest(subject)
      .then((m) => !cancelled && setManifest(m))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [subject, tries]);

  const retry = useCallback(() => setTries((n) => n + 1), []);
  return { manifest, failed, retry };
}

/** What the paper lets the student use. Until loaded (or if missing): a calculator only. */
export function usePaperResources(paper: QuestionPaper | null): PaperResources {
  const [resources, setResources] = useState<PaperResources>(NO_RESOURCES);
  const subject = paper?.subject ?? null;
  const ids = paper?.questionIds.join(",") ?? "";

  useEffect(() => {
    if (!subject) return;
    let cancelled = false;
    loadPaperResources(subject).then((file) => {
      if (cancelled) return;
      setResources(file ? resourcesFor(file, subject, ids.split(",")) : NO_RESOURCES);
    });
    return () => {
      cancelled = true;
    };
  }, [subject, ids]);

  return resources;
}

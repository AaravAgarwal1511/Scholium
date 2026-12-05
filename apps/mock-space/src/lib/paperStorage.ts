import { supabase } from "@/integrations/supabase/client";
import { PAPER_BUCKET, paperPath } from "./paperRetention";

/**
 * A LEGACY attempt's question paper, kept in Supabase Storage for
 * `PAPER_RETENTION_DAYS`. New attempts store no PDF at all — their paper is a
 * subject plus question ids (see attemptStore.ts) shown as images — so nothing
 * writes here any more. These two remain so a legacy attempt can still be
 * resumed and deleted until api/prune-papers.js sweeps the last of them, after
 * which this file, the bucket and the PDF workspace's resume path can go.
 *
 * The bucket is private and its RLS policy admits only `auth.uid()`'s own folder.
 */
export async function downloadPaper(
  userId: string,
  attemptId: string,
): Promise<ArrayBuffer | null> {
  const { data, error } = await supabase.storage
    .from(PAPER_BUCKET)
    .download(paperPath(userId, attemptId));

  if (error || !data) return null;
  return data.arrayBuffer();
}

export async function deletePaper(userId: string, attemptId: string): Promise<void> {
  await supabase.storage.from(PAPER_BUCKET).remove([paperPath(userId, attemptId)]);
}

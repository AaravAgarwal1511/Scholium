import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ExternalLink, FileText, Play, Trash2 } from "lucide-react";
import { useAttempt } from "@/contexts/AttemptContext";
import { useAuth } from "@/contexts/AuthContext";
import { deleteAttempt, listAttempts } from "@/lib/attemptStore";
import { formatClock } from "@/lib/useTimer";
import { PAST_PAPERS_URL } from "@/lib/pastPapersUrl";
import {
  daysUntilPaperExpiry,
  isPaperExpired,
  PAPER_RETENTION_DAYS,
} from "@/lib/paperRetention";
import { deletePaper } from "@/lib/paperStorage";
import type { Attempt } from "@/lib/model";

const HERO_FALLBACK =
  "Sit a past paper under exam conditions. Type straight onto the PDF — the cursor only ever moves forwards, so you can never quietly reword an answer before you mark it.";

function retentionLabel(a: Attempt): string {
  if (isPaperExpired(a.createdAt)) return "expired";
  const days = daysUntilPaperExpiry(a.createdAt);
  return `kept ${days} more day${days === 1 ? "" : "s"}`;
}

function Hero({ description }: { description: string | null }) {
  return (
    <header className="pt-10 pb-2">
      <h1 className="text-foreground text-3xl sm:text-4xl font-bold tracking-tight">
        Mock Space.
      </h1>
      <p className="mt-2 text-muted-foreground max-w-2xl leading-relaxed">
        {description ?? HERO_FALLBACK}
      </p>
    </header>
  );
}

export default function HomePage({ description }: { description: string | null }) {
  const navigate = useNavigate();
  const { user, loadingAuth } = useAuth();
  const { resumeAttempt, error } = useAttempt();

  const [saved, setSaved] = useState<Attempt[]>([]);
  const [listFailed, setListFailed] = useState(false);

  // Reading the attempt list is a network call now, so it can fail. Say so rather
  // than show an empty list, which reads as "you have no papers".
  const refresh = useCallback(() => {
    if (!user) return;
    listAttempts(user.id)
      .then((rows) => {
        setSaved(rows);
        setListFailed(false);
      })
      .catch(() => setListFailed(true));
  }, [user]);

  useEffect(refresh, [refresh]);

  async function resume(id: string) {
    const ok = await resumeAttempt(id);
    if (ok) navigate("/attempt");
  }

  if (loadingAuth) return null;

  if (!user) {
    return (
      <main className="mx-auto max-w-2xl px-6 pb-20">
        <Hero description={description} />
        <div className="mt-8 flex flex-wrap gap-3">
          <button
            onClick={() => navigate("/signin")}
            className="rounded-lg px-5 py-2.5 text-sm font-semibold text-white"
            style={{ background: "hsl(var(--primary))" }}
          >
            Sign in to start
          </button>
          <button
            onClick={() => navigate("/demo")}
            className="rounded-lg border border-border px-5 py-2.5 text-sm font-semibold hover:bg-muted"
          >
            Try the demo
          </button>
          <a
            href={PAST_PAPERS_URL}
            data-testid="go-to-past-papers"
            className="flex items-center gap-1.5 rounded-lg border border-border px-5 py-2.5 text-sm font-semibold hover:bg-muted"
          >
            Create a paper in Past Papers <ExternalLink size={14} />
          </a>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-6 pb-20">
      <Hero description={description} />

      {/* Papers reach Mock Space only through Past Papers' "Open in Mock Space"
          handoff (/open). There is deliberately no way to bring your own PDF. */}
      <section
        data-testid="start-from-past-papers"
        className="mt-8 rounded-2xl border border-border bg-card p-6 shadow-card"
      >
        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <FileText size={14} /> Start a new mock
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-foreground">
          Generate a paper in Past Papers, then choose <strong>Open in Mock Space</strong> to sit
          it here.
        </p>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Saved to your Scholium account for {PAPER_RETENTION_DAYS} days, then deleted. Pick it
          up on any device you sign in on.
        </p>

        {error && (
          <p
            className="mt-5 rounded-lg px-3 py-2 text-sm"
            style={{
              background: "hsl(var(--destructive) / 0.1)",
              color: "hsl(var(--destructive))",
            }}
          >
            {error}
          </p>
        )}

        <a
          href={PAST_PAPERS_URL}
          data-testid="go-to-past-papers"
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-white"
          style={{ background: "hsl(var(--primary))" }}
        >
          Create a paper in Past Papers <ExternalLink size={14} />
        </a>
      </section>

      <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
        Once you start typing in a box you cannot click back into it, arrow-key back into it,
        or paste over it. Backspace reaches only into the word you are typing. To retract
        anything else, cross it out.
      </p>

      {listFailed && (
        <p
          data-testid="list-failed"
          className="mt-8 rounded-lg px-3 py-2 text-sm"
          style={{ background: "hsl(var(--accent) / 0.12)", color: "hsl(var(--accent))" }}
        >
          Could not load your papers. Check your connection and refresh.
        </p>
      )}

      {saved.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-lg font-bold">Your papers</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Stored in your account, so they follow you between devices. Deleted{" "}
            {PAPER_RETENTION_DAYS} days after you start them.
          </p>
          <ul className="mt-4 space-y-2">
            {saved.map((a) => (
              <li
                key={a.id}
                className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {a.timer.state === "expired" ? (
                      "Finished"
                    ) : (
                      <>
                        {a.paper
                          ? `${a.paper.questionIds.length} question${a.paper.questionIds.length === 1 ? "" : "s"}`
                          : `${a.boxes.filter((b) => b.text).length} answers`}{" "}
                        ·{" "}
                        <span className="tabular-nums">{formatClock(a.timer.remainingMs)}</span>{" "}
                        left
                      </>
                    )}
                    <span data-testid="paper-retention"> · {retentionLabel(a)}</span>
                  </p>
                </div>
                <button
                  onClick={() => resume(a.id)}
                  className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                >
                  <Play size={12} />{" "}
                  {a.timer.state === "expired" ? (a.paper ? "View" : "Export") : "Resume"}
                </button>
                <button
                  aria-label={`Delete ${a.title}`}
                  onClick={async () => {
                    try {
                      await deleteAttempt(a.id);
                      // A legacy attempt's bucket copy would otherwise linger until
                      // the cron sweeps it. A question-paper attempt has none.
                      if (a.userId && !a.paper) await deletePaper(a.userId, a.id);
                    } catch {
                      setListFailed(true);
                    }
                    refresh();
                  }}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

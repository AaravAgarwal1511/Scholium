import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAttempt } from "@/contexts/AttemptContext";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_MINUTES, clampMinutes, isValidMinutes } from "@/lib/minutes";
import {
  EXTRA_TIME_METADATA_KEY,
  isExtraTimePct,
  withExtraTime,
  type ExtraTimePct,
} from "@/lib/extraTime";
import { parseOpenPaperParams, signInRedirectTarget } from "@/lib/openPaper";
import MinutesPicker from "@/components/MinutesPicker";
import ExtraTimePicker from "@/components/ExtraTimePicker";

function Hero({ subtitle }: { subtitle: string }) {
  return (
    <header className="pt-10 pb-2">
      <h1 className="text-foreground text-3xl sm:text-4xl font-bold tracking-tight">
        Mock Space.
      </h1>
      <p className="mt-2 text-muted-foreground max-w-2xl leading-relaxed">{subtitle}</p>
    </header>
  );
}

/**
 * Entry point for a paper handed off from Past Papers:
 * /open?subject=<code>&ids=<id,id,…>&title=<name>.
 *
 * The link is the whole handoff. Mock Space stores the attempt as its subject
 * and question ids, and shows each question as its own image on the question
 * canvas — nothing is downloaded or uploaded here. This is the only way a
 * signed-in user starts an attempt.
 */
export default function OpenPaperPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loadingAuth } = useAuth();
  const { startQuestionAttempt, loading: starting, error } = useAttempt();

  const { paper, title } = parseOpenPaperParams(searchParams);

  const [minutes, setMinutes] = useState(String(DEFAULT_MINUTES));
  const minutesValid = isValidMinutes(minutes);
  // Remembered on the account: a student with an access arrangement has it every time.
  const savedExtra = user?.user_metadata?.[EXTRA_TIME_METADATA_KEY];
  const [extra, setExtra] = useState<ExtraTimePct | null>(null);
  const extraPct: ExtraTimePct = extra ?? (isExtraTimePct(savedExtra) ? savedExtra : 0);

  if (loadingAuth) return null;

  if (!paper) {
    return (
      <main className="mx-auto max-w-2xl px-6 pb-20">
        <Hero subtitle="This link is missing the paper to open." />
        <p className="mt-4 text-sm text-muted-foreground">
          Go back to Past Papers and open the paper in Mock Space again.
        </p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-2xl px-6 pb-20">
        <Hero subtitle={`Sign in to open "${title}" here.`} />
        <div className="mt-8 flex gap-3">
          <button
            onClick={() => navigate(signInRedirectTarget(searchParams))}
            className="rounded-lg px-5 py-2.5 text-sm font-semibold text-white"
            style={{ background: "hsl(var(--primary))" }}
          >
            Sign in to continue
          </button>
        </div>
      </main>
    );
  }

  async function begin() {
    if (!paper || !user || !minutesValid) return;
    const ok = await startQuestionAttempt({
      paper,
      title,
      durationMs: withExtraTime(Number(minutes), extraPct) * 60_000,
      extraPct,
      userId: user.id,
    });
    if (!ok) return;
    if (extraPct !== (isExtraTimePct(savedExtra) ? savedExtra : 0)) {
      // Best effort: failing to remember the setting must not hold up the paper.
      void supabase.auth
        .updateUser({ data: { [EXTRA_TIME_METADATA_KEY]: extraPct } })
        .catch(() => {});
    }
    navigate("/attempt");
  }

  return (
    <main className="mx-auto max-w-2xl px-6 pb-20">
      <Hero subtitle="Opening a paper generated in Past Papers." />

      <section className="mt-8 rounded-2xl border border-border bg-card p-6 shadow-card">
        <p className="truncate text-sm font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {paper.questionIds.length} question{paper.questionIds.length === 1 ? "" : "s"}
        </p>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Saved to your Scholium account once you begin. Pick it up on any device you sign in on.
        </p>

        <MinutesPicker
          minutes={minutes}
          valid={minutesValid}
          onChange={setMinutes}
          onBlurClamp={() => {
            const parsed = Number(minutes);
            if (minutes.trim() === "" || !Number.isFinite(parsed)) return;
            setMinutes(String(clampMinutes(parsed)));
          }}
        />

        <ExtraTimePicker
          value={extraPct}
          minutes={minutesValid ? Number(minutes) : null}
          onChange={setExtra}
        />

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

        <button
          onClick={begin}
          disabled={!minutesValid || starting}
          data-testid="begin"
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-white transition-opacity disabled:opacity-50"
          style={{ background: "hsl(var(--primary))" }}
        >
          {starting ? "Opening…" : "Begin"}
        </button>
      </section>
    </main>
  );
}

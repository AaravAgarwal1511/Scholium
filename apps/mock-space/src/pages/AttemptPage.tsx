import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CloudOff, ListChecks, ZoomIn, ZoomOut } from "lucide-react";
import { useAttempt } from "@/contexts/AttemptContext";
import PageLayer from "@/components/PageLayer";
import AnswerBox from "@/components/AnswerBox";
import TimerBar from "@/components/TimerBar";
import PauseCurtain from "@/components/PauseCurtain";
import Toolbar from "@/components/Toolbar";
import SymbolPalette from "@/components/SymbolPalette";
import DrawLayer from "@/components/DrawLayer";
import McqRunner from "@/components/McqRunner";
import QuestionCanvas from "@/components/QuestionCanvas";
import QuestionNavigator from "@/components/QuestionNavigator";
import ResourceButtons from "@/components/ResourceButtons";
import ResourcesPanel from "@/components/ResourcesPanel";
import { placeQuestions } from "@/lib/questionImages";
import { questionAnchor } from "@/lib/canvasLayout";
import { withPartKinds } from "@/lib/progress";
import { usePaperResources, useQuestionManifest } from "@/lib/useQuestionManifest";
import { answerMetrics } from "@/lib/answerFont";
import type { Metrics } from "@/lib/metrics";
import { toModel } from "@/lib/coords";
import {
  appendText,
  createBox,
  isSupplementEmpty,
  partSlot,
  supplementSlot,
  type AnswerBox as Box,
  type PartKind,
  type Stroke,
  type Timer,
} from "@/lib/model";
import type { Letter } from "@/lib/mcq";
import type { Tool } from "@/lib/tools";
import { useTimer } from "@/lib/useTimer";

const ZOOM_STEPS = [0.75, 1, 1.25, 1.5, 2];
/** Below this window width the navigator starts closed, leaving the paper its room. */
const NAVIGATOR_OPEN_MIN_WIDTH = 1500;
const RIGHT_MARGIN_PT = 36;
const MAX_NEW_BOX_WIDTH_PT = 420;

function ZoomControls({
  zoomIndex,
  onChange,
}: {
  zoomIndex: number;
  onChange(i: number): void;
}) {
  return (
    <div className="ml-auto flex items-center gap-1">
      <button
        aria-label="Zoom out"
        disabled={zoomIndex === 0}
        onClick={() => onChange(Math.max(0, zoomIndex - 1))}
        className="rounded p-1.5 hover:bg-muted disabled:opacity-40"
      >
        <ZoomOut size={16} />
      </button>
      <span className="w-12 text-center text-xs tabular-nums text-muted-foreground">
        {Math.round(ZOOM_STEPS[zoomIndex] * 100)}%
      </span>
      <button
        aria-label="Zoom in"
        disabled={zoomIndex === ZOOM_STEPS.length - 1}
        onClick={() => onChange(Math.min(ZOOM_STEPS.length - 1, zoomIndex + 1))}
        className="rounded p-1.5 hover:bg-muted disabled:opacity-40"
      >
        <ZoomIn size={16} />
      </button>
    </div>
  );
}

export default function AttemptPage() {
  const navigate = useNavigate();
  const { attempt, doc, updateAttempt, restoring, saveFailed } = useAttempt();
  const [zoomIndex, setZoomIndex] = useState(2);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [focusedBoxId, setFocusedBoxId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("write");
  const [paletteOpen, setPaletteOpen] = useState(false);

  const scale = ZOOM_STEPS[zoomIndex];
  const isMcq = Boolean(attempt?.mcq);

  const [navOpen, setNavOpen] = useState(
    () => typeof window !== "undefined" && window.innerWidth >= NAVIGATOR_OPEN_MIN_WIDTH,
  );
  /** The resources panel's tab while it is open; null when it is closed. */
  const [resourceTab, setResourceTab] = useState<string | null>(null);

  // The navigator and the resources panel sit just under the sticky header.
  const header = useRef<HTMLDivElement>(null);
  const [headerH, setHeaderH] = useState(49);
  useLayoutEffect(() => {
    const el = header.current;
    if (!el) return;
    const measure = () => setHeaderH(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  });

  // A question paper's layout: its manifest, and the student's own choice of
  // where each part is answered laid over what detection decided.
  const paper = attempt?.paper ?? null;
  const { manifest, failed: manifestFailed, retry: retryManifest } =
    useQuestionManifest(paper?.subject ?? null);
  const detected = useMemo(
    () => (manifest && paper ? placeQuestions(manifest, paper.subject, paper.questionIds) : null),
    [manifest, paper],
  );
  const partKinds = attempt?.partKinds;
  const placed = useMemo(
    () => detected?.map((q) => withPartKinds(q, partKinds ?? {})) ?? null,
    [detected, partKinds],
  );
  const resources = usePaperResources(paper);

  const onTimerChange = useCallback(
    (next: Timer) => updateAttempt((a) => ({ ...a, timer: next })),
    [updateAttempt],
  );

  const timer = useTimer(
    attempt?.timer ?? {
      durationMs: 0,
      deadlineAt: null,
      remainingMs: 0,
      state: "idle",
    },
    onTimerChange,
  );

  // Everything is inert unless the clock is actually running — before the start,
  // while paused, and after it expires.
  const locked = timer.state !== "running";

  // A question-paper attempt has no PDF; every other kind needs one to show.
  const hasPaper = Boolean(attempt && (attempt.paper || doc));
  useEffect(() => {
    if (!restoring && !hasPaper) navigate("/", { replace: true });
  }, [restoring, hasPaper, navigate]);

  useEffect(() => {
    if (timer.state === "expired") navigate("/export", { replace: true });
  }, [timer.state, navigate]);

  useEffect(() => {
    answerMetrics().then(setMetrics);
  }, []);

  const updateBox = useCallback(
    (next: Box) =>
      updateAttempt((a) => ({
        ...a,
        boxes: a.boxes.map((b) => (b.id === next.id ? next : b)),
      })),
    [updateAttempt],
  );

  /** A box left empty when focus moves on was a stray click. Drop it. */
  const removeBox = useCallback(
    (id: string) => {
      updateAttempt((a) => ({
        ...a,
        boxes: a.boxes.filter((b) => b.id !== id),
      }));
      setFocusedBoxId((focused) => (focused === id ? null : focused));
    },
    [updateAttempt],
  );

  const focusedBox = attempt?.boxes.find((b) => b.id === focusedBoxId) ?? null;

  const commitStroke = useCallback(
    (stroke: Stroke) =>
      updateAttempt((a) => ({ ...a, strokes: [...a.strokes, stroke] })),
    [updateAttempt],
  );

  const eraseStroke = useCallback(
    (id: string) =>
      updateAttempt((a) => ({
        ...a,
        strokes: a.strokes.filter((s) => s.id !== id),
      })),
    [updateAttempt],
  );

  const addBox = useCallback(
    (box: Box) => updateAttempt((a) => ({ ...a, boxes: [...a.boxes, box] })),
    [updateAttempt],
  );

  const choose = useCallback(
    (questionId: string, letter: Letter) =>
      updateAttempt((a) => ({
        ...a,
        choices: { ...a.choices, [questionId]: letter },
      })),
    [updateAttempt],
  );

  const addSupplement = useCallback(
    (after: string) =>
      updateAttempt((a) => ({
        ...a,
        supplements: [...a.supplements, { id: crypto.randomUUID(), after }],
      })),
    [updateAttempt],
  );

  /** Only an untouched supplement may go — like an answer box nobody typed in. */
  const removeSupplement = useCallback(
    (id: string) =>
      updateAttempt((a) => {
        if (!isSupplementEmpty(a, id)) return a;
        const slot = supplementSlot(id);
        return {
          ...a,
          supplements: a.supplements.filter((x) => x.id !== id),
          boxes: a.boxes.filter((b) => b.slot !== slot),
        };
      }),
    [updateAttempt],
  );

  const toggleFlag = useCallback(
    (questionId: string) =>
      updateAttempt((a) => ({
        ...a,
        flags: a.flags.includes(questionId)
          ? a.flags.filter((f) => f !== questionId)
          : [...a.flags, questionId],
      })),
    [updateAttempt],
  );

  /**
   * Moves a part between a lined sheet and the pen. Leaving a sheet is allowed
   * only while nothing is typed on it — typed text is never taken away — and
   * drops the empty box. Strokes on the question stay where they are.
   */
  const setPartKind = useCallback(
    (questionId: string, part: number, kind: PartKind) => {
      const original = detected?.find((q) => q.id === questionId)?.parts[part]?.kind;
      if (!original) return;
      const slot = partSlot(questionId, part);
      updateAttempt((a) => {
        if (kind === "draw" && a.boxes.some((b) => b.slot === slot && b.text.length > 0)) return a;
        const partKinds = { ...a.partKinds };
        if (kind === original) delete partKinds[slot];
        else partKinds[slot] = kind;
        return {
          ...a,
          partKinds,
          boxes: kind === "draw" ? a.boxes.filter((b) => b.slot !== slot) : a.boxes,
        };
      });
    },
    [detected, updateAttempt],
  );

  const jumpTo = useCallback((questionId: string) => {
    document
      .getElementById(questionAnchor(questionId))
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const answers = useMemo(
    () =>
      attempt
        ? {
            boxes: attempt.boxes,
            strokes: attempt.strokes,
            choices: attempt.choices,
            supplements: attempt.supplements,
          }
        : null,
    [attempt],
  );

  function insertSymbol(symbol: string) {
    if (!focusedBox || locked) return;
    updateBox(appendText(focusedBox, symbol));
  }

  function addBoxAt(pageIndex: number, e: React.PointerEvent<HTMLDivElement>) {
    if (!attempt || locked || tool !== "write") return;
    // Clicks that land on an existing box belong to that box.
    if ((e.target as Element).closest("[data-box]")) return;

    // Suppress pointerdown's default focus shift. Left alone, it moves focus to
    // <body> straight after the new box has focused its sink — and that blur would
    // immediately delete the box as an empty stray click. Focus still transfers off
    // any previously focused box, because the new box's sink claims it.
    e.preventDefault();

    const rect = e.currentTarget.getBoundingClientRect();
    const xPt = toModel(e.clientX - rect.left, scale);
    const yPt = toModel(e.clientY - rect.top, scale);
    const available = attempt.pages[pageIndex].widthPt - xPt - RIGHT_MARGIN_PT;
    const wPt = Math.max(80, Math.min(available, MAX_NEW_BOX_WIDTH_PT));

    const box = createBox(pageIndex, xPt, yPt, wPt);
    updateAttempt((a) => ({ ...a, boxes: [...a.boxes, box] }));
    setFocusedBoxId(box.id);
  }

  if (restoring) {
    return (
      <main className="grid min-h-screen place-items-center">
        <p className="text-sm text-muted-foreground">Reopening your paper…</p>
      </main>
    );
  }

  if (!attempt) return null;

  const saveFailedChip = saveFailed && (
    <span
      data-testid="save-failed"
      className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={{
        background: "hsl(var(--accent) / 0.15)",
        color: "hsl(var(--accent))",
      }}
      title="Your answers are safe in this tab, but have not reached your account."
    >
      <CloudOff size={11} /> Not saved
    </span>
  );

  const toolbar = (
    <div className="relative ml-4">
      <Toolbar
        tool={tool}
        disabled={locked}
        paletteOpen={paletteOpen}
        onToolChange={(t) => {
          setTool(t);
          setPaletteOpen(false);
        }}
        onTogglePalette={() => setPaletteOpen((v) => !v)}
      />
      {paletteOpen && !locked && (
        <SymbolPalette disabled={!focusedBox} onInsert={insertSymbol} />
      )}
    </div>
  );

  const idleNote = timer.state === "idle" && (
    <p className="border-b border-border bg-accent/10 px-4 py-2 text-center text-xs text-muted-foreground">
      Press <span className="font-semibold">Start</span> to begin. Until then
      the paper is read-only.
    </p>
  );

  // A paper handed off from Past Papers: its questions as images on the grid
  // canvas, answered in the column beside them (see QuestionCanvas).
  if (attempt.paper) {
    const count = attempt.paper.questionIds.length;
    const paused = timer.state === "paused";
    const headerButton = (active: boolean) =>
      `flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
        active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
      }`;

    let body;
    if (paused) {
      body = <PauseCurtain remainingMs={timer.remainingMs} onResume={timer.resume} />;
    } else if (manifestFailed) {
      body = (
        <div className="grid place-items-center py-24 text-center">
          <p className="text-sm text-muted-foreground">The questions could not be loaded.</p>
          <button
            onClick={retryManifest}
            className="mt-3 rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"
          >
            Try again
          </button>
        </div>
      );
    } else if (!manifest || !placed || !answers) {
      body = <p className="py-24 text-center text-sm text-muted-foreground">Loading questions…</p>;
    } else {
      body = (
        <div className="flex items-start">
          {navOpen && (
            <aside
              className="sticky shrink-0 border-r border-border bg-background"
              style={{ top: headerH, height: `calc(100vh - ${headerH}px)`, width: 216 }}
            >
              <QuestionNavigator
                placed={placed}
                dpi={manifest.dpi}
                answers={answers}
                flags={attempt.flags}
                locked={locked}
                onJump={jumpTo}
                onToggleFlag={toggleFlag}
              />
            </aside>
          )}
          {/* Room at the end, so the last answer sheet scrolls clear of the resource buttons. */}
          <div className="min-w-0 flex-1 pb-24">
            <QuestionCanvas
              placed={placed}
              dpi={manifest.dpi}
              scale={scale}
              metrics={metrics}
              boxes={attempt.boxes}
              strokes={attempt.strokes}
              choices={attempt.choices}
              supplements={attempt.supplements}
              flags={attempt.flags}
              onAddSupplement={addSupplement}
              onRemoveSupplement={removeSupplement}
              isSupplementEmpty={(id) => isSupplementEmpty(attempt, id)}
              tool={tool}
              locked={locked}
              focusedBoxId={focusedBoxId}
              onFocusBox={setFocusedBoxId}
              onAddBox={addBox}
              onChangeBox={updateBox}
              onRemoveBox={removeBox}
              onStroke={commitStroke}
              onErase={eraseStroke}
              onChoose={choose}
              onToggleFlag={toggleFlag}
              onSetPartKind={setPartKind}
              onPickPen={() => {
                setTool("draw");
                setPaletteOpen(false);
              }}
            />
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-muted/40">
        <div
          ref={header}
          className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur"
        >
          <button
            type="button"
            aria-pressed={navOpen}
            aria-label="Question list"
            title="Question list"
            data-testid="toggle-navigator"
            onClick={() => setNavOpen((v) => !v)}
            className={headerButton(navOpen)}
          >
            <ListChecks size={15} aria-hidden />
            <span className="hidden lg:inline">Questions</span>
          </button>
          <span className="truncate text-sm font-semibold">{attempt.title}</span>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {count} question{count === 1 ? "" : "s"}
          </span>
          {saveFailedChip}
          <div className="ml-4">
            <TimerBar timer={timer} extraPct={attempt.timer.extraPct} />
          </div>
          {toolbar}
          <ZoomControls zoomIndex={zoomIndex} onChange={setZoomIndex} />
        </div>

        {idleNote}

        {body}

        {!paused && (
          <>
            {resourceTab && (
              <ResourcesPanel
                resources={resources}
                active={resourceTab}
                onActiveChange={setResourceTab}
                top={headerH}
                onClose={() => setResourceTab(null)}
              />
            )}
            <ResourceButtons
              resources={resources}
              open={resourceTab}
              onToggle={(key) => setResourceTab((t) => (t === key ? null : key))}
            />
          </>
        )}
      </div>
    );
  }

  if (!doc) return null;

  return (
    <div className="min-h-screen bg-muted/40">
      <div
        ref={header}
        className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur"
      >
        <span className="truncate text-sm font-semibold">{attempt.title}</span>
        <span className="hidden text-xs text-muted-foreground sm:inline">
          {attempt.pages.length} page{attempt.pages.length === 1 ? "" : "s"}
        </span>

        {/* Autosave goes over the network now. Say so when it stops landing, rather
            than let a student write for an hour into nothing. */}
        {saveFailedChip}

        <div className="ml-4">
          <TimerBar timer={timer} />
        </div>

        {!isMcq && (
          <>
            {toolbar}
            <ZoomControls zoomIndex={zoomIndex} onChange={setZoomIndex} />
          </>
        )}
      </div>

      {idleNote}

      {timer.state === "paused" ? (
        // Unmounted, not merely covered. An opaque overlay still leaves the paper
        // in the DOM for anyone willing to open devtools, and blurring the boxes
        // on the way out is exactly what should happen when you stop the clock.
        <PauseCurtain remainingMs={timer.remainingMs} onResume={timer.resume} />
      ) : isMcq ? (
        <McqRunner
          doc={doc}
          pages={attempt.pages}
          mcq={attempt.mcq!}
          locked={locked}
          onChange={updateAttempt}
        />
      ) : (
        <div className="flex flex-col items-center gap-6 py-6">
          {attempt.pages.map((geometry, i) => (
            <PageLayer
              key={i}
              doc={doc}
              pageIndex={i}
              geometry={geometry}
              scale={scale}
              onPointerDown={(e) => addBoxAt(i, e)}
              underlay={
                <DrawLayer
                  pageIndex={i}
                  geometry={geometry}
                  scale={scale}
                  strokes={attempt.strokes.filter((s) => s.page === i)}
                  tool={tool}
                  locked={locked}
                  onCommit={commitStroke}
                  onErase={eraseStroke}
                />
              }
            >
              {metrics &&
                attempt.boxes
                  .filter((b) => b.page === i)
                  .map((b) => (
                    <AnswerBox
                      key={b.id}
                      box={b}
                      scale={scale}
                      metrics={metrics}
                      locked={locked}
                      focused={focusedBoxId === b.id}
                      onFocus={() => setFocusedBoxId(b.id)}
                      onChange={updateBox}
                      onRemove={removeBox}
                    />
                  ))}
            </PageLayer>
          ))}
        </div>
      )}
    </div>
  );
}

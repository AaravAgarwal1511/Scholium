import { useMemo, type ReactNode } from "react";
import { Flag, Keyboard, Pen, Plus, X } from "lucide-react";
import AnswerBox from "@/components/AnswerBox";
import ChoiceButtons from "@/components/ChoiceButtons";
import DrawLayer from "@/components/DrawLayer";
import {
  ANSWER_COLS,
  CELL_W,
  LINE_H,
  layoutCanvas,
  questionAnchor,
  type CanvasAnswer,
  type CanvasSupplement,
} from "@/lib/canvasLayout";
import type { Letter } from "@/lib/mcq";
import { withLineHeight, type Metrics } from "@/lib/metrics";
import {
  createBox,
  imageSlot,
  partSlot,
  supplementSlot,
  type AnswerBox as Box,
  type PartKind,
  type Stroke,
  type Supplement,
} from "@/lib/model";
import type { PlacedQuestion } from "@/lib/questionImages";
import { layoutText } from "@/lib/textLayout";
import type { Tool } from "@/lib/tools";

const FONT_PT = 11;
/** Margins of a sheet in the answer column: the part label left, the marks right. */
const LABEL_GUTTER_PT = 34;
const PLAIN_GUTTER_PT = 12;
const MARKS_GUTTER_PT = 30;
/** A supplement's text column is its sheet less these margins. */
const SUPPLEMENT_GUTTER_PT = 24;
/** The printed paper's typeface, for labels and marks set beside the answers. */
const PAPER_FONT = "Arial, Helvetica, sans-serif";

function answerColumns(label: string) {
  const left = label ? LABEL_GUTTER_PT : PLAIN_GUTTER_PT;
  return { left, width: ANSWER_COLS * CELL_W - left - MARKS_GUTTER_PT };
}

interface Props {
  /** The paper's questions, with the student's choice of where each part is answered applied. */
  placed: PlacedQuestion[];
  /** The images' resolution, from the manifest. */
  dpi: number;
  scale: number;
  /** null until the answer font has loaded; sheets wait for it. */
  metrics: Metrics | null;
  boxes: Box[];
  strokes: Stroke[];
  choices: Record<string, Letter>;
  supplements: Supplement[];
  flags: string[];
  tool: Tool;
  locked: boolean;
  focusedBoxId: string | null;
  onFocusBox(id: string): void;
  onAddBox(box: Box): void;
  onChangeBox(box: Box): void;
  onRemoveBox(id: string): void;
  onStroke(stroke: Stroke): void;
  onErase(id: string): void;
  onChoose(questionId: string, letter: Letter): void;
  onAddSupplement(after: string): void;
  onRemoveSupplement(id: string): void;
  /** Whether a supplement has nothing on it yet, so may be taken away. */
  isSupplementEmpty(id: string): boolean;
  onPickPen(): void;
  onToggleFlag(questionId: string): void;
  /** Move a part between typing in a sheet and writing on the question. */
  onSetPartKind(questionId: string, part: number, kind: PartKind): void;
}


/**
 * The paper, as a spreadsheet-style grid: each question's image(s) down the
 * left, and down the right, level with each sub-part, where it is answered —
 *
 *   - four buttons for a multiple-choice question;
 *   - a lined sheet, ruled like the paper, where the paper prints dotted lines
 *     across the page;
 *   - otherwise (a table, a graph, working space, a short "x = ……" line) a
 *     note to write on the question itself, with the pen.
 *
 * Under every image the student can add a supplement — another lined sheet,
 * typed on or drawn on — to continue an answer that ran out of room. The pen
 * works on every image and every supplement.
 */
export default function QuestionCanvas(props: Props) {
  const { placed, dpi, scale, metrics, boxes, supplements } = props;

  const lined = useMemo(
    () => (metrics ? withLineHeight(metrics, LINE_H) : null),
    [metrics],
  );

  // How many lines each sheet's text runs to, so it can grow to fit.
  const writtenLines = useMemo(() => {
    const out: Record<string, number> = {};
    if (!lined) return out;
    for (const b of boxes) {
      if (b.slot)
        out[b.slot] = layoutText(
          b.text,
          b.fontSizePt,
          b.wPt,
          lined,
        ).lines.length;
    }
    return out;
  }, [boxes, lined]);

  const layout = useMemo(
    () => layoutCanvas(placed, dpi, scale, { supplements, writtenLines }),
    [placed, dpi, scale, supplements, writtenLines],
  );

  const gridLine = "hsl(var(--border))";
  const labelSize = Math.max(10, 12 * scale);
  const supplementWidthPt =
    layout.questionWidth / scale - 2 * SUPPLEMENT_GUTTER_PT;

  return (
    <div
      data-testid="question-canvas"
      className="overflow-x-auto"
      style={{
        backgroundColor: "hsl(var(--card))",
        backgroundImage: `linear-gradient(to right, ${gridLine} 1px, transparent 1px), linear-gradient(to bottom, ${gridLine} 1px, transparent 1px)`,
        backgroundSize: `${layout.cellW}px ${layout.rowH}px`,
      }}
    >
      <div
        className="relative"
        style={{ width: layout.width, height: layout.height }}
      >
        {layout.questions.map((q) => (
          <section
            key={q.id}
            data-question={q.id}
            aria-label={`Question ${q.number}`}
          >
            <div
              id={questionAnchor(q.id)}
              className="absolute flex items-center gap-2 font-semibold text-muted-foreground"
              style={{
                top: q.top,
                left: layout.questionLeft,
                height: layout.rowH,
                fontSize: labelSize,
                // Clear the sticky header when the navigator scrolls here.
                scrollMarginTop: 72,
              }}
            >
              Question {q.number}
              <FlagButton
                flagged={props.flags.includes(q.id)}
                locked={props.locked}
                questionNumber={q.number}
                size={Math.max(12, 13 * scale)}
                onToggle={() => props.onToggleFlag(q.id)}
              />
            </div>

            {q.images.length === 0 && (
              <div
                className="absolute grid place-items-center rounded border border-dashed border-border bg-background text-xs text-muted-foreground"
                style={{
                  top: q.contentTop,
                  left: layout.questionLeft,
                  width: layout.questionWidth,
                  height: q.contentHeight,
                }}
              >
                This question is unavailable.
              </div>
            )}

            {q.images.map((img, i) => {
              const slot = imageSlot(q.id, i);
              return (
                <div
                  key={img.src}
                  className="absolute bg-white"
                  style={{
                    top: img.top,
                    left: img.left,
                    width: img.width,
                    height: img.height,
                    boxShadow: "0 0 0 1px hsl(var(--border))",
                  }}
                >
                  <img
                    src={img.src}
                    alt={
                      q.images.length === 1
                        ? `Question ${q.number}`
                        : `Question ${q.number}, part ${i + 1} of ${q.images.length}`
                    }
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="absolute inset-0 h-full w-full select-none"
                  />
                  <DrawLayer
                    pageIndex={-1}
                    geometry={{
                      widthPt: img.width / scale,
                      heightPt: img.height / scale,
                    }}
                    scale={scale}
                    strokes={props.strokes.filter((s) => s.slot === slot)}
                    tool={props.tool}
                    locked={props.locked}
                    slot={slot}
                    onCommit={props.onStroke}
                    onErase={props.onErase}
                  />
                </div>
              );
            })}

            {q.supplements.map((s) => (
              <SupplementSheet
                key={s.id}
                {...props}
                lined={lined}
                supplement={s}
                questionNumber={q.number}
                textWidthPt={supplementWidthPt}
                rowH={layout.rowH}
                labelSize={labelSize}
              />
            ))}

            {q.adders.map((a) => (
              <div
                key={a.image}
                className="absolute flex items-center"
                style={{
                  top: a.top,
                  left: layout.questionLeft,
                  height: layout.rowH,
                }}
              >
                <button
                  type="button"
                  disabled={props.locked}
                  onClick={() =>
                    props.onAddSupplement(imageSlot(q.id, a.image))
                  }
                  className="flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-muted-foreground hover:bg-primary/10 hover:text-primary disabled:pointer-events-none disabled:opacity-0"
                  style={{ fontSize: labelSize }}
                >
                  <Plus size={Math.max(12, 13 * scale)} aria-hidden />
                  Add supplementary space
                  <span className="sr-only">
                    {" "}
                    to question {q.number}
                    {q.images.length > 1 ? `, after part ${a.image + 1}` : ""}
                  </span>
                </button>
              </div>
            ))}

            {q.answers.map((answer) => (
              <AnswerItem
                key={`${answer.kind}${answer.part}`}
                {...props}
                lined={lined}
                questionId={q.id}
                questionNumber={q.number}
                answer={answer}
                left={layout.answerLeft}
                width={layout.answerWidth}
                labelSize={labelSize}
              />
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

// ── Lined sheets ──────────────────────────────────────────────────────────────

interface SheetProps {
  slot: string;
  /** Ruled lines on the sheet. */
  lines: number;
  scale: number;
  lined: Metrics | null;
  boxes: Box[];
  locked: boolean;
  focusedBoxId: string | null;
  /** Text column, in points from the sheet's left edge. */
  textLeftPt: number;
  textWidthPt: number;
  /** Rules start and end this far in, in points. */
  ruleLeftPt: number;
  ruleRightPt: number;
  /** Accessible name of the empty sheet's "start typing" control. */
  name: string;
  placeholder: string;
  /** Set in the margin of the first line ("(b)"). */
  label?: string;
  /** Set at the end of the last line ("[2]"). */
  marks?: number;
  /** Drawn over the sheet: a supplement's pen layer. */
  overlay?: ReactNode;
  /** A small control at the end of the first line. */
  action?: ReactNode;
  onFocusBox(id: string): void;
  onAddBox(box: Box): void;
  onChangeBox(box: Box): void;
  onRemoveBox(id: string): void;
}

/**
 * Ruled answer paper: dotted rules spaced like the printed paper's, typed text
 * sitting on them, the part label in the margin and the marks at the end of the
 * last line — the way the answer space looks on the question paper itself. The
 * text is an ordinary append-only AnswerBox, pinned to the sheet's text column.
 */
function LinedSheet(p: SheetProps) {
  const { scale, lined, locked, slot } = p;
  const box = p.boxes.find((b) => b.slot === slot) ?? null;
  const focused = box !== null && p.focusedBoxId === box.id;
  const lineH = LINE_H * scale;
  // Just under the baseline, so letters sit on the rule and descenders cross it.
  const ruleY = lined
    ? (lined.baselineOffset(FONT_PT) + 2.5) * scale
    : lineH * 0.72;
  const paperFont = {
    fontFamily: PAPER_FONT,
    fontSize: FONT_PT * scale,
    lineHeight: `${lineH}px`,
  };

  function start() {
    if (locked || !lined) return;
    if (box) {
      p.onFocusBox(box.id);
      return;
    }
    const next = createBox(-1, p.textLeftPt, 0, p.textWidthPt, slot);
    next.fontSizePt = FONT_PT;
    p.onAddBox(next);
    p.onFocusBox(next.id);
  }

  return (
    <div
      data-slot={slot}
      onPointerDown={(e) => {
        if ((e.target as Element).closest("[data-box], button")) return;
        // As on a PDF page: keep pointerdown from moving focus to <body> straight
        // after the box has focused its sink, which would drop it as a stray click.
        e.preventDefault();
        start();
      }}
      className={`relative h-full bg-white transition-shadow ${locked ? "" : "cursor-text"}`}
      style={{
        color: "#000",
        borderRadius: 2,
        boxShadow: focused
          ? "0 0 0 1px hsl(var(--primary) / 0.55), 0 1px 4px rgb(0 0 0 / 0.08)"
          : "0 0 0 1px hsl(var(--border)), 0 1px 2px rgb(0 0 0 / 0.04)",
      }}
    >
      {Array.from({ length: p.lines }, (_, i) => (
        <div
          key={i}
          aria-hidden
          className="pointer-events-none absolute"
          style={{
            top: i * lineH + ruleY,
            left: p.ruleLeftPt * scale,
            right: p.ruleRightPt * scale,
            borderTop: `${Math.max(1, 1.25 * scale)}px dotted ${focused ? "#6b7280" : "#a3a3a3"}`,
          }}
        />
      ))}

      {p.label && (
        <span
          aria-hidden
          className="pointer-events-none absolute font-bold"
          style={{ ...paperFont, top: 0, left: 6 * scale }}
        >
          {p.label}
        </span>
      )}
      {p.marks !== undefined && p.marks > 0 && (
        <span
          aria-hidden
          className="pointer-events-none absolute"
          style={{ ...paperFont, top: (p.lines - 1) * lineH, right: 6 * scale }}
        >
          [{p.marks}]
        </span>
      )}

      {box && lined ? (
        <AnswerBox
          box={{ ...box, xPt: p.textLeftPt, yPt: 0, wPt: p.textWidthPt }}
          scale={scale}
          metrics={lined}
          locked={locked}
          focused={focused}
          onFocus={() => p.onFocusBox(box.id)}
          onChange={p.onChangeBox}
          onRemove={p.onRemoveBox}
          fixed
        />
      ) : (
        <button
          type="button"
          aria-label={p.name}
          disabled={locked || !lined}
          onClick={start}
          className="group absolute inset-0 h-full w-full cursor-text text-left disabled:cursor-default"
        >
          {!locked && (
            <span
              className="absolute text-muted-foreground/0 transition-colors group-hover:text-muted-foreground/70 group-focus-visible:text-muted-foreground/70"
              style={{ ...paperFont, top: 0, left: p.textLeftPt * scale }}
            >
              {p.placeholder}
            </span>
          )}
        </button>
      )}

      {p.overlay}

      {p.action && (
        <div
          className="absolute flex items-center"
          style={{ top: 0, right: 4 * scale, height: lineH }}
        >
          {p.action}
        </div>
      )}
    </div>
  );
}

// ── Answer column ─────────────────────────────────────────────────────────────

interface ItemProps extends Props {
  lined: Metrics | null;
  questionId: string;
  questionNumber: number;
  answer: CanvasAnswer;
  left: number;
  width: number;
  labelSize: number;
}

function AnswerItem(props: ItemProps) {
  const { answer, questionId, questionNumber, scale, locked, labelSize } =
    props;
  const name = `Question ${questionNumber}${answer.label ? ` ${answer.label}` : ""}`;
  const slot = partSlot(questionId, answer.part);
  // Typed text can't be taken back, so a sheet can only be given up while empty.
  const sheetEmpty = !props.boxes.some(
    (b) => b.slot === slot && b.text.length > 0,
  );
  const canSwitch = !locked && answer.part >= 0;
  const iconSize = Math.max(12, 13 * scale);

  return (
    <div
      className="absolute flex flex-col"
      data-answer={answer.kind}
      style={{
        top: answer.top,
        left: props.left,
        width: props.width,
        height: answer.height,
      }}
    >
      {answer.kind === "mcq" && (
        <>
          <p
            className="flex shrink-0 items-center font-semibold text-muted-foreground"
            style={{ height: 24 * scale, fontSize: labelSize }}
          >
            Your answer
          </p>
          <ChoiceButtons
            questionNumber={questionNumber}
            choice={props.choices[questionId] ?? null}
            locked={locked}
            scale={scale}
            onChoose={(letter) => props.onChoose(questionId, letter)}
          />
        </>
      )}

      {answer.kind === "draw" && (
        <div
          className="flex h-full items-center gap-2 text-muted-foreground"
          style={{ fontSize: labelSize }}
        >
          {answer.label && (
            <span
              className="font-bold text-foreground"
              style={{ fontFamily: PAPER_FONT }}
            >
              {answer.label}
            </span>
          )}
          <Pen
            size={Math.max(12, 13 * scale)}
            className="shrink-0"
            aria-hidden
          />
          <span>Answer on the question</span>
          {props.tool !== "draw" && !locked && (
            <button
              type="button"
              onClick={props.onPickPen}
              className="rounded px-1.5 py-0.5 font-semibold text-primary hover:bg-primary/10"
            >
              Use pen
            </button>
          )}
          {canSwitch && (
            <button
              type="button"
              onClick={() =>
                props.onSetPartKind(questionId, answer.part, "text")
              }
              aria-label={`Type your answer to ${name} instead`}
              title="Type this answer on lined paper instead"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold hover:bg-muted hover:text-foreground"
            >
              <Keyboard size={iconSize} aria-hidden />
              Type
            </button>
          )}
          {answer.marks > 0 && (
            <span className="ml-auto" style={{ fontFamily: PAPER_FONT }}>
              [{answer.marks}]
            </span>
          )}
        </div>
      )}

      {answer.kind === "text" && (
        <LinedSheet
          {...props}
          slot={slot}
          lines={answer.lines}
          textLeftPt={answerColumns(answer.label).left}
          textWidthPt={answerColumns(answer.label).width}
          ruleLeftPt={answerColumns(answer.label).left}
          ruleRightPt={MARKS_GUTTER_PT}
          name={`Type your answer to ${name}`}
          placeholder="Type your answer"
          label={answer.label}
          marks={answer.marks}
          action={
            canSwitch &&
            sheetEmpty && (
              <button
                type="button"
                onClick={() =>
                  props.onSetPartKind(questionId, answer.part, "draw")
                }
                aria-label={`Answer ${name} on the question instead`}
                title="Write on the question instead"
                className="rounded p-1 text-muted-foreground/70 hover:bg-muted hover:text-foreground"
              >
                <Pen size={iconSize} aria-hidden />
              </button>
            )
          }
        />
      )}
    </div>
  );
}

// ── Supplements ───────────────────────────────────────────────────────────────

interface SupplementProps extends Props {
  lined: Metrics | null;
  supplement: CanvasSupplement;
  questionNumber: number;
  textWidthPt: number;
  rowH: number;
  labelSize: number;
}

function SupplementSheet(props: SupplementProps) {
  const { supplement: s, scale, locked, rowH, labelSize } = props;
  const slot = supplementSlot(s.id);
  const sheetH = s.height - rowH;
  const removable = !locked && props.isSupplementEmpty(s.id);

  return (
    <div
      className="absolute"
      data-supplement={s.id}
      style={{ top: s.top, left: s.left, width: s.width, height: s.height }}
    >
      <div
        className="flex items-center justify-between font-semibold text-muted-foreground"
        style={{ height: rowH, fontSize: labelSize }}
      >
        <span>Supplementary space · Question {props.questionNumber}</span>
        {removable && (
          <button
            type="button"
            aria-label={`Remove this supplementary space from question ${props.questionNumber}`}
            onClick={() => props.onRemoveSupplement(s.id)}
            className="rounded p-0.5 hover:bg-muted hover:text-foreground"
          >
            <X size={Math.max(12, 14 * scale)} />
          </button>
        )}
      </div>
      <div style={{ height: sheetH }}>
        <LinedSheet
          {...props}
          slot={slot}
          lines={s.lines}
          textLeftPt={SUPPLEMENT_GUTTER_PT}
          textWidthPt={props.textWidthPt}
          ruleLeftPt={SUPPLEMENT_GUTTER_PT}
          ruleRightPt={SUPPLEMENT_GUTTER_PT}
          name={`Type in the supplementary space for question ${props.questionNumber}`}
          placeholder="Continue your answer here — type, or use the pen"
          overlay={
            <DrawLayer
              pageIndex={-1}
              geometry={{ widthPt: s.width / scale, heightPt: sheetH / scale }}
              scale={scale}
              strokes={props.strokes.filter((st) => st.slot === slot)}
              tool={props.tool}
              locked={locked}
              slot={slot}
              onCommit={props.onStroke}
              onErase={props.onErase}
            />
          }
        />
      </div>
    </div>
  );
}

// ── Flags ─────────────────────────────────────────────────────────────────────

function FlagButton({
  flagged,
  locked,
  questionNumber,
  size,
  onToggle,
}: {
  flagged: boolean;
  locked: boolean;
  questionNumber: number;
  size: number;
  onToggle(): void;
}) {
  if (locked && !flagged) return null;
  return (
    <button
      type="button"
      aria-pressed={flagged}
      aria-label={`Flag question ${questionNumber} for review`}
      disabled={locked}
      onClick={onToggle}
      className={`flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors disabled:cursor-default ${
        flagged
          ? "font-semibold"
          : "font-medium text-muted-foreground/60 enabled:hover:bg-muted enabled:hover:text-foreground"
      }`}
      style={flagged ? { color: "hsl(var(--accent))" } : undefined}
    >
      <Flag size={size} fill={flagged ? "currentColor" : "none"} aria-hidden />
      {flagged ? "Flagged" : "Flag"}
    </button>
  );
}

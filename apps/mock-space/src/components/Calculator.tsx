import { useRef, useState } from "react";
import { CalcError, evaluate, formatResult, type AngleMode } from "@/lib/calculator";

interface Key {
  label: string;
  /** Inserted at the caret; omitted for the action keys. */
  insert?: string;
  action?: "del" | "ac" | "eq";
  aria?: string;
  tone?: "fn" | "num" | "op" | "eq" | "danger";
}

const fn = (label: string, insert: string, aria?: string): Key => ({ label, insert, aria, tone: "fn" });
const num = (label: string, insert = label): Key => ({ label, insert, tone: "num" });
const op = (label: string, insert: string, aria?: string): Key => ({ label, insert, aria, tone: "op" });

const KEYS: Key[] = [
  fn("sin", "sin("),
  fn("cos", "cos("),
  fn("tan", "tan("),
  fn("ln", "ln(", "natural log"),
  fn("log", "log(", "log base 10"),
  fn("sin⁻¹", "sin⁻¹(", "inverse sine"),
  fn("cos⁻¹", "cos⁻¹(", "inverse cosine"),
  fn("tan⁻¹", "tan⁻¹(", "inverse tangent"),
  fn("√", "√(", "square root"),
  fn("x²", "²", "squared"),
  fn("(", "("),
  fn(")", ")"),
  fn("xʸ", "^", "to the power"),
  fn("π", "π", "pi"),
  fn("e", "e"),
  num("7"),
  num("8"),
  num("9"),
  { label: "DEL", action: "del", aria: "delete", tone: "danger" },
  { label: "AC", action: "ac", aria: "all clear", tone: "danger" },
  num("4"),
  num("5"),
  num("6"),
  op("×", "×", "times"),
  op("÷", "÷", "divide"),
  num("1"),
  num("2"),
  num("3"),
  op("+", "+", "plus"),
  op("−", "−", "minus"),
  num("0"),
  num("."),
  op("×10ˣ", "E", "times ten to the power"),
  { label: "Ans", insert: "Ans", aria: "previous answer", tone: "num" },
  { label: "=", action: "eq", aria: "equals", tone: "eq" },
];

/** Keys that continue from the last answer when pressed straight after "=". */
const CONTINUES = new Set(["+", "−", "×", "÷", "^", "²", "E"]);

const TONE: Record<NonNullable<Key["tone"]>, string> = {
  fn: "bg-muted/60 text-foreground hover:bg-muted",
  num: "bg-card text-foreground hover:bg-muted border border-border",
  op: "bg-primary/10 text-primary hover:bg-primary/15",
  eq: "bg-primary text-primary-foreground hover:opacity-90",
  danger: "bg-muted/60 hover:bg-muted text-[hsl(var(--accent))]",
};

/**
 * A scientific calculator, as the paper allows: type into it, or use the keys.
 * Degrees by default, as IGCSE trigonometry is. Enter evaluates; the result is
 * kept as Ans. Nothing here is saved — it is scratch, like a real calculator.
 */
export default function Calculator() {
  const [expr, setExpr] = useState("");
  const [result, setResult] = useState<{ text: string; error: boolean } | null>(null);
  const [ans, setAns] = useState(0);
  const [mode, setMode] = useState<AngleMode>("deg");
  const [history, setHistory] = useState<{ expr: string; text: string }[]>([]);
  const [fresh, setFresh] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function insert(text: string) {
    const el = input.current;
    // Straight after "=", an operator carries on from the answer; anything else starts over.
    let base = expr;
    let start = el?.selectionStart ?? expr.length;
    let end = el?.selectionEnd ?? expr.length;
    if (fresh) {
      base = CONTINUES.has(text) ? "Ans" : "";
      start = end = base.length;
    }
    const next = base.slice(0, start) + text + base.slice(end);
    setExpr(next);
    setFresh(false);
    const caret = start + text.length;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(caret, caret);
    });
  }

  function equals() {
    if (!expr.trim()) return;
    try {
      const value = evaluate(expr, { mode, ans });
      const text = formatResult(value);
      setResult({ text, error: false });
      setAns(value);
      setHistory((h) => [{ expr, text }, ...h].slice(0, 4));
      setFresh(true);
    } catch (e) {
      setResult({ text: e instanceof CalcError ? e.message : "Error", error: true });
    }
  }

  function press(key: Key) {
    if (key.action === "eq") return equals();
    if (key.action === "ac") {
      setExpr("");
      setResult(null);
      setFresh(false);
      input.current?.focus();
      return;
    }
    if (key.action === "del") {
      setFresh(false);
      const el = input.current;
      const start = el?.selectionStart ?? expr.length;
      const end = el?.selectionEnd ?? expr.length;
      if (start !== end) {
        setExpr(expr.slice(0, start) + expr.slice(end));
      } else if (start > 0) {
        // Take a whole function name back at once: "sin(" is one key.
        const before = expr.slice(0, start);
        const m = /(sin⁻¹\(|cos⁻¹\(|tan⁻¹\(|sin\(|cos\(|tan\(|log\(|ln\(|√\(|Ans)$/.exec(before);
        const cut = m ? m[0].length : 1;
        setExpr(before.slice(0, -cut) + expr.slice(start));
      }
      input.current?.focus();
      return;
    }
    if (key.insert) insert(key.insert);
  }

  return (
    <div className="flex flex-col gap-3" data-testid="calculator">
      <div className="rounded-xl border border-border bg-muted/30 p-3">
        <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
          <div role="radiogroup" aria-label="Angle unit" className="flex gap-1">
            {(["deg", "rad"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => setMode(m)}
                className={`rounded px-1.5 py-0.5 font-semibold uppercase ${
                  mode === m ? "bg-foreground text-background" : "hover:bg-muted"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          {history[0] && (
            <span className="truncate pl-2 tabular-nums" title="Previous calculation">
              {history[0].expr} = {history[0].text}
            </span>
          )}
        </div>
        <label className="sr-only" htmlFor="calc-input">
          Calculation
        </label>
        <input
          id="calc-input"
          ref={input}
          value={expr}
          autoComplete="off"
          spellCheck={false}
          data-testid="calc-input"
          onChange={(e) => {
            setExpr(e.target.value);
            setFresh(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "=") {
              e.preventDefault();
              equals();
            } else if (e.key === "Escape") {
              setExpr("");
              setResult(null);
            } else if (fresh && e.key.length === 1) {
              // As with the keys: an operator carries on from the answer.
              e.preventDefault();
              const map: Record<string, string> = { "*": "×", "/": "÷", "-": "−", "+": "+", "^": "^" };
              insert(map[e.key] ?? e.key);
            }
          }}
          className="w-full bg-transparent text-right font-mono text-lg outline-none"
          placeholder="0"
        />
        <output
          htmlFor="calc-input"
          aria-live="polite"
          data-testid="calc-result"
          className={`block min-h-[2rem] text-right text-2xl font-semibold tabular-nums ${
            result?.error ? "text-[hsl(var(--destructive))]" : ""
          }`}
        >
          {result?.text ?? ""}
        </output>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {KEYS.map((k) => (
          <button
            key={k.label}
            type="button"
            aria-label={k.aria}
            onClick={() => press(k)}
            className={`h-10 rounded-lg text-sm font-semibold transition-colors ${TONE[k.tone ?? "num"]}`}
          >
            {k.label}
          </button>
        ))}
      </div>
    </div>
  );
}

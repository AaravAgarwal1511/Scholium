/**
 * The arithmetic behind the on-screen scientific calculator, the kind an IGCSE
 * paper allows: + − × ÷, powers and roots, trigonometry in degrees or radians,
 * logarithms, factorials, π, e and the previous answer.
 *
 * A small recursive-descent parser — never eval(). Precedence, lowest first:
 *
 *   sum      := product (("+" | "−") product)*
 *   product  := unary (("×" | "÷") unary | unary)*     a bare juxtaposition is ×: 2π, 3(4), 2sin30
 *   unary    := ("−" | "+") unary | power             so −2² = −4, as on a calculator
 *   power    := postfix ("^" unary)?                  right-associative: 2^3^2 = 2^9
 *   postfix  := primary ("!" | "²" | "³")*
 *   primary  := number | constant | (function | "√") argument | "(" sum ")"
 *   argument := "(" sum ")" | postfix
 *
 * A function takes the operand that follows it: "sin 30" or "sin(30)". As on
 * a scientific calculator, "sin(30)²" is (sin 30)² but "sin 30²" is sin 900. A
 * missing closing bracket is closed for you.
 */

export type AngleMode = "deg" | "rad";

export class CalcError extends Error {
  constructor(public readonly kind: "syntax" | "math") {
    super(kind === "syntax" ? "Syntax error" : "Math error");
  }
}

type Token =
  | { t: "num"; v: number }
  | { t: "op"; v: string }
  | { t: "id"; v: string };

const FUNCTIONS = [
  "asin",
  "acos",
  "atan",
  "sin",
  "cos",
  "tan",
  "sqrt",
  "ln",
  "log",
  "abs",
] as const;
type Fn = (typeof FUNCTIONS)[number];
const CONSTANTS = ["pi", "π", "e", "Ans"];

const SYNONYMS: Record<string, string> = {
  "*": "×",
  "/": "÷",
  "-": "−",
  "–": "−",
  "sin⁻¹": "asin",
  "cos⁻¹": "acos",
  "tan⁻¹": "atan",
};

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const s = src.replace(/\s+/g, "");
  while (i < s.length) {
    const rest = s.slice(i);
    const syn = Object.keys(SYNONYMS).find((k) => rest.startsWith(k));
    if (syn) {
      out.push({ t: "op", v: SYNONYMS[syn] });
      // "sin⁻¹" is a function name, not an operator.
      if (/^[a-z]/.test(SYNONYMS[syn])) out[out.length - 1] = { t: "id", v: SYNONYMS[syn] };
      i += syn.length;
      continue;
    }
    // A number, optionally in scientific notation: 1.5E3, 2E-4.
    const num = /^(\d+\.?\d*|\.\d+)(E[+−-]?\d+)?/.exec(rest);
    if (num) {
      const v = Number(num[0].replace("−", "-"));
      if (!Number.isFinite(v)) throw new CalcError("syntax");
      out.push({ t: "num", v });
      i += num[0].length;
      continue;
    }
    const id = [...FUNCTIONS, ...CONSTANTS].find((k) => rest.startsWith(k));
    if (id) {
      out.push({ t: "id", v: id });
      i += id.length;
      continue;
    }
    if ("+−×÷^()!²³√".includes(s[i])) {
      out.push({ t: "op", v: s[i] });
      i++;
      continue;
    }
    throw new CalcError("syntax");
  }
  return out;
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new CalcError("math");
  let r = 1;
  for (let k = 2; k <= n; k++) r *= k;
  return r;
}

export function evaluate(
  src: string,
  { mode = "deg", ans = 0 }: { mode?: AngleMode; ans?: number } = {},
): number {
  const tokens = tokenize(src);
  if (tokens.length === 0) throw new CalcError("syntax");
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;

  const toRad = (x: number) => (mode === "deg" ? (x * Math.PI) / 180 : x);
  const fromRad = (x: number) => (mode === "deg" ? (x * 180) / Math.PI : x);
  // Exact values where degrees make them exact: sin 180 is 0, not 1.2e-16.
  const tidy = (x: number) => (Math.abs(x) < 1e-12 ? 0 : x);

  function apply(fn: Fn, x: number): number {
    switch (fn) {
      case "sin":
        return tidy(Math.sin(toRad(x)));
      case "cos":
        return tidy(Math.cos(toRad(x)));
      case "tan": {
        if (mode === "deg" && Math.abs(x % 180) === 90) throw new CalcError("math");
        return tidy(Math.tan(toRad(x)));
      }
      case "asin":
        if (x < -1 || x > 1) throw new CalcError("math");
        return fromRad(Math.asin(x));
      case "acos":
        if (x < -1 || x > 1) throw new CalcError("math");
        return fromRad(Math.acos(x));
      case "atan":
        return fromRad(Math.atan(x));
      case "sqrt":
        if (x < 0) throw new CalcError("math");
        return Math.sqrt(x);
      case "ln":
        if (x <= 0) throw new CalcError("math");
        return Math.log(x);
      case "log":
        if (x <= 0) throw new CalcError("math");
        return Math.log10(x);
      case "abs":
        return Math.abs(x);
    }
  }

  function startsOperand(): boolean {
    const t = peek();
    if (!t) return false;
    if (t.t === "num" || t.t === "id") return true;
    return t.v === "(" || t.v === "√";
  }

  function sum(): number {
    let x = product();
    while (isOp("+") || isOp("−")) {
      const op = tokens[pos++].v;
      const y = product();
      x = op === "+" ? x + y : x - y;
    }
    return x;
  }

  function product(): number {
    let x = unary();
    for (;;) {
      if (isOp("×") || isOp("÷")) {
        const op = tokens[pos++].v;
        const y = unary();
        if (op === "÷" && y === 0) throw new CalcError("math");
        x = op === "×" ? x * y : x / y;
      } else if (startsOperand()) {
        x *= unary();
      } else {
        return x;
      }
    }
  }

  function unary(): number {
    if (isOp("−")) {
      pos++;
      return -unary();
    }
    if (isOp("+")) {
      pos++;
      return unary();
    }
    return power();
  }

  function power(): number {
    const base = postfix();
    if (isOp("^")) {
      pos++;
      const exp = unary();
      const r = Math.pow(base, exp);
      if (Number.isNaN(r)) throw new CalcError("math");
      return r;
    }
    return base;
  }

  function postfix(): number {
    let x = primary();
    for (;;) {
      if (isOp("!")) x = factorial(x);
      else if (isOp("²")) x = x * x;
      else if (isOp("³")) x = x * x * x;
      else return x;
      pos++;
    }
  }

  /**
   * A function's operand. "sin(" opens a bracket that is the whole argument, so
   * sin(30)² squares the sine; unbracketed, sin 30² takes the sine of 900.
   */
  function argument(): number {
    return isOp("(") ? primary() : postfix();
  }

  function primary(): number {
    const t = tokens[pos++];
    if (!t) throw new CalcError("syntax");
    if (t.t === "num") return t.v;
    if (t.t === "id") {
      if (t.v === "pi" || t.v === "π") return Math.PI;
      if (t.v === "e") return Math.E;
      if (t.v === "Ans") return ans;
      return apply(t.v as Fn, argument());
    }
    if (t.v === "√") return apply("sqrt", argument());
    if (t.v === "(") {
      const x = sum();
      if (isOp(")")) pos++;
      else if (pos < tokens.length) throw new CalcError("syntax");
      return x;
    }
    throw new CalcError("syntax");
  }

  const result = sum();
  if (pos < tokens.length) throw new CalcError("syntax");
  if (!Number.isFinite(result)) throw new CalcError("math");
  return result;
}

/** As a calculator shows it: up to 10 significant figures, no trailing zeros. */
export function formatResult(x: number): string {
  if (x === 0) return "0";
  const abs = Math.abs(x);
  // toPrecision itself switches to exponent form below 1e-6.
  if (abs >= 1e10 || abs < 1e-6) {
    const [m, e] = x.toExponential(9).split("e");
    return `${trimZeros(m)}×10^${Number(e)}`.replace(/-/g, "−");
  }
  return trimZeros(x.toPrecision(10)).replace(/^-/, "−");
}

function trimZeros(s: string): string {
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

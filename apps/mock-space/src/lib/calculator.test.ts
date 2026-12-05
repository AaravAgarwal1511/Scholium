import { describe, expect, it } from "vitest";
import { CalcError, evaluate, formatResult } from "./calculator";

const ev = (s: string, opts?: Parameters<typeof evaluate>[1]) => evaluate(s, opts);

describe("evaluate", () => {
  it("does arithmetic with the usual precedence", () => {
    expect(ev("1+2×3")).toBe(7);
    expect(ev("(1+2)×3")).toBe(9);
    expect(ev("10÷4−1")).toBe(1.5);
    expect(ev("2*3/4-1")).toBe(0.5);
    expect(ev("−2²")).toBe(-4);
    expect(ev("(−2)²")).toBe(4);
    expect(ev("2^3^2")).toBe(512);
    expect(ev("2^−1")).toBe(0.5);
  });

  it("multiplies juxtaposed operands", () => {
    expect(ev("2π")).toBeCloseTo(2 * Math.PI);
    expect(ev("3(4+1)")).toBe(15);
    expect(ev("2sin30")).toBeCloseTo(1);
    expect(ev("(1+1)(2+2)")).toBe(8);
  });

  it("works in degrees by default, and radians on request", () => {
    expect(ev("sin(30)")).toBeCloseTo(0.5);
    expect(ev("sin 180")).toBe(0);
    expect(ev("cos60")).toBeCloseTo(0.5);
    expect(ev("tan45")).toBeCloseTo(1);
    expect(ev("sin⁻¹(0.5)")).toBeCloseTo(30);
    expect(ev("sin(π÷2)", { mode: "rad" })).toBe(1);
    expect(ev("asin(1)", { mode: "rad" })).toBeCloseTo(Math.PI / 2);
  });

  it("applies a function to the operand that follows, before a power", () => {
    expect(ev("sin(30)²")).toBeCloseTo(0.25);
    expect(ev("√16+1")).toBe(5);
    expect(ev("√(16+9)")).toBe(5);
    expect(ev("sqrt(2)")).toBeCloseTo(Math.SQRT2);
  });

  it("has logs, factorials, cubes, scientific notation and Ans", () => {
    expect(ev("log(1000)")).toBeCloseTo(3);
    expect(ev("ln(e)")).toBeCloseTo(1);
    expect(ev("5!")).toBe(120);
    expect(ev("3³")).toBe(27);
    expect(ev("1.5E3")).toBe(1500);
    expect(ev("2E−3")).toBe(0.002);
    expect(ev("Ans×2", { ans: 21 })).toBe(42);
    expect(ev("abs(−3)")).toBe(3);
  });

  it("closes a bracket left open", () => {
    expect(ev("2×(3+4")).toBe(14);
  });

  it("reports syntax and maths errors", () => {
    const kind = (s: string) => {
      try {
        ev(s);
        return "ok";
      } catch (e) {
        return (e as CalcError).kind;
      }
    };
    expect(kind("")).toBe("syntax");
    expect(kind("2+")).toBe("syntax");
    expect(kind("2)")).toBe("syntax");
    expect(kind("alert(1)")).toBe("syntax");
    expect(kind("1÷0")).toBe("math");
    expect(kind("√(−1)")).toBe("math");
    expect(kind("log(0)")).toBe("math");
    expect(kind("tan90")).toBe("math");
    expect(kind("asin(2)")).toBe("math");
    expect(kind("2.5!")).toBe("math");
    expect(kind("(−8)^(1÷3)")).toBe("math");
  });
});

describe("formatResult", () => {
  it("shows up to 10 significant figures without trailing zeros", () => {
    expect(formatResult(0)).toBe("0");
    expect(formatResult(0.1 + 0.2)).toBe("0.3");
    expect(formatResult(2 / 3)).toBe("0.6666666667");
    expect(formatResult(1500)).toBe("1500");
    expect(formatResult(-2.5)).toBe("−2.5");
  });

  it("uses standard form for very large and very small values", () => {
    expect(formatResult(6.02e23)).toBe("6.02×10^23");
    expect(formatResult(-1.6e-19)).toBe("−1.6×10^−19");
    expect(formatResult(1.5e-7)).toBe("1.5×10^−7");
  });
});

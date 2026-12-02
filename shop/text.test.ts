import { describe, it, expect } from "vitest";
import { normalizeDigits } from "./text.js";

describe("normalizeDigits", () => {
  it("converts Persian digits", () => {
    expect(normalizeDigits("\u06f0\u06f9\u06f1\u06f2")).toBe("0912");
  });

  it("converts Arabic-Indic digits", () => {
    expect(normalizeDigits("\u0660\u0669\u0661\u0662")).toBe("0912");
  });

  it("keeps other text unchanged", () => {
    expect(normalizeDigits("Ali 12")).toBe("Ali 12");
  });
});
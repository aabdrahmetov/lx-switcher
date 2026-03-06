import { describe, expect, it } from "vitest";
import { convertLayout, detectDirection } from "./converter";

describe("convertLayout", () => {
  it("converts en to ru", () => {
    expect(convertLayout("ghbdtn", "enToRu")).toBe("привет");
  });

  it("converts ru to en", () => {
    expect(convertLayout("руддщ", "ruToEn")).toBe("hello");
  });

  it("preserves case", () => {
    expect(convertLayout("Ghbdtn", "enToRu")).toBe("Привет");
  });

  it("keeps unknown symbols unchanged", () => {
    expect(convertLayout("123 😊", "enToRu")).toBe("123 😊");
  });
});

describe("detectDirection", () => {
  it("picks enToRu for latin input", () => {
    expect(detectDirection("Ghbdtn, world")).toBe("enToRu");
  });

  it("picks ruToEn for cyrillic input", () => {
    expect(detectDirection("Привет, мир")).toBe("ruToEn");
  });

  it("uses enToRu for mixed or empty text default", () => {
    expect(detectDirection("")).toBe("enToRu");
    expect(detectDirection("!!! 123")).toBe("enToRu");
  });
});

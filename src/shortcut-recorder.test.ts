import { describe, expect, it } from "vitest";

import { describeShortcutDraft } from "./shortcut-recorder";

describe("describeShortcutDraft", () => {
  it("builds an accelerator from modifiers and a letter key", () => {
    expect(
      describeShortcutDraft({
        key: "k",
        code: "KeyK",
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        metaKey: false,
        repeat: false,
      }),
    ).toEqual({
      valid: true,
      accelerator: "Ctrl+Alt+K",
      display: "Ctrl+Alt+K",
    });
  });

  it("supports control keys like space", () => {
    expect(
      describeShortcutDraft({
        key: " ",
        code: "Space",
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        repeat: false,
      }),
    ).toEqual({
      valid: true,
      accelerator: "Ctrl+Space",
      display: "Ctrl+Space",
    });
  });

  it("rejects modifier-only combinations", () => {
    expect(
      describeShortcutDraft({
        key: "Control",
        code: "ControlLeft",
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        repeat: false,
      }),
    ).toEqual({
      valid: false,
      message: "Add one non-modifier key to complete the shortcut.",
    });
  });

  it("rejects unsupported keys", () => {
    expect(
      describeShortcutDraft({
        key: "PrintScreen",
        code: "PrintScreen",
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        repeat: false,
      }),
    ).toEqual({
      valid: false,
      message:
        "This key is not supported for global shortcuts. Use letters, digits, arrows, function keys, or common control keys.",
    });
  });

  it("rejects shortcuts without modifiers", () => {
    expect(
      describeShortcutDraft({
        key: "a",
        code: "KeyA",
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        repeat: false,
      }),
    ).toEqual({
      valid: false,
      message: "Add at least one modifier key (Ctrl, Alt, Shift, or Super).",
    });
  });
});

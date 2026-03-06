export type ShortcutDraft =
  | { valid: true; accelerator: string; display: string }
  | { valid: false; message: string };

type RecorderKeyboardEvent = Pick<
  KeyboardEvent,
  "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "repeat"
>;

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta"]);

const CODE_MAP: Record<string, string> = {
  Space: "Space",
  Tab: "Tab",
  Enter: "Enter",
  Escape: "Escape",
  Backspace: "Backspace",
  Delete: "Delete",
  Insert: "Insert",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  ArrowUp: "ArrowUp",
  ArrowDown: "ArrowDown",
  ArrowLeft: "ArrowLeft",
  ArrowRight: "ArrowRight",
};

function getShortcutKeyToken(event: RecorderKeyboardEvent): string | null {
  if (/^Key[A-Z]$/.test(event.code)) {
    return event.code.slice(3);
  }

  if (/^Digit[0-9]$/.test(event.code)) {
    return event.code.slice(5);
  }

  if (/^F([1-9]|1[0-2])$/.test(event.key)) {
    return event.key.toUpperCase();
  }

  return CODE_MAP[event.code] ?? null;
}

export function describeShortcutDraft(event: RecorderKeyboardEvent): ShortcutDraft {
  if (event.repeat) {
    return { valid: false, message: "Release the keys and press the combination once." };
  }

  if (MODIFIER_KEYS.has(event.key)) {
    return { valid: false, message: "Add one non-modifier key to complete the shortcut." };
  }

  const keyToken = getShortcutKeyToken(event);
  if (!keyToken) {
    return {
      valid: false,
      message:
        "This key is not supported for global shortcuts. Use letters, digits, arrows, function keys, or common control keys.",
    };
  }

  const modifiers = [
    event.ctrlKey ? "Ctrl" : null,
    event.altKey ? "Alt" : null,
    event.shiftKey ? "Shift" : null,
    event.metaKey ? "Super" : null,
  ].filter((value): value is string => value !== null);

  if (modifiers.length === 0) {
    return {
      valid: false,
      message: "Add at least one modifier key (Ctrl, Alt, Shift, or Super).",
    };
  }

  const accelerator = [...modifiers, keyToken].join("+");
  return {
    valid: true,
    accelerator,
    display: accelerator,
  };
}

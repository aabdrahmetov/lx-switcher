import { convertLayout, detectDirection } from "./converter";

export type StatusTone = "neutral" | "success" | "error";

export interface SelectionCapture {
  token: string;
  text: string;
}

export interface SelectionBackend {
  captureSelection(): Promise<SelectionCapture>;
  replaceSelection(payload: { token: string; replacementText: string }): Promise<void>;
  cancelSelection(payload: { token: string }): Promise<void>;
}

export interface ShortcutStatus {
  message: string;
  tone: StatusTone;
}

export type ShortcutStatusHandler = (status: ShortcutStatus) => void;

export interface SelectionConversionRunner {
  readonly isRunning: boolean;
  run(): Promise<void>;
}

export function createSelectionConversionRunner(
  backend: SelectionBackend,
  onStatus: ShortcutStatusHandler,
): SelectionConversionRunner {
  let isRunning = false;

  return {
    get isRunning() {
      return isRunning;
    },

    async run(): Promise<void> {
      if (isRunning) {
        onStatus({
          message: "Conversion is already running.",
          tone: "neutral",
        });
        return;
      }

      isRunning = true;
      onStatus({
        message: "Capturing current selection...",
        tone: "neutral",
      });

      let capture: SelectionCapture | null = null;

      try {
        capture = await backend.captureSelection();

        if (capture.text.trim().length === 0) {
          await backend.cancelSelection({ token: capture.token });
          onStatus({
            message: "No text selection was captured.",
            tone: "error",
          });
          return;
        }

        const direction = detectDirection(capture.text);
        const replacementText = convertLayout(capture.text, direction);

        if (replacementText === capture.text) {
          await backend.cancelSelection({ token: capture.token });
          onStatus({
            message: "Selected text did not need conversion.",
            tone: "neutral",
          });
          return;
        }

        await backend.replaceSelection({
          token: capture.token,
          replacementText,
        });

        onStatus({
          message: "Selection converted in place.",
          tone: "success",
        });
      } catch (error) {
        if (capture) {
          try {
            await backend.cancelSelection({ token: capture.token });
          } catch {
            // Ignore cleanup errors here; the original failure is more useful.
          }
        }

        const message =
          error instanceof Error ? error.message : "Selection conversion failed.";
        onStatus({
          message,
          tone: "error",
        });
      } finally {
        isRunning = false;
      }
    },
  };
}

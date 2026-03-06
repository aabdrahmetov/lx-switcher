import { describe, expect, it, vi } from "vitest";

import { createSelectionConversionRunner, type SelectionBackend } from "./selection-workflow";

function createBackend(): SelectionBackend {
  return {
    captureSelection: vi.fn(),
    replaceSelection: vi.fn(),
    cancelSelection: vi.fn(),
  };
}

function last<T>(items: T[]): T | undefined {
  return items[items.length - 1];
}

describe("createSelectionConversionRunner", () => {
  it("captures, converts and replaces text", async () => {
    const backend = createBackend();
    const statuses: string[] = [];

    vi.mocked(backend.captureSelection).mockResolvedValue({
      token: "token-1",
      text: "ghbdtn",
    });

    const runner = createSelectionConversionRunner(backend, (status) => {
      statuses.push(status.message);
    });

    await runner.run();

    expect(backend.captureSelection).toHaveBeenCalledTimes(1);
    expect(backend.replaceSelection).toHaveBeenCalledWith({
      token: "token-1",
      replacementText: "привет",
    });
    expect(backend.cancelSelection).not.toHaveBeenCalled();
    expect(last(statuses)).toBe("Selection converted in place.");
  });

  it("cancels when captured selection is empty", async () => {
    const backend = createBackend();
    const statuses: string[] = [];

    vi.mocked(backend.captureSelection).mockResolvedValue({
      token: "token-2",
      text: "   ",
    });

    const runner = createSelectionConversionRunner(backend, (status) => {
      statuses.push(status.message);
    });

    await runner.run();

    expect(backend.cancelSelection).toHaveBeenCalledWith({ token: "token-2" });
    expect(backend.replaceSelection).not.toHaveBeenCalled();
    expect(last(statuses)).toBe("No text selection was captured.");
  });

  it("restores clipboard via cancel when replacement fails", async () => {
    const backend = createBackend();
    const statuses: string[] = [];

    vi.mocked(backend.captureSelection).mockResolvedValue({
      token: "token-3",
      text: "руддщ",
    });
    vi.mocked(backend.replaceSelection).mockRejectedValue(new Error("Paste failed"));

    const runner = createSelectionConversionRunner(backend, (status) => {
      statuses.push(status.message);
    });

    await runner.run();

    expect(backend.replaceSelection).toHaveBeenCalledWith({
      token: "token-3",
      replacementText: "hello",
    });
    expect(backend.cancelSelection).toHaveBeenCalledWith({ token: "token-3" });
    expect(last(statuses)).toBe("Paste failed");
  });

  it("ignores duplicate runs while a conversion is active", async () => {
    const backend = createBackend();
    const statuses: string[] = [];
    let releaseCapture!: () => void;

    vi.mocked(backend.captureSelection).mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseCapture = () =>
            resolve({
              token: "token-4",
              text: "ghbdtn",
            });
        }),
    );

    const runner = createSelectionConversionRunner(backend, (status) => {
      statuses.push(status.message);
    });

    const firstRun = runner.run();
    await runner.run();
    releaseCapture();
    await firstRun;

    expect(backend.captureSelection).toHaveBeenCalledTimes(1);
    expect(statuses).toContain("Conversion is already running.");
  });
});

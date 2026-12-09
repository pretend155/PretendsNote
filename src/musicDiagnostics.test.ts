import { describe, expect, it } from "vitest";
import { recordMusicDiagnostic } from "./musicDiagnostics";

describe("music diagnostics", () => {
  it("keeps only the most recent entries", () => {
    let value = "[]";
    const storage = {
      getItem: () => value,
      setItem: (_key: string, next: string) => { value = next; },
    };
    for (let index = 0; index < 75; index += 1) recordMusicDiagnostic("media-play", { index }, storage);
    const entries = JSON.parse(value);
    expect(entries).toHaveLength(60);
    expect(entries[0].detail.index).toBe(15);
    expect(entries[59].detail.index).toBe(74);
  });

  it("does not throw when storage is unavailable", () => {
    const storage = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    };
    expect(() => recordMusicDiagnostic("media-error", undefined, storage)).not.toThrow();
  });
});

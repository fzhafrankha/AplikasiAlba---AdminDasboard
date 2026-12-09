// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useSubmitOnce } from "./use-submit-once";

afterEach(cleanup);

function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void } {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useSubmitOnce", () => {
  it("ignores a second run while pending: fn is called exactly once", async () => {
    const gate = deferred<string>();
    const fn = vi.fn((id: number) => gate.promise.then((v) => `${v}${id}`));
    const { result } = renderHook(() => useSubmitOnce(fn));

    let first!: Promise<string | undefined>;
    let second!: Promise<string | undefined>;
    act(() => {
      first = result.current.run(1);
      second = result.current.run(1); // same tick, before any re-render
    });
    expect(result.current.pending).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve("ok");
      await first;
    });
    expect(await first).toBe("ok1");
    expect(await second).toBeUndefined();
    expect(result.current.pending).toBe(false);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("allows a new run after completion", async () => {
    const fn = vi.fn(() => Promise.resolve("ok"));
    const { result } = renderHook(() => useSubmitOnce(fn));
    await act(async () => {
      await result.current.run();
    });
    await act(async () => {
      await result.current.run();
    });
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("when fn rejects: pending resets and the rejection reaches the caller", async () => {
    const boom = new Error("boom");
    const fn = vi.fn(() => Promise.reject(boom));
    const { result } = renderHook(() => useSubmitOnce(fn));

    let caught: unknown;
    await act(async () => {
      await result.current.run().catch((e: unknown) => {
        caught = e;
      });
    });
    expect(caught).toBe(boom);
    expect(result.current.pending).toBe(false);

    await act(async () => {
      await result.current.run().catch(() => undefined);
    });
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

import { describe, it, expect, vi, afterEach } from "vitest";
import { reducer, toast } from "@/hooks/use-toast";

const baseState = { toasts: [] };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("reducer — ADD_TOAST", () => {
  it("adds a toast to empty state", () => {
    const state = reducer(baseState, {
      type: "ADD_TOAST",
      toast: { id: "1", title: "Hello", open: true },
    });
    expect(state.toasts).toHaveLength(1);
    expect(state.toasts[0].title).toBe("Hello");
  });

  it("enforces TOAST_LIMIT = 1 — older toast is dropped", () => {
    let state = reducer(baseState, {
      type: "ADD_TOAST",
      toast: { id: "1", title: "First", open: true },
    });
    state = reducer(state, {
      type: "ADD_TOAST",
      toast: { id: "2", title: "Second", open: true },
    });
    expect(state.toasts).toHaveLength(1);
    expect(state.toasts[0].title).toBe("Second");
  });
});

describe("reducer — UPDATE_TOAST", () => {
  it("updates an existing toast by id", () => {
    const withToast = reducer(baseState, {
      type: "ADD_TOAST",
      toast: { id: "1", title: "Old", open: true },
    });
    const updated = reducer(withToast, {
      type: "UPDATE_TOAST",
      toast: { id: "1", title: "New" },
    });
    expect(updated.toasts[0].title).toBe("New");
  });

  it("does not touch other toasts", () => {
    const state = { toasts: [{ id: "1", title: "One", open: true }, { id: "2", title: "Two", open: true }] };
    const updated = reducer(state, {
      type: "UPDATE_TOAST",
      toast: { id: "1", title: "Updated" },
    });
    expect(updated.toasts[1].title).toBe("Two");
  });
});

describe("reducer — DISMISS_TOAST", () => {
  it("sets open=false for specific toast id", () => {
    const state = { toasts: [{ id: "1", title: "T", open: true }] };
    const next = reducer(state, { type: "DISMISS_TOAST", toastId: "1" });
    expect(next.toasts[0].open).toBe(false);
  });

  it("sets open=false for all toasts when no id", () => {
    const state = {
      toasts: [
        { id: "1", title: "A", open: true },
        { id: "2", title: "B", open: true },
      ],
    };
    const next = reducer(state, { type: "DISMISS_TOAST" });
    expect(next.toasts.every((t) => t.open === false)).toBe(true);
  });
});

describe("reducer — REMOVE_TOAST", () => {
  it("removes a toast by id", () => {
    const state = { toasts: [{ id: "1", title: "T", open: true }] };
    const next = reducer(state, { type: "REMOVE_TOAST", toastId: "1" });
    expect(next.toasts).toHaveLength(0);
  });

  it("clears all toasts when no id", () => {
    const state = {
      toasts: [
        { id: "1", title: "A", open: true },
        { id: "2", title: "B", open: true },
      ],
    };
    const next = reducer(state, { type: "REMOVE_TOAST" });
    expect(next.toasts).toHaveLength(0);
  });
});

describe("toast() function", () => {
  it("returns id, dismiss, and update", () => {
    const result = toast({ title: "Test" });
    expect(result).toHaveProperty("id");
    expect(result).toHaveProperty("dismiss");
    expect(result).toHaveProperty("update");
    expect(typeof result.id).toBe("string");
    expect(typeof result.dismiss).toBe("function");
    expect(typeof result.update).toBe("function");
  });

  it("generates unique ids for each call", () => {
    const a = toast({ title: "A" });
    const b = toast({ title: "B" });
    expect(a.id).not.toBe(b.id);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifyOfficialDataChanged, subscribeOfficialDataChanged } from "./official-refresh";

describe("official refresh signal", () => {
  beforeEach(() => {
    vi.stubGlobal("window", new EventTarget());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("BroadcastChannel 없이 같은 탭 listener에 알리고 구독을 해제한다", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeOfficialDataChanged(listener);

    notifyOfficialDataChanged();
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    notifyOfficialDataChanged();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

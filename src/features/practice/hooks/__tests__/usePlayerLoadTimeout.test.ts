import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { PLAYER_LOAD_TIMEOUT_MS, usePlayerLoadTimeout } from "../usePlayerLoadTimeout";

const originalCurrentState = AppState.currentState;
let listeners: Set<(state: AppStateStatus) => void>;

/** react-native の jest モックでは currentState が関数のため、実機と同じ文字列に差し替える */
function setCurrentState(state: typeof originalCurrentState): void {
  Object.defineProperty(AppState, "currentState", { value: state, configurable: true, writable: true });
}

function changeAppState(state: AppStateStatus): void {
  setCurrentState(state);
  act(() => listeners.forEach((listener) => listener(state)));
}

beforeEach(() => {
  jest.useFakeTimers();
  listeners = new Set();
  setCurrentState("active");
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  setCurrentState(originalCurrentState);
  jest.useRealTimers();
});

function renderTimeout(isLoading = true) {
  const onTimeout = jest.fn();
  const view = renderHook((props: { isLoading: boolean }) => usePlayerLoadTimeout(props.isLoading, onTimeout), {
    initialProps: { isLoading },
  });
  return { onTimeout, ...view };
}

describe("usePlayerLoadTimeout", () => {
  it("読み込み中が15秒続いたら1回だけ知らせる", () => {
    const { onTimeout } = renderTimeout();

    jest.advanceTimersByTime(14_999);
    expect(onTimeout).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onTimeout).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(60_000);
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it("読み込みが終わる・画面から外れると、タイマーと監視を残さない", () => {
    const finished = renderTimeout();
    finished.rerender({ isLoading: false });
    const removed = renderTimeout();
    removed.unmount();

    expect(jest.getTimerCount()).toBe(0);
    expect(listeners.size).toBe(0);
  });

  it("読み込み中でなければ計測しない", () => {
    renderTimeout(false);

    expect(jest.getTimerCount()).toBe(0);
  });

  it("裏に回っている間は数えず、前面に戻ってから数え直す", () => {
    const { onTimeout } = renderTimeout();
    jest.advanceTimersByTime(PLAYER_LOAD_TIMEOUT_MS - 1);

    changeAppState("background");
    jest.advanceTimersByTime(PLAYER_LOAD_TIMEOUT_MS * 10);
    changeAppState("active");
    jest.advanceTimersByTime(PLAYER_LOAD_TIMEOUT_MS - 1);
    expect(onTimeout).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it("裏にいる間に読み込みが始まったら、前面に戻るまで数えない", () => {
    setCurrentState("background");
    const { onTimeout } = renderTimeout();

    jest.advanceTimersByTime(PLAYER_LOAD_TIMEOUT_MS);
    expect(onTimeout).not.toHaveBeenCalled();

    changeAppState("active");
    jest.advanceTimersByTime(PLAYER_LOAD_TIMEOUT_MS);
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it("コントロールセンターなどで一時的に操作できないだけなら、数え直さずに続ける", () => {
    const { onTimeout } = renderTimeout();
    jest.advanceTimersByTime(PLAYER_LOAD_TIMEOUT_MS - 1);

    changeAppState("inactive");
    changeAppState("active");
    jest.advanceTimersByTime(1);

    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it("読み込み中に一時的に操作できなくなっても、その後に読み込みが終われば知らせずタイマーも残さない", () => {
    const { onTimeout, rerender } = renderTimeout();
    jest.advanceTimersByTime(3_000);

    changeAppState("inactive");
    changeAppState("active");
    rerender({ isLoading: false });
    jest.advanceTimersByTime(PLAYER_LOAD_TIMEOUT_MS * 2);

    expect(onTimeout).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });
});

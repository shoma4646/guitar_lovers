import { act, renderHook } from "@testing-library/react-native";
import { useInactivityTimeout } from "../useInactivityTimeout";

const TIMEOUT_MS = 1000;

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

function renderInactivity(enabled = true) {
  return renderHook(({ enabled: on }: { enabled: boolean }) => useInactivityTimeout(TIMEOUT_MS, on), {
    initialProps: { enabled },
  });
}

function advance(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

describe("useInactivityTimeout", () => {
  it("有効になってからtimeoutMs経つと無操作になる", () => {
    const { result } = renderInactivity();

    advance(TIMEOUT_MS - 1);
    expect(result.current.isInactive).toBe(false);

    advance(1);
    expect(result.current.isInactive).toBe(true);
  });

  it("操作があるとそこから数え直し、無操作の状態からも戻る", () => {
    const { result } = renderInactivity();

    advance(TIMEOUT_MS - 1);
    act(() => result.current.markActivity());
    advance(TIMEOUT_MS - 1);
    expect(result.current.isInactive).toBe(false);

    advance(1);
    expect(result.current.isInactive).toBe(true);

    act(() => result.current.markActivity());
    expect(result.current.isInactive).toBe(false);

    advance(TIMEOUT_MS);
    expect(result.current.isInactive).toBe(true);
  });

  it("無効の間は無操作にならず、有効になった時点から数え直す", () => {
    const { result, rerender } = renderInactivity();
    advance(TIMEOUT_MS);
    expect(result.current.isInactive).toBe(true);

    rerender({ enabled: false });
    expect(result.current.isInactive).toBe(false);
    advance(TIMEOUT_MS * 3);
    expect(result.current.isInactive).toBe(false);

    rerender({ enabled: true });
    expect(result.current.isInactive).toBe(false);
    advance(TIMEOUT_MS - 1);
    expect(result.current.isInactive).toBe(false);
    advance(1);
    expect(result.current.isInactive).toBe(true);
  });

  it("無操作でない間の操作では再レンダリングしない", () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useInactivityTimeout(TIMEOUT_MS, true);
    });
    const before = renders;

    act(() => {
      for (let i = 0; i < 50; i += 1) result.current.markActivity();
    });

    expect(renders).toBe(before);
  });
});

import { act, renderHook } from "@testing-library/react-native";
import { practiceTimerSeconds, usePracticeStore } from "@/stores/practice";
import { usePracticeTimerSeconds } from "../usePracticeTimerSeconds";

const NOW = new Date("2026-03-10T08:00:00Z").getTime();
const initialState = usePracticeStore.getState();

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  usePracticeStore.setState(initialState, true);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("usePracticeTimerSeconds", () => {
  it("一時停止を挟んでも表示秒は単調に増え、停止直後はストアの経過秒と一致する", () => {
    const { result } = renderHook(() => usePracticeTimerSeconds());
    const shown: number[] = [result.current.seconds];

    for (let i = 0; i < 10; i++) {
      act(() => {
        usePracticeStore.getState().startPracticeTimer();
      });
      expect(result.current.isRunning).toBe(true);
      shown.push(result.current.seconds);

      for (const ms of [1_000, 900]) {
        act(() => {
          jest.advanceTimersByTime(ms);
        });
        shown.push(result.current.seconds);
      }

      act(() => {
        usePracticeStore.getState().stopPracticeTimer();
      });
      expect(result.current.isRunning).toBe(false);
      expect(result.current.seconds).toBe(practiceTimerSeconds(usePracticeStore.getState(), Date.now()));
      shown.push(result.current.seconds);

      act(() => {
        jest.advanceTimersByTime(3_000);
      });
      shown.push(result.current.seconds);
    }

    expect(result.current.seconds).toBe(19);
    for (let i = 1; i < shown.length; i++) {
      expect(shown[i]).toBeGreaterThanOrEqual(shown[i - 1]);
    }
  });

  it("計測中は前回までの合計に今の区間を足した秒を1秒ごとに進める", () => {
    usePracticeStore.setState({ elapsedMs: 1_500, practiceStartTime: NOW - 600 });
    const { result } = renderHook(() => usePracticeTimerSeconds());
    expect(result.current.seconds).toBe(2);

    act(() => {
      jest.advanceTimersByTime(1_000);
    });

    expect(result.current.seconds).toBe(3);
  });
});

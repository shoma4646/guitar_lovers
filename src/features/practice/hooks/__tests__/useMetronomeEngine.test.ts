import { act, renderHook } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { AudioContext } from "react-native-audio-api";
import { scheduleClick } from "@/features/practice/lib/metronomeClick";
import { usePracticeStore } from "@/stores/practice";
import { useMetronomeBeatStore } from "@/stores/metronomeBeat";
import { useMetronomeEngine } from "../useMetronomeEngine";

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: "light" },
}));
jest.mock("react-native-audio-api", () => ({
  AudioManager: { setAudioSessionOptions: jest.fn() },
  AudioContext: jest.fn().mockImplementation(() => ({
    get currentTime() {
      return Date.now() / 1000;
    },
    close: jest.fn(async () => {}),
  })),
}));
jest.mock("@/features/practice/lib/metronomeClick", () => ({ scheduleClick: jest.fn() }));
jest.mock("../useStopMetronomeOnBlur", () => ({ useStopMetronomeOnBlur: () => {} }));

beforeEach(() => {
  jest.useFakeTimers({ now: 0 });
  (Haptics.impactAsync as jest.Mock).mockReset().mockImplementation(async () => {});
  (scheduleClick as jest.Mock).mockClear();
  (AudioContext as unknown as jest.Mock).mockClear();
  useMetronomeBeatStore.setState({ activeBeat: 0 });
  act(() => {
    usePracticeStore.getState().setMetronomeBpm(120);
    usePracticeStore.getState().setMetronomeEnabled(false);
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("useMetronomeEngine", () => {
  it("拍が進んでもフックを呼んだコンポーネントは描き直されず、拍のストアと触覚フィードバックだけが毎拍動く", () => {
    let renders = 0;
    renderHook(() => {
      renders += 1;
      return useMetronomeEngine();
    });
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));
    const rendersAfterEnable = renders;

    const seenBeats: number[] = [];
    const unsubscribe = useMetronomeBeatStore.subscribe((s) => seenBeats.push(s.activeBeat));
    act(() => {
      jest.advanceTimersByTime(2_000);
    });
    unsubscribe();

    expect(renders).toBe(rendersAfterEnable);
    // 120BPMで2秒 = 4拍（最初の拍は開始から0.05秒後）
    expect(seenBeats).toEqual([0, 1, 2, 3]);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(4);
  });

  it("OFFにすると拍の表示は先頭に戻る", () => {
    renderHook(() => useMetronomeEngine());
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));
    act(() => {
      jest.advanceTimersByTime(1_200);
    });
    expect(useMetronomeBeatStore.getState().activeBeat).toBe(2);

    act(() => usePracticeStore.getState().setMetronomeEnabled(false));
    expect(useMetronomeBeatStore.getState().activeBeat).toBe(0);
  });

  it("鳴っている間にBPMを変えると、次の拍から新しい間隔で鳴る", () => {
    renderHook(() => useMetronomeEngine());
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));
    act(() => {
      jest.advanceTimersByTime(1_000);
    });
    const beatsBefore = scheduledBeatTimes().length;

    act(() => usePracticeStore.getState().setMetronomeBpm(60));
    act(() => {
      jest.advanceTimersByTime(4_000);
    });

    // 変更前に先読みで予約済みの拍があるため、それ以降の間隔を見る
    const intervals = beatIntervals(scheduledBeatTimes().slice(beatsBefore));
    expect(intervals.length).toBeGreaterThanOrEqual(3);
    intervals.forEach((interval) => expect(interval).toBeCloseTo(1, 5));
  });

  it("鳴っている間にBPMを変えると、触覚フィードバックも新しい間隔で届く", () => {
    const hapticTimes: number[] = [];
    (Haptics.impactAsync as jest.Mock).mockImplementation(async () => {
      hapticTimes.push(Date.now());
    });
    renderHook(() => useMetronomeEngine());
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));
    act(() => {
      jest.advanceTimersByTime(1_000);
    });
    act(() => usePracticeStore.getState().setMetronomeBpm(60));
    hapticTimes.length = 0;
    act(() => {
      jest.advanceTimersByTime(4_000);
    });

    const intervals = beatIntervals(hapticTimes.slice(1));
    expect(intervals.length).toBeGreaterThanOrEqual(2);
    intervals.forEach((interval) => expect(interval).toBeGreaterThanOrEqual(990));
  });

  it("クリック音は呼び出した時点ではなく、拍の時刻（開始0.05秒後から0.5秒ごと）に予約する", () => {
    renderHook(() => useMetronomeEngine());
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));
    act(() => {
      jest.advanceTimersByTime(1_400);
    });

    const times = scheduledBeatTimes();
    expect(times).toHaveLength(4);
    [0.05, 0.55, 1.05, 1.55].forEach((expected, i) => expect(times[i]).toBeCloseTo(expected, 5));
  });

  it("小節の頭（4拍に1回）だけを強拍として予約する", () => {
    renderHook(() => useMetronomeEngine());
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));
    act(() => {
      jest.advanceTimersByTime(4_000);
    });

    const accents = (scheduleClick as jest.Mock).mock.calls.map(([, , isAccent]) => isAccent);
    expect(accents.length).toBeGreaterThanOrEqual(8);
    expect(accents.slice(0, 8)).toEqual([true, false, false, false, true, false, false, false]);
  });

  it("OFFにすると音声の部品（AudioContext）を1回閉じる", () => {
    renderHook(() => useMetronomeEngine());
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));
    const ctx = (AudioContext as unknown as jest.Mock).mock.results[0].value;
    expect(ctx.close).not.toHaveBeenCalled();

    act(() => usePracticeStore.getState().setMetronomeEnabled(false));

    expect(ctx.close).toHaveBeenCalledTimes(1);
  });

  it("OFFにした後は、予約済みだった拍の振動・拍表示が届かない", () => {
    renderHook(() => useMetronomeEngine());
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));
    // 先読みで次の拍（0.55秒）を予約した直後にOFFにする
    act(() => {
      jest.advanceTimersByTime(400);
    });
    const scheduledCount = (scheduleClick as jest.Mock).mock.calls.length;
    const hapticCount = (Haptics.impactAsync as jest.Mock).mock.calls.length;
    expect(scheduledCount).toBeGreaterThan(hapticCount);

    act(() => usePracticeStore.getState().setMetronomeEnabled(false));
    const seenBeats: number[] = [];
    const unsubscribe = useMetronomeBeatStore.subscribe((s) => seenBeats.push(s.activeBeat));
    act(() => {
      jest.advanceTimersByTime(1_000);
    });
    unsubscribe();

    expect(Haptics.impactAsync).toHaveBeenCalledTimes(hapticCount);
    expect(seenBeats).toEqual([]);
    expect(scheduleClick).toHaveBeenCalledTimes(scheduledCount);
  });
});

function scheduledBeatTimes(): number[] {
  return (scheduleClick as jest.Mock).mock.calls.map(([, time]) => time);
}

function beatIntervals(times: number[]): number[] {
  return times.slice(1).map((time, i) => time - times[i]);
}

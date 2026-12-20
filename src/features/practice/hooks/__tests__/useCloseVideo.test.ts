import { act, renderHook } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";
import { scheduleClick } from "@/features/practice/lib/metronomeClick";
import { usePracticeStore } from "@/stores/practice";
import type { PracticePhrase } from "@/shared/types/models";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";
import { useMetronomeEngine } from "../useMetronomeEngine";
import { useCloseVideo } from "../useCloseVideo";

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
    resume: jest.fn(async () => {}),
    suspend: jest.fn(async () => {}),
    close: jest.fn(async () => {}),
  })),
}));
jest.mock("@/features/practice/lib/metronomeClick", () => ({
  scheduleClick: jest.fn((_ctx: unknown, time: number) => ({ endTime: time + 0.03, cancel: jest.fn() })),
}));
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: [] }),
}));

const PHRASE: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "テスト動画",
  name: "イントロ",
  startSec: 10,
  endSec: 20,
  currentBpm: 80,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

const initialState = usePracticeStore.getState();
let alertSpy: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers({ now: 1_000_000 });
  usePracticeStore.setState(initialState, true);
  (scheduleClick as jest.Mock).mockClear();
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function renderEngineWithClose() {
  return renderHook(() => {
    useMetronomeEngine();
    return useCloseVideo();
  });
}

async function playMetronomeAt85() {
  await act(async () => {
    usePracticeStore.getState().setMetronomeBpm(85);
    usePracticeStore.getState().setMetronomeEnabled(true);
  });
  act(() => jest.advanceTimersByTime(2000));
  expect(scheduleClick).toHaveBeenCalled();
}

function clicksDuring10Seconds(): number {
  (scheduleClick as jest.Mock).mockClear();
  act(() => jest.advanceTimersByTime(10_000));
  return (scheduleClick as jest.Mock).mock.calls.length;
}

function pressAlertButton(text: string) {
  const buttons = alertSpy.mock.calls.at(-1)?.[2] as AlertButton[] | undefined;
  const button = buttons?.find((b) => b.text === text);
  if (!button) throw new Error(`確認に「${text}」がありません`);
  act(() => button.onPress?.());
}

describe("useCloseVideo: 動画を閉じたときのメトロノーム", () => {
  it("動画を閉じるとメトロノームをOFFにし、その後クリックを予約しない", async () => {
    act(() => usePracticeStore.getState().loadVideo(PHRASE.videoId, PHRASE.videoTitle));
    const { result } = renderEngineWithClose();
    await playMetronomeAt85();

    act(() => result.current());

    expect(usePracticeStore.getState().loadedVideoId).toBeNull();
    expect(usePracticeStore.getState().metronomeEnabled).toBe(false);
    expect(clicksDuring10Seconds()).toBe(0);
  });

  it("未記録の回数の確認でキャンセルすると、動画もメトロノームもそのまま鳴り続ける", async () => {
    act(() => {
      usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(85));
      usePracticeStore.getState().incrementCompletedReps();
    });
    const { result } = renderEngineWithClose();
    await playMetronomeAt85();

    act(() => result.current());
    pressAlertButton("キャンセル");

    expect(usePracticeStore.getState().loadedVideoId).toBe(PHRASE.videoId);
    expect(usePracticeStore.getState().metronomeEnabled).toBe(true);
    expect(clicksDuring10Seconds()).toBeGreaterThan(0);

    pressAlertButton("切り替える");
    expect(usePracticeStore.getState().metronomeEnabled).toBe(false);
    expect(clicksDuring10Seconds()).toBe(0);
  });
});

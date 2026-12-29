import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { usePracticeStore } from "@/stores/practice";
import type { PracticePhrase } from "@/shared/types/models";
import { PracticeTab } from "../PracticeTab";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";

const PHRASE: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "テスト動画",
  name: "イントロ",
  startSec: 10,
  endSec: 20,
  initialBpm: 80,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    useRouter: () => ({ push: jest.fn() }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined),
}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("@/features/practice/api/useSavePracticePhrase", () => ({
  useSavePracticePhrase: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/features/practice/api/useRecordPhraseResult", () => ({
  useRecordPhraseResult: () => ({ mutateAsync: jest.fn(async () => {}) }),
}));
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => ({ data: [] }),
}));
const mockPhrases: PracticePhrase[] = [PHRASE];
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: mockPhrases }),
}));
jest.mock("@/features/practice/api/usePracticeSettings", () => ({
  usePracticeSettings: () => ({ settings: { loopGapSec: 0, countsLoops: true }, updateSettings: jest.fn() }),
}));
jest.mock("@/features/practice/api/useVideoPresets", () => ({
  useVideoPresets: () => ({ data: [] }),
}));
jest.mock("@/features/reminder/hooks/useReminderPermissionPrompt", () => ({
  useReminderPermissionPrompt: () => jest.fn(),
}));
jest.mock("@/features/practice/hooks/usePhraseLongPressActions", () => ({
  usePhraseLongPressActions: () => jest.fn(),
}));
jest.mock("@/features/practice/hooks/useSaveTimerSession", () => ({
  useSaveTimerSession: () => ({ saveTimerSession: jest.fn(), isSaving: false }),
}));
jest.mock("@/features/practice/hooks/useCloseVideo", () => ({ useCloseVideo: () => jest.fn() }));
jest.mock("@/features/practice/hooks/usePausePlayerOnBlur", () => ({ usePausePlayerOnBlur: () => () => false }));
jest.mock("@/features/practice/hooks/useMetronomeSettings", () => {
  const { usePracticeStore: store } = jest.requireActual<typeof import("@/stores/practice")>("@/stores/practice");
  return {
    useMetronomeSettings: () => ({
      bpm: store((s) => s.metronomeBpm),
      enabled: store((s) => s.metronomeEnabled),
     
      beatsPerBar: 4,
    }),
  };
});
const mockPlayer = {
  onPlayerReady: null as ((duration: number) => void) | null,
  onTimeUpdate: null as ((time: number) => void) | null,
};
jest.mock("../VideoPlayerCard", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    VideoPlayerCard: React.forwardRef(function MockPlayer(
      props: { onPlayerReady: (duration: number) => void; onTimeUpdate: (time: number) => void },
      ref: React.Ref<unknown>,
    ) {
      React.useImperativeHandle(ref, () => ({ postMessage: () => {} }));
      mockPlayer.onPlayerReady = props.onPlayerReady;
      mockPlayer.onTimeUpdate = props.onTimeUpdate;
      return null;
    }),
  };
});
jest.mock("../PracticeControlPanel", () => ({ PracticeControlPanel: () => null }));
jest.mock("../PracticeSessionBar", () => ({ PracticeSessionBar: () => null }));
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));

const activate = activateKeepAwakeAsync as jest.Mock;
const deactivate = deactivateKeepAwake as jest.Mock;
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const initialState = usePracticeStore.getState();

beforeEach(() => {
  jest.useFakeTimers();
  usePracticeStore.setState(initialState, true);
  mockPlayer.onPlayerReady = null;
  mockPlayer.onTimeUpdate = null;
  activate.mockClear();
  deactivate.mockClear();
});

afterEach(() => {
  jest.useRealTimers();
});

function startPractice() {
  act(() => {
    usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(85));
  });
  render(<PracticeTab onOpenAddVideo={jest.fn()} />);
  act(() => {
    mockPlayer.onPlayerReady?.(200);
  });
  expect(activate).toHaveBeenCalledWith("practice");
  activate.mockClear();
}

function advance(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

describe("PracticeTab の画面ロック抑止（フレーズ練習中の無操作）", () => {
  it("停止中に無操作が5分続くと抑止を外し、タップすると再び抑止する", () => {
    startPractice();

    advance(FIVE_MINUTES_MS - 1000);
    expect(deactivate).not.toHaveBeenCalled();

    advance(1000);
    expect(deactivate).toHaveBeenCalledWith("practice");
    expect(activate).not.toHaveBeenCalled();

    act(() => {
      fireEvent(screen.getByTestId("practice-video-header"), "touchStart");
    });
    expect(activate).toHaveBeenCalledWith("practice");
  });

  it("途中でタップすると、そこから5分経つまで抑止を外さない", () => {
    startPractice();

    advance(4 * 60 * 1000);
    act(() => {
      fireEvent(screen.getByTestId("practice-video-header"), "touchStart");
    });
    advance(4 * 60 * 1000);
    expect(deactivate).not.toHaveBeenCalled();

    advance(60 * 1000);
    expect(deactivate).toHaveBeenCalledWith("practice");
  });

  it("再生中（再生位置が届き続けている間）は、無操作が5分を超えても抑止を外さない", () => {
    startPractice();

    for (let elapsed = 0; elapsed < 2 * FIVE_MINUTES_MS; elapsed += 200) {
      mockPlayer.onTimeUpdate?.(elapsed / 1000);
      jest.advanceTimersByTime(200);
    }
    act(() => {});
    expect(deactivate).not.toHaveBeenCalled();

    advance(FIVE_MINUTES_MS);
    expect(deactivate).toHaveBeenCalledWith("practice");
  });

  it("メトロノームONなら、無操作が5分を超えても抑止を外さない", () => {
    act(() => {
      usePracticeStore.getState().setMetronomeEnabled(true);
    });
    startPractice();

    advance(2 * FIVE_MINUTES_MS);
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("無操作で抑止を外しても、練習中の状態は残る", () => {
    startPractice();

    advance(FIVE_MINUTES_MS);

    expect(deactivate).toHaveBeenCalledWith("practice");
    expect(usePracticeStore.getState().activePhrasePractice?.phrase.id).toBe("p1");
  });
});

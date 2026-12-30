import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Alert } from "react-native";
import { usePracticeStore } from "@/stores/practice";
import type { PracticePhrase, VideoPreset } from "@/shared/types/models";
import { PracticeTab } from "../PracticeTab";

const PRESET: VideoPreset = { id: "preset-1", videoId: "abc123def45", title: "見本", category: "chord" };
const PRESET_WITH_LOOP: VideoPreset = { ...PRESET, loop: { startSec: 12, endSec: 18, bpm: 72 } };
const PHRASE: PracticePhrase = {
  id: "p1",
  videoId: "zyx987wvu65",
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
const GUIDE = "この区間をフレーズとして保存すると、明日はワンタップでここから始まります";

let mockPhrases: PracticePhrase[] = [];
let mockPresets: VideoPreset[] = [];
let mockFitsOneScreen = false;

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => {} }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("@/features/practice/api/useSavePracticePhrase", () => ({
  useSavePracticePhrase: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/features/practice/api/useRecordPhraseResult", () => ({
  useRecordPhraseResult: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => ({ data: [] }),
}));
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: mockPhrases }),
}));
jest.mock("@/features/practice/api/usePracticeSettings", () => ({
  usePracticeSettings: () => ({ settings: { loopGapSec: 0, countsLoops: true }, updateSettings: jest.fn() }),
}));
jest.mock("@/features/practice/api/useVideoPresets", () => ({
  useVideoPresets: () => ({ data: mockPresets }),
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
jest.mock("@/features/practice/hooks/usePausePlayerOnBlur", () => ({ usePausePlayerOnBlur: () => () => false }));
jest.mock("@/features/practice/hooks/useMetronomeSettings", () => ({
  useMetronomeSettings: () => ({ bpm: 85, enabled: false, beatsPerBar: 4 }),
}));
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({ useKeepAwakeWhileFocused: () => {} }));
jest.mock("../VideoPlayerCard", () => ({ VideoPlayerCard: () => null }));
jest.mock("../PracticeSeekBar", () => ({ PracticeSeekBar: () => null }));
jest.mock("../MetronomeControls", () => ({ MetronomeControls: () => null }));

jest.mock("@/shared/hooks/useFitsOneScreen", () => ({ useFitsOneScreen: () => mockFitsOneScreen }));
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));

const initialState = usePracticeStore.getState();
let announceSpy: jest.SpyInstance;
let alertSpy: jest.SpyInstance;

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  jest.clearAllMocks();
  mockPhrases = [];
  mockPresets = [PRESET_WITH_LOOP];
  mockFitsOneScreen = false;
  announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

function renderTab() {
  return render(<PracticeTab onOpenAddVideo={jest.fn()} />);
}
function trySample() {
  renderTab();
  fireEvent.press(screen.getByRole("button", { name: "サンプル動画で試す" }));
}

describe("「サンプル動画で試す」", () => {
  it("見本の区間があれば、区間とBPMが入った状態で開き、保存の案内を表示と読み上げで出す", () => {
    trySample();

    expect(usePracticeStore.getState()).toMatchObject({
      abLoop: { pointA: 12, pointB: 18, enabled: true },
      videoStartSeconds: 12,
      metronomeBpm: 72,
    });
    expect(screen.getByText(GUIDE)).toBeOnTheScreen();
    expect(announceSpy).toHaveBeenCalledWith(GUIDE);
  });

  it.each([
    ["案内を出している間は、1画面に収まる端末でも下の操作に届くようスクロールできる", PRESET_WITH_LOOP, true],
    ["案内が無ければ、1画面に収まる端末ではスクロールしない", PRESET, false],
  ])("%s", (_name, preset, scrollEnabled) => {
    mockFitsOneScreen = true;
    mockPresets = [preset];
    trySample();

    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(scrollEnabled);
  });

  it("保存したフレーズが全てアーカイブ済みで「はじめに」が出ているときは、案内を表示も読み上げもしない", () => {
    mockPhrases = [{ ...PHRASE, archivedAt: "2026-09-02T00:00:00.000Z" }];
    trySample();

    expect(usePracticeStore.getState().abLoop).toEqual({ pointA: 12, pointB: 18, enabled: true });
    expect(screen.queryByText(GUIDE)).toBeNull();
    expect(announceSpy).not.toHaveBeenCalledWith(GUIDE);
  });

  it("見本の区間が無ければ、区間なしで開き、案内を出さない", () => {
    mockPresets = [PRESET];
    trySample();

    expect(usePracticeStore.getState().loadedVideoId).toBe(PRESET.videoId);
    expect(usePracticeStore.getState().abLoop.enabled).toBe(false);
    expect(screen.queryByText(GUIDE)).toBeNull();
    expect(announceSpy).not.toHaveBeenCalledWith(GUIDE);
  });

  it("フレーズを保存したら案内を消す", () => {
    trySample();
    mockPhrases = [PHRASE];
    screen.rerender(<PracticeTab onOpenAddVideo={jest.fn()} />);

    expect(screen.queryByText(GUIDE)).toBeNull();
  });

  it("区間を解除したら案内を消す", () => {
    trySample();
    fireEvent.press(screen.getByRole("button", { name: "ABループを解除" }));

    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(GUIDE)).toBeNull();
  });

  it("見本のまま閉じるときは確認せず、区間を動かした後は確認する", () => {
    trySample();
    fireEvent.press(screen.getByRole("button", { name: "今日の練習へ戻る" }));
    expect(alertSpy).not.toHaveBeenCalled();
    expect(usePracticeStore.getState().loadedVideoId).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "サンプル動画で試す" }));
    act(() => usePracticeStore.getState().setABLoop({ pointB: 19 }));
    fireEvent.press(screen.getByRole("button", { name: "今日の練習へ戻る" }));
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(usePracticeStore.getState().loadedVideoId).toBe(PRESET.videoId);
  });
});

it("メニュー集から見本を開いたときは、保存の案内を出さない", () => {
  act(() => usePracticeStore.getState().loadPreset(PRESET_WITH_LOOP));
  renderTab();

  expect(screen.queryByText(GUIDE)).toBeNull();
});

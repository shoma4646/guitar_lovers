import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Alert } from "react-native";
import { usePracticeStore } from "@/stores/practice";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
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
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => {} }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("@/features/practice/api/useSavePracticePhrase", () => ({
  useSavePracticePhrase: () => ({ mutateAsync: jest.fn() }),
}));
const mockRecordResult = jest.fn(async () => {});
jest.mock("@/features/practice/api/useRecordPhraseResult", () => ({
  useRecordPhraseResult: () => ({ mutateAsync: mockRecordResult }),
}));
jest.mock("@/features/practice/api/useUndoPhraseResult", () => ({
  useUndoPhraseResult: () => ({ mutateAsync: jest.fn(async () => null) }),
}));
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => ({ data: [] }),
}));
let mockPhrases: PracticePhrase[] = [PHRASE];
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
jest.mock("@/features/practice/hooks/useMetronomeSettings", () => ({
  useMetronomeSettings: () => ({ bpm: 85, enabled: false, beatsPerBar: 4 }),
}));
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({ useKeepAwakeWhileFocused: () => {} }));
jest.mock("../VideoPlayerCard", () => ({ VideoPlayerCard: () => null }));
jest.mock("../PracticeControlPanel", () => ({ PracticeControlPanel: () => null }));
const mockSessionBar: { onFinish: (() => void) | null } = { onFinish: null };
jest.mock("../PracticeSessionBar", () => ({
  PracticeSessionBar: (props: { onFinish: () => void }) => {
    mockSessionBar.onFinish = props.onFinish;
    return null;
  },
}));
type ResultSheetProps = {
  visible: boolean;
  hasNextPhrase: boolean;
  phraseElapsedSeconds: number | null;
  onSubmit: (input: { result: "ok" | "partial" | "ng" }, action: "next" | "finish") => Promise<void>;
};
const mockResultSheet: { props: ResultSheetProps | null } = { props: null };
jest.mock("../PhraseResultSheet", () => ({
  PhraseResultSheet: (props: ResultSheetProps) => {
    mockResultSheet.props = props;
    return null;
  },
}));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));
jest.mock("../TodayPickCard", () => ({
  TodayPickCard: () => {
    const { Text: MockText } = jest.requireActual("react-native");
    return <MockText>今日の1本</MockText>;
  },
}));
jest.mock("../TodayPhraseRows", () => ({ TodayPhraseRows: () => null }));
jest.mock("../AllPhrasesSheet", () => ({ AllPhrasesSheet: () => null }));

const SECOND: PracticePhrase = { ...PHRASE, id: "p2", name: "Aメロ" };

const initialState = usePracticeStore.getState();
let alertSpy: jest.SpyInstance;
let announceSpy: jest.SpyInstance;

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  mockResultSheet.props = null;
  mockSessionBar.onFinish = null;
  mockRecordResult.mockReset();
  mockRecordResult.mockImplementation(async () => {});
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
});

afterEach(() => {
  alertSpy.mockRestore();
  announceSpy.mockRestore();
});

function startAndRender() {
  act(() => {
    usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(85));
  });
  render(<PracticeTab onOpenAddVideo={jest.fn()} />);
  act(() => {
    mockSessionBar.onFinish?.();
  });
  const props = mockResultSheet.props;
  if (!props?.visible) throw new Error("結果シートが開いていない");
  return props;
}

describe("PracticeTab の結果の記録に残すもの", () => {
  it.each([
    { label: "シートに出した練習時間と、選んでいる再生速度を残す", elapsedSec: 905, durationSec: 905 },
    { label: "3時間以上なら休んだ時間が混ざっているとみなし、練習時間は出さず残さない", elapsedSec: 3 * 60 * 60, durationSec: null },
  ])("$label", async ({ elapsedSec, durationSec }) => {
    const now = jest.spyOn(Date, "now").mockReturnValue(new Date(2026, 9, 21, 12).getTime());
    act(() => usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(85), 0.75));
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    now.mockReturnValue(new Date(2026, 9, 21, 12).getTime() + elapsedSec * 1000);
    act(() => mockSessionBar.onFinish?.());
    now.mockRestore();

    expect(mockResultSheet.props?.phraseElapsedSeconds).toBe(durationSec);
    await act(async () => {
      await mockResultSheet.props?.onSubmit({ result: "ok" }, "finish");
    });

    const [attempt] = mockRecordResult.mock.calls[0] as unknown as [PhraseAttempt];
    expect(attempt.playbackRate).toBe(0.75);
    expect(attempt.durationSec).toBe(durationSec ?? undefined);
  });
});

describe("PracticeTab の「記録して今日は終わる」の着地", () => {
  it("低い画面でもスクロールせずに「元に戻す」が見えるよう、知らせを今日の1本より先に出す", async () => {
    mockPhrases = [PHRASE, SECOND];
    const props = startAndRender();
    await act(async () => {
      await props.onSubmit({ result: "ok" }, "finish");
    });

    const tree = JSON.stringify(screen.toJSON());
    expect(tree).toContain('"testID":"undo-toast"');
    expect(tree.indexOf('"testID":"undo-toast"')).toBeLessThan(tree.indexOf("今日の1本"));
  });

  it.each([
    { label: "次の1本がある", phrases: [PHRASE, SECOND] },
    { label: "次の1本が無い", phrases: [PHRASE] },
  ])("$label日でも、動画を閉じて今日の練習画面へ戻り、完了を1回読み上げる", async ({ phrases }) => {
    mockPhrases = phrases;
    const props = startAndRender();
    expect(usePracticeStore.getState().abLoop.enabled).toBe(true);

    await act(async () => {
      await props.onSubmit({ result: "ok" }, "finish");
    });

    const state = usePracticeStore.getState();
    expect(state.loadedVideoId).toBeNull();
    expect(state.abLoop.enabled).toBe(false);
    expect(screen.getByText("今日の1本")).toBeTruthy();
    expect(screen.getByTestId("undo-toast")).toBeTruthy();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(announceSpy).toHaveBeenCalledTimes(1);
    expect(announceSpy.mock.calls[0][0]).toContain("記録しました");
  });

  it("完了表示はしばらくすると消える", async () => {
    jest.useFakeTimers();
    try {
      mockPhrases = [PHRASE, SECOND];
      const props = startAndRender();
      await act(async () => {
        await props.onSubmit({ result: "ok" }, "finish");
      });
      expect(screen.getByTestId("undo-toast")).toBeTruthy();

      act(() => {
        jest.advanceTimersByTime(5000);
      });

      expect(screen.queryByTestId("undo-toast")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("記録に失敗したら動画を閉じず、練習状態と結果シートを保つ", async () => {
    mockPhrases = [PHRASE, SECOND];
    mockRecordResult.mockImplementation(async () => {
      throw new Error("保存失敗");
    });
    const props = startAndRender();

    await act(async () => {
      await props.onSubmit({ result: "ok" }, "finish");
    });

    const state = usePracticeStore.getState();
    expect(state.loadedVideoId).toBe(PHRASE.videoId);
    expect(state.activePhrasePractice?.phrase.id).toBe("p1");
    expect(mockResultSheet.props?.visible).toBe(true);
    expect(announceSpy).not.toHaveBeenCalled();
  });
});

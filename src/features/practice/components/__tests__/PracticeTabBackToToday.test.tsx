import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react-native";
import { Alert, BackHandler, Modal, StyleSheet, type AlertButton } from "react-native";
import { SCREEN_HORIZONTAL_PADDING } from "@/shared/constants/layout";
import { usePracticeStore } from "@/stores/practice";
import type { PracticePhrase } from "@/shared/types/models";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";
import { useConfirmPhraseSwitch } from "@/features/practice/hooks/useConfirmPhraseSwitch";
import { PracticeTab } from "../PracticeTab";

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

let mockFocused = true;
const mockFocusListeners = new Set<(focused: boolean) => void>();
jest.mock("expo-router", () => {
  const { useEffect, useState } = jest.requireActual<typeof import("react")>("react");
  return {
    useRouter: () => ({ push: jest.fn() }),
    // フォーカス状態をテストから切り替えられるuseFocusEffectの代用
    useFocusEffect: (effect: () => void | (() => void)) => {
      const [focused, setFocused] = useState(mockFocused);
      useEffect(() => {
        mockFocusListeners.add(setFocused);
        return () => {
          mockFocusListeners.delete(setFocused);
        };
      }, []);
      useEffect(() => (focused ? effect() : undefined), [focused, effect]);
    },
  };
});
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("@/features/practice/api/useSavePracticePhrase", () => ({
  useSavePracticePhrase: () => ({ mutateAsync: jest.fn(async () => {}) }),
}));
jest.mock("@/features/practice/api/useRecordPhraseResult", () => ({
  useRecordPhraseResult: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => ({ data: [] }),
}));
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: [PHRASE] }),
}));
jest.mock("@/features/practice/api/usePracticeSettings", () => ({
  usePracticeSettings: () => ({ settings: { loopGapSec: 0, countsLoops: true }, updateSettings: jest.fn() }),
}));
jest.mock("@/features/practice/api/useVideoPresets", () => ({
  useVideoPresets: () => ({ data: [] }),
}));
jest.mock("@/features/reminder/hooks/useReminderPermissionPrompt", () => ({
  useReminderPermissionPrompt: () => jest.fn(async () => {}),
}));
jest.mock("@/features/practice/hooks/usePhraseLongPressActions", () => ({
  usePhraseLongPressActions: () => jest.fn(),
}));
jest.mock("@/features/practice/hooks/useSaveTimerSession", () => ({
  useSaveTimerSession: () => ({ saveTimerSession: jest.fn(), isSaving: false }),
}));
let mockKeepAwakeActive: boolean | null = null;
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({
  useKeepAwakeWhileFocused: (active: boolean) => {
    mockKeepAwakeActive = active;
  },
}));
jest.mock("../VideoPlayerCard", () => ({ VideoPlayerCard: () => null }));

type SheetMock = { visible: boolean; onClose: () => void };
const mockSheets: { result: SheetMock | null; savePhrase: SheetMock | null } = { result: null, savePhrase: null };
jest.mock("../PhraseResultSheet", () => ({
  PhraseResultSheet: (props: SheetMock) => {
    mockSheets.result = props;
    return null;
  },
}));
jest.mock("../SavePhraseSheet", () => ({
  SavePhraseSheet: (props: SheetMock) => {
    mockSheets.savePhrase = props;
    return null;
  },
}));
const mockOpeners: { savePhrase: (() => void) | null; result: (() => void) | null } = {
  savePhrase: null,
  result: null,
};
jest.mock("../PracticeControlPanel", () => ({
  PracticeControlPanel: ({ onOpenSavePhrase }: { onOpenSavePhrase: () => void }) => {
    mockOpeners.savePhrase = onOpenSavePhrase;
    return null;
  },
}));
jest.mock("../PracticeSessionBar", () => ({
  PracticeSessionBar: ({ onFinish }: { onFinish: () => void }) => {
    mockOpeners.result = onFinish;
    return null;
  },
}));

const BACK_LABEL = "今日の練習へ戻る";
const UNSAVED_TITLE = "保存していない内容が消えます";
const initialState = usePracticeStore.getState();

let alertSpy: jest.SpyInstance;
let backHandlers: (() => boolean | null | undefined)[];

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  mockFocused = true;
  mockFocusListeners.clear();
  mockSheets.result = null;
  mockSheets.savePhrase = null;
  mockOpeners.savePhrase = null;
  mockOpeners.result = null;
  mockKeepAwakeActive = null;
  backHandlers = [];
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, handler) => {
    backHandlers.push(handler);
    return {
      remove: () => {
        backHandlers = backHandlers.filter((h) => h !== handler);
      },
    };
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

/** 実機と同じく後から登録された順に呼ぶ。どれも処理しなければfalse（既定の動き＝アプリを抜ける） */
function pressHardwareBack(): boolean {
  let handled = false;
  act(() => {
    handled = [...backHandlers].reverse().some((handler) => handler() === true);
  });
  return handled;
}

function setFocused(focused: boolean) {
  mockFocused = focused;
  act(() => {
    for (const listener of [...mockFocusListeners]) listener(focused);
  });
}

function pressBackButton() {
  fireEvent.press(screen.getByRole("button", { name: BACK_LABEL }));
}

function loadVideo() {
  act(() => {
    usePracticeStore.getState().loadVideo(PHRASE.videoId, PHRASE.videoTitle);
  });
}

function prepareUnsavedRange() {
  loadVideo();
  act(() => {
    const store = usePracticeStore.getState();
    store.markPlayerReady(300);
    store.setABLoop({ pointA: 83, pointB: 101, enabled: true });
    store.addBookmark({ id: "b1", time: 85, createdAt: "2026-09-01T00:00:00.000Z" });
  });
}

function prepareUnrecordedReps() {
  act(() => {
    const store = usePracticeStore.getState();
    store.startPhrasePractice(PHRASE, todayGoalBpm(85));
    store.incrementCompletedReps();
    store.incrementCompletedReps();
  });
}

function pressAlertButton(text: string) {
  const buttons = alertSpy.mock.calls.at(-1)?.[2] as AlertButton[] | undefined;
  const button = buttons?.find((b) => b.text === text);
  if (!button) throw new Error(`確認に「${text}」がありません`);
  act(() => button.onPress?.());
}

function expectTodayShown() {
  expect(usePracticeStore.getState().loadedVideoId).toBeNull();
  expect(screen.getByTestId("today-pick-card")).toBeTruthy();
}

function renderTab() {
  return render(<PracticeTab onOpenAddVideo={jest.fn()} />);
}

describe.each([
  ["ヘッダーの「今日の練習へ戻る」", pressBackButton],
  ["Android の戻る操作", () => expect(pressHardwareBack()).toBe(true)],
])("PracticeTab: %s", (_name, goBack) => {
  it("失うものが無ければ確認なしで動画を閉じ、今日の1本カードを出す", () => {
    loadVideo();
    renderTab();
    expect(screen.queryByTestId("today-pick-card")).toBeNull();

    goBack();

    expect(alertSpy).not.toHaveBeenCalled();
    expectTodayShown();
  });

  it("未保存の区間・ブックマークがあれば確認し、キャンセルすると何も消えず、「閉じる」を選ぶと閉じる", () => {
    prepareUnsavedRange();
    renderTab();
    const before = usePracticeStore.getState();

    goBack();

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0][0]).toBe(UNSAVED_TITLE);
    pressAlertButton("キャンセル");
    expect(usePracticeStore.getState()).toEqual(before);

    pressAlertButton("閉じる");
    expectTodayShown();
  });

  it("未記録の回数があれば確認し、キャンセルすると練習中の回数が残る", () => {
    prepareUnrecordedReps();
    renderTab();
    const before = usePracticeStore.getState();

    goBack();

    expect(alertSpy).toHaveBeenCalledTimes(1);
    pressAlertButton("キャンセル");
    expect(usePracticeStore.getState()).toEqual(before);
    expect(usePracticeStore.getState().activePhrasePractice?.completedReps).toBe(2);

    pressAlertButton("閉じる");
    expectTodayShown();
  });
});

function closeFromMenuSheet() {
  fireEvent.press(screen.getByRole("button", { name: "メニューを開く" }));
  fireEvent.press(screen.getByRole("button", { name: "動画を閉じる" }));
}

describe.each([
  ["ヘッダーの「今日の練習へ戻る」", pressBackButton],
  ["Android の戻る操作", () => expect(pressHardwareBack()).toBe(true)],
  ["メニューのシートの「動画を閉じる」", closeFromMenuSheet],
])("PracticeTab: メトロノームONで%sを使う", (_name, closeVideo) => {
  function playMetronome() {
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));
    expect(mockKeepAwakeActive).toBe(true);
  }

  it("メトロノームをOFFにし、今日の画面では画面の自動ロックを止めない", () => {
    loadVideo();
    renderTab();
    playMetronome();

    closeVideo();

    expectTodayShown();
    expect(usePracticeStore.getState().metronomeEnabled).toBe(false);
    expect(mockKeepAwakeActive).toBe(false);
  });

  it("未記録の回数の確認でキャンセルするとONのまま、「閉じる」を選ぶとOFFになる", () => {
    prepareUnrecordedReps();
    renderTab();
    playMetronome();

    closeVideo();
    pressAlertButton("キャンセル");

    expect(usePracticeStore.getState().loadedVideoId).toBe(PHRASE.videoId);
    expect(usePracticeStore.getState().metronomeEnabled).toBe(true);
    expect(mockKeepAwakeActive).toBe(true);

    pressAlertButton("閉じる");
    expectTodayShown();
    expect(usePracticeStore.getState().metronomeEnabled).toBe(false);
    expect(mockKeepAwakeActive).toBe(false);
  });
});

describe("PracticeTab: Android の既定の戻る操作を奪わない", () => {
  function expectDefaultBack() {
    const before = usePracticeStore.getState();
    expect(pressHardwareBack()).toBe(false);
    expect(alertSpy).not.toHaveBeenCalled();
    expect(usePracticeStore.getState()).toEqual(before);
  }

  it("動画を読み込む前", () => {
    renderTab();
    expectDefaultBack();
  });

  it("動画を閉じて今日の画面に戻った後", () => {
    loadVideo();
    renderTab();
    expect(pressHardwareBack()).toBe(true);
    expectDefaultBack();
  });

  it("メニューのシートを表示中（閉じた後は動画を閉じる操作に戻る）", () => {
    loadVideo();
    renderTab();
    fireEvent.press(screen.getByRole("button", { name: "メニューを開く" }));
    expectDefaultBack();

    act(() => usePracticeStore.getState().setToolsSheetOpen(false));
    expect(pressHardwareBack()).toBe(true);
    expectTodayShown();
  });

  it("動画追加のシートを表示中", () => {
    loadVideo();
    renderTab();
    act(() => usePracticeStore.getState().setAddVideoSheetOpen(true));
    expectDefaultBack();
  });

  it("フレーズ保存のシートを表示中", () => {
    loadVideo();
    renderTab();
    act(() => mockOpeners.savePhrase?.());
    expect(mockSheets.savePhrase?.visible).toBe(true);
    expectDefaultBack();
  });

  it("結果記録のシートを表示中", () => {
    act(() => usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(85)));
    renderTab();
    act(() => mockOpeners.result?.());
    expect(mockSheets.result?.visible).toBe(true);
    expectDefaultBack();
  });

  it("別のタブや設定を表示中（練習タブに戻ると動画を閉じる操作に戻る）", () => {
    loadVideo();
    renderTab();
    setFocused(false);
    expectDefaultBack();

    setFocused(true);
    expect(pressHardwareBack()).toBe(true);
    expectTodayShown();
  });

  it("画面が外れた後", () => {
    loadVideo();
    const { unmount } = renderTab();
    unmount();
    expectDefaultBack();
  });
});

describe("PracticeTab: 動画ヘッダーの並び", () => {
  it("左端に「今日の練習へ戻る」、その右に≡を置く", () => {
    loadVideo();
    renderTab();

    const header = within(screen.getByTestId("practice-video-header"));
    const labels = header.getAllByRole("button").map((b) => b.props.accessibilityLabel);
    expect(labels.slice(0, 2)).toEqual([BACK_LABEL, "メニューを開く"]);
  });

  it("幅320でも44ptのボタン3つと余白が題名を除いて収まり、題名は残りの幅で1行に省略する", () => {
    loadVideo();
    renderTab();

    const headerView = screen.getByTestId("practice-video-header");
    const header = StyleSheet.flatten(headerView.props.style);
    const buttons = within(headerView).getAllByRole("button").map((b) => StyleSheet.flatten(b.props.style));
    const title = screen.getByText(PHRASE.videoTitle ?? "");
    const titleBox = StyleSheet.flatten(title.parent?.parent?.props.style);

    expect(header.flexDirection).toBe("row");
    expect(buttons).toHaveLength(3);
    expect(within(headerView).queryByLabelText("チューナーを開く")).toBeNull();
    for (const button of buttons) {
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.flexShrink ?? 0).toBe(0);
      expect([button.position, button.margin, button.marginLeft, button.marginRight]).toEqual(Array(4).fill(undefined));
    }
    expect(title.props.numberOfLines).toBe(1);
    expect(titleBox.flex).toBe(1);

    const childCount = buttons.length + 1;
    const fixedWidth = buttons.reduce((sum, b) => sum + Number(b.width), 0) + Number(header.gap) * (childCount - 1);
    // 15ptの題名が11文字以上（半角の幅を約8.5ptとみなす）入る幅を残す
    expect(320 - SCREEN_HORIZONTAL_PADDING * 2 - fixedWidth).toBeGreaterThan(8.5 * 11);
  });
});

function alertButtonTexts(): (string | undefined)[] {
  const buttons = alertSpy.mock.calls.at(-1)?.[2] as AlertButton[] | undefined;
  return (buttons ?? []).map((b) => b.text);
}

describe.each([
  ["ヘッダーの「今日の練習へ戻る」", pressBackButton],
  ["Android の戻る操作", () => expect(pressHardwareBack()).toBe(true)],
])("PracticeTab: 未記録の回数があるときに%sを使う", (_name, closeVideo) => {
  it("確認に「記録する」「キャンセル」「閉じる」が出て、「記録する」で動画を閉じずに記録シートを開き、メトロノームを止める", () => {
    prepareUnrecordedReps();
    renderTab();
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));

    closeVideo();

    expect(alertSpy.mock.calls.at(-1)?.[0]).toBe("練習中の記録が消えます");
    expect(alertSpy.mock.calls.at(-1)?.[1]).toBe("「イントロ」を2回弾いた記録はまだ保存されていません。閉じると失われます。");
    expect([...alertButtonTexts()].sort()).toEqual(["キャンセル", "記録する", "閉じる"].sort());

    pressAlertButton("記録する");

    expect(mockSheets.result?.visible).toBe(true);
    expect(usePracticeStore.getState().loadedVideoId).toBe(PHRASE.videoId);
    expect(usePracticeStore.getState().activePhrasePractice?.completedReps).toBe(2);
    expect(usePracticeStore.getState().metronomeEnabled).toBe(false);
    expect(usePracticeStore.getState().resultEntryRequest).toBeNull();
  });

  it("区間・ブックマークだけが未保存（回数0）なら、今と同じ「キャンセル」「閉じる」の2択", () => {
    prepareUnsavedRange();
    renderTab();

    closeVideo();

    expect(alertButtonTexts()).toEqual(["キャンセル", "閉じる"]);
  });
});

describe("PracticeTab: メニューのシートの「動画を閉じる」で「記録する」を選ぶ", () => {
  it("シートを閉じ、閉じ終わってから記録シートを開く（iOSはモーダルを重ねて出せないため）", () => {
    prepareUnrecordedReps();
    renderTab();
    closeFromMenuSheet();
    expect(usePracticeStore.getState().toolsSheetOpen).toBe(true);

    pressAlertButton("記録する");

    expect(usePracticeStore.getState().toolsSheetOpen).toBe(false);
    expect(mockSheets.result?.visible).toBe(false);

    const menuModal = screen.UNSAFE_getAllByType(Modal).find((m) => m.props.onDismiss);
    if (!menuModal) throw new Error("メニューのシートに閉じ終わりの通知が無い");
    act(() => menuModal.props.onDismiss());

    expect(mockSheets.result?.visible).toBe(true);
    expect(usePracticeStore.getState().loadedVideoId).toBe(PHRASE.videoId);
  });
});

describe("PracticeTab: 未記録の回数があるときに別のフレーズを選ぶ", () => {
  it("破壊的ボタンは「切り替える」のままで、「記録する」も出る", () => {
    const second: PracticePhrase = { ...PHRASE, id: "p2", name: "Aメロ", startSec: 30, endSec: 40 };
    prepareUnrecordedReps();

    const { result } = renderHook(() => useConfirmPhraseSwitch());
    act(() => result.current(() => usePracticeStore.getState().startPhrasePractice(second, todayGoalBpm(85))));

    expect([...alertButtonTexts()].sort()).toEqual(["キャンセル", "切り替える", "記録する"].sort());
    expect(alertSpy.mock.calls.at(-1)?.[1]).toBe("「イントロ」を2回弾いた記録はまだ保存されていません。切り替えると失われます。");
  });
});

import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo, Alert, type AlertButton } from "react-native";
import { usePracticeStore } from "@/stores/practice";
import type { PracticeSession } from "@/shared/types/models";
import { PracticeTab } from "../PracticeTab";

const VIDEO_ID = "abc123def45";

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => {} }));
let mockUuidCounter = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `uuid-${++mockUuidCounter}` }));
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
  usePracticePhrases: () => ({ data: [] }),
}));
jest.mock("@/features/practice/api/usePracticeSettings", () => ({
  usePracticeSettings: () => ({ settings: { loopGapSec: 0, countsLoops: true }, updateSettings: jest.fn() }),
}));
jest.mock("@/features/practice/api/useVideoPresets", () => ({
  useVideoPresets: () => ({ data: [] }),
}));
const mockSaveSession = jest.fn(async (_session: PracticeSession) => {});
jest.mock("@/features/progress/api/useSavePracticeSession", () => ({
  useSavePracticeSession: () => ({ mutateAsync: mockSaveSession }),
}));
jest.mock("@/features/reminder/hooks/useReminderPermissionPrompt", () => ({
  useReminderPermissionPrompt: () => jest.fn(async () => {}),
}));
jest.mock("@/features/practice/hooks/usePhraseLongPressActions", () => ({
  usePhraseLongPressActions: () => jest.fn(),
}));
jest.mock("@/features/practice/hooks/usePausePlayerOnBlur", () => ({ usePausePlayerOnBlur: () => () => false }));
jest.mock("@/features/practice/hooks/useMetronomeSettings", () => ({
  useMetronomeSettings: () => ({ bpm: 85, enabled: false, beatsPerBar: 4 }),
}));
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({ useKeepAwakeWhileFocused: () => {} }));
let mockOnTimeUpdate: ((time: number) => void) | null = null;
const mockPostMessage = jest.fn();
jest.mock("../VideoPlayerCard", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    VideoPlayerCard: React.forwardRef(function MockPlayer(
      { onTimeUpdate }: { onTimeUpdate: (time: number) => void },
      ref: React.Ref<unknown>,
    ) {
      mockOnTimeUpdate = onTimeUpdate;
      React.useImperativeHandle(ref, () => ({ postMessage: mockPostMessage }));
      return null;
    }),
  };
});
jest.mock("../PracticeControlPanel", () => ({ PracticeControlPanel: () => null }));
jest.mock("../PracticeSessionBar", () => ({ PracticeSessionBar: () => null }));
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));

const initialState = usePracticeStore.getState();

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers();
  usePracticeStore.setState(initialState, true);
  mockSaveSession.mockClear();
  mockPostMessage.mockClear();
  mockOnTimeUpdate = null;
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

afterEach(() => {
  alertSpy.mockRestore();
  jest.useRealTimers();
});

function renderWithVideoAndOpenMenu() {
  act(() => {
    usePracticeStore.getState().loadVideo(VIDEO_ID, "テスト動画");
  });
  render(<PracticeTab onOpenAddVideo={jest.fn()} />);
  fireEvent.press(screen.getByRole("button", { name: "メニューを開く" }));
}

function advanceSeconds(seconds: number) {
  act(() => {
    jest.advanceTimersByTime(seconds * 1000);
  });
}

/** ヘッダーと☰シートの両方に出る練習タイマーの表示 */
function expectTimerDisplay(text: string) {
  expect(screen.getAllByText(text)).toHaveLength(2);
}

function alertButtons(title: string): AlertButton[] {
  const call = alertSpy.mock.calls.find(([t]) => t === title);
  if (!call) throw new Error(`「${title}」のダイアログが出ていません`);
  return call[2] as AlertButton[];
}

describe("PracticeTab: ヘッダーの練習タイマーの読み上げ", () => {
  it("経過時間に「練習タイマー」を付け、時刻と読まれないよう「分秒」で読み上げる", () => {
    renderWithVideoAndOpenMenu();

    fireEvent.press(screen.getByRole("button", { name: "タイマーを計測開始" }));
    advanceSeconds(192);

    const headerTimer = within(screen.getByTestId("practice-video-header")).getByText("03:12");
    expect(headerTimer.props.accessibilityLabel).toBe("練習タイマー 3分12秒");
    expect(headerTimer.props.accessibilityLabel).not.toContain(":");
  });
});

describe("PracticeTab: 練習タイマーの一時停止・再開・記録", () => {
  it("一時停止で表示が止まり、再開すると続きから数え、記録すると合計秒が保存されて0に戻る", async () => {
    renderWithVideoAndOpenMenu();

    fireEvent.press(screen.getByRole("button", { name: "タイマーを計測開始" }));
    advanceSeconds(10);
    fireEvent.press(screen.getByRole("button", { name: "タイマーを一時停止" }));
    expectTimerDisplay("00:10");

    advanceSeconds(5);
    expectTimerDisplay("00:10");

    fireEvent.press(screen.getByRole("button", { name: "タイマーを計測開始" }));
    advanceSeconds(5);
    expectTimerDisplay("00:15");

    fireEvent.press(screen.getByRole("button", { name: "記録" }));
    await act(async () => {
      alertButtons("確認").find((b) => b.text === "記録する")?.onPress?.();
    });

    expect(mockSaveSession).toHaveBeenCalledTimes(1);
    expect(mockSaveSession.mock.calls[0][0]).toMatchObject({ duration: 15, videoId: VIDEO_ID });
    expect(alertSpy).toHaveBeenCalledWith("記録完了", "練習を記録しました");
    expectTimerDisplay("00:00");
    expect(screen.getByRole("button", { name: "タイマーを計測開始" })).toBeTruthy();
  });

  it("記録に成功した後に続けて「記録」を押しても、0秒に戻っていて押せず、同じ時間を保存しない", async () => {
    renderWithVideoAndOpenMenu();
    fireEvent.press(screen.getByRole("button", { name: "タイマーを計測開始" }));
    advanceSeconds(40);
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "記録" }));
    });
    expect(mockSaveSession).toHaveBeenCalledTimes(1);
    expect(mockSaveSession.mock.calls[0][0].duration).toBe(40);

    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "記録" }));
    });

    expect(screen.getByRole("button", { name: "記録" })).toBeDisabled();
    expect(mockSaveSession).toHaveBeenCalledTimes(1);
  });
});

describe("PracticeTab: ブックマーク", () => {
  it("追加すると再生位置（秒未満切り捨て）で連番の名前が付き、押すとその位置へ移動する", () => {
    renderWithVideoAndOpenMenu();

    act(() => mockOnTimeUpdate?.(83.7));
    fireEvent.press(screen.getByRole("button", { name: "ブックマークを追加" }));

    expect(screen.getByRole("button", { name: "ブックマーク 1、1分23秒へ移動" })).toBeTruthy();
    expect(usePracticeStore.getState().bookmarks.map((b) => b.time)).toEqual([83]);

    fireEvent.press(screen.getByRole("button", { name: "ブックマーク 1、1分23秒へ移動" }));

    expect(mockPostMessage).toHaveBeenLastCalledWith(JSON.stringify({ action: "seek", time: 83 }));
  });

  it("前の位置に追加したブックマークは一覧の上に並び、削除すると押した1件だけが消える", () => {
    renderWithVideoAndOpenMenu();

    act(() => mockOnTimeUpdate?.(83.7));
    fireEvent.press(screen.getByRole("button", { name: "ブックマークを追加" }));
    act(() => mockOnTimeUpdate?.(30.2));
    fireEvent.press(screen.getByRole("button", { name: "ブックマークを追加" }));

    const seekLabels = () =>
      screen.getAllByRole("button", { name: /へ移動$/ }).map((el) => el.props.accessibilityLabel as string);
    expect(seekLabels()).toEqual(["ブックマーク 2、30秒へ移動", "ブックマーク 1、1分23秒へ移動"]);

    fireEvent.press(screen.getByRole("button", { name: "ブックマーク 2（30秒）を削除" }));

    expect(seekLabels()).toEqual(["ブックマーク 1、1分23秒へ移動"]);
  });
});

describe("PracticeTab: ブックマークの削除と取り消し", () => {
  let screenReaderSpy: jest.SpyInstance;
  let timeoutSpy: jest.SpyInstance;

  beforeEach(() => {
    screenReaderSpy = jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
    timeoutSpy = jest.spyOn(AccessibilityInfo, "getRecommendedTimeoutMillis").mockImplementation(async (ms) => ms);
  });

  afterEach(() => {
    screenReaderSpy.mockRestore();
    timeoutSpy.mockRestore();
  });

  async function flushPromises() {
    await act(async () => {});
  }

  async function addBookmarkAt(time: number) {
    act(() => mockOnTimeUpdate?.(time));
    fireEvent.press(screen.getByRole("button", { name: "ブックマークを追加" }));
    await flushPromises();
  }

  async function renderWithTwoBookmarks() {
    renderWithVideoAndOpenMenu();
    await flushPromises();
    await addBookmarkAt(83);
    await addBookmarkAt(30);
  }

  const seekLabels = () =>
    screen.getAllByRole("button", { name: /へ移動$/ }).map((el) => el.props.accessibilityLabel as string);

  it("削除ボタンは名前と時刻で区別して読み上げる", async () => {
    await renderWithTwoBookmarks();

    expect(screen.getByRole("button", { name: "ブックマーク 2（30秒）を削除" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ブックマーク 1（1分23秒）を削除" })).toBeTruthy();
  });

  it("削除すると一覧から消えて取り消し表示が出て、知らせを読み上げる", async () => {
    const announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await renderWithTwoBookmarks();

    fireEvent.press(screen.getByRole("button", { name: "ブックマーク 2（30秒）を削除" }));
    await flushPromises();

    expect(seekLabels()).toEqual(["ブックマーク 1、1分23秒へ移動"]);
    expect(screen.getByTestId("undo-toast")).toBeTruthy();
    expect(announceSpy).toHaveBeenCalledWith("ブックマーク 2を削除しました");
    announceSpy.mockRestore();
  });

  it("「元に戻す」で同じ id・位置・名前のまま、位置の順に戻る", async () => {
    await renderWithTwoBookmarks();
    const before = usePracticeStore.getState().bookmarks;

    fireEvent.press(screen.getByRole("button", { name: "ブックマーク 2（30秒）を削除" }));
    await flushPromises();
    fireEvent.press(within(screen.getByTestId("undo-toast")).getByRole("button", { name: "元に戻す" }));
    await flushPromises();

    expect(usePracticeStore.getState().bookmarks).toEqual(before);
    expect(seekLabels()).toEqual(["ブックマーク 2、30秒へ移動", "ブックマーク 1、1分23秒へ移動"]);
    expect(screen.queryByTestId("undo-toast")).toBeNull();
  });

  it("スクリーンリーダー無効なら5秒で取り消し表示が消える", async () => {
    await renderWithTwoBookmarks();

    fireEvent.press(screen.getByRole("button", { name: "ブックマーク 2（30秒）を削除" }));
    await flushPromises();
    act(() => {
      jest.advanceTimersByTime(4999);
    });
    expect(screen.getByTestId("undo-toast")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId("undo-toast")).toBeNull();
  });

  it("OSの推奨時間が5秒より長ければ、その時間まで残す", async () => {
    timeoutSpy.mockResolvedValue(20_000);
    await renderWithTwoBookmarks();

    fireEvent.press(screen.getByRole("button", { name: "ブックマーク 2（30秒）を削除" }));
    await flushPromises();
    act(() => {
      jest.advanceTimersByTime(19_999);
    });
    expect(screen.getByTestId("undo-toast")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId("undo-toast")).toBeNull();
  });

  it("スクリーンリーダー有効なら時間では消えず、シートを閉じると消える", async () => {
    screenReaderSpy.mockResolvedValue(true);
    await renderWithTwoBookmarks();

    fireEvent.press(screen.getByRole("button", { name: "ブックマーク 2（30秒）を削除" }));
    await flushPromises();
    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(screen.getByTestId("undo-toast")).toBeTruthy();

    act(() => usePracticeStore.getState().setToolsSheetOpen(false));
    act(() => usePracticeStore.getState().setToolsSheetOpen(true));
    expect(screen.queryByTestId("undo-toast")).toBeNull();
  });

  it("動画を切り替えると取り消し表示が消え、前の動画のブックマークは戻せない", async () => {
    screenReaderSpy.mockResolvedValue(true);
    await renderWithTwoBookmarks();

    fireEvent.press(screen.getByRole("button", { name: "ブックマーク 2（30秒）を削除" }));
    await flushPromises();
    act(() => usePracticeStore.getState().loadVideo("zzzzzzzzzz9", "別の動画"));

    expect(screen.queryByTestId("undo-toast")).toBeNull();
    expect(usePracticeStore.getState().bookmarks).toEqual([]);
  });

  it("1/2/3を作って1を消してから足すと「ブックマーク 4」になり、名前が重ならない", async () => {
    renderWithVideoAndOpenMenu();
    await flushPromises();
    await addBookmarkAt(10);
    await addBookmarkAt(20);
    await addBookmarkAt(30);

    fireEvent.press(screen.getByRole("button", { name: "ブックマーク 1（10秒）を削除" }));
    await flushPromises();
    await addBookmarkAt(40);

    const labels = usePracticeStore.getState().bookmarks.map((b) => b.label);
    expect(labels).toEqual(["ブックマーク 2", "ブックマーク 3", "ブックマーク 4"]);
  });

  it("取り消し待ちの間に足しても、元に戻した名前と重ならない", async () => {
    renderWithVideoAndOpenMenu();
    await flushPromises();
    await addBookmarkAt(10);
    await addBookmarkAt(20);

    fireEvent.press(screen.getByRole("button", { name: "ブックマーク 2（20秒）を削除" }));
    await flushPromises();
    await addBookmarkAt(30);
    fireEvent.press(within(screen.getByTestId("undo-toast")).getByRole("button", { name: "元に戻す" }));
    await flushPromises();

    const labels = usePracticeStore.getState().bookmarks.map((b) => b.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

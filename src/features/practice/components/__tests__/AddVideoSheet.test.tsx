import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo, Alert, Modal, type AlertButton } from "react-native";
import { usePracticeStore } from "@/stores/practice";
import { describePlayerError } from "@/features/practice/lib/playerError";
import { isInsideVerticalScroll } from "@/shared/testing/sheetScroll";
import type { PracticePhrase, RecentVideo } from "@/shared/types/models";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { AddVideoSheet } from "../AddVideoSheet";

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

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
let mockRecents: RecentVideo[] = [];
jest.mock("@/features/practice/api/useRecentVideos", () => ({
  useRecentVideos: () => ({ data: mockRecents }),
}));
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: [] }),
}));

let mockPasteButtonAvailable = false;
let mockClipboardText = "";
let mockPastePayload: { type: "text"; text: string } | { type: "image"; data: string } = {
  type: "text",
  text: "",
};
jest.mock("expo-clipboard", () => {
  const { Pressable } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    get isPasteButtonAvailable() {
      return mockPasteButtonAvailable;
    },
    getStringAsync: () => Promise.resolve(mockClipboardText),
    ClipboardPasteButton: ({ onPress }: { onPress: (data: typeof mockPastePayload) => void }) => (
      <Pressable testID="clipboard-paste-button" onPress={() => onPress(mockPastePayload)} />
    ),
  };
});

const PASTE_BUTTON_LABEL = "URLを貼り付けて読み込む";

const initialState = usePracticeStore.getState();

describe("AddVideoSheet の動画エラー表示", () => {
  beforeEach(() => {
    usePracticeStore.setState(initialState, true);
  });

  it.each([
    [-1, "動画を読み込めませんでした"],
    [100, "この動画は再生できません"],
    [150, "この動画はアプリ内で再生できません"],
  ])("playerError=%i で開くと、コード別の見出しとdescribePlayerErrorの文言を出す", (code, title) => {
    usePracticeStore.getState().setPlayerError(code);

    render(<AddVideoSheet visible onClose={jest.fn()} />);

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByText(describePlayerError(code))).toBeTruthy();
  });

  it("エラーが無ければ案内を出さない", () => {
    render(<AddVideoSheet visible onClose={jest.fn()} />);

    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("AddVideoSheet のクリップボードからの読み込み", () => {
  const onClose = jest.fn();

  beforeEach(() => {
    usePracticeStore.setState(initialState, true);
    onClose.mockClear();
    mockPasteButtonAvailable = false;
    mockClipboardText = "";
    mockPastePayload = { type: "text", text: "" };
  });

  it("入力欄が空（空白だけを含む）なら「読み込む」は押せず、1文字入れると押せる", () => {
    render(<AddVideoSheet visible onClose={jest.fn()} />);
    const loadButton = () => screen.getByRole("button", { name: "読み込む" });

    expect(loadButton().props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.changeText(screen.getByLabelText("YouTube URL入力"), "  ");
    expect(loadButton().props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.changeText(screen.getByLabelText("YouTube URL入力"), "h");
    expect(loadButton().props.accessibilityState).toMatchObject({ disabled: false });
  });

  it("入力欄に自動でカーソルが入る", () => {
    render(<AddVideoSheet visible onClose={onClose} />);

    expect(screen.getByLabelText("YouTube URL入力").props.autoFocus).toBe(true);
  });

  describe("OS標準の貼り付けボタンが使えない端末", () => {
    it("YouTubeのURLがコピーされていれば、ボタン1回で動画を読み込みシートを閉じる", async () => {
      mockClipboardText = "https://youtu.be/dQw4w9WgXcQ";
      render(<AddVideoSheet visible onClose={onClose} />);

      expect(screen.queryByTestId("clipboard-paste-button")).toBeNull();
      fireEvent.press(screen.getByRole("button", { name: PASTE_BUTTON_LABEL }));

      await waitFor(() => expect(usePracticeStore.getState().loadedVideoId).toBe("dQw4w9WgXcQ"));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["YouTube以外の文字列", "https://example.com/watch?v=dQw4w9WgXcQ"],
    ])("クリップボードが%sならURLエラーを出し、何も読み込まない", async (_label, text) => {
      mockClipboardText = text;
      render(<AddVideoSheet visible onClose={onClose} />);

      fireEvent.press(screen.getByRole("button", { name: PASTE_BUTTON_LABEL }));

      expect(await screen.findByText("YouTubeの動画URLではないようです")).toBeTruthy();
      expect(usePracticeStore.getState().loadedVideoId).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
    });

    it.each([
      ["空", ""],
      ["空白だけ", "   "],
    ])("クリップボードが%sなら、URLのコピー方法を案内し、何も読み込まない", async (_label, text) => {
      mockClipboardText = text;
      render(<AddVideoSheet visible onClose={onClose} />);

      fireEvent.press(screen.getByRole("button", { name: PASTE_BUTTON_LABEL }));

      expect(await screen.findByText("コピーされたURLがありません")).toBeTruthy();
      expect(
        screen.getByText("YouTubeアプリで動画の［共有］→［コピー］を押してから、もう一度お試しください。"),
      ).toBeTruthy();
      expect(screen.queryByText("YouTubeの動画URLではないようです")).toBeNull();
      expect(usePracticeStore.getState().loadedVideoId).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("再生位置付きの共有URLなら、その位置から読み込む", async () => {
      mockClipboardText = "https://youtu.be/dQw4w9WgXcQ?si=abc&t=83";
      render(<AddVideoSheet visible onClose={onClose} />);

      fireEvent.press(screen.getByRole("button", { name: PASTE_BUTTON_LABEL }));

      await waitFor(() => expect(usePracticeStore.getState().videoStartSeconds).toBe(83));
      expect(usePracticeStore.getState().loadedVideoId).toBe("dQw4w9WgXcQ");
    });

    it("貼り付けた文字列を入力欄に入れ、手入力と同じく前後の空白を除いて判定する", async () => {
      mockClipboardText = "  https://www.youtube.com/watch?v=dQw4w9WgXcQ\n";
      render(<AddVideoSheet visible onClose={onClose} />);

      fireEvent.press(screen.getByRole("button", { name: PASTE_BUTTON_LABEL }));

      await waitFor(() => expect(usePracticeStore.getState().loadedVideoId).toBe("dQw4w9WgXcQ"));
      expect(screen.getByLabelText("YouTube URL入力").props.value).toBe(mockClipboardText);
    });
  });

  describe("OS標準の貼り付けボタンが使える端末（iOS 16以上）", () => {
    beforeEach(() => {
      mockPasteButtonAvailable = true;
    });

    it("代わりのボタンを出さず、OS標準の貼り付けボタンから動画を読み込む", () => {
      mockPastePayload = { type: "text", text: "https://youtu.be/dQw4w9WgXcQ" };
      render(<AddVideoSheet visible onClose={onClose} />);

      expect(screen.queryByRole("button", { name: PASTE_BUTTON_LABEL })).toBeNull();
      fireEvent.press(screen.getByTestId("clipboard-paste-button"));

      expect(usePracticeStore.getState().loadedVideoId).toBe("dQw4w9WgXcQ");
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["YouTube以外の文字列", { type: "text" as const, text: "ギターの練習" }],
      ["画像", { type: "image" as const, data: "data:image/png;base64,AAAA" }],
    ])("貼り付けた内容が%sならURLエラーを出し、何も読み込まない", (_label, payload) => {
      mockPastePayload = payload;
      render(<AddVideoSheet visible onClose={onClose} />);

      fireEvent.press(screen.getByTestId("clipboard-paste-button"));

      expect(screen.getByText("YouTubeの動画URLではないようです")).toBeTruthy();
      expect(usePracticeStore.getState().loadedVideoId).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});

describe("AddVideoSheet のエラーの読み上げ", () => {
  const URL_ERROR_SPEECH =
    "YouTubeの動画URLではないようです。youtube.com または youtu.be から始まるURLを貼り付けてください。";
  let announceSpy: jest.SpyInstance;

  beforeEach(() => {
    usePracticeStore.setState(initialState, true);
    mockPasteButtonAvailable = false;
    announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    announceSpy.mockClear();
  });

  afterEach(() => {
    announceSpy.mockRestore();
  });

  it("YouTube以外のURLを読み込もうとすると、URLエラーの案内を1回読み上げる", () => {
    render(<AddVideoSheet visible onClose={jest.fn()} />);

    fireEvent.changeText(screen.getByLabelText("YouTube URL入力"), "https://example.com/");
    fireEvent.press(screen.getByRole("button", { name: "読み込む" }));

    expect(announceSpy).toHaveBeenCalledTimes(1);
    expect(announceSpy).toHaveBeenCalledWith(URL_ERROR_SPEECH);
  });

  it("クリップボードが空なら、コピー方法の案内を1回読み上げる", async () => {
    mockClipboardText = "";
    render(<AddVideoSheet visible onClose={jest.fn()} />);

    fireEvent.press(screen.getByRole("button", { name: PASTE_BUTTON_LABEL }));

    await waitFor(() =>
      expect(announceSpy).toHaveBeenCalledWith(
        "コピーされたURLがありません。YouTubeアプリで動画の［共有］→［コピー］を押してから、もう一度お試しください。",
      ),
    );
    expect(announceSpy).toHaveBeenCalledTimes(1);
  });

  it("URLエラーが出たまま再描画しても、重ねて読み上げない", () => {
    const { rerender } = render(<AddVideoSheet visible onClose={jest.fn()} />);
    fireEvent.changeText(screen.getByLabelText("YouTube URL入力"), "https://example.com/");
    fireEvent.press(screen.getByRole("button", { name: "読み込む" }));

    rerender(<AddVideoSheet visible onClose={jest.fn()} />);

    expect(announceSpy).toHaveBeenCalledTimes(1);
  });

  it("開いた時点でプレイヤーのエラーがあれば、その案内を1回読み上げる", () => {
    usePracticeStore.getState().setPlayerError(150);

    render(<AddVideoSheet visible onClose={jest.fn()} />);

    expect(announceSpy).toHaveBeenCalledTimes(1);
    expect(announceSpy).toHaveBeenCalledWith(
      `この動画はアプリ内で再生できません。${describePlayerError(150)}`,
    );
  });

  it("閉じている間は読み上げず、同じプレイヤーのエラーのまま開き直すと改めて1回読み上げる", () => {
    usePracticeStore.getState().setPlayerError(150);
    const { rerender } = render(<AddVideoSheet visible onClose={jest.fn()} />);

    rerender(<AddVideoSheet visible={false} onClose={jest.fn()} />);
    expect(announceSpy).toHaveBeenCalledTimes(1);

    rerender(<AddVideoSheet visible onClose={jest.fn()} />);
    expect(announceSpy).toHaveBeenCalledTimes(2);
  });

  it("エラーが無ければ読み上げない", () => {
    render(<AddVideoSheet visible onClose={jest.fn()} />);

    expect(announceSpy).not.toHaveBeenCalled();
  });

  it("URLエラーのまま閉じて開き直したとき、前回のエラーを読み上げも表示もしない", () => {
    const { rerender } = render(<AddVideoSheet visible onClose={jest.fn()} />);
    fireEvent.changeText(screen.getByLabelText("YouTube URL入力"), "https://example.com/");
    fireEvent.press(screen.getByRole("button", { name: "読み込む" }));
    rerender(<AddVideoSheet visible={false} onClose={jest.fn()} />);
    announceSpy.mockClear();

    rerender(<AddVideoSheet visible onClose={jest.fn()} />);

    expect(announceSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("AddVideoSheet: 保存していない区間・ブックマークがある動画から別の動画を開く", () => {
  beforeEach(() => {
    usePracticeStore.setState(initialState, true);
    const store = usePracticeStore.getState();
    store.loadVideo("abc123def45", "練習中の動画");
    store.setABLoop({ pointA: 83, pointB: 101, enabled: true });
    store.addBookmark({ id: "b1", time: 90, createdAt: "2026-09-01T00:00:00.000Z" });
  });

  it("貼り付けたURLを読み込む前に確認を出し、キャンセルすると前の動画の区間とブックマークが残る", () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const onClose = jest.fn();
    render(<AddVideoSheet visible onClose={onClose} />);

    fireEvent.changeText(screen.getByLabelText("YouTube URL入力"), "https://youtu.be/dQw4w9WgXcQ");
    fireEvent.press(screen.getByRole("button", { name: "読み込む" }));

    expect(alertSpy).toHaveBeenCalledWith(
      "保存していない内容が消えます",
      "区間 01:23〜01:41とブックマーク1件はまだ保存されていません。切り替えると失われます。",
      expect.any(Array),
    );
    (alertSpy.mock.calls[0][2] as AlertButton[]).find((b) => b.text === "キャンセル")?.onPress?.();
    const state = usePracticeStore.getState();
    expect(state.loadedVideoId).toBe("abc123def45");
    expect(state.abLoop).toEqual({ pointA: 83, pointB: 101, enabled: true });
    expect(state.bookmarks).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });
});

describe("AddVideoSheet で未記録の回数のまま別の動画を開くときの「記録する」", () => {
  beforeEach(() => {
    usePracticeStore.setState(initialState, true);
  });

  it("「記録する」を選ぶと動画を読み込まずシートを閉じ、閉じ終わりを受けてから記録シートを開ける依頼にする", () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    act(() => {
      const store = usePracticeStore.getState();
      store.startPhrasePractice(PHRASE, todayGoalBpm(85));
      store.incrementCompletedReps();
      store.setAddVideoSheetOpen(true);
    });
    const onDismissed = jest.fn(() => usePracticeStore.getState().notifySheetDismissed());
    render(<AddVideoSheet visible onClose={jest.fn()} onDismissed={onDismissed} />);

    fireEvent.changeText(screen.getByLabelText("YouTube URL入力"), "https://youtu.be/dQw4w9WgXcQ");
    fireEvent.press(screen.getByRole("button", { name: "読み込む" }));
    act(() => {
      (alertSpy.mock.calls[0][2] as AlertButton[]).find((b) => b.text === "記録する")?.onPress?.();
    });

    expect(usePracticeStore.getState().loadedVideoId).toBe(PHRASE.videoId);
    expect(usePracticeStore.getState().addVideoSheetOpen).toBe(false);
    expect(usePracticeStore.getState().resultEntryRequest).toBe("afterSheetDismissed");

    const sheetModal = screen.UNSAFE_getAllByType(Modal).find((m) => m.props.onDismiss);
    if (!sheetModal) throw new Error("動画追加シートに閉じ終わりの通知が無い");
    act(() => sheetModal.props.onDismiss());

    expect(onDismissed).toHaveBeenCalledTimes(1);
    expect(usePracticeStore.getState().resultEntryRequest).toBe("ready");
    alertSpy.mockRestore();
  });
});

describe("AddVideoSheet の文字を大きくしたとき", () => {
  beforeEach(() => {
    usePracticeStore.setState(initialState, true);
  });

  it("URL入力と「読み込む」はシートの縦スクロールの中に描き、画面からはみ出しても届く", () => {
    render(<AddVideoSheet visible onClose={jest.fn()} />);

    expect(isInsideVerticalScroll(screen.getByLabelText("YouTube URL入力"))).toBe(true);
    expect(isInsideVerticalScroll(screen.getByText("読み込む"))).toBe(true);
  });
});

describe("AddVideoSheet の履歴の見出し", () => {
  afterEach(() => {
    mockRecents = [];
  });

  it("お気に入りタブと同じ「最近見た動画」を、見出しとして出す", () => {
    mockRecents = [{ videoId: "abc123def45", title: "テスト動画", lastWatchedAt: "2026-09-01T00:00:00.000Z" }];
    render(<AddVideoSheet visible onClose={jest.fn()} />);

    expect(screen.getByRole("header", { name: "最近見た動画" })).toBeTruthy();
  });
});

it("URLを入力している間だけ、手を付けた入力として扱う", () => {
  render(<AddVideoSheet visible onClose={jest.fn()} />);
  const touched = () => screen.UNSAFE_getByType(BottomSheet).props.hasTouchedInput;
  expect(touched()).toBe(false);
  fireEvent.changeText(screen.getByPlaceholderText(/youtube\.com/), "https://youtu.be/");
  expect(touched()).toBe(true);
});

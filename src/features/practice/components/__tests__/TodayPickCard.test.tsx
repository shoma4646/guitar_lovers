import { fireEvent, isHiddenFromAccessibility, render, screen, within } from "@testing-library/react-native";
import { practiceDateOf } from "@/shared/lib/practiceDay";
import { StyleSheet } from "react-native";
import { fontSize, textStyles } from "@/shared/theme";
import { NUMERIC_MAX_FONT_SIZE_MULTIPLIER } from "@/shared/constants/layout";
import { TodayPickCard } from "../TodayPickCard";

type QueryStub = { data: unknown[] | undefined; isLoading: boolean; refetch: jest.Mock };

const mockPhrasesQuery: QueryStub = { data: [], isLoading: false, refetch: jest.fn() };
const mockAttemptsQuery: QueryStub = { data: [], isLoading: false, refetch: jest.fn() };

jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => mockPhrasesQuery,
}));
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => mockAttemptsQuery,
}));

const mockSessionsQuery: { data: unknown[] | undefined } = { data: [] };
const mockNextPlanQuery: { data: { fireAt: Date | null; syncFailed: boolean } | undefined } = { data: undefined };
jest.mock("@/features/progress/api/usePracticeSessions", () => ({
  usePracticeSessions: () => mockSessionsQuery,
}));
jest.mock("@/features/reminder/api/useNextReminderPlan", () => ({
  useNextReminderPlan: () => mockNextPlanQuery,
}));

jest.mock("@/features/practice/api/useArchivePracticePhrase", () => ({
  useArchivePracticePhrase: () => ({ mutate: jest.fn() }),
}));
jest.mock("@/features/practice/api/useDeletePracticePhrase", () => ({
  useDeletePracticePhrase: () => ({ mutate: jest.fn() }),
}));

type ReactTestInstance = ReturnType<typeof screen.getByTestId>;

beforeEach(() => {
  mockPhrasesQuery.data = [];
  mockAttemptsQuery.data = [];
  mockPhrasesQuery.refetch.mockClear();
  mockAttemptsQuery.refetch.mockClear();
});

describe("TodayPickCard（フレーズ0本の空状態）", () => {
  it("主ボタン「YouTubeの動画を追加」と副ボタン「サンプル動画で試す」を出し、主ボタンで動画追加を開く", () => {
    const onOpenAddVideo = jest.fn();
    const onTryPreset = jest.fn();
    render(
      <TodayPickCard
        onEditPhrase={jest.fn()}
        onStartPhrase={jest.fn()}
        onTryPreset={onTryPreset}
        onOpenAddVideo={onOpenAddVideo}
      />,
    );

    const addVideo = screen.getByRole("button", { name: "YouTubeの動画を追加" });
    const tryPreset = screen.getByRole("button", { name: "サンプル動画で試す" });

    fireEvent.press(addVideo);
    expect(onOpenAddVideo).toHaveBeenCalledTimes(1);
    expect(onTryPreset).not.toHaveBeenCalled();

    fireEvent.press(tryPreset);
    expect(onTryPreset).toHaveBeenCalledTimes(1);
  });

  it("動画追加からフレーズ保存までの3ステップを案内する", () => {
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);
    expect(screen.getByText("YouTubeのURLを貼る")).toBeTruthy();
    expect(screen.getByText("A・Bで区間を囲んで保存")).toBeTruthy();
    expect(screen.getByText("翌日からワンタップで練習")).toBeTruthy();
  });
});

describe("TodayPickCard（初回の手順の文字を大きくしたとき）", () => {
  it("番号の丸は文字に合わせて伸び、手順の文は省略せず折り返す", () => {
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);

    const circle = screen.getByTestId("first-step-number-1");
    const style = StyleSheet.flatten(circle.props.style);
    expect(style).toMatchObject({ minWidth: 20, minHeight: 20 });
    expect(style.width).toBeUndefined();
    expect(style.height).toBeUndefined();
    expect(within(circle).getByText("1").props.maxFontSizeMultiplier).toBe(1.3);
    expect(screen.getByText("翌日からワンタップで練習").props.numberOfLines).toBeUndefined();
  });
});

describe("TodayPickCard（全フレーズ卒業済み）", () => {
  it("「動画を追加」ボタンを出し、押すと動画追加を開く", () => {
    mockPhrasesQuery.data = [
      {
        id: "p1",
        videoId: "abc123def45",
        videoTitle: "動画",
        name: "速弾きのリフ",
        startSec: 0,
        endSec: 10,
        initialBpm: 160,
        targetBpm: 160,
        playbackRate: 1,
        createdAt: "2026-09-01T00:00:00.000Z",
        updatedAt: "2026-09-02T00:00:00.000Z",
      },
    ];
    const onOpenAddVideo = jest.fn();
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={onOpenAddVideo} />);

    expect(screen.getByText("今日の1本は全て目標BPMに到達しました")).toBeTruthy();
    const addVideo = screen.getByRole("button", { name: "動画を追加" });
    expect(StyleSheet.flatten(addVideo.props.style).height).toBeGreaterThanOrEqual(44);

    fireEvent.press(addVideo);
    expect(onOpenAddVideo).toHaveBeenCalledTimes(1);
  });
});

describe("TodayPickCard（記録の読み出し失敗）", () => {
  it.each([
    ["フレーズ", mockPhrasesQuery],
    ["練習結果", mockAttemptsQuery],
  ])("%sを読み込めないときは、0本の空状態ではなく読み込み失敗と再読み込みボタンを出す", (_name, failed) => {
    failed.data = undefined;
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);

    expect(screen.getByText("練習の記録を読み込めませんでした")).toBeTruthy();
    expect(screen.queryByText("練習したいフレーズを登録しよう")).toBeNull();
    expect(screen.queryByRole("button", { name: "YouTubeの動画を追加" })).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "再読み込み" }));
    expect(mockPhrasesQuery.refetch).toHaveBeenCalledTimes(1);
    expect(mockAttemptsQuery.refetch).toHaveBeenCalledTimes(1);
  });
});

describe("TodayPickCard（今日の1本の進捗バー）", () => {
  beforeEach(() => {
    mockPhrasesQuery.data = [
      {
        id: "p1",
        videoId: "abc123def45",
        videoTitle: "動画",
        name: "速弾きのリフ",
        startSec: 0,
        endSec: 10,
        initialBpm: 120,
        targetBpm: 240,
        playbackRate: 1,
        createdAt: "2026-09-01T00:00:00.000Z",
        updatedAt: "2026-09-01T00:00:00.000Z",
      },
    ];
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);
  });

  it("「開始 N」「卒業 N」は1行に固定する", () => {
    expect(screen.getByText("開始 120", { includeHiddenElements: true }).props.numberOfLines).toBe(1);
    expect(screen.getByText("卒業 240", { includeHiddenElements: true }).props.numberOfLines).toBe(1);
  });

  it("「開始 N」「卒業 N」は補助ラベルの文字サイズで描く", () => {
    for (const label of ["開始 120", "卒業 240"]) {
      const { style } = screen.getByText(label, { includeHiddenElements: true }).props;
      expect(StyleSheet.flatten(style)).toMatchObject(textStyles.labelXs);
    }
  });

  it("進捗バーの行は前回BPMと今日の目標を並べた行の外に置く", () => {
    const bpmRow = screen.getByTestId("today-pick-bpm-row");
    const progressRow = screen.getByTestId("today-pick-progress-row");

    expect(within(bpmRow).queryByRole("progressbar")).toBeNull();
    expect(within(bpmRow).queryByText("開始 120", { includeHiddenElements: true })).toBeNull();
    expect(within(progressRow).getByRole("progressbar")).toBeTruthy();
    expect(within(progressRow).getByText("開始 120", { includeHiddenElements: true })).toBeTruthy();
    expect(within(progressRow).getByText("卒業 240", { includeHiddenElements: true })).toBeTruthy();
  });

  it("フレーズ名はプリセットのタイトルと同じ fontSize.headingLg を使う", () => {
    const style = StyleSheet.flatten(screen.getByTestId("today-pick-phrase-name").props.style);
    expect(style.fontSize).toBe(fontSize.headingLg);
  });
});

describe("TodayPickCard（前回BPM → 今日の目標が文字サイズを大きくしてもはみ出さない）", () => {
  beforeEach(() => {
    mockPhrasesQuery.data = [
      {
        id: "p1",
        videoId: "abc123def45",
        videoTitle: "動画",
        name: "速弾きのリフ",
        startSec: 0,
        endSec: 10,
        initialBpm: 150,
        targetBpm: 180,
        playbackRate: 1,
        createdAt: "2026-09-01T00:00:00.000Z",
        updatedAt: "2026-09-01T00:00:00.000Z",
      },
    ];
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);
  });

  it("前回・矢印・目標の数値Text 3つすべてに数字用の文字サイズ上限が付いている", () => {
    const bpmRow = screen.getByTestId("today-pick-bpm-row");
    const numerics = [
      within(bpmRow).getByText("150"),
      within(bpmRow).getByText("→"),
      within(bpmRow).getByText(/^\d+ BPM$/),
    ];

    for (const text of numerics) {
      expect(text.props.maxFontSizeMultiplier).toBe(NUMERIC_MAX_FONT_SIZE_MULTIPLIER);
    }
  });

  it("目標側のコンテナは縮められ、「BPM」を次の行へ回せる", () => {
    const target = screen.getByTestId("today-pick-target-bpm");
    expect(StyleSheet.flatten(target.props.style).flexShrink).toBe(1);
    expect(within(target).getByText(/^\d+ BPM$/).props.numberOfLines).toBeUndefined();
  });
});

describe("TodayPickCard（理由の行と区間時刻が切れない）", () => {
  const LONG_VIDEO_TITLE = "あ".repeat(60);

  beforeEach(() => {
    mockPhrasesQuery.data = [
      {
        id: "p1",
        videoId: "abc123def45",
        videoTitle: LONG_VIDEO_TITLE,
        name: "速弾きのリフ",
        startSec: 10,
        endSec: 20,
        initialBpm: 120,
        targetBpm: 240,
        playbackRate: 1,
        createdAt: "2026-09-01T00:00:00.000Z",
        updatedAt: "2026-09-01T00:00:00.000Z",
      },
    ];
  });

  it.each([
    ["retry", "ng" as const, "前回はうまくいかなかったフレーズ"],
    ["stale", "ok" as const, "前回は弾けたフレーズ"],
    ["fresh", undefined, "まだ記録がありません"],
  ])("priority=%sでも「目標まであとNBPM」は独立したTextで、numberOfLinesで切り詰めない", (_priority, result, reason) => {
    mockAttemptsQuery.data = result
      ? [{ id: "a1", phraseId: "p1", date: "2026-09-02T00:00:00.000Z", bpm: 155, result }]
      : [];
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);

    expect(screen.getByText(reason)).toBeTruthy();
    const goal = screen.getByText(/^目標まであと\d+BPM$/);
    expect(goal.props.numberOfLines).toBeUndefined();
  });

  it("区間時刻は動画名とは別のTextで、切り詰めない", () => {
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);

    const range = screen.getByText("00:10-00:20");
    expect(range.props.numberOfLines).toBeUndefined();
    expect(screen.getByText(LONG_VIDEO_TITLE).props.numberOfLines).toBe(1);
  });

  it("終了位置が1時間以上なら、両方の点を時の桁付きで揃えて表示する", () => {
    mockPhrasesQuery.data = [{ ...(mockPhrasesQuery.data![0] as object), startSec: 485, endSec: 4210 }];
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);

    expect(screen.getByText("0:08:05-1:10:10")).toBeTruthy();
  });
});

/**
 * 読み上げで1回のスワイプごとに止まる要素を集める。
 * iOS の Text は既定で読み上げ要素になるため、まとめた要素の外にある Text も数える
 */
function collectReadableElements(root: ReactTestInstance): ReactTestInstance[] {
  const found: ReactTestInstance[] = [];
  const visit = (node: ReactTestInstance) => {
    if (isHiddenFromAccessibility(node)) return;
    const isHost = typeof node.type === "string";
    const props = node.props as { accessible?: boolean; accessibilityRole?: string };
    const isReadable =
      isHost &&
      props.accessible !== false &&
      (props.accessible === true || props.accessibilityRole != null || node.type === "Text");
    if (isReadable) {
      found.push(node);
      return;
    }
    for (const child of node.children) {
      if (typeof child !== "string") visit(child);
    }
  };
  visit(root);
  return found;
}

describe("TodayPickCard（読み上げのまとまり）", () => {
  beforeEach(() => {
    mockPhrasesQuery.data = [
      {
        id: "p1",
        videoId: "abc123def45",
        videoTitle: "練習動画",
        name: "速弾きのリフ",
        startSec: 12,
        endSec: 80,
        initialBpm: 80,
        targetBpm: 120,
        playbackRate: 1,
        createdAt: "2026-09-01T00:00:00.000Z",
        updatedAt: "2026-09-01T00:00:00.000Z",
      },
    ];
    mockAttemptsQuery.data = [
      { id: "a1", phraseId: "p1", date: "2026-09-02T00:00:00.000Z", bpm: 100, result: "ok" },
    ];
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);
  });

  it("読み上げ要素は見出し・フレーズ・BPM・進捗バー・開始ボタンの5つ", () => {
    const readable = collectReadableElements(screen.getByTestId("today-pick-card"));
    expect(readable.map((node) => node.props.accessibilityLabel ?? node.props.accessibilityRole)).toEqual([
      "今日の1本。前回は弾けたフレーズ。目標まであと15BPM",
      "速弾きのリフ、練習動画、12秒から1分20秒",
      "前回100BPM、今日の目標105BPM",
      "速弾きのリフの進捗、開始80から目標120のうち現在100",
      "この1本から始める",
    ]);
  });

  it("BPM行は1つの要素で、ラベルに数値を含み「→」を含まない", () => {
    const bpmRow = screen.getByTestId("today-pick-bpm-row");

    expect(bpmRow.props.accessible).toBe(true);
    expect(bpmRow.props.accessibilityLabel).toBe("前回100BPM、今日の目標105BPM");
    expect(bpmRow.props.accessibilityLabel).not.toContain("→");
  });

  it("「開始 N」「卒業 N」は親ごと読み上げから隠れている", () => {
    for (const label of ["開始 80", "卒業 120"]) {
      let parent = screen.getByText(label, { includeHiddenElements: true }).parent;
      while (parent && parent.type !== "View") parent = parent.parent;
      if (!parent) throw new Error(`${label}の親Viewが無い`);
      expect(parent.props.accessibilityElementsHidden).toBe(true);
      expect(parent.props.importantForAccessibility).toBe("no-hide-descendants");
    }
    expect(screen.queryByText("開始 80")).toBeNull();
    expect(screen.getByRole("progressbar")).toBeTruthy();
  });

  it("開始ボタンは単独のボタンのまま、整理の操作を持つ", () => {
    const button = screen.getByRole("button", { name: "この1本から始める" });
    expect(button.props.accessibilityActions?.length).toBeGreaterThan(0);
  });
});

describe("TodayPickCard（当日に今日の目標より遅いテンポで弾けたあと）", () => {
  it("「前回」は今日より前の到達BPMのままにする", () => {
    mockPhrasesQuery.data = [
      {
        id: "p1",
        videoId: "abc123def45",
        videoTitle: "練習動画",
        name: "速弾きのリフ",
        startSec: 12,
        endSec: 80,
        initialBpm: 100,
        targetBpm: 120,
        playbackRate: 1,
        createdAt: "2026-09-01T00:00:00.000Z",
        updatedAt: "2026-09-01T00:00:00.000Z",
      },
    ];
    const now = new Date();
    const today = practiceDateOf(now);
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1, 12).toISOString();
    mockAttemptsQuery.data = [
      { id: "a1", phraseId: "p1", date: yesterday, bpm: 100, result: "ok" },
      { id: "a2", phraseId: "p1", date: now.toISOString(), bpm: 103, result: "ok" },
    ];
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);

    expect(screen.getByTestId("today-pick-bpm-row").props.accessibilityLabel).toBe("前回100BPM、今日の目標105BPM");
  });
});

describe("TodayPickCard（今日の分を終えたあと）", () => {
  const phraseOf = (id: string, initialBpm = 100) => ({
    id,
    videoId: "abc123def45",
    videoTitle: "練習動画",
    name: `フレーズ${id}`,
    startSec: 12,
    endSec: 80,
    initialBpm,
    targetBpm: 120,
    playbackRate: 1,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: `2026-09-0${id}T00:00:00.000Z`,
  });
  const okToday = (phraseId: string, bpm = 100) => ({
    id: `ok-${phraseId}`,
    phraseId,
    date: new Date().toISOString(),
    bpm,
    result: "ok",
  });
  const renderCard = (onStartPhrase = jest.fn()) => {
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={onStartPhrase} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);
    return onStartPhrase;
  };

  beforeEach(() => {
    mockSessionsQuery.data = [];
    mockNextPlanQuery.data = undefined;
    mockPhrasesQuery.data = [phraseOf("1"), phraseOf("2")];
    mockAttemptsQuery.data = [okToday("1"), okToday("2")];
  });

  it("「この1本から始める」の代わりに、今週の練習日数と次のお知らせを1つにまとめて伝える", () => {
    mockNextPlanQuery.data = { fireAt: new Date(2026, 11, 30, 20, 0), syncFailed: false };
    renderCard();

    expect(screen.queryByRole("button", { name: "この1本から始める" })).toBeNull();
    const summary = screen.getByTestId("today-done-summary");
    expect(summary.props.accessible).toBe(true);
    expect(summary.props.accessibilityLabel).toBe(
      "今日の練習は完了。今週の練習日数 1日。次は12/30 20:00にお知らせ",
    );
  });

  it("お知らせの予約が無いか、練習時間の記録を読めていなければ、その行を出さない", () => {
    mockSessionsQuery.data = undefined;
    mockNextPlanQuery.data = { fireAt: null, syncFailed: false };
    renderCard();
    expect(screen.getByTestId("today-done-summary").props.accessibilityLabel).toBe("今日の練習は完了");
  });

  it("文字を大きくしても欠けないよう、行数を制限しない", () => {
    renderCard();
    for (const text of within(screen.getByTestId("today-done-summary")).getAllByText(/./)) {
      expect(text.props.numberOfLines).toBeUndefined();
    }
  });

  it("「もう1本練習する」は、今日の分に入らなかったフレーズがあればそれを、無ければ先頭を始める", () => {
    const first = renderCard();
    fireEvent.press(screen.getByRole("button", { name: "もう1本練習する" }));
    expect(first).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }), 100, 1);
    screen.unmount();

    mockPhrasesQuery.data = ["1", "2", "3", "4"].map((id) => phraseOf(id));
    mockAttemptsQuery.data = ["1", "2", "3"].map((id) => okToday(id));
    const extra = renderCard();
    fireEvent.press(screen.getByRole("button", { name: "もう1本練習する" }));
    expect(extra).toHaveBeenCalledWith(expect.objectContaining({ id: "4" }), 100, 1);
  });

  it("最後の1本が今日卒業して未卒業が無くなったら、完了ではなく次のフレーズを足す案内を出す", () => {
    mockAttemptsQuery.data = [okToday("1", 120), okToday("2", 120)];
    renderCard();
    expect(screen.queryByTestId("today-done-summary")).toBeNull();
    expect(screen.getByRole("button", { name: "動画を追加" })).toBeTruthy();
  });
});

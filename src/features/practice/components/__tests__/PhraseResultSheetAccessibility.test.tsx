import { AccessibilityInfo } from "react-native";
import { fireEvent, isHiddenFromAccessibility, render, screen } from "@testing-library/react-native";
import type { PracticePhrase } from "@/shared/types/models";
import type { PhraseProgressSummary } from "@/features/progress/lib/phraseProgress";
import { PhraseResultSheet } from "../PhraseResultSheet";

type ReactTestInstance = ReturnType<typeof screen.getByTestId>;

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const phrase: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "動画",
  name: "イントロ",
  startSec: 0,
  endSec: 10,
  initialBpm: 100,
  targetBpm: 200,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

const progress: PhraseProgressSummary = {
  phrase,
  startBpm: 80,
  currentBpm: 100,
  targetBpm: 200,
  progressRatio: 0.2,
  gainBpm: 20,
  graduatedAt: undefined,
  reachedAt: phrase.createdAt,
};

let announce: jest.SpyInstance;

beforeEach(() => {
  announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
});

afterEach(() => {
  announce.mockRestore();
});

function renderSheet({
  bpm = 105,
  completedReps = 3,
  onChangeCompletedReps = jest.fn((delta: number) => completedReps + delta),
}: { bpm?: number; completedReps?: number; onChangeCompletedReps?: (delta: number) => number } = {}) {
  render(
    <PhraseResultSheet
      visible
      phrase={phrase}
      bpm={bpm}
      progress={progress}
      attempts={[]}
      phraseElapsedSeconds={65}
      completedReps={completedReps}
      targetReps={2}
      graduation={null}
      onChangeCompletedReps={onChangeCompletedReps}
      hasNextPhrase
      isSubmitting={false}
      onClose={jest.fn()}
      onSubmit={jest.fn()}
    />,
  );
  fireEvent(screen.getByTestId("phrase-result-progress-track"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 250, height: 40 } },
  });
}

function hostView(node: ReactTestInstance): ReactTestInstance {
  let current = node;
  while (typeof current.type !== "string" && current.parent) current = current.parent;
  return current;
}

function textOf(node: ReactTestInstance): string {
  return node.children.map((child: ReactTestInstance | string) => (typeof child === "string" ? child : textOf(child))).join("");
}

/** スクリーンリーダーが1つずつ止まる要素を、描画順にラベル（無ければ文字）で並べる */
function focusableLabels(root: ReactTestInstance): string[] {
  const labels: string[] = [];
  const visit = (node: ReactTestInstance) => {
    if (typeof node.type === "string") {
      if (isHiddenFromAccessibility(node)) return;
      if (node.type === "Text" || node.props.accessible) {
        labels.push(node.props.accessibilityLabel ?? textOf(node));
        return;
      }
    }
    node.children.forEach((child: ReactTestInstance | string) => {
      if (typeof child !== "string") visit(child);
    });
  };
  visit(root);
  return labels;
}

/** シート本文（見出し・閉じる・主ボタンを除く）の範囲 */
function sheetBody(): ReactTestInstance {
  return hostView(screen.getByTestId("phrase-result-summary").parent!);
}

describe("PhraseResultSheet の読み上げ", () => {
  it("本文の読み上げ要素は、要約・進捗バー・結果3つ・回数（−/値/＋）・次回の目標の順になる", () => {
    renderSheet();

    expect(focusableLabels(sheetBody())).toEqual([
      "105 BPMで3回、練習時間1分5秒、前回より5 BPM上、卒業まであと95 BPM",
      "開始80、前回100、今日105、卒業200 BPM",
      "弾けた",
      "あやしい",
      "弾けなかった",
      "回数を減らす",
      "回数",
      "回数を増やす",
      expect.stringMatching(/^次回の目標（自動）\d+ BPM$/),
    ]);
  });

  it("進捗バーの4つの目盛りは読み上げから隠す", () => {
    renderSheet();

    for (const text of ["開始 80", "今日 105", "前回 100", "卒業 200"]) {
      const marker = screen.getByText(text, { includeHiddenElements: true });
      expect(isHiddenFromAccessibility(marker)).toBe(true);
    }
    const hiddenRoots = screen.UNSAFE_root.findAll(
      (node: ReactTestInstance) =>
        typeof node.type === "string" &&
        node.props.accessibilityElementsHidden === true &&
        node.props.importantForAccessibility === "no-hide-descendants",
    );
    for (const text of ["開始 80", "今日 105", "前回 100", "卒業 200"]) {
      expect(hiddenRoots.some((root: ReactTestInstance) => textOf(root) === text)).toBe(true);
    }
  });

  it("前回と同じBPMなら「前回と同じ」、下回れば「前回より N BPM下」と読む", () => {
    renderSheet({ bpm: 100 });
    expect(screen.getByTestId("phrase-result-summary").props.accessibilityLabel).toBe(
      "100 BPMで3回、練習時間1分5秒、前回と同じ、卒業まであと100 BPM",
    );

    screen.unmount();
    renderSheet({ bpm: 95 });
    expect(screen.getByTestId("phrase-result-summary").props.accessibilityLabel).toBe(
      "95 BPMで3回、練習時間1分5秒、前回より5 BPM下、卒業まであと105 BPM",
    );
  });

  it("回数の＋/−ボタンを押すと、変更後の回数を読み上げる", () => {
    const onChangeCompletedReps = jest.fn((delta: number) => 3 + delta);
    renderSheet({ onChangeCompletedReps });

    fireEvent.press(screen.getByRole("button", { name: "回数を増やす" }));
    expect(onChangeCompletedReps).toHaveBeenLastCalledWith(1);
    expect(announce).toHaveBeenLastCalledWith("4回");

    fireEvent.press(screen.getByRole("button", { name: "回数を減らす" }));
    expect(onChangeCompletedReps).toHaveBeenLastCalledWith(-1);
    expect(announce).toHaveBeenLastCalledWith("2回");
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it("読み上げの調整操作で回数を変えたときは、値の読み上げに任せて重ねて告知しない", () => {
    renderSheet();

    fireEvent(screen.getByRole("adjustable", { name: "回数" }), "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    });

    expect(announce).not.toHaveBeenCalled();
  });
});

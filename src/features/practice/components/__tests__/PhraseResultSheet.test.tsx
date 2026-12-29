import { StyleSheet } from "react-native";
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { colors } from "@/shared/theme";
import type { PracticePhrase } from "@/shared/types/models";
import { isInsideVerticalScroll } from "@/shared/testing/sheetScroll";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { PhraseResultSheet } from "../PhraseResultSheet";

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
  initialBpm: 80,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

/** 子を読み上げ対象に残すためaccessibleにしないので、ByRoleではなくラベルで取得して役割を確かめる */
function getResultGroup() {
  const group = screen.getByLabelText("練習の結果");
  expect(group.props.accessibilityRole).toBe("radiogroup");
  return group;
}

function setup(onSubmit = jest.fn(), completedReps = 2, hasNextPhrase = true, phraseElapsedSeconds = 60) {
  const onChangeCompletedReps = jest.fn();
  render(
    <PhraseResultSheet
      visible
      phrase={phrase}
      bpm={85}
      progress={null}
      attempts={[]}
      phraseElapsedSeconds={phraseElapsedSeconds}
      completedReps={completedReps}
      targetReps={2}
      graduation={null}
      onChangeCompletedReps={onChangeCompletedReps}
      hasNextPhrase={hasNextPhrase}
      isSubmitting={false}
      onClose={jest.fn()}
      onSubmit={onSubmit}
    />,
  );
  return { onSubmit, onChangeCompletedReps };
}

describe("PhraseResultSheet の回数の読み上げ", () => {
  it("回数は調整可能な要素で、値に「N回」を含む", () => {
    setup(jest.fn(), 3);
    const reps = screen.getByRole("adjustable", { name: "回数" });
    expect(reps.props.accessibilityValue.now).toBe(3);
    expect(reps.props.accessibilityValue.text).toContain("3回");
  });

  it("increment で onChangeCompletedReps(1)、decrement で onChangeCompletedReps(-1) が呼ばれる", () => {
    const { onChangeCompletedReps } = setup();
    const reps = screen.getByRole("adjustable", { name: "回数" });

    fireEvent(reps, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    expect(onChangeCompletedReps).toHaveBeenLastCalledWith(1);

    fireEvent(reps, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
    expect(onChangeCompletedReps).toHaveBeenLastCalledWith(-1);
  });

  it("0回のときの decrement は −ボタンと同じく何もしない", () => {
    const { onChangeCompletedReps } = setup(jest.fn(), 0);
    const reps = screen.getByRole("adjustable", { name: "回数" });

    fireEvent(reps, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
    expect(onChangeCompletedReps).not.toHaveBeenCalled();
  });
});

describe("PhraseResultSheet の結果の3択", () => {
  it("3択は「練習の結果」という名前のradiogroupの中にある", () => {
    setup();
    const group = getResultGroup();
    expect(within(group).getAllByRole("radio").map((radio) => radio.props.accessibilityState)).toEqual([
      { checked: true },
      { checked: false },
      { checked: false },
    ]);
  });

  it("「弾けた」を押すとその要素がcheckedになり、他はuncheckedになる", () => {
    const { onSubmit } = setup();

    fireEvent.press(screen.getByRole("radio", { name: "あやしい" }));
    expect(screen.getByRole("radio", { name: "あやしい" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "弾けた" })).not.toBeChecked();

    fireEvent.press(screen.getByRole("radio", { name: "弾けた" }));
    expect(screen.getByRole("radio", { name: "弾けた" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "あやしい" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "弾けなかった" })).not.toBeChecked();

    fireEvent.press(screen.getByText("記録して次の1本へ"));
    expect(onSubmit).toHaveBeenCalledWith({ result: "ok", rebased: false }, "next");
  });

  it("回数の増減ボタンは3択のradiogroupの外にある", () => {
    setup();
    const group = getResultGroup();
    expect(within(group).queryByLabelText("回数を増やす")).toBeNull();
    expect(within(group).queryByLabelText("回数を減らす")).toBeNull();
  });
});

describe("PhraseResultSheet の見出し", () => {
  it("40文字のフレーズ名でも見出しは1〜2行に収める", () => {
    const longName = "イントロのスウィープアルペジオ（サビ前の速いパッセージ）とチョーキングの組み合わせ練習";
    expect(longName.length).toBeGreaterThanOrEqual(40);
    render(
      <PhraseResultSheet
        visible
        phrase={{ ...phrase, name: longName }}
        bpm={85}
        progress={null}
        attempts={[]}
        phraseElapsedSeconds={60}
        completedReps={0}
        targetReps={2}
        graduation={null}
        onChangeCompletedReps={jest.fn()}
        hasNextPhrase
        isSubmitting={false}
        onClose={jest.fn()}
        onSubmit={jest.fn()}
      />,
    );
    const title = screen.getByTestId("bottom-sheet-title");
    expect(title.props.children).toBe(longName);
    expect([1, 2]).toContain(title.props.numberOfLines);
  });
});

function backgroundOf(name: string) {
  return StyleSheet.flatten(screen.getByRole("button", { name }).props.style).backgroundColor;
}

describe("PhraseResultSheet の記録ボタン", () => {
  it("次の1本が無いときは「記録して次の1本へ」を出さず、「記録して今日は終わる」を主ボタンにする", () => {
    const { onSubmit } = setup(jest.fn(), 2, false);

    expect(screen.queryByRole("button", { name: "記録して次の1本へ" })).toBeNull();
    expect(backgroundOf("記録して今日は終わる")).toBe(colors.primary);

    fireEvent.press(screen.getByRole("button", { name: "記録して今日は終わる" }));
    expect(onSubmit).toHaveBeenCalledWith({ result: "ok", rebased: false }, "finish");
  });

  it("次の1本があるときは「記録して次の1本へ」が主ボタンで、「今日は終わる」は副ボタン", () => {
    setup(jest.fn(), 2, true);

    expect(backgroundOf("記録して次の1本へ")).toBe(colors.primary);
    expect(backgroundOf("記録して今日は終わる")).not.toBe(colors.primary);
  });
});

describe("PhraseResultSheet の練習時間", () => {
  it("60分を超えると時:分:秒で表示する", () => {
    setup(jest.fn(), 2, true, 4500);
    expect(screen.getByText(/練習時間 1:15:00/)).toBeTruthy();
  });

  it("読み上げ名は「練習時間 15分」で、表示は mm:ss のまま", () => {
    setup(jest.fn(), 2, true, 900);
    expect(screen.getByText(/練習時間 15:00/).props.accessibilityLabel).toBe("練習時間 15分");
  });
});

describe("PhraseResultSheet の文字を大きくしたときの記録ボタン", () => {
  it("結果・回数・次回の目標はシートの縦スクロールの中に描く", () => {
    setup();

    expect(isInsideVerticalScroll(getResultGroup())).toBe(true);
    expect(isInsideVerticalScroll(screen.getByRole("adjustable", { name: "回数" }))).toBe(true);
    expect(isInsideVerticalScroll(screen.getByText("次回の目標（自動）"))).toBe(true);
  });

  it.each([
    [true, ["記録して次の1本へ", "記録して今日は終わる"]],
    [false, ["記録して今日は終わる"]],
  ])("次のフレーズあり=%s でも、記録ボタンはスクロールの外（シート下端）にある", (hasNextPhrase, labels) => {
    setup(jest.fn(), 2, hasNextPhrase);
    const footer = screen.getByTestId("bottom-sheet-footer");

    expect(screen.getAllByRole("button", { name: /^記録して/ })).toHaveLength(labels.length);
    for (const label of labels) {
      expect(isInsideVerticalScroll(within(footer).getByRole("button", { name: label }))).toBe(false);
    }
  });

  it("下端のボタンから記録できる", () => {
    const { onSubmit } = setup();

    fireEvent.press(within(screen.getByTestId("bottom-sheet-footer")).getByRole("button", { name: "記録して今日は終わる" }));

    expect(onSubmit).toHaveBeenCalledWith({ result: "ok", rebased: false }, "finish");
  });
});

describe("PhraseResultSheet の文字を大きくしたときの要約行と結果ボタン", () => {
  it("要約の3項目はそれぞれ1行のまま、入らない項目だけ次の行へ送る", () => {
    render(
      <PhraseResultSheet
        visible
        phrase={phrase}
        bpm={85}
        progress={{ phrase, startBpm: 80, currentBpm: 80, targetBpm: 120, progressRatio: 0, gainBpm: 0, graduatedAt: undefined, reachedAt: phrase.createdAt }}
        attempts={[]}
        phraseElapsedSeconds={60}
        completedReps={2}
        targetReps={2}
        graduation={null}
        onChangeCompletedReps={jest.fn()}
        hasNextPhrase
        isSubmitting={false}
        onClose={jest.fn()}
        onSubmit={jest.fn()}
      />,
    );

    const details = screen.getByTestId("phrase-result-summary-details");
    expect(StyleSheet.flatten(details.props.style).flexWrap).toBe("wrap");
    for (const text of [/^練習時間/, "+5 BPM", "卒業まであと35"]) {
      expect(within(details).getByText(text).props.numberOfLines).toBe(1);
    }
  });

  it.each(["弾けた", "あやしい", "弾けなかった"])("「%s」は折り返さず、縮めて1行に収める", (label) => {
    setup();
    expect(screen.getByText(label).props).toMatchObject({
      numberOfLines: 1,
      adjustsFontSizeToFit: true,
      minimumFontScale: 0.8,
      maxFontSizeMultiplier: 1.3,
    });
  });
});

it("結果を選ぶまでは手付かず、選んだら手を付けた入力として扱う", () => {
  setup();
  const touched = () => screen.UNSAFE_getByType(BottomSheet).props.hasTouchedInput;
  expect(touched()).toBe(false);
  fireEvent.press(screen.getByText("弾けなかった"));
  expect(touched()).toBe(true);
});

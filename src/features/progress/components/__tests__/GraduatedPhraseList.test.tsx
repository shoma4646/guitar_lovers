import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { textStyles } from "@/shared/theme";
import type { PracticePhrase } from "@/shared/types/models";
import type { GraduatedPhraseSummary } from "@/features/progress/lib/phraseProgress";
import { GraduatedPhraseList } from "../GraduatedPhraseList";

const LONG_NAME = "Sweet Child O' Mine イントロ";

const summary = {
  phrase: { id: "p1", name: LONG_NAME } as PracticePhrase,
  startBpm: 100,
  currentBpm: 200,
  targetBpm: 200,
  progressRatio: 1,
  graduatedAt: new Date(2026, 10, 12, 12).toISOString(),
} as GraduatedPhraseSummary;

describe("GraduatedPhraseList の文字拡大への備え", () => {
  it("行は最低56ptの高さを保ち、文字が大きいときは縮まずに伸びる", () => {
    render(<GraduatedPhraseList onSelect={jest.fn()} onRaiseTarget={jest.fn()} items={[summary]} />);
    expect(screen.getByLabelText(`${LONG_NAME}、11/12に卒業、開始100、現在200、目標200BPM`)).toBeTruthy();
    const row = screen.getByTestId("graduated-phrase-row");
    const style = StyleSheet.flatten(row.props.style);

    expect(style.minHeight).toBe(56);
    expect(style.height).toBeUndefined();
  });

  it("名前とバッジの文字に拡大の上限がある", () => {
    render(<GraduatedPhraseList onSelect={jest.fn()} onRaiseTarget={jest.fn()} items={[summary]} />);

    expect(screen.getByText(LONG_NAME).props.maxFontSizeMultiplier).toBe(1.3);
    expect(screen.getByText("卒業").props.maxFontSizeMultiplier).toBe(1.3);
  });

  it("バッジは高さを固定せず、文字に合わせて伸びる", () => {
    render(<GraduatedPhraseList onSelect={jest.fn()} onRaiseTarget={jest.fn()} items={[summary]} />);
    const badge = StyleSheet.flatten(screen.getByTestId("graduated-badge").props.style);

    expect(badge.height).toBeUndefined();
    expect(badge.minHeight).toBe(18);
  });

  it("範囲と卒業日は、並べて入らないときに項目ごと次の行へ送る", () => {
    render(<GraduatedPhraseList onSelect={jest.fn()} onRaiseTarget={jest.fn()} items={[summary]} />);
    const line = StyleSheet.flatten(screen.getByTestId("graduated-phrase-numbers").props.style);

    expect(line.flexWrap).toBe("wrap");
    expect(screen.getByText("現在 200 / 目標 200").props.numberOfLines).toBe(1);
    expect(screen.getByText("11/12 卒業")).toBeTruthy();
  });

  it("矢印は「前回 → 今日の目標」だけに使い、開始BPMは文字で書く", () => {
    render(<GraduatedPhraseList onSelect={jest.fn()} onRaiseTarget={jest.fn()} items={[summary]} />);

    expect(screen.queryByText(/→/)).toBeNull();
    expect(screen.getByText("開始 100")).toBeTruthy();
  });
});

describe("GraduatedPhraseList の補助ラベル", () => {
  it("「卒業」バッジと「開始 N」は補助ラベルの文字サイズで描く", () => {
    render(<GraduatedPhraseList onSelect={jest.fn()} onRaiseTarget={jest.fn()} items={[summary]} />);

    expect(StyleSheet.flatten(screen.getByText("卒業").props.style)).toMatchObject({
      fontSize: textStyles.labelXs.fontSize,
      fontWeight: "800",
    });
    expect(StyleSheet.flatten(screen.getByText(/^開始 /).props.style)).toMatchObject(textStyles.labelXs);
  });
});

describe("GraduatedPhraseList の「目標を上げる」", () => {
  it("押すと、その行のフレーズを渡す", () => {
    const onRaiseTarget = jest.fn();
    render(<GraduatedPhraseList onSelect={jest.fn()} items={[summary]} onRaiseTarget={onRaiseTarget} />);

    fireEvent.press(screen.getByRole("button", { name: `${LONG_NAME}の目標を上げる` }));

    expect(onRaiseTarget).toHaveBeenCalledWith(summary.phrase);
  });

  it("到達BPMが上限の240なら、上げる余地が無いので出さない", () => {
    render(
      <GraduatedPhraseList onSelect={jest.fn()}
        items={[{ ...summary, currentBpm: 240, targetBpm: 240 }]}
        onRaiseTarget={jest.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /目標を上げる/ })).toBeNull();
  });
});

describe("GraduatedPhraseList のアーカイブ済みのフレーズ", () => {
  it("アーカイブ済みと示し、目標を上げる操作は出さない", () => {
    const phrase = { ...summary.phrase, archivedAt: "2026-11-20T00:00:00.000Z" };
    render(<GraduatedPhraseList onSelect={jest.fn()} onRaiseTarget={jest.fn()} items={[{ ...summary, phrase }]} />);

    expect(screen.getByLabelText(/、アーカイブ済み$/)).toBeTruthy();
    expect(screen.getByText("11/12 卒業・アーカイブ済み")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /目標を上げる/ })).toBeNull();
  });
});

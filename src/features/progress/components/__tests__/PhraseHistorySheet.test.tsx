import { FlatList } from "react-native";
import { render, screen } from "@testing-library/react-native";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { summarizePhraseProgress } from "@/features/progress/lib/phraseProgress";
import { PhraseHistorySheet } from "../PhraseHistorySheet";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const PHRASE: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "動画",
  name: "イントロ",
  startSec: 0,
  endSec: 10,
  initialBpm: 100,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

function attempt(id: string, day: number, overrides: Partial<PhraseAttempt> = {}): PhraseAttempt {
  return { id, phraseId: "p1", date: new Date(2026, 8, day, 12).toISOString(), bpm: 110, result: "ok", ...overrides };
}

function renderHistory(attempts: PhraseAttempt[]) {
  const own = attempts.filter((a) => a.phraseId === "p1");
  render(
    <PhraseHistorySheet visible onClose={jest.fn()} summary={summarizePhraseProgress(PHRASE, own)} attempts={attempts} />,
  );
}

describe("PhraseHistorySheet", () => {
  it("対象フレーズの記録だけを新しい順に並べ、1行を1つにまとめて読み上げる", () => {
    renderHistory([
      attempt("a1", 10, { bpm: 105, result: "ng" }),
      attempt("other", 12, { phraseId: "p2", bpm: 200 }),
      attempt("a2", 11, { bpm: 110, reps: 3, playbackRate: 0.75, durationSec: 600 }),
    ]);

    expect(screen.getByText("イントロの記録")).toBeTruthy();
    expect(screen.getAllByTestId("phrase-history-row").map((row) => row.props.accessibilityLabel)).toEqual([
      "9月11日、110 BPM、弾けた、3回、0.75倍速、練習10分",
      "9月10日、105 BPM、弾けなかった",
    ]);
    expect(screen.getByText("110 BPM 弾けた ×3回")).toBeTruthy();
    expect(screen.getByText("0.75x・10分")).toBeTruthy();
  });

  it("要約に開始・現在・目標BPMを出し、卒業していれば卒業日も出す", () => {
    renderHistory([attempt("a1", 10, { bpm: 120 })]);
    expect(screen.getByText("開始 100・現在 120・目標 120 BPM")).toBeTruthy();
    expect(screen.getByText("9/10 卒業")).toBeTruthy();
  });

  it("記録が無ければ、どこで記録するかを案内する", () => {
    renderHistory([]);
    expect(screen.getByText("まだ記録がありません。練習タブで結果を記録するとここに並びます")).toBeTruthy();
    expect(screen.queryByText(/卒業/)).toBeNull();
  });

  it("記録が多くても、最初に描くのは見える分だけ", () => {
    renderHistory(Array.from({ length: 200 }, (_, i) => attempt(`a${i}`, 1 + (i % 28))));
    expect(screen.UNSAFE_getByType(FlatList).props.data).toHaveLength(200);
    expect(screen.getAllByTestId("phrase-history-row").length).toBeLessThan(50);
  });
});

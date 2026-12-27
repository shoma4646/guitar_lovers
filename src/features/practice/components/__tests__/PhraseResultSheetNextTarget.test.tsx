import * as fc from "fast-check";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { summarizePhraseProgress } from "@/features/progress/lib/phraseProgress";
import { resolveCurrentBpm, resolveTodayProgress } from "@/features/practice/lib/progression";
import { PhraseResultSheet } from "../PhraseResultSheet";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

type Result = PhraseAttempt["result"];

const RESULT_LABEL: Record<Result, string> = { ok: "弾けた", partial: "あやしい", ng: "弾けなかった" };
const MINUTE_MS = 60 * 1000;

const basePhrase: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "動画",
  name: "イントロ",
  startSec: 0,
  endSec: 10,
  initialBpm: 100,
  currentBpm: 100,
  targetBpm: 150,
  playbackRate: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

/** 指定の結果を選んだときにシートの「次回の目標（自動）」に出るBPMを返す */
function readNextTarget(phrase: PracticePhrase, attempts: PhraseAttempt[], bpm: number, result: Result): number {
  const { unmount } = render(
    <PhraseResultSheet
      visible
      phrase={phrase}
      bpm={bpm}
      progress={summarizePhraseProgress(phrase, attempts)}
      attempts={attempts}
      phraseElapsedSeconds={60}
      completedReps={2}
      onChangeCompletedReps={jest.fn()}
      hasNextPhrase={false}
      isSubmitting={false}
      onClose={jest.fn()}
      onSubmit={jest.fn()}
    />,
  );
  fireEvent.press(screen.getByRole("radio", { name: RESULT_LABEL[result] }));
  const text = screen.getByTestId("phrase-result-next-target").props.children.join("");
  unmount();
  expect(text).toMatch(/^\d+ BPM$/);
  return Number.parseInt(text, 10);
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("PhraseResultSheet の次回の目標", () => {
  it.each<[Result, number, number]>([
    ["ok", 110, 115],
    ["partial", 100, 100],
  ])("到達100のフレーズを %s・%i BPMで記録するとき、次回の目標は %i BPM", (result, bpm, expected) => {
    expect(readNextTarget(basePhrase, [], bpm, result)).toBe(expected);
  });

  it("記録した翌日の今日の目標と一致する", () => {
    const bpmArb = fc.integer({ min: BPM_MIN, max: BPM_MAX });
    const resultArb = fc.constantFrom<Result>("ok", "partial", "ng");
    const recordArb = fc.record({
      minutesAgo: fc.oneof(fc.integer({ min: 1, max: 24 * 60 }), fc.integer({ min: 1, max: 40 * 24 * 60 })),
      bpm: bpmArb,
      result: resultArb,
    });

    fc.assert(
      fc.property(
        fc.record({
          now: fc.date({ min: new Date(2026, 0, 1), max: new Date(2027, 11, 31), noInvalidDate: true }),
          initialBpm: bpmArb,
          targetBpm: bpmArb,
          records: fc.array(recordArb, { maxLength: 8 }),
          isCurrentBpmSaved: fc.boolean(),
          bpm: bpmArb,
          result: resultArb,
          nextDayHour: fc.integer({ min: 0, max: 23 }),
        }),
        ({ now, initialBpm, targetBpm, records, isCurrentBpmSaved, bpm, result, nextDayHour }) => {
          jest.setSystemTime(now);
          const attempts = records.map<PhraseAttempt>((r, i) => ({
            id: `a${i}`,
            phraseId: basePhrase.id,
            date: new Date(now.getTime() - r.minutesAgo * MINUTE_MS).toISOString(),
            bpm: r.bpm,
            result: r.result,
          }));
          const currentBpm = isCurrentBpmSaved ? resolveCurrentBpm(initialBpm, attempts) : initialBpm;
          const phrase: PracticePhrase = { ...basePhrase, initialBpm, currentBpm, targetBpm };

          const shown = readNextTarget(phrase, attempts, bpm, result);

          const recorded: PhraseAttempt = { id: "new", phraseId: phrase.id, date: now.toISOString(), bpm, result };
          const savedPhrase = { ...phrase, currentBpm: resolveCurrentBpm(currentBpm, [recorded]) };
          const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, nextDayHour);
          expect(shown).toBe(
            resolveTodayProgress(savedPhrase, [recorded, ...attempts], nextDay).targetBeforeToday,
          );
        },
      ),
      { numRuns: 300 },
    );
  });
});

import * as fc from "fast-check";
import { buildPracticeDraft, hasDraftSourceChanged } from "../practiceDraft";
import { BEATS_PER_BAR_OPTIONS } from "@/shared/constants/meter";
import { PLAYBACK_RATES } from "@/shared/constants/playback";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import type { PracticePhrase, TodayGoalBpm } from "@/shared/types/models";

type DraftSource = Parameters<typeof buildPracticeDraft>[0];

const PHRASE: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "フレーズの動画",
  name: "イントロ",
  startSec: 10,
  endSec: 20,
  initialBpm: 80,
  targetBpm: 120,
  playbackRate: 0.75,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

const pointArb = fc.oneof(fc.constant(null), fc.integer({ min: 0, max: 300 }));

const fieldArbs: { [K in keyof DraftSource]-?: fc.Arbitrary<DraftSource[K]> } = {
  loadedVideoId: fc.constantFrom(null, "abc123def45", "zyx987wvu65"),
  videoTitle: fc.constantFrom("", "動画", "別の動画"),
  abLoop: fc.record({ pointA: pointArb, pointB: pointArb, enabled: fc.boolean() }),
  bookmarks: fc.array(
    fc.record({
      id: fc.constantFrom("b1", "b2"),
      time: fc.integer({ min: 0, max: 300 }),
      createdAt: fc.constant("2026-09-01T00:00:00.000Z"),
    }),
    { maxLength: 2 },
  ),
  playbackRate: fc.constantFrom(...PLAYBACK_RATES),
  metronomeBpm: fc.integer({ min: BPM_MIN, max: BPM_MAX }),
  metronomeBeatsPerBar: fc.constantFrom(...BEATS_PER_BAR_OPTIONS),
  activePhrasePractice: fc.oneof(
    fc.constant(null),
    fc.record({
      phrase: fc.constant(PHRASE),
      goalBpm: fc.integer({ min: BPM_MIN, max: BPM_MAX }).map((bpm) => bpm as TodayGoalBpm),
      targetReps: fc.integer({ min: 1, max: 5 }),
      completedReps: fc.integer({ min: 0, max: 5 }),
      startedAt: fc.integer({ min: 0, max: 1_000_000 }),
    }),
  ),
  pendingAttemptId: fc.constantFrom(null, "attempt-1", "attempt-2"),
  elapsedMs: fc.constantFrom(0, 1000, 25 * 60_000),
  practiceStartTime: fc.constantFrom(null, 0, 1_000_000),
};

const draftSourceArb: fc.Arbitrary<DraftSource> = fc.record(fieldArbs);
const NOW = new Date("2026-09-20T03:00:00.000Z");

describe("hasDraftSourceChanged", () => {
  it.each(Object.keys(fieldArbs) as (keyof DraftSource)[])(
    "%sだけが変わって保存内容が変わるなら、変わったと判定する",
    (key) => {
      fc.assert(
        fc.property(draftSourceArb, fieldArbs[key], (previous, nextValue) => {
          const current = { ...previous, [key]: nextValue };
          const draftChanged =
            JSON.stringify(buildPracticeDraft(current, NOW)) !==
            JSON.stringify(buildPracticeDraft(previous, NOW));
          if (draftChanged) expect(hasDraftSourceChanged(current, previous)).toBe(true);
        }),
        { seed: 555, numRuns: 200 },
      );
    },
  );

  it("同じ状態なら変わっていないと判定する", () => {
    fc.assert(
      fc.property(draftSourceArb, (state) => {
        expect(hasDraftSourceChanged({ ...state }, state)).toBe(false);
      }),
      { seed: 555 },
    );
  });
});

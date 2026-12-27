import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render } from "@testing-library/react-native";
import * as fc from "fast-check";
import { STORAGE_KEYS } from "@/shared/services/storage";
import { PLAYBACK_RATES, usePracticeStore } from "@/stores/practice";
import type { PracticePhrase } from "@/shared/types/models";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { buildPracticeDraft } from "@/features/practice/lib/practiceDraft";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";
import { PracticeDraftKeeper } from "../PracticeDraftKeeper";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

const KEY = STORAGE_KEYS.PRACTICE_DRAFT;
const PHRASE: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "フレーズの動画",
  name: "イントロ",
  startSec: 10,
  endSec: 20,
  currentBpm: 80,
  targetBpm: 120,
  playbackRate: 0.75,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

const initialState = usePracticeStore.getState();
const store = () => usePracticeStore.getState();

async function settle() {
  await act(async () => {
    for (let i = 0; i < 100; i += 1) await Promise.resolve();
  });
}

type Operation = { label: string; run: () => void };

const pointArb = fc.oneof(fc.constant(null), fc.integer({ min: 0, max: 300 }));

// 停止→リセットのように、タイマーの操作が順に並ばないと現れない保存漏れがあるため多めに選ぶ
const timerOperationArbs: fc.Arbitrary<Operation>[] = [
  fc.constant({ label: "startPracticeTimer", run: () => store().startPracticeTimer() }),
  fc.constant({ label: "stopPracticeTimer", run: () => store().stopPracticeTimer() }),
  fc.constant({ label: "resetPracticeTimer", run: () => store().resetPracticeTimer() }),
  fc
    .integer({ min: 1, max: 30 * 60_000 })
    .map((ms) => ({ label: `advance(${ms}ms)`, run: () => jest.advanceTimersByTime(ms) })),
];

const operationArb: fc.Arbitrary<Operation> = fc.oneof(
  fc
    .tuple(fc.constantFrom("abc123def45", "zyx987wvu65"), fc.constantFrom("", "動画"))
    .map(([id, title]) => ({ label: `loadVideo(${id}, ${title})`, run: () => store().loadVideo(id, title) })),
  fc.constant({
    label: "startPhrasePractice",
    run: () => store().startPhrasePractice(PHRASE, todayGoalBpm(85)),
  }),
  fc.constant({ label: "clearVideo", run: () => store().clearVideo() }),
  fc
    .record({ pointA: pointArb, pointB: pointArb, enabled: fc.boolean() }, { requiredKeys: [] })
    .map((loop) => ({ label: `setABLoop(${JSON.stringify(loop)})`, run: () => store().setABLoop(loop) })),
  fc.integer({ min: 0, max: 300 }).map((time) => ({
    label: `addBookmark(${time})`,
    run: () =>
      store().addBookmark({
        id: `b${store().bookmarks.length}-${time}`,
        time,
        createdAt: "2026-09-01T00:00:00.000Z",
      }),
  })),
  fc.constant({
    label: "removeBookmark(先頭)",
    run: () => {
      const [first] = store().bookmarks;
      if (first) store().removeBookmark(first.id);
    },
  }),
  fc
    .constantFrom(...PLAYBACK_RATES)
    .map((rate) => ({ label: `setPlaybackRate(${rate})`, run: () => store().setPlaybackRate(rate) })),
  fc
    .integer({ min: BPM_MIN, max: BPM_MAX })
    .map((bpm) => ({ label: `setMetronomeBpm(${bpm})`, run: () => store().setMetronomeBpm(bpm) })),
  fc.constant({ label: "incrementCompletedReps", run: () => void store().incrementCompletedReps() }),
  fc.constant({ label: "decrementCompletedReps", run: () => void store().decrementCompletedReps() }),
  fc
    .constantFrom("attempt-1", "attempt-2")
    .map((id) => ({ label: `beginResultEntry(${id})`, run: () => void store().beginResultEntry(id) })),
  ...timerOperationArbs.map((arbitrary) => ({ arbitrary, weight: 4 })),
);

function withoutSavedAt(draft: ReturnType<typeof buildPracticeDraft>) {
  if (draft === null) return null;
  const { savedAt: _savedAt, ...rest } = draft;
  return rest;
}

async function storedDraft() {
  const json = await AsyncStorage.getItem(KEY);
  return json === null ? null : withoutSavedAt(JSON.parse(json));
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 8, 20, 12, 0) });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("練習の操作を1つずつ重ねても、端末の練習の続きは今の状態と一致する", () => {
  it("どの順に操作しても、各操作の後の保存内容が今の状態から作った内容と同じ", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(operationArb, { minLength: 1, maxLength: 30 }), async (operations) => {
        usePracticeStore.setState(initialState, true);
        await AsyncStorage.clear();
        const { unmount } = render(<PracticeDraftKeeper />);
        try {
          await settle();
          for (const operation of operations) {
            act(operation.run);
            await settle();
            expect(await storedDraft()).toEqual(withoutSavedAt(buildPracticeDraft(store(), new Date())));
          }
        } finally {
          unmount();
        }
      }),
      { seed: 555, numRuns: 200 },
    );
  });
});

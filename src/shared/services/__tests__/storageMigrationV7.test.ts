import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as fc from "fast-check";
import {
  isGraduated,
  previewNextTargetBpm,
  resolveCurrentBpm,
  resolveTodayProgress,
} from "@/features/practice/lib/progression";
import { summarizePhraseProgress } from "@/features/progress/lib/phraseProgress";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import type { PhraseAttempt } from "@/shared/types/models";
import { SCHEMA_VERSION, STORAGE_KEYS, getPhraseAttempts, getPracticePhrases, migrateIfNeeded } from "../storage";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

type LegacyPhrase = {
  id: string;
  currentBpm: unknown;
  targetBpm: number;
  initialBpm?: number;
  graduatedAt?: string;
  updatedAt?: string;
};

function legacyPhrase(overrides: Partial<LegacyPhrase> = {}) {
  return {
    id: "p",
    videoId: "abc123def45",
    videoTitle: "テスト動画",
    name: "イントロ",
    startSec: 10,
    endSec: 20,
    currentBpm: 100,
    targetBpm: 140,
    playbackRate: 1,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    ...overrides,
  };
}

function attempt(day: number, bpm: number, result: PhraseAttempt["result"] = "ok"): PhraseAttempt {
  return { id: `a${day}-${bpm}-${result}`, phraseId: "p", date: new Date(2026, 8, day, 12).toISOString(), bpm, result };
}

async function seedV6(phrases: unknown[], attempts: unknown[]): Promise<void> {
  await AsyncStorage.clear();
  await AsyncStorage.multiSet([
    [STORAGE_KEYS.SCHEMA_VERSION, "6"],
    [STORAGE_KEYS.PRACTICE_PHRASES, JSON.stringify(phrases)],
    [STORAGE_KEYS.PHRASE_ATTEMPTS, JSON.stringify(attempts)],
  ]);
}

async function rawPhrases(): Promise<Record<string, unknown>[]> {
  return JSON.parse((await AsyncStorage.getItem(STORAGE_KEYS.PRACTICE_PHRASES))!);
}

const setItemMock = AsyncStorage.setItem as jest.MockedFunction<typeof AsyncStorage.setItem>;
const originalSetItemImpl = setItemMock.getMockImplementation()!;

afterEach(() => {
  setItemMock.mockImplementation(originalSetItemImpl);
  jest.restoreAllMocks();
});

describe("バージョン7への移行（保存時のBPMを必須にし、到達BPMと卒業日時を保存しない）", () => {
  it.each<[string, Partial<LegacyPhrase>, PhraseAttempt[], number]>([
    ["保存時のBPMがあり、記録で到達BPMまで上がっている", { initialBpm: 80 }, [attempt(2, 100)], 80],
    ["保存時のBPMがあり、記録が欠けている", { initialBpm: 80 }, [attempt(2, 90)], 100],
    ["保存時のBPMが無く、記録も無い", {}, [], 100],
    ["保存時のBPMが無く、到達BPMより遅い記録しか無い", {}, [attempt(2, 90)], 100],
    ["保存時のBPMが無く、弾けていない記録しか無い", {}, [attempt(2, 120, "ng")], 100],
    ["保存時のBPMが無く、最初の記録から到達BPMまで上がっている", { updatedAt: "2026-09-05T03:00:00.000Z" }, [attempt(5, 100), attempt(2, 85)], 85],
    ["保存時のBPMが無く、最初の記録が到達BPMより速い失敗", {}, [attempt(2, 120, "ng"), attempt(3, 100)], 100],
    ["保存時のBPMが無く、到達BPMが一度も上がっていなければ、遅い失敗が先にあっても", {}, [attempt(2, 60, "ng"), attempt(3, 100)], 100],
    ["到達BPMの更新だけが止まり、記録の方が速い", { initialBpm: 100 }, [attempt(2, 110)], 100],
  ])("%s", async (_label, overrides, attempts, expected) => {
    await seedV6([legacyPhrase({ ...overrides, graduatedAt: "2026-09-05T00:00:00.000Z" })], attempts);

    const { currentBpm: _currentBpm, ...rest } = legacyPhrase({ updatedAt: overrides.updatedAt ?? "2026-09-01T00:00:00.000Z" });
    expect(await getPracticePhrases()).toEqual([{ ...rest, initialBpm: expected }]);
    expect(await rawPhrases()).toEqual([{ ...rest, initialBpm: expected }]);
    expect(await AsyncStorage.getItem(STORAGE_KEYS.SCHEMA_VERSION)).toBe(String(SCHEMA_VERSION));
  });

  it("保存100・目標140で1日目に遅く弾いて「弾けた 90」なら、予告も2日目の目標も100で、開始も100になる", async () => {
    await seedV6([legacyPhrase()], [attempt(1, 90)]);

    const [phrase] = await getPracticePhrases();
    const attempts = await getPhraseAttempts();
    expect(previewNextTargetBpm(phrase, [], attempts[0], new Date(2026, 8, 1, 12))).toBe(100);
    expect(resolveTodayProgress(phrase, attempts, new Date(2026, 8, 2, 12)).targetBeforeToday).toBe(100);
    expect(summarizePhraseProgress(phrase, attempts).startBpm).toBe(100);
  });

  it("目標以上で弾けた記録が欠けた卒業済みフレーズは、卒業日が移行前のままで、もう一度弾いても前進しない", async () => {
    await seedV6(
      [legacyPhrase({ currentBpm: 145, graduatedAt: "2026-09-05T00:00:00.000Z", updatedAt: "2026-09-08T00:00:00.000Z" })],
      [],
    );

    const [phrase] = await getPracticePhrases();
    expect(summarizePhraseProgress(phrase, []).graduatedAt).toBe("2026-09-05T00:00:00.000Z");
    expect(summarizePhraseProgress(phrase, [attempt(20, 145)]).graduatedAt).toBe("2026-09-05T00:00:00.000Z");
  });

  it("どんな記録でも、到達BPMと卒業しているかは移行の前後で変わらない", async () => {
    const bpmArb = fc.integer({ min: BPM_MIN, max: BPM_MAX });
    const phrasesArb = fc.array(
      fc.record(
        { currentBpm: bpmArb, targetBpm: bpmArb, initialBpm: bpmArb },
        { requiredKeys: ["currentBpm", "targetBpm"] },
      ),
      { minLength: 1, maxLength: 4 },
    );
    const attemptsArb = fc.array(
      fc.record({
        phraseId: fc.constantFrom("p0", "p1", "p2", "p3", "deleted"),
        day: fc.integer({ min: 1, max: 28 }),
        bpm: bpmArb,
        result: fc.constantFrom<PhraseAttempt["result"]>("ok", "partial", "ng"),
      }),
      { maxLength: 12 },
    );
    await fc.assert(
      fc.asyncProperty(phrasesArb, attemptsArb, async (specs, attemptSpecs) => {
        const attempts = attemptSpecs.map(({ day, phraseId, bpm, result }, i) => ({
          ...attempt(day, bpm, result),
          id: `a${i}`,
          phraseId,
        }));
        await seedV6(specs.map((spec, i) => legacyPhrase({ id: `p${i}`, ...spec })), attempts);

        const phrases = await getPracticePhrases();

        expect(phrases).toHaveLength(specs.length);
        phrases.forEach((phrase, i) => {
          const { currentBpm, targetBpm } = specs[i];
          const own = attempts.filter((a) => a.phraseId === phrase.id);
          const reachedBefore = Math.max(currentBpm, ...own.filter((a) => a.result === "ok").map((a) => a.bpm));
          const reachedAfter = resolveCurrentBpm(phrase, own);
          expect(reachedAfter).toBe(reachedBefore);
          expect(isGraduated(reachedAfter, phrase.targetBpm)).toBe(isGraduated(reachedBefore, targetBpm));
          expect(phrase.initialBpm).toBeLessThanOrEqual(reachedAfter);
        });
      }),
    );
  });

  it.each([STORAGE_KEYS.PRACTICE_PHRASES, STORAGE_KEYS.SCHEMA_VERSION])(
    "%s の書き込みで止まっても、再実行で1回で終わったときと同じ結果になる",
    async (failingKey) => {
      const phrases = [legacyPhrase(), legacyPhrase({ id: "q", initialBpm: 70, currentBpm: 90 })];
      const attempts = [attempt(2, 85), attempt(3, 100)];
      await seedV6(phrases, attempts);
      const expected = await getPracticePhrases();

      await seedV6(phrases, attempts);
      setItemMock.mockImplementation((key, value) =>
        key === failingKey ? Promise.reject(new Error("disk full")) : originalSetItemImpl(key, value),
      );
      await expect(getPracticePhrases()).rejects.toThrow("disk full");
      expect(await AsyncStorage.getItem(STORAGE_KEYS.SCHEMA_VERSION)).toBe("6");

      setItemMock.mockImplementation(originalSetItemImpl);
      expect(await getPracticePhrases()).toEqual(expected);
    },
  );

  it("練習結果が読めない・一部が壊れているときは、読める記録だけで到達BPMを保つ", async () => {
    await seedV6([legacyPhrase({ initialBpm: 80 })], [{ ...attempt(2, 100), date: "yesterday" }, attempt(3, 90)]);
    expect((await getPracticePhrases())[0].initialBpm).toBe(100);

    await seedV6([legacyPhrase({ initialBpm: 80 })], []);
    await AsyncStorage.setItem(STORAGE_KEYS.PHRASE_ATTEMPTS, "{broken");
    expect((await getPracticePhrases())[0].initialBpm).toBe(100);
  });

  it("到達BPMが読めないフレーズは変えずに、ほかの形式違反と同じく退避キーへ移す", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    const broken = legacyPhrase({ id: "broken", currentBpm: "速い" });
    await seedV6([broken, legacyPhrase()], []);

    await migrateIfNeeded();
    expect((await rawPhrases())[0]).toEqual(broken);

    expect((await getPracticePhrases()).map((p) => p.id)).toEqual(["p"]);
    const dropped = (await AsyncStorage.getAllKeys()).filter((key) => key.includes("__dropped_"));
    expect(dropped).toHaveLength(1);
  });
});

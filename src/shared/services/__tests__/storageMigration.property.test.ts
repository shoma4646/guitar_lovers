import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as fc from "fast-check";
import {
  STORAGE_KEYS,
  getPhraseAttempts,
  getPracticePhrases,
  getPracticeSessions,
} from "../storage";
import { practicePhraseSchema } from "@/shared/lib/schemas/practicePhrase";
import { phraseAttemptSchema } from "@/shared/lib/schemas/phraseAttempt";
import { practiceSessionSchema } from "@/shared/lib/schemas/practiceSession";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { PLAYBACK_RATES } from "@/shared/constants/playback";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

const DATE_FIELDS = ["createdAt", "updatedAt", "archivedAt", "graduatedAt", "date"];

const isoDateTimeArb = fc
  .tuple(
    fc.date({ min: new Date("2000-01-01T00:00:00.000Z"), max: new Date("2099-12-31T23:59:59.999Z"), noInvalidDate: true }),
    fc.boolean(),
  )
  .map(([date, withoutMillis]) => {
    const iso = date.toISOString();
    return withoutMillis ? iso.replace(/\.\d{3}Z$/, "Z") : iso;
  });

const bpmArb = fc.integer({ min: BPM_MIN, max: BPM_MAX });

const videoIdArb = fc
  .array(fc.constantFrom(..."ABCXYZabcxyz0189_-".split("")), { minLength: 11, maxLength: 11 })
  .map((chars) => chars.join(""));

const phraseArb = fc
  .record(
    {
      id: fc.string(),
      videoId: videoIdArb,
      videoTitle: fc.string(),
      name: fc.string(),
      startSec: fc.double({ min: 0, max: 36000, noNaN: true }),
      lengthSec: fc.double({ min: 0.1, max: 600, noNaN: true }),
      currentBpm: bpmArb,
      targetBpm: bpmArb,
      playbackRate: fc.constantFrom(...PLAYBACK_RATES),
      createdAt: isoDateTimeArb,
      updatedAt: isoDateTimeArb,
      archivedAt: isoDateTimeArb,
      initialBpm: bpmArb,
      graduatedAt: isoDateTimeArb,
    },
    {
      requiredKeys: [
        "id",
        "videoId",
        "videoTitle",
        "name",
        "startSec",
        "lengthSec",
        "currentBpm",
        "targetBpm",
        "playbackRate",
        "createdAt",
        "updatedAt",
      ],
    },
  )
  .map(({ lengthSec, ...phrase }) => ({ ...phrase, endSec: phrase.startSec + lengthSec }));

const attemptArb = fc.record(
  {
    id: fc.string(),
    phraseId: fc.string(),
    date: isoDateTimeArb,
    bpm: bpmArb,
    result: fc.constantFrom("ok", "partial", "ng"),
    reps: fc.integer({ min: 1, max: 1000 }),
  },
  { requiredKeys: ["id", "phraseId", "date", "bpm", "result"] },
);

const sessionArb = fc.record(
  {
    id: fc.string(),
    date: isoDateTimeArb,
    duration: fc.double({ min: 0.001, max: 100000, noNaN: true }),
    videoUrl: fc.string(),
    videoId: fc.string(),
    videoTitle: fc.string(),
    notes: fc.string(),
  },
  { requiredKeys: ["id", "date", "duration"] },
);

const legacyVersionArb = fc.constantFrom(null, "1", "2", "3", "4");

function normalizeDates(item: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(item).map(([key, value]) => [
      key,
      DATE_FIELDS.includes(key) && typeof value === "string" ? new Date(value).toISOString() : value,
    ]),
  );
}

async function quarantinedKeys(): Promise<string[]> {
  const keys = await AsyncStorage.getAllKeys();
  return keys.filter((key) => key.includes("__dropped_") || key.includes("__corrupt_"));
}

describe("旧版で保存された正しいデータは移行を通しても変わらない", () => {
  it("生成したデータは今のスキーマを満たす", () => {
    fc.assert(
      fc.property(phraseArb, attemptArb, sessionArb, (phrase, attempt, session) => {
        expect(practicePhraseSchema.safeParse(phrase).success).toBe(true);
        expect(phraseAttemptSchema.safeParse(attempt).success).toBe(true);
        expect(practiceSessionSchema.safeParse(session).success).toBe(true);
      }),
    );
  });

  it("旧版の版番号で保存したフレーズ・練習結果・練習セッションが、読み直しても同じ値で返る", async () => {
    await fc.assert(
      fc.asyncProperty(
        legacyVersionArb,
        fc.array(phraseArb, { maxLength: 5 }),
        fc.array(attemptArb, { maxLength: 5 }),
        fc.array(sessionArb, { maxLength: 5 }),
        async (version, phrases, attempts, sessions) => {
          await AsyncStorage.clear();
          await AsyncStorage.multiSet([
            ...(version === null ? [] : [[STORAGE_KEYS.SCHEMA_VERSION, version] as [string, string]]),
            [STORAGE_KEYS.PRACTICE_PHRASES, JSON.stringify(phrases)],
            [STORAGE_KEYS.PHRASE_ATTEMPTS, JSON.stringify(attempts)],
            [STORAGE_KEYS.PRACTICE_SESSIONS, JSON.stringify(sessions)],
          ]);

          const loadedPhrases = await getPracticePhrases();
          const loadedAttempts = await getPhraseAttempts();
          const loadedSessions = await getPracticeSessions();

          expect(await quarantinedKeys()).toEqual([]);
          expect(loadedPhrases.map((p) => p.id)).toEqual(phrases.map((p) => p.id));
          expect(loadedAttempts.map((a) => a.id)).toEqual(attempts.map((a) => a.id));
          expect(loadedSessions.map((s) => s.id)).toEqual(sessions.map((s) => s.id));
          expect(loadedPhrases.map(normalizeDates)).toEqual(phrases.map(normalizeDates));
          expect(loadedAttempts.map(normalizeDates)).toEqual(attempts.map(normalizeDates));
          expect(loadedSessions.map(normalizeDates)).toEqual(sessions.map(normalizeDates));
        },
      ),
    );
  });
});

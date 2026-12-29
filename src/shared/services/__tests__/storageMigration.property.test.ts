import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as fc from "fast-check";
import {
  STORAGE_KEYS,
  getFavoriteVideos,
  getPhraseAttempts,
  getPracticePhrases,
  getPracticeSessions,
  getRecentVideos,
} from "../storage";
import { practicePhraseSchema } from "@/shared/lib/schemas/practicePhrase";
import { phraseAttemptSchema } from "@/shared/lib/schemas/phraseAttempt";
import { practiceSessionSchema } from "@/shared/lib/schemas/practiceSession";
import { favoriteVideoSchema } from "@/shared/lib/schemas/favoriteVideo";
import { recentVideoSchema } from "@/shared/lib/schemas/recentVideo";
import { isYouTubeVideoId } from "@/shared/lib/schemas/youtubeVideoId";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { PLAYBACK_RATES } from "@/shared/constants/playback";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

const DATE_FIELDS = ["createdAt", "updatedAt", "archivedAt", "graduatedAt", "date", "addedAt", "lastWatchedAt"];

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

/** バージョン6までのフレーズ（到達BPMを保存し、保存時のBPMと卒業日時は任意） */
const legacyPhraseArb = fc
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
    videoId: videoIdArb,
    notes: fc.string(),
  },
  { requiredKeys: ["id", "date", "duration"] },
);

/** バージョン5までは検査しなかった練習セッションの動画まわりの項目（任意の文字列） */
const legacySessionArb = fc
  .tuple(
    sessionArb,
    fc.record(
      { videoUrl: fc.string(), videoId: fc.oneof(videoIdArb, fc.string()), videoTitle: fc.string() },
      { requiredKeys: [] },
    ),
  )
  .map(([session, legacyFields]) => ({ ...session, ...legacyFields }));

/** バージョン5までは任意の文字列だった日時の、解釈できる書き方（時差付き・ミリ秒なし） */
const legacyDateTimeArb = fc
  .tuple(isoDateTimeArb, fc.constantFrom("Z", "+09:00", "-05:00"))
  .map(([iso, zone]) => (zone === "Z" ? iso : iso.replace(/Z$/, zone)));

const favoriteArb = fc.record({
  id: fc.string(),
  videoId: videoIdArb,
  title: fc.string(),
  addedAt: legacyDateTimeArb,
});

const recentArb = fc.record({
  videoId: videoIdArb,
  title: fc.string(),
  lastWatchedAt: legacyDateTimeArb,
});

const versionsUpTo5 = [null, "1", "2", "3", "4", "5"];
const versionUpTo5Arb = fc.constantFrom(...versionsUpTo5);
const versionUpTo6Arb = fc.constantFrom(...versionsUpTo5, "6");

function sortedJson(items: Record<string, unknown>[]): string[] {
  return items.map((item) => JSON.stringify(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))).sort();
}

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
      fc.property(attemptArb, sessionArb, (attempt, session) => {
        expect(phraseAttemptSchema.safeParse(attempt).success).toBe(true);
        expect(practiceSessionSchema.safeParse(session).success).toBe(true);
      }),
    );
  });

  it("旧版の版番号で保存したお気に入り・最近見た動画が、日時をISO 8601（UTC）にそろえて全件返る", async () => {
    await fc.assert(
      fc.asyncProperty(
        versionUpTo5Arb,
        fc.array(favoriteArb, { maxLength: 5 }),
        fc.array(recentArb, { maxLength: 5 }),
        async (version, favorites, recents) => {
          await AsyncStorage.clear();
          await AsyncStorage.multiSet([
            ...(version === null ? [] : [[STORAGE_KEYS.SCHEMA_VERSION, version] as [string, string]]),
            [STORAGE_KEYS.FAVORITE_VIDEOS, JSON.stringify(favorites)],
            [STORAGE_KEYS.RECENT_VIDEOS, JSON.stringify(recents)],
          ]);

          const loadedFavorites = await getFavoriteVideos();
          const loadedRecents = await getRecentVideos();

          expect(await quarantinedKeys()).toEqual([]);
          expect(loadedFavorites).toEqual(favorites.map(normalizeDates));
          expect(loadedRecents).toEqual(recents.map(normalizeDates));
          for (const favorite of loadedFavorites) {
            expect(favoriteVideoSchema.safeParse(favorite).success).toBe(true);
          }
          for (const recent of loadedRecents) {
            expect(recentVideoSchema.safeParse(recent).success).toBe(true);
          }
        },
      ),
    );
  });

  it("旧版の練習セッションは1件も退避されず、形式に合う動画IDだけが残り、使っていない項目は消える", async () => {
    await fc.assert(
      fc.asyncProperty(
        versionUpTo5Arb,
        fc.array(legacySessionArb, { maxLength: 5 }),
        async (version, sessions) => {
          await AsyncStorage.clear();
          await AsyncStorage.multiSet([
            ...(version === null ? [] : [[STORAGE_KEYS.SCHEMA_VERSION, version] as [string, string]]),
            [STORAGE_KEYS.PRACTICE_SESSIONS, JSON.stringify(sessions)],
          ]);

          const loaded = await getPracticeSessions();

          expect(await quarantinedKeys()).toEqual([]);
          expect(loaded.map(normalizeDates)).toEqual(
            sessions.map(({ videoUrl: _videoUrl, videoTitle: _videoTitle, videoId, ...rest }) =>
              normalizeDates(
                videoId !== undefined && isYouTubeVideoId(videoId) ? { ...rest, videoId } : rest,
              ),
            ),
          );
        },
      ),
    );
  });

  it("旧版の版番号で保存したフレーズ・練習結果・練習セッションが、BPMの持ち方のほかは同じ値で返る", async () => {
    await fc.assert(
      fc.asyncProperty(
        versionUpTo6Arb,
        fc.array(legacyPhraseArb, { maxLength: 5 }),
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
          expect(loadedAttempts).toHaveLength(attempts.length);
          expect(loadedSessions.map((s) => s.id)).toEqual(sessions.map((s) => s.id));
          expect(loadedPhrases.map(({ initialBpm: _initialBpm, ...rest }) => normalizeDates(rest))).toEqual(
            phrases.map(({ initialBpm: _initialBpm, currentBpm: _currentBpm, graduatedAt, ...rest }, i) => {
              const isGraduatedFromStart = loadedPhrases[i].initialBpm >= rest.targetBpm;
              return normalizeDates(isGraduatedFromStart && graduatedAt ? { ...rest, updatedAt: graduatedAt } : rest);
            }),
          );
          for (const phrase of loadedPhrases) {
            expect(practicePhraseSchema.safeParse(phrase).success).toBe(true);
          }
          // 月ごとの枠に分かれて並びが変わるため、並びを問わず比べる
          expect(sortedJson(loadedAttempts.map(normalizeDates))).toEqual(sortedJson(attempts.map(normalizeDates)));
          expect(loadedSessions.map(normalizeDates)).toEqual(sessions.map(normalizeDates));
        },
      ),
    );
  });
});

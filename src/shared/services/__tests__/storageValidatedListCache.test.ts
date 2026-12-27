// jest.mockのfactoryから参照するため、対象モジュールより先にimportしておく必要がある
import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  SCHEMA_VERSION,
  STORAGE_KEYS,
  getPhraseAttempts,
  getPracticePhrases,
  getPracticeSessions,
  recordPhraseResult,
  savePracticeSession,
} from "../storage";
import { phraseAttemptSchema } from "@/shared/lib/schemas/phraseAttempt";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

const phrase: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "テスト動画",
  name: "フレーズ",
  startSec: 10,
  endSec: 20,
  currentBpm: 80,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

function makeAttempts(count: number, idPrefix = "a"): PhraseAttempt[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${idPrefix}${i}`,
    phraseId: phrase.id,
    date: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(),
    bpm: 80,
    result: "partial",
  }));
}

async function seed(attempts: unknown[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.SCHEMA_VERSION, String(SCHEMA_VERSION));
  await AsyncStorage.setItem(STORAGE_KEYS.PRACTICE_PHRASES, JSON.stringify([phrase]));
  await AsyncStorage.setItem(STORAGE_KEYS.PHRASE_ATTEMPTS, JSON.stringify(attempts));
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.spyOn(console, "warn").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("検証済みの一覧の再利用", () => {
  it("記録1件のあとに一覧を読み直しても、新しい1件分しか検証しない", async () => {
    await seed(makeAttempts(50));
    await getPhraseAttempts();
    const safeParse = jest.spyOn(phraseAttemptSchema, "safeParse");

    await recordPhraseResult({ ...makeAttempts(1, "new")[0], result: "ok", bpm: 85 });
    const attempts = await getPhraseAttempts();

    expect(safeParse).toHaveBeenCalledTimes(1);
    expect(attempts).toHaveLength(51);
    expect(attempts[0].id).toBe("new0");
    expect((await getPracticePhrases())[0].currentBpm).toBe(85);
  });

  it("保存領域が直接別の内容に書き換えられたら、次の読み出しで検証し直す", async () => {
    await seed(makeAttempts(3));
    await getPhraseAttempts();
    const safeParse = jest.spyOn(phraseAttemptSchema, "safeParse");

    await AsyncStorage.setItem(STORAGE_KEYS.PHRASE_ATTEMPTS, JSON.stringify(makeAttempts(2, "other")));
    const attempts = await getPhraseAttempts();

    expect(safeParse).toHaveBeenCalledTimes(2);
    expect(attempts.map((a) => a.id)).toEqual(["other0", "other1"]);
  });

  it("一度読んだ後に壊れた要素が書き込まれても、従来どおり退避して残りを返す", async () => {
    await seed(makeAttempts(2));
    await getPhraseAttempts();

    const broken = { id: "broken", phraseId: phrase.id, bpm: "fast" };
    await AsyncStorage.setItem(STORAGE_KEYS.PHRASE_ATTEMPTS, JSON.stringify([...makeAttempts(2), broken]));
    const attempts = await getPhraseAttempts();

    expect(attempts.map((a) => a.id)).toEqual(["a0", "a1"]);
    const backupKeys = (await AsyncStorage.getAllKeys()).filter((k) =>
      k.startsWith(`${STORAGE_KEYS.PHRASE_ATTEMPTS}__dropped_`),
    );
    expect(backupKeys).toHaveLength(1);
    expect(JSON.parse((await AsyncStorage.getItem(backupKeys[0]))!)).toEqual([broken]);
    expect(await getPhraseAttempts()).toEqual(attempts);
  });

  it("移行で書き換えられた一覧は、検証し直した値を返す", async () => {
    await seed(makeAttempts(1));
    await getPhraseAttempts();

    await AsyncStorage.setItem(STORAGE_KEYS.SCHEMA_VERSION, "1");
    await AsyncStorage.setItem(
      STORAGE_KEYS.PHRASE_ATTEMPTS,
      JSON.stringify([{ ...makeAttempts(1)[0], bpm: 300 }]),
    );

    expect((await getPhraseAttempts())[0].bpm).toBe(240);
  });

  it("返した一覧や要素を書き換えても、次の読み出しの結果は変わらない", async () => {
    await seed(makeAttempts(2));
    const first = await getPhraseAttempts();
    const expected = structuredClone(first);

    first.push(makeAttempts(1, "pushed")[0]);
    first[0].bpm = 200;
    const second = await getPhraseAttempts();
    second.reverse();
    second[1].result = "ng";

    expect(await getPhraseAttempts()).toEqual(expected);
  });

  it("保存に渡した値を後から書き換えても、保存済みの一覧は変わらない", async () => {
    await seed([]);
    const session = { id: "s1", date: "2026-09-01T00:00:00.000Z", duration: 600 };
    await savePracticeSession(session);

    session.duration = 1;
    (await getPracticeSessions())[0].duration = 2;

    expect(await getPracticeSessions()).toEqual([
      { id: "s1", date: "2026-09-01T00:00:00.000Z", duration: 600 },
    ]);
  });

  it("書き込み直後に読み直した値は、保存領域の内容を検証し直した値と一致する", async () => {
    await seed(makeAttempts(1));
    await recordPhraseResult({ ...makeAttempts(1, "new")[0], reps: undefined });
    const recalled = await getPhraseAttempts();

    await AsyncStorage.setItem(STORAGE_KEYS.PHRASE_ATTEMPTS, ` ${await AsyncStorage.getItem(STORAGE_KEYS.PHRASE_ATTEMPTS)}`);
    const revalidated = await getPhraseAttempts();

    expect(recalled).toStrictEqual(revalidated);
  });
});

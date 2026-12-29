import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { resolveCurrentBpm, resolveGraduatedAt } from "@/features/practice/lib/progression";
import { toLocalDay } from "@/shared/lib/localDay";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import {
  SCHEMA_VERSION,
  STORAGE_KEYS,
  StorageReadError,
  deletePracticePhrase,
  getPhraseAttempts,
  getPracticePhrases,
  phraseAttemptsKey,
  recordPhraseResult,
  undoPhraseResult,
} from "../storage";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

const LEGACY_KEY = STORAGE_KEYS.PHRASE_ATTEMPTS;
const setItemMock = AsyncStorage.setItem as jest.MockedFunction<typeof AsyncStorage.setItem>;
const originalSetItem = setItemMock.getMockImplementation()!;
const removeItemMock = AsyncStorage.removeItem as jest.MockedFunction<typeof AsyncStorage.removeItem>;
const originalRemoveItem = removeItemMock.getMockImplementation()!;

function phrase(id: string): PracticePhrase {
  return {
    id,
    videoId: "abc123def45",
    videoTitle: "テスト動画",
    name: id,
    startSec: 10,
    endSec: 20,
    initialBpm: 80,
    targetBpm: 100,
    playbackRate: 1,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
  };
}

function attempt(id: string, date: string, bpm = 85, phraseId = "p1"): PhraseAttempt {
  return { id, phraseId, date, bpm, result: "ok" };
}

const SEPTEMBER = attempt("sep", "2026-09-30T23:59:59.000Z", 90);
const OCTOBER = attempt("oct", "2026-10-01T00:00:00.000Z", 100);
const OCTOBER_OTHER = attempt("oct-other", "2026-10-05T00:00:00.000Z", 85, "p2");
const NOVEMBER = attempt("nov", "2026-11-15T12:00:00.000Z", 95);
const ALL = [NOVEMBER, OCTOBER_OTHER, OCTOBER, SEPTEMBER];

async function seed(version: number, entries: [string, unknown][]): Promise<void> {
  await AsyncStorage.clear();
  await AsyncStorage.multiSet([
    [STORAGE_KEYS.SCHEMA_VERSION, String(version)],
    [STORAGE_KEYS.PRACTICE_PHRASES, JSON.stringify([phrase("p1"), phrase("p2")])],
    ...entries.map(([key, value]): [string, string] => [key, JSON.stringify(value)]),
  ]);
  setItemMock.mockClear();
}

const seedMonthly = () =>
  seed(SCHEMA_VERSION, [
    [phraseAttemptsKey(SEPTEMBER.date), [SEPTEMBER]],
    [phraseAttemptsKey(OCTOBER.date), [OCTOBER_OTHER, OCTOBER]],
    [phraseAttemptsKey(NOVEMBER.date), [NOVEMBER]],
  ]);

async function attemptKeys(): Promise<string[]> {
  return (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(LEGACY_KEY)).sort();
}

const ids = (attempts: PhraseAttempt[]) => attempts.map((a) => a.id).sort();

beforeEach(() => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  setItemMock.mockImplementation(originalSetItem);
  removeItemMock.mockImplementation(originalRemoveItem);
  jest.restoreAllMocks();
});

describe("練習結果の月ごとの枠", () => {
  it("記録・取り消しでは、その記録の月の枠だけを書き換える", async () => {
    await seedMonthly();
    const added = attempt("new", "2026-10-20T00:00:00.000Z");

    await recordPhraseResult(added);
    await undoPhraseResult(added);

    const october = phraseAttemptsKey(OCTOBER.date);
    expect(setItemMock.mock.calls.map(([key]) => key)).toEqual([october, october]);
    expect(ids(await getPhraseAttempts())).toEqual(ids(ALL));
  });

  it("新しい月の記録から順に返す", async () => {
    await seedMonthly();
    expect((await getPhraseAttempts()).map((a) => a.id)).toEqual(["nov", "oct-other", "oct", "sep"]);
  });

  it("月をまたいで同じIDを再送しても、新しい内容の1件だけが残る", async () => {
    await seedMonthly();
    await recordPhraseResult({ ...SEPTEMBER, date: "2026-10-01T00:00:10.000Z" });

    const saved = (await getPhraseAttempts()).filter((a) => a.id === SEPTEMBER.id);
    expect(saved.map((a) => a.date)).toEqual(["2026-10-01T00:00:10.000Z"]);
    expect(await attemptKeys()).not.toContain(phraseAttemptsKey(SEPTEMBER.date));
  });

  it("フレーズを消すと、全ての月からその記録が消え、空になった月の枠も消える", async () => {
    await seedMonthly();
    await deletePracticePhrase("p1");

    expect(ids(await getPhraseAttempts())).toEqual(["oct-other"]);
    expect(await attemptKeys()).toEqual([phraseAttemptsKey(OCTOBER.date)]);
  });

  it("1年に15,000件を記録しても、1回に書く文字列は512KB以下に収まる", async () => {
    const start = Date.UTC(2026, 0, 1);
    const many = Array.from({ length: 15_000 }, (_, i) => ({
      ...attempt(`00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, new Date(start + i * 35 * 60_000).toISOString()),
      reps: 10,
      goalBpm: 90,
    }));
    await seed(8, [[LEGACY_KEY, many]]);
    await recordPhraseResult(attempt("new", "2026-12-31T00:00:00.000Z"));

    expect(await getPhraseAttempts()).toHaveLength(15_001);
    expect(Math.max(...setItemMock.mock.calls.map(([, value]) => value.length))).toBeLessThanOrEqual(512 * 1024);
  });

  it("キーの一覧を読めないときは、空の一覧にせずエラーにし、記録も書かない", async () => {
    await seedMonthly();
    const failOnce = () =>
      (AsyncStorage.getAllKeys as jest.Mock).mockImplementationOnce(() => Promise.reject(new Error("disk error")));
    failOnce();

    await expect(getPhraseAttempts()).rejects.toBeInstanceOf(StorageReadError);
    failOnce();
    await expect(recordPhraseResult(attempt("new", NOVEMBER.date))).rejects.toBeInstanceOf(StorageReadError);
    expect(setItemMock).not.toHaveBeenCalled();
  });
});

describe("バージョン8までの1つの枠からの移し替え（練習結果を月ごとの枠に分ける）", () => {
  it("全件が月ごとの枠に分かれ、到達BPM・卒業日・練習した日が変わらない", async () => {
    await seed(8, [[LEGACY_KEY, ALL]]);
    const migrated = await getPhraseAttempts();

    expect(await attemptKeys()).toEqual([SEPTEMBER, OCTOBER, NOVEMBER].map((a) => phraseAttemptsKey(a.date)));
    expect(migrated).toHaveLength(ALL.length);
    expect(migrated).toEqual(expect.arrayContaining(ALL));
    const own = (attempts: PhraseAttempt[]) => attempts.filter((a) => a.phraseId === "p1");
    expect(resolveCurrentBpm(phrase("p1"), own(migrated))).toBe(resolveCurrentBpm(phrase("p1"), own(ALL)));
    expect(resolveGraduatedAt(phrase("p1"), own(migrated))).toBe(OCTOBER.date);
    const days = (attempts: PhraseAttempt[]) => attempts.map((a) => toLocalDay(new Date(a.date))).sort();
    expect(days(migrated)).toEqual(days(ALL));
  });

  it("壊れた要素は退避し、残りを分ける", async () => {
    await seed(8, [[LEGACY_KEY, [NOVEMBER, { id: "broken" }, SEPTEMBER]]]);

    expect(ids(await getPhraseAttempts())).toEqual(["nov", "sep"]);
    const [dropped] = (await attemptKeys()).filter((key) => key.includes("__dropped_"));
    expect(JSON.parse((await AsyncStorage.getItem(dropped))!)).toEqual([{ id: "broken" }]);
  });

  it.each([1, 2, 3, 4])("%i回目の書き込みに失敗しても、再実行で重複も欠けもなく完了する", async (failAt) => {
    await seed(8, [[LEGACY_KEY, ALL]]);
    let count = 0;
    setItemMock.mockImplementation((key, value) => {
      count += 1;
      return count === failAt ? Promise.reject(new Error("disk full")) : originalSetItem(key, value);
    });

    await expect(getPhraseAttempts()).rejects.toThrow("disk full");

    const migrated = await getPhraseAttempts();
    expect(migrated).toHaveLength(ALL.length);
    expect(ids(migrated)).toEqual(ids(ALL));
    expect(await attemptKeys()).not.toContain(LEGACY_KEY);
  });

  it("元の枠が大きすぎて読めなくても、読めないのは練習結果だけで、元の枠は残る", async () => {
    await seed(8, [[LEGACY_KEY, ALL]]);
    const getItem = AsyncStorage.getItem as jest.Mock;
    const original = getItem.getMockImplementation()!;
    getItem.mockImplementation((key: string) =>
      key === LEGACY_KEY ? Promise.reject(new Error("CursorWindow")) : original(key),
    );
    try {
      await expect(getPhraseAttempts()).rejects.toBeInstanceOf(StorageReadError);
      expect((await getPracticePhrases()).map((p) => p.id)).toEqual(["p1", "p2"]);
    } finally {
      getItem.mockImplementation(original);
    }
    expect(ids(await getPhraseAttempts())).toEqual(ids(ALL));
  });

  it("元の枠を消すのに失敗しても、再実行で完了する", async () => {
    await seed(8, [[LEGACY_KEY, ALL]]);
    removeItemMock.mockImplementationOnce(() => Promise.reject(new Error("disk error")));

    await expect(getPhraseAttempts()).rejects.toThrow("disk error");
    expect(await getPhraseAttempts()).toHaveLength(ALL.length);
  });
});

describe("月の枠ができた後に元の枠が残っているとき", () => {
  it("前の版のアプリで足した記録を、月の枠の記録を消さずに合わせる", async () => {
    const added = attempt("added-on-v8", "2026-11-20T00:00:00.000Z");
    await seedMonthly();
    await AsyncStorage.setItem(LEGACY_KEY, JSON.stringify([added, { ...NOVEMBER, bpm: 99 }]));

    const attempts = await getPhraseAttempts();

    expect(ids(attempts)).toEqual(ids([...ALL, added]));
    expect(attempts.find((a) => a.id === NOVEMBER.id)?.bpm).toBe(99);
    expect(await attemptKeys()).not.toContain(LEGACY_KEY);
  });

  it("元の枠のJSONが壊れていたら、その内容を1つだけ退避して月の枠を返す", async () => {
    await seedMonthly();
    await AsyncStorage.setItem(LEGACY_KEY, "{broken");

    expect(ids(await getPhraseAttempts())).toEqual(ids(ALL));
    const backups = (await attemptKeys()).filter((key) => key.includes("__corrupt_"));
    expect(backups).toHaveLength(1);
    expect(await AsyncStorage.getItem(backups[0])).toBe("{broken");
  });
});

describe("退避データの上限", () => {
  it("元のキーごとに新しい3件だけを残し、ほかのキーの退避データは消さない", async () => {
    const key = phraseAttemptsKey(NOVEMBER.date);
    const other = `${phraseAttemptsKey(OCTOBER.date)}__dropped_1`;
    await seed(SCHEMA_VERSION, [
      ...[1, 2, 3, 4].map((time): [string, unknown] => [`${key}__${time % 2 ? "dropped" : "corrupt"}_${time}`, []]),
      [other, []],
      [key, [NOVEMBER, { id: "broken" }]],
    ]);

    expect(ids(await getPhraseAttempts())).toEqual(["nov"]);

    const backups = (await attemptKeys()).filter((k) => k.startsWith(`${key}__`));
    expect(backups).toHaveLength(3);
    expect(backups).toEqual(expect.arrayContaining([`${key}__corrupt_4`, `${key}__dropped_3`]));
    expect(await attemptKeys()).toContain(other);
  });

  it("元の枠にたまっていた退避データも、移行のときに3件まで減らす", async () => {
    await seed(8, [
      [LEGACY_KEY, ALL],
      ...[1, 2, 3, 4, 5].map((time): [string, unknown] => [`${LEGACY_KEY}__corrupt_${time}`, []]),
    ]);
    await getPhraseAttempts();

    expect((await attemptKeys()).filter((k) => k.includes("__corrupt_"))).toEqual(
      [3, 4, 5].map((time) => `${LEGACY_KEY}__corrupt_${time}`),
    );
  });

  it("元の枠を書き直せない間は、読み出しを繰り返しても退避データが増えず、前の退避も消えない", async () => {
    const key = phraseAttemptsKey(NOVEMBER.date);
    await seed(SCHEMA_VERSION, [
      [`${key}__dropped_1`, ["前の退避"]],
      [key, [NOVEMBER, { id: "broken" }]],
    ]);
    setItemMock.mockImplementation((k, value) =>
      k === key ? Promise.reject(new Error("disk full")) : originalSetItem(k, value),
    );
    for (let i = 0; i < 5; i++) await expect(getPhraseAttempts()).rejects.toThrow("disk full");
    expect((await attemptKeys()).filter((k) => k.includes("__dropped_"))).toEqual([`${key}__dropped_1`]);

    setItemMock.mockImplementation(originalSetItem);
    expect(ids(await getPhraseAttempts())).toEqual(["nov"]);
    expect((await attemptKeys()).filter((k) => k.includes("__dropped_"))).toHaveLength(2);
  });

  it("端末の時計が戻っていても今の退避は消さず、同じ時刻の退避を上書きしない", async () => {
    const key = phraseAttemptsKey(NOVEMBER.date);
    const broken = [NOVEMBER, { id: "broken" }];
    await seed(SCHEMA_VERSION, [
      ...[100, 5000, 6000].map((time): [string, unknown] => [`${key}__dropped_${time}`, ["前の退避"]]),
      [key, broken],
    ]);
    jest.spyOn(Date, "now").mockReturnValue(100);
    await getPhraseAttempts();

    const backups = (await attemptKeys()).filter((k) => k.includes("__dropped_"));
    expect(backups).toEqual([101, 5000, 6000].map((time) => `${key}__dropped_${time}`));
    expect(JSON.parse((await AsyncStorage.getItem(`${key}__dropped_101`))!)).toEqual([{ id: "broken" }]);
  });

  it("古い退避データを消せなくても、読み出しは成功する", async () => {
    const key = phraseAttemptsKey(NOVEMBER.date);
    await seed(SCHEMA_VERSION, [
      ...[1, 2, 3].map((time): [string, unknown] => [`${key}__dropped_${time}`, []]),
      [key, [NOVEMBER, { id: "broken" }]],
    ]);
    removeItemMock.mockImplementationOnce(() => Promise.reject(new Error("disk error")));

    expect(ids(await getPhraseAttempts())).toEqual(["nov"]);
  });
});

describe("複数の月にまたがる削除の途中失敗", () => {
  it("フレーズは残り、再実行で全ての月から記録が消える", async () => {
    await seedMonthly();
    removeItemMock.mockImplementationOnce(() => Promise.reject(new Error("disk error")));

    await expect(deletePracticePhrase("p1")).rejects.toThrow("disk error");
    expect(ids(await getPhraseAttempts())).toEqual(ids(ALL));

    await deletePracticePhrase("p1");
    expect(ids(await getPhraseAttempts())).toEqual(["oct-other"]);
  });
});

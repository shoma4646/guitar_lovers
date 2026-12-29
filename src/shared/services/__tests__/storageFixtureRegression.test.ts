import fs from "fs";
import path from "path";
import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  SCHEMA_VERSION,
  STORAGE_KEYS,
  getFavoriteVideos,
  getMicPermissionRequestedAt,
  getPhraseAttempts,
  getPracticeDraft,
  getPracticePhrases,
  getPracticeSettings,
  getPracticeSessions,
  getRecentVideos,
  getStoreReviewRequestedAt,
  getTermsConsentedAt,
  getReminderSettings,
  getTunerSettings,
  phraseAttemptsKey,
} from "../storage";
import type { PhraseAttempt } from "@/shared/types/models";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

type DataKeyName = Exclude<keyof typeof STORAGE_KEYS, "SCHEMA_VERSION">;

type CamelTail<S extends string> = S extends `${infer Head}_${infer Rest}`
  ? `${Capitalize<Lowercase<Head>>}${CamelTail<Rest>}`
  : Capitalize<Lowercase<S>>;

type SnakeToCamel<S extends string> = S extends `${infer Head}_${infer Rest}`
  ? `${Lowercase<Head>}${CamelTail<Rest>}`
  : Lowercase<S>;

type FixtureField = SnakeToCamel<DataKeyName>;

type StorageFixture = { schemaVersion: number } & Record<FixtureField, unknown>;

const READERS: Record<FixtureField, () => Promise<unknown>> = {
  practiceSessions: getPracticeSessions,
  favoriteVideos: getFavoriteVideos,
  recentVideos: getRecentVideos,
  practicePhrases: getPracticePhrases,
  phraseAttempts: getPhraseAttempts,
  practiceDraft: getPracticeDraft,
  reminderSettings: getReminderSettings,
  tunerSettings: getTunerSettings,
  practiceSettings: getPracticeSettings,
  micPermissionRequestedAt: getMicPermissionRequestedAt,
  storeReviewRequestedAt: getStoreReviewRequestedAt,
  termsConsentedAt: getTermsConsentedAt,
};

function toFixtureField(keyName: DataKeyName): FixtureField {
  const [head, ...rest] = keyName.toLowerCase().split("_");
  return (head + rest.map((part) => part[0].toUpperCase() + part.slice(1)).join("")) as FixtureField;
}

const DATA_KEYS = (Object.keys(STORAGE_KEYS) as (keyof typeof STORAGE_KEYS)[])
  .filter((keyName): keyName is DataKeyName => keyName !== "SCHEMA_VERSION")
  .map((keyName) => ({ storageKey: STORAGE_KEYS[keyName], field: toFixtureField(keyName) }));

const FIXTURE_DIR = path.join(__dirname, "__fixtures__");

const fixtures = fs
  .readdirSync(FIXTURE_DIR)
  .filter((name) => /^storage-v\d+\.json$/.test(name))
  .map((name) => {
    const fixture = JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, name), "utf8")) as StorageFixture;
    return { name, fixture };
  });

/** 途中の版から増えた保存データと、増えた版。それより前の見本には無い */
const ADDED_IN_VERSION: Partial<Record<FixtureField, number>> = {
  practiceSettings: 12,
  storeReviewRequestedAt: 14,
  termsConsentedAt: 15,
};

/** 練習結果を月ごとの枠に分けて保存するようになった版 */
const MONTHLY_ATTEMPTS_VERSION = 9;

function toMonthlyEntries(attempts: PhraseAttempt[]): [string, string][] {
  const keys = [...new Set(attempts.map((a) => phraseAttemptsKey(a.date)))];
  return keys.map((key) => [key, JSON.stringify(attempts.filter((a) => phraseAttemptsKey(a.date) === key))]);
}

async function seed(fixture: StorageFixture): Promise<void> {
  await AsyncStorage.multiSet([
    [STORAGE_KEYS.SCHEMA_VERSION, String(fixture.schemaVersion)],
    ...DATA_KEYS.flatMap(({ storageKey, field }): [string, string][] =>
      field === "phraseAttempts" && fixture.schemaVersion >= MONTHLY_ATTEMPTS_VERSION
        ? toMonthlyEntries(fixture.phraseAttempts as PhraseAttempt[])
        : [[storageKey, JSON.stringify(fixture[field])]],
    ),
  ]);
}

async function readAll(): Promise<Record<string, unknown>> {
  const loaded: Record<string, unknown> = {};
  for (const { field } of DATA_KEYS) {
    loaded[field] = await READERS[field]();
  }
  return loaded;
}

async function quarantinedKeys(): Promise<string[]> {
  const keys = await AsyncStorage.getAllKeys();
  return keys.filter((key) => key.includes("__dropped_") || key.includes("__corrupt_"));
}

describe("過去の版で保存されたデータの見本を今の読み出し経路で読む", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("見本が1つ以上あり、今の版の見本も含まれている", () => {
    expect(fixtures.map(({ fixture }) => fixture.schemaVersion)).toContain(SCHEMA_VERSION);
  });

  it("保存キーごとの読み出し関数がそろっている", () => {
    expect(Object.keys(READERS).sort()).toEqual(DATA_KEYS.map(({ field }) => field).sort());
  });

  it.each(fixtures)("$name に保存キーの全種類の値がある（後の版で増えたものを除く）", ({ fixture }) => {
    const missing = DATA_KEYS.map(({ field }) => field).filter(
      (field) => fixture.schemaVersion >= (ADDED_IN_VERSION[field] ?? 0) && (fixture[field] === undefined || fixture[field] === null),
    );
    expect(missing).toEqual([]);
  });

  it.each(fixtures)("$name の全件が残り、退避キーが1つもできない", async ({ fixture }) => {
    await seed(fixture);

    const loaded = await readAll();

    expect(await quarantinedKeys()).toEqual([]);
    for (const { field } of DATA_KEYS) {
      const stored = fixture[field];
      if (Array.isArray(stored)) {
        expect({ field, length: (loaded[field] as unknown[]).length }).toEqual({ field, length: stored.length });
      }
    }
  });

  it.each(fixtures.filter(({ fixture }) => fixture.schemaVersion === SCHEMA_VERSION))(
    "今の版の見本（$name）はそのままの値で返る",
    async ({ fixture }) => {
      await seed(fixture);

      const { schemaVersion: _schemaVersion, ...expected } = fixture;
      const loaded = await readAll();
      const sortById = (value: unknown) =>
        [...(value as PhraseAttempt[])].sort((a, b) => a.id.localeCompare(b.id));
      expect({ ...loaded, phraseAttempts: sortById(loaded.phraseAttempts) }).toEqual({
        ...expected,
        phraseAttempts: sortById(expected.phraseAttempts),
      });
    },
  );
});

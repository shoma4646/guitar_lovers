import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  SCHEMA_VERSION,
  STORAGE_KEYS,
  getPhraseAttempts,
  getPracticePhrases,
  getPracticeSessions,
  getReminderSettings,
  phraseAttemptsKey,
} from "../storage";
import { DEFAULT_REMINDER_SETTINGS } from "@/shared/lib/schemas/reminderSettings";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

const VALID_VIDEO_ID = "abc123def45";

function rawPhrase(id: string, videoId: unknown = VALID_VIDEO_ID) {
  return {
    id,
    videoId,
    videoTitle: "テスト動画",
    name: `フレーズ${id}`,
    startSec: 10,
    endSec: 20,
    initialBpm: 80,
    targetBpm: 120,
    playbackRate: 1,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
  };
}

function rawAttempt(id: string, phraseId: string) {
  return { id, phraseId, date: "2026-09-02T00:00:00.000Z", bpm: 85, result: "ok" };
}

function isBackupKey(key: string): boolean {
  return key.includes("__corrupt_") || key.includes("__dropped_");
}

/** 退避キーへのsetItemだけを失敗させ続ける。戻り値で元の実装に戻す */
function failBackupWrites(): () => void {
  const setItem = AsyncStorage.setItem as jest.Mock;
  const original = setItem.getMockImplementation()!;
  setItem.mockImplementation(async (key: string, value: string) => {
    if (isBackupKey(key)) throw new Error("disk full");
    return original(key, value);
  });
  return () => setItem.mockImplementation(original);
}

async function backupContents(key: string): Promise<string[]> {
  const keys = (await AsyncStorage.getAllKeys()).filter(
    (k) => k.startsWith(`${key}__`) && isBackupKey(k),
  );
  return Promise.all(keys.map(async (k) => (await AsyncStorage.getItem(k))!));
}

type QuarantineCase = {
  name: string;
  /** 移行前の版。省略時は現行版（移行を通さず読み出しの退避だけを試す） */
  schemaVersion?: string;
  seed: Record<string, string>;
  read: () => Promise<unknown>;
  recovered: unknown;
  /** 書き込み回復後の、元キーごとの退避内容（生の文字列） */
  backups: Record<string, string[]>;
};

const brokenVideoPhrase = rawPhrase("broken", "dQw4w9WgX#t");
const zeroSession = { id: "zero", date: "2026-04-28T00:00:00.000Z", duration: 0 };
const okSession = { id: "s1", date: "2026-04-27T00:00:00.000Z", duration: 600 };
const notArray = JSON.stringify({ oops: true });
const invalidReminder = JSON.stringify({ enabled: "yes", timeOverride: null });

const cases: QuarantineCase[] = [
  {
    name: "JSONが壊れている",
    seed: { [STORAGE_KEYS.PRACTICE_PHRASES]: "{not json" },
    read: getPracticePhrases,
    recovered: [],
    backups: { [STORAGE_KEYS.PRACTICE_PHRASES]: ["{not json"] },
  },
  {
    name: "配列ではない",
    seed: { [phraseAttemptsKey("2026-09")]: notArray },
    read: getPhraseAttempts,
    recovered: [],
    backups: { [phraseAttemptsKey("2026-09")]: [notArray] },
  },
  {
    name: "配列の一部の要素が不正",
    seed: {
      [STORAGE_KEYS.PRACTICE_PHRASES]: JSON.stringify([rawPhrase("a"), { id: "broken" }]),
    },
    read: async () => (await getPracticePhrases()).map((p) => p.id),
    recovered: ["a"],
    backups: { [STORAGE_KEYS.PRACTICE_PHRASES]: [JSON.stringify([{ id: "broken" }])] },
  },
  {
    name: "1つの値として保存する設定が不正",
    seed: { [STORAGE_KEYS.REMINDER_SETTINGS]: invalidReminder },
    read: getReminderSettings,
    recovered: DEFAULT_REMINDER_SETTINGS,
    backups: { [STORAGE_KEYS.REMINDER_SETTINGS]: [invalidReminder] },
  },
  {
    name: "保存形式v4への移行（0秒の練習セッション）",
    schemaVersion: "3",
    seed: { [STORAGE_KEYS.PRACTICE_SESSIONS]: JSON.stringify([okSession, zeroSession]) },
    read: async () => (await getPracticeSessions()).map((s) => s.id),
    recovered: ["s1"],
    backups: { [STORAGE_KEYS.PRACTICE_SESSIONS]: [JSON.stringify([zeroSession])] },
  },
  {
    name: "保存形式v5への移行（動画IDが不正なフレーズとその練習結果）",
    schemaVersion: "4",
    seed: {
      [STORAGE_KEYS.PRACTICE_PHRASES]: JSON.stringify([rawPhrase("good"), brokenVideoPhrase]),
      [STORAGE_KEYS.PHRASE_ATTEMPTS]: JSON.stringify([
        rawAttempt("a-good", "good"),
        rawAttempt("a-broken", "broken"),
      ]),
    },
    read: async () => ({
      phrases: (await getPracticePhrases()).map((p) => p.id),
      attempts: (await getPhraseAttempts()).map((a) => a.id),
    }),
    recovered: { phrases: ["good"], attempts: ["a-good"] },
    backups: {
      [STORAGE_KEYS.PRACTICE_PHRASES]: [JSON.stringify([brokenVideoPhrase])],
      [STORAGE_KEYS.PHRASE_ATTEMPTS]: [JSON.stringify([rawAttempt("a-broken", "broken")])],
    },
  },
  {
    name: "保存形式v5への移行（練習結果の無いフレーズ）",
    schemaVersion: "4",
    seed: {
      [STORAGE_KEYS.PRACTICE_PHRASES]: JSON.stringify([rawPhrase("good"), brokenVideoPhrase]),
    },
    read: async () => (await getPracticePhrases()).map((p) => p.id),
    recovered: ["good"],
    backups: { [STORAGE_KEYS.PRACTICE_PHRASES]: [JSON.stringify([brokenVideoPhrase])] },
  },
];

describe("退避の書き込みに失敗したときの保存データ", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe.each(cases)("$name", (c) => {
    const initialVersion = c.schemaVersion ?? String(SCHEMA_VERSION);

    beforeEach(async () => {
      await AsyncStorage.setItem(STORAGE_KEYS.SCHEMA_VERSION, initialVersion);
      for (const [key, value] of Object.entries(c.seed)) {
        await AsyncStorage.setItem(key, value);
      }
    });

    it("読み出しがエラーになり、元の文字列と保存形式の版が変わらない", async () => {
      const restore = failBackupWrites();
      try {
        await expect(c.read()).rejects.toThrow("disk full");
      } finally {
        restore();
      }

      for (const [key, value] of Object.entries(c.seed)) {
        expect(await AsyncStorage.getItem(key)).toBe(value);
      }
      expect(await AsyncStorage.getItem(STORAGE_KEYS.SCHEMA_VERSION)).toBe(initialVersion);
      expect((await AsyncStorage.getAllKeys()).filter(isBackupKey)).toEqual([]);
    });

    it("書き込みが回復したら、次の読み出しで退避と正常分の返却が完了する", async () => {
      const restore = failBackupWrites();
      try {
        await expect(c.read()).rejects.toThrow("disk full");
      } finally {
        restore();
      }

      await expect(c.read()).resolves.toEqual(c.recovered);
      for (const [key, contents] of Object.entries(c.backups)) {
        expect(await backupContents(key)).toEqual(contents);
      }
      expect(await AsyncStorage.getItem(STORAGE_KEYS.SCHEMA_VERSION)).toBe(String(SCHEMA_VERSION));
    });
  });
});

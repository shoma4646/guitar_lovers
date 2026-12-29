import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { RecentVideo } from "@/shared/types/models";
import {
  SCHEMA_VERSION,
  STORAGE_KEYS,
  addRecentVideo,
  clearRecentVideos,
  deleteAllData,
  getFavoriteVideos,
  getRecentVideos,
  removeExpiredBackups,
  removeRecentVideo,
  restoreRecentVideo,
  updatePracticeSettings,
} from "../storage";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

const DAY_MS = 24 * 60 * 60 * 1000;

function recent(n: number): RecentVideo {
  return { videoId: `recent0000${n}`, title: `動画${n}`, lastWatchedAt: `2026-09-0${n}T00:00:00.000Z` };
}

const ids = async () => (await getRecentVideos()).map((v) => v.title);

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("最近視聴した動画の削除", () => {
  beforeEach(async () => {
    for (const n of [1, 2, 3]) await addRecentVideo(recent(n));
  });

  it.each([1, 2, 3])("動画%sを消して戻すと、元の並びに戻る", async (n) => {
    await removeRecentVideo(recent(n).videoId);
    expect(await ids()).not.toContain(`動画${n}`);
    await restoreRecentVideo(recent(n));
    expect(await getRecentVideos()).toEqual([recent(3), recent(2), recent(1)]);
  });

  it("消した後に同じ動画をまた見ていれば、戻しても新しい記録を残す", async () => {
    await removeRecentVideo(recent(1).videoId);
    const watchedAgain = { ...recent(1), lastWatchedAt: "2026-09-09T00:00:00.000Z" };
    await addRecentVideo(watchedAgain);
    await restoreRecentVideo(recent(1));
    expect(await getRecentVideos()).toEqual([watchedAgain, recent(3), recent(2)]);
  });

  it("全て消すと0件になる", async () => {
    await clearRecentVideos();
    expect(await getRecentVideos()).toEqual([]);
  });
});

describe("全データの削除", () => {
  it("退避データも含めてこのアプリのキーを1件も残さず、他のキーは消さない", async () => {
    await addRecentVideo(recent(1));
    await updatePracticeSettings({ loopGapSec: 2 });
    await AsyncStorage.multiSet([
      [`${STORAGE_KEYS.PRACTICE_PHRASES}__corrupt_1`, "x"],
      [`${STORAGE_KEYS.PHRASE_ATTEMPTS}:2026-09__dropped_2`, "[]"],
      ["other_library/key", "1"],
    ]);

    await deleteAllData();

    expect(await AsyncStorage.getAllKeys()).toEqual(["other_library/key"]);
  });

  it("移行に失敗して読み書きできないときも消せて、その後は使える", async () => {
    await AsyncStorage.multiSet([
      [STORAGE_KEYS.SCHEMA_VERSION, "1"],
      [STORAGE_KEYS.PRACTICE_PHRASES, "[]"],
    ]);
    const getItem = AsyncStorage.getItem as jest.Mock;
    const original = getItem.getMockImplementation()!;
    jest.spyOn(console, "error").mockImplementation(() => {});
    getItem.mockImplementation((key: string, ...rest: unknown[]) =>
      key === STORAGE_KEYS.PRACTICE_PHRASES ? Promise.reject(new Error("too big")) : original(key, ...rest),
    );
    try {
      await expect(getFavoriteVideos()).rejects.toThrow();
      await deleteAllData();
      expect(await AsyncStorage.getAllKeys()).toEqual([]);
    } finally {
      getItem.mockImplementation(original);
      (console.error as jest.Mock).mockRestore();
    }

    expect(await getFavoriteVideos()).toEqual([]);
    expect(await AsyncStorage.getItem(STORAGE_KEYS.SCHEMA_VERSION)).toBe(String(SCHEMA_VERSION));
  });
});

it("最近見た動画をまとめて消すと、その退避データも消え、ほかの退避データは残る", async () => {
  const other = `${STORAGE_KEYS.PRACTICE_PHRASES}__corrupt_1`;
  await addRecentVideo(recent(1));
  await AsyncStorage.multiSet([[`${STORAGE_KEYS.RECENT_VIDEOS}__dropped_2`, "[]"], [other, "x"]]);

  await clearRecentVideos();

  expect(await getRecentVideos()).toEqual([]);
  expect((await AsyncStorage.getAllKeys()).filter((key) => key.includes("__"))).toEqual([other]);
});

describe("退避データの期限", () => {
  it("30日を過ぎた退避データだけを消し、期限内のものと元のデータは残す", async () => {
    const now = Date.now();
    const expired = [
      `${STORAGE_KEYS.PRACTICE_PHRASES}__corrupt_${now - 31 * DAY_MS}`,
      `${STORAGE_KEYS.PHRASE_ATTEMPTS}:2026-09__dropped_${now - 31 * DAY_MS}`,
    ];
    const kept = [
      `${STORAGE_KEYS.PRACTICE_PHRASES}__dropped_${now - 29 * DAY_MS}`,
      `other_library/key__dropped_${now - 31 * DAY_MS}`,
      STORAGE_KEYS.FAVORITE_VIDEOS,
    ];
    await AsyncStorage.multiSet([...expired, ...kept].map((key) => [key, "[]"] as [string, string]));

    await removeExpiredBackups();

    expect([...(await AsyncStorage.getAllKeys())].sort()).toEqual([...kept].sort());
  });

  it("消せなくても失敗にしない", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    (AsyncStorage.getAllKeys as jest.Mock).mockRejectedValueOnce(new Error("disk"));
    await expect(removeExpiredBackups()).resolves.toBeUndefined();
    jest.restoreAllMocks();
  });
});

import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  SCHEMA_VERSION,
  STORAGE_KEYS,
  StorageValidationError,
  addFavoriteVideo,
  addRecentVideo,
  getFavoriteVideos,
  getPracticeSessions,
  getRecentVideos,
  migrateIfNeeded,
  savePracticeSession,
} from "../storage";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

const VALID_VIDEO_ID = "abc123def45";

async function quarantinedKeys(): Promise<string[]> {
  const keys = await AsyncStorage.getAllKeys();
  return keys.filter((key) => key.includes("__dropped_") || key.includes("__corrupt_"));
}

describe("バージョン6への移行（お気に入り・最近見た動画の日時、練習記録の動画ID）", () => {
  const favorites = [
    { id: "f-space", videoId: VALID_VIDEO_ID, title: "空白区切りの日時", addedAt: "2026-01-01 10:00" },
    { id: "f-iso", videoId: VALID_VIDEO_ID, title: "ISO形式", addedAt: "2026-10-01T09:00:00.000Z" },
  ];
  const recents = [
    { videoId: VALID_VIDEO_ID, title: "時差付き", lastWatchedAt: "2026-10-20T21:00:00+09:00" },
    { videoId: "Zx_9-Ab3cDe", title: "ミリ秒なし", lastWatchedAt: "2026-08-25T00:00:00Z" },
  ];
  const sessions = [
    {
      id: "s-full",
      date: "2026-10-20T21:00:00.000Z",
      duration: 1800,
      videoUrl: "https://www.youtube.com/watch?v=abc123def45",
      videoId: VALID_VIDEO_ID,
      videoTitle: "練習中の動画",
      notes: "メモ",
    },
    { id: "s-no-video", date: "2026-10-21T07:45:00.000Z", duration: 60 },
    { id: "s-short-id", date: "2026-10-22T12:00:00.000Z", duration: 90, videoId: "abc" },
  ];

  beforeEach(async () => {
    await AsyncStorage.clear();
    await AsyncStorage.multiSet([
      [STORAGE_KEYS.SCHEMA_VERSION, "5"],
      [STORAGE_KEYS.FAVORITE_VIDEOS, JSON.stringify(favorites)],
      [STORAGE_KEYS.RECENT_VIDEOS, JSON.stringify(recents)],
      [STORAGE_KEYS.PRACTICE_SESSIONS, JSON.stringify(sessions)],
    ]);
  });

  it("1件も退避せず、日時をISO 8601（UTC）にそろえる", async () => {
    const loadedFavorites = await getFavoriteVideos();
    const loadedRecents = await getRecentVideos();

    expect(await quarantinedKeys()).toEqual([]);
    expect(loadedFavorites.map((f) => f.addedAt)).toEqual([
      new Date("2026-01-01 10:00").toISOString(),
      "2026-10-01T09:00:00.000Z",
    ]);
    expect(loadedRecents.map((r) => r.lastWatchedAt)).toEqual([
      "2026-10-20T12:00:00.000Z",
      "2026-08-25T00:00:00.000Z",
    ]);
  });

  it("練習記録は1件も退避せず、形式に合わない動画IDと使っていない項目だけを消す", async () => {
    const loaded = await getPracticeSessions();

    expect(await quarantinedKeys()).toEqual([]);
    expect(loaded).toEqual([
      { id: "s-full", date: "2026-10-20T21:00:00.000Z", duration: 1800, videoId: VALID_VIDEO_ID, notes: "メモ" },
      { id: "s-no-video", date: "2026-10-21T07:45:00.000Z", duration: 60 },
      { id: "s-short-id", date: "2026-10-22T12:00:00.000Z", duration: 90 },
    ]);
  });

  it("移行後の保存値そのものも新しい形式になり、schema_versionが今の版になる", async () => {
    await migrateIfNeeded();

    expect(JSON.parse((await AsyncStorage.getItem(STORAGE_KEYS.PRACTICE_SESSIONS))!)).toEqual([
      { id: "s-full", date: "2026-10-20T21:00:00.000Z", duration: 1800, videoId: VALID_VIDEO_ID, notes: "メモ" },
      { id: "s-no-video", date: "2026-10-21T07:45:00.000Z", duration: 60 },
      { id: "s-short-id", date: "2026-10-22T12:00:00.000Z", duration: 90 },
    ]);
    expect(await AsyncStorage.getItem(STORAGE_KEYS.SCHEMA_VERSION)).toBe(String(SCHEMA_VERSION));
  });

  it("日時として解釈できない値のお気に入りは、従来どおり退避キーへ移す", async () => {
    const broken = { id: "f-broken", videoId: VALID_VIDEO_ID, title: "解釈できない日時", addedAt: "yesterday" };
    await AsyncStorage.setItem(STORAGE_KEYS.FAVORITE_VIDEOS, JSON.stringify([broken, favorites[1]]));
    const consoleWarn = jest.spyOn(console, "warn").mockImplementation(() => {});

    try {
      expect((await getFavoriteVideos()).map((f) => f.id)).toEqual(["f-iso"]);
    } finally {
      consoleWarn.mockRestore();
    }
    expect(await quarantinedKeys()).toHaveLength(1);
  });
});

describe("バージョン6の書き込み時の検査", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("ISO 8601でない日時のお気に入り・最近見た動画は保存しない", async () => {
    await expect(
      addFavoriteVideo({ id: "f", videoId: VALID_VIDEO_ID, title: "t", addedAt: "yesterday" }),
    ).rejects.toBeInstanceOf(StorageValidationError);
    await expect(
      addRecentVideo({ videoId: VALID_VIDEO_ID, title: "t", lastWatchedAt: "2026-01-01 10:00" }),
    ).rejects.toBeInstanceOf(StorageValidationError);

    expect(await getFavoriteVideos()).toEqual([]);
    expect(await getRecentVideos()).toEqual([]);
  });

  it("YouTubeの11文字でない動画IDの練習記録は保存しない", async () => {
    await expect(
      savePracticeSession({ id: "s", date: "2026-10-22T12:00:00.000Z", duration: 60, videoId: "abc" }),
    ).rejects.toBeInstanceOf(StorageValidationError);

    expect(await getPracticeSessions()).toEqual([]);
  });
});

/**
 * AsyncStorageを使用したローカルストレージサービス
 * 練習セッション・お気に入り・最近視聴した動画・練習フレーズ・練習結果・練習の続き・各種設定の永続化を担当する
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";
import type {
  PracticeSession,
  FavoriteVideo,
  RecentVideo,
  PracticePhrase,
  PhraseAttempt,
} from "@/shared/types/models";
import { practiceSessionSchema } from "@/shared/lib/schemas/practiceSession";
import { favoriteVideoSchema } from "@/shared/lib/schemas/favoriteVideo";
import { recentVideoSchema } from "@/shared/lib/schemas/recentVideo";
import { practicePhraseSchema } from "@/shared/lib/schemas/practicePhrase";
import { phraseAttemptSchema } from "@/shared/lib/schemas/phraseAttempt";
import { practiceDraftSchema, type PracticeDraft } from "@/shared/lib/schemas/practiceDraft";
import {
  DEFAULT_REMINDER_SETTINGS,
  reminderSettingsSchema,
  type ReminderSettings,
} from "@/shared/lib/schemas/reminderSettings";
import {
  DEFAULT_TUNER_SETTINGS,
  tunerSettingsSchema,
  type TunerSettings,
} from "@/shared/lib/schemas/tunerSettings";
import {
  DEFAULT_PRACTICE_SETTINGS,
  practiceSettingsSchema,
  type PracticeSettings,
} from "@/shared/lib/schemas/practiceSettings";
import { isYouTubeVideoId } from "@/shared/lib/schemas/youtubeVideoId";
import { isProvisionalVideoTitle } from "@/shared/lib/videoTitle";
import { clampBpm } from "@/shared/constants/bpm";
import { PLAYBACK_RATES } from "@/shared/constants/playback";

/** このアプリが端末に保存する全てのキーの接頭辞。退避データも含む */
const STORAGE_KEY_PREFIX = "@guitar_lovers/";

/** ストレージキーの定義 */
export const STORAGE_KEYS = {
  PRACTICE_SESSIONS: "@guitar_lovers/practice_sessions",
  FAVORITE_VIDEOS: "@guitar_lovers/favorite_videos",
  RECENT_VIDEOS: "@guitar_lovers/recent_videos",
  PRACTICE_PHRASES: "@guitar_lovers/practice_phrases",
  /** 練習結果の枠の接頭辞。実際の保存先は月ごとの枠（phraseAttemptsKey）。バージョン8までは全件をこのキーに入れていた */
  PHRASE_ATTEMPTS: "@guitar_lovers/phrase_attempts",
  PRACTICE_DRAFT: "@guitar_lovers/practice_draft",
  REMINDER_SETTINGS: "@guitar_lovers/reminder_settings",
  TUNER_SETTINGS: "@guitar_lovers/tuner_settings",
  PRACTICE_SETTINGS: "@guitar_lovers/practice_settings",
  MIC_PERMISSION_REQUESTED_AT: "@guitar_lovers/mic_permission_requested_at",
  STORE_REVIEW_REQUESTED_AT: "@guitar_lovers/store_review_requested_at",
  TERMS_CONSENTED_AT: "@guitar_lovers/terms_consented_at",
  SCHEMA_VERSION: "@guitar_lovers/schema_version",
} as const;

/**
 * 練習結果を保存する月ごとの枠のキーを返す
 * 端末のタイムゾーンが変わっても同じ枠になるよう、月は日時の文字列（UTC）で決める。日や月の集計には使わない
 * @param date - 練習結果の日時（UTCのISO 8601）
 */
export function phraseAttemptsKey(date: string): string {
  return `${STORAGE_KEYS.PHRASE_ATTEMPTS}:${date.slice(0, 7)}`;
}

/** 最近視聴した動画の最大保持数 */
const MAX_RECENT_VIDEOS = 10;

/** 元のキーごとに残す退避データの数 */
const MAX_BACKUPS_PER_KEY = 3;

/** 退避データを残す期間。利用者が中身を見られないため、過ぎたら消す */
const BACKUP_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** 開発中に知らせる1つの枠の大きさ（文字数）。Androidで一度に読める約2MBの8割 */
const LARGE_VALUE_LENGTH = 1_600_000;

// ============================================================
// 共通ヘルパー
// ============================================================

/** AsyncStorageからの読み出し自体が失敗したときの例外。このとき書き込みは行わない */
export class StorageReadError extends Error {
  constructor(
    readonly key: string,
    readonly cause: unknown
  ) {
    super(`[storage] ${key}の読み込みに失敗しました`);
    this.name = "StorageReadError";
  }
}

/**
 * 指定キーの生の値を読み出す。読み出し失敗は空扱いにせずStorageReadErrorにする
 * （空として全件書き戻すと既存データが消えるため）
 */
async function readRaw(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch (e) {
    console.error(`[storage] ${key}の読み込みエラー`, e);
    throw new StorageReadError(key, e);
  }
}

/** 全てのキーを取得する。読み出し失敗は空扱いにせずStorageReadErrorにする */
async function readAllKeys(): Promise<readonly string[]> {
  try {
    return await AsyncStorage.getAllKeys();
  } catch (e) {
    console.error("[storage] キーの一覧の読み込みエラー", e);
    throw new StorageReadError("キーの一覧", e);
  }
}

type ValidatedList = { json: string; items: unknown[] };

/**
 * キーごとに、最後に読み書きした生の文字列とその検証済みの要素を覚えておく。
 * 書き込み時に覚える要素は、その文字列を読み直して検証した結果と一致する前提（要素のスキーマに変換を入れたら見直す）
 */
const validatedLists = new Map<string, ValidatedList>();

/** JSONへの書き出しと読み直しを経たのと同じ値を、元と参照を共有せずに作る */
function cloneAsJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cloneAsJson);
  if (isRecord(value)) {
    const copy: Record<string, unknown> = {};
    for (const k of Object.keys(value)) {
      if (value[k] !== undefined) copy[k] = cloneAsJson(value[k]);
    }
    return copy;
  }
  return value;
}

function rememberValidatedList(key: string, json: string, items: unknown[]): void {
  validatedLists.set(key, { json, items: cloneAsJson(items) as unknown[] });
}

function recallValidatedList<T>(key: string, json: string): T[] | null {
  const cached = validatedLists.get(key);
  return cached?.json === json ? (cloneAsJson(cached.items) as T[]) : null;
}

/**
 * 指定キーのリストをAsyncStorageから読み込み、要素ごとにスキーマ検証する
 * 壊れた要素は退避キーへ移してから残りを返す。JSON自体が破損している場合は
 * 元データを退避キーへ移してから空配列を返す（上書き消失防止）。
 * 前回の読み書きと同じ文字列なら、解析と検証を省いて前回の結果の複製を返す。
 * 読み出し自体の失敗はStorageReadErrorでrejectする
 * @param key - AsyncStorageのキー
 * @param itemSchema - 要素1件分のZodスキーマ
 */
async function readList<T>(
  key: string,
  itemSchema: z.ZodType<T>
): Promise<T[]> {
  return parseList(key, await readRaw(key), itemSchema);
}

/** 読み出した文字列を検証済みのリストにする。壊れた内容は退避キーへ移して除く */
async function parseList<T>(
  key: string,
  json: string | null,
  itemSchema: z.ZodType<T>
): Promise<T[]> {
  if (!json) return [];
  const recalled = recallValidatedList<T>(key, json);
  if (recalled) return recalled;

  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (e) {
    console.error(`[storage] ${key}のJSON解析に失敗、破損データを退避します`, e);
    await quarantine(key, "corrupt", json, null);
    return [];
  }

  if (!Array.isArray(raw)) {
    console.error(`[storage] ${key}の内容が配列ではありません、破損データを退避します`);
    await quarantine(key, "corrupt", json, null);
    return [];
  }

  const result: T[] = [];
  const dropped: unknown[] = [];
  for (const item of raw) {
    const parsed = itemSchema.safeParse(item);
    if (parsed.success) {
      result.push(parsed.data);
    } else {
      dropped.push(item);
    }
  }
  if (dropped.length > 0) {
    console.warn(`[storage] ${key}で壊れた要素を${dropped.length}件除外し退避します`);
    await quarantine(
      key,
      "dropped",
      JSON.stringify(dropped),
      JSON.stringify(result)
    );
    return result;
  }
  rememberValidatedList(key, json, result);
  return result;
}

/**
 * 破損データを退避キーへ保存し、元キーを正常分だけに置き換える
 * 元キーに破損分を残すと読み出しのたびに退避キーが増えるため、退避は1回で完結させる
 */
async function quarantine(
  key: string,
  kind: "corrupt" | "dropped",
  backupJson: string,
  remainingJson: string | null
): Promise<void> {
  validatedLists.delete(key);
  const backupKey = await unusedBackupKey(key, kind);
  await AsyncStorage.setItem(backupKey, backupJson);
  try {
    if (remainingJson === null) {
      await AsyncStorage.removeItem(key);
    } else {
      await AsyncStorage.setItem(key, remainingJson);
    }
  } catch (e) {
    // 元キーが壊れたまま残り次の読み出しで退避し直すため、同じ内容の退避を重ねない
    await AsyncStorage.removeItem(backupKey).catch(() => undefined);
    throw e;
  }
  await removeOldBackups(key, backupKey);
}

/** 同じミリ秒の退避が互いを上書きしないよう、使われていない退避キーを返す */
async function unusedBackupKey(key: string, kind: "corrupt" | "dropped"): Promise<string> {
  for (let time = Date.now(); ; time++) {
    const backupKey = `${key}__${kind}_${time}`;
    if ((await AsyncStorage.getItem(backupKey)) === null) return backupKey;
  }
}

/** 退避キーから、元のキーと退避した時刻（epoch ms）を取り出す。退避キーでなければnull */
function parseBackupKey(backupKey: string): { sourceKey: string; time: number } | null {
  const match = /^(.+)__(?:dropped|corrupt)_(\d+)$/.exec(backupKey);
  return match ? { sourceKey: match[1], time: Number(match[2]) } : null;
}

/**
 * 保存できる総量を退避データで使い切らないよう、元のキーごとに新しいものだけを残す
 * @param latest - 今作った退避キー。端末の時計が戻っていても消さない
 */
async function removeOldBackups(key: string, latest?: string): Promise<void> {
  try {
    const backups = (await AsyncStorage.getAllKeys()).flatMap((backupKey) => {
      const backup = parseBackupKey(backupKey);
      if (backup?.sourceKey !== key) return [];
      return [{ backupKey, time: backupKey === latest ? Infinity : backup.time }];
    });
    const old = backups.sort((a, b) => b.time - a.time).slice(MAX_BACKUPS_PER_KEY);
    for (const { backupKey } of old) await AsyncStorage.removeItem(backupKey);
  } catch (e) {
    console.warn(`[storage] ${key}の古い退避データを消せませんでした`, e);
  }
}

let writeQueue: Promise<unknown> = Promise.resolve();

/** 操作を単一キューの末尾に積む（相互排他のみ。移行の完了確認は行わない） */
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(operation, operation);
  writeQueue = run.catch(() => undefined);
  return run;
}

/**
 * 全件読み→加工→全件書きの更新を直列化する
 * 同一キーへの並行更新が後勝ちで互いの変更を消さないよう、読み書きはすべてこれを通す。
 * 移行が未完了なら先に実行し、移行に失敗した場合は操作自体を失敗させる
 * （未移行データを新スキーマで読んで退避・除去してしまわないため）
 */
function serialized<T>(operation: () => Promise<T>): Promise<T> {
  return enqueue(async () => {
    await ensureMigratedUnlocked();
    return operation();
  });
}

/** 退避してから30日を過ぎた退避データを消す。消せなくてもアプリの動作には影響しないため、失敗は記録だけする */
export function removeExpiredBackups(): Promise<void> {
  return enqueue(async () => {
    try {
      const expiredBefore = Date.now() - BACKUP_RETENTION_MS;
      for (const key of await AsyncStorage.getAllKeys()) {
        if (!key.startsWith(STORAGE_KEY_PREFIX)) continue;
        const backup = parseBackupKey(key);
        if (backup !== null && backup.time < expiredBefore) await AsyncStorage.removeItem(key);
      }
    } catch (e) {
      console.warn("[storage] 期限を過ぎた退避データを消せませんでした", e);
    }
  });
}

/**
 * このアプリが端末に保存した全てのデータを、退避データも含めて消す。元に戻せない
 * 保存データが壊れて移行できないときにも消せるよう、移行の完了を待たない
 */
export function deleteAllData(): Promise<void> {
  return enqueue(async () => {
    const keys = (await readAllKeys()).filter((key) => key.startsWith(STORAGE_KEY_PREFIX));
    validatedLists.clear();
    await AsyncStorage.multiRemove(keys);
  });
}

/** 書き込もうとした値がスキーマに合わないときの例外。このとき保存は行わない */
export class StorageValidationError extends Error {
  constructor(
    readonly key: string,
    readonly zodError: z.ZodError
  ) {
    super(`[storage] ${key}へ書き込む値がスキーマに合いません`);
    this.name = "StorageValidationError";
  }
}

/**
 * 書き込む値を読み出しと同じスキーマで検証し、検証済みの値を返す
 * 読み出し側は不正な要素を退避して画面から消すため、不正な値はここで保存前に弾く
 */
function parseForWrite<T>(key: string, schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new StorageValidationError(key, parsed.error);
  }
  return parsed.data;
}

/** 検証済みの要素だけからなるリストを保存し、次の読み出しで検証を省けるよう覚えておく */
async function writeList<T>(key: string, list: T[]): Promise<void> {
  const json = JSON.stringify(list);
  if (__DEV__ && json.length >= LARGE_VALUE_LENGTH) {
    console.warn(`[storage] ${key}が${json.length}文字あり、Androidで読める上限（約2MB）に近づいています`);
  }
  await AsyncStorage.setItem(key, json);
  rememberValidatedList(key, json, list);
}

async function writeUnvalidatedList(key: string, list: unknown[]): Promise<void> {
  validatedLists.delete(key);
  await AsyncStorage.setItem(key, JSON.stringify(list));
}

/**
 * 指定キーの単一オブジェクトをAsyncStorageから読み込み、スキーマ検証する
 * キーが無ければfallbackを返す。JSONの破損やスキーマ不一致は退避キーへ移してからfallbackを返す。
 * 読み出し自体の失敗はStorageReadErrorでrejectする
 * @param key - AsyncStorageのキー
 * @param schema - オブジェクトのZodスキーマ
 * @param fallback - キーが無い・内容が壊れているときに返す値
 */
async function readObject<T>(
  key: string,
  schema: z.ZodType<T>,
  fallback: T
): Promise<T> {
  const json = await readRaw(key);
  if (!json) return fallback;

  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (e) {
    console.error(`[storage] ${key}のJSON解析に失敗、破損データを退避します`, e);
    await quarantine(key, "corrupt", json, null);
    return fallback;
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    console.error(`[storage] ${key}の内容がスキーマに合いません、破損データを退避します`);
    await quarantine(key, "corrupt", json, null);
    return fallback;
  }
  return parsed.data;
}

async function writeObject(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

// ============================================================
// スキーマバージョン管理
// ============================================================

/**
 * 現在のストレージスキーマバージョン
 * 2: BPMを40〜240の整数、区間をstartSec < endSec、再生速度を選択肢の値、日時をISO 8601に限定した
 * 3: 練習セッションの日時もISO 8601に限定した
 * 4: 練習セッションの練習時間を正の数に限定した
 * 5: 保存データの動画IDをYouTubeの11文字に限定した
 * 6: お気に入り・最近視聴した動画の日時をISO 8601に、練習セッションの動画IDをYouTubeの11文字に限定し、
 *    練習セッションの使っていない項目（videoUrl・videoTitle）を除いた
 * 7: 練習フレーズの保存時のBPM（initialBpm）を必須にし、記録から求める到達BPM（currentBpm）と卒業日時（graduatedAt）を除いた
 * 8: 練習結果に、到達BPMの基準を置き直した印（rebased、任意）と、記録したときの今日の目標BPM（goalBpm、任意）を足した。既存のデータは変換しない
 * 9: 練習結果を月ごとの枠に分けた（Androidでは1つの枠を約2MBまでしか読めないため）。既存のデータは練習結果を読むときに分ける
 * 10: 練習セッションに、日付だけが正しく時刻は仮のものである印（timeUnknown、任意）を足した。既存のデータは変換しない
 * 11: 練習結果に、練習した秒数（durationSec、任意）と再生速度（playbackRate、任意）を足した。既存のデータは変換しない
 * 12: 練習設定（practice_settings）の保存先を足した。既存のデータは変換しない
 * 13: 練習フレーズに拍子（beatsPerBar、任意）を足した。既存のデータは変換しない
 * 14: ストア評価のお願いを最後に出した日時（store_review_requested_at）の保存先を足した。既存のデータは変換しない
 * 15: 初回の同意画面で同意した日時（terms_consented_at）の保存先を足した。既存のデータは変換しない
 */
export const SCHEMA_VERSION = 15;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeBpm(value: unknown): unknown {
  return typeof value === "number" && Number.isFinite(value)
    ? clampBpm(Math.round(value))
    : value;
}

function normalizePlaybackRate(value: unknown): unknown {
  if (typeof value !== "number" || !Number.isFinite(value)) return value;
  return PLAYBACK_RATES.reduce((nearest, rate) =>
    Math.abs(rate - value) < Math.abs(nearest - value) ? rate : nearest
  );
}

/** 解釈できる日時文字列をUTCのISO 8601へ揃える（解釈できなければそのまま返す） */
function normalizeDateTime(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toISOString();
}

/** キーの生JSON配列を要素ごとに変換して書き戻す（スキーマ検証前の移行用） */
async function rewriteRawList(
  key: string,
  mapItem: (item: unknown) => unknown
): Promise<void> {
  const json = await AsyncStorage.getItem(key);
  if (!json) return;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return;
  }
  if (!Array.isArray(raw)) return;
  await writeUnvalidatedList(key, raw.map(mapItem));
}

/** バージョン2への移行: 旧ビルドが検証せずに保存したBPMと区間を新スキーマに収まる値へ補正する */
async function migrateToV2(): Promise<void> {
  await rewriteRawList(STORAGE_KEYS.PRACTICE_PHRASES, (item) => {
    if (!isRecord(item)) return item;
    const { startSec, endSec } = item;
    const needsEndFix =
      typeof startSec === "number" &&
      typeof endSec === "number" &&
      endSec <= startSec;
    return {
      ...item,
      currentBpm: normalizeBpm(item.currentBpm),
      targetBpm: normalizeBpm(item.targetBpm),
      endSec: needsEndFix ? startSec + 1 : endSec,
      playbackRate: normalizePlaybackRate(item.playbackRate),
      createdAt: normalizeDateTime(item.createdAt),
      updatedAt: normalizeDateTime(item.updatedAt),
      ...(item.archivedAt !== undefined
        ? { archivedAt: normalizeDateTime(item.archivedAt) }
        : {}),
    };
  });
  await rewriteRawList(STORAGE_KEYS.PHRASE_ATTEMPTS, (item) =>
    isRecord(item)
      ? { ...item, bpm: normalizeBpm(item.bpm), date: normalizeDateTime(item.date) }
      : item
  );
}

/** バージョン3への移行: 練習セッションの日時をISO 8601へ揃える */
async function migrateToV3(): Promise<void> {
  await rewriteRawList(STORAGE_KEYS.PRACTICE_SESSIONS, (item) =>
    isRecord(item) ? { ...item, date: normalizeDateTime(item.date) } : item
  );
}

/** バージョン4への移行: 練習時間0秒以下の練習セッションを退避キーへ移して除く */
async function migrateToV4(): Promise<void> {
  const key = STORAGE_KEYS.PRACTICE_SESSIONS;
  const json = await AsyncStorage.getItem(key);
  if (!json) return;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return;
  }
  if (!Array.isArray(raw)) return;
  const isEmptySession = (item: unknown) =>
    isRecord(item) && typeof item.duration === "number" && item.duration <= 0;
  const dropped = raw.filter(isEmptySession);
  if (dropped.length === 0) return;
  await quarantine(
    key,
    "dropped",
    JSON.stringify(dropped),
    JSON.stringify(raw.filter((item) => !isEmptySession(item)))
  );
}

/** 生JSON配列を読み出す。キーが無い・JSONが壊れている・配列でないときはnull（readListの退避に任せる） */
async function readRawArray(key: string): Promise<unknown[] | null> {
  const json = await AsyncStorage.getItem(key);
  if (!json) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  return Array.isArray(raw) ? raw : null;
}

/**
 * バージョン5への移行: 動画IDが不正なフレーズを、その練習結果ごと退避キーへ移して除く
 * 練習結果を先に移すため、途中で失敗しても再実行でフレーズを特定し直して完了できる
 */
async function migrateToV5(): Promise<void> {
  const phrases = await readRawArray(STORAGE_KEYS.PRACTICE_PHRASES);
  if (!phrases) return;
  const hasBrokenVideoId = (item: unknown) =>
    isRecord(item) && !(typeof item.videoId === "string" && isYouTubeVideoId(item.videoId));
  const brokenPhrases = phrases.filter(hasBrokenVideoId);
  if (brokenPhrases.length === 0) return;
  const brokenIds = new Set(brokenPhrases.map((p) => (p as Record<string, unknown>).id));

  const attempts = await readRawArray(STORAGE_KEYS.PHRASE_ATTEMPTS);
  if (attempts) {
    const isOrphaned = (item: unknown) => isRecord(item) && brokenIds.has(item.phraseId);
    const orphaned = attempts.filter(isOrphaned);
    if (orphaned.length > 0) {
      await quarantine(
        STORAGE_KEYS.PHRASE_ATTEMPTS,
        "dropped",
        JSON.stringify(orphaned),
        JSON.stringify(attempts.filter((item) => !isOrphaned(item)))
      );
    }
  }

  await quarantine(
    STORAGE_KEYS.PRACTICE_PHRASES,
    "dropped",
    JSON.stringify(brokenPhrases),
    JSON.stringify(phrases.filter((item) => !hasBrokenVideoId(item)))
  );
}

/**
 * バージョン6への移行: お気に入り・最近視聴した動画の日時をISO 8601へ揃え、
 * 練習セッションは形式に合わない動画IDと使っていない項目だけを消す（練習時間と練習日を残すため退避しない）
 */
async function migrateToV6(): Promise<void> {
  await rewriteRawList(STORAGE_KEYS.FAVORITE_VIDEOS, (item) =>
    isRecord(item) ? { ...item, addedAt: normalizeDateTime(item.addedAt) } : item
  );
  await rewriteRawList(STORAGE_KEYS.RECENT_VIDEOS, (item) =>
    isRecord(item) ? { ...item, lastWatchedAt: normalizeDateTime(item.lastWatchedAt) } : item
  );
  await rewriteRawList(STORAGE_KEYS.PRACTICE_SESSIONS, (item) => {
    if (!isRecord(item)) return item;
    const { videoUrl: _videoUrl, videoTitle: _videoTitle, videoId, ...rest } = item;
    return typeof videoId === "string" && isYouTubeVideoId(videoId) ? { ...rest, videoId } : rest;
  });
}

/**
 * 到達BPMを保存していた旧データから、保存時のBPMを決める
 *
 * 記録から求め直した到達BPMが旧データの到達BPMと同じになる値を返す。
 * 記録の最大BPMより到達BPMが高いとき（記録が欠けている、または保存時のBPMのまま）は、到達BPMを保存時のBPMとする。
 * 保存時のBPMが無いときは、到達BPMが一度も上がっていなければその値、上がっていれば最初の記録のBPMで補う
 * @param wasRaised - 保存してから到達BPMが上がったことがあるか
 */
function resolveInitialBpmForV7(
  currentBpm: number,
  initialBpm: unknown,
  wasRaised: boolean,
  attempts: PhraseAttempt[]
): number {
  const okBpms = attempts.filter((a) => a.result === "ok").map((a) => a.bpm);
  if (currentBpm > Math.max(0, ...okBpms)) return currentBpm;
  if (typeof initialBpm === "number") return Math.min(initialBpm, currentBpm);
  if (!wasRaised) return currentBpm;
  const [first] = [...attempts].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return Math.min(first.bpm, currentBpm);
}

/**
 * バージョン7への移行: 練習フレーズの保存時のBPMを埋め、記録から求める到達BPMと卒業日時を消す
 * 保存時から目標に届いている扱いになるフレーズは、記録から卒業日を求められないため、卒業日時をupdatedAtへ移して残す
 */
async function migrateToV7(): Promise<void> {
  const attemptsByPhrase = new Map<string, PhraseAttempt[]>();
  for (const item of (await readRawArray(STORAGE_KEYS.PHRASE_ATTEMPTS)) ?? []) {
    const attempt = phraseAttemptSchema.safeParse(item).data;
    if (!attempt) continue;
    const list = attemptsByPhrase.get(attempt.phraseId);
    if (list) list.push(attempt);
    else attemptsByPhrase.set(attempt.phraseId, [attempt]);
  }

  await rewriteRawList(STORAGE_KEYS.PRACTICE_PHRASES, (item) => {
    if (!isRecord(item)) return item;
    const { currentBpm: rawCurrentBpm, graduatedAt: rawGraduatedAt, ...rest } = item;
    const currentBpm = normalizeBpm(rawCurrentBpm);
    // 版番号の書き込みだけ失敗した後の再実行では、移行済みのフレーズがここへ来る
    if (typeof currentBpm !== "number") return item;
    const initialBpm = resolveInitialBpmForV7(
      currentBpm,
      normalizeBpm(item.initialBpm),
      item.updatedAt !== item.createdAt,
      attemptsByPhrase.get(String(item.id)) ?? []
    );
    const graduatedAt = z.iso.datetime().safeParse(rawGraduatedAt).data;
    const isGraduatedFromStart = typeof item.targetBpm === "number" && initialBpm >= item.targetBpm;
    return {
      ...rest,
      initialBpm,
      ...(graduatedAt !== undefined && isGraduatedFromStart ? { updatedAt: graduatedAt } : {}),
    };
  });
}

/** スキーマバージョンを確認し、古ければ移行してバージョンを書く。失敗時は例外を伝播する */
async function ensureMigratedUnlocked(): Promise<void> {
  const stored = await AsyncStorage.getItem(STORAGE_KEYS.SCHEMA_VERSION);
  const version = stored ? Number(stored) : 0;
  if (version >= SCHEMA_VERSION) return;

  if (version < 2) {
    await migrateToV2();
  }
  if (version < 3) {
    await migrateToV3();
  }
  if (version < 4) {
    await migrateToV4();
  }
  if (version < 5) {
    await migrateToV5();
  }
  if (version < 6) {
    await migrateToV6();
  }
  if (version < 7) {
    await migrateToV7();
  }
  await AsyncStorage.setItem(STORAGE_KEYS.SCHEMA_VERSION, String(SCHEMA_VERSION));
}

/**
 * ストレージのスキーマバージョンを確認し、必要なら移行処理を行う
 * 読み書きの各操作が実行前に自動で行うため、通常は明示的に呼ぶ必要はない。
 * 失敗してもアプリの起動は妨げない（その場合、以降の読み書きが失敗して再試行を促す）
 */
export function migrateIfNeeded(): Promise<void> {
  return enqueue(async () => {
    try {
      await ensureMigratedUnlocked();
    } catch (e) {
      console.error("[storage] migrateIfNeededに失敗", e);
    }
  });
}

/** 記録対象のフレーズが存在しない（削除済み）ときの例外 */
export class PhraseNotFoundError extends Error {
  constructor() {
    super("記録対象のフレーズが見つかりません");
    this.name = "PhraseNotFoundError";
  }
}

// ============================================================
// リマインド設定
// ============================================================

function loadReminderSettings(): Promise<ReminderSettings> {
  return readObject(
    STORAGE_KEYS.REMINDER_SETTINGS,
    reminderSettingsSchema,
    DEFAULT_REMINDER_SETTINGS
  );
}

/**
 * リマインド設定を取得する。未保存なら既定値を返す
 */
export function getReminderSettings(): Promise<ReminderSettings> {
  return serialized(loadReminderSettings);
}

/**
 * リマインド設定の一部を更新し、更新後の設定を返す
 * @param patch - 更新するフィールドの差分。値がundefinedのキーは無視する（意図せず既存値を消さないため）
 */
export function updateReminderSettings(
  patch: Partial<ReminderSettings>
): Promise<ReminderSettings> {
  return serialized(async () => {
    const definedPatch = Object.fromEntries(
      Object.entries(patch).filter(([, value]) => value !== undefined)
    ) as Partial<ReminderSettings>;
    const next = parseForWrite(
      STORAGE_KEYS.REMINDER_SETTINGS,
      reminderSettingsSchema,
      { ...(await loadReminderSettings()), ...definedPatch }
    );
    await writeObject(STORAGE_KEYS.REMINDER_SETTINGS, next);
    return next;
  });
}

// ============================================================
// チューナー設定
// ============================================================

/**
 * チューナー設定を取得する。未保存・内容が壊れているときは既定値を返す
 */
export function getTunerSettings(): Promise<TunerSettings> {
  return serialized(() =>
    readObject(STORAGE_KEYS.TUNER_SETTINGS, tunerSettingsSchema, DEFAULT_TUNER_SETTINGS)
  );
}

/**
 * チューナー設定を保存し、保存した設定を返す
 * @param settings - 保存する設定
 */
export function saveTunerSettings(settings: TunerSettings): Promise<TunerSettings> {
  return serialized(async () => {
    const valid = parseForWrite(STORAGE_KEYS.TUNER_SETTINGS, tunerSettingsSchema, settings);
    await writeObject(STORAGE_KEYS.TUNER_SETTINGS, valid);
    return valid;
  });
}

/** 練習設定を取得する。未保存・内容が壊れているときは既定値を返す */
export function getPracticeSettings(): Promise<PracticeSettings> {
  return serialized(() =>
    readObject(STORAGE_KEYS.PRACTICE_SETTINGS, practiceSettingsSchema, DEFAULT_PRACTICE_SETTINGS)
  );
}

/**
 * 練習設定の一部を更新し、更新後の設定を返す
 * @param patch - 更新するフィールドの差分
 */
export function updatePracticeSettings(patch: Partial<PracticeSettings>): Promise<PracticeSettings> {
  return serialized(async () => {
    const stored = await readObject(
      STORAGE_KEYS.PRACTICE_SETTINGS,
      practiceSettingsSchema,
      DEFAULT_PRACTICE_SETTINGS
    );
    const valid = parseForWrite(STORAGE_KEYS.PRACTICE_SETTINGS, practiceSettingsSchema, { ...stored, ...patch });
    await writeObject(STORAGE_KEYS.PRACTICE_SETTINGS, valid);
    return valid;
  });
}

const recordedAtSchema = z.iso.datetime().nullable();

/**
 * チューナーでマイクの許可をOSへ依頼し、まだ許可を確認できていない場合にその日時を返す。それ以外はnull
 */
export function getMicPermissionRequestedAt(): Promise<string | null> {
  return serialized(() =>
    readObject(STORAGE_KEYS.MIC_PERMISSION_REQUESTED_AT, recordedAtSchema, null)
  );
}

/**
 * チューナーでマイクの許可をOSへ依頼したことを記録する
 */
export function markMicPermissionRequested(): Promise<void> {
  return serialized(() =>
    writeObject(STORAGE_KEYS.MIC_PERMISSION_REQUESTED_AT, new Date().toISOString())
  );
}

/**
 * マイクの許可を確認できたときに、依頼の記録を消す
 */
export function clearMicPermissionRequested(): Promise<void> {
  return serialized(() => AsyncStorage.removeItem(STORAGE_KEYS.MIC_PERMISSION_REQUESTED_AT));
}

/** ストア評価のお願いを最後に出した日時を返す。出したことが無ければnull */
export function getStoreReviewRequestedAt(): Promise<string | null> {
  return serialized(() => readObject(STORAGE_KEYS.STORE_REVIEW_REQUESTED_AT, recordedAtSchema, null));
}

/** ストア評価のお願いを出したことを記録する */
export function markStoreReviewRequested(): Promise<void> {
  return serialized(() => writeObject(STORAGE_KEYS.STORE_REVIEW_REQUESTED_AT, new Date().toISOString()));
}

/** 初回の同意画面で利用規約とプライバシーポリシーに同意した日時を返す。まだ同意していなければnull */
export function getTermsConsentedAt(): Promise<string | null> {
  return serialized(() => readObject(STORAGE_KEYS.TERMS_CONSENTED_AT, recordedAtSchema, null));
}

/** 初回の同意画面で同意したことを記録する */
export function markTermsConsented(): Promise<void> {
  return serialized(() => writeObject(STORAGE_KEYS.TERMS_CONSENTED_AT, new Date().toISOString()));
}

// ============================================================
// 練習セッション
// ============================================================

/**
 * 全練習セッションを取得する
 */
function loadPracticeSessions(): Promise<PracticeSession[]> {
  return readList(STORAGE_KEYS.PRACTICE_SESSIONS, practiceSessionSchema);
}

export function getPracticeSessions(): Promise<PracticeSession[]> {
  return serialized(loadPracticeSessions);
}

/**
 * 練習セッションを保存する。同じIDのセッションが保存済みなら何もしない（再送しても重複しない）
 * @param session - 保存するセッション
 */
export function savePracticeSession(session: PracticeSession): Promise<void> {
  return serialized(async () => {
    const valid = parseForWrite(STORAGE_KEYS.PRACTICE_SESSIONS, practiceSessionSchema, session);
    const sessions = await loadPracticeSessions();
    if (sessions.some((s) => s.id === valid.id)) return;
    sessions.unshift(valid);
    await writeList(STORAGE_KEYS.PRACTICE_SESSIONS, sessions);
  });
}

/**
 * 指定IDの練習セッションを削除する
 * @param id - 削除するセッションのID
 */
export function deletePracticeSession(id: string): Promise<void> {
  return serialized(async () => {
    const sessions = await loadPracticeSessions();
    await writeList(
      STORAGE_KEYS.PRACTICE_SESSIONS,
      sessions.filter((s) => s.id !== id)
    );
  });
}

// ============================================================
// お気に入り動画
// ============================================================

/**
 * 全お気に入り動画を取得する
 */
function loadFavoriteVideos(): Promise<FavoriteVideo[]> {
  return readList(STORAGE_KEYS.FAVORITE_VIDEOS, favoriteVideoSchema);
}

export function getFavoriteVideos(): Promise<FavoriteVideo[]> {
  return serialized(loadFavoriteVideos);
}

/**
 * お気に入り動画を追加する。同じ動画が登録済みなら何もしない
 * @param video - 追加する動画
 * @param index - 入れる位置（省略時は先頭。件数より大きければ末尾）
 */
export function addFavoriteVideo(video: FavoriteVideo, index = 0): Promise<void> {
  return serialized(async () => {
    const valid = parseForWrite(STORAGE_KEYS.FAVORITE_VIDEOS, favoriteVideoSchema, video);
    const favorites = await loadFavoriteVideos();
    if (favorites.some((f) => f.videoId === valid.videoId)) return;
    favorites.splice(index, 0, valid);
    await writeList(STORAGE_KEYS.FAVORITE_VIDEOS, favorites);
  });
}

/**
 * お気に入り動画を削除する
 * @param videoId - 削除する動画のID
 */
export function removeFavoriteVideo(videoId: string): Promise<void> {
  return serialized(async () => {
    const favorites = await loadFavoriteVideos();
    await writeList(
      STORAGE_KEYS.FAVORITE_VIDEOS,
      favorites.filter((f) => f.videoId !== videoId)
    );
  });
}

// ============================================================
// 最近視聴した動画
// ============================================================

/**
 * 最近視聴した動画一覧を取得する
 */
function loadRecentVideos(): Promise<RecentVideo[]> {
  return readList(STORAGE_KEYS.RECENT_VIDEOS, recentVideoSchema);
}

export function getRecentVideos(): Promise<RecentVideo[]> {
  return serialized(loadRecentVideos);
}

/**
 * 最近視聴した動画を記録する
 * 同じ動画が既にある場合は先頭に移動する。仮の名前で開き直しただけなら、分かっている名前を残す
 * @param video - 記録する動画
 */
export function addRecentVideo(video: RecentVideo): Promise<void> {
  return serialized(async () => {
    const valid = parseForWrite(STORAGE_KEYS.RECENT_VIDEOS, recentVideoSchema, video);
    const recents = await loadRecentVideos();
    const known = recents.find((r) => r.videoId === valid.videoId);
    const title = known && isProvisionalVideoTitle(valid.title, valid.videoId) ? known.title : valid.title;
    const filtered = recents.filter((r) => r.videoId !== valid.videoId);
    filtered.unshift({ ...valid, title });
    await writeList(
      STORAGE_KEYS.RECENT_VIDEOS,
      filtered.slice(0, MAX_RECENT_VIDEOS)
    );
  });
}

/** 最近視聴した動画から1件を消す */
export function removeRecentVideo(videoId: string): Promise<void> {
  return serialized(async () => {
    const recents = await loadRecentVideos();
    await writeList(
      STORAGE_KEYS.RECENT_VIDEOS,
      recents.filter((r) => r.videoId !== videoId)
    );
  });
}

/**
 * 消した最近視聴した動画を、視聴した日時の順の位置へ戻す。同じ動画をその後に見ていれば何もしない
 * @param video - 消す前の記録
 */
export function restoreRecentVideo(video: RecentVideo): Promise<void> {
  return serialized(async () => {
    const valid = parseForWrite(STORAGE_KEYS.RECENT_VIDEOS, recentVideoSchema, video);
    const recents = await loadRecentVideos();
    if (recents.some((r) => r.videoId === valid.videoId)) return;
    const older = recents.findIndex((r) => Date.parse(r.lastWatchedAt) <= Date.parse(valid.lastWatchedAt));
    const index = older === -1 ? recents.length : older;
    await writeList(
      STORAGE_KEYS.RECENT_VIDEOS,
      [...recents.slice(0, index), valid, ...recents.slice(index)].slice(0, MAX_RECENT_VIDEOS)
    );
  });
}

/** 最近視聴した動画を、退避データも含めて全て消す */
export function clearRecentVideos(): Promise<void> {
  return serialized(async () => {
    const backups = (await readAllKeys()).filter(
      (key) => parseBackupKey(key)?.sourceKey === STORAGE_KEYS.RECENT_VIDEOS,
    );
    if (backups.length > 0) await AsyncStorage.multiRemove(backups);
    await writeList(STORAGE_KEYS.RECENT_VIDEOS, []);
  });
}

// ============================================================
// 練習フレーズ
// ============================================================

/**
 * 全練習フレーズを取得する
 */
function loadPracticePhrases(): Promise<PracticePhrase[]> {
  return readList(STORAGE_KEYS.PRACTICE_PHRASES, practicePhraseSchema);
}

export function getPracticePhrases(): Promise<PracticePhrase[]> {
  return serialized(loadPracticePhrases);
}

async function writePatchedPhrase(
  phrases: PracticePhrase[],
  id: string,
  patch: Partial<Omit<PracticePhrase, "id">>
): Promise<void> {
  await writeList(
    STORAGE_KEYS.PRACTICE_PHRASES,
    phrases.map((p) =>
      p.id === id
        ? parseForWrite(STORAGE_KEYS.PRACTICE_PHRASES, practicePhraseSchema, { ...p, ...patch })
        : p
    )
  );
}

/**
 * 練習フレーズを保存する
 * @param phrase - 保存するフレーズ
 */
export function savePracticePhrase(phrase: PracticePhrase): Promise<void> {
  return serialized(async () => {
    const valid = parseForWrite(STORAGE_KEYS.PRACTICE_PHRASES, practicePhraseSchema, phrase);
    const phrases = await loadPracticePhrases();
    phrases.unshift(valid);
    await writeList(STORAGE_KEYS.PRACTICE_PHRASES, phrases);
  });
}

/**
 * 練習フレーズを更新する
 * @param id - 更新するフレーズのID
 * @param patch - 更新するフィールドの差分
 */
export function updatePracticePhrase(
  id: string,
  patch: Partial<Omit<PracticePhrase, "id">>
): Promise<void> {
  return serialized(async () => writePatchedPhrase(await loadPracticePhrases(), id, patch));
}

/**
 * 練習フレーズをアーカイブする（今日の練習メニューと上達中の一覧に表示しない。記録と卒業は残す）
 * @param id - アーカイブするフレーズのID
 */
export function archivePracticePhrase(id: string): Promise<void> {
  return updatePracticePhrase(id, { archivedAt: new Date().toISOString() });
}

/** 最近見た動画・お気に入り・練習フレーズから、指定した動画の仮ではない名前を探す。無ければnull */
export function findKnownVideoTitle(videoId: string): Promise<string | null> {
  return serialized(async () => {
    const titles = [
      ...(await loadRecentVideos()).map((r) => [r.videoId, r.title]),
      ...(await loadFavoriteVideos()).map((f) => [f.videoId, f.title]),
      ...(await loadPracticePhrases()).map((p) => [p.videoId, p.videoTitle]),
    ];
    const known = titles.find(([id, title]) => id === videoId && !isProvisionalVideoTitle(title, id));
    return known?.[1] ?? null;
  });
}

/** 最近見た動画・お気に入り・練習フレーズに残っている、指定した動画の仮の名前を置き換える */
export function replaceProvisionalVideoTitles(videoId: string, title: string): Promise<void> {
  return serialized(async () => {
    const needsTitle = (id: string, current: string) =>
      id === videoId && isProvisionalVideoTitle(current, id);

    const recents = await loadRecentVideos();
    if (recents.some((r) => needsTitle(r.videoId, r.title))) {
      await writeList(
        STORAGE_KEYS.RECENT_VIDEOS,
        recents.map((r) => (needsTitle(r.videoId, r.title) ? { ...r, title } : r))
      );
    }
    const favorites = await loadFavoriteVideos();
    if (favorites.some((f) => needsTitle(f.videoId, f.title))) {
      await writeList(
        STORAGE_KEYS.FAVORITE_VIDEOS,
        favorites.map((f) => (needsTitle(f.videoId, f.title) ? { ...f, title } : f))
      );
    }
    const phrases = await loadPracticePhrases();
    if (phrases.some((p) => needsTitle(p.videoId, p.videoTitle))) {
      await writeList(
        STORAGE_KEYS.PRACTICE_PHRASES,
        phrases.map((p) => (needsTitle(p.videoId, p.videoTitle) ? { ...p, videoTitle: title } : p))
      );
    }
  });
}

/**
 * 指定IDの練習フレーズを削除する。練習した日と連続日数がさかのぼって減らないよう、練習結果は残す
 * @param id - 削除するフレーズのID
 */
export function deletePracticePhrase(id: string): Promise<void> {
  return serialized(async () => {
    const phrases = await loadPracticePhrases();
    await writeList(
      STORAGE_KEYS.PRACTICE_PHRASES,
      phrases.filter((p) => p.id !== id)
    );
  });
}

// ============================================================
// フレーズ練習結果
// ============================================================

type AttemptMonth = { key: string; attempts: PhraseAttempt[] };

/**
 * バージョン8までの1つの枠に入っている練習結果を月ごとの枠に分ける
 * 元の枠は全ての月を書き終えてから消し、月の枠へはIDで重複を除いて合わせるため、
 * 途中で失敗しても再実行で重複も欠けもなく完了できる
 */
async function splitLegacyAttempts(): Promise<void> {
  const legacyKey = STORAGE_KEYS.PHRASE_ATTEMPTS;
  await removeOldBackups(legacyKey);
  const attempts = await readList(legacyKey, phraseAttemptSchema);
  const attemptsByKey = new Map<string, PhraseAttempt[]>();
  for (const attempt of attempts) {
    const key = phraseAttemptsKey(attempt.date);
    const list = attemptsByKey.get(key);
    if (list) list.push(attempt);
    else attemptsByKey.set(key, [attempt]);
  }
  for (const [key, list] of attemptsByKey) {
    const ids = new Set(list.map((a) => a.id));
    const others = (await readList(key, phraseAttemptSchema)).filter((a) => !ids.has(a.id));
    await writeList(key, [...list, ...others]);
  }
  validatedLists.delete(legacyKey);
  await AsyncStorage.removeItem(legacyKey);
}

/** 練習結果を月の枠ごとに、新しい月から順に読み出す */
async function loadAttemptMonths(): Promise<AttemptMonth[]> {
  const prefix = `${STORAGE_KEYS.PHRASE_ATTEMPTS}:`;
  let allKeys = await readAllKeys();
  // 版の移行に入れると、元の枠が大きすぎて読めない端末でフレーズや設定まで読めなくなるため、ここで分ける。
  // 版に関係なく見るので、バージョン8以前のアプリへ戻して記録した分も合わせられる
  if (allKeys.includes(STORAGE_KEYS.PHRASE_ATTEMPTS)) {
    await splitLegacyAttempts();
    allKeys = await readAllKeys();
  }
  const keys = allKeys
    .filter((key) => key.startsWith(prefix) && /^\d{4}-\d{2}$/.test(key.slice(prefix.length)))
    .sort()
    .reverse();
  const jsons = await Promise.all(keys.map(readRaw));
  const months: AttemptMonth[] = [];
  for (const [i, key] of keys.entries()) {
    months.push({ key, attempts: await parseList(key, jsons[i], phraseAttemptSchema) });
  }
  return months;
}

/**
 * 全フレーズ練習結果を取得する
 */
export function getPhraseAttempts(): Promise<PhraseAttempt[]> {
  return serialized(async () => (await loadAttemptMonths()).flatMap((month) => month.attempts));
}

/** 条件に当てはまる練習結果を消す。該当のある月だけを書き換え、空になった月は枠ごと消す */
async function removePhraseAttempts(
  months: AttemptMonth[],
  shouldRemove: (attempt: PhraseAttempt) => boolean
): Promise<void> {
  for (const { key, attempts } of months) {
    const remaining = attempts.filter((a) => !shouldRemove(a));
    if (remaining.length === attempts.length) continue;
    if (remaining.length > 0) {
      await writeList(key, remaining);
    } else {
      validatedLists.delete(key);
      await AsyncStorage.removeItem(key);
    }
  }
}

async function savePhraseAttemptUnlocked(attempt: PhraseAttempt): Promise<void> {
  const valid = parseForWrite(STORAGE_KEYS.PHRASE_ATTEMPTS, phraseAttemptSchema, attempt);
  const key = phraseAttemptsKey(valid.date);
  const months = await loadAttemptMonths();
  const sameMonth = months.find((month) => month.key === key)?.attempts ?? [];
  await writeList(key, [valid, ...sameMonth.filter((a) => a.id !== valid.id)]);
  // 月をまたいで同じIDを再送したときに、前の月の分が重複して残らないようにする
  await removePhraseAttempts(
    months.filter((month) => month.key !== key),
    (a) => a.id === valid.id
  );
}

/**
 * フレーズ練習の結果を記録する。到達BPMは記録から求めるため、書き込みは練習結果の1回だけ
 * 対象フレーズが無ければ例外にする（削除済みフレーズへの孤児記録を防ぐ）。
 * attemptのIDをキーにした置き換え保存なので、途中で失敗しても再実行できる
 * @param attempt - 記録する練習結果
 */
export function recordPhraseResult(attempt: PhraseAttempt): Promise<void> {
  return serialized(async () => {
    const phrases = await loadPracticePhrases();
    if (!phrases.some((p) => p.id === attempt.phraseId)) {
      throw new PhraseNotFoundError();
    }
    await savePhraseAttemptUnlocked(attempt);
  });
}

/**
 * 記録したフレーズ練習の結果を1件取り消す。保存されていなければ何もしない
 * @param attempt - 取り消す練習結果
 */
export function undoPhraseResult(attempt: Pick<PhraseAttempt, "id">): Promise<void> {
  return serialized(async () => removePhraseAttempts(await loadAttemptMonths(), (a) => a.id === attempt.id));
}

// ============================================================
// 練習の続き
// ============================================================

function parsePracticeDraft(json: string): PracticeDraft | null {
  try {
    return practiceDraftSchema.safeParse(JSON.parse(json)).data ?? null;
  } catch {
    return null;
  }
}

/**
 * 端末に保存した練習の続きを取得する。未保存・内容が壊れている・版が違うときはnull
 * 当日限りのデータなので、読めない内容は退避せずに消す
 */
export function getPracticeDraft(): Promise<PracticeDraft | null> {
  return serialized(async () => {
    const json = await readRaw(STORAGE_KEYS.PRACTICE_DRAFT);
    if (json === null) return null;
    const draft = parsePracticeDraft(json);
    if (draft === null) {
      console.error("[storage] 練習の続きを読めないため破棄します");
      await AsyncStorage.removeItem(STORAGE_KEYS.PRACTICE_DRAFT);
    }
    return draft;
  });
}

/**
 * 練習の続きを保存する。nullを渡すと保存済みの内容を消す
 * 保存できない内容のときも、古い内容を次の起動で戻さないよう消してからStorageValidationErrorにする
 * @param draft - 保存する練習の続き
 */
export function savePracticeDraft(draft: PracticeDraft | null): Promise<void> {
  return serialized(async () => {
    const parsed = practiceDraftSchema.nullable().safeParse(draft);
    if (parsed.success && parsed.data !== null) {
      await writeObject(STORAGE_KEYS.PRACTICE_DRAFT, parsed.data);
      return;
    }
    await AsyncStorage.removeItem(STORAGE_KEYS.PRACTICE_DRAFT);
    if (!parsed.success) throw new StorageValidationError(STORAGE_KEYS.PRACTICE_DRAFT, parsed.error);
  });
}

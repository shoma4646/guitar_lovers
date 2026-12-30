/**
 * 練習画面のグローバル状態管理ストア
 * Zustandを使用してYouTube動画・メトロノーム・ABループの状態を管理する
 */

import { create } from "zustand";
import type { PracticeDraft } from "@/shared/lib/schemas/practiceDraft";
import type { ABLoop, Bookmark, PracticePhrase, TodayGoalBpm, VideoPreset } from "@/shared/types/models";
import { clampBpm } from "@/shared/constants/bpm";
import { DEFAULT_BEATS_PER_BAR, type BeatsPerBar } from "@/shared/constants/meter";
import { isYouTubeVideoId } from "@/shared/lib/schemas/youtubeVideoId";
import { isProvisionalVideoTitle } from "@/shared/lib/videoTitle";
import type { PlaybackRate } from "@/shared/constants/playback";

/** 練習タブ内のサブタブ */
export type PracticeSubTab = "practice" | "presets" | "favorites";

export { PLAYBACK_RATES, type PlaybackRate } from "@/shared/constants/playback";

/** フレーズ練習の既定の目標回数 */
export const DEFAULT_TARGET_REPS = 3;

/** 今日の練習メニューから開始した練習中フレーズの状態 */
export type ActivePhrasePractice = {
  phrase: PracticePhrase;
  /** 練習開始時の今日の目標BPM */
  goalBpm: TodayGoalBpm;
  /** 今日の目標BPMで弾く目標回数 */
  targetReps: number;
  /** 弾き終えた回数 */
  completedReps: number;
  /** このフレーズの練習を開始した時刻（Date.now()）。記録シートの練習時間をこのフレーズ単位で出すために使う */
  startedAt: number;
};

/** プリセットが用意した見本の区間 */
export type SampleLoop = {
  startSec: number;
  endSec: number;
  /** この区間を保存すると次からすぐ練習できることを案内するか */
  offersSaveGuide: boolean;
};

/** 練習ストアの状態 */
interface PracticeState {
  // --- YouTube動画 ---
  /** 入力中のURL */
  urlInput: string;
  /** 読み込み済みのYouTube動画ID */
  loadedVideoId: string | null;
  /** 動画タイトル */
  videoTitle: string;
  /** 読み込み中の動画のプレイヤーが準備完了を知らせたか。命令を受け付けるのは準備後だけ */
  playerReady: boolean;
  /** 動画の総時間（秒）。準備前、または準備後でもまだ分からなければnull */
  duration: number | null;
  /** 再生速度 */
  playbackRate: PlaybackRate;
  /**
   * 動画読み込み時の初期再生位置（秒）
   * loadVideo・rebuildPlayer呼び出し時のみ更新する。setABLoopでのA点調整では変えない
   * （WebViewの再読み込みをフレーズ練習開始時のみに限定するため）
   */
  videoStartSeconds: number;
  /**
   * 動画読み込み時にWebView側へ焼き込む初期再生速度
   * loadVideo呼び出し時のみ更新する。setPlaybackRateでのライブ変更では変えない
   * （同上の理由でWebView再読み込みを避けるため）
   */
  videoInitialRate: PlaybackRate;
  /**
   * プレイヤーを作り直すloadVideo・reloadVideo・rebuildPlayerのたびにインクリメントされる値
   * WebViewのkeyに渡し、HTML文字列が同一でも強制再マウント（＝再読み込み）させるために使う
   */
  videoLoadNonce: number;
  /**
   * 準備済みの同じ動画へloadVideoしたとき、プレイヤーを作り直さない代わりにインクリメントされる値
   * 画面側はこの変化を受けて、videoStartSeconds・videoInitialRate・区間をプレイヤーへ送り直す
   */
  videoRetargetNonce: number;
  /** 準備完了時に再生を始めず一時停止にするか。利用者が再生を求めていないのに音が出ないよう、起動時に戻した動画とrebuildPlayerで作り直した動画だけtrueにする */
  videoStartsPaused: boolean;

  // --- 練習の続き ---
  /** 練習の続きを戻したことを、まだ画面で知らせていないか */
  restoredNoticePending: boolean;

  // --- 練習サブタブ ---
  /** Practice画面のサブタブ選択状態。画面遷移をまたいで保持し、loadVideoのたびに「練習」へ戻す */
  practiceSubTab: PracticeSubTab;

  // --- 練習中のフレーズ ---
  /** 「今日の練習メニュー」から開始した練習中フレーズ。サブタブ切替で消えないようストアに保持する */
  activePhrasePractice: ActivePhrasePractice | null;
  /**
   * 結果記録中のattempt ID。保存失敗後の再送で同じIDを使い重複記録を防ぐため、
   * 練習中フレーズと同じ寿命でストアに保持する
   */
  pendingAttemptId: string | null;

  // --- 動画プレイヤーのエラー ---
  /** YouTubeプレイヤーのエラーコード（-1は読み込み失敗）。nullなら正常。動画を切り替えるまで保持する */
  playerError: number | null;

  // --- 練習時間 ---
  /** 練習タイマー開始時刻 */
  practiceStartTime: number | null;
  /** 停止済みの区間の経過練習時間の合計（ミリ秒）。秒への切り捨ては読み出し時に1回だけ行う */
  elapsedMs: number;

  // --- ABループ ---
  abLoop: ABLoop;
  /** 開いている動画の見本の区間。見本付きのプリセットから開いていなければnull */
  sampleLoop: SampleLoop | null;

  // --- ブックマーク ---
  bookmarks: Bookmark[];

  // --- 動画のテンポ ---
  /** 叩いて測った、読み込んでいる動画の等倍でのテンポ（BPM。丸めていない）。測っていなければnull */
  originalTempo: number | null;

  // --- メトロノーム ---
  metronomeBpm: number;
  /** 1小節の拍数。先頭の拍を強く鳴らす */
  metronomeBeatsPerBar: BeatsPerBar;
  metronomeEnabled: boolean;

  // --- 道具シート（メトロノーム・タイマー） ---
  /** メトロノーム・タイマーのシートの開閉。PracticeScreen（動画読み込み前）とPracticeTab（読み込み後）の
   * どちらのヘッダーからも同じシートを開けるよう、開閉状態自体をストアに持つ */
  toolsSheetOpen: boolean;

  // --- 動画追加シート ---
  /** 動画追加シートの開閉。練習タブの外（進捗タブ等）からも開けるようストアに持つ */
  addVideoSheetOpen: boolean;

  // --- 記録シートを開く依頼 ---
  /**
   * 切り替えの確認で「記録する」を選んだときの、練習タブへの記録シートを開く依頼。
   * afterSheetDismissed は開いていたシートが閉じ終わるのを待っている状態（iOSはモーダルを重ねて出せないため）
   */
  resultEntryRequest: "ready" | "afterSheetDismissed" | null;
  /** 起動時に、端末に保存した練習の続きの読み出しが終わったか */
  isPracticeDraftSettled: boolean;
  /** 進捗タブを卒業一覧で開くよう頼んでいるか */
  graduatedListRequested: boolean;

  // --- アクション ---
  setUrlInput: (url: string) => void;
  /**
   * 動画を読み込み、練習サブタブを「練習」に戻す
   * @param options.abLoop - 指定するとABループを空リセットせずこの値で開始する
   *   （フレーズからの練習再開で、区間を保持したまま動画を切り替えるために使用）
   * @param options.playbackRate - 指定するとその速度をWebView初期化時に焼き込み、
   *   選択中の再生速度としても反映する（未指定時は現在の再生速度を維持）
   */
  loadVideo: (
    videoId: string,
    title?: string,
    options?: {
      abLoop?: ABLoop;
      playbackRate?: PlaybackRate;
      /** 再生を始める位置（秒）。abLoopのA点があればそちらを優先する */
      startSeconds?: number;
      /**
       * 読み込み対象のフレーズID
       * 現在練習中のフレーズと同じIDならpendingAttemptId・練習中状態を維持する
       * （保存失敗後の再送で同じフレーズを開始し直しても、結果記録が重複しないため）
       */
      phraseId?: string;
    },
  ) => void;
  /**
   * プリセットの動画を読み込む。見本の区間があれば、ABループをオンにしてA点から始め、メトロノームのBPMも合わせる
   * @param options.offersSaveGuide - 見本の区間の保存を案内するか。見本の区間が無いプリセットでは無視する
   */
  loadPreset: (preset: VideoPreset, options?: { offersSaveGuide?: boolean }) => void;
  clearVideo: () => void;
  /** 開いている動画の仮の名前を置き換える。指定した動画を開いていないか、既に名前が付いていれば何もしない */
  resolveVideoTitle: (videoId: string, title: string) => void;
  /** 読み込み済みの動画を読み込み直す。練習中のフレーズ・区間・再生速度は保ち、プレイヤーのエラーを消す */
  reloadVideo: () => void;
  /**
   * 途中で動かなくなったプレイヤーを、一時停止の状態で作り直す。練習中のフレーズ・区間・ブックマーク・再生速度は保つ
   * @param resumeSeconds - 作り直したプレイヤーを合わせる再生位置（秒）
   */
  rebuildPlayer: (resumeSeconds: number) => void;
  /**
   * 今日の練習メニューからフレーズ練習を開始する
   * 動画・区間・再生速度・メトロノームのBPMと拍子・練習中フレーズを一貫して設定し、回数0から始める
   * @param playbackRate - 再生速度。省略するとフレーズを保存したときの速度
   */
  startPhrasePractice: (phrase: PracticePhrase, goalBpm: TodayGoalBpm, playbackRate?: PlaybackRate) => void;
  /**
   * 読み込み済みの動画のまま、練習中のフレーズとメトロノームのBPM・拍子だけを設定して回数0から始める
   * 動画・区間・ブックマークは作り直さない。フレーズの動画が読み込み中の動画と違えばstartPhrasePracticeと同じく読み込む
   */
  startPracticeOnLoadedVideo: (phrase: PracticePhrase, goalBpm: TodayGoalBpm) => void;
  /**
   * 練習中のフレーズの区間・再生速度・メトロノームのBPMと拍子だけをフレーズの設定に戻す
   * 弾き終えた回数と開始時刻は保つ。練習中のフレーズと別のフレーズを渡したときは何もしない
   * @param playbackRate - 再生速度。省略するとフレーズを保存したときの速度
   */
  restorePhraseSettings: (phrase: PracticePhrase, goalBpm: TodayGoalBpm, playbackRate?: PlaybackRate) => void;
  /** プレイヤーの準備完了を記録する。長さが分からなければnullを渡し、分かっている長さは消さない */
  markPlayerReady: (duration: number | null) => void;
  /** 準備後に判明した動画の長さを記録する */
  setDuration: (duration: number) => void;
  /** プレイヤーが画面から外れたとき、準備前の状態へ戻す */
  resetPlayerReady: () => void;
  setPlaybackRate: (rate: PlaybackRate) => void;
  startPracticeTimer: () => void;
  stopPracticeTimer: () => void;
  resetPracticeTimer: () => void;
  setABLoop: (loop: Partial<ABLoop>) => void;
  clearABLoop: () => void;
  addBookmark: (bookmark: Bookmark) => void;
  removeBookmark: (id: string) => void;
  /** 削除したブックマークを同じ id・位置・名前のまま一覧へ戻す（同じ id が既にあれば何もしない） */
  restoreBookmark: (bookmark: Bookmark) => void;
  setMetronomeBpm: (bpm: number) => void;
  setMetronomeEnabled: (enabled: boolean) => void;
  setMetronomeBeatsPerBar: (beatsPerBar: BeatsPerBar) => void;
  /** 叩いて測った、読み込んでいる動画の元のテンポを控える */
  setOriginalTempo: (bpm: number) => void;
  setToolsSheetOpen: (open: boolean) => void;
  setAddVideoSheetOpen: (open: boolean) => void;
  /**
   * 記録シートを開くよう練習タブへ依頼する。受け取る練習サブタブへ切り替え、
   * 道具シート・動画追加シートが開いていれば閉じ、閉じ終わるまで待たせる
   */
  requestResultEntry: () => void;
  /** シートが閉じ終わったと知らせる。閉じ終わりを待っていた記録シートの依頼を開ける状態にする */
  notifySheetDismissed: () => void;
  /** 記録シートを開く依頼を取り下げる（受け取ったとき） */
  clearResultEntryRequest: () => void;
  /** 進捗タブを卒業一覧で開くよう頼む。進捗タブが受け取ったら clearGraduatedListRequest で消す */
  requestGraduatedList: () => void;
  clearGraduatedListRequest: () => void;
  setPracticeSubTab: (tab: PracticeSubTab) => void;
  setActivePhrasePractice: (value: ActivePhrasePractice | null) => void;
  /** 練習中フレーズの弾き終えた回数を1増やし、増やした後の回数を返す（練習中でなければ何もせず0を返す） */
  incrementCompletedReps: () => number;
  /** 練習中フレーズの弾き終えた回数を1減らし、減らした後の回数を返す（0未満にはしない。練習中でなければ何もせず0を返す） */
  decrementCompletedReps: () => number;
  /** 結果記録を開始し、未発番なら新しいattempt IDを発番して返す（再送時は同じIDを返す） */
  beginResultEntry: (newId: string) => string;
  setPlayerError: (code: number | null) => void;
  /**
   * 端末に保存した練習の続きを戻す。プレイヤーの準備状態・動画の長さは戻さない
   * 既に動画を開いている・タイマーを使っている場合、その部分は今の状態を優先して戻さない
   */
  restorePracticeDraft: (draft: PracticeDraft) => void;
  /** 端末に保存した練習の続きの読み出しが、戻すものの有無や失敗によらず終わったと記録する */
  markPracticeDraftSettled: () => void;
  /** ストア評価のお願いをまだ出していない卒業の記録。無ければnull。recordedAtは記録した時刻（epoch ms） */
  pendingReviewGraduation: { attemptId: string; recordedAt: number } | null;
  setPendingReviewGraduation: (graduation: { attemptId: string; recordedAt: number } | null) => void;
  /** 端末のデータを全て消した回数。各タブの画面を作り直して、画面内だけで持つ選択も捨てるために使う */
  dataResetCount: number;
  /** 端末のデータを全て消した後、開いている動画・練習・タイマーも含めて起動直後の状態に戻す */
  resetAll: () => void;
  /** 練習の続きを戻したことを知らせ終えたと記録する */
  markRestoredNoticeShown: () => void;
}

// RNのURLクラスは正規表現による簡易実装でJest(Node)と解析結果が異なるため、new URL()を使わず自前で分解する
const YOUTUBE_URL_PATTERN =
  /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)*(?:youtube\.com|youtu\.be))(?::\d+)?(\/[^?#]*)?(?:\?([^#]*))?(?:#(.*))?$/i;

const PATH_ID_PREFIXES = ["embed", "shorts", "live"];

function videoIdCandidate(host: string, path: string, query: string): string | undefined {
  const segments = path.split("/").filter((s) => s !== "");
  if (host.toLowerCase().endsWith("youtu.be")) return segments[0];
  if (segments[0] === "watch") {
    return query
      .split("&")
      .find((param) => param.startsWith("v="))
      ?.slice("v=".length);
  }
  if (PATH_ID_PREFIXES.includes(segments[0])) return segments[1];
  return undefined;
}

/**
 * youtube.com / youtu.be（サブドメイン含む）のURL、または動画IDそのものから動画IDを取り出す
 * ホストが違う・IDが11文字の正しい形式でない場合はnullを返す
 */
function extractVideoId(input: string): string | null {
  if (isYouTubeVideoId(input)) return input;
  const match = input.match(YOUTUBE_URL_PATTERN);
  if (!match) return null;
  const [, host, path = "", query = ""] = match;
  const candidate = videoIdCandidate(host, path, query);
  return candidate !== undefined && isYouTubeVideoId(candidate) ? candidate : null;
}

const START_TIME_PATTERN = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/;

function parseStartTime(value: string): number | null {
  const match = value.match(START_TIME_PATTERN);
  if (!match || value === "") return null;
  const [hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  const total = hours * 3600 + minutes * 60 + seconds;
  return Number.isSafeInteger(total) ? total : null;
}

/**
 * YouTubeのURLに付いた再生開始位置（`t=83`・`t=1m23s`・`start=83`・`#t=83`など）を秒で取り出す
 * YouTubeのURLでない・指定が無い・秒数として読めない場合はnullを返す
 */
export function extractStartSeconds(input: string): number | null {
  const match = input.match(YOUTUBE_URL_PATTERN);
  if (!match) return null;
  const [, , , query = "", fragment = ""] = match;
  for (const param of [...query.split("&"), ...fragment.split("&")]) {
    const [name, value = ""] = param.split("=");
    if (name !== "t" && name !== "start") continue;
    const seconds = parseStartTime(value);
    if (seconds !== null) return seconds;
  }
  return null;
}

/** フレーズの区間と指定した再生速度で、そのフレーズの動画を読み込むときのオプション */
function phraseLoadOptions(phrase: PracticePhrase, playbackRate: PlaybackRate) {
  return {
    abLoop: { pointA: phrase.startSec, pointB: phrase.endSec, enabled: true },
    playbackRate,
    phraseId: phrase.id,
  };
}

/** 動画ごとに決まる拍子とテンポの、まだ決めていない状態 */
const NO_VIDEO_TEMPO = { metronomeBeatsPerBar: DEFAULT_BEATS_PER_BAR, originalTempo: null };

/** フレーズの練習を始めるときのメトロノームの設定 */
function phraseMetronomeState(phrase: PracticePhrase, goalBpm: TodayGoalBpm) {
  return {
    metronomeBpm: clampBpm(goalBpm),
    metronomeBeatsPerBar: phrase.beatsPerBar ?? DEFAULT_BEATS_PER_BAR,
  };
}

function newActivePhrasePractice(phrase: PracticePhrase, goalBpm: TodayGoalBpm): ActivePhrasePractice {
  return {
    phrase,
    goalBpm,
    targetReps: DEFAULT_TARGET_REPS,
    completedReps: 0,
    startedAt: Date.now(),
  };
}

/**
 * 練習タイマーの経過秒（停止済みの合計と計測中の区間を足し、1秒未満を切り捨てる）を返す
 */
export function practiceTimerSeconds(
  timer: Pick<PracticeState, "elapsedMs" | "practiceStartTime">,
  now: number,
): number {
  const runningMs = timer.practiceStartTime === null ? 0 : now - timer.practiceStartTime;
  return Math.floor((timer.elapsedMs + runningMs) / 1000);
}

function restoredVideoState(video: NonNullable<PracticeDraft["video"]>, current: PracticeState, awayMs: number) {
  return {
    loadedVideoId: video.id,
    videoTitle: video.title,
    playerReady: false,
    duration: null,
    playbackRate: video.playbackRate,
    videoStartSeconds: video.abLoop.pointA ?? 0,
    videoInitialRate: video.playbackRate,
    videoLoadNonce: current.videoLoadNonce + 1,
    videoStartsPaused: true,
    abLoop: video.abLoop,
    bookmarks: video.bookmarks,
    activePhrasePractice: video.activePractice && {
      ...video.activePractice,
      // アプリを終了していた間を練習時間に数えない
      startedAt: video.activePractice.startedAt + awayMs,
    },
    pendingAttemptId: video.pendingAttemptId,
    playerError: null,
    metronomeBpm: video.metronomeBpm,
    metronomeBeatsPerBar: video.metronomeBeatsPerBar,
    // 動画読み込み後はサブタブ切替が隠れるため、プレイヤーのあるpracticeを表示する
    practiceSubTab: "practice" as const,
  };
}

/**
 * 練習画面グローバルストア
 */
export const usePracticeStore = create<PracticeState>((set, get, store) => ({
  // 初期状態
  urlInput: "",
  loadedVideoId: null,
  videoTitle: "",
  playerReady: false,
  duration: null,
  playbackRate: 1.0,
  videoStartSeconds: 0,
  videoInitialRate: 1.0,
  videoLoadNonce: 0,
  videoRetargetNonce: 0,
  dataResetCount: 0,
  pendingReviewGraduation: null,
  videoStartsPaused: false,
  restoredNoticePending: false,
  practiceSubTab: "practice",
  activePhrasePractice: null,
  pendingAttemptId: null,
  playerError: null,
  practiceStartTime: null,
  elapsedMs: 0,
  abLoop: { pointA: null, pointB: null, enabled: false },
  sampleLoop: null,
  bookmarks: [],
  metronomeBpm: 120,
  metronomeBeatsPerBar: DEFAULT_BEATS_PER_BAR,
  originalTempo: null,
  metronomeEnabled: false,
  toolsSheetOpen: false,
  addVideoSheetOpen: false,
  resultEntryRequest: null,
  isPracticeDraftSettled: false,
  graduatedListRequested: false,

  // アクション実装
  setUrlInput: (url) => set({ urlInput: url }),

  loadVideo: (videoId, title = "", options) => {
    // URLとして入力された場合はIDを抽出する
    const id = extractVideoId(videoId) ?? videoId;
    // 速度未指定時は現在選択中の速度を維持する（WebView側にも改めて焼き込む）
    const nextPlaybackRate = options?.playbackRate ?? get().playbackRate;
    const current = get().activePhrasePractice;
    const samePhrase =
      options?.phraseId !== undefined && current?.phrase.id === options.phraseId;
    set((state) => {
      // 準備前のプレイヤーへ送った命令は無視されるため、作り直さないのは準備済みのときだけ
      const reusePlayer =
        state.loadedVideoId === id && state.playerReady && state.playerError === null;
      return {
        loadedVideoId: id,
        videoTitle: title,
        playerReady: reusePlayer,
        duration: reusePlayer ? state.duration : null,
        videoStartSeconds: options?.abLoop?.pointA ?? options?.startSeconds ?? 0,
        videoInitialRate: nextPlaybackRate,
        playbackRate: nextPlaybackRate,
        videoLoadNonce: reusePlayer ? state.videoLoadNonce : state.videoLoadNonce + 1,
        videoRetargetNonce: reusePlayer ? state.videoRetargetNonce + 1 : state.videoRetargetNonce,
        videoStartsPaused: false,
        abLoop: options?.abLoop ?? { pointA: null, pointB: null, enabled: false },
        sampleLoop: null,
        bookmarks: [],
        ...(state.loadedVideoId === id ? {} : NO_VIDEO_TEMPO),
        // 別の動画・別のフレーズに切り替えたら、前のフレーズへ結果が記録されないよう練習中状態を解除する
        activePhrasePractice: samePhrase ? state.activePhrasePractice : null,
        pendingAttemptId: samePhrase ? state.pendingAttemptId : null,
        playerError: null,
        // 動画読み込み後はサブタブ切替が隠れるため、どの入口から読み込んでもプレイヤーのあるpracticeを表示する
        practiceSubTab: "practice",
      };
    });
  },

  loadPreset: ({ videoId, title, loop }, options) => {
    if (!loop) {
      get().loadVideo(videoId, title);
      return;
    }
    const { startSec, endSec, bpm } = loop;
    get().loadVideo(videoId, title, { abLoop: { pointA: startSec, pointB: endSec, enabled: true } });
    set({
      metronomeBpm: bpm,
      sampleLoop: { startSec, endSec, offersSaveGuide: options?.offersSaveGuide ?? false },
    });
  },

  startPhrasePractice: (phrase, goalBpm, playbackRate = phrase.playbackRate) => {
    get().loadVideo(phrase.videoId, phrase.videoTitle, phraseLoadOptions(phrase, playbackRate));
    set({
      activePhrasePractice: newActivePhrasePractice(phrase, goalBpm),
      ...phraseMetronomeState(phrase, goalBpm),
    });
  },

  startPracticeOnLoadedVideo: (phrase, goalBpm) => {
    if (get().loadedVideoId !== phrase.videoId) {
      get().startPhrasePractice(phrase, goalBpm);
      return;
    }
    set({
      activePhrasePractice: newActivePhrasePractice(phrase, goalBpm),
      pendingAttemptId: null,
      ...phraseMetronomeState(phrase, goalBpm),
    });
  },

  restorePhraseSettings: (phrase, goalBpm, playbackRate = phrase.playbackRate) => {
    if (get().activePhrasePractice?.phrase.id !== phrase.id) return;
    get().loadVideo(phrase.videoId, phrase.videoTitle, phraseLoadOptions(phrase, playbackRate));
    set({ ...phraseMetronomeState(phrase, goalBpm) });
  },

  clearVideo: () =>
    set({
      loadedVideoId: null,
      videoTitle: "",
      playerReady: false,
      duration: null,
      videoStartSeconds: 0,
      videoInitialRate: 1.0,
      playbackRate: 1.0,
      urlInput: "",
      abLoop: { pointA: null, pointB: null, enabled: false },
      sampleLoop: null,
      bookmarks: [],
      ...NO_VIDEO_TEMPO,
      activePhrasePractice: null,
      pendingAttemptId: null,
      playerError: null,
    }),

  resolveVideoTitle: (videoId, title) => {
    const { loadedVideoId, videoTitle } = get();
    if (loadedVideoId === videoId && isProvisionalVideoTitle(videoTitle, videoId)) set({ videoTitle: title });
  },

  reloadVideo: () =>
    set((state) =>
      state.loadedVideoId === null
        ? {}
        : {
            playerReady: false,
            duration: null,
            videoInitialRate: state.playbackRate,
            videoLoadNonce: state.videoLoadNonce + 1,
            videoStartsPaused: false,
            playerError: null,
          }
    ),

  rebuildPlayer: (resumeSeconds) =>
    set((state) =>
      state.loadedVideoId === null
        ? {}
        : {
            playerReady: false,
            duration: null,
            videoStartSeconds: resumeSeconds,
            videoInitialRate: state.playbackRate,
            videoLoadNonce: state.videoLoadNonce + 1,
            videoStartsPaused: true,
          }
    ),

  markPlayerReady: (duration) =>
    set((state) => ({ playerReady: true, duration: duration ?? state.duration })),
  setDuration: (duration) => set({ duration }),
  resetPlayerReady: () => set({ playerReady: false, duration: null }),
  setPlaybackRate: (rate) => set({ playbackRate: rate }),

  startPracticeTimer: () =>
    set({ practiceStartTime: Date.now() }),

  stopPracticeTimer: () => {
    const { practiceStartTime, elapsedMs } = get();
    if (practiceStartTime) {
      set({ practiceStartTime: null, elapsedMs: elapsedMs + (Date.now() - practiceStartTime) });
    }
  },

  resetPracticeTimer: () =>
    set({ practiceStartTime: null, elapsedMs: 0 }),

  setABLoop: (loop) =>
    set((state) => ({ abLoop: { ...state.abLoop, ...loop } })),

  clearABLoop: () =>
    set({ abLoop: { pointA: null, pointB: null, enabled: false } }),

  addBookmark: (bookmark) =>
    set((state) => ({
      bookmarks: [...state.bookmarks, bookmark].sort((a, b) => a.time - b.time),
    })),

  removeBookmark: (id) =>
    set((state) => ({
      bookmarks: state.bookmarks.filter((b) => b.id !== id),
    })),

  restoreBookmark: (bookmark) =>
    set((state) =>
      state.bookmarks.some((b) => b.id === bookmark.id)
        ? state
        : { bookmarks: [...state.bookmarks, bookmark].sort((a, b) => a.time - b.time) },
    ),

  setMetronomeBpm: (bpm) => set({ metronomeBpm: clampBpm(bpm) }),
  setMetronomeEnabled: (enabled) => set({ metronomeEnabled: enabled }),
  setMetronomeBeatsPerBar: (beatsPerBar) => set({ metronomeBeatsPerBar: beatsPerBar }),
  setOriginalTempo: (bpm) => set({ originalTempo: bpm }),
  setToolsSheetOpen: (open) => set({ toolsSheetOpen: open }),
  setAddVideoSheetOpen: (open) => set({ addVideoSheetOpen: open }),
  requestResultEntry: () => {
    const { toolsSheetOpen, addVideoSheetOpen } = get();
    set({
      resultEntryRequest: toolsSheetOpen || addVideoSheetOpen ? "afterSheetDismissed" : "ready",
      toolsSheetOpen: false,
      addVideoSheetOpen: false,
      practiceSubTab: "practice",
    });
  },
  notifySheetDismissed: () => {
    if (get().resultEntryRequest === "afterSheetDismissed") set({ resultEntryRequest: "ready" });
  },
  clearResultEntryRequest: () => set({ resultEntryRequest: null }),
  requestGraduatedList: () => set({ graduatedListRequested: true }),
  clearGraduatedListRequest: () => set({ graduatedListRequested: false }),
  setPracticeSubTab: (tab) => set({ practiceSubTab: tab }),
  setActivePhrasePractice: (value) =>
    set({
      activePhrasePractice: value,
      pendingAttemptId: value === null ? null : get().pendingAttemptId,
    }),
  beginResultEntry: (newId) => {
    const current = get().pendingAttemptId;
    if (current) return current;
    set({ pendingAttemptId: newId });
    return newId;
  },
  incrementCompletedReps: () => {
    const active = get().activePhrasePractice;
    if (!active) return 0;
    const completedReps = active.completedReps + 1;
    set({ activePhrasePractice: { ...active, completedReps } });
    return completedReps;
  },
  decrementCompletedReps: () => {
    const active = get().activePhrasePractice;
    if (!active) return 0;
    const completedReps = Math.max(0, active.completedReps - 1);
    set({ activePhrasePractice: { ...active, completedReps } });
    return completedReps;
  },
  setPlayerError: (code) => set({ playerError: code }),

  restorePracticeDraft: (draft) =>
    set((state) => {
      const video = state.loadedVideoId === null ? draft.video : null;
      const timer = state.practiceStartTime === null && state.elapsedMs === 0 ? draft.timer : null;
      if (video === null && timer === null) return state;
      const awayMs = Math.max(0, Date.now() - Date.parse(draft.savedAt));
      return {
        ...(video !== null ? restoredVideoState(video, state, awayMs) : {}),
        ...(timer !== null ? { elapsedMs: timer.elapsedMs, practiceStartTime: timer.startedAt } : {}),
        restoredNoticePending: true,
      };
    }),
  markPracticeDraftSettled: () => set({ isPracticeDraftSettled: true }),
  setPendingReviewGraduation: (graduation) => set({ pendingReviewGraduation: graduation }),
  resetAll: () =>
    set((state) => ({
      ...store.getInitialState(),
      dataResetCount: state.dataResetCount + 1,
      isPracticeDraftSettled: state.isPracticeDraftSettled,
      videoLoadNonce: state.videoLoadNonce,
      videoRetargetNonce: state.videoRetargetNonce,
    })),
  markRestoredNoticeShown: () => set({ restoredNoticePending: false }),
}));

/** URLからYouTube動画IDを抽出するユーティリティ（外部公開） */
export { extractVideoId };

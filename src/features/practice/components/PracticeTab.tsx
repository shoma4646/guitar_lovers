/**
 * 練習タブ
 *
 * 動画読み込み前は今日の1本＋今日のフレーズ一覧、読み込み後は動画プレイヤー・操作パネル
 * （シークバー・ABループ・BPM・メトロノーム）・練習中バーの1画面を束ねるコンテナ。
 * WebViewの再生制御（sendToPlayer）はここで一元管理し、子コンポーネントへはpropsとして渡す。
 * メトロノームの音出しはPracticeScreen側が持ち、ここはBPM・ON/OFFの表示と操作だけを扱う。
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { View, Text, ScrollView, Alert, StyleSheet, AccessibilityInfo } from "react-native";
import WebView from "react-native-webview";
import { useSharedValue } from "react-native-reanimated";
import { useFocusEffect, useRouter } from "expo-router";
import { randomUUID } from "expo-crypto";
import * as Haptics from "expo-haptics";
import { usePracticeStore, type PlaybackRate } from "@/stores/practice";
import { colors, radius, textStyles } from "@/shared/theme";
import { IconButton } from "@/shared/components/atoms/IconButton";
import { toPracticeDay } from "@/shared/lib/practiceDay";
import { phrasePracticeSeconds } from "@/features/practice/lib/phrasePracticeSeconds";
import type { PracticePhrase, TodayGoalBpm } from "@/shared/types/models";
import { useSavePracticePhrase } from "@/features/practice/api/useSavePracticePhrase";
import { useRecordPhraseResult } from "@/features/practice/api/useRecordPhraseResult";
import { usePhraseAttempts } from "@/features/practice/api/usePhraseAttempts";
import { usePracticePhrases } from "@/features/practice/api/usePracticePhrases";
import { PhraseNotFoundError } from "@/shared/services/storage";
import { truncatePhraseName } from "@/shared/lib/truncatePhraseName";
import { useRunAfterDismiss } from "@/shared/hooks/useRunAfterDismiss";
import { usePracticeSettings } from "@/features/practice/api/usePracticeSettings";
import { usePlayIntent } from "@/features/practice/hooks/usePlayIntent";
import { useCountRep } from "@/features/practice/hooks/useCountRep";
import { useVideoPresets } from "@/features/practice/api/useVideoPresets";
import { useReminderPermissionPrompt } from "@/features/reminder/hooks/useReminderPermissionPrompt";
import { resolveBaseline, resolveCurrentBpm, resolveTodayProgress, willGraduate } from "@/features/practice/lib/progression";
import { buildPhraseAttempt, buildPracticePhrase } from "@/features/practice/lib/practiceRecords";
import { pickNextMenuEntry, planAfterResult, todayMenuCounts, type TodayMenuCounts } from "@/features/practice/lib/afterResult";
import { summarizePhraseProgress } from "@/features/progress/lib/phraseProgress";
import { formatSpokenDuration, formatSpokenDurationTenths } from "@/features/practice/lib/formatters";
import {
  applyPoint,
  didClearOppositePoint,
  isAtPhraseRange,
  isValidLoopRange,
  nudgePoint,
  pointSetAnnouncement,
  resolvePointTime,
} from "@/features/practice/lib/abLoop";
import type { PhraseEditRequest } from "@/features/practice/lib/phraseEdit";
import { stepBpm } from "@/features/practice/lib/tempo";
import { useMetronomeSettings } from "@/features/practice/hooks/useMetronomeSettings";
import { useConfirmPhraseSwitch } from "@/features/practice/hooks/useConfirmPhraseSwitch";
import { useSaveTimerSession } from "@/features/practice/hooks/useSaveTimerSession";
import { useCloseVideo } from "@/features/practice/hooks/useCloseVideo";
import { useBookmarkUndo } from "@/features/practice/hooks/useBookmarkUndo";
import { nextBookmarkLabel } from "@/features/practice/lib/bookmarkLabel";
import { useClearLoopWithConfirm } from "@/features/practice/hooks/useClearLoopWithConfirm";
import { usePausePlayerOnBlur } from "@/features/practice/hooks/usePausePlayerOnBlur";
import { PLAYER_LOAD_FAILED_CODE } from "@/features/practice/lib/playerError";
import type { SendToPlayer } from "@/features/practice/lib/playerFocus";
import { useSyncPlayerLoop } from "@/features/practice/hooks/useSyncPlayerLoop";
import { useKeepAwakeWhileFocused } from "@/shared/hooks/useKeepAwakeWhileFocused";
import { useHardwareBackWhileFocused } from "@/shared/hooks/useHardwareBackWhileFocused";
import { useInactivityTimeout } from "@/shared/hooks/useInactivityTimeout";
import { useWideScreenVideoMaxHeight } from "@/features/practice/hooks/useWideScreenVideoMaxHeight";
import { useFitsOneScreen } from "@/shared/hooks/useFitsOneScreen";
import { useIsShortScreen } from "@/shared/hooks/useIsShortScreen";
import {
  MIN_ONE_SCREEN_BUDGET,
  MIN_ONE_SCREEN_BUDGET_WHILE_PRACTICING,
  MIN_ONE_SCREEN_BUDGET_WITH_VIDEO_PHRASES,
  SCREEN_HORIZONTAL_PADDING,
} from "@/shared/constants/layout";
import { useTodayMenu } from "@/features/practice/hooks/useTodayMenu";
import {
  PRACTICE_KEEP_AWAKE_TAG,
  PRACTICE_IDLE_TIMEOUT_MS,
  shouldKeepAwakeDuringPractice,
} from "@/features/practice/lib/keepAwake";
import { VideoPlayerCard } from "./VideoPlayerCard";
import { PlaybackRateChips } from "./PlaybackRateChips";
import { PracticeControlPanel, type PointTimeSource } from "./PracticeControlPanel";
import { PhraseEditSheet } from "./PhraseEditSheet";
import { SavePhraseSheet, type SavePhraseRequest } from "./SavePhraseSheet";
import { TodayPickCard } from "./TodayPickCard";
import { TodayPhraseRows } from "./TodayPhraseRows";
import { AllPhrasesSheet } from "./AllPhrasesSheet";
import { PhraseResultSheet } from "./PhraseResultSheet";
import type { Graduation } from "./GraduationNotice";
import { RecordedResultToast, type RecordedResult } from "./RecordedResultToast";
import { PracticeSessionBar } from "./PracticeSessionBar";
import { PracticeMenuSheet } from "./PracticeMenuSheet";
import { PracticeTimerText } from "./PracticeTimerText";
import { VideoPhraseShortcuts } from "./VideoPhraseShortcuts";
import { VideoErrorCard } from "./VideoErrorCard";

const FINISH_NOTICE = "記録しました";
const NO_NEXT_PHRASE_MESSAGE = "今日のメニューで次に練習するフレーズはありません";
const SAMPLE_SAVE_GUIDE = "この区間をフレーズとして保存すると、明日はワンタップでここから始まります";
const RESTORED_NOTICE = "前回の続きを復元しました";
const NOTICE_VISIBLE_MS = 4000;
/** B点をずらした後、区間の終わりを耳で確かめるためにB点の何秒前から再生するか */
const NUDGE_PREVIEW_SEC = 1;

/** 「記録して次の1本へ」で、記録できたことと次に始まるフレーズ・BPMを伝える文 */
function nextPhraseNotice(phraseName: string, startBpm: number): string {
  return `${FINISH_NOTICE}。次は「${truncatePhraseName(phraseName)}」、${startBpm} BPM`;
}

/** 練習中のヘッダーに出す、今日の分の進み具合。幅が狭いと後ろから切れるため、残り本数を先に書く */
function practiceSubtitle({ total, remaining }: TodayMenuCounts, isInTodaySet: boolean): string {
  if (total > 0 && remaining === 0) return "今日の分は完了";
  return isInTodaySet || total === 0 ? `残り${remaining}本・今日の1本` : `残り${remaining}本・今日の分`;
}

/** 記録の知らせと、出したときの練習状態。練習状態が変わったら取り消しの受け付けを終える */
type ShownRecordedResult = {
  recorded: RecordedResult;
  videoId: string | null;
  activePhraseId: string | null;
};

type Props = {
  /** ヘッダーメニューの「別の動画を開く」から呼ぶ。AddVideoSheetの開閉はPracticeScreen側で持つ */
  onOpenAddVideo: () => void;
};

export function PracticeTab({ onOpenAddVideo }: Props) {
  const loadedVideoId = usePracticeStore((s) => s.loadedVideoId);
  const videoTitle = usePracticeStore((s) => s.videoTitle);
  const abLoop = usePracticeStore((s) => s.abLoop);
  const bookmarks = usePracticeStore((s) => s.bookmarks);
  const playbackRate = usePracticeStore((s) => s.playbackRate);
  const markPlayerReady = usePracticeStore((s) => s.markPlayerReady);
  const setDuration = usePracticeStore((s) => s.setDuration);
  const resetPlayerReady = usePracticeStore((s) => s.resetPlayerReady);
  const duration = usePracticeStore((s) => s.duration);
  const isPlayerReady = usePracticeStore((s) => s.playerReady);

  const loadPreset = usePracticeStore((s) => s.loadPreset);
  const setABLoop = usePracticeStore((s) => s.setABLoop);
  const addBookmark = usePracticeStore((s) => s.addBookmark);
  const setPlaybackRate = usePracticeStore((s) => s.setPlaybackRate);
  const startPhrasePractice = usePracticeStore((s) => s.startPhrasePractice);
  const startPracticeOnLoadedVideo = usePracticeStore((s) => s.startPracticeOnLoadedVideo);
  const restorePhraseSettings = usePracticeStore((s) => s.restorePhraseSettings);
  const startPracticeTimer = usePracticeStore((s) => s.startPracticeTimer);
  const stopPracticeTimer = usePracticeStore((s) => s.stopPracticeTimer);
  const resetPracticeTimer = usePracticeStore((s) => s.resetPracticeTimer);
  const videoStartSeconds = usePracticeStore((s) => s.videoStartSeconds);
  const videoInitialRate = usePracticeStore((s) => s.videoInitialRate);
  const videoLoadNonce = usePracticeStore((s) => s.videoLoadNonce);
  const videoRetargetNonce = usePracticeStore((s) => s.videoRetargetNonce);
  const videoStartsPaused = usePracticeStore((s) => s.videoStartsPaused);
  // 「今日の練習メニュー」から開始した練習中フレーズ。サブタブ切替をまたいで保持するためストアで管理する
  const activePractice = usePracticeStore((s) => s.activePhrasePractice);
  const setActivePractice = usePracticeStore((s) => s.setActivePhrasePractice);
  const incrementCompletedReps = usePracticeStore((s) => s.incrementCompletedReps);
  const decrementCompletedReps = usePracticeStore((s) => s.decrementCompletedReps);
  const setMetronomeBpm = usePracticeStore((s) => s.setMetronomeBpm);
  const setMetronomeEnabled = usePracticeStore((s) => s.setMetronomeEnabled);
  const setMetronomeBeatsPerBar = usePracticeStore((s) => s.setMetronomeBeatsPerBar);
  const originalTempo = usePracticeStore((s) => s.originalTempo);
  const setOriginalTempo = usePracticeStore((s) => s.setOriginalTempo);
  // 動画読み込み前後・PracticeScreenのヘッダーからも同じシートを開けるよう、開閉状態はストアで持つ
  const showMenu = usePracticeStore((s) => s.toolsSheetOpen);
  const setShowMenu = usePracticeStore((s) => s.setToolsSheetOpen);
  const showAddVideo = usePracticeStore((s) => s.addVideoSheetOpen);

  const router = useRouter();
  const { mutateAsync: savePhraseAsync } = useSavePracticePhrase();
  const { mutateAsync: recordResultAsync } = useRecordPhraseResult();
  const { data: allPhraseAttempts } = usePhraseAttempts();
  const { data: allPhrases = [] } = usePracticePhrases();
  const { data: presets = [] } = useVideoPresets();
  const { settings, updateSettings } = usePracticeSettings();
  const countRep = useCountRep();
  const promptReminderPermission = useReminderPermissionPrompt();
  const confirmSwitch = useConfirmPhraseSwitch();
  const { bpm: metronomeBpm, enabled: metronomeEnabled, beatsPerBar } = useMetronomeSettings();

  const [showResultSheet, setShowResultSheet] = useState(false);
  const [graduation, setGraduation] = useState<Graduation | null>(null);
  const [showSavePhrase, setShowSavePhrase] = useState(false);
  const [isSubmittingResult, setIsSubmittingResult] = useState(false);
  const isSubmittingResultRef = useRef(false);
  const [phraseElapsedSeconds, setPhraseElapsedSeconds] = useState<number | null>(null);
  const playerError = usePracticeStore((s) => s.playerError);
  const setPlayerError = usePracticeStore((s) => s.setPlayerError);
  const reloadVideo = usePracticeStore((s) => s.reloadVideo);
  const rebuildPlayer = usePracticeStore((s) => s.rebuildPlayer);
  const pendingAttemptId = usePracticeStore((s) => s.pendingAttemptId);
  const beginResultEntry = usePracticeStore((s) => s.beginResultEntry);

  // 見えないうちに取り消しの受付時間が過ぎないよう、別のタブや動画の追加シートの裏では知らせを出さない
  const [isTabBlurred, setIsTabBlurred] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setIsTabBlurred(false);
      return () => setIsTabBlurred(true);
    }, []),
  );

  const webViewRef = useRef<WebView>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const [showAllPhrases, setShowAllPhrases] = useState(false);
  const [editRequest, setEditRequest] = useState<PhraseEditRequest | null>(null);
  const { schedule: runAfterAllPhrasesDismissed, flush: handleAllPhrasesDismissed } = useRunAfterDismiss();
  const { schedule: runAfterMenuDismissed, flush: handleMenuDismissed } = useRunAfterDismiss();
  const { schedule: runAfterSaveDismissed, flush: handleSaveDismissed } = useRunAfterDismiss();
  const notifySheetDismissed = usePracticeStore((s) => s.notifySheetDismissed);

  const { reset: resetPlayIntent, noteCommand, noteState, wantsPlaying } = usePlayIntent();
  const sendToPlayer = useCallback<SendToPlayer>(
    (cmd) => {
      noteCommand(cmd);
      webViewRef.current?.postMessage(JSON.stringify(cmd));
    },
    [noteCommand],
  );
  const isPlayerMounted = useCallback(() => webViewRef.current !== null, []);
  const isPlayerHidden = usePausePlayerOnBlur(sendToPlayer, isPlayerMounted);
  const resendLoopToPlayer = useSyncPlayerLoop(abLoop, settings.loopGapSec, sendToPlayer);
  const { isInactive: isPracticeIdle, markActivity } = useInactivityTimeout(
    PRACTICE_IDLE_TIMEOUT_MS,
    activePractice !== null,
  );
  useKeepAwakeWhileFocused(
    shouldKeepAwakeDuringPractice({
      hasActivePhrase: activePractice !== null,
      metronomeEnabled,
      isIdle: isPracticeIdle,
    }),
    PRACTICE_KEEP_AWAKE_TAG,
  );

  const isTimerRunning = usePracticeStore((s) => s.practiceStartTime !== null);

  // 再生位置の高頻度な値（onTimeUpdateは再生中200msごと）はここに集約する。
  // currentTimeRef=JS側の同期読み取り用、currentTimeShared=シークバー描画用で、
  // どちらもZustandを経由しないためツリー全体の再レンダリングを起こさない
  const currentTimeRef = useRef(0);
  const currentTimeShared = useSharedValue(0);

  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const handlePlayingChange = useCallback(
    (playing: boolean) => {
      noteState(playing);
      setIsVideoPlaying(playing);
    },
    [noteState],
  );
  const handleLoopCompleted = useCallback(() => {
    // 保存シートを開いている間は、区間を聴いて確かめているだけなので数えない
    if (settings.countsLoops && !showSavePhrase) countRep();
  }, [settings.countsLoops, showSavePhrase, countRep]);

  // プレイヤーを作り直すと開始位置から再生し直すため、前のプレイヤーの再生位置を持ち越さない
  useEffect(() => {
    const { videoStartSeconds: startSeconds } = usePracticeStore.getState();
    currentTimeRef.current = startSeconds;
    currentTimeShared.value = startSeconds;
  }, [videoLoadNonce, currentTimeShared]);
  useEffect(() => {
    resetPlayIntent(!usePracticeStore.getState().videoStartsPaused);
    setIsVideoPlaying(false);
  }, [videoLoadNonce, resetPlayIntent]);

  const handleTimeUpdate = useCallback(
    (time: number) => {
      currentTimeRef.current = time;
      currentTimeShared.value = time;
      markActivity();
    },
    [currentTimeShared, markActivity],
  );

  const isRebuildingPlayerRef = useRef(false);
  const handlePlayerReady = useCallback(
    (videoDuration: number | null) => {
      isRebuildingPlayerRef.current = false;
      markPlayerReady(videoDuration);
      resendLoopToPlayer();
      // HTMLへ焼き込む開始位置は秒単位に切り捨てられるため、準備ができた時点で正確な開始位置へ合わせる
      if (videoStartSeconds > 0) sendToPlayer({ action: "seek", time: videoStartSeconds });
      // 準備中にタブを離れた・裏に回ったときの一時停止が届いていない場合に備え、見えていなければ止め直す
      if (isPlayerHidden() || videoStartsPaused) sendToPlayer({ action: "pause" });
    },
    [markPlayerReady, resendLoopToPlayer, videoStartSeconds, videoStartsPaused, sendToPlayer, isPlayerHidden],
  );

  const handlePlayerProcessGone = useCallback(() => {
    // 作り直した直後にまた落ちるなら、繰り返しても読み込み中のまま抜け出せないため案内に切り替える
    if (isRebuildingPlayerRef.current) {
      setPlayerError(PLAYER_LOAD_FAILED_CODE);
      return;
    }
    isRebuildingPlayerRef.current = true;
    rebuildPlayer(currentTimeRef.current);
  }, [rebuildPlayer, setPlayerError]);

  // プレイヤーごと画面が外れたら準備済みでなくなるため、次のloadVideoで作り直させる
  useEffect(() => () => resetPlayerReady(), [resetPlayerReady]);

  const initialRetargetNonceRef = useRef(videoRetargetNonce);
  useEffect(() => {
    if (videoRetargetNonce === initialRetargetNonceRef.current) return;
    const { videoStartSeconds: startSeconds, videoInitialRate: rate } = usePracticeStore.getState();
    currentTimeRef.current = startSeconds;
    currentTimeShared.value = startSeconds;
    resendLoopToPlayer();
    sendToPlayer({ action: "seek", time: startSeconds });
    sendToPlayer({ action: "setRate", rate });
    sendToPlayer({ action: "play" });
  }, [videoRetargetNonce, resendLoopToPlayer, sendToPlayer, currentTimeShared]);

  const handleTogglePlaying = useCallback(() => {
    sendToPlayer({ action: isVideoPlaying ? "pause" : "play" });
  }, [isVideoPlaying, sendToPlayer]);

  /** 指定した位置へ移す。プレイヤーからの再生位置の知らせ（約200msごと）を待たず、シークバーもすぐ動かす */
  const seekTo = useCallback(
    (time: number) => {
      currentTimeRef.current = time;
      currentTimeShared.value = time;
      sendToPlayer({ action: "seek", time });
    },
    [currentTimeShared, sendToPlayer],
  );
  const playFrom = useCallback(
    (time: number) => {
      seekTo(time);
      sendToPlayer({ action: "play" });
    },
    [seekTo, sendToPlayer],
  );

  const wasPlayingBeforeScrubRef = useRef(false);
  const resumeAfterScrub = useCallback(() => {
    if (wasPlayingBeforeScrubRef.current) sendToPlayer({ action: "play" });
  }, [sendToPlayer]);
  const handleScrubStart = useCallback(() => {
    wasPlayingBeforeScrubRef.current = wantsPlaying();
    sendToPlayer({ action: "pause" });
  }, [sendToPlayer, wantsPlaying]);

  const handleScrubEnd = useCallback(
    (time: number) => {
      seekTo(time);
      resumeAfterScrub();
    },
    [seekTo, resumeAfterScrub],
  );

  const { saveTimerSession, isSaving: isSavingSession } = useSaveTimerSession({
    videoId: loadedVideoId,
    onSaved: resetPracticeTimer,
    onDiscard: resetPracticeTimer,
  });

  const { removedBookmark, removeBookmark, undoRemoveBookmark } = useBookmarkUndo();

  const handleAddBookmark = useCallback(() => {
    addBookmark({
      id: randomUUID(),
      time: Math.floor(currentTimeRef.current),
      // 取り消し待ちの1件も含めて数え、元に戻したときに名前が重ならないようにする
      label: nextBookmarkLabel(removedBookmark ? [...bookmarks, removedBookmark] : bookmarks),
      createdAt: new Date().toISOString(),
    });
  }, [addBookmark, bookmarks, removedBookmark]);

  const [shownNotice, setShownNotice] = useState<string | null>(null);
  useEffect(() => {
    if (shownNotice === null) return;
    const timer = setTimeout(() => setShownNotice(null), NOTICE_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [shownNotice]);

  const showNotice = useCallback((notice: string) => {
    setShownNotice(notice);
    AccessibilityInfo.announceForAccessibility(notice);
  }, []);

  const handleSavePhrase = useCallback(
    async (input: SavePhraseRequest) => {
      if (!loadedVideoId) {
        Alert.alert("エラー", "動画を読み込んでから保存してください");
        throw new Error("動画が読み込まれていない");
      }
      if (abLoop.pointA === null || abLoop.pointB === null || !isValidLoopRange(abLoop)) {
        Alert.alert("エラー", "B点はA点より後に設定してください");
        throw new Error("区間が不正");
      }
      const phrase = buildPracticePhrase({
        id: randomUUID(),
        input,
        range: { pointA: abLoop.pointA, pointB: abLoop.pointB },
        video: { videoId: loadedVideoId, title: videoTitle },
        playbackRate,
        now: new Date().toISOString(),
      });
      await savePhraseAsync(phrase);
      runAfterSaveDismissed(() =>
        confirmSwitch(
          () => {
            startPracticeOnLoadedVideo(phrase, resolveTodayProgress(phrase, [], new Date()).targetBeforeToday);
            void promptReminderPermission();
          },
          () => void promptReminderPermission(),
          { keepsLoopAndBookmarks: true },
        ),
      );
      setShowSavePhrase(false);
      showNotice(`保存しました。「${truncatePhraseName(input.name)}」を練習メニューに追加しました`);
    },
    [
      loadedVideoId,
      videoTitle,
      abLoop,
      playbackRate,
      savePhraseAsync,
      promptReminderPermission,
      confirmSwitch,
      startPracticeOnLoadedVideo,
      showNotice,
      runAfterSaveDismissed,
    ],
  );

  // 確認ダイアログを経由せずフレーズ練習を開始する。「記録して次の1本へ」など、直前に
  // recordResultAsyncで保存済みで未保存の記録が無いことが分かっている遷移から使う
  const startPhraseDirectly = useCallback(
    (phrase: PracticePhrase, startBpm: TodayGoalBpm, playbackRate: PlaybackRate) => {
      startPhrasePractice(phrase, startBpm, playbackRate);
      // 読み込み前の一覧はScrollViewだが、読み込み後は同じ画面のまま切り替わるため
      // 一覧を開いていた場合に備えて先頭へ戻しておく（読み込み後は無関係でno-op）
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    },
    [startPhrasePractice],
  );

  const handleStartPhrase = useCallback(
    (phrase: PracticePhrase, startBpm: TodayGoalBpm, playbackRate: PlaybackRate) => {
      // 今練習中のフレーズを選び直したときは、回数を残したまま区間・速度・BPMだけを戻す
      if (activePractice?.phrase.id === phrase.id) {
        restorePhraseSettings(phrase, startBpm, playbackRate);
        return;
      }
      confirmSwitch(() => startPhraseDirectly(phrase, startBpm, playbackRate));
    },
    [activePractice, confirmSwitch, restorePhraseSettings, startPhraseDirectly],
  );

  const metronomeEnabledBeforeFinishRef = useRef(false);
  const videoPlayingBeforeFinishRef = useRef(false);
  const clearVideo = usePracticeStore((s) => s.clearVideo);
  const [shownResult, setShownResult] = useState<ShownRecordedResult | null>(null);
  const clearShownResult = useCallback(() => setShownResult(null), []);
  const activePhraseId = activePractice?.phrase.id ?? null;
  const isResultUndoable =
    shownResult !== null &&
    shownResult.videoId === loadedVideoId &&
    shownResult.activePhraseId === activePhraseId;
  useEffect(() => {
    if (isResultUndoable) return;
    setShownResult((current) => (current === shownResult ? null : current));
  }, [isResultUndoable, shownResult]);
  const setPendingReviewGraduation = usePracticeStore((s) => s.setPendingReviewGraduation);
  const handleResultUndone = useCallback(
    (undone: RecordedResult) => {
      setShownResult((current) => (current?.recorded === undone ? null : current));
      if (usePracticeStore.getState().pendingReviewGraduation?.attemptId === undone.attempt.id) {
        setPendingReviewGraduation(null);
      }
      showNotice(`「${truncatePhraseName(undone.phraseName)}」の記録を取り消しました`);
    },
    [showNotice, setPendingReviewGraduation],
  );

  const restoredNoticePending = usePracticeStore((s) => s.restoredNoticePending);
  const markRestoredNoticeShown = usePracticeStore((s) => s.markRestoredNoticeShown);
  useEffect(() => {
    if (!restoredNoticePending) return;
    showNotice(RESTORED_NOTICE);
    markRestoredNoticeShown();
  }, [restoredNoticePending, markRestoredNoticeShown, showNotice]);

  const handleFinishPractice = useCallback(() => {
    beginResultEntry(randomUUID());
    setPhraseElapsedSeconds(activePractice ? phrasePracticeSeconds(activePractice.startedAt, Date.now()) : null);
    metronomeEnabledBeforeFinishRef.current = metronomeEnabled;
    videoPlayingBeforeFinishRef.current = wantsPlaying();
    sendToPlayer({ action: "pause" });
    setMetronomeEnabled(false);
    setGraduation(null);
    setShowResultSheet(true);
  }, [activePractice, beginResultEntry, metronomeEnabled, sendToPlayer, setMetronomeEnabled, wantsPlaying]);

  const resultEntryRequest = usePracticeStore((s) => s.resultEntryRequest);
  const clearResultEntryRequest = usePracticeStore((s) => s.clearResultEntryRequest);
  useEffect(() => {
    if (resultEntryRequest !== "ready") return;
    clearResultEntryRequest();
    if (activePractice && !showResultSheet) handleFinishPractice();
  }, [resultEntryRequest, clearResultEntryRequest, activePractice, showResultSheet, handleFinishPractice]);

  const handleCloseResultSheet = useCallback(() => {
    setShowResultSheet(false);
    setMetronomeEnabled(metronomeEnabledBeforeFinishRef.current);
    if (videoPlayingBeforeFinishRef.current) sendToPlayer({ action: "play" });
  }, [sendToPlayer, setMetronomeEnabled]);

  const todayMenu = useTodayMenu();
  const videoPhraseEntries = activePractice
    ? []
    : todayMenu.filter((entry) => entry.phrase.videoId === loadedVideoId);

  const idleBudget = videoPhraseEntries.length > 0 ? MIN_ONE_SCREEN_BUDGET_WITH_VIDEO_PHRASES : MIN_ONE_SCREEN_BUDGET;
  const minBudget = activePractice ? MIN_ONE_SCREEN_BUDGET_WHILE_PRACTICING : idleBudget;
  const fitsOneScreen = useFitsOneScreen(minBudget);
  const videoMaxHeight = useWideScreenVideoMaxHeight(minBudget);
  // 練習中バーに押し出されてメトロノームの操作が隠れるほど低い画面だけ、動画と間隔を詰める
  const hasShortScreen = useIsShortScreen();
  const compact = activePractice !== null && hasShortScreen;

  const activePhraseAttempts = useMemo(
    () =>
      activePractice
        ? (allPhraseAttempts ?? []).filter((a) => a.phraseId === activePractice.phrase.id)
        : [],
    [activePractice, allPhraseAttempts],
  );

  const requestGraduatedList = usePracticeStore((s) => s.requestGraduatedList);
  const { schedule: runAfterGraduationDismissed, flush: handleGraduationDismissed } = useRunAfterDismiss();

  const handleSubmitResult = useCallback(
    async ({ result, rebased }: { result: "ok" | "partial" | "ng"; rebased: boolean }, action: "next" | "finish") => {
      // stateの更新は次のレンダーまで反映されないため、同一イベントループ内の二度押しは
      // refで止める。押し分けられた2つのボタンから同時に走るのを防ぐ
      if (!activePractice || isSubmittingResultRef.current) return;
      isSubmittingResultRef.current = true;
      setIsSubmittingResult(true);
      try {
        const attempt = buildPhraseAttempt({
          id: pendingAttemptId ?? randomUUID(),
          phraseId: activePractice.phrase.id,
          date: new Date().toISOString(),
          bpm: metronomeBpm,
          result,
          completedReps: activePractice.completedReps,
          rebased,
          goalBpm: todayMenu.find((entry) => entry.phrase.id === activePractice.phrase.id)?.today.targetBeforeToday,
          durationSec: phraseElapsedSeconds,
          playbackRate,
        });
        try {
          await recordResultAsync(attempt);
        } catch (error) {
          if (error instanceof PhraseNotFoundError) {
            Alert.alert("記録できません", "このフレーズは削除されています");
            setShowResultSheet(false);
            setActivePractice(null);
            return;
          }
          // 保存失敗はshowMutationErrorがAlertを表示済み。シートと練習状態は保持し再送できるようにする
          return;
        }
        const { phrase } = activePractice;
        const plan = planAfterResult({ phrase, todayMenu });
        const graduates = allPhraseAttempts !== undefined && willGraduate(phrase, activePhraseAttempts, attempt);
        setShowResultSheet(false);
        // 保存済みなので、次のフレーズへ進む前に完了させる。先に完了させないと、直後の
        // 遷移がconfirmSwitchの「未保存の記録」として誤検知したり、再送時に同じattempt IDを
        // 使い回して今回の記録を上書きしてしまう。
        // 記録した本人が今も練習中のときだけ消す（この後に別フレーズが始まっていたら消さない）
        const isStillRecordedPractice =
          usePracticeStore.getState().activePhrasePractice?.phrase.id === phrase.id;
        if (isStillRecordedPractice) {
          setActivePractice(null);
          if (action === "finish") clearVideo();
        }

        const showRecorded = (message: string) => {
          setShownNotice(null);
          const { loadedVideoId: videoId, activePhrasePractice } = usePracticeStore.getState();
          setShownResult({
            recorded: { attempt, phraseName: phrase.name, message },
            videoId,
            activePhraseId: activePhrasePractice?.phrase.id ?? null,
          });
        };
        const proceed = () => {
          // 卒業の知らせを閉じ終わるまでに別の練習が始まっていたら、その練習は上書きしない
          const isPracticingAnother = usePracticeStore.getState().activePhrasePractice !== null;
          if (action === "next" && plan.next && !isPracticingAnother) {
            // 直前に保存が成功しており未保存の記録は無いため、確認ダイアログを経由せず開始する
            startPhraseDirectly(plan.next.phrase, plan.next.startBpm, plan.next.playbackRate);
            setMetronomeEnabled(metronomeEnabledBeforeFinishRef.current);
            showRecorded(nextPhraseNotice(plan.next.phrase.name, usePracticeStore.getState().metronomeBpm));
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          } else {
            showRecorded(plan.next ? FINISH_NOTICE : `${FINISH_NOTICE}。${NO_NEXT_PHRASE_MESSAGE}`);
          }
        };
        if (!graduates) {
          proceed();
          return;
        }
        setPendingReviewGraduation({ attemptId: attempt.id, recordedAt: Date.now() });
        const practiced = [...activePhraseAttempts, attempt];
        const close = () => setGraduation((current) => current && { ...current, visible: false });
        runAfterGraduationDismissed(proceed);
        setGraduation({
          visible: true,
          phraseName: phrase.name,
          startBpm: resolveBaseline(phrase, practiced).bpm,
          reachedBpm: attempt.bpm,
          practicedDays: new Set(practiced.map((a) => toPracticeDay(new Date(a.date)))).size,
          continuation: !plan.next ? "findPhrase" : action === "next" ? "nextPhrase" : "finish",
          onClose: close,
          onDismissed: () => {
            setGraduation(null);
            handleGraduationDismissed();
          },
          onOpenGraduatedList: () => {
            runAfterGraduationDismissed(() => {
              if (usePracticeStore.getState().activePhrasePractice === null) clearVideo();
              showRecorded(FINISH_NOTICE);
              requestGraduatedList();
              router.push("/(tabs)/progress");
            });
            close();
          },
          onFindNextPhrase: () => {
            runAfterGraduationDismissed(() => {
              proceed();
              onOpenAddVideo();
            });
            close();
          },
        });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } finally {
        isSubmittingResultRef.current = false;
        setIsSubmittingResult(false);
      }
    },
    [
      activePractice,
      pendingAttemptId,
      recordResultAsync,
      setActivePractice,
      setMetronomeEnabled,
      phraseElapsedSeconds,
      playbackRate,
      metronomeBpm,
      todayMenu,
      startPhraseDirectly,
      clearVideo,
      allPhraseAttempts,
      activePhraseAttempts,
      runAfterGraduationDismissed,
      handleGraduationDismissed,
      requestGraduatedList,
      setPendingReviewGraduation,
      router,
      onOpenAddVideo,
    ],
  );

  const handleTryPreset = useCallback(() => {
    const preset = presets[0];
    if (!preset) return;
    confirmSwitch(() => {
      const offersSaveGuide = allPhrases.length === 0;
      loadPreset(preset, { offersSaveGuide });
      if (preset.loop && offersSaveGuide) AccessibilityInfo.announceForAccessibility(SAMPLE_SAVE_GUIDE);
    });
  }, [presets, allPhrases.length, confirmSwitch, loadPreset]);
  const offersSaveGuide = usePracticeStore((s) => s.sampleLoop?.offersSaveGuide ?? false);
  const showsSaveGuide = offersSaveGuide && allPhrases.length === 0 && isValidLoopRange(abLoop);

  const handleCloseVideo = useCloseVideo();
  const isSheetOpen = showMenu || showAddVideo || showResultSheet || showSavePhrase || editRequest !== null;
  useHardwareBackWhileFocused(loadedVideoId !== null && !isSheetOpen, handleCloseVideo);
  const handleClearLoop = useClearLoopWithConfirm();

  const handleTapPoint = useCallback(
    (point: "A" | "B") => {
      const time = point === "A" ? abLoop.pointA : abLoop.pointB;
      if (time !== null) seekTo(time);
    },
    [abLoop, seekTo],
  );

  const handlePlayFromA = useCallback(() => {
    if (abLoop.pointA !== null) playFrom(abLoop.pointA);
  }, [abLoop.pointA, playFrom]);

  const canNudge = useCallback(
    (point: "A" | "B", deltaSec: number) => nudgePoint(abLoop, point, deltaSec, duration) !== null,
    [abLoop, duration],
  );
  const handleNudge = useCallback(
    (point: "A" | "B", deltaSec: number) => {
      const next = nudgePoint(abLoop, point, deltaSec, duration);
      if (next === null || next.pointA === null || next.pointB === null) return;
      setABLoop(next);
      void Haptics.selectionAsync();
      const time = point === "A" ? next.pointA : next.pointB;
      AccessibilityInfo.announceForAccessibility(
        pointSetAnnouncement(abLoop, next, point, formatSpokenDurationTenths(time)),
      );
      playFrom(point === "A" ? next.pointA : Math.max(next.pointA, next.pointB - NUDGE_PREVIEW_SEC));
    },
    [abLoop, duration, setABLoop, playFrom],
  );

  // 長押しは指が触れてから約0.5秒後に成立するため、触れた瞬間の再生位置を控えておく
  const pointPressInTimeRef = useRef<number | null>(null);
  const handlePressInPoint = useCallback(() => {
    pointPressInTimeRef.current = currentTimeRef.current;
  }, []);

  const handleSetPoint = useCallback(
    (point: "A" | "B", at: PointTimeSource) => {
      const playbackTime =
        at === "pressIn" ? (pointPressInTimeRef.current ?? currentTimeRef.current) : currentTimeRef.current;
      const time = resolvePointTime(point, playbackTime, duration);
      const next = applyPoint(abLoop, point, time);
      setABLoop(next);
      if (didClearOppositePoint(abLoop, next, point)) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } else {
        void Haptics.selectionAsync();
      }
      AccessibilityInfo.announceForAccessibility(
        pointSetAnnouncement(abLoop, next, point, formatSpokenDuration(time)),
      );
    },
    [abLoop, duration, setABLoop],
  );

  const handleToggleLoop = useCallback(() => {
    if (!isValidLoopRange(abLoop)) return;
    setABLoop({ enabled: !abLoop.enabled });
  }, [abLoop, setABLoop]);

  const handleStepMetronomeBpm = useCallback(
    (delta: number) => setMetronomeBpm(stepBpm(metronomeBpm, delta)),
    [metronomeBpm, setMetronomeBpm],
  );

  const handleToggleMetronome = useCallback(
    () => setMetronomeEnabled(!metronomeEnabled),
    [metronomeEnabled, setMetronomeEnabled],
  );

  const handleTapTempo = useCallback(
    (bpm: number) => {
      if (loadedVideoId !== null) setOriginalTempo(bpm / playbackRate);
    },
    [loadedVideoId, playbackRate, setOriginalTempo],
  );

  // 記録を読めていない間に求めると、到達BPMが保存時のBPMまで下がって見える
  const isReachedBpmKnown = allPhraseAttempts !== undefined;
  const resultSheetProgress = useMemo(
    () =>
      activePractice && isReachedBpmKnown
        ? summarizePhraseProgress(activePractice.phrase, activePhraseAttempts)
        : null,
    [activePractice, activePhraseAttempts, isReachedBpmKnown],
  );

  const panelPhraseProgress = activePractice && isReachedBpmKnown
    ? {
        lastReachedBpm: resolveCurrentBpm(activePractice.phrase, activePhraseAttempts),
        bpmToGraduate: Math.max(0, activePractice.phrase.targetBpm - metronomeBpm),
      }
    : null;

  const todayCounts = todayMenuCounts(todayMenu);
  const nextMenuEntry = activePractice ? pickNextMenuEntry(todayMenu, activePractice.phrase.id) : undefined;
  const headerTitle = activePractice?.phrase.name ?? (videoTitle || "動画を再生中");
  const headerSubtitle = activePractice
    ? practiceSubtitle(
        todayCounts,
        todayMenu.some((entry) => entry.isInTodaySet && entry.phrase.id === activePractice.phrase.id),
      )
    : null;

  const noticeBanner = shownNotice !== null && (
    <View testID="practice-notice" style={styles.notice}>
      <Text style={styles.noticeText} maxFontSizeMultiplier={1.3}>{shownNotice}</Text>
    </View>
  );

  const recordedToast = shownResult && isResultUndoable && !isTabBlurred && !showAddVideo && (
    <RecordedResultToast
      key={shownResult.recorded.attempt.id}
      recorded={shownResult.recorded}
      onExpire={clearShownResult}
      onUndone={handleResultUndone}
    />
  );

  const menuSheet = (
    <PracticeMenuSheet
      visible={showMenu}
      onClose={() => setShowMenu(false)}
      activePhraseId={activePractice?.phrase.id ?? null}
      onSelectPhrase={handleStartPhrase}
      onEditPhrase={(request) => {
        runAfterMenuDismissed(() => setEditRequest(request));
        setShowMenu(false);
      }}
      metronomeBpm={metronomeBpm}
      metronomeEnabled={metronomeEnabled}
      metronomeBeatsPerBar={beatsPerBar}
      onChangeMetronomeBeatsPerBar={setMetronomeBeatsPerBar}
      onTapTempo={(bpm) => {
        setMetronomeBpm(Math.round(bpm));
        handleTapTempo(bpm);
      }}
      onStepMetronomeBpm={handleStepMetronomeBpm}
      onToggleMetronome={handleToggleMetronome}
      practiceSettings={settings}
      onChangePracticeSettings={updateSettings}
      isTimerRunning={isTimerRunning}
      onToggleTimer={isTimerRunning ? stopPracticeTimer : startPracticeTimer}
      onSaveSession={() => void saveTimerSession()}
      isSavingSession={isSavingSession}
      hasVideo={loadedVideoId !== null}
      bookmarks={bookmarks}
      videoDuration={duration ?? 0}
      onAddBookmark={handleAddBookmark}
      onRemoveBookmark={removeBookmark}
      removedBookmark={removedBookmark}
      onUndoRemoveBookmark={undoRemoveBookmark}
      onSeekBookmark={seekTo}
      onOpenAddVideo={() => {
        runAfterMenuDismissed(onOpenAddVideo);
        setShowMenu(false);
      }}
      onDismissed={() => {
        handleMenuDismissed();
        notifySheetDismissed();
      }}
      onCloseVideo={handleCloseVideo}
    />
  );

  // 卒業の知らせを出したまま動画が閉じても残るよう、2つのreturnで同じkeyにしてマウントし続ける
  const resultSheet = (
    <PhraseResultSheet
      key="phrase-result"
      visible={showResultSheet}
      phrase={activePractice?.phrase ?? null}
      bpm={metronomeBpm}
      progress={resultSheetProgress}
      attempts={activePhraseAttempts}
      phraseElapsedSeconds={phraseElapsedSeconds}
      completedReps={activePractice?.completedReps ?? 0}
      targetReps={activePractice?.targetReps ?? 0}
      graduation={graduation}
      onChangeCompletedReps={(delta) => (delta > 0 ? incrementCompletedReps() : decrementCompletedReps())}
      hasNextPhrase={nextMenuEntry !== undefined}
      isSubmitting={isSubmittingResult}
      onClose={handleCloseResultSheet}
      onSubmit={handleSubmitResult}
    />
  );

  // 編集中に動画が読み込まれても入力が消えないよう、2つのreturnで同じkeyにしてマウントし続ける
  const editSheet = editRequest && (
    <PhraseEditSheet key="phrase-edit" request={editRequest} onClose={() => setEditRequest(null)} />
  );

  if (!loadedVideoId) {
    return (
      // 省略されると動画の読み込みでネイティブの親が変わり、開いている編集シートが閉じて出し直されるため実体を残す
      <View style={styles.container} collapsable={false}>
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ gap: 12 }}>
            {recordedToast}
            {noticeBanner}
            <TodayPickCard
              onStartPhrase={handleStartPhrase}
              onTryPreset={handleTryPreset}
              onOpenAddVideo={onOpenAddVideo}
              onEditPhrase={setEditRequest}
            />
            <TodayPhraseRows
              onStartPhrase={handleStartPhrase}
              onOpenAllPhrases={() => setShowAllPhrases(true)}
              onEditPhrase={setEditRequest}
            />
          </View>
        </ScrollView>

        <AllPhrasesSheet
          visible={showAllPhrases}
          onClose={() => setShowAllPhrases(false)}
          onStartPhrase={(phrase, startBpm, rate) => {
            setShowAllPhrases(false);
            handleStartPhrase(phrase, startBpm, rate);
          }}
          onEditPhrase={(request) => {
            runAfterAllPhrasesDismissed(() => setEditRequest(request));
            setShowAllPhrases(false);
          }}
          onDismissed={handleAllPhrasesDismissed}
        />

        {graduation && resultSheet}
        {menuSheet}
        {editSheet}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, justifyContent: "space-between" }} onTouchStart={markActivity}>
      <ScrollWhenOverflow enabled={!fitsOneScreen || isResultUndoable || shownNotice !== null || showsSaveGuide}>
        <View style={{ gap: compact ? 4 : 10 }}>
          <View testID="practice-video-header" style={[styles.header, compact && styles.headerCompact]}>
            <IconButton name="arrow_back" accessibilityLabel="今日の練習へ戻る" onPress={handleCloseVideo} />
            <IconButton name="menu" accessibilityLabel="メニューを開く" onPress={() => setShowMenu(true)} />
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={styles.headerTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {headerTitle}
              </Text>
              <View style={styles.headerSubRow}>
                {headerSubtitle && (
                  <Text style={styles.headerSubtitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {headerSubtitle}
                  </Text>
                )}
                <PracticeTimerText style={styles.headerTimer} maxFontSizeMultiplier={1.3} />
              </View>
            </View>
            <IconButton name="settings" accessibilityLabel="設定を開く" onPress={() => router.push("/settings")} />
          </View>

          {playerError !== null ? (
            <VideoErrorCard
              code={playerError}
              onOpenAddVideo={onOpenAddVideo}
              onEditPhrase={setEditRequest}
              onStartNextPhrase={
                nextMenuEntry
                  ? () =>
                      handleStartPhrase(
                        nextMenuEntry.phrase,
                        nextMenuEntry.today.targetBeforeToday,
                        nextMenuEntry.playbackRate,
                      )
                  : undefined
              }
            />
          ) : (
            <>
              <VideoPlayerCard
                key={videoLoadNonce}
                ref={webViewRef}
                videoId={loadedVideoId}
                compact={compact}
                maxHeight={videoMaxHeight}
                startSeconds={videoStartSeconds}
                initialRate={videoInitialRate}
                startsPaused={videoStartsPaused}
                isLoading={!isPlayerReady}
                onTimeUpdate={handleTimeUpdate}
                onPlayerReady={handlePlayerReady}
                onDurationKnown={setDuration}
                onPlayerError={setPlayerError}
                onUnexpectedNavigation={reloadVideo}
                onProcessGone={handlePlayerProcessGone}
                onPlayingChange={handlePlayingChange}
                onRateChange={setPlaybackRate}
                onLoopCompleted={handleLoopCompleted}
              />

              <VideoPhraseShortcuts
                entries={videoPhraseEntries}
                onStart={(entry) => handleStartPhrase(entry.phrase, entry.today.targetBeforeToday, entry.playbackRate)}
              />

              <PlaybackRateChips
                value={playbackRate}
                onChange={(rate: PlaybackRate) => {
                  setPlaybackRate(rate);
                  sendToPlayer({ action: "setRate", rate });
                }}
              />

              <PracticeControlPanel
                compact={compact}
                abLoop={abLoop}
                isPlayerReady={isPlayerReady}
                currentTimeShared={currentTimeShared}
                duration={duration}
                isPlaying={isVideoPlaying}
                onTogglePlaying={handleTogglePlaying}
                onPlayFromA={handlePlayFromA}
                onToggleLoop={handleToggleLoop}
                onClearLoop={handleClearLoop}
                isAtActivePhraseRange={
                  activePractice !== null && isAtPhraseRange(abLoop, activePractice.phrase)
                }
                onTapPoint={handleTapPoint}
                onPressInPoint={handlePressInPoint}
                onSetPoint={handleSetPoint}
                onScrubStart={handleScrubStart}
                onScrubEnd={handleScrubEnd}
                onScrubCancel={resumeAfterScrub}
                bookmarkCount={bookmarks.length}
                onAddBookmark={handleAddBookmark}
                onOpenSavePhrase={() => setShowSavePhrase(true)}
                hasNoPhrases={allPhrases.length === 0}
                saveGuide={showsSaveGuide ? SAMPLE_SAVE_GUIDE : null}
                metronomeBpm={metronomeBpm}
                metronomeEnabled={metronomeEnabled}
                metronomeBeatsPerBar={beatsPerBar}
                onChangeMetronomeBeatsPerBar={setMetronomeBeatsPerBar}
                onStepMetronomeBpm={handleStepMetronomeBpm}
                onToggleMetronome={handleToggleMetronome}
                phraseProgress={panelPhraseProgress}
              />
            </>
          )}
        </View>
      </ScrollWhenOverflow>
      {/* 上に置くと消えた瞬間に動画と操作ボタンが動いて押し間違え、重ねると「元に戻す」を誤って押すため、下端に場所を取って置く */}
      {(recordedToast || noticeBanner) && (
        <View style={styles.noticeArea}>
          {recordedToast}
          {noticeBanner}
        </View>
      )}

      {activePractice && (
        <PracticeSessionBar
          practice={activePractice}
          metronomeBpm={metronomeBpm}
          onIncrement={countRep}
          onDecrement={decrementCompletedReps}
          onFinish={handleFinishPractice}
        />
      )}

      {resultSheet}
      {menuSheet}
      {editSheet}

      <SavePhraseSheet
        visible={showSavePhrase}
        onClose={() => setShowSavePhrase(false)}
        onDismissed={handleSaveDismissed}
        defaultBpm={metronomeBpm}
        defaultBeatsPerBar={beatsPerBar}
        originalTempo={originalTempo}
        onTapTempo={handleTapTempo}
        range={
          abLoop.pointA !== null && abLoop.pointB !== null
            ? { pointA: abLoop.pointA, pointB: abLoop.pointB }
            : null
        }
        canNudge={canNudge}
        onNudge={handleNudge}
        existingPhrases={allPhrases}
        onSave={handleSavePhrase}
      />
    </View>
  );
}

/** 1画面に収まらないときだけ中身をスクロールさせる。練習中バーをこの外に置き、下端に固定したまま届くようにする */
function ScrollWhenOverflow({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const scrollRef = useRef<ScrollView>(null);
  const wasEnabledRef = useRef(enabled);
  const hasFlashedRef = useRef(false);
  const frameHeightRef = useRef(0);
  const contentHeightRef = useRef(0);
  useEffect(() => {
    // 新アーキテクチャのiOS ScrollViewは中身が縮んでも位置を補正しないため、無効化時に先頭へ戻さないとヘッダーが切れたまま戻せなくなる
    if (wasEnabledRef.current && !enabled) {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
    wasEnabledRef.current = enabled;
    if (!enabled) hasFlashedRef.current = false;
  }, [enabled]);

  // iOSのスクロールバーは動かすまで出ないため、続きがあることを一度だけ見せる
  const flashWhenOverflowing = () => {
    const isMeasured = frameHeightRef.current > 0;
    if (!enabled || hasFlashedRef.current || !isMeasured) return;
    if (contentHeightRef.current <= frameHeightRef.current) return;
    hasFlashedRef.current = true;
    scrollRef.current?.flashScrollIndicators();
  };

  return (
    // 切り替えでScrollViewの有無を変えると動画プレイヤーが再マウントされるため、常に描画してscrollEnabledだけ切り替える。
    // ScrollViewは枠外を切り取るので、動画のフルブリード表示が欠けないよう画面の横paddingをScrollView内側へ移す
    <ScrollView
      ref={scrollRef}
      testID="practice-overflow-scroll"
      scrollEnabled={enabled}
      style={{ flex: 1, marginHorizontal: -SCREEN_HORIZONTAL_PADDING }}
      contentContainerStyle={{ paddingHorizontal: SCREEN_HORIZONTAL_PADDING }}
      showsVerticalScrollIndicator={enabled}
      persistentScrollbar={enabled}
      onLayout={(event) => {
        frameHeightRef.current = event.nativeEvent.layout.height;
        flashWhenOverflowing();
      }}
      onContentSizeChange={(_width, height) => {
        contentHeightRef.current = height;
        flashWhenOverflowing();
      }}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    // 画面の横paddingはPracticeScreenのScreenFrameが担うため、ここでは付けない
    paddingBottom: 32,
  },
  notice: {
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.primaryContainer,
  },
  noticeArea: {
    paddingVertical: 8,
    gap: 8,
  },
  noticeText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.onPrimaryContainer,
  },
  headerCompact: {
    minHeight: 44,
  },
  header: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.onSurface,
  },
  headerSubRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerSubtitle: {
    flexShrink: 1,
    ...textStyles.labelXs,
    color: colors.onSurfaceVariant,
  },
  headerTimer: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.onSurfaceVariant,
    fontVariant: ["tabular-nums"],
  },
});

/**
 * マイク入力からリアルタイムにピッチを検出するhook
 *
 * react-native-audio-apiのAudioRecorderでPCMを受け取り、pitchy（McLeod Pitch Method）で
 * 基本周波数を推定、平滑化した値をstateとして公開する。
 *
 * チューナータブを開いている間だけ検出する設計とし、開始/停止ボタンは持たない。
 * タブのフォーカスとアプリのフォアグラウンド/バックグラウンドに連動して自動的に
 * start/stopし、一時停止した場合（pausedByUser）だけ自動再開を止める。
 * 一時停止は手動のほか、無音が一定時間続いたときにも自動で行う（pausedForSilence）。
 * マイクの許可をOSへ依頼するのは requestPermission が呼ばれたときだけで、自動では依頼しない。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { useFocusEffect } from "expo-router";
import { AudioManager, AudioRecorder } from "react-native-audio-api";
import { PitchDetector } from "pitchy";
import { createPitchSmoother } from "@/features/tuner/lib/smoothing";
import { computeRms, rmsToDbfs } from "@/features/tuner/lib/inputLevel";
import { decimateByAverage, PITCH_DECIMATION_FACTOR } from "@/features/tuner/lib/decimate";
import { hzDisplayDigits, inputLevelDisplayDigits } from "@/features/tuner/lib/displayDigits";
import { shouldAutoPause } from "@/features/tuner/lib/silenceAutoPause";
import { classifyMicPermission, type MicPermissionState } from "@/features/tuner/lib/micPermission";
import { usePracticeStore } from "@/stores/practice";
import {
  clearMicPermissionRequested,
  getMicPermissionRequestedAt,
  markMicPermissionRequested,
} from "@/shared/services/storage";

export type PitchDetectorStatus =
  | "idle"
  | "requesting"
  | Exclude<MicPermissionState, "granted">
  | "listening"
  | "error";

export interface PitchDetectorState {
  status: PitchDetectorStatus;
  /** 平滑化済みの検出周波数（無音・未検出ならnull）。`hzDisplayKey` の値が変わったときだけ更新される */
  hz: number | null;
  /** 直近フレームのマイク入力レベル（dBFS）。停止中はnull。整数部が変わったときだけ更新される */
  inputLevelDb: number | null;
  /** 一時停止しているか（手動と無音による自動停止の両方。未開始とは区別する）。再開は resume からだけ行う */
  pausedByUser: boolean;
  /** 今の一時停止が、無音が続いたことによる自動停止か */
  pausedForSilence: boolean;
  /** マイク入力を一時停止する */
  pause: () => void;
  /** マイク入力を再開する（許可が無ければ再開せず、許可の状態を status に出す） */
  resume: () => void;
  /** OSへマイクの許可を依頼し、許可されれば録音を始める。利用者の操作からだけ呼ぶ */
  requestPermission: () => void;
}

const PREFERRED_SAMPLE_RATE = 44100;
/** 約93ms分。6弦E2（82Hz）の周期を複数回含む長さが必要 */
const PREFERRED_BUFFER_LENGTH = 4096;
/** stateの更新頻度の上限。短いバッファで来る端末でも再描画を抑える */
const UI_UPDATE_INTERVAL_MS = 50;
/**
 * pitchyがこのRMS振幅（フルスケール1.0、-66 dBFS）未満のフレームを検出前に捨てる。減衰末期・無音時のオクターブ誤検出を防ぐ。
 * 0.003では実機のマイク入力が全て捨てられて無反応になった。画面の入力レベル表示で実測してから上げる
 */
export const MIN_VOLUME_RMS = 0.0005;

/** マイク録音の許可の状態を、OSのダイアログを出さずに確認する */
async function checkMicPermission(): Promise<MicPermissionState> {
  const osStatus = await AudioManager.checkRecordingPermissions();
  if (osStatus === "Granted") {
    // 「今回のみ」の失効や設定での取り消しの後に、Androidで2回拒否と誤判定しないよう消す
    void clearMicPermissionRequested().catch((e) =>
      console.error("[tuner] マイク許可の依頼記録を消せません", e),
    );
    return "granted";
  }
  const requestedBefore = await getMicPermissionRequestedAt().then(
    (requestedAt) => requestedAt !== null,
    (e) => {
      console.error("[tuner] マイク許可の依頼記録を読めません", e);
      return false;
    },
  );
  return classifyMicPermission(osStatus, requestedBefore, Platform.OS);
}

/** 録音セッションを解放し、Practice画面のメトロノームが前提とする再生設定へ戻す */
function restorePlaybackSession(): void {
  AudioManager.setAudioSessionOptions({
    iosCategory: "playback",
    iosOptions: ["mixWithOthers"],
  });
}

/**
 * マイクからのピッチ検出をタブのフォーカスに連動して開始・停止するhook
 * @param hzDisplayKey - 検出周波数から、画面の表示と判定を決める値をまとめたキーを返す。キーが変わったときだけ `hz` を更新する（既定は周波数の小数1桁）
 */
export function usePitchDetector(
  hzDisplayKey: (hz: number | null) => string | null = hzDisplayDigits,
): PitchDetectorState {
  const [status, setStatus] = useState<PitchDetectorStatus>("idle");
  const [hz, setHz] = useState<number | null>(null);
  const [inputLevelDb, setInputLevelDb] = useState<number | null>(null);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [pausedForSilence, setPausedForSilence] = useState(false);

  const recorderRef = useRef<AudioRecorder | null>(null);
  // 権限確認のawait中に再度startが呼ばれてレコーダーが二重生成されないよう、同期的に占有する
  const startingRef = useRef(false);
  // stopのたびに進む世代番号。await中にstopされたstartは、続きを実行せず解放して終わる
  const runIdRef = useRef(0);
  const detectorRef = useRef<{
    inputLength: number;
    detector: PitchDetector<Float32Array>;
  } | null>(null);
  const smootherRef = useRef(createPitchSmoother());
  const lastUiUpdateRef = useRef(0);
  const hzKeyRef = useRef<string | null>(null);
  const hzDisplayKeyRef = useRef(hzDisplayKey);
  const inputLevelKeyRef = useRef<string | null>(null);
  // pause()/resume()と同時に更新する。effect側は再購読を避けるためstateでなくこちらを読む
  const pausedByUserRef = useRef(false);
  const isFocusedRef = useRef(false);
  const permissionRequestInFlightRef = useRef(false);
  const lastSignalAtRef = useRef(0);

  /** 録音リソースを解放し、再度startできる状態に戻す */
  const releaseRecorder = useCallback(async () => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder) {
      recorder.clearOnAudioReady();
      recorder.clearOnError();
      if (recorder.isRecording()) {
        await recorder.stop();
      }
    }
    smootherRef.current.reset();
    detectorRef.current = null;
    restorePlaybackSession();
    hzKeyRef.current = null;
    inputLevelKeyRef.current = null;
    setHz(null);
    setInputLevelDb(null);
  }, []);

  const stop = useCallback(async () => {
    runIdRef.current += 1;
    await releaseRecorder();
    setStatus("idle");
  }, [releaseRecorder]);

  const pauseWithReason = useCallback(
    (reason: "user" | "silence") => {
      pausedByUserRef.current = true;
      setPausedByUser(true);
      setPausedForSilence(reason === "silence");
      void stop();
    },
    [stop],
  );

  /** 権限が granted である前提で録音を開始する */
  const start = useCallback(async () => {
    if (recorderRef.current || startingRef.current) return;
    startingRef.current = true;
    const runId = runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;
    try {
      // メトロノームのクリック音（800/1000Hz）をマイクが拾い、弦の音として検出してしまうため止める。
      // 停止時に元へ戻すと、マイクの一時停止でクリックが鳴り出すため戻さない
      usePracticeStore.getState().setMetronomeEnabled(false);

      AudioManager.setAudioSessionOptions({
        iosCategory: "playAndRecord",
        iosMode: "measurement",
        iosOptions: ["defaultToSpeaker"],
      });

      const recorder = new AudioRecorder();
      recorderRef.current = recorder;
      lastSignalAtRef.current = Date.now();
      recorder.onError((error) => {
        console.error("[tuner] 録音エラー", error);
        void releaseRecorder().finally(() => setStatus("error"));
      });
      recorder.onAudioReady(
        {
          sampleRate: PREFERRED_SAMPLE_RATE,
          bufferLength: PREFERRED_BUFFER_LENGTH,
          channelCount: 1,
        },
        (event) => {
          // 一時停止の直後、録音の解放が終わるまでに届いたフレームは捨てる
          if (pausedByUserRef.current) return;
          const pcm = event.buffer.getChannelData(0);
          const decimated = decimateByAverage(pcm, PITCH_DECIMATION_FACTOR);
          // 端末によって希望と異なる長さで届くため、実際の長さに合わせて検出器を作り直す
          if (detectorRef.current?.inputLength !== decimated.length) {
            const detector = PitchDetector.forFloat32Array(decimated.length);
            // minVolumeDecibelsはパワー比（10^(dB/10)）で振幅に換算されるため、RMSを直接指定する
            detector.minVolumeAbsolute = MIN_VOLUME_RMS;
            detectorRef.current = { inputLength: decimated.length, detector };
          }
          const [detectedHz, detectedClarity] = detectorRef.current.detector.findPitch(
            decimated,
            event.buffer.sampleRate / PITCH_DECIMATION_FACTOR,
          );
          const smoothed = smootherRef.current.push(detectedHz, detectedClarity);

          const now = Date.now();
          if (smoothed !== null) {
            lastSignalAtRef.current = now;
          } else if (shouldAutoPause(lastSignalAtRef.current, now)) {
            pauseWithReason("silence");
            return;
          }
          if (now - lastUiUpdateRef.current < UI_UPDATE_INTERVAL_MS) return;
          lastUiUpdateRef.current = now;
          const hzKey = hzDisplayKeyRef.current(smoothed);
          if (hzKey !== hzKeyRef.current) {
            hzKeyRef.current = hzKey;
            setHz(smoothed);
          }
          const inputLevel = rmsToDbfs(computeRms(pcm));
          const inputLevelKey = inputLevelDisplayDigits(inputLevel);
          if (inputLevelKey !== inputLevelKeyRef.current) {
            inputLevelKeyRef.current = inputLevelKey;
            setInputLevelDb(inputLevel);
          }
        },
      );

      const result = await recorder.start();
      if (isCancelled()) {
        // 開始待ちの間にstopされた。stop側はまだrefが空で解放できていないため、ここで解放する
        recorderRef.current = recorder;
        await releaseRecorder();
        return;
      }
      if (result.status === "error") {
        console.error("[tuner] 録音を開始できません", result.message);
        await releaseRecorder();
        setStatus("error");
        return;
      }
      setStatus("listening");
    } finally {
      startingRef.current = false;
    }
  }, [pauseWithReason, releaseRecorder]);

  /** 許可済みなら開始し、未許可ならその状態を出す。フォーカス復帰・フォアグラウンド復帰・再開ボタンの共通入口 */
  const checkAndStart = useCallback(async () => {
    if (pausedByUserRef.current) return;
    if (recorderRef.current || startingRef.current) return;
    const runId = runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;
    setStatus("requesting");
    const permission = await checkMicPermission();
    if (isCancelled() || pausedByUserRef.current) return;
    if (permission !== "granted") {
      setStatus(permission);
      return;
    }
    await start();
  }, [start]);

  const requestPermission = useCallback(async () => {
    if (recorderRef.current || startingRef.current || permissionRequestInFlightRef.current) return;
    permissionRequestInFlightRef.current = true;
    const runId = runIdRef.current;
    setStatus("requesting");
    try {
      // ダイアログ表示中に背面扱いになり、前面復帰側の確認が先に走ることがあるため、依頼の前に記録する
      await markMicPermissionRequested().catch((e) =>
        console.error("[tuner] マイク許可の依頼記録に失敗", e),
      );
      await AudioManager.requestRecordingPermissions();
    } catch (e) {
      console.error("[tuner] マイクの許可を依頼できません", e);
      if (runIdRef.current === runId) setStatus("error");
      return;
    } finally {
      permissionRequestInFlightRef.current = false;
    }
    if (runIdRef.current !== runId) return;
    await checkAndStart();
  }, [checkAndStart]);

  const pause = useCallback(() => pauseWithReason("user"), [pauseWithReason]);

  const resume = useCallback(() => {
    pausedByUserRef.current = false;
    setPausedByUser(false);
    setPausedForSilence(false);
    void checkAndStart();
  }, [checkAndStart]);

  const requestPermissionFromUser = useCallback(() => {
    void requestPermission();
  }, [requestPermission]);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      if (!pausedByUserRef.current) {
        void checkAndStart();
      }
      return () => {
        isFocusedRef.current = false;
        void stop();
      };
    }, [checkAndStart, stop]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background") {
        void stop();
      } else if (nextState === "active" && isFocusedRef.current && !pausedByUserRef.current) {
        void checkAndStart();
      }
    });
    return () => subscription.remove();
  }, [checkAndStart, stop]);

  useEffect(() => {
    hzDisplayKeyRef.current = hzDisplayKey;
  }, [hzDisplayKey]);

  useEffect(() => {
    return () => {
      void stop();
    };
  }, [stop]);

  return {
    status,
    hz,
    inputLevelDb,
    pausedByUser,
    pausedForSilence,
    pause,
    resume,
    requestPermission: requestPermissionFromUser,
  };
}

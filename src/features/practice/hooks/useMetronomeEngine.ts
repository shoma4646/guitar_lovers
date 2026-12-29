/**
 * メトロノームの音出しロジック
 *
 * BPM表示・ON/OFF操作のUIはPracticeControlPanel等が持ち、ここでは
 * 有効時のクリック音再生と、拍に合わせた拍ストア（useMetronomeBeatStore）の更新だけを担当する。
 * 拍は呼び出し側のstateに載せないため、拍が進んでも呼び出し側は描き直されない。
 * 練習画面のサブタブ切り替えで止まらないよう、サブタブより外側（MetronomeEngine）で1つだけ呼び出す。
 * 音声エンジンは最初のONで1つ作って使い回し、画面を離れたときとアプリが裏に回ったときに解放する。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { AudioManager } from "react-native-audio-api";
import { usePracticeStore } from "@/stores/practice";
import { useMetronomeBeatStore } from "@/stores/metronomeBeat";
import {
  bpmToIntervalSec,
  METRONOME_LOOKAHEAD_SEC,
  METRONOME_TICK_INTERVAL_MS,
  scheduleBeats,
} from "@/features/practice/lib/metronomeScheduler";
import { createMetronomeAudio, type MetronomeAudio } from "@/features/practice/lib/metronomeAudio";
import { scheduleClick, type ScheduledClick } from "@/features/practice/lib/metronomeClick";
import { useStopMetronomeOnBlur } from "./useStopMetronomeOnBlur";

/** 開始直後の最初の拍までの猶予。0だと予約が間に合わず鳴らない */
const FIRST_BEAT_DELAY_SEC = 0.05;

/** メトロノームがONでアプリが裏に回っていない間クリック音を鳴らし、画面のフォーカスが外れたらOFFにする */
export function useMetronomeEngine(): void {
  const bpm = usePracticeStore((s) => s.metronomeBpm);
  const enabled = usePracticeStore((s) => s.metronomeEnabled);
  const beatsPerBar = usePracticeStore((s) => s.metronomeBeatsPerBar);
  useStopMetronomeOnBlur();

  const audioRef = useRef<MetronomeAudio | null>(null);
  const releaseAudio = useCallback(() => {
    audioRef.current?.close();
    audioRef.current = null;
  }, []);
  useFocusEffect(useCallback(() => releaseAudio, [releaseAudio]));

  const [isInBackground, setIsInBackground] = useState(false);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background") {
        setIsInBackground(true);
        releaseAudio();
      } else if (nextState === "active") {
        setIsInBackground(false);
      }
    });
    return () => {
      subscription.remove();
      releaseAudio();
    };
  }, [releaseAudio]);

  const intervalSecRef = useRef(bpmToIntervalSec(bpm));

  useEffect(() => {
    intervalSecRef.current = bpmToIntervalSec(bpm);
  }, [bpm]);

  const beatsPerBarRef = useRef(beatsPerBar);
  useEffect(() => {
    beatsPerBarRef.current = beatsPerBar;
  }, [beatsPerBar]);

  useEffect(() => {
    if (!enabled || isInBackground) return;

    AudioManager.setAudioSessionOptions({
      iosCategory: "playback",
      iosOptions: ["mixWithOthers"],
    });
    const isReusingAudio = audioRef.current !== null;
    let audio = (audioRef.current ??= createMetronomeAudio());
    const { setActiveBeat } = useMetronomeBeatStore.getState();
    const uiTimers = new Set<ReturnType<typeof setTimeout>>();
    let clicks: ScheduledClick[] = [];
    let ticker: ReturnType<typeof setInterval> | null = null;
    let isStopped = false;

    const startBeats = () => {
      const { ctx } = audio;
      let nextBeatTime = ctx.currentTime + FIRST_BEAT_DELAY_SEC;
      let beatIndex = 0;
      let currentBeatsPerBar = beatsPerBarRef.current;

      ticker = setInterval(() => {
        const now = ctx.currentTime;
        if (currentBeatsPerBar !== beatsPerBarRef.current) {
          currentBeatsPerBar = beatsPerBarRef.current;
          beatIndex = 0;
        }
        const result = scheduleBeats({
          now,
          nextBeatTime,
          intervalSec: intervalSecRef.current,
          lookaheadSec: METRONOME_LOOKAHEAD_SEC,
          beatIndex,
          beatsPerBar: currentBeatsPerBar,
        });
        nextBeatTime = result.nextBeatTime;
        beatIndex = result.beatIndex;
        clicks = clicks.filter((click) => click.endTime > now);

        for (const beat of result.beats) {
          clicks.push(scheduleClick(ctx, beat.time, beat.isAccent));
          const delayMs = Math.max(0, (beat.time - ctx.currentTime) * 1000);
          const timer = setTimeout(() => {
            uiTimers.delete(timer);
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setActiveBeat(beat.beatIndex);
          }, delayMs);
          uiTimers.add(timer);
        }
      }, METRONOME_TICK_INTERVAL_MS);
    };

    const resumeAndStart = (canRecreate: boolean) => {
      const resuming = audio;
      resuming.resume().then(
        () => {
          if (!isStopped) startBeats();
        },
        (e) => {
          if (isStopped || audioRef.current !== resuming) return;
          releaseAudio();
          // Androidは止めている間に出力先が変わると、使い回したエンジンを再開できないことがある
          if (canRecreate) {
            console.warn("[metronome] 音声エンジンを再開できないため作り直します", e);
            audio = audioRef.current = createMetronomeAudio();
            resumeAndStart(false);
            return;
          }
          console.error("[metronome] 音声エンジンを再開できません", e);
          usePracticeStore.getState().setMetronomeEnabled(false);
        },
      );
    };
    resumeAndStart(isReusingAudio);

    return () => {
      isStopped = true;
      if (ticker !== null) clearInterval(ticker);
      uiTimers.forEach((timer) => clearTimeout(timer));
      setActiveBeat(0);
      // 一時停止中は音の時間ごと止まり、取り消さないと次のONで前回の残りが鳴る
      clicks.forEach((click) => click.cancel());
      audio.suspend();
    };
  }, [enabled, isInBackground, releaseAudio]);
}

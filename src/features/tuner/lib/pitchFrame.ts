/**
 * マイクの1フレームから、平滑化済みの周波数を求める
 *
 * 間引き・検出器（pitchy）・平滑化の組み立てをここにまとめる
 */

import { PitchDetector } from "pitchy";
import { decimateByAverage, PITCH_DECIMATION_FACTOR } from "@/features/tuner/lib/decimate";
import { createPitchSmoother } from "@/features/tuner/lib/smoothing";

/**
 * pitchyがこのRMS振幅（フルスケール1.0、-66 dBFS）未満のフレームを検出前に捨てる。減衰末期・無音時のオクターブ誤検出を防ぐ。
 * 0.003では実機のマイク入力が全て捨てられて無反応になった。画面の入力レベル表示で実測してから上げる
 */
export const MIN_VOLUME_RMS = 0.0005;

export interface PitchFrameProcessor {
  /**
   * 1フレームを処理し、平滑化済みの周波数を返す（無音・未検出ならnull）
   * @param pcm - 間引く前のPCM
   * @param sampleRate - pcmのサンプルレート
   * @param nowMs - フレームが届いた時刻
   */
  process(pcm: Float32Array, sampleRate: number, nowMs: number): number | null;
  /** 録音をやり直すときに、前の録音の状態を捨てる */
  reset(): void;
}

/** フレームの処理器を生成する。直前までのフレームを覚えるため、1つの録音で同じものを使い続ける */
export function createPitchFrameProcessor(): PitchFrameProcessor {
  const smoother = createPitchSmoother();
  let current: { inputLength: number; detector: PitchDetector<Float32Array> } | null = null;

  return {
    process(pcm, sampleRate, nowMs) {
      const decimated = decimateByAverage(pcm, PITCH_DECIMATION_FACTOR);
      // 端末によって希望と異なる長さで届くため、実際の長さに合わせて検出器を作り直す
      if (current?.inputLength !== decimated.length) {
        const detector = PitchDetector.forFloat32Array(decimated.length);
        // minVolumeDecibelsはパワー比（10^(dB/10)）で振幅に換算されるため、RMSを直接指定する
        detector.minVolumeAbsolute = MIN_VOLUME_RMS;
        current = { inputLength: decimated.length, detector };
      }
      const [hz, clarity] = current.detector.findPitch(decimated, sampleRate / PITCH_DECIMATION_FACTOR);
      return smoother.push(hz, clarity, nowMs);
    },
    reset() {
      smoother.reset();
      current = null;
    },
  };
}

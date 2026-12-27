import { AudioContext } from "react-native-audio-api";

export type MetronomeAudio = {
  readonly ctx: AudioContext;
  /** 音の時間を進める。先に一時停止か解放を頼まれた場合は、再開せずに完了することがある */
  resume: () => Promise<void>;
  /** 音の時間を止める。resumeで続きから使える */
  suspend: () => void;
  /** 音声エンジンを解放する。以後は使えない */
  close: () => void;
};

/** メトロノーム用の音声エンジンを1つ作る。再開と一時停止を続けて頼んでも、最後に頼んだ状態に落ち着く */
export function createMetronomeAudio(): MetronomeAudio {
  const ctx = new AudioContext();
  let closed = false;
  let latestRequest = 0;
  let settled: Promise<void> = Promise.resolve();

  // resume/suspendはネイティブの複数スレッドで走り、続けて呼ぶと順序が入れ替わりうるため、前の完了を待つ
  const request = (operate: () => Promise<void>): Promise<void> => {
    const id = ++latestRequest;
    const run = settled.then(() => (closed || id !== latestRequest ? undefined : operate()));
    settled = run.catch(() => {});
    return run;
  };

  return {
    ctx,
    resume: () => request(() => ctx.resume()),
    suspend: () => {
      request(() => ctx.suspend()).catch((e) => console.error("[metronome] 音声エンジンを一時停止できません", e));
    },
    close: () => {
      if (closed) return;
      closed = true;
      ctx.close().catch((e) => console.error("[metronome] 音声エンジンを閉じられません", e));
    },
  };
}

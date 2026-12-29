import { useCallback, useRef } from "react";
import type { PlayerCommand } from "@/features/practice/lib/playerFocus";

/** 命令を送ってから、それと逆の状態の知らせを「送る前のもの」とみなして無視する時間 */
const STALE_STATE_MS = 1000;

/**
 * 動画を再生しようとしているか（利用者の意図）を持つ
 * プレイヤーの知らせは命令より遅れて届くため、届いた状態だけを見ると、続けて操作したときに再生中を停止中と取り違える
 */
export function usePlayIntent() {
  const intentRef = useRef(false);
  const commandedAtRef = useRef<number | null>(null);

  /** プレイヤーを作り直したとき、準備完了後に再生が始まるかで初期化する */
  const reset = useCallback((startsPlaying: boolean) => {
    intentRef.current = startsPlaying;
    commandedAtRef.current = null;
  }, []);

  const noteCommand = useCallback((cmd: PlayerCommand) => {
    if (cmd.action !== "play" && cmd.action !== "pause") return;
    const playing = cmd.action === "play";
    if (playing === intentRef.current) return;
    intentRef.current = playing;
    commandedAtRef.current = Date.now();
  }, []);

  const noteState = useCallback((playing: boolean) => {
    if (playing === intentRef.current) {
      commandedAtRef.current = null;
      return;
    }
    const isStale = commandedAtRef.current !== null && Date.now() - commandedAtRef.current < STALE_STATE_MS;
    if (!isStale) intentRef.current = playing;
  }, []);

  const wantsPlaying = useCallback(() => intentRef.current, []);

  return { reset, noteCommand, noteState, wantsPlaying };
}

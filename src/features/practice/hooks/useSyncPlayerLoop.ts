import { useCallback, useEffect, useRef } from "react";
import type { ABLoop } from "@/shared/types/models";
import type { PlayerCommand, SendToPlayer } from "@/features/practice/lib/playerFocus";

/**
 * ABループの区間をプレイヤーHTMLへ渡す setLoop コマンドを作る
 * @param gapSec - B点に来てからA点で再生し直すまでの休み（秒）
 */
export function buildSetLoopCommand(abLoop: ABLoop, gapSec: number): PlayerCommand {
  return {
    action: "setLoop",
    enabled: abLoop.enabled,
    pointA: abLoop.pointA,
    pointB: abLoop.pointB,
    gapSec,
  };
}

/**
 * ABループの区間（A点・B点・有効/無効）と休みの秒数が変わるたびにプレイヤーへ送る。
 * 返す関数はプレイヤーの準備完了時に呼び、読み込み直後に届かなかった区間を送り直す
 * @param abLoop - 現在のABループ設定
 * @param gapSec - B点に来てからA点で再生し直すまでの休み（秒）
 * @param sendToPlayer - プレイヤーへコマンドを送る関数
 */
export function useSyncPlayerLoop(
  abLoop: ABLoop,
  gapSec: number,
  sendToPlayer: SendToPlayer,
): () => void {
  const abLoopRef = useRef(abLoop);
  abLoopRef.current = abLoop;
  const gapSecRef = useRef(gapSec);
  gapSecRef.current = gapSec;
  const { enabled, pointA, pointB } = abLoop;

  useEffect(() => {
    sendToPlayer(buildSetLoopCommand({ enabled, pointA, pointB }, gapSec));
  }, [enabled, pointA, pointB, gapSec, sendToPlayer]);

  return useCallback(() => {
    sendToPlayer(buildSetLoopCommand(abLoopRef.current, gapSecRef.current));
  }, [sendToPlayer]);
}

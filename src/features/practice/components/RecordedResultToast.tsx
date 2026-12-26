/**
 * 練習結果を記録した直後の知らせ
 *
 * 記録できたことを伝え、「元に戻す」でその1件を取り消せるようにする。
 */

import { useRef, useState } from "react";
import { UndoToast } from "@/shared/components/molecules/UndoToast";
import { useUndoExpiry } from "@/shared/hooks/useUndoExpiry";
import type { PhraseAttempt } from "@/shared/types/models";
import { useUndoPhraseResult } from "@/features/practice/api/useUndoPhraseResult";

/** 記録したばかりの練習結果と、その知らせの文言 */
export type RecordedResult = {
  attempt: Pick<PhraseAttempt, "id" | "phraseId">;
  phraseName: string;
  message: string;
  /** 保存時のBPMを持たない古いフレーズで、取り消しても下がらない到達BPM。戻せるときはundefined */
  unrestorableBpm: number | undefined;
};

type Props = {
  recorded: RecordedResult;
  /** 取り消しを受け付ける時間が過ぎたとき */
  onExpire: () => void;
  /** 取り消しを保存できたとき */
  onUndone: (recorded: RecordedResult) => void;
};

/** 別の記録に差し替えるときは、読み上げと残り時間をやり直すためkeyに記録のIDを渡す */
export function RecordedResultToast({ recorded, onExpire, onUndone }: Props) {
  const { mutateAsync: undoResultAsync } = useUndoPhraseResult();
  const [isUndoing, setIsUndoing] = useState(false);
  const isUndoingRef = useRef(false);

  // 保存に失敗したときにもう一度押せるよう、取り消している間は時間切れにしない
  useUndoExpiry(isUndoing ? null : recorded, onExpire);

  const handleUndo = async () => {
    if (isUndoingRef.current) return;
    isUndoingRef.current = true;
    setIsUndoing(true);
    try {
      await undoResultAsync(recorded.attempt);
      onUndone(recorded);
    } catch {
      // 失敗の案内はmutation側が出すため、ここでは押せる状態に戻すだけにする
    } finally {
      isUndoingRef.current = false;
      setIsUndoing(false);
    }
  };

  return <UndoToast message={recorded.message} onUndo={() => void handleUndo()} />;
}

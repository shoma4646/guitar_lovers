/**
 * 練習中に未記録の練習や未保存の区間・ブックマークがあるまま別フレーズ・別動画へ切り替える前の確認
 *
 * 「今日の練習メニュー」「プリセット」「お気に入り」「動画追加」「動画を閉じる」「リマインド通知のタップ」いずれの切り替え導線からも
 * 使う共通ガード。無警告で練習中状態や作りかけの区間が消えるのを防ぐ。
 */

import { useCallback } from "react";
import { Alert, Platform, type AlertButton } from "react-native";
import { usePracticeStore } from "@/stores/practice";
import { usePracticePhrases } from "@/features/practice/api/usePracticePhrases";
import {
  buildSwitchConfirmation,
  findUnsavedWork,
  orderSwitchChoices,
  type SwitchAction,
  type SwitchChoice,
} from "@/features/practice/lib/unsavedWork";
import type { PracticePhrase } from "@/shared/types/models";

const NO_PHRASES: PracticePhrase[] = [];

/** 切り替え操作の性質 */
export type PhraseSwitchOptions = {
  /** 切り替え後も読み込み中の動画の区間・ブックマークを残す操作ならtrue（弾いた回数だけを確認の対象にする） */
  keepsLoopAndBookmarks?: boolean;
  /** 確認のあとに行う操作。動画を閉じる操作なら close（破壊的ボタンが「閉じる」になる）。既定は switch */
  action?: SwitchAction;
  /** 「記録する」を選んだときに、記録シートを開く依頼より先に呼ぶ。練習タブの外から呼ぶときに練習タブへ移るために使う */
  onRecordChosen?: () => void;
};

let latestConfirmation = 0;

/**
 * 失うものがあれば確認してから切り替える
 * proceed は切り替えるとき、onCancel は確認で「キャンセル」を選んだときに呼ぶ。
 * 未記録の回数があるか、一定時間以上練習していれば「記録する」も出し、選ぶと切り替えをやめて練習タブに記録シートを開く（proceed・onCancelは呼ばない）
 * 確認を出している間に次の切り替えが来たら、古い確認は何を選んでもキャンセル扱いにする
 * @param savedPhrases - 保存済みの全フレーズ（今の区間が保存済みかの判定に使う）
 */
export function confirmPhraseSwitch(
  savedPhrases: PracticePhrase[],
  proceed: () => void,
  onCancel?: () => void,
  options?: PhraseSwitchOptions,
): void {
  const confirmationId = ++latestConfirmation;
  const { activePhrasePractice, abLoop, sampleLoop, bookmarks, loadedVideoId, playerError, requestResultEntry } =
    usePracticeStore.getState();
  const ignoresElapsed = options?.keepsLoopAndBookmarks === true || playerError !== null;
  const confirmation = buildSwitchConfirmation({
    practiceRecord: activePhrasePractice
      ? {
          phraseName: activePhrasePractice.phrase.name,
          completedReps: activePhrasePractice.completedReps,
          elapsedSeconds: ignoresElapsed
            ? 0
            : Math.floor((Date.now() - activePhrasePractice.startedAt) / 1000),
        }
      : null,
    unsaved: options?.keepsLoopAndBookmarks
      ? { unsavedRange: null, bookmarkCount: 0 }
      : findUnsavedWork({ abLoop, bookmarks, loadedVideoId, savedPhrases, sampleLoop }),
    action: options?.action,
  });
  if (!confirmation) {
    proceed();
    return;
  }
  // iOSは確認が重なって残る。記録シートを開いた後に残りの確認から切り替わると、弾いていないフレーズに記録してしまう
  const unlessOutdated = (choose: () => void) => () => {
    if (confirmationId === latestConfirmation) choose();
    else onCancel?.();
  };
  const buttons: Record<SwitchChoice, AlertButton> = {
    record: {
      text: "記録する",
      onPress: unlessOutdated(() => {
        options?.onRecordChosen?.();
        requestResultEntry();
      }),
    },
    cancel: { text: "キャンセル", style: "cancel", onPress: onCancel },
    proceed: { text: confirmation.proceedLabel, style: "destructive", onPress: unlessOutdated(proceed) },
  };
  Alert.alert(
    confirmation.title,
    confirmation.message,
    orderSwitchChoices(confirmation.offersRecord, Platform.OS).map((choice) => buttons[choice]),
  );
}

/** 保存済みフレーズの一覧を渡した状態の confirmPhraseSwitch を返す */
export function useConfirmPhraseSwitch(): (
  proceed: () => void,
  onCancel?: () => void,
  options?: PhraseSwitchOptions,
) => void {
  const savedPhrases = usePracticePhrases().data ?? NO_PHRASES;
  return useCallback(
    (proceed, onCancel, options) => confirmPhraseSwitch(savedPhrases, proceed, onCancel, options),
    [savedPhrases],
  );
}

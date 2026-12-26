import type { AccessibilityActionEvent } from "react-native";
import type { TodayMenuEntry } from "@/features/practice/lib/progression";

/**
 * 今日のフレーズ行・全件シート・メニュー集の行の読み上げラベルを作る
 * 例:「イントロ、前回112、今日の目標117BPM、今日完了120BPM」。卒業済みで今日未完了なら「卒業済み、イントロ、前回140BPM」
 * @param entry - 今日の練習メニューの1行
 * @param currentBpm - 前回までの到達BPM
 */
export function buildPhraseRowLabel(entry: TodayMenuEntry, currentBpm: number): string {
  const { today } = entry;
  const graduated = entry.priority === "graduated";
  const parts =
    graduated && !today.reached
      ? [entry.phrase.name, `前回${currentBpm}BPM`]
      : [entry.phrase.name, `前回${currentBpm}`, `今日の目標${today.targetBeforeToday}BPM`];
  if (graduated) parts.unshift("卒業済み");
  if (today.reached && today.todayBestOkBpm !== undefined) parts.push(`今日完了${today.todayBestOkBpm}BPM`);
  return parts.join("、");
}

/** フレーズ行の操作の説明（読み上げのヒント） */
export const PHRASE_ROW_HINT = "タップで練習を開始。長押しで編集・アーカイブ・削除";

/** フレーズ行の整理操作（編集・アーカイブ・削除） */
export type PhraseOrganizeAction = "edit" | "archive" | "delete";

/** 編集操作の名前。卒業して目標を引き上げられるフレーズでは「目標を上げる」になる */
export function phraseEditLabel(raisesTarget: boolean): string {
  return raisesTarget ? "目標を上げる" : "編集";
}

/** フレーズ行に付ける読み上げ用アクション。長押しと同じ整理操作を読み上げ操作から呼べるようにする */
function phraseRowAccessibilityActions(raisesTarget: boolean): { name: PhraseOrganizeAction; label: string }[] {
  return [
    { name: "edit", label: phraseEditLabel(raisesTarget) },
    { name: "archive", label: "アーカイブ" },
    { name: "delete", label: "削除" },
  ];
}

/**
 * フレーズ行のPressableに渡す読み上げ用アクションのprops
 * @param onOrganize - 編集・アーカイブ・削除のアクションが実行されたときに呼ぶ
 * @param raisesTarget - 編集を「目標を上げる」として出すか
 */
export function phraseRowAccessibilityActionProps(
  onOrganize: (action: PhraseOrganizeAction) => void,
  raisesTarget: boolean,
) {
  const actions = phraseRowAccessibilityActions(raisesTarget);
  return {
    accessibilityActions: actions,
    onAccessibilityAction: (event: AccessibilityActionEvent) => {
      const action = actions.find((a) => a.name === event.nativeEvent.actionName)?.name;
      if (action) onOrganize(action);
    },
  };
}

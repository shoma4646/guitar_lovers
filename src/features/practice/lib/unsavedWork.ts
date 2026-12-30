import type { ABLoop, Bookmark, PracticePhrase } from "@/shared/types/models";
import { isAtPhraseRange, isValidLoopRange } from "./abLoop";
import { formatDuration, shouldShowHours } from "./formatters";

/** 動画を切り替えると失われる、まだ保存していない区間とブックマーク */
export type UnsavedWork = {
  /** 有効で、同じ動画の保存済みフレーズにも見本の区間にも一致しない区間。無ければnull */
  unsavedRange: { startSec: number; endSec: number } | null;
  /** ブックマークの件数（ブックマークは保存されないため全件が対象） */
  bookmarkCount: number;
};

/** 読み込み中の動画で、まだ保存していない区間とブックマークを求める */
export function findUnsavedWork(input: {
  abLoop: ABLoop;
  bookmarks: Bookmark[];
  loadedVideoId: string | null;
  savedPhrases: PracticePhrase[];
  /** プリセットが用意した見本の区間。利用者が作ったものではなく、開き直せば戻る */
  sampleLoop: Pick<PracticePhrase, "startSec" | "endSec"> | null;
}): UnsavedWork {
  const { abLoop, bookmarks, loadedVideoId, savedPhrases, sampleLoop } = input;
  if (loadedVideoId === null) return { unsavedRange: null, bookmarkCount: 0 };
  const isSaved = savedPhrases.some((p) => p.videoId === loadedVideoId && isAtPhraseRange(abLoop, p));
  const isSample = sampleLoop !== null && isAtPhraseRange(abLoop, sampleLoop);
  const unsavedRange =
    abLoop.pointA !== null && abLoop.pointB !== null && isValidLoopRange(abLoop) && !isSaved && !isSample
      ? { startSec: abLoop.pointA, endSec: abLoop.pointB }
      : null;
  return { unsavedRange, bookmarkCount: bookmarks.length };
}

/** 区間の表示（例: 「区間 01:23〜01:41」） */
export function formatUnsavedRange(range: { startSec: number; endSec: number }): string {
  const withHours = shouldShowHours(range.startSec, range.endSec);
  return `区間 ${formatDuration(range.startSec, { withHours })}〜${formatDuration(range.endSec, { withHours })}`;
}

function joinItems(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join("、")}と${items[items.length - 1]}`;
}

/** 確認のあとに行う、失うものがある操作。switch は別のフレーズ・動画を開く、close は動画を閉じる */
export type SwitchAction = "switch" | "close";

/** 回数を数えていなくても、記録し忘れとみなして確認を出す練習時間（秒） */
export const UNRECORDED_PRACTICE_SECONDS = 60;

const ACTION_LABELS: Record<SwitchAction, string> = { switch: "切り替える", close: "閉じる" };

/**
 * 別のフレーズ・動画へ切り替える（または動画を閉じる）前に出す確認の見出し・本文・破壊的ボタンの文言と、
 * 「記録する」を出すか（未記録の回数があるか、一定時間以上練習しているときだけ）を返す。失うものが無ければnull
 * @param input.practiceRecord - 練習中フレーズの名前・弾き終えた回数・始めてからの経過秒。練習中でなければnull
 * @param input.unsaved - 切り替えで失われる区間・ブックマーク
 * @param input.action - 確認のあとに行う操作（既定は switch）
 */
export function buildSwitchConfirmation(input: {
  practiceRecord: { phraseName: string; completedReps: number; elapsedSeconds: number } | null;
  unsaved: UnsavedWork;
  action?: SwitchAction;
}): { title: string; message: string; proceedLabel: string; offersRecord: boolean } | null {
  const { practiceRecord, unsaved, action = "switch" } = input;
  const hasReps = practiceRecord !== null && practiceRecord.completedReps > 0;
  const offersRecord =
    practiceRecord !== null && (hasReps || practiceRecord.elapsedSeconds >= UNRECORDED_PRACTICE_SECONDS);
  const recordItem = offersRecord
    ? [
        hasReps
          ? `「${practiceRecord.phraseName}」を${practiceRecord.completedReps}回弾いた記録`
          : `「${practiceRecord.phraseName}」の練習`,
      ]
    : [];
  const workItems = [
    ...(unsaved.unsavedRange ? [formatUnsavedRange(unsaved.unsavedRange)] : []),
    ...(unsaved.bookmarkCount > 0 ? [`ブックマーク${unsaved.bookmarkCount}件`] : []),
  ];
  if (recordItem.length === 0 && workItems.length === 0) return null;
  const listed = [...recordItem, ...(workItems.length > 0 ? [joinItems(workItems)] : [])].join("、");
  const proceedLabel = ACTION_LABELS[action];
  return {
    title: hasReps
      ? "練習中の記録が消えます"
      : offersRecord
        ? "練習中のフレーズを記録していません"
        : "保存していない内容が消えます",
    message: `${listed}はまだ保存されていません。${proceedLabel}と失われます。`,
    proceedLabel,
    offersRecord,
  };
}

/** 切り替えの確認のボタン。record は「記録する」、cancel は「キャンセル」、proceed は破壊的ボタン */
export type SwitchChoice = "record" | "cancel" | "proceed";

/**
 * 切り替えの確認のボタンを並べる順を返す。
 * 3つのときAndroidは左端・中央・右端（主ボタン）の順に並ぶため破壊的ボタンを左端に、iOSは縦に並ぶため「記録する」を先頭にする
 * @param offersRecord - 「記録する」を出すか
 * @param os - Platform.OS
 */
export function orderSwitchChoices(offersRecord: boolean, os: string): SwitchChoice[] {
  if (!offersRecord) return ["cancel", "proceed"];
  return os === "android" ? ["proceed", "cancel", "record"] : ["record", "proceed", "cancel"];
}

/** ABループの「×」で、まだ保存していない区間を解除する前に出す確認の見出しと本文 */
export function buildClearLoopConfirmation(range: { startSec: number; endSec: number }): {
  title: string;
  message: string;
} {
  return {
    title: "区間を解除しますか",
    message: `${formatUnsavedRange(range)}はまだ保存されていません。解除すると失われます。`,
  };
}

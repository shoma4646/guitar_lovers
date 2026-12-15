/** 読み込み失敗（通信エラー・時間切れ）を表すプレイヤーのエラーコード */
export const PLAYER_LOAD_FAILED_CODE = -1;

/**
 * YouTube IFrame APIのエラーコードから、ユーザー向けの案内文を返す
 * 練習画面の動画エラー表示とAddVideoSheetの両方から参照する
 * @param code - YouTube IFrame Player APIが返すエラーコード
 */
export function describePlayerError(code: number): string {
  switch (code) {
    case 101:
    case 150:
      return "この動画は埋め込み再生が許可されていません";
    case 100:
      return "動画が見つかりません（削除・非公開の可能性）";
    case 153:
      return "動画の埋め込み設定でエラーが発生しました。アプリを更新してもう一度お試しください";
    case 2:
      return "動画IDが正しくありません。URLを確認してください";
    case 5:
      return "プレイヤーでエラーが発生しました。しばらくしてからやり直してください";
    case PLAYER_LOAD_FAILED_CODE:
      return "読み込みに失敗しました。通信状況を確認してください";
    default:
      return "動画を読み込めませんでした。URLと通信状況を確認してください";
  }
}

/**
 * YouTube IFrame APIのエラーコードから、エラー表示の見出しを返す
 * @param code - YouTube IFrame Player APIが返すエラーコード
 */
export function describePlayerErrorTitle(code: number): string {
  switch (code) {
    case 101:
    case 150:
      return "この動画はアプリ内で再生できません";
    case PLAYER_LOAD_FAILED_CODE:
      return "動画を読み込めませんでした";
    default:
      return "この動画は再生できません";
  }
}

/**
 * 動画が削除・非公開・埋め込み禁止になっていて、読み込み直しても二度と再生できないエラーか
 * @param code - YouTube IFrame Player APIが返すエラーコード
 */
export function isPermanentPlayerError(code: number): boolean {
  return code === 100 || code === 101 || code === 150;
}

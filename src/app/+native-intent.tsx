/**
 * OSから届いたguitar-lovers://のリンクの行き先
 * 外から開かせる画面は今のところ無いため、リンクで特定の画面を開かせない。
 * 開かせるとチューナーのように、アプリ内で何も押さないうちにマイクが入る画面がある
 */

const HOME_PATH = "/";

/**
 * expo-routerがOSから届いたリンクを画面に割り当てる前に呼ぶ関数
 * 起動時のリンクは練習タブへ置き換え、起動中に届いたリンクはnullを返して無視し、今の画面に留める。
 * 外から開ける画面を足すときは、ここで例外を投げると起動に失敗するため、解釈できないリンクも練習タブへ倒す
 */
export function redirectSystemPath({ initial }: { path: string | null; initial: boolean }): string | null {
  return initial ? HOME_PATH : null;
}

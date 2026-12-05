/**
 * 存在しないパスのルート
 * 外部から開かれたguitar-lovers://のリンクが既存の画面に当たらないとき、練習タブへ戻す
 */

import { Redirect } from "expo-router";

export default function NotFound() {
  return <Redirect href={{ pathname: "/(tabs)/practice" }} />;
}

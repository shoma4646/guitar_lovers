import type { PermissionStatus } from "react-native-audio-api";

/**
 * チューナーから見たマイク許可の状態
 * - granted: 許可済み
 * - needsPermission: まだ依頼していない。アプリ内で用途を説明してから依頼する
 * - denied: 断られたが、アプリからもう一度依頼できる
 * - blocked: 端末の設定アプリからしか許可できない
 */
export type MicPermissionState = "granted" | "needsPermission" | "denied" | "blocked";

/**
 * OSの許可状態とアプリの依頼記録から、チューナーが取るべきマイク許可の状態を決める
 * @param osStatus - `checkRecordingPermissions` の結果
 * @param requestedBefore - このアプリでOSへ許可を依頼し、その後まだ許可を確認できていないか
 * @param platform - `Platform.OS`
 */
export function classifyMicPermission(
  osStatus: PermissionStatus,
  requestedBefore: boolean,
  platform: string,
): MicPermissionState {
  if (osStatus === "Granted") return "granted";
  if (platform === "android") {
    // Androidは未依頼と「今後表示しない」（2回拒否）をどちらも Undetermined で返すため、依頼記録で分ける
    if (osStatus === "Denied") return "denied";
    return requestedBefore ? "blocked" : "needsPermission";
  }
  return osStatus === "Denied" ? "blocked" : "needsPermission";
}

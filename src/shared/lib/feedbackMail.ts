import { AccessibilityInfo, Alert, Linking, Platform } from "react-native";
import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";
import { SUPPORT_EMAIL } from "@/shared/constants/links";

type FeedbackMail = {
  /** feedbackは意見・不具合の連絡、errorはエラー画面からの連絡 */
  kind: "feedback" | "error";
  /** エラーの名前とメッセージ。1行目だけを本文に入れる */
  errorSummary?: string;
};

/** 本文に入れるエラーの概要の長さの上限。長すぎるURLはメールアプリが開けないことがある */
const MAX_ERROR_SUMMARY_LENGTH = 200;

/**
 * 対になっていないサロゲートがあるとencodeURIComponentが例外を投げるため、置き換えてから渡す
 * uフラグの正規表現は、実機向けのビルドで隣の文字を巻き込む形に変換されるため使わない
 */
function encode(text: string): string {
  const wellFormed = Array.from(text, (char) =>
    char.length === 1 && char >= "\uD800" && char <= "\uDFFF" ? "\uFFFD" : char,
  );
  return encodeURIComponent(wellFormed.join(""));
}

/**
 * 問い合わせメールの作成画面を開くURLを組み立てる
 * 本文にはアプリの版とOSだけを入れ、フレーズや動画など利用者のデータは入れない
 */
export function buildFeedbackMailUrl({ kind, errorSummary }: FeedbackMail): string {
  const subject = `[Guitar Lovers] ${kind === "error" ? "不具合" : "ご意見"}`;
  const firstLine = Array.from(errorSummary?.split(/[\r\n]/)[0] ?? "")
    .slice(0, MAX_ERROR_SUMMARY_LENGTH)
    .join("");
  const lines = [
    kind === "error" ? "何をしていたときに起きたか:" : "ご意見・不具合の内容:",
    "",
    "",
    "---",
    `アプリの版: ${Constants.expoConfig?.version ?? "不明"}`,
    `OS: ${Platform.OS} ${Platform.Version ?? "不明"}`,
    ...(kind === "error" && firstLine !== "" ? [`エラー: ${firstLine}`] : []),
  ];
  return `mailto:${SUPPORT_EMAIL}?subject=${encode(subject)}&body=${encode(lines.join("\r\n"))}`;
}

/** 問い合わせメールの作成画面を開く。開けなければ、アドレスを見せてコピーできるようにする */
export function openFeedbackMail(mail: FeedbackMail): void {
  Linking.openURL(buildFeedbackMailUrl(mail)).catch(() => {
    Alert.alert("メールアプリを開けませんでした", `次のアドレスへお送りください。\n${SUPPORT_EMAIL}`, [
      { text: "閉じる", style: "cancel" },
      {
        text: "アドレスをコピー",
        onPress: () => {
          Clipboard.setStringAsync(SUPPORT_EMAIL)
            .then(() => AccessibilityInfo.announceForAccessibility("アドレスをコピーしました"))
            .catch(() => {});
        },
      },
    ]);
  });
}

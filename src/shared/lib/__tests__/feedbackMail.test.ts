import fs from "fs";
import path from "path";
import * as fc from "fast-check";
import { Alert, Linking } from "react-native";
import * as Clipboard from "expo-clipboard";
import { SUPPORT_EMAIL } from "@/shared/constants/links";
import { buildFeedbackMailUrl, openFeedbackMail } from "../feedbackMail";

jest.mock("react-native/Libraries/Utilities/Platform", () => ({
  __esModule: true,
  default: { OS: "android", Version: 35, select: (spec: Record<string, unknown>) => spec.android ?? spec.default },
}));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "1.2.3" } } }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));

function parse(url: string) {
  const [address, query] = url.replace(/^mailto:/, "").split("?");
  const params = Object.fromEntries(query.split("&").map((pair) => pair.split("=").map(decodeURIComponent)));
  return { address, params, lines: params.body.split("\r\n") as string[] };
}

afterEach(() => {
  jest.restoreAllMocks();
});

it("宛先は、公開しているサポートページのアドレスと同じ", () => {
  const support = fs.readFileSync(path.join(__dirname, "../../../../docs/support.md"), "utf8");
  expect(support).toContain(`(mailto:${SUPPORT_EMAIL})`);
  expect(parse(buildFeedbackMailUrl({ kind: "feedback" })).address).toBe(SUPPORT_EMAIL);
});

it("意見のメールには、アプリの版とOSを入れ、エラーは入れない", () => {
  const { params, lines } = parse(buildFeedbackMailUrl({ kind: "feedback", errorSummary: "Error: boom" }));
  expect(params.subject).toBe("[Guitar Lovers] ご意見");
  expect(lines).toContain("アプリの版: 1.2.3");
  expect(lines).toContain("OS: android 35");
  expect(params.body).not.toContain("boom");
});

it("不具合のメールには、エラーの1行目だけを入れる", () => {
  const { params, lines } = parse(buildFeedbackMailUrl({ kind: "error", errorSummary: "Error: a&b=c?\nat secret" }));
  expect(params.subject).toBe("[Guitar Lovers] 不具合");
  expect(lines.at(-1)).toBe("エラー: Error: a&b=c?");
  expect(params.body).not.toContain("secret");
});

it("どんなエラーの文でもURLが壊れず、項目と本文の行数が変わらない", () => {
  fc.assert(
    fc.property(fc.string({ unit: "binary", maxLength: 400 }), fc.boolean(), (text, loneSurrogate) => {
      const url = buildFeedbackMailUrl({ kind: "error", errorSummary: `E${text}${loneSurrogate ? "\uD800" : ""}` });
      const { params, lines } = parse(url);
      expect(url).toMatch(/^[\x21-\x7e]+$/);
      expect(Object.keys(params)).toEqual(["subject", "body"]);
      expect(lines).toHaveLength(7);
      expect(Array.from(lines[6]).length).toBeLessThanOrEqual(200 + "エラー: ".length);
    }),
  );
});

it.each([
  ["a\uD800b", "a\uFFFDb"],
  ["a\uDC00\uDC00b", "a\uFFFD\uFFFDb"],
  ["\u{1F600}\uDC00b", "\u{1F600}\uFFFDb"],
])("対になっていないサロゲートだけを置き換え、例外を投げない（%j）", (errorSummary, expected) => {
  expect(parse(buildFeedbackMailUrl({ kind: "error", errorSummary })).lines.at(-1)).toBe(`エラー: ${expected}`);
});

it("メールの作成画面を開けたら、案内は出さない", async () => {
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});

  openFeedbackMail({ kind: "feedback" });
  await Promise.resolve();

  expect(openURL).toHaveBeenCalledWith(buildFeedbackMailUrl({ kind: "feedback" }));
  expect(alert).not.toHaveBeenCalled();
});

it("メールアプリを開けないときは、アドレスを見せてコピーできる", async () => {
  jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no app"));
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});

  openFeedbackMail({ kind: "feedback" });
  await new Promise(process.nextTick);

  const [, message, buttons] = alert.mock.calls[0];
  expect(message).toContain(SUPPORT_EMAIL);
  buttons?.find((b) => b.text === "アドレスをコピー")?.onPress?.();
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith(SUPPORT_EMAIL);
});

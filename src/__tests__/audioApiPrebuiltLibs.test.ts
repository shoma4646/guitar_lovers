import fs from "fs";
import path from "path";
import appJson from "../../app.json";

const SRC = path.resolve(__dirname, "..");

/** FFmpeg と Ogg/Opus/Vorbis を外すと使えなくなる react-native-audio-api の機能 */
const FEATURES_NEEDING_PREBUILT_LIBS = /\b(decodeAudioData|decodeFromArrayBuffer|decodeFromRemoteUrl|decodeWithFilePath|decodeWithMemoryBlock|createStreamer|StreamerNode|enableFileOutput)\b/;

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "__mocks__") continue;
      sourceFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function audioApiPluginOptions(): unknown {
  const plugins: unknown[] = appJson.expo.plugins;
  const plugin = plugins.find((entry) => Array.isArray(entry) && entry[0] === "react-native-audio-api");
  if (!Array.isArray(plugin)) throw new Error("app.json に react-native-audio-api のプラグイン設定がありません");
  return plugin[1];
}

describe("react-native-audio-api の同梱ライブラリ", () => {
  it("使っていない FFmpeg と Ogg/Opus/Vorbis をアプリに同梱しない設定になっている", () => {
    expect(audioApiPluginOptions()).toMatchObject({ disableFFmpeg: true, disableStaticExternalLibs: true });
  });

  it("アプリのコードは、外したライブラリが要る機能（音声ファイルのデコード・ストリーミング・録音の書き出し）を使っていない", () => {
    const users = sourceFiles(SRC).filter((file) => FEATURES_NEEDING_PREBUILT_LIBS.test(fs.readFileSync(file, "utf8")));

    expect(users.map((file) => path.relative(SRC, file))).toEqual([]);
  });
});

import fs from "fs";
import path from "path";

const FEATURES = path.resolve(__dirname, "../features");
const RAW_TEXT_INPUT = /<TextInput[\s/>]/;

function listSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listSourceFiles(full, out);
    else if (/\.(tsx|jsx)$/.test(entry.name) && !full.includes("__tests__")) out.push(full);
  }
  return out;
}

describe("src/features の入力欄", () => {
  it("生の TextInput を使わず、文字サイズの上限を持つ共通の TextField を使う", () => {
    const offenders = listSourceFiles(FEATURES)
      .filter((file) => RAW_TEXT_INPUT.test(fs.readFileSync(file, "utf8")))
      .map((file) => path.relative(FEATURES, file));

    expect(offenders).toEqual([]);
  });
});

import fs from "fs";
import path from "path";
import ts from "typescript";

const SRC = path.resolve(__dirname, "..");
/** 画面のタイトルとしての見出し。これより小さい見出しは SectionLabel を使う */
const SMALLEST_TITLE_SIZE = 13;

function listSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__") listSourceFiles(full, out);
    } else if (entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

/** accessibilityRole="header" を持つ Text のうち、小さい fontSize を直書きしたものの行番号を返す */
function findSmallHeaders(fileName: string, source: string): number[] {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines: number[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText() === "Text") {
      const attributes = node.attributes.getText();
      const size = attributes.match(/fontSize:\s*(\d+)/)?.[1];
      if (/accessibilityRole="header"/.test(attributes) && size !== undefined && Number(size) < SMALLEST_TITLE_SIZE) {
        lines.push(sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return lines;
}

describe("小さな見出しの書式", () => {
  it("見出しの Text に 12 以下の fontSize を直書きせず、SectionLabel を使う", () => {
    const offenders = listSourceFiles(SRC).flatMap((file) =>
      findSmallHeaders(file, fs.readFileSync(file, "utf8")).map((line) => `${path.relative(SRC, file)}:${line}`),
    );

    expect(offenders).toEqual([]);
  });

  it("直書きの小さな見出しを検出し、見出しでない文字と大きな見出しは対象にしない", () => {
    const source = `
      const a = <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700" }}>x</Text>;
      const b = <Text style={{ fontSize: 12 }}>x</Text>;
      const c = <Text accessibilityRole="header" style={{ fontSize: 22 }}>x</Text>;
    `;

    expect(findSmallHeaders("fixture.tsx", source)).toEqual([2]);
  });
});

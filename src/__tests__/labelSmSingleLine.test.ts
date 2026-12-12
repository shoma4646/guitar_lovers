import fs from "fs";
import path from "path";
import ts from "typescript";

const SRC = path.resolve(__dirname, "..");
const LABEL_SM_CLASS = "text-label-sm";

function listSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__") listSourceFiles(full, out);
    } else if (/\.(tsx|jsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function findAttribute(element: ts.JsxOpeningLikeElement, name: string): ts.JsxAttribute | undefined {
  return element.attributes.properties.find(
    (prop): prop is ts.JsxAttribute => ts.isJsxAttribute(prop) && prop.name.getText() === name,
  );
}

function hasLabelSmClass(element: ts.JsxOpeningLikeElement): boolean {
  const initializer = findAttribute(element, "className")?.initializer;
  if (initializer === undefined) return false;
  return initializer.getText().replace(/["'`{}]/g, " ").split(/\s+/).includes(LABEL_SM_CLASS);
}

function isFixedToOneLine(element: ts.JsxOpeningLikeElement): boolean {
  const initializer = findAttribute(element, "numberOfLines")?.initializer;
  return (
    initializer !== undefined &&
    ts.isJsxExpression(initializer) &&
    initializer.expression !== undefined &&
    ts.isNumericLiteral(initializer.expression) &&
    initializer.expression.text === "1"
  );
}

/** text-label-sm を付けた Text のうち、numberOfLines={1} で1行に固定していないものの行番号を返す */
function findWrappableLabelSmTexts(fileName: string, source: string): number[] {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines: number[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText() === "Text" &&
      hasLabelSmClass(node) &&
      !isFixedToOneLine(node)
    ) {
      lines.push(sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return lines;
}

describe("text-label-sm（行の高さ＝文字サイズ）の使い方", () => {
  it("text-label-sm を付けた Text は numberOfLines={1} で1行に固定し、折り返す文には text-caption を使う", () => {
    const offenders = listSourceFiles(SRC).flatMap((file) =>
      findWrappableLabelSmTexts(file, fs.readFileSync(file, "utf8")).map(
        (line) => `${path.relative(SRC, file)}:${line}`,
      ),
    );

    expect(offenders).toEqual([]);
  });

  it("numberOfLines が無い、または1に固定されていない Text を検出する", () => {
    const source = `
      const a = <Text className="text-label-sm">x</Text>;
      const b = <Text className="text-label-sm mt-1" numberOfLines={expanded ? undefined : 1}>x</Text>;
      const c = <Text className={"text-label-sm"} numberOfLines={2} />;
      const d = <Text className="text-label-sm" numberOfLines={1}>x</Text>;
      const e = <Text className="text-caption">x</Text>;
      const f = <Text className="text-label-small">x</Text>;
    `;

    expect(findWrappableLabelSmTexts("fixture.tsx", source)).toEqual([2, 3, 4]);
  });
});

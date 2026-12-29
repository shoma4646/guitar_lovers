/**
 * docs/ のプライバシーポリシーとサポートページの Markdown を、GitHub Pages に置く HTML へ変換する。
 * 使い方: node scripts/build-legal-pages.js <出力先ディレクトリ>
 */
const fs = require("fs");
const path = require("path");

/** 変換元の Markdown と、公開先に置くファイル名の対応 */
const LEGAL_PAGES = [
  { source: "docs/privacy-policy.md", output: "privacy.html" },
  { source: "docs/support.md", output: "support.html" },
];

/** 公開前に差し替える仮の値の接頭辞 */
const PLACEHOLDER = "REPLACE_WITH_";

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInline(text) {
  const tokenPattern = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let html = "";
  let last = 0;
  for (const match of text.matchAll(tokenPattern)) {
    html += escapeHtml(text.slice(last, match.index));
    const [, code, strong, linkText, url] = match;
    if (code !== undefined) {
      html += `<code>${escapeHtml(code)}</code>`;
    } else if (strong !== undefined) {
      html += `<strong>${renderInline(strong)}</strong>`;
    } else {
      if (!/^(https?:|mailto:)/.test(url)) throw new Error(`対応していないリンク先: ${url}`);
      html += `<a href="${escapeHtml(url)}">${renderInline(linkText)}</a>`;
    }
    last = match.index + match[0].length;
  }
  return html + escapeHtml(text.slice(last));
}

function assertSupported(line) {
  if (/^\s+\S/.test(line) || /^(>|\||```|~~~|\* |\+ |#{4,}|<)/.test(line) || /^(-{3,}|\*{3,})$/.test(line)) {
    throw new Error(`対応していない Markdown 記法: ${line}`);
  }
}

/**
 * 見出し（#〜###）・段落・箇条書き（- ）・番号付きリスト・強調・コード・リンクだけの Markdown を HTML 本文に変換する。
 * 「公開URL:」で始まる行は出力しない。対応していない記法があれば例外を投げる。
 */
function markdownToHtml(markdown) {
  const blocks = [];
  let title = "";
  let paragraph = [];
  let list = null;

  const flushParagraph = () => {
    if (paragraph.length > 0) blocks.push(`<p>${paragraph.map(renderInline).join("\n")}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push(`<${list.tag}>`, ...list.items.map((item) => `<li>${renderInline(item)}</li>`), `</${list.tag}>`);
    list = null;
  };
  const addListItem = (tag, item) => {
    flushParagraph();
    if (list && list.tag !== tag) flushList();
    if (!list) list = { tag, items: [] };
    list.items.push(item);
  };

  for (const rawLine of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trimEnd();
    if (line === "") {
      flushParagraph();
      flushList();
      continue;
    }
    if (line.startsWith("公開URL:")) continue;
    assertSupported(line);

    const heading = line.match(/^(#{1,3}) (.+)$/);
    const bullet = line.match(/^- (.+)$/);
    const ordered = line.match(/^\d+\. (.+)$/);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      if (level === 1 && title === "") title = heading[2];
      blocks.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
    } else if (bullet) {
      addListItem("ul", bullet[1]);
    } else if (ordered) {
      addListItem("ol", ordered[1]);
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return { title, body: blocks.join("\n") };
}

/**
 * Markdown から公開用の HTML 文書を作る。差し替えていない仮の値が残っていれば warnings に入れる
 */
function renderPage(markdown) {
  const { title, body } = markdownToHtml(markdown);
  const warnings = markdown.includes(PLACEHOLDER) ? [`${PLACEHOLDER} で始まる仮の値が差し替えられていません`] : [];
  const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} | Guitar Lovers</title>
<style>
body { max-width: 720px; margin: 0 auto; padding: 24px 16px 48px; font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", sans-serif; line-height: 1.7; color: #1f2328; background: #ffffff; }
h1 { font-size: 1.6rem; } h2 { font-size: 1.25rem; margin-top: 2rem; } h3 { font-size: 1.05rem; margin-top: 1.5rem; }
code { background: #f2f3f5; padding: 0 4px; border-radius: 4px; }
a { color: #0969da; overflow-wrap: anywhere; }
@media (prefers-color-scheme: dark) { body { color: #e6edf3; background: #0d1117; } code { background: #262c36; } a { color: #4493f8; } }
</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`;
  return { html, warnings };
}

function main(outDir) {
  if (!outDir) throw new Error("出力先ディレクトリを指定してください");
  const root = path.resolve(__dirname, "..");
  for (const page of LEGAL_PAGES) {
    const { html, warnings } = renderPage(fs.readFileSync(path.join(root, page.source), "utf8"));
    // 仮の値のまま公開しないよう、公開中のページを残して止める
    if (warnings.length > 0) throw new Error(`${page.source}: ${warnings.join("、")}`);
    fs.writeFileSync(path.join(outDir, page.output), html);
    console.log(`${page.source} -> ${path.join(outDir, page.output)}`);
  }
}

if (require.main === module) {
  main(process.argv[2]);
}

module.exports = { LEGAL_PAGES, PLACEHOLDER, markdownToHtml, renderPage };

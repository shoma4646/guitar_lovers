/** @jest-environment node */
import fs from "fs";
import path from "path";
import { parse } from "yaml";
import appJson from "../../app.json";
import { PRIVACY_POLICY_URL, SUPPORT_URL } from "@/shared/constants/links";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { LEGAL_PAGES, PLACEHOLDER, markdownToHtml, renderPage } = require("../../scripts/build-legal-pages") as {
  LEGAL_PAGES: { source: string; output: string }[];
  PLACEHOLDER: string;
  markdownToHtml: (markdown: string) => { title: string; body: string };
  renderPage: (markdown: string) => { html: string; warnings: string[] };
};

const ROOT = path.resolve(__dirname, "../..");
const WORKFLOW_FILE = ".github/workflows/publish-legal-pages.yml";

type Step = { uses?: string; run?: string; with?: Record<string, unknown> };
type Workflow = {
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  jobs: Record<string, { permissions?: Record<string, string>; steps?: Step[] }>;
};

function readWorkflow(): Workflow {
  return parse(fs.readFileSync(path.join(ROOT, WORKFLOW_FILE), "utf8")) as Workflow;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function visibleText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ""));
}

function stripInline(markdown: string): string {
  return markdown
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1");
}

describe("公開ページの出力ファイル名", () => {
  it("アプリ内リンクのURL末尾と、変換スクリプトの出力ファイル名が一致する", () => {
    const outputs = LEGAL_PAGES.map((p) => p.output);
    expect(outputs).toContain(path.posix.basename(new URL(PRIVACY_POLICY_URL).pathname));
    expect(outputs).toContain(path.posix.basename(new URL(SUPPORT_URL).pathname));
    expect(LEGAL_PAGES.find((p) => p.output === "privacy.html")?.source).toBe("docs/privacy-policy.md");
    expect(LEGAL_PAGES.find((p) => p.output === "support.html")?.source).toBe("docs/support.md");
  });

  it("workflow が gh-pages へ追加するファイルは出力ファイル名と一致する", () => {
    const runs = Object.values(readWorkflow().jobs).flatMap(({ steps = [] }) => steps.map((s) => s.run ?? ""));
    const addLine = runs.join("\n").split("\n").find((line) => line.trim().startsWith("git add"));

    expect(addLine?.trim().split(/\s+/).slice(2).filter((arg) => arg !== "--").sort()).toEqual(
      LEGAL_PAGES.map((p) => p.output).sort(),
    );
  });
});

describe("公開ページの workflow", () => {
  it("docs の変更が入った main への push と手動実行で動く", () => {
    const workflow = readWorkflow();
    expect(workflow.on).toHaveProperty("workflow_dispatch");
    const push = workflow.on.push as { branches: string[]; paths: string[] };
    expect(push.branches).toEqual(["main"]);
    expect(push.paths).toEqual(expect.arrayContaining(LEGAL_PAGES.map((p) => p.source)));
  });

  it("どこから実行しても main の文面を変換元にする", () => {
    const checkouts = Object.values(readWorkflow().jobs).flatMap(({ steps = [] }) =>
      steps.filter((s) => s.uses?.startsWith("actions/checkout@")),
    );
    expect(checkouts.find((s) => s.with?.path === undefined)?.with?.ref).toBe("main");
  });

  it("書き込み権限はジョブの contents: write だけに絞る", () => {
    const workflow = readWorkflow();
    expect(workflow.permissions).toEqual({ contents: "read" });
    for (const job of Object.values(workflow.jobs)) {
      expect(job.permissions).toEqual({ contents: "write" });
    }
  });

  it("gh-pages の既存ファイルを消す操作を含まない", () => {
    const runs = Object.values(readWorkflow().jobs)
      .flatMap(({ steps = [] }) => steps.map((s) => s.run ?? ""))
      .join("\n");
    expect(runs).not.toMatch(/\bgit rm\b|\brm -r|\bgit clean\b|--force|\bpush -f\b|--orphan/);
  });
});

describe("markdownToHtml", () => {
  it("見出し・段落・箇条書き・番号付きリスト・強調・コード・リンクを変換する", () => {
    const { title, body } = markdownToHtml(
      [
        "# タイトル",
        "",
        "本文の1行目",
        "続きの行",
        "",
        "## 小見出し",
        "",
        "- **太字**と`code`",
        "- [リンク](https://example.com/a?b=1&c=2)",
        "",
        "1. 一つ目",
        "2. 二つ目",
        "",
        "### 質問",
      ].join("\n"),
    );

    expect(title).toBe("タイトル");
    expect(body).toBe(
      [
        "<h1>タイトル</h1>",
        "<p>本文の1行目\n続きの行</p>",
        "<h2>小見出し</h2>",
        "<ul>",
        "<li><strong>太字</strong>と<code>code</code></li>",
        '<li><a href="https://example.com/a?b=1&amp;c=2">リンク</a></li>',
        "</ul>",
        "<ol>",
        "<li>一つ目</li>",
        "<li>二つ目</li>",
        "</ol>",
        "<h3>質問</h3>",
      ].join("\n"),
    );
  });

  it("HTMLとして解釈される文字をエスケープする", () => {
    expect(markdownToHtml("# t\n\n前 <script>alert(1)</script> & \"x\"").body).toContain(
      "<p>前 &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;</p>",
    );
  });

  it("先頭の「公開URL:」の行は出力しない", () => {
    const { body } = markdownToHtml("# t\n\n公開URL: https://example.com/x.html（メモ）\n\n本文");
    expect(body).not.toContain("公開URL");
    expect(body).toContain("<p>本文</p>");
  });

  it.each([
    ["引用", "> 引用"],
    ["表", "| a | b |"],
    ["コードブロック", "```"],
    ["入れ子の箇条書き", "  - 子"],
    ["アスタリスクの箇条書き", "* 項目"],
    ["4段以上の見出し", "#### 見出し"],
    ["行頭のHTML", "<div>x</div>"],
  ])("対応していない記法（%s）があれば黙って崩さずに失敗する", (_name, line) => {
    expect(() => markdownToHtml(`# t\n\n${line}`)).toThrow();
  });

  it("http(s) と mailto 以外のリンクは失敗する", () => {
    expect(() => markdownToHtml("# t\n\n[x](javascript:alert(1))")).toThrow();
  });
});

describe("renderPage", () => {
  it("差し替えていない仮の値があれば警告を返し、ページは作る", () => {
    const { html, warnings } = renderPage(`# t\n\n- 運営者: ${PLACEHOLDER}DEVELOPER_NAME`);
    expect(warnings).toHaveLength(1);
    expect(html).toContain("<!doctype html>");
  });

  it("差し替え済みなら警告しない", () => {
    expect(renderPage("# t\n\n- メール: a@example.com").warnings).toEqual([]);
  });

  it.each(LEGAL_PAGES.map((p) => [p.source]))("%s の見出し・本文・リンクがすべてHTMLに出る", (source) => {
    const markdown = fs.readFileSync(path.join(ROOT, source), "utf8");
    const { html } = renderPage(markdown);
    const text = visibleText(html);

    const contentLines = markdown
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("公開URL:"));
    for (const line of contentLines) {
      const plain = stripInline(line.replace(/^(#{1,3}|-|\d+\.)\s+/, ""));
      expect(text).toContain(plain);
    }
    for (const [, url] of markdown.matchAll(/\]\(([^)]+)\)/g)) {
      expect(html).toContain(`href="${url}"`);
    }
    expect(text).not.toContain("公開URL:");
  });
});

describe("プライバシーポリシーの必須項目", () => {
  const policy = fs.readFileSync(path.join(ROOT, "docs/privacy-policy.md"), "utf8");

  it.each([
    "収集する情報",
    "YouTube API Servicesの利用",
    "マイクの利用",
    "データの保持と安全管理",
    "データの削除方法",
    "お問い合わせ",
    "改定履歴",
  ])("「%s」の節がある", (heading) => {
    expect(policy).toContain(`\n## ${heading}\n`);
  });

  it("運営者と、マイクの許可の取り消し方がある", () => {
    expect(policy).toMatch(/^運営者: \S/m);
    expect(policy).toMatch(/マイクの許可は、端末の設定からいつでも取り消せます/);
  });

  it("端末のバックアップの説明どおり、iOSの保存データをバックアップに含める設定になっている", () => {
    expect(appJson.expo.ios.infoPlist.RCTAsyncStorageExcludeFromBackup).toBe(false);
  });
});

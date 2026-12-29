/**
 * 本番依存の既知の脆弱性の件数を、CIの実行画面に出すMarkdownにする
 */

const { spawnSync } = require("child_process");

const LEVELS = ["critical", "high", "moderate", "low"];

/** `npm audit --json`の出力を、重さごとの件数の表にする。件数を読めなければその旨を書く */
function summarizeAudit(auditJson) {
  let counts;
  try {
    counts = JSON.parse(auditJson).metadata.vulnerabilities;
  } catch {
    counts = undefined;
  }
  if (!counts) return "## 本番依存の脆弱性\n\n件数を取得できませんでした\n";
  const total = LEVELS.reduce((sum, level) => sum + (counts[level] ?? 0), 0);
  return [
    `## 本番依存の脆弱性: ${total}件`,
    "",
    `| ${LEVELS.join(" | ")} |`,
    `|${" --- |".repeat(LEVELS.length)}`,
    `| ${LEVELS.map((level) => counts[level] ?? 0).join(" | ")} |`,
    "",
  ].join("\n");
}

if (require.main === module) {
  // 脆弱性があるとnpm auditは0以外で終わるため、終了コードは見ない
  const { stdout } = spawnSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  process.stdout.write(summarizeAudit(stdout ?? ""));
}

module.exports = { summarizeAudit };

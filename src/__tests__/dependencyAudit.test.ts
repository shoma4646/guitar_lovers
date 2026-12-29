/** @jest-environment node */
import fs from "fs";
import path from "path";
import { parse } from "yaml";

const ROOT = path.resolve(__dirname, "../..");

type RenovateConfig = { extends?: string[]; enabledManagers?: string[] };
type Step = { name?: string; run?: string; "continue-on-error"?: boolean };
type Workflow = { jobs: Record<string, { steps?: Step[] }> };
type Lockfile = { packages: Record<string, { version?: string }> };

function readYaml<T>(relative: string): T {
  return parse(fs.readFileSync(path.join(ROOT, relative), "utf8")) as T;
}

function versionAtLeast(version: string, minimum: string): boolean {
  const a = version.split(".").map(Number);
  const b = minimum.split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
}

function lockedVersions(lock: Lockfile, name: string): string[] {
  return Object.entries(lock.packages)
    .filter(([key]) => key === `node_modules/${name}` || key.endsWith(`/node_modules/${name}`))
    .map(([, entry]) => entry.version ?? "");
}

describe("依存パッケージの既知脆弱性に気付く仕組み", () => {
  it("Renovate が公開のpresetだけで npm と GitHub Actions の更新を見ている", () => {
    const config = JSON.parse(fs.readFileSync(path.join(ROOT, "renovate.json"), "utf8")) as RenovateConfig;
    // 別のリポジトリのpresetは、Renovateから読めないと更新が全て止まる
    expect(config.extends).toEqual(["config:recommended"]);
    if (config.enabledManagers) {
      expect(config.enabledManagers).toEqual(expect.arrayContaining(["npm", "github-actions"]));
    }
  });

  it("Renovate は自動でマージせず、隠れやすいパッチの更新も別に出す", () => {
    const text = fs.readFileSync(path.join(ROOT, "renovate.json"), "utf8");
    expect(text).not.toMatch(/"automerge":\s*true/);
    expect(JSON.parse(text).separateMinorPatch).toBe(true);
  });

  it("Renovate と重複する Dependabot の version updates を置かない", () => {
    expect(fs.existsSync(path.join(ROOT, ".github/dependabot.yml"))).toBe(false);
  });

  it("CI が依存のインストール後に本番依存の audit を実行し、結果で CI を落とさない", () => {
    const steps = readYaml<Workflow>(".github/workflows/ci.yml").jobs.check.steps ?? [];
    const installIndex = steps.findIndex((s) => s.run === "npm ci");
    const auditIndex = steps.findIndex((s) => s.run?.startsWith("npm audit"));

    expect(auditIndex).toBeGreaterThan(installIndex);
    expect(installIndex).toBeGreaterThanOrEqual(0);
    expect(steps[auditIndex].run).toContain("--omit=dev");
    expect(steps[auditIndex]["continue-on-error"]).toBe(true);
  });
});

describe("修正済みの版へ上げた本番依存", () => {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8")) as Lockfile;

  it.each([
    ["zod", "4.6.6"],
    ["nanoid", "3.3.18"],
  ])("%s はロックファイルのすべての版が %s 以上", (name, minimum) => {
    const versions = lockedVersions(lock, name);
    expect(versions.length).toBeGreaterThan(0);
    expect(versions.filter((v) => !versionAtLeast(v, minimum))).toEqual([]);
  });
});

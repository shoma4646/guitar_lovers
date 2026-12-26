import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { canRaiseTarget, initialPhraseEditDraft, parsePhraseEditDraft } from "../phraseEdit";
import { buildTodayMenu, resolveGraduatedAt } from "../progression";

const phrase: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "動画",
  name: "イントロ",
  startSec: 0,
  endSec: 10,
  currentBpm: 100,
  initialBpm: 90,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

describe("canRaiseTarget", () => {
  it.each([
    ["未卒業", 119, 120, false],
    ["目標ちょうどで卒業", 120, 120, true],
    ["到達が上限の1つ手前", 239, 200, true],
    ["到達が上限の240", 240, 200, false],
  ])("%s", (_label, reached, target, expected) => {
    expect(canRaiseTarget(reached, target)).toBe(expected);
  });
});

describe("initialPhraseEditDraft", () => {
  it("編集では今の名前と目標BPMのまま開く", () => {
    expect(initialPhraseEditDraft({ phrase, raisesTarget: false }, 125)).toEqual({ name: "イントロ", targetBpm: "120" });
  });

  it.each([
    ["今の目標+10", 120, 120, "130"],
    ["到達BPMが目標を超えていれば到達BPM+10", 120, 135, "145"],
    ["上限240で止める", 235, 236, "240"],
  ])("目標を上げるときは%s", (_label, targetBpm, reached, expected) => {
    const request = { phrase: { ...phrase, targetBpm }, raisesTarget: true };
    expect(initialPhraseEditDraft(request, reached).targetBpm).toBe(expected);
  });
});

describe("parsePhraseEditDraft", () => {
  const parse = (name: string, targetBpm: string, reached = 100) =>
    parsePhraseEditDraft({ name, targetBpm }, phrase, reached);

  it("変わった項目だけを差分にする", () => {
    expect(parse("イントロ", "120")).toEqual({ ok: true, patch: {} });
    expect(parse(" サビ ", "120")).toEqual({ ok: true, patch: { name: "サビ" } });
    expect(parse("イントロ", "140")).toEqual({ ok: true, patch: { targetBpm: 140 } });
  });

  it.each(["39", "241", "", "130.5", "130BPM"])("目標BPM「%s」は受け付けない", (text) => {
    expect(parse("イントロ", text)).toMatchObject({ ok: false, field: "targetBpm" });
  });

  it.each(["101", "240"])("到達BPMを超える範囲内の目標BPM「%s」は受け付ける", (text) => {
    expect(parse("イントロ", text)).toEqual({ ok: true, patch: { targetBpm: Number(text) } });
  });

  it("到達BPM以下への変更は、即卒業になるため受け付けない", () => {
    expect(parse("イントロ", "110", 110)).toEqual({
      ok: false,
      field: "targetBpm",
      error: "目標BPMは到達BPM（110）より大きい値にしてください",
    });
  });

  it("卒業済みでも、目標を変えなければ名前だけ直せる", () => {
    expect(parse("サビ", "120", 125)).toEqual({ ok: true, patch: { name: "サビ" } });
  });

  it("空白だけの名前は受け付けない", () => {
    expect(parse("  ", "120")).toMatchObject({ ok: false, field: "name" });
  });
});

describe("目標BPMの引き上げと卒業", () => {
  const ok = (day: number, bpm: number): PhraseAttempt => ({
    id: `a${day}`,
    phraseId: "p1",
    date: `2026-09-0${day}T03:00:00.000Z`,
    bpm,
    result: "ok",
  });
  const attempts = [ok(1, 100), ok(2, 120), ok(3, 125)];

  it("目標120なら卒業日は2日目、130に上げると未卒業になる", () => {
    expect(resolveGraduatedAt(phrase, attempts)).toBe("2026-09-02T03:00:00.000Z");
    expect(resolveGraduatedAt({ ...phrase, targetBpm: 130 }, attempts)).toBeUndefined();
  });

  it("到達BPMより上げると、今日のメニューで卒業済みより前の未卒業側に入る", () => {
    const graduated = { ...phrase, id: "p2", currentBpm: 120 };
    const menuIds = (targetBpm: number) =>
      buildTodayMenu([graduated, { ...phrase, targetBpm }], attempts, new Date("2026-09-10T03:00:00.000Z")).map(
        (entry) => [entry.phrase.id, entry.priority],
      );

    expect(menuIds(120).map(([, priority]) => priority)).toEqual(["graduated", "graduated"]);
    expect(menuIds(130)).toEqual([
      ["p1", "stale"],
      ["p2", "graduated"],
    ]);
  });
});

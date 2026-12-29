import { planReminders } from "../planReminder";
import { DEFAULT_REMINDER_SETTINGS } from "@/shared/lib/schemas/reminderSettings";
import type { ReminderTime } from "@/shared/lib/schemas/reminderSettings";
import type { PhraseAttempt, PracticePhrase, PracticeSession } from "@/shared/types/models";

/** 次に届くリマインド */
const planReminder = (input: Parameters<typeof planReminders>[0]) => planReminders(input)[0] ?? null;

const now = new Date(2026, 8, 16, 10);

function makePhrase(id: string): PracticePhrase {
  return {
    id,
    videoId: "abc123def45",
    videoTitle: "テスト動画",
    name: "イントロのリフ",
    startSec: 10,
    endSec: 20,
    initialBpm: 90,
    targetBpm: 120,
    playbackRate: 1,
    createdAt: new Date(2026, 8, 1).toISOString(),
    updatedAt: new Date(2026, 8, 1).toISOString(),
  };
}

describe("planReminder", () => {
  it("設定がOFFならnullを返す", () => {
    expect(
      planReminder({
        phrases: [makePhrase("p1")],
        attempts: [],
        sessions: [],
        settings: { ...DEFAULT_REMINDER_SETTINGS, enabled: false },
        now,
      }),
    ).toBeNull();
  });

  it("対象フレーズが無ければnullを返す", () => {
    expect(
      planReminder({
        phrases: [],
        attempts: [],
        sessions: [],
        settings: { ...DEFAULT_REMINDER_SETTINGS, enabled: true },
        now,
      }),
    ).toBeNull();
  });

  it("フレーズを保存した当日は通知せず翌日に予約する", () => {
    const savedToday: PracticePhrase = {
      ...makePhrase("p1"),
      createdAt: new Date(2026, 8, 16, 9).toISOString(),
      updatedAt: new Date(2026, 8, 16, 9).toISOString(),
    };

    const plan = planReminder({
      phrases: [savedToday],
      attempts: [],
      sessions: [],
      settings: { ...DEFAULT_REMINDER_SETTINGS, enabled: true },
      now,
    });

    expect(plan!.fireAt).toEqual(new Date(2026, 8, 17, 20));
  });

  it("選んだフレーズをdataに入れ、練習セッションの記録も送信日の判定に使う", () => {
    const session: PracticeSession = {
      id: "s1",
      date: new Date(2026, 8, 16, 9).toISOString(),
      duration: 600,
    };

    const plan = planReminder({
      phrases: [makePhrase("p1")],
      attempts: [],
      sessions: [session],
      settings: { ...DEFAULT_REMINDER_SETTINGS, enabled: true },
      now,
    });

    expect(plan).not.toBeNull();
    expect(plan!.data).toEqual({ type: "practice-reminder", phraseId: "p1" });
    expect(plan!.fireAt).toEqual(new Date(2026, 8, 17, 20));
    expect(plan!.body).toContain("『イントロのリフ』");
  });
});

describe("planReminder の手動指定時刻", () => {
  const settings = {
    ...DEFAULT_REMINDER_SETTINGS,
    enabled: true,
    timeOverride: { hour: 21, minute: 30 as const },
  };

  /** 9/2〜9/15の毎日19時台に記録がある（傾向だけなら18時台に送る） */
  function eveningAttempts(): PhraseAttempt[] {
    return Array.from({ length: 14 }, (_, i) => ({
      id: `a${i}`,
      phraseId: "p1",
      date: new Date(2026, 8, 2 + i, 19, 15 + (i % 3) * 10).toISOString(),
      bpm: 92,
      result: "ok" as const,
    }));
  }

  it("過去の記録が19時台に集中していても、今日の21:30に予約する", () => {
    const plan = planReminder({
      phrases: [makePhrase("p1")],
      attempts: eveningAttempts(),
      sessions: [],
      settings,
      now,
    });

    expect(plan!.fireAt).toEqual(new Date(2026, 8, 16, 21, 30));
  });

  it("今日すでに練習済みなら、翌日の21:30に予約する", () => {
    const practicedToday: PhraseAttempt = {
      id: "today",
      phraseId: "p1",
      date: new Date(2026, 8, 16, 8).toISOString(),
      bpm: 92,
      result: "ok",
    };

    const plan = planReminder({
      phrases: [makePhrase("p1")],
      attempts: [...eveningAttempts(), practicedToday],
      sessions: [],
      settings,
      now,
    });

    expect(plan!.fireAt).toEqual(new Date(2026, 8, 17, 21, 30));
  });

  it("21:30を過ぎた後なら、翌日の21:30に予約する", () => {
    const plan = planReminder({
      phrases: [makePhrase("p1")],
      attempts: eveningAttempts(),
      sessions: [],
      settings,
      now: new Date(2026, 8, 16, 21, 45),
    });

    expect(plan!.fireAt).toEqual(new Date(2026, 8, 17, 21, 30));
  });

  const enabled = { ...DEFAULT_REMINDER_SETTINGS, enabled: true };
  const attemptAt = (id: string, date: Date, phraseId = "p1"): PhraseAttempt => ({
    id,
    phraseId,
    date: date.toISOString(),
    bpm: 90,
    result: "ok",
  });

  it("昨日の分を後から手動で足しても、今日のリマインドは止まらず、仮の正午は時刻の傾向に入らない", () => {
    const attempts = [attemptAt("a1", new Date(2026, 8, 13, 21)), attemptAt("a2", new Date(2026, 8, 14, 21))];
    const backdated = [9, 15].map<PracticeSession>((day) => ({
      id: `s${day}`,
      date: new Date(2026, 8, day, 12).toISOString(),
      timeUnknown: true,
      duration: 1800,
    }));

    const plan = planReminder({ phrases: [makePhrase("p1")], attempts, sessions: backdated, settings: enabled, now });

    expect(plan?.fireAt).toEqual(new Date(2026, 8, 16, 20, 30));
  });

  it("今日練習したフレーズを今日削除しても、次のリマインドは明日のまま", () => {
    const attempts = [attemptAt("a1", new Date(2026, 8, 16, 9), "deleted")];

    const plan = planReminder({ phrases: [makePhrase("p1")], attempts, sessions: [], settings: enabled, now });

    expect(plan?.fireAt.getDate()).toBe(17);
    expect(plan?.data.phraseId).toBe("p1");
  });
});

describe("planReminders のフォローアップ", () => {
  const settings = { ...DEFAULT_REMINDER_SETTINGS, enabled: true };
  const practicedAt = (day: number, hour: number): PhraseAttempt => ({
    id: `a${day}-${hour}`,
    phraseId: "p1",
    date: new Date(2026, 8, day, hour).toISOString(),
    bpm: 90,
    result: "ok",
  });
  const plan = (attempts: PhraseAttempt[], at: Date, timeOverride: ReminderTime | null = null) =>
    planReminders({ phrases: [makePhrase("p1")], attempts, sessions: [], settings: { ...settings, timeOverride }, now: at });

  it("今日練習したら、次のリマインドは明日、フォローアップは2日後と4日後に届く", () => {
    const plans = plan([practicedAt(16, 9)], now);

    expect(plans.map((p) => p.fireAt)).toEqual([17, 18, 20].map((day) => new Date(2026, 8, day, 20)));
    expect(plans.map((p) => p.data.phraseId)).toEqual(["p1", "p1", "p1"]);
  });

  it("練習しないまま翌日に開いても、フォローアップの日は変わらない", () => {
    expect(plan([practicedAt(16, 9)], new Date(2026, 8, 17, 8)).map((p) => p.fireAt.getDate())).toEqual([17, 18, 20]);
  });

  it("休みが続いた後に開くと、過ぎた日ではなく次のリマインドから数え直す", () => {
    expect(plan([practicedAt(1, 9)], new Date(2026, 8, 16, 21)).map((p) => p.fireAt.getDate())).toEqual([17, 18, 20]);
  });

  it("送信時刻はそれぞれの曜日の傾向で決め、手動の指定があれば全てその時刻にする", () => {
    // 2026-09-04・11・18は金曜。金曜だけ朝に弾く
    const attempts = [practicedAt(4, 9), practicedAt(11, 9), practicedAt(14, 21), practicedAt(15, 21), practicedAt(16, 21)];
    const at = new Date(2026, 8, 16, 22);

    expect(plan(attempts, at).map((p) => p.fireAt)).toEqual([
      new Date(2026, 8, 17, 20, 30),
      new Date(2026, 8, 18, 8, 30),
      new Date(2026, 8, 20, 20, 30),
    ]);
    expect(plan(attempts, at, { hour: 7, minute: 15 }).map((p) => p.fireAt)).toEqual(
      [17, 18, 20].map((day) => new Date(2026, 8, day, 7, 15)),
    );
  });

  it("文面はフレーズ名と、練習タブを開いたときと同じ今日の目標BPMを伝える", () => {
    const [, first, second] = plan([practicedAt(16, 9)], now);

    expect([first.title, first.body]).toEqual(["1回だけでも大丈夫", "『イントロのリフ』を95で1回、弾いてみませんか"]);
    expect([second.title, second.body]).toEqual([
      "続きからいつでも",
      "間が空いても記録は残っています。『イントロのリフ』は95から始められます",
    ]);
  });

  it("まだ弾いていないフレーズには、記録があるとは言わない", () => {
    expect(plan([], now).slice(1).map((p) => p.body)).toEqual([
      "『イントロのリフ』を90で1回、弾いてみませんか",
      "『イントロのリフ』は保存してあります。90から始められます",
    ]);
  });

  it("卒業したフレーズには、今の到達BPMを伝える", () => {
    const graduated = { ...practicedAt(16, 9), bpm: 120 };
    expect(plan([graduated], now).slice(1).map((p) => p.body)).toEqual([
      "『イントロのリフ』を120で1回、弾いてみませんか",
      "間が空いても記録は残っています。『イントロのリフ』は120から始められます",
    ]);
  });

  it("オフのときと対象のフレーズが無いときは、フォローアップも出さない", () => {
    const input = { phrases: [makePhrase("p1")], attempts: [], sessions: [], settings, now };
    expect(planReminders({ ...input, settings: { ...settings, enabled: false } })).toEqual([]);
    expect(planReminders({ ...input, phrases: [] })).toEqual([]);
  });
});

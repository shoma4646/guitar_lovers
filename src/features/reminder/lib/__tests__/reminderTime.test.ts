import * as fc from "fast-check";
import { practiceDateOf, toPracticeDay } from "@/shared/lib/practiceDay";
import type { ReminderTime } from "@/shared/lib/schemas/reminderSettings";
import {
  clampReminderTime,
  computeNextFireAt,
  formatReminderTime,
  formatReminderTimeForSpeech,
  resolveReminderTime,
  shiftReminderTime,
} from "../reminderTime";

/** 2026年9月のローカル時刻をISO文字列にする（実行環境のタイムゾーンに依存させない） */
function sep(day: number, hour: number, minute = 0): string {
  return new Date(2026, 8, day, hour, minute).toISOString();
}

function sepDate(day: number, hour = 0, minute = 0): Date {
  return new Date(2026, 8, day, hour, minute);
}

const now = sepDate(16, 10);
const tomorrow = sepDate(17);

describe("resolveReminderTime", () => {
  it("記録が無ければ20:00を返す", () => {
    expect(resolveReminderTime({ practiceDates: [], targetDay: tomorrow, now })).toEqual({
      hour: 20,
      minute: 0,
    });
  });

  it("同じ曜日の練習日が2日以上あれば、その曜日の中央値（2日なら早い方）の30分前にする", () => {
    const practiceDates = [sep(10, 21, 10), sep(3, 21, 50), sep(15, 8)];

    expect(resolveReminderTime({ practiceDates, targetDay: tomorrow, now })).toEqual({
      hour: 20,
      minute: 30,
    });
  });

  it("同じ曜日の練習日が1日なら全曜日の中央値を使う", () => {
    const practiceDates = [sep(10, 21, 10), sep(15, 19), sep(14, 19, 20)];

    expect(resolveReminderTime({ practiceDates, targetDay: tomorrow, now })).toEqual({
      hour: 18,
      minute: 45,
    });
  });

  it("28日より古い記録は使わない", () => {
    const practiceDates = [sep(10, 21, 10), sep(3, 21, 50)].map((iso) => {
      const date = new Date(iso);
      date.setMonth(date.getMonth() - 1);
      return date.toISOString();
    });

    expect(resolveReminderTime({ practiceDates, targetDay: tomorrow, now })).toEqual({
      hour: 20,
      minute: 0,
    });
  });

  it("28日前の練習日は、計算する時刻によらずその日の最初の記録を使う", () => {
    // 2026-09-07 は月曜
    const practiceDates = [sep(7, 7, 40), sep(7, 21), sep(14, 21)];

    for (const hour of [7, 12, 23]) {
      expect(resolveReminderTime({ practiceDates, targetDay: sepDate(35), now: sepDate(35, hour, 30) })).toEqual({
        hour: 7,
        minute: 0,
      });
    }
  });

  it("15分単位で切り捨てる", () => {
    const practiceDates = [sep(14, 19, 44), sep(15, 19, 44)];

    expect(resolveReminderTime({ practiceDates, targetDay: tomorrow, now })).toEqual({
      hour: 19,
      minute: 0,
    });
  });

  it("早朝の傾向は07:00に収める", () => {
    const practiceDates = [sep(14, 6), sep(15, 6, 10)];

    expect(resolveReminderTime({ practiceDates, targetDay: tomorrow, now })).toEqual({
      hour: 7,
      minute: 0,
    });
  });

  it("深夜の傾向は22:00に収める", () => {
    const practiceDates = [sep(14, 23, 50), sep(15, 23, 40)];

    expect(resolveReminderTime({ practiceDates, targetDay: tomorrow, now })).toEqual({
      hour: 22,
      minute: 0,
    });
  });

  it("0時をまたぐ記録（23:50と0:20）は22:00にする", () => {
    const practiceDates = [sep(14, 23, 50), sep(16, 0, 20)];

    expect(resolveReminderTime({ practiceDates, targetDay: tomorrow, now })).toEqual({
      hour: 22,
      minute: 0,
    });
  });

  it("記録の大半が0:10前後でも07:00ではなく22:00にする", () => {
    const practiceDates = [sep(13, 0, 10), sep(14, 0, 5), sep(15, 0, 15)];

    expect(resolveReminderTime({ practiceDates, targetDay: tomorrow, now })).toEqual({
      hour: 22,
      minute: 0,
    });
  });

  it("0〜4時の記録は前日の曜日に入れる", () => {
    const monday = sepDate(21);
    const practiceDates = [sep(15, 0, 30), sep(8, 0, 30), sep(16, 19), sep(17, 19)];
    const params = { practiceDates, now: sepDate(21, 6) };

    expect(resolveReminderTime({ ...params, targetDay: monday })).toEqual({ hour: 22, minute: 0 });
    expect(resolveReminderTime({ ...params, targetDay: sepDate(22) })).toEqual({
      hour: 18,
      minute: 30,
    });
  });

  it("夜21時に3週練習したあと、1回の朝練で何本記録しても夜のままにする", () => {
    // 2026-09-07 は月曜
    const nights = [7, 14, 21].map((day) => sep(day, 21));
    const morning = [40, 45, 50, 55].map((minute) => sep(28, 7, minute));
    const params = { targetDay: sepDate(35), now: sepDate(28, 12) };

    expect(resolveReminderTime({ ...params, practiceDates: [...nights, ...morning] })).toEqual({ hour: 20, minute: 30 });
    expect(resolveReminderTime({ ...params, practiceDates: [...nights, morning[0]] })).toEqual({ hour: 20, minute: 30 });
  });

  it("朝と夜の両方で弾く人にも、弾いたことのない昼の時刻を出さない", () => {
    // 2026-09-12 は土曜。4週間毎日21時に弾き、この土曜だけ朝にも2本記録した
    const nights = Array.from({ length: 27 }, (_, i) => sep(3 + i, 21));
    const practiceDates = [...nights, sep(12, 23), sep(12, 10), sep(12, 10, 5)];

    expect(resolveReminderTime({ practiceDates, targetDay: sepDate(33), now: sepDate(30, 10) })).toEqual({
      hour: 20,
      minute: 30,
    });
  });

  it("同じ夜に何件記録しても1日分として数え、曜日の傾向にも全体の傾向にもしない", () => {
    const practiceDates = [0, 10, 20, 30, 40, 50].map((minute) => sep(10, 21, minute));

    expect(resolveReminderTime({ practiceDates, targetDay: tomorrow, now })).toEqual({ hour: 20, minute: 0 });
  });

  it("4時以降の記録は当日の朝として扱う", () => {
    const practiceDates = [sep(14, 4), sep(15, 4, 10)];

    expect(resolveReminderTime({ practiceDates, targetDay: tomorrow, now })).toEqual({
      hour: 7,
      minute: 0,
    });
  });
});

describe("resolveReminderTime の性質", () => {
  /** 9月1〜15日のいずれかの日の、startMinutes から spanMinutes 未満だけ後の記録日時 */
  const sampleFrom = (startMinutes: number, spanMinutes: number) =>
    fc
      .tuple(fc.integer({ min: 1, max: 15 }), fc.integer({ min: 0, max: spanMinutes - 1 }))
      .map(([day, offset]) => new Date(2026, 8, day, 0, startMinutes + offset).toISOString());
  const countPracticeDays = (dates: string[]) => new Set(dates.map((d) => toPracticeDay(new Date(d)))).size;
  const anySample = sampleFrom(0, 24 * 60);
  const targetDayArb = fc.integer({ min: 16, max: 22 }).map((day) => sepDate(day));

  it("22:30〜翌4:00の記録だけなら、必ず22:00になる", () => {
    fc.assert(
      fc.property(
        fc.array(sampleFrom(22 * 60 + 30, 330), { minLength: 2, maxLength: 20 }),
        targetDayArb,
        (practiceDates, targetDay) => {
          fc.pre(countPracticeDays(practiceDates) >= 2);
          const time = resolveReminderTime({ practiceDates, targetDay, now });
          return time.hour === 22 && time.minute === 0;
        },
      ),
    );
  });

  it("21:00〜翌2:00の記録だけなら、昼や朝にならず20:30〜22:00になる", () => {
    fc.assert(
      fc.property(
        fc.array(sampleFrom(21 * 60, 300), { minLength: 2, maxLength: 20 }),
        targetDayArb,
        (practiceDates, targetDay) => {
          fc.pre(countPracticeDays(practiceDates) >= 2);
          const { hour, minute } = resolveReminderTime({ practiceDates, targetDay, now });
          const minutes = hour * 60 + minute;
          return minutes >= 20 * 60 + 30 && minutes <= 22 * 60;
        },
      ),
    );
  });

  it("どんな入力でも07:00〜22:00の範囲で15分刻みになる", () => {
    fc.assert(
      fc.property(fc.array(anySample, { maxLength: 20 }), targetDayArb, (practiceDates, targetDay) => {
        const { hour, minute } = resolveReminderTime({ practiceDates, targetDay, now });
        const minutes = hour * 60 + minute;
        return minutes >= 7 * 60 && minutes <= 22 * 60 && minute % 15 === 0;
      }),
    );
  });

  it("入力の並び順を入れ替えても結果は変わらない", () => {
    fc.assert(
      fc.property(
        fc.array(anySample, { maxLength: 20 }).chain((dates) =>
          fc.tuple(fc.constant(dates), fc.shuffledSubarray(dates, { minLength: dates.length })),
        ),
        targetDayArb,
        ([practiceDates, shuffled], targetDay) => {
          expect(resolveReminderTime({ practiceDates: shuffled, targetDay, now })).toEqual(
            resolveReminderTime({ practiceDates, targetDay, now }),
          );
        },
      ),
    );
  });
});

describe("computeNextFireAt", () => {
  it("今日まだ練習しておらず時刻前なら今日にする", () => {
    expect(computeNextFireAt({ practiceDates: [], override: null, now })).toEqual(
      sepDate(16, 20),
    );
  });

  it("今日すでに練習していれば明日にする", () => {
    const practiceDates = [sep(16, 8)];

    expect(computeNextFireAt({ practiceDates, override: null, now })).toEqual(
      sepDate(17, 20),
    );
  });

  it("今日の時刻を過ぎていれば明日にする", () => {
    expect(
      computeNextFireAt({ practiceDates: [], override: null, now: sepDate(16, 21) }),
    ).toEqual(sepDate(17, 20));
  });

  it("手動の時刻を傾向より優先する", () => {
    const practiceDates = [sep(10, 21, 10), sep(3, 21, 50), sep(9, 21, 10), sep(2, 21, 50)];

    expect(
      computeNextFireAt({
        practiceDates,
        override: { hour: 7, minute: 30 },
        now: sepDate(16, 6),
      }),
    ).toEqual(sepDate(16, 7, 30));
  });

  it("送る日の曜日の傾向で時刻を決める", () => {
    const practiceDates = [sep(10, 21, 10), sep(3, 21, 50), sep(9, 8), sep(2, 8)];

    expect(
      computeNextFireAt({ practiceDates, override: null, now: sepDate(16, 22, 30) }),
    ).toEqual(sepDate(17, 20, 30));
  });

  it("月曜の夜に始めて火曜0:20に記録した人には、火曜の夜に送る", () => {
    // 2026-09-15 は火曜
    const practiceDates = [sep(15, 0, 20), sep(14, 0, 20)];

    expect(computeNextFireAt({ practiceDates, override: null, now: sepDate(15, 0, 21) })).toEqual(sepDate(15, 22));
    expect(computeNextFireAt({ practiceDates, override: null, now: sepDate(15, 14) })).toEqual(sepDate(15, 22));
  });

  it("3:59の記録は前の日、4:00の記録はその日の練習として扱う", () => {
    const override = { hour: 20, minute: 0 } as const;

    expect(computeNextFireAt({ practiceDates: [sep(16, 3, 59)], override, now })).toEqual(sepDate(16, 20));
    expect(computeNextFireAt({ practiceDates: [sep(16, 4)], override, now })).toEqual(sepDate(17, 20));
  });
});

describe("computeNextFireAt の境界", () => {
  it("今日の送信時刻ちょうど（20:00:00.000）に開いたら明日にする", () => {
    expect(
      computeNextFireAt({ practiceDates: [], override: null, now: sepDate(16, 20) }),
    ).toEqual(sepDate(17, 20));
  });

  it("今日の送信時刻の1ms前に開いたら今日にする", () => {
    const justBefore = new Date(sepDate(16, 20).getTime() - 1);

    expect(computeNextFireAt({ practiceDates: [], override: null, now: justBefore })).toEqual(
      sepDate(16, 20),
    );
  });

  it("未来日時の練習記録は送信時刻の傾向に含めない", () => {
    const practiceDates = [sep(18, 8), sep(19, 8), sep(20, 8)];

    expect(computeNextFireAt({ practiceDates, override: null, now })).toEqual(sepDate(16, 20));
  });
});

describe("computeNextFireAt の性質", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const MINUTE_MS = 60 * 1000;
  const FC_PARAMS = { seed: 462, numRuns: 1000 };

  /** 夏時間の開始と終了を含む、2026年1月〜2027年4月の範囲の暦日 */
  const dayArb = fc
    .integer({ min: 0, max: 480 })
    .map((offset) => new Date(2026, 0, 1 + offset));

  /** 画面から指定できる手動時刻（07:00〜22:00の15分刻み） */
  const overrideArb = fc.option(
    fc.integer({ min: 7 * 4, max: 22 * 4 }).map((quarter) => ({
      hour: Math.floor(quarter / 4),
      minute: ((quarter % 4) * 15) as 0 | 15 | 30 | 45,
    })),
    { nil: null },
  );

  /**
   * 現在日時。半分は手動時刻（無ければ既定の20:00）のちょうど〜前後2分に寄せ、「今日の送信時刻ちょうど・直後」の境界を何度も踏ませる。
   * 残り半分はその日の任意の時刻（ミリ秒の端数あり）
   */
  const nowArb = (override: ReminderTime | null) => {
    const anchor = override ?? { hour: 20, minute: 0 };
    const nearFireTime = fc
      .tuple(dayArb, fc.oneof(fc.constant(0), fc.integer({ min: -2 * MINUTE_MS, max: 2 * MINUTE_MS })))
      .map(
        ([day, offsetMs]) =>
          new Date(
            new Date(day.getFullYear(), day.getMonth(), day.getDate(), anchor.hour, anchor.minute).getTime() +
              offsetMs,
          ),
      );
    const anyTime = fc
      .tuple(dayArb, fc.integer({ min: 0, max: DAY_MS - 1 }))
      .map(([day, offsetMs]) => new Date(day.getTime() + offsetMs));
    return fc.oneof(nearFireTime, anyTime);
  };

  /** 現在日時から過去40日以内の日時（ISO 8601） */
  const pastDatesArb = (now: Date, maxLength: number) =>
    fc
      .array(fc.integer({ min: 0, max: 40 * DAY_MS }), { maxLength })
      .map((offsets) => offsets.map((offset) => new Date(now.getTime() - offset).toISOString()));

  /** 今日の練習日の始まりから現在までの日時を、半分の確率で練習記録か活動のどちらかに1件足す */
  const todayEntryArb = (now: Date) => {
    const today = practiceDateOf(now);
    const dayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 4).getTime();
    return fc.option(
      fc.record({
        kind: fc.constantFrom("practice" as const, "activity" as const),
        date: fc.integer({ min: dayStart, max: now.getTime() }).map((t) => new Date(t).toISOString()),
      }),
      { nil: null, freq: 2 },
    );
  };

  const inputArb = overrideArb.chain((override) =>
    nowArb(override).chain((now) =>
      fc
        .tuple(pastDatesArb(now, 20), pastDatesArb(now, 3), todayEntryArb(now))
        .map(([practiceDates, activityDates, todayEntry]) => ({
          now,
          override,
          practiceDates: todayEntry?.kind === "practice" ? [...practiceDates, todayEntry.date] : practiceDates,
          activityDates: todayEntry?.kind === "activity" ? [...activityDates, todayEntry.date] : activityDates,
        })),
    ),
  );

  const sameLocalDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const tomorrowOf = (now: Date) => {
    const today = practiceDateOf(now);
    return new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  };

  it("次回日時は必ず現在より後になる", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        expect(computeNextFireAt(input).getTime()).toBeGreaterThan(input.now.getTime());
      }),
      FC_PARAMS,
    );
  });

  it("次回日時は今日か明日の練習日になる", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const next = computeNextFireAt(input);
        expect(sameLocalDay(next, practiceDateOf(input.now)) || sameLocalDay(next, tomorrowOf(input.now))).toBe(true);
      }),
      FC_PARAMS,
    );
  });

  it("今日に練習記録か活動があれば明日になる", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const practicedToday = [...input.practiceDates, ...input.activityDates].some((date) =>
          toPracticeDay(new Date(date)) === toPracticeDay(input.now),
        );
        fc.pre(practicedToday);
        expect(sameLocalDay(computeNextFireAt(input), tomorrowOf(input.now))).toBe(true);
      }),
      FC_PARAMS,
    );
  });

  it("手動時刻があれば、次回日時の時と分はその時刻になる", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        fc.pre(input.override !== null);
        const next = computeNextFireAt(input);
        expect({ hour: next.getHours(), minute: next.getMinutes() }).toEqual(input.override);
      }),
      FC_PARAMS,
    );
  });
});

describe("shiftReminderTime", () => {
  it("指定の分だけずらす", () => {
    expect(shiftReminderTime({ hour: 21, minute: 30 }, 30)).toEqual({ hour: 22, minute: 0 });
  });

  it("上限(22:00)を超えたら22:00で止まる", () => {
    expect(shiftReminderTime({ hour: 22, minute: 0 }, 30)).toEqual({ hour: 22, minute: 0 });
  });

  it("下限(07:00)を下回ったら07:00で止まる", () => {
    expect(shiftReminderTime({ hour: 7, minute: 0 }, -30)).toEqual({ hour: 7, minute: 0 });
  });

  it("上限・下限の範囲外から呼ばれても07:00〜22:00に収める", () => {
    expect(shiftReminderTime({ hour: 0, minute: 0 }, -30)).toEqual({ hour: 7, minute: 0 });
  });
});

describe("clampReminderTime", () => {
  it("範囲内ならそのまま返す", () => {
    expect(clampReminderTime({ hour: 12, minute: 30 })).toEqual({ hour: 12, minute: 30 });
  });

  it("07:00より前は07:00にする", () => {
    expect(clampReminderTime({ hour: 3, minute: 0 })).toEqual({ hour: 7, minute: 0 });
  });

  it("22:00より後は22:00にする", () => {
    expect(clampReminderTime({ hour: 23, minute: 30 })).toEqual({ hour: 22, minute: 0 });
  });
});

describe("formatReminderTime", () => {
  it("分を2桁で表示する", () => {
    expect(formatReminderTime({ hour: 7, minute: 0 })).toBe("7:00");
    expect(formatReminderTime({ hour: 21, minute: 45 })).toBe("21:45");
  });
});

describe("formatReminderTimeForSpeech", () => {
  it("分があれば「◯時◯分」、ちょうどなら「◯時」にする", () => {
    expect(formatReminderTimeForSpeech({ hour: 20, minute: 30 })).toBe("20時30分");
    expect(formatReminderTimeForSpeech({ hour: 7, minute: 0 })).toBe("7時");
    expect(formatReminderTimeForSpeech({ hour: 21, minute: 15 })).toBe("21時15分");
  });
});

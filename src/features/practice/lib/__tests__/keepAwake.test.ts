import { shouldKeepAwakeDuringPractice } from "../keepAwake";

describe("shouldKeepAwakeDuringPractice", () => {
  it.each([
    ["メトロノームON", { hasActivePhrase: false, metronomeEnabled: true, isIdle: false }, true],
    ["メトロノームON・無操作が続いた", { hasActivePhrase: true, metronomeEnabled: true, isIdle: true }, true],
    ["練習中・操作か再生がまだ続いている", { hasActivePhrase: true, metronomeEnabled: false, isIdle: false }, true],
    ["練習中・操作も再生も無いまま一定時間経った", { hasActivePhrase: true, metronomeEnabled: false, isIdle: true }, false],
    ["練習中でない・メトロノームOFF", { hasActivePhrase: false, metronomeEnabled: false, isIdle: false }, false],
  ])("%s なら %s", (_label, input, expected) => {
    expect(shouldKeepAwakeDuringPractice(input)).toBe(expected);
  });
});

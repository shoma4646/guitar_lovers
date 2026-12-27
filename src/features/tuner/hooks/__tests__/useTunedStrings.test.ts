import { act, renderHook } from "@testing-library/react-native";
import * as fc from "fast-check";
import { TUNING_THRESHOLD_CENTS } from "@/shared/constants/tuning";
import { DETUNED_HOLD_MS, TUNED_HOLD_MS, type NearestString } from "@/features/tuner/lib/tunedStrings";
import { useTunedStrings } from "../useTunedStrings";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      useEffect(() => effect(), [effect]);
    },
  };
});

const STRING_6 = 0;
const STRING_5 = 1;

function renderTunedStrings() {
  return renderHook(({ nearest }: { nearest: NearestString | null }) => useTunedStrings(nearest), {
    initialProps: { nearest: null as NearestString | null },
  });
}

type Rendered = ReturnType<typeof renderTunedStrings>;

function advance(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

/** 同じ弦・同じセントでも検出のたびに新しい値が届く実機の流れに合わせ、毎回新しいオブジェクトを渡す */
function hear(rendered: Rendered, index: number, cents: number) {
  rendered.rerender({ nearest: { index, cents } });
}

/** 指定の時間だけ、10msごとに検出値を届け続ける */
function keepHearing(rendered: Rendered, index: number, centsList: readonly number[], durationMs: number) {
  for (let elapsed = 0; elapsed < durationMs; elapsed += 10) {
    hear(rendered, index, centsList[(elapsed / 10) % centsList.length]);
    advance(10);
  }
}

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe("useTunedStrings の✓は同じ判定が途切れずに続いた時間で付け外しする", () => {
  it("-30centを2秒鳴らし続けてから合わせると、合わせてから499msまでは✓が付かず500msで付く", () => {
    const rendered = renderTunedStrings();
    keepHearing(rendered, STRING_5, [-30, -31], 2000);

    keepHearing(rendered, STRING_5, [0, 1], 490);
    advance(9);
    expect(rendered.result.current.tunedStrings[STRING_5]).toBe(false);

    advance(1);
    expect(rendered.result.current.tunedStrings[STRING_5]).toBe(true);
  });

  it("✓の後に10msだけずれて合う範囲へ戻るのを繰り返しても、✓は1度も外れない", () => {
    const rendered = renderTunedStrings();
    hear(rendered, STRING_5, 0);
    advance(TUNED_HOLD_MS);
    expect(rendered.result.current.tunedStrings[STRING_5]).toBe(true);

    for (let i = 0; i < 100; i++) {
      hear(rendered, STRING_5, -30);
      advance(10);
      expect(rendered.result.current.tunedStrings[STRING_5]).toBe(true);
      hear(rendered, STRING_5, 0);
      advance(10);
      expect(rendered.result.current.tunedStrings[STRING_5]).toBe(true);
    }
  });

  it("6弦を合わせている途中で無音を挟まず5弦に移ると、5弦は移った時刻から数え直す", () => {
    const rendered = renderTunedStrings();
    keepHearing(rendered, STRING_6, [0, 1], 300);

    keepHearing(rendered, STRING_5, [0, -1], 490);
    advance(9);
    expect(rendered.result.current.tunedStrings).toEqual([false, false, false, false, false, false]);

    advance(1);
    expect(rendered.result.current.tunedStrings).toEqual([false, true, false, false, false, false]);
  });
});

type Step = { nearest: NearestString | null; durationMs: number };

const durationArb = fc.integer({ min: 1, max: 400 });

const silenceRunArb = fc
  .array(durationArb, { minLength: 1, maxLength: 3 })
  .map((durations): Step[] => durations.map((durationMs) => ({ nearest: null, durationMs })));

/** 同じ弦・同じ判定（合う／ずれる）の検出が続く区間。セントは区間の中でも揺れる */
const toneRunArb = fc
  .record({
    index: fc.integer({ min: 0, max: 5 }),
    inTune: fc.boolean(),
    steps: fc.array(
      fc.record({ magnitude: fc.integer({ min: 0, max: 40 }), negative: fc.boolean(), durationMs: durationArb }),
      { minLength: 1, maxLength: 8 },
    ),
  })
  .map(({ index, inTune, steps }): Step[] =>
    steps.map(({ magnitude, negative, durationMs }) => {
      const absCents = inTune
        ? magnitude % (TUNING_THRESHOLD_CENTS + 1)
        : TUNING_THRESHOLD_CENTS + 1 + magnitude;
      return { nearest: { index, cents: negative ? -absCents : absCents }, durationMs };
    }),
  );

const stepsArb = fc
  .array(fc.oneof({ weight: 1, arbitrary: silenceRunArb }, { weight: 4, arbitrary: toneRunArb }), {
    minLength: 1,
    maxLength: 12,
  })
  .map((runs) => runs.flat());

/**
 * 仕様どおりの✓を各検出区間の終わりごとに求めるモデル
 * ✓が反転するのは、同じ弦・同じ判定が無音を挟まず保留時間以上続いたときだけ
 */
function expectedTunedAfterEachStep(steps: readonly Step[]): boolean[][] {
  const tuned = [false, false, false, false, false, false];
  let run: { index: number; inTune: boolean; startedAt: number } | null = null;
  let now = 0;
  return steps.map(({ nearest, durationMs }) => {
    if (nearest === null) {
      run = null;
    } else {
      const inTune = Math.abs(nearest.cents) <= TUNING_THRESHOLD_CENTS;
      if (run === null || run.index !== nearest.index || run.inTune !== inTune) {
        run = { index: nearest.index, inTune, startedAt: now };
      }
    }
    now += durationMs;
    if (run !== null && tuned[run.index] !== run.inTune) {
      const holdMs = run.inTune ? TUNED_HOLD_MS : DETUNED_HOLD_MS;
      if (now - run.startedAt >= holdMs) tuned[run.index] = run.inTune;
    }
    return [...tuned];
  });
}

describe("useTunedStrings の性質", () => {
  it("どの検出の列でも、✓は同じ弦・同じ判定が途切れずに保留時間以上続いたときだけ反転する", () => {
    fc.assert(
      fc.property(stepsArb, (steps) => {
        const rendered = renderTunedStrings();
        try {
          const expected = expectedTunedAfterEachStep(steps);
          steps.forEach(({ nearest, durationMs }, i) => {
            rendered.rerender({ nearest: nearest === null ? null : { ...nearest } });
            advance(durationMs);
            expect(rendered.result.current.tunedStrings).toEqual(expected[i]);
          });
        } finally {
          rendered.unmount();
        }
      }),
    );
  });
});

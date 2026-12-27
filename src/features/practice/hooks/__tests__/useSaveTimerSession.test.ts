import { act, renderHook } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";
import * as fc from "fast-check";
import { LONG_SESSION_SECONDS } from "@/shared/constants/practiceSession";
import { usePracticeStore } from "@/stores/practice";
import { useSaveTimerSession } from "../useSaveTimerSession";

const mockSaveSession = jest.fn();

jest.mock("@/features/progress/api/useSavePracticeSession", () => ({
  useSavePracticeSession: () => ({ mutateAsync: mockSaveSession }),
}));

function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const initialState = usePracticeStore.getState();

function setStoppedTimer(seconds: number) {
  usePracticeStore.setState({ elapsedMs: seconds * 1000, practiceStartTime: null });
}

describe("useSaveTimerSession", () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    usePracticeStore.setState(initialState, true);
    mockSaveSession.mockReset();
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it("同じイベントループ内で2回呼んでも保存は1件だけ", async () => {
    const pending = deferred();
    mockSaveSession.mockReturnValue(pending.promise);
    const onSaved = jest.fn();
    setStoppedTimer(900);
    const { result } = renderHook(() =>
      useSaveTimerSession({ videoId: "vid", onSaved, onDiscard: jest.fn() }),
    );

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.saveTimerSession();
      second = result.current.saveTimerSession();
    });
    expect(result.current.isSaving).toBe(true);

    await act(async () => {
      pending.resolve();
      await Promise.all([first, second]);
    });

    expect(mockSaveSession).toHaveBeenCalledTimes(1);
    expect(mockSaveSession.mock.calls[0][0]).toMatchObject({ duration: 900, videoId: "vid" });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(result.current.isSaving).toBe(false);
  });

  it("0秒では保存せず「記録する練習時間がありません」と案内する", async () => {
    const onSaved = jest.fn();
    setStoppedTimer(0);
    const { result } = renderHook(() =>
      useSaveTimerSession({ videoId: null, onSaved, onDiscard: jest.fn() }),
    );

    await act(async () => {
      await result.current.saveTimerSession();
    });

    expect(mockSaveSession).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith(expect.any(String), "記録する練習時間がありません");
  });

  it("30秒未満の確認中にもう一度押しても確認は1回だけで、記録すると保存は1件", async () => {
    mockSaveSession.mockResolvedValue(undefined);
    setStoppedTimer(10);
    const { result } = renderHook(() =>
      useSaveTimerSession({ videoId: null, onSaved: jest.fn(), onDiscard: jest.fn() }),
    );

    await act(async () => {
      await result.current.saveTimerSession();
      await result.current.saveTimerSession();
    });

    expect(alertSpy).toHaveBeenCalledTimes(1);
    const buttons = alertSpy.mock.calls[0][2] as AlertButton[];
    await act(async () => {
      buttons.find((b) => b.text === "記録する")!.onPress!();
    });

    expect(mockSaveSession).toHaveBeenCalledTimes(1);
  });

  it("30秒未満の確認をキャンセルすると、もう一度記録できる", async () => {
    setStoppedTimer(10);
    const { result } = renderHook(() =>
      useSaveTimerSession({ videoId: null, onSaved: jest.fn(), onDiscard: jest.fn() }),
    );

    await act(async () => {
      await result.current.saveTimerSession();
    });
    const buttons = alertSpy.mock.calls[0][2] as AlertButton[];
    act(() => {
      buttons.find((b) => b.style === "cancel")!.onPress!();
    });
    await act(async () => {
      await result.current.saveTimerSession();
    });

    expect(alertSpy).toHaveBeenCalledTimes(2);
    expect(mockSaveSession).not.toHaveBeenCalled();
  });

  describe("3時間以上の計測（タイマーの止め忘れ）", () => {
    const LONG_CONFIRM = "タイマーが3時間以上動いていました。記録しますか？";

    function renderLong(seconds: number) {
      const onSaved = jest.fn();
      const onDiscard = jest.fn();
      setStoppedTimer(seconds);
      const { result } = renderHook(() =>
        useSaveTimerSession({ videoId: null, onSaved, onDiscard }),
      );
      return { result, onSaved, onDiscard };
    }

    async function pressButton(text: string) {
      const buttons = alertSpy.mock.calls[0][2] as AlertButton[];
      await act(async () => {
        buttons.find((b) => b.text === text)!.onPress!();
      });
    }

    it("3時間に1秒足りない（10799秒）なら確認せずそのまま記録する", async () => {
      mockSaveSession.mockResolvedValue(undefined);
      const { result, onSaved } = renderLong(10799);

      await act(async () => {
        await result.current.saveTimerSession();
      });

      expect(alertSpy).not.toHaveBeenCalledWith(expect.any(String), LONG_CONFIRM, expect.anything());
      expect(mockSaveSession).toHaveBeenCalledTimes(1);
      expect(mockSaveSession.mock.calls[0][0]).toMatchObject({ duration: 10799 });
      expect(onSaved).toHaveBeenCalledTimes(1);
    });

    it.each([10800, 43200])("%i秒では保存せず確認を出し、選択肢は「キャンセル／記録しない／記録する」", async (seconds) => {
      const { result } = renderLong(seconds);

      await act(async () => {
        await result.current.saveTimerSession();
      });

      expect(mockSaveSession).not.toHaveBeenCalled();
      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(alertSpy.mock.calls[0][1]).toBe(LONG_CONFIRM);
      const buttons = alertSpy.mock.calls[0][2] as AlertButton[];
      expect(buttons.map((b) => b.text)).toEqual(["キャンセル", "記録しない", "記録する"]);
    });

    it("「記録しない」ではタイマーを0に戻し、記録は保存しない", async () => {
      const { result, onSaved, onDiscard } = renderLong(10800);

      await act(async () => {
        await result.current.saveTimerSession();
      });
      await pressButton("記録しない");

      expect(onDiscard).toHaveBeenCalledTimes(1);
      expect(onSaved).not.toHaveBeenCalled();
      expect(mockSaveSession).not.toHaveBeenCalled();
    });

    it("「キャンセル」では記録もリセットもせず、もう一度押せる", async () => {
      const { result, onSaved, onDiscard } = renderLong(10800);

      await act(async () => {
        await result.current.saveTimerSession();
      });
      await pressButton("キャンセル");
      await act(async () => {
        await result.current.saveTimerSession();
      });

      expect(onDiscard).not.toHaveBeenCalled();
      expect(onSaved).not.toHaveBeenCalled();
      expect(mockSaveSession).not.toHaveBeenCalled();
      expect(alertSpy).toHaveBeenCalledTimes(2);
    });

    it("「記録する」では計測した秒数のまま1件保存する", async () => {
      mockSaveSession.mockResolvedValue(undefined);
      const { result, onSaved, onDiscard } = renderLong(10800);

      await act(async () => {
        await result.current.saveTimerSession();
        await result.current.saveTimerSession();
      });
      await pressButton("記録する");

      expect(mockSaveSession).toHaveBeenCalledTimes(1);
      expect(mockSaveSession.mock.calls[0][0]).toMatchObject({ duration: 10800 });
      expect(onSaved).toHaveBeenCalledTimes(1);
      expect(onDiscard).not.toHaveBeenCalled();
    });
  });

  it("保存に失敗しても例外を外へ出さず、ボタンは押せる状態に戻る", async () => {
    mockSaveSession.mockRejectedValue(new Error("disk full"));
    const onSaved = jest.fn();
    setStoppedTimer(900);
    const { result } = renderHook(() =>
      useSaveTimerSession({ videoId: null, onSaved, onDiscard: jest.fn() }),
    );

    await act(async () => {
      await expect(result.current.saveTimerSession()).resolves.toBeUndefined();
    });

    expect(onSaved).not.toHaveBeenCalled();
    expect(result.current.isSaving).toBe(false);
  });

  describe("計測中・一時停止をはさんだときの秒数", () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-03-10T08:00:00Z").getTime() });
      mockSaveSession.mockResolvedValue(undefined);
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    function passTime(ms: number) {
      jest.setSystemTime(Date.now() + ms);
    }

    it("描き直しが無くても、押した時点までの秒数で記録する", async () => {
      usePracticeStore.getState().startPracticeTimer();
      const { result } = renderHook(() =>
        useSaveTimerSession({ videoId: null, onSaved: jest.fn(), onDiscard: jest.fn() }),
      );
      passTime(40_900);

      await act(async () => {
        await result.current.saveTimerSession();
      });

      expect(mockSaveSession.mock.calls[0][0]).toMatchObject({ duration: 40 });
    });

    it("確認に答えるまで時間がたっても、「記録」を押した時点の秒数で記録する", async () => {
      usePracticeStore.getState().startPracticeTimer();
      const { result } = renderHook(() =>
        useSaveTimerSession({ videoId: null, onSaved: jest.fn(), onDiscard: jest.fn() }),
      );
      passTime(10_000);
      await act(async () => {
        await result.current.saveTimerSession();
      });

      passTime(60_000);
      await act(async () => {
        (alertSpy.mock.calls[0][2] as AlertButton[]).find((b) => b.text === "記録する")!.onPress!();
      });

      expect(mockSaveSession.mock.calls[0][0]).toMatchObject({ duration: 10 });
    });

    it("何度一時停止しても、記録する秒数は計測していた区間の合計で、30秒未満と3時間以上だけ確認する", async () => {
      const segmentArb = fc.record({
        runMs: fc.oneof(fc.integer({ min: 1, max: 20_000 }), fc.integer({ min: 1, max: 4 * 60 * 60 * 1000 })),
        pauseMs: fc.integer({ min: 0, max: 60 * 60 * 1000 }),
      });
      await fc.assert(
        fc.asyncProperty(
          fc.array(segmentArb, { minLength: 1, maxLength: 5 }),
          fc.boolean(),
          async (segments, pressWhileRunning) => {
            usePracticeStore.setState(initialState, true);
            mockSaveSession.mockClear();
            alertSpy.mockClear();
            const { result, unmount } = renderHook(() =>
              useSaveTimerSession({ videoId: null, onSaved: jest.fn(), onDiscard: jest.fn() }),
            );
            act(() => {
              segments.forEach(({ runMs, pauseMs }, index) => {
                usePracticeStore.getState().startPracticeTimer();
                passTime(runMs);
                if (pressWhileRunning && index === segments.length - 1) return;
                usePracticeStore.getState().stopPracticeTimer();
                passTime(pauseMs);
              });
            });
            const expected = Math.floor(segments.reduce((sum, { runMs }) => sum + runMs, 0) / 1000);

            await act(async () => {
              await result.current.saveTimerSession();
            });
            const confirm = alertSpy.mock.calls.find(([title]) => title === "確認");
            expect(confirm !== undefined).toBe(expected > 0 && (expected < 30 || expected >= LONG_SESSION_SECONDS));
            if (confirm) {
              await act(async () => {
                (confirm[2] as AlertButton[]).find((b) => b.text === "記録する")!.onPress!();
              });
            }

            expect(mockSaveSession.mock.calls.map(([session]) => session.duration)).toEqual(
              expected > 0 ? [expected] : [],
            );
            unmount();
          },
        ),
      );
    });
  });
});

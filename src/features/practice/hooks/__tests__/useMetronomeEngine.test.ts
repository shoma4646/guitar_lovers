import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import * as Haptics from "expo-haptics";
import { AudioContext } from "react-native-audio-api";
import { scheduleClick } from "@/features/practice/lib/metronomeClick";
import { usePracticeStore } from "@/stores/practice";
import { useMetronomeBeatStore } from "@/stores/metronomeBeat";
import { useMetronomeEngine } from "../useMetronomeEngine";

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: "light" },
}));
/** 鳴っている間だけ時刻が進むAudioContextの偽物 */
function mockCreateContext() {
  let elapsedMs = 0;
  let runningSince: number | null = null;
  return {
    get currentTime() {
      return (elapsedMs + (runningSince === null ? 0 : Date.now() - runningSince)) / 1000;
    },
    resume: jest.fn(async () => {
      runningSince ??= Date.now();
    }),
    suspend: jest.fn(async () => {
      if (runningSince !== null) elapsedMs += Date.now() - runningSince;
      runningSince = null;
    }),
    close: jest.fn(async () => {}),
  };
}
jest.mock("react-native-audio-api", () => ({
  AudioManager: { setAudioSessionOptions: jest.fn() },
  AudioContext: jest.fn().mockImplementation(() => mockCreateContext()),
}));
jest.mock("@/features/practice/lib/metronomeClick", () => ({
  scheduleClick: jest.fn((_ctx: unknown, time: number) => ({ endTime: time + 0.03, cancel: jest.fn() })),
}));
let mockFocusCleanups: (() => void)[] = [];
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useFocusEffect: (effect: () => void | (() => void)) =>
      useEffect(() => {
        const cleanup = effect();
        if (cleanup) mockFocusCleanups.push(cleanup);
        return cleanup;
      }, [effect]),
  };
});

let appStateListeners: Set<(state: AppStateStatus) => void>;

beforeEach(() => {
  jest.useFakeTimers({ now: 0 });
  mockFocusCleanups = [];
  appStateListeners = new Set();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    const typed = listener as (state: AppStateStatus) => void;
    appStateListeners.add(typed);
    return { remove: () => appStateListeners.delete(typed) } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
  (Haptics.impactAsync as jest.Mock).mockReset().mockImplementation(async () => {});
  (scheduleClick as jest.Mock).mockClear();
  (AudioContext as unknown as jest.Mock).mockClear();
  useMetronomeBeatStore.setState({ activeBeat: 0 });
  act(() => {
    usePracticeStore.getState().setMetronomeBpm(120);
    usePracticeStore.getState().setMetronomeBeatsPerBar(4);
    usePracticeStore.getState().setMetronomeEnabled(false);
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function setEnabled(enabled: boolean) {
  await act(async () => usePracticeStore.getState().setMetronomeEnabled(enabled));
}

function audioContexts(): ReturnType<typeof mockCreateContext>[] {
  return (AudioContext as unknown as jest.Mock).mock.results.map((r) => r.value);
}

describe("useMetronomeEngine", () => {
  it("拍が進んでもフックを呼んだコンポーネントは描き直されず、拍のストアと触覚フィードバックだけが毎拍動く", async () => {
    let renders = 0;
    renderHook(() => {
      renders += 1;
      return useMetronomeEngine();
    });
    await setEnabled(true);
    const rendersAfterEnable = renders;

    const seenBeats: number[] = [];
    const unsubscribe = useMetronomeBeatStore.subscribe((s) => seenBeats.push(s.activeBeat));
    act(() => {
      jest.advanceTimersByTime(2_000);
    });
    unsubscribe();

    expect(renders).toBe(rendersAfterEnable);
    // 120BPMで2秒 = 4拍（最初の拍は開始から0.05秒後）
    expect(seenBeats).toEqual([0, 1, 2, 3]);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(4);
  });

  it("OFFにすると拍の表示は先頭に戻る", async () => {
    renderHook(() => useMetronomeEngine());
    await setEnabled(true);
    act(() => {
      jest.advanceTimersByTime(1_200);
    });
    expect(useMetronomeBeatStore.getState().activeBeat).toBe(2);

    await setEnabled(false);
    expect(useMetronomeBeatStore.getState().activeBeat).toBe(0);
  });

  it("鳴っている間に拍子を変えると、次の拍を小節の先頭として、その拍数で数え直す", async () => {
    renderHook(() => useMetronomeEngine());
    await setEnabled(true);
    act(() => {
      jest.advanceTimersByTime(600);
    });
    act(() => usePracticeStore.getState().setMetronomeBeatsPerBar(3));
    (scheduleClick as jest.Mock).mockClear();
    act(() => {
      jest.advanceTimersByTime(3_000);
    });

    const accents = (scheduleClick as jest.Mock).mock.calls.map(([, , isAccent]) => isAccent);
    expect(accents).toEqual([true, false, false, true, false, false]);
  });

  it("鳴っている間にBPMを変えると、次の拍から新しい間隔で鳴る", async () => {
    renderHook(() => useMetronomeEngine());
    await setEnabled(true);
    act(() => {
      jest.advanceTimersByTime(1_000);
    });
    const beatsBefore = scheduledBeatTimes().length;

    act(() => usePracticeStore.getState().setMetronomeBpm(60));
    act(() => {
      jest.advanceTimersByTime(4_000);
    });

    // 変更前に先読みで予約済みの拍があるため、それ以降の間隔を見る
    const intervals = beatIntervals(scheduledBeatTimes().slice(beatsBefore));
    expect(intervals.length).toBeGreaterThanOrEqual(3);
    intervals.forEach((interval) => expect(interval).toBeCloseTo(1, 5));
  });

  it("鳴っている間にBPMを変えると、触覚フィードバックも新しい間隔で届く", async () => {
    const hapticTimes: number[] = [];
    (Haptics.impactAsync as jest.Mock).mockImplementation(async () => {
      hapticTimes.push(Date.now());
    });
    renderHook(() => useMetronomeEngine());
    await setEnabled(true);
    act(() => {
      jest.advanceTimersByTime(1_000);
    });
    act(() => usePracticeStore.getState().setMetronomeBpm(60));
    hapticTimes.length = 0;
    act(() => {
      jest.advanceTimersByTime(4_000);
    });

    const intervals = beatIntervals(hapticTimes.slice(1));
    expect(intervals.length).toBeGreaterThanOrEqual(2);
    intervals.forEach((interval) => expect(interval).toBeGreaterThanOrEqual(990));
  });

  it("クリック音は呼び出した時点ではなく、拍の時刻（開始0.05秒後から0.5秒ごと）に予約する", async () => {
    renderHook(() => useMetronomeEngine());
    await setEnabled(true);
    act(() => {
      jest.advanceTimersByTime(1_400);
    });

    const times = scheduledBeatTimes();
    expect(times).toHaveLength(4);
    [0.05, 0.55, 1.05, 1.55].forEach((expected, i) => expect(times[i]).toBeCloseTo(expected, 5));
  });

  it("小節の頭（4拍に1回）だけを強拍として予約する", async () => {
    renderHook(() => useMetronomeEngine());
    await setEnabled(true);
    act(() => {
      jest.advanceTimersByTime(4_000);
    });

    const accents = (scheduleClick as jest.Mock).mock.calls.map(([, , isAccent]) => isAccent);
    expect(accents.length).toBeGreaterThanOrEqual(8);
    expect(accents.slice(0, 8)).toEqual([true, false, false, false, true, false, false, false]);
  });

  it("ON/OFFを10回繰り返しても音声エンジンは1つだけ作り、OFFでは閉じずに一時停止する", async () => {
    renderHook(() => useMetronomeEngine());
    for (let i = 0; i < 10; i++) {
      await setEnabled(true);
      await setEnabled(false);
    }

    expect(AudioContext).toHaveBeenCalledTimes(1);
    const [ctx] = audioContexts();
    expect(ctx.resume).toHaveBeenCalledTimes(10);
    expect(ctx.suspend).toHaveBeenCalledTimes(10);
    expect(ctx.close).not.toHaveBeenCalled();
  });

  it("音声エンジンの再開が終わるまで拍を予約せず、終わってから0.05秒後に最初の拍を予約する", async () => {
    let finishResume!: () => void;
    const ctx = mockCreateContext();
    const resume = ctx.resume.getMockImplementation()!;
    ctx.resume.mockImplementation(async () => {
      await new Promise<void>((resolve) => {
        finishResume = resolve;
      });
      await resume();
    });
    (AudioContext as unknown as jest.Mock).mockImplementationOnce(() => ctx);
    renderHook(() => useMetronomeEngine());
    await setEnabled(true);
    act(() => {
      jest.advanceTimersByTime(1_000);
    });
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(scheduleClick).not.toHaveBeenCalled();

    await act(async () => finishResume());
    act(() => {
      jest.advanceTimersByTime(100);
    });

    expect(scheduledBeatTimes()[0]).toBeCloseTo(0.05, 5);
  });

  it("再開が終わる前にOFFにしたら、再開が終わっても鳴らさない", async () => {
    renderHook(() => useMetronomeEngine());
    await act(async () => {
      usePracticeStore.getState().setMetronomeEnabled(true);
    });
    await setEnabled(false);
    (scheduleClick as jest.Mock).mockClear();

    let finishResume!: () => void;
    const [ctx] = audioContexts();
    ctx.resume.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishResume = resolve;
        }),
    );
    await setEnabled(true);
    await setEnabled(false);
    await act(async () => finishResume());
    act(() => {
      jest.advanceTimersByTime(1_000);
    });

    expect(scheduleClick).not.toHaveBeenCalled();
    expect(ctx.suspend).toHaveBeenCalledTimes(2);
  });

  it("OFFからONに戻すと、その時点から0.05秒後を小節の頭として鳴らし直す", async () => {
    renderHook(() => useMetronomeEngine());
    await setEnabled(true);
    act(() => {
      jest.advanceTimersByTime(1_200);
    });
    await setEnabled(false);
    act(() => {
      jest.advanceTimersByTime(3_000);
    });
    (scheduleClick as jest.Mock).mockClear();

    await setEnabled(true);
    const resumedAt = audioContexts()[0].currentTime;
    act(() => {
      jest.advanceTimersByTime(2_000);
    });

    const times = scheduledBeatTimes();
    [0.05, 0.55, 1.05, 1.55].forEach((delay, i) => expect(times[i]).toBeCloseTo(resumedAt + delay, 5));
    const accents = (scheduleClick as jest.Mock).mock.calls.map(([, , isAccent]) => isAccent);
    expect(accents.slice(0, 4)).toEqual([true, false, false, false]);
  });

  it("OFFにすると、まだ鳴り終わっていない予約済みのクリックを取り消す", async () => {
    renderHook(() => useMetronomeEngine());
    await setEnabled(true);
    // 先読みで次の拍（0.55秒）を予約した直後にOFFにする
    act(() => {
      jest.advanceTimersByTime(400);
    });
    const clicks = (scheduleClick as jest.Mock).mock.results.map((r) => r.value);
    expect(clicks).toHaveLength(2);

    await setEnabled(false);

    expect(clicks[0].cancel).not.toHaveBeenCalled();
    expect(clicks[1].cancel).toHaveBeenCalledTimes(1);
  });

  it("画面のフォーカスが外れると、音声エンジンを1回だけ閉じる", async () => {
    renderHook(() => useMetronomeEngine());
    await setEnabled(true);

    await act(async () => mockFocusCleanups.forEach((cleanup) => cleanup()));

    const [ctx] = audioContexts();
    expect(ctx.close).toHaveBeenCalledTimes(1);
    expect(ctx.suspend).not.toHaveBeenCalled();
  });

  it.each([true, false])("アンマウントすると、音声エンジンを1回だけ閉じる（ONのまま: %s）", async (leaveEnabled) => {
    const { unmount } = renderHook(() => useMetronomeEngine());
    await setEnabled(true);
    await setEnabled(leaveEnabled);

    unmount();

    expect(audioContexts()[0].close).toHaveBeenCalledTimes(1);
    expect(appStateListeners.size).toBe(0);
  });

  describe("アプリが裏に回ったとき", () => {
    async function changeAppState(state: AppStateStatus) {
      await act(async () => appStateListeners.forEach((listener) => listener(state)));
    }

    it("音声エンジンを閉じて拍を止め、前面に戻るとONのままなら新しいエンジンで小節の頭から鳴らす", async () => {
      renderHook(() => useMetronomeEngine());
      await setEnabled(true);
      act(() => {
        jest.advanceTimersByTime(1_200);
      });

      await changeAppState("background");
      (scheduleClick as jest.Mock).mockClear();
      act(() => {
        jest.advanceTimersByTime(1_000);
      });
      expect(audioContexts()[0].close).toHaveBeenCalledTimes(1);
      expect(scheduleClick).not.toHaveBeenCalled();
      expect(usePracticeStore.getState().metronomeEnabled).toBe(true);

      await changeAppState("active");
      act(() => {
        jest.advanceTimersByTime(100);
      });
      expect(AudioContext).toHaveBeenCalledTimes(2);
      expect((scheduleClick as jest.Mock).mock.calls[0][0]).toBe(audioContexts()[1]);
      expect((scheduleClick as jest.Mock).mock.calls[0][2]).toBe(true);
    });

    it("OFFで一時停止中のエンジンも閉じ、前面に戻っても鳴らさない", async () => {
      renderHook(() => useMetronomeEngine());
      await setEnabled(true);
      await setEnabled(false);

      await changeAppState("background");
      await changeAppState("active");

      expect(audioContexts()[0].close).toHaveBeenCalledTimes(1);
      expect(AudioContext).toHaveBeenCalledTimes(1);
    });

    it("コントロールセンターなど画面が見えている間（inactive）は鳴らし続ける", async () => {
      renderHook(() => useMetronomeEngine());
      await setEnabled(true);

      await changeAppState("inactive");
      await changeAppState("active");

      expect(AudioContext).toHaveBeenCalledTimes(1);
      expect(audioContexts()[0].close).not.toHaveBeenCalled();
    });
  });

  it("音声エンジンを再開できなければOFFに戻し、次のONでは作り直して鳴らす", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const broken = mockCreateContext();
    broken.resume.mockRejectedValue(new Error("Failed to resume audio context."));
    (AudioContext as unknown as jest.Mock).mockImplementationOnce(() => broken);
    renderHook(() => useMetronomeEngine());

    await setEnabled(true);
    expect(usePracticeStore.getState().metronomeEnabled).toBe(false);
    expect(broken.close).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);

    await setEnabled(true);
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(AudioContext).toHaveBeenCalledTimes(2);
    expect(scheduleClick).toHaveBeenCalledTimes(1);
  });

  describe("止めている間に出力先が変わり、使い回した音声エンジンを再開できないとき", () => {
    const RESUME_ERROR = new Error("Failed to resume audio context.");

    beforeEach(() => {
      (AudioContext as unknown as jest.Mock).mockReset().mockImplementation(() => mockCreateContext());
    });

    /** ON→OFFで1つ目のエンジンを一時停止にし、次の再開を1回だけ失敗させる */
    async function pauseThenBreakFirstContext() {
      renderHook(() => useMetronomeEngine());
      await setEnabled(true);
      await setEnabled(false);
      const [first] = audioContexts();
      first.resume.mockRejectedValueOnce(RESUME_ERROR);
      (scheduleClick as jest.Mock).mockClear();
      return first;
    }

    /** 次に作るエンジンの再開を、戻り値の関数を呼ぶまで終わらせない */
    function holdNextContextResume(): () => Promise<void> {
      let finishResume!: () => void;
      const ctx = mockCreateContext();
      const resume = ctx.resume.getMockImplementation()!;
      ctx.resume.mockImplementation(async () => {
        await new Promise<void>((resolve) => {
          finishResume = resolve;
        });
        await resume();
      });
      (AudioContext as unknown as jest.Mock).mockImplementationOnce(() => ctx);
      return async () => act(async () => finishResume());
    }

    function unclosedContexts() {
      return audioContexts().filter((ctx) => ctx.close.mock.calls.length === 0);
    }

    it("古いエンジンを1回だけ閉じて作り直し、ONのまま新しいエンジンで鳴らす", async () => {
      const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
      const first = await pauseThenBreakFirstContext();

      await setEnabled(true);
      act(() => {
        jest.advanceTimersByTime(1_000);
      });

      expect(usePracticeStore.getState().metronomeEnabled).toBe(true);
      expect(AudioContext).toHaveBeenCalledTimes(2);
      expect(first.close).toHaveBeenCalledTimes(1);
      const [, second] = audioContexts();
      expect(scheduleClick).toHaveBeenCalled();
      expect((scheduleClick as jest.Mock).mock.calls.every(([ctx]) => ctx === second)).toBe(true);
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });

    it("作り直したエンジンも再開できなければOFFに戻し、それ以上作らない", async () => {
      jest.spyOn(console, "warn").mockImplementation(() => {});
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      await pauseThenBreakFirstContext();
      const broken = mockCreateContext();
      broken.resume.mockRejectedValue(RESUME_ERROR);
      (AudioContext as unknown as jest.Mock).mockImplementationOnce(() => broken);

      await setEnabled(true);
      act(() => {
        jest.advanceTimersByTime(1_000);
      });

      expect(usePracticeStore.getState().metronomeEnabled).toBe(false);
      expect(AudioContext).toHaveBeenCalledTimes(2);
      expect(broken.close).toHaveBeenCalledTimes(1);
      expect(unclosedContexts()).toEqual([]);
      expect(scheduleClick).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);
    });

    it("作り直したエンジンの再開中にOFFにしたら鳴らさず、使い回すエンジンは新しい1つだけ残す", async () => {
      jest.spyOn(console, "warn").mockImplementation(() => {});
      await pauseThenBreakFirstContext();
      const finishResume = holdNextContextResume();
      await setEnabled(true);

      await setEnabled(false);
      await finishResume();
      act(() => {
        jest.advanceTimersByTime(1_000);
      });

      expect(scheduleClick).not.toHaveBeenCalled();
      expect(AudioContext).toHaveBeenCalledTimes(2);
      expect(unclosedContexts()).toEqual([audioContexts()[1]]);
    });

    it.each([
      ["画面のフォーカスが外れた", async () => act(async () => mockFocusCleanups.forEach((cleanup) => cleanup()))],
      [
        "アプリが裏に回った",
        async () => act(async () => appStateListeners.forEach((listener) => listener("background"))),
      ],
    ])("作り直したエンジンの再開中に%sら鳴らさず、閉じていないエンジンを残さない", async (_label, leave) => {
      jest.spyOn(console, "warn").mockImplementation(() => {});
      await pauseThenBreakFirstContext();
      const finishResume = holdNextContextResume();
      await setEnabled(true);

      await leave();
      await finishResume();
      act(() => {
        jest.advanceTimersByTime(1_000);
      });

      expect(scheduleClick).not.toHaveBeenCalled();
      expect(AudioContext).toHaveBeenCalledTimes(2);
      expect(unclosedContexts()).toEqual([]);
    });

    it("1つ目のエンジンが失敗した直後に裏へ回っていたら、作り直さない", async () => {
      await pauseThenBreakFirstContext();
      let rejectResume!: (e: Error) => void;
      const [first] = audioContexts();
      first.resume.mockReset().mockImplementation(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectResume = reject;
          }),
      );
      await setEnabled(true);
      await act(async () => {
        for (let i = 0; i < 10; i += 1) await Promise.resolve();
      });
      expect(first.resume).toHaveBeenCalled();

      act(() => appStateListeners.forEach((listener) => listener("background")));
      await act(async () => rejectResume(RESUME_ERROR));
      act(() => {
        jest.advanceTimersByTime(1_000);
      });

      expect(AudioContext).toHaveBeenCalledTimes(1);
      expect(unclosedContexts()).toEqual([]);
      expect(scheduleClick).not.toHaveBeenCalled();
    });
  });

  it("OFFにした後は、予約済みだった拍の振動・拍表示が届かない", async () => {
    renderHook(() => useMetronomeEngine());
    await setEnabled(true);
    // 先読みで次の拍（0.55秒）を予約した直後にOFFにする
    act(() => {
      jest.advanceTimersByTime(400);
    });
    const scheduledCount = (scheduleClick as jest.Mock).mock.calls.length;
    const hapticCount = (Haptics.impactAsync as jest.Mock).mock.calls.length;
    expect(scheduledCount).toBeGreaterThan(hapticCount);

    await setEnabled(false);
    const seenBeats: number[] = [];
    const unsubscribe = useMetronomeBeatStore.subscribe((s) => seenBeats.push(s.activeBeat));
    act(() => {
      jest.advanceTimersByTime(1_000);
    });
    unsubscribe();

    expect(Haptics.impactAsync).toHaveBeenCalledTimes(hapticCount);
    expect(seenBeats).toEqual([]);
    expect(scheduleClick).toHaveBeenCalledTimes(scheduledCount);
  });
});

function scheduledBeatTimes(): number[] {
  return (scheduleClick as jest.Mock).mock.calls.map(([, time]) => time);
}

function beatIntervals(times: number[]): number[] {
  return times.slice(1).map((time, i) => time - times[i]);
}

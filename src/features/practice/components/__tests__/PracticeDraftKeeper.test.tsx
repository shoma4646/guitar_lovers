import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";
import { STORAGE_KEYS, getPracticeDraft } from "@/shared/services/storage";
import { practiceTimerSeconds, usePracticeStore } from "@/stores/practice";
import type { PracticePhrase } from "@/shared/types/models";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";
import { LONG_SESSION_SECONDS } from "@/shared/constants/practiceSession";
import { PracticeDraftKeeper } from "../PracticeDraftKeeper";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

const KEY = STORAGE_KEYS.PRACTICE_DRAFT;
const PHRASE: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "フレーズの動画",
  name: "イントロ",
  startSec: 10.1,
  endSec: 20.3,
  initialBpm: 80,
  targetBpm: 120,
  playbackRate: 0.75,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};
const OTHER_VIDEO = "zyx987wvu65";

const initialState = usePracticeStore.getState();
const store = () => usePracticeStore.getState();

async function settle() {
  await act(async () => {
    for (let i = 0; i < 100; i += 1) await Promise.resolve();
  });
}

/** 練習中の状態を作って端末へ保存させ、アプリが終了した直後（メモリは初期値・端末には保存済み）にする */
async function practiceThenKill(practice: () => void) {
  const { unmount } = render(<PracticeDraftKeeper />);
  await settle();
  act(practice);
  await settle();
  unmount();
  usePracticeStore.setState(initialState, true);
}

async function launch() {
  const view = render(<PracticeDraftKeeper />);
  await settle();
  return view;
}

function practiceFully() {
  store().startPhrasePractice(PHRASE, todayGoalBpm(85));
  store().markPlayerReady(180);
  store().incrementCompletedReps();
  store().incrementCompletedReps();
  store().setMetronomeBpm(92);
  store().setMetronomeEnabled(true);
  store().setPlaybackRate(1.25);
  store().setABLoop({ pointB: 18.2, enabled: false });
  store().addBookmark({ id: "b1", time: 83, label: "サビ", createdAt: "2026-09-01T00:00:00.000Z" });
  store().beginResultEntry("attempt-1");
  store().startPracticeTimer();
}

function setNow(date: Date) {
  jest.setSystemTime(date);
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 8, 20, 12, 0) });
  usePracticeStore.setState(initialState, true);
  await AsyncStorage.clear();
  (AsyncStorage.setItem as jest.Mock).mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("終了した後の起動で練習の続きを戻す", () => {
  it("動画・区間・ブックマーク・回数・タイマー・再生速度が同じ値に戻り、プレイヤーの状態は初期値になる", async () => {
    let before = store();
    await practiceThenKill(() => {
      store().startPracticeTimer();
      jest.advanceTimersByTime(5000);
      store().stopPracticeTimer();
      practiceFully();
      before = store();
    });
    jest.advanceTimersByTime(60_000);

    await launch();

    const after = store();
    const kept = (s: typeof after) => ({
      loadedVideoId: s.loadedVideoId,
      videoTitle: s.videoTitle,
      abLoop: s.abLoop,
      bookmarks: s.bookmarks,
      activePhrasePractice: { ...s.activePhrasePractice, startedAt: undefined },
      elapsedMs: s.elapsedMs,
      practiceStartTime: s.practiceStartTime,
      playbackRate: s.playbackRate,
    });
    expect(before.activePhrasePractice?.completedReps).toBe(2);
    expect(before.elapsedMs).toBe(5000);
    expect(kept(after)).toEqual(kept(before));
    // 終了していた1分は、フレーズの練習時間に数えない
    expect((after.activePhrasePractice?.startedAt ?? 0) - (before.activePhrasePractice?.startedAt ?? 0)).toBe(60_000);
    expect(after.playerReady).toBe(false);
    expect(after.duration).toBeNull();
    expect(after.metronomeEnabled).toBe(false);
    expect(after.videoInitialRate).toBe(1.25);
    expect(after.videoStartSeconds).toBe(10.1);
    expect(after.restoredNoticePending).toBe(true);
  });

  it("最後の操作の後も練習してから裏に回って終了したら、その間も練習時間に数える", async () => {
    const addListener = jest.spyOn(AppState, "addEventListener");
    const { unmount } = render(<PracticeDraftKeeper />);
    await settle();
    act(() => practiceFully());
    await settle();
    const startedAt = store().activePhrasePractice?.startedAt;
    jest.advanceTimersByTime(5 * 60_000);
    act(() => addListener.mock.calls.forEach(([, listener]) => listener("background")));
    await settle();
    unmount();
    usePracticeStore.setState(initialState, true);
    jest.advanceTimersByTime(60 * 60_000);

    await launch();

    expect(store().activePhrasePractice?.startedAt).toBe((startedAt ?? 0) + 60 * 60_000);
  });

  it("記録されるBPMが既定値に化けないようメトロノームのBPMと、重複記録を防ぐ記録IDも戻す", async () => {
    await practiceThenKill(practiceFully);

    await launch();

    expect(store().metronomeBpm).toBe(92);
    expect(store().beginResultEntry("attempt-2")).toBe("attempt-1");
  });

  it("動画を開かずに計測していたタイマーだけでも戻す", async () => {
    await practiceThenKill(() => store().startPracticeTimer());
    const startedAt = Date.now();
    jest.advanceTimersByTime(90_000);

    await launch();

    expect(store().loadedVideoId).toBeNull();
    expect(store().practiceStartTime).toBe(startedAt);
    expect(practiceTimerSeconds(store(), Date.now())).toBe(90);
  });

  it("停止中のタイマーだけでも、計測済みの秒数を戻す", async () => {
    await practiceThenKill(() => {
      store().startPracticeTimer();
      jest.advanceTimersByTime(25 * 60_000);
      store().stopPracticeTimer();
    });
    jest.advanceTimersByTime(60_000);

    await launch();

    expect(store().practiceStartTime).toBeNull();
    expect(practiceTimerSeconds(store(), Date.now())).toBe(25 * 60);
  });

  it("停止してからリセットしたタイマーは、記録済みの秒数を戻さず0のまま", async () => {
    const { unmount } = render(<PracticeDraftKeeper />);
    await settle();
    act(() => {
      store().startPracticeTimer();
      jest.advanceTimersByTime(25 * 60_000);
      store().stopPracticeTimer();
    });
    await settle();
    act(() => store().resetPracticeTimer());
    await settle();
    unmount();
    usePracticeStore.setState(initialState, true);

    await launch();

    expect(store().practiceStartTime).toBeNull();
    expect(practiceTimerSeconds(store(), Date.now())).toBe(0);
    expect(store().restoredNoticePending).toBe(false);
  });

  it("計測中のまま3時間以上たっていても、終了していた間を含む長時間の確認の対象になる秒数で戻る", async () => {
    setNow(new Date(2026, 8, 20, 8, 0));
    await practiceThenKill(() => store().startPracticeTimer());
    setNow(new Date(2026, 8, 20, 11, 0));

    await launch();

    expect(practiceTimerSeconds(store(), Date.now())).toBe(LONG_SESSION_SECONDS);
  });

  it("サブタブをメニュー集にしていても、動画を戻したら練習タブを表示する", async () => {
    await practiceThenKill(practiceFully);
    store().setPracticeSubTab("presets");

    await launch();

    expect(store().practiceSubTab).toBe("practice");
  });

  it("戻すものが無ければ知らせない", async () => {
    await launch();

    expect(store()).toEqual({ ...initialState, isPracticeDraftSettled: true });
  });
});

describe("日付をまたいだ保存データ", () => {
  it.each([
    ["同じ日の終わり際", new Date(2026, 8, 20, 4, 0, 1), new Date(2026, 8, 21, 3, 59, 58), true],
    ["2分後でも翌日", new Date(2026, 8, 21, 3, 59), new Date(2026, 8, 21, 4, 1), false],
    ["1年後の同じ日付", new Date(2026, 8, 20, 12, 0), new Date(2027, 8, 20, 12, 0), false],
    ["欧州の夏時間が終わる25時間の日", new Date(2026, 9, 24, 4, 30), new Date(2026, 9, 25, 3, 30), true],
    ["米国の夏時間が始まる23時間の日の翌日", new Date(2026, 2, 7, 12, 0), new Date(2026, 2, 8, 4, 30), false],
  ])("%s", async (_label, savedAt, launchedAt, restored) => {
    setNow(savedAt);
    await practiceThenKill(practiceFully);
    setNow(launchedAt);

    await launch();

    expect(store().loadedVideoId).toBe(restored ? PHRASE.videoId : null);
    expect(store().practiceStartTime !== null).toBe(restored);
    expect(store().restoredNoticePending).toBe(restored);
    expect((await AsyncStorage.getItem(KEY)) !== null).toBe(restored);
  });
});

describe("練習を終えた後は保存済みの状態も消える", () => {
  beforeEach(async () => {
    render(<PracticeDraftKeeper />);
    await settle();
    act(() => {
      store().startPhrasePractice(PHRASE, todayGoalBpm(85));
      store().incrementCompletedReps();
    });
    await settle();
    expect(await AsyncStorage.getItem(KEY)).not.toBeNull();
  });

  it("動画を閉じた後", async () => {
    act(() => store().clearVideo());
    await settle();

    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it("結果を記録して終えた後", async () => {
    act(() => {
      store().setActivePhrasePractice(null);
      store().clearVideo();
    });
    await settle();

    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it("タイマーを計測中に動画を閉じたら、動画と回数は消えてタイマーだけが残る", async () => {
    act(() => store().startPracticeTimer());
    act(() => store().clearVideo());
    await settle();

    expect(await getPracticeDraft()).toMatchObject({ video: null, timer: { elapsedMs: 0 } });

    act(() => store().resetPracticeTimer());
    await settle();

    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it("結果を記録して同じ動画を開いたままなら、次の起動で回数は戻らない", async () => {
    act(() => store().setActivePhrasePractice(null));
    await settle();

    expect((await getPracticeDraft())?.video).toMatchObject({ activePractice: null, pendingAttemptId: null });
  });
});

describe("保存データの読み出しが終わる前の操作", () => {
  it("先に開いた動画は上書きせず、触っていないタイマーだけを戻す", async () => {
    await practiceThenKill(practiceFully);

    render(<PracticeDraftKeeper />);
    act(() => store().loadVideo(OTHER_VIDEO, "今開いた動画"));
    await settle();

    expect(store()).toMatchObject({
      loadedVideoId: OTHER_VIDEO,
      videoTitle: "今開いた動画",
      bookmarks: [],
      activePhrasePractice: null,
    });
    expect(store().practiceStartTime).not.toBeNull();
    expect((await getPracticeDraft())?.video?.id).toBe(OTHER_VIDEO);
  });

  it("先に始めたタイマーは上書きせず、動画と回数は戻す", async () => {
    await practiceThenKill(practiceFully);
    jest.advanceTimersByTime(60_000);

    render(<PracticeDraftKeeper />);
    act(() => store().startPracticeTimer());
    await settle();

    expect(store().practiceStartTime).toBe(Date.now());
    expect(store().activePhrasePractice?.completedReps).toBe(2);
  });

  it("前回と同じく両方とも先に始めていたら何も戻さず、知らせも出さない", async () => {
    await practiceThenKill(practiceFully);

    render(<PracticeDraftKeeper />);
    act(() => {
      store().loadVideo(OTHER_VIDEO, "今開いた動画");
      store().startPracticeTimer();
    });
    await settle();

    expect(store().restoredNoticePending).toBe(false);
  });
});

describe("壊れた保存データ", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  it.each([
    ["JSONとして読めない", "{"],
    ["形式が違う", JSON.stringify({ version: 1, video: "x" })],
    ["nullだけ", "null"],
  ])("%s場合は捨てて初期状態で起動し、次からは普段どおり保存する", async (_label, broken) => {
    await AsyncStorage.setItem(KEY, broken);

    await launch();

    expect(store()).toEqual({ ...initialState, isPracticeDraftSettled: true });
    const keys = await AsyncStorage.getAllKeys();
    expect(keys.filter((key) => key.startsWith(KEY))).toEqual([]);

    act(() => store().loadVideo(OTHER_VIDEO));
    await settle();
    expect((await getPracticeDraft())?.video?.id).toBe(OTHER_VIDEO);
  });

  it.each([
    ["別の版", (draft: Record<string, unknown>) => ({ ...draft, version: 999 })],
    [
      "選択肢に無い再生速度",
      (draft: Record<string, unknown>) => ({ ...draft, video: { ...(draft.video as object), playbackRate: 3 } }),
    ],
  ])("%sの保存データは戻さない", async (_label, breakDraft) => {
    await practiceThenKill(practiceFully);
    const saved = JSON.parse((await AsyncStorage.getItem(KEY))!);
    await AsyncStorage.setItem(KEY, JSON.stringify(breakDraft(saved)));

    await launch();

    expect(store()).toEqual({ ...initialState, isPracticeDraftSettled: true });
  });

  it("読み出し自体が失敗しても初期状態で起動する", async () => {
    await practiceThenKill(practiceFully);
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error("io"));

    await launch();

    expect(store()).toEqual({ ...initialState, isPracticeDraftSettled: true });
  });

  it("保存できない内容になったら、古い内容を次の起動で戻さないよう消す", async () => {
    await launch();
    act(practiceFully);
    await settle();

    act(() => store().loadVideo("not a video id"));
    await settle();

    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });
});

describe("書き込みの頻度", () => {
  const draftWrites = () =>
    (AsyncStorage.setItem as jest.Mock).mock.calls.filter(([key]: [string]) => key === KEY).length;

  it("タイマーの計測中やプレイヤーの状態変化だけでは書き込まない", async () => {
    await launch();
    act(() => {
      store().loadVideo(OTHER_VIDEO);
      store().startPracticeTimer();
    });
    await settle();
    const before = draftWrites();

    act(() => {
      jest.advanceTimersByTime(10 * 60_000);
      store().markPlayerReady(null);
      store().setDuration(180);
      store().setToolsSheetOpen(true);
    });
    await settle();

    expect(before).toBeGreaterThan(0);
    expect(draftWrites()).toBe(before);
  });

  it("書き込み中に重なった変更は1回にまとめ、最後の値を残す", async () => {
    await launch();
    act(() => store().loadVideo(OTHER_VIDEO));
    await settle();
    const before = draftWrites();

    act(() => {
      for (let bpm = 100; bpm <= 150; bpm += 1) store().setMetronomeBpm(bpm);
    });
    await settle();

    expect(draftWrites() - before).toBeLessThanOrEqual(2);
    expect((await getPracticeDraft())?.video?.metronomeBpm).toBe(150);
  });

  it("1回の書き込みが失敗しても、次の変更は保存する", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    await launch();
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error("disk full"));
    act(() => store().loadVideo(OTHER_VIDEO));
    await settle();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();

    act(() => store().setPlaybackRate(0.5));
    await settle();

    await waitFor(async () => expect((await getPracticeDraft())?.video?.playbackRate).toBe(0.5));
  });
});

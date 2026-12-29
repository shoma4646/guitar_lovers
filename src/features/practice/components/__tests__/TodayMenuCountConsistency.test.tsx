import { act, render, screen, within } from "@testing-library/react-native";
import { usePracticeStore } from "@/stores/practice";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { PracticeTab } from "../PracticeTab";
import { TodayPhraseRows } from "../TodayPhraseRows";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";

function phraseOf(id: string, overrides: Partial<PracticePhrase> = {}): PracticePhrase {
  return {
    id,
    videoId: "abc123def45",
    videoTitle: "テスト動画",
    name: `フレーズ${id}`,
    startSec: 10,
    endSec: 20,
    initialBpm: 80,
    targetBpm: 120,
    playbackRate: 1,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    ...overrides,
  };
}

let mockPhrases: PracticePhrase[] = [];
let mockAttempts: PhraseAttempt[] = [];

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => {} }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("@/features/practice/api/useSavePracticePhrase", () => ({
  useSavePracticePhrase: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/features/practice/api/useRecordPhraseResult", () => ({
  useRecordPhraseResult: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => ({ data: mockAttempts }),
}));
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: mockPhrases }),
}));
jest.mock("@/features/practice/api/usePracticeSettings", () => ({
  usePracticeSettings: () => ({ settings: { loopGapSec: 0, countsLoops: true }, updateSettings: jest.fn() }),
}));
jest.mock("@/features/practice/api/useVideoPresets", () => ({
  useVideoPresets: () => ({ data: [] }),
}));
jest.mock("@/features/reminder/hooks/useReminderPermissionPrompt", () => ({
  useReminderPermissionPrompt: () => jest.fn(),
}));
jest.mock("@/features/practice/hooks/usePhraseLongPressActions", () => ({
  usePhraseLongPressActions: () => jest.fn(),
}));
jest.mock("@/features/practice/hooks/useSaveTimerSession", () => ({
  useSaveTimerSession: () => ({ saveTimerSession: jest.fn(), isSaving: false }),
}));
jest.mock("@/features/practice/hooks/useCloseVideo", () => ({ useCloseVideo: () => jest.fn() }));
jest.mock("@/features/practice/hooks/usePausePlayerOnBlur", () => ({ usePausePlayerOnBlur: () => () => false }));
jest.mock("@/features/practice/hooks/useMetronomeSettings", () => ({
  useMetronomeSettings: () => ({ bpm: 85, enabled: false, activeBeat: -1, beatsPerBar: 4 }),
}));
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({ useKeepAwakeWhileFocused: () => {} }));
jest.mock("../VideoPlayerCard", () => ({ VideoPlayerCard: () => null }));
jest.mock("../PracticeControlPanel", () => ({ PracticeControlPanel: () => null }));
jest.mock("../PracticeSessionBar", () => ({ PracticeSessionBar: () => null }));
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));

const initialState = usePracticeStore.getState();

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
});

/** メニューシートの行数を、見出しごとに分けて数える */
function menuRowCounts(): { today: number; graduated: number; extra?: number } {
  const texts = within(screen.getByTestId("practice-menu-scroll"))
    .getAllByText(/^(フレーズ|卒業・フレーズ|卒業済み$|ほかのフレーズ$)/)
    .map((node) => [node.props.children].flat(3).filter((child) => typeof child === "string").join(""));
  const extraDivider = texts.indexOf("ほかのフレーズ");
  const divider = texts.indexOf("卒業済み");
  if (extraDivider >= 0) {
    const graduated = divider < 0 ? 0 : texts.length - divider - 1;
    return { today: extraDivider, graduated, extra: (divider < 0 ? texts.length : divider) - extraDivider - 1 };
  }
  return divider < 0
    ? { today: texts.length, graduated: 0 }
    : { today: divider, graduated: texts.length - divider - 1 };
}

/** 同じデータから3か所を描き、それぞれが示す本数を読む */
function readCounts(active: PracticePhrase) {
  const rows = render(<TodayPhraseRows onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onOpenAllPhrases={jest.fn()} />);
  const heading = within(screen.getByTestId("today-phrases-heading")).getByText(/本中/);
  const [total, completed] = heading.props.children.join("").match(/\d+/g).map(Number);
  rows.unmount();

  act(() => {
    usePracticeStore.getState().startPhrasePractice(active, todayGoalBpm(80));
    usePracticeStore.getState().setToolsSheetOpen(true);
  });
  render(<PracticeTab onOpenAddVideo={jest.fn()} />);
  const subtitle = screen.getByText(/^残り\d+本・今日の1本$/).props.children as string;
  return {
    total,
    completed,
    remaining: Number(subtitle.match(/残り(\d+)本/)?.[1]),
    menuRows: menuRowCounts(),
  };
}

describe("今日のメニューの本数は、一覧の見出し・練習中のヘッダー・メニューシートで同じ数え方になる", () => {
  const phrases = ["1", "2", "3"].map((id) => phraseOf(id));

  it("まだ1本も弾いていないとき", () => {
    mockPhrases = phrases;
    mockAttempts = [];

    expect(readCounts(phrases[0])).toEqual({ total: 3, completed: 0, remaining: 3, menuRows: { today: 3, graduated: 0 } });
  });

  it("1本完了した後", () => {
    mockPhrases = phrases;
    mockAttempts = [{ id: "a1", phraseId: "1", date: new Date().toISOString(), bpm: 80, result: "ok" }];

    expect(readCounts(phrases[1])).toEqual({ total: 3, completed: 1, remaining: 2, menuRows: { today: 3, graduated: 0 } });
  });

  it("前に卒業したフレーズが混ざっても、今日の本数には入れず別の見出しに分ける", () => {
    mockPhrases = [...phrases, phraseOf("4", { initialBpm: 120 })];
    mockAttempts = [];

    expect(readCounts(phrases[0])).toEqual({
      total: 3,
      completed: 0,
      remaining: 3,
      menuRows: { today: 3, graduated: 1 },
    });
  });

  it("今日の練習で卒業したフレーズは、完了として今日の本数に残る", () => {
    mockPhrases = phrases;
    mockAttempts = [{ id: "a1", phraseId: "1", date: new Date().toISOString(), bpm: 120, result: "ok" }];

    expect(readCounts(phrases[1])).toEqual({
      total: 3,
      completed: 1,
      remaining: 2,
      menuRows: { today: 3, graduated: 0 },
    });
  });
});

describe("フレーズを12本ためたとき", () => {
  const many = Array.from({ length: 12 }, (_, i) => phraseOf(String(i + 1), { updatedAt: new Date(2026, 8, i + 1).toISOString() }));

  it("今日の分は3本だけで、残りはメニューシートの「ほかのフレーズ」に出る", () => {
    mockPhrases = many;
    mockAttempts = [];
    expect(readCounts(many[0])).toEqual({
      total: 3,
      completed: 0,
      remaining: 3,
      menuRows: { today: 3, graduated: 0, extra: 9 },
    });
  });

  it.each([
    ["今日の分が残っているあいだ", 0, "残り3本・今日の分"],
    ["今日の分を終えたあと", 3, "今日の分は完了"],
  ])("今日の分の外のフレーズを%s練習すると、ヘッダーで今日の1本とは書かない", (_label, doneCount, subtitle) => {
    mockPhrases = many;
    mockAttempts = many.slice(0, doneCount).map((phrase) => ({
      id: `done-${phrase.id}`,
      phraseId: phrase.id,
      date: new Date().toISOString(),
      bpm: 80,
      result: "ok",
    }));
    act(() => usePracticeStore.getState().startPhrasePractice(many[5], todayGoalBpm(80)));
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    expect(screen.getByText(subtitle)).toBeTruthy();
  });
});

describe("今日の1本が無いとき", () => {
  it("全フレーズ卒業済みなら、一覧の見出しは出さず、練習中のヘッダーは残り0本にする", () => {
    const graduated = phraseOf("1", { initialBpm: 120 });
    mockPhrases = [graduated];
    mockAttempts = [];
    const rows = render(<TodayPhraseRows onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onOpenAllPhrases={jest.fn()} />);
    expect(screen.queryByTestId("today-phrases-heading")).toBeNull();
    rows.unmount();

    act(() => usePracticeStore.getState().startPhrasePractice(graduated, todayGoalBpm(120)));
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    expect(screen.getByText("残り0本・今日の1本")).toBeTruthy();
  });
});

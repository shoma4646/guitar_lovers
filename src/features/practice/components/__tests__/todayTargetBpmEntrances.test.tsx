import { fireEvent, render, screen } from "@testing-library/react-native";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { AllPhrasesSheet } from "../AllPhrasesSheet";
import { PracticeMenuSheet } from "../PracticeMenuSheet";
import { TodayPhraseRows } from "../TodayPhraseRows";
import { TodayPickCard } from "../TodayPickCard";
import { clearSharedTodayMenu } from "@/features/practice/hooks/useTodayMenu";

const mockPhrases: PracticePhrase[] = [];
const mockAttempts: PhraseAttempt[] = [];

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/features/progress/api/usePracticeSessions", () => ({
  usePracticeSessions: () => ({ data: [] }),
}));
jest.mock("@/features/reminder/api/useNextReminderPlan", () => ({
  useNextReminderPlan: () => ({ data: undefined }),
}));
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: mockPhrases, isLoading: false, refetch: jest.fn() }),
}));
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => ({ data: mockAttempts, isLoading: false, refetch: jest.fn() }),
}));
jest.mock("@/features/practice/hooks/usePhraseLongPressActions", () => ({
  usePhraseLongPressActions: () => jest.fn(),
}));

/** 到達BPM（前回）と今日の目標BPMが食い違う状態。前日に到達BPMの100で弾けたので、今日の目標は105になる */
const REACHED_BPM = 100;
const TODAY_TARGET_BPM = 105;
/** 最後に記録したときの再生速度。保存時の速度（0.5）とは違う */
const LAST_RATE = 0.75;

function phrase(id: string, name: string, overrides: Partial<PracticePhrase> = {}): PracticePhrase {
  return {
    id,
    videoId: "abc123def45",
    videoTitle: "テスト動画",
    name,
    startSec: 10,
    endSec: 20,
    initialBpm: REACHED_BPM,
    targetBpm: 160,
    playbackRate: 0.5,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    ...overrides,
  };
}

function okYesterday(phraseId: string): PhraseAttempt {
  return {
    id: `attempt-${phraseId}`,
    phraseId,
    date: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    bpm: REACHED_BPM,
    result: "ok",
    playbackRate: LAST_RATE,
  };
}

/** 配列を同じ参照のまま書き換えるため、部品をまたいで共有している今日のメニューも捨てて組み直させる */
function setPhrases(phrases: PracticePhrase[], attempts: PhraseAttempt[]) {
  mockPhrases.splice(0, mockPhrases.length, ...phrases);
  mockAttempts.splice(0, mockAttempts.length, ...attempts);
  clearSharedTodayMenu();
}

function phraseRow(name: string) {
  return screen.getByRole("button", { name: new RegExp(`^${name}、`) });
}

beforeEach(() => {
  const first = phrase("p1", "イントロ");
  const second = phrase("p2", "サビのリフ");
  setPhrases([first, second], [okYesterday(first.id), okYesterday(second.id)]);
});

it("今日の1本のカードと今日のフレーズの行に、最後に記録したときの再生速度を出す", () => {
  render(
    <TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />,
  );
  expect(screen.getByText(/・0\.75x$/)).toBeTruthy();
  screen.unmount();

  render(<TodayPhraseRows onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onOpenAllPhrases={jest.fn()} />);
  expect(screen.getByTestId("phrase-menu-row-rate")).toHaveTextContent("0.75x");
});

describe("練習タブの入口から始めるときのメトロノームのBPMと再生速度", () => {
  it("今日の1本の開始ボタンは、到達BPMではなく今日の目標BPMで始める", () => {
    const onStartPhrase = jest.fn();
    render(<TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={onStartPhrase} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />);

    fireEvent.press(screen.getByRole("button", { name: "この1本から始める" }));

    expect(onStartPhrase).toHaveBeenCalledTimes(1);
    expect(onStartPhrase).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }), TODAY_TARGET_BPM, LAST_RATE);
  });

  it("今日のフレーズの行は、到達BPMではなく今日の目標BPMで始める", () => {
    const onStartPhrase = jest.fn();
    render(<TodayPhraseRows onEditPhrase={jest.fn()} onStartPhrase={onStartPhrase} onOpenAllPhrases={jest.fn()} />);

    fireEvent.press(phraseRow("サビのリフ"));

    expect(onStartPhrase).toHaveBeenCalledTimes(1);
    expect(onStartPhrase).toHaveBeenCalledWith(expect.objectContaining({ id: "p2" }), TODAY_TARGET_BPM, LAST_RATE);
  });

  it("すべてのフレーズのシートの行は、到達BPMではなく今日の目標BPMで始める", () => {
    const onStartPhrase = jest.fn();
    render(<AllPhrasesSheet onEditPhrase={jest.fn()} visible onClose={jest.fn()} onStartPhrase={onStartPhrase} />);

    fireEvent.press(phraseRow("サビのリフ"));

    expect(onStartPhrase).toHaveBeenCalledTimes(1);
    expect(onStartPhrase).toHaveBeenCalledWith(expect.objectContaining({ id: "p2" }), TODAY_TARGET_BPM, LAST_RATE);
  });

  it("メニューと道具のシートの行は、到達BPMではなく今日の目標BPMで始める", () => {
    const onSelectPhrase = jest.fn();
    render(
      <PracticeMenuSheet
        onEditPhrase={jest.fn()}
        visible
        onClose={jest.fn()}
        activePhraseId={null}
        onSelectPhrase={onSelectPhrase}
        metronomeBpm={80}
        metronomeEnabled={false}
        metronomeBeatsPerBar={4}
        onChangeMetronomeBeatsPerBar={jest.fn()}
        onTapTempo={jest.fn()}
        onStepMetronomeBpm={jest.fn()}
        onToggleMetronome={jest.fn()}
        practiceSettings={{ loopGapSec: 0, countsLoops: true }}
        onChangePracticeSettings={jest.fn()}
        isTimerRunning={false}
        onToggleTimer={jest.fn()}
        onSaveSession={jest.fn()}
        isSavingSession={false}
        hasVideo={false}
        bookmarks={[]}
        videoDuration={0}
        onAddBookmark={jest.fn()}
        onRemoveBookmark={jest.fn()}
        onOpenAddVideo={jest.fn()}
        onCloseVideo={jest.fn()}
        onSeekBookmark={jest.fn()}
      />,
    );

    fireEvent.press(phraseRow("サビのリフ"));

    expect(onSelectPhrase).toHaveBeenCalledTimes(1);
    expect(onSelectPhrase).toHaveBeenCalledWith(expect.objectContaining({ id: "p2" }), TODAY_TARGET_BPM, LAST_RATE);
  });
});

describe("TodayPhraseRows（全フレーズ卒業済み）", () => {
  it("練習すべき行は出さず「すべてのフレーズ N本」だけを出し、押すと全件シートを開く", () => {
    setPhrases(
      [
        phrase("p1", "イントロ", { initialBpm: 160 }),
        phrase("p2", "サビのリフ", { initialBpm: 160 }),
      ],
      [],
    );
    const onOpenAllPhrases = jest.fn();
    render(<TodayPhraseRows onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onOpenAllPhrases={onOpenAllPhrases} />);

    expect(screen.queryByRole("button", { name: /^イントロ、/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^サビのリフ、/ })).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "すべてのフレーズ 2本" }));

    expect(onOpenAllPhrases).toHaveBeenCalledTimes(1);
  });
});

describe("TodayPhraseRows（今日の1本のほかに上達中が無い）", () => {
  it("上達中1本＋卒業2本なら、行は出さず「すべてのフレーズ 3本」を出し、押すと全件シートを開く", () => {
    setPhrases(
      [
        phrase("p1", "イントロ"),
        phrase("p2", "サビのリフ", { initialBpm: 160 }),
        phrase("p3", "ソロ", { initialBpm: 160 }),
      ],
      [okYesterday("p1")],
    );
    const onOpenAllPhrases = jest.fn();
    render(<TodayPhraseRows onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onOpenAllPhrases={onOpenAllPhrases} />);

    expect(screen.queryByRole("button", { name: /^(イントロ|サビのリフ|ソロ)、/ })).toBeNull();
    expect(screen.queryByText("今日のフレーズ")).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "すべてのフレーズ 3本" }));

    expect(onOpenAllPhrases).toHaveBeenCalledTimes(1);
  });

  it("フレーズが1本だけなら何も出さない", () => {
    setPhrases([phrase("p1", "イントロ")], [okYesterday("p1")]);
    render(<TodayPhraseRows onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onOpenAllPhrases={jest.fn()} />);

    expect(screen.queryByRole("button", { name: /すべてのフレーズ/ })).toBeNull();
    expect(screen.toJSON()).toBeNull();
  });

  it("上達中2本なら、従来どおり今日のフレーズの行と「すべてのフレーズ」を出す", () => {
    render(<TodayPhraseRows onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onOpenAllPhrases={jest.fn()} />);

    expect(phraseRow("サビのリフ")).toBeTruthy();
    expect(screen.getByRole("button", { name: "すべてのフレーズ 2本" })).toBeTruthy();
  });
});

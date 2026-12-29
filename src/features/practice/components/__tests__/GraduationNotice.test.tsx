import { AccessibilityInfo } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { PhraseResultSheet } from "../PhraseResultSheet";
import { GraduationActions, type Graduation } from "../GraduationNotice";

const graduation: Graduation = {
  visible: true,
  phraseName: "イントロ",
  startBpm: 80,
  reachedBpm: 120,
  practicedDays: 3,
  continuation: "nextPhrase",
  onClose: jest.fn(),
  onDismissed: jest.fn(),
  onOpenGraduatedList: jest.fn(),
  onFindNextPhrase: jest.fn(),
};

describe("GraduationActions", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it("出た直後のタップ（記録ボタンの二度押し）では閉じず、少し待てば閉じる", () => {
    render(<GraduationActions graduation={graduation} />);
    fireEvent.press(screen.getByRole("button", { name: "次の1本へ" }));
    fireEvent.press(screen.getByRole("button", { name: "卒業一覧を見る" }));
    expect(graduation.onClose).not.toHaveBeenCalled();
    expect(graduation.onOpenGraduatedList).not.toHaveBeenCalled();

    jest.advanceTimersByTime(600);
    fireEvent.press(screen.getByRole("button", { name: "次の1本へ" }));
    expect(graduation.onClose).toHaveBeenCalledTimes(1);
  });

  it("次の1本が無いときは、次のフレーズを探すボタンを出す", () => {
    render(<GraduationActions graduation={{ ...graduation, continuation: "findPhrase" }} />);
    expect(screen.queryByRole("button", { name: "次の1本へ" })).toBeNull();
    jest.advanceTimersByTime(600);
    fireEvent.press(screen.getByRole("button", { name: "次のフレーズを探す" }));
    expect(graduation.onFindNextPhrase).toHaveBeenCalledTimes(1);
  });
});

describe("PhraseResultSheet が出す卒業の知らせ", () => {
  it("記録の入力の代わりに卒業を伝えて読み上げ、×で閉じる", () => {
    const announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    render(
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
      >
        <PhraseResultSheet
          visible={false}
          phrase={null}
          bpm={120}
          progress={null}
          attempts={[]}
          phraseElapsedSeconds={0}
          completedReps={0}
          targetReps={0}
          graduation={graduation}
          onChangeCompletedReps={jest.fn()}
          hasNextPhrase
          isSubmitting={false}
          onClose={jest.fn()}
          onSubmit={jest.fn()}
        />
      </SafeAreaProvider>,
    );

    expect(screen.getByText("卒業しました")).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    const spoken = "イントロ、開始80から120BPMに到達、練習した日数3日";
    expect(screen.getByLabelText(spoken)).toBeTruthy();
    expect(announceSpy).toHaveBeenCalledWith(`卒業しました。${spoken}`);
    fireEvent.press(screen.getByRole("button", { name: "閉じる" }));
    expect(graduation.onClose).toHaveBeenCalledTimes(1);
    announceSpy.mockRestore();
  });
});

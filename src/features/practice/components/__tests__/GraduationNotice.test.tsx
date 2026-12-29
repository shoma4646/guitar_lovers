import { fireEvent, render, screen } from "@testing-library/react-native";
import { GraduationActions, type Graduation } from "../GraduationNotice";

const graduation: Graduation = {
  visible: true,
  phraseName: "イントロ",
  startBpm: 80,
  reachedBpm: 120,
  practicedDays: 3,
  startsNext: true,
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
    render(<GraduationActions graduation={{ ...graduation, startsNext: false }} />);
    expect(screen.queryByRole("button", { name: "次の1本へ" })).toBeNull();
    jest.advanceTimersByTime(600);
    fireEvent.press(screen.getByRole("button", { name: "次のフレーズを探す" }));
    expect(graduation.onFindNextPhrase).toHaveBeenCalledTimes(1);
  });
});

import { useState } from "react";
import { AccessibilityInfo, Alert, Keyboard, Modal, StyleSheet, type AlertButton } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { isInsideVerticalScroll } from "@/shared/testing/sheetScroll";
import { AddSessionModal } from "../AddSessionModal";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "session-id" }));

function renderSheet(onSave: jest.Mock = jest.fn(async () => undefined)) {
  const onClose = jest.fn();
  render(<AddSessionModal visible onClose={onClose} onSave={onSave} />);
  return { onClose, onSave };
}

describe("AddSessionModal", () => {
  it("2つの入力欄は文字の拡大に上限があり、高さを固定せずメモ欄は80pt以上を保つ", () => {
    renderSheet();

    const duration = screen.getByLabelText("練習時間入力");
    const notes = screen.getByLabelText("メモ入力");
    expect(duration.props.maxFontSizeMultiplier).toBeDefined();
    expect(notes.props.maxFontSizeMultiplier).toBeDefined();
    expect(StyleSheet.flatten(duration.props.style).height).toBeUndefined();
    const notesStyle = StyleSheet.flatten(notes.props.style);
    expect(notesStyle.height).toBeUndefined();
    expect(notesStyle.minHeight).toBeGreaterThanOrEqual(80);
    expect(notesStyle.maxHeight).toBeGreaterThan(notesStyle.minHeight as number);
  });

  it("共通のBottomSheetに「練習を記録」の見出しで載っている", () => {
    renderSheet();

    expect(screen.getByTestId("bottom-sheet-title")).toHaveTextContent("練習を記録");
  });

  it("背景と右上の「閉じる」のどちらを押しても onClose が呼ばれる", () => {
    const { onClose } = renderSheet();

    expect(screen.getAllByRole("button", { name: "閉じる" })).toHaveLength(1);
    fireEvent.press(screen.getByRole("button", { name: "閉じる" }));
    fireEvent.press(screen.getByTestId("bottom-sheet-backdrop", { includeHiddenElements: true }));

    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("メモ入力中（キーボード表示中）に背景を押しても、閉じずにメモが残る", () => {
    const isVisibleSpy = jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
    const dismissSpy = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
    const { onClose } = renderSheet();
    fireEvent.changeText(screen.getByLabelText("メモ入力"), "Aメロのカッティング");

    fireEvent.press(screen.getByTestId("bottom-sheet-backdrop", { includeHiddenElements: true }));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("メモ入力").props.value).toBe("Aメロのカッティング");
    isVisibleSpy.mockRestore();
    dismissSpy.mockRestore();
  });

  it.each([
    ["空欄", ""],
    ["0分", "0"],
    ["数字以外", "abc"],
  ])("%sで「記録する」を押すと、Alertを出さず欄の下にエラー文を出して保存しない", (_label, input) => {
    const alertSpy = jest.spyOn(Alert, "alert");
    const { onSave, onClose } = renderSheet();

    fireEvent.changeText(screen.getByLabelText("練習時間入力"), input);
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    expect(screen.getByRole("alert")).toHaveTextContent("練習時間を入力してください（分単位）");
    expect(alertSpy).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it("エラーの後に入力し直すとエラー文が消える", () => {
    renderSheet();

    fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "3");

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("正しく入力すると分を秒に直し、空白だけのメモは省いて保存し、保存が終わってから入力を消して閉じる", async () => {
    let finishSave: () => void = () => {};
    const { onSave, onClose } = renderSheet(
      jest.fn(() => new Promise<void>((resolve) => (finishSave = resolve))),
    );

    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "30");
    fireEvent.changeText(screen.getByLabelText("メモ入力"), "   ");
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    expect(onSave).toHaveBeenCalledWith({
      id: "session-id",
      date: expect.any(String),
      duration: 1800,
      notes: undefined,
    });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => finishSave());

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("練習時間入力").props.value).toBe("");
    expect(screen.getByLabelText("メモ入力").props.value).toBe("");
  });

  it("保存に失敗したら閉じずに、入れた練習時間とメモを残す", async () => {
    const { onSave, onClose } = renderSheet(jest.fn(async () => Promise.reject(new Error("disk full"))));

    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "45");
    fireEvent.changeText(screen.getByLabelText("メモ入力"), "Aメロ");
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    });

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("練習時間入力").props.value).toBe("45");
    expect(screen.getByLabelText("メモ入力").props.value).toBe("Aメロ");
    expect(screen.getByRole("button", { name: "記録する" })).not.toBeDisabled();
  });

  it("保存中にもう一度押しても、保存は1回だけ", async () => {
    let finishSave: () => void = () => {};
    const { onSave } = renderSheet(jest.fn(() => new Promise<void>((resolve) => (finishSave = resolve))));

    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "45");
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "記録する" })).toBeDisabled();
    await act(async () => finishSave());
  });
});

describe("AddSessionModal の練習時間の検査", () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  const lastAlertButton = (text: string): AlertButton | undefined =>
    (alertSpy.mock.calls.at(-1)?.[2] as AlertButton[] | undefined)?.find((b) => b.text === text);

  it.each([
    ["1.5", "小数は入力できません。分単位の整数で入力してください"],
    ["0.5", "小数は入力できません。分単位の整数で入力してください"],
    ["30.5", "小数は入力できません。分単位の整数で入力してください"],
    ["90分", "数字だけを入力してください（「分」などの単位は不要です）"],
    ["1441", "1日（1440分）を超える練習時間は記録できません"],
  ])("「%s」では保存せず、内容に合ったエラーを出して読み上げる", (input, message) => {
    const announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    const { onSave, onClose } = renderSheet();

    fireEvent.changeText(screen.getByLabelText("練習時間入力"), input);
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(announceSpy).toHaveBeenCalledWith(message);
    expect(alertSpy).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    announceSpy.mockRestore();
  });

  it("全角数字は半角として保存する", async () => {
    const { onSave } = renderSheet();

    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "１５");
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    });

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ duration: 900 }));
  });

  it("179分は確認せずに保存する", async () => {
    const { onSave } = renderSheet();

    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "179");
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    });

    expect(alertSpy).not.toHaveBeenCalledWith("確認", expect.anything(), expect.anything());
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it.each(["180", "900", "1440"])("「%s」では確認を出し、「キャンセル」なら保存せず入力を残す", (input) => {
    const { onSave, onClose } = renderSheet();

    fireEvent.changeText(screen.getByLabelText("練習時間入力"), input);
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    expect(alertSpy).toHaveBeenCalledWith("確認", "練習時間が3時間以上です。記録しますか？", expect.any(Array));
    act(() => lastAlertButton("キャンセル")?.onPress?.());

    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("練習時間入力").props.value).toBe(input);
  });

  it("確認で「キャンセル」した後にもう一度押すと、改めて確認を出す", () => {
    renderSheet();
    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "900");
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    act(() => lastAlertButton("キャンセル")?.onPress?.());

    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    expect(alertSpy).toHaveBeenCalledTimes(2);
  });

  it("確認を出している間にもう一度押しても、確認は1回だけ", () => {
    renderSheet();
    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "900");

    fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it("確認で「記録する」を選ぶと、その分数で保存する", async () => {
    const { onSave, onClose } = renderSheet();
    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "200");
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    await act(async () => lastAlertButton("記録する")?.onPress?.());

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ duration: 200 * 60 }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("AddSessionModal の保存完了の知らせ", () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  function StatefulSheet({ onSave }: { onSave: (s: unknown) => Promise<void> }) {
    const [visible, setVisible] = useState(true);
    return <AddSessionModal visible={visible} onClose={() => setVisible(false)} onSave={onSave} />;
  }

  it("保存できたら、シートを閉じ終わってから「練習を記録しました（N分）」を1回だけ出す", async () => {
    render(<StatefulSheet onSave={jest.fn(async () => undefined)} />);

    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "45");
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    });
    expect(alertSpy).not.toHaveBeenCalled();

    act(() => screen.UNSAFE_getByType(Modal).props.onDismiss());
    act(() => screen.UNSAFE_getByType(Modal).props.onDismiss());

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith("記録完了", "練習を記録しました（45分）");
  });

  it("保存に失敗したら完了を知らせない", async () => {
    const onSave = jest.fn(async () => Promise.reject(new Error("disk full")));
    render(<StatefulSheet onSave={onSave} />);

    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "45");
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    });
    act(() => screen.UNSAFE_getByType(Modal).props.onDismiss?.());

    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("保存中にシートを閉じたら、保存が終わった時点で完了を1回だけ出し、次に開いて閉じても出さない", async () => {
    let finishSave: () => void = () => {};
    const onSave = jest.fn(() => new Promise<void>((resolve) => (finishSave = resolve)));
    const { rerender } = render(<AddSessionModal visible onClose={jest.fn()} onSave={onSave} />);
    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "45");
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    rerender(<AddSessionModal visible={false} onClose={jest.fn()} onSave={onSave} />);
    act(() => screen.UNSAFE_getByType(Modal).props.onDismiss());
    await act(async () => finishSave());

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith("記録完了", "練習を記録しました（45分）");

    rerender(<AddSessionModal visible onClose={jest.fn()} onSave={onSave} />);
    rerender(<AddSessionModal visible={false} onClose={jest.fn()} onSave={onSave} />);
    act(() => screen.UNSAFE_getByType(Modal).props.onDismiss());

    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it("保存せずに閉じたときは完了を知らせない", () => {
    render(<StatefulSheet onSave={jest.fn(async () => undefined)} />);

    fireEvent.press(screen.getByRole("button", { name: "閉じる" }));
    act(() => screen.UNSAFE_getByType(Modal).props.onDismiss());

    expect(alertSpy).not.toHaveBeenCalled();
  });
});

describe("AddSessionModal を入力の途中で閉じるとき", () => {
  let alertSpy: jest.SpyInstance;
  let isVisibleSpy: jest.SpyInstance;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    isVisibleSpy = jest.spyOn(Keyboard, "isVisible").mockReturnValue(false);
  });

  afterEach(() => {
    alertSpy.mockRestore();
    isVisibleSpy.mockRestore();
  });

  function pressBackdrop() {
    fireEvent.press(screen.getByTestId("bottom-sheet-backdrop", { includeHiddenElements: true }));
  }

  function pressDiscard() {
    const buttons = alertSpy.mock.calls[0][2] as AlertButton[];
    act(() => buttons.find((b) => b.text === "破棄する")?.onPress?.());
  }

  it("メモだけ入れて背景を押すと、破棄の確認を出して閉じない", () => {
    const { onClose } = renderSheet();
    fireEvent.changeText(screen.getByLabelText("メモ入力"), "Aメロのカッティング");

    pressBackdrop();

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0][0]).toBe("入力した内容を破棄しますか？");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("メモ入力").props.value).toBe("Aメロのカッティング");
  });

  it("練習時間だけ入れて閉じても、破棄の確認を出す", () => {
    const { onClose } = renderSheet();
    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "30");

    fireEvent.press(screen.getByRole("button", { name: "閉じる" }));

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("確認で「破棄する」を押すと、入力を消して1回だけ閉じる", () => {
    const { onClose } = renderSheet();
    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "30");
    fireEvent.changeText(screen.getByLabelText("メモ入力"), "メモ");

    pressBackdrop();
    pressDiscard();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("練習時間入力").props.value).toBe("");
    expect(screen.getByLabelText("メモ入力").props.value).toBe("");
  });

  it("何も入れずに背景を押すと、確認なしで閉じる", () => {
    const { onClose } = renderSheet();

    pressBackdrop();

    expect(alertSpy).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("保存に成功して閉じるときは、破棄の確認を出さない", async () => {
    const { onClose } = renderSheet();
    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "30");
    fireEvent.changeText(screen.getByLabelText("メモ入力"), "メモ");

    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls.map((call) => call[0])).not.toContain("入力した内容を破棄しますか？");
  });
});

describe("AddSessionModal のエラーの読み上げ", () => {
  let announceSpy: jest.SpyInstance;

  beforeEach(() => {
    announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    announceSpy.mockClear();
  });

  afterEach(() => {
    announceSpy.mockRestore();
  });

  it("練習時間が空のまま「記録する」を押すと、エラー文を1回読み上げる", () => {
    renderSheet();

    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    expect(announceSpy).toHaveBeenCalledTimes(1);
    expect(announceSpy).toHaveBeenCalledWith("練習時間を入力してください（分単位）");
  });

  it("エラーが出たままメモを入力して再描画しても、重ねて読み上げない", () => {
    renderSheet();
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    fireEvent.changeText(screen.getByLabelText("メモ入力"), "Aメロ");

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(announceSpy).toHaveBeenCalledTimes(1);
  });

  it("入力し直してエラーが消えた後にまた空で押すと、改めて読み上げる", () => {
    renderSheet();
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    fireEvent.changeText(screen.getByLabelText("練習時間入力"), "");
    fireEvent.press(screen.getByRole("button", { name: "記録する" }));

    expect(announceSpy).toHaveBeenCalledTimes(2);
  });
});

describe("AddSessionModal の文字を大きくしたとき", () => {
  it("入力欄と「記録する」はシートの縦スクロールの中に描き、画面からはみ出しても届く", () => {
    renderSheet();

    expect(isInsideVerticalScroll(screen.getByLabelText("練習時間入力"))).toBe(true);
    expect(isInsideVerticalScroll(screen.getByLabelText("メモ入力"))).toBe(true);
    expect(isInsideVerticalScroll(screen.getByText("記録する"))).toBe(true);
  });
});

describe("AddSessionModal の日付", () => {
  beforeEach(() => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function save(minutes = "30") {
    fireEvent.changeText(screen.getByLabelText("練習時間入力"), minutes);
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "記録する" }));
    });
  }

  it("既定は「今日」で、押した時点の日時で保存する", async () => {
    const now = new Date(2026, 9, 21, 21, 15);
    jest.useFakeTimers({ now });
    const { onSave } = renderSheet();

    expect(screen.getByRole("radio", { name: "今日" })).toBeChecked();
    await save();

    expect(onSave).toHaveBeenCalledWith({ id: "session-id", date: now.toISOString(), duration: 1800, notes: undefined });
  });

  it.each([
    ["昨日", new Date(2026, 9, 21, 23, 59), new Date(2026, 9, 20, 12)],
    ["昨日", new Date(2026, 9, 22, 0, 1), new Date(2026, 9, 20, 12)],
    ["昨日", new Date(2026, 9, 22, 4, 0), new Date(2026, 9, 21, 12)],
    ["2日前", new Date(2026, 9, 1, 8, 0), new Date(2026, 8, 29, 12)],
  ])("「%s」を選んで %s に保存すると、その練習日の正午で保存する", async (label, now, expected) => {
    jest.useFakeTimers({ now });
    const { onSave } = renderSheet();

    fireEvent.press(screen.getByRole("radio", { name: label }));
    expect(screen.getByRole("radio", { name: label })).toBeChecked();
    expect(screen.getByRole("radio", { name: "今日" })).not.toBeChecked();
    await save();

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ date: expected.toISOString(), timeUnknown: true }),
    );
  });

  it.each([
    ["今日", new Date(2026, 9, 21, 12)],
    ["昨日", new Date(2026, 9, 20, 12)],
  ])("入力中に朝4時をまたいでも、入力を始めたときの「%s」に保存する", async (label, expected) => {
    jest.useFakeTimers({ now: new Date(2026, 9, 22, 3, 59) });
    const { onSave } = renderSheet();
    fireEvent.press(screen.getByRole("radio", { name: label }));
    fireEvent.changeText(screen.getByLabelText("メモ入力"), "Aメロ");

    act(() => jest.advanceTimersByTime(2 * 60 * 1000));
    expect(screen.getByText(`練習した日（10/${expected.getDate()}）`)).toBeTruthy();
    await save();

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ date: expected.toISOString() }));
  });

  it("何も入力しないまま翌日になると、「今日」は翌日を指す", async () => {
    jest.useFakeTimers({ now: new Date(2026, 9, 21, 21) });
    const { onSave } = renderSheet();
    expect(screen.getByText("練習した日（10/21）")).toBeTruthy();

    act(() => jest.advanceTimersByTime(23 * 60 * 60 * 1000));
    expect(screen.getByText("練習した日（10/22）")).toBeTruthy();
    await save();

    expect(onSave).toHaveBeenCalledWith({
      id: "session-id",
      date: new Date(2026, 9, 22, 20).toISOString(),
      duration: 1800,
      notes: undefined,
    });
  });

  it("閉じて次の日に開き直すと、その日の「今日」に戻る", async () => {
    jest.useFakeTimers({ now: new Date(2026, 9, 21, 21) });
    const onSave = jest.fn(async () => undefined);
    const sheet = (visible: boolean) => <AddSessionModal visible={visible} onClose={jest.fn()} onSave={onSave} />;
    const { rerender } = render(sheet(true));
    fireEvent.press(screen.getByRole("radio", { name: "2日前" }));
    fireEvent.press(screen.getByRole("button", { name: "閉じる" }));
    rerender(sheet(false));

    const nextDay = new Date(2026, 9, 22, 21);
    act(() => jest.advanceTimersByTime(24 * 60 * 60 * 1000));
    rerender(sheet(true));
    expect(screen.getByRole("radio", { name: "今日" })).toBeChecked();
    await save();

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ date: nextDay.toISOString() }));
  });
});

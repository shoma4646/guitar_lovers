import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Alert, Keyboard } from "react-native";
import { isInsideVerticalScroll } from "@/shared/testing/sheetScroll";
import { SavePhraseSheet } from "../SavePhraseSheet";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const RANGE = { pointA: 32, pointB: 45 };

type ExistingPhrase = { name: string; archivedAt?: string };

function setup(onSave: jest.Mock, defaultBpm = 80, existingPhrases: ExistingPhrase[] = []) {
  render(
    <SavePhraseSheet
      visible
      onClose={jest.fn()}
      defaultBpm={defaultBpm}
      defaultBeatsPerBar={4}
      originalTempo={null}
      onTapTempo={jest.fn()}
      range={RANGE}
      canNudge={() => true}
      onNudge={jest.fn()}
      existingPhrases={existingPhrases}
      onSave={onSave}
    />,
  );
}

function pressSave() {
  fireEvent.press(screen.getByText("保存する"));
}

async function flushPromises() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe("SavePhraseSheet", () => {
  let alertSpy: jest.SpyInstance;
  let announceSpy: jest.SpyInstance;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
    announceSpy.mockRestore();
  });

  it("名前が空でエラーになった後、名前を入れて押すとonSaveが1回呼ばれる", async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    setup(onSave);

    pressSave();
    expect(screen.getByText("フレーズの名前を入力してください")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "速弾き");
    pressSave();
    await flushPromises();

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({ name: "速弾き", currentBpm: 80, targetBpm: 100, beatsPerBar: 4 });
  });

  it("メトロノームが240のとき、名前だけ入れれば初期値のまま保存できる", async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    setup(onSave, 240);

    fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "速弾き");
    pressSave();
    await flushPromises();

    expect(onSave).toHaveBeenCalledWith({ name: "速弾き", currentBpm: 239, targetBpm: 240, beatsPerBar: 4 });
  });

  it("測った元のテンポを目標BPMの候補として出し、押したときだけ入れる。選んだ拍子と一緒に保存する", async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    render(
      <SavePhraseSheet
        visible
        onClose={jest.fn()}
        defaultBpm={80}
        defaultBeatsPerBar={4}
        originalTempo={127.6}
        onTapTempo={jest.fn()}
        range={RANGE}
        canNudge={() => true}
        onNudge={jest.fn()}
        existingPhrases={[]}
        onSave={onSave}
      />,
    );
    expect(screen.getByLabelText("目標BPM入力").props.value).toBe("100");
    fireEvent.press(screen.getByText("目標を128にする（元のテンポ）"));
    expect(screen.queryByText("目標を128にする（元のテンポ）")).toBeNull();
    fireEvent.press(screen.getByRole("radio", { name: "3拍" }));
    fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "速弾き");
    pressSave();
    await flushPromises();

    expect(onSave).toHaveBeenCalledWith({ name: "速弾き", currentBpm: 80, targetBpm: 128, beatsPerBar: 3 });
  });

  it("元のテンポが現在BPM以下なら、選ぶと保存できないため候補に出さない", () => {
    render(
      <SavePhraseSheet
        visible
        onClose={jest.fn()}
        defaultBpm={128}
        defaultBeatsPerBar={4}
        originalTempo={128}
        onTapTempo={jest.fn()}
        range={RANGE}
        canNudge={() => true}
        onNudge={jest.fn()}
        existingPhrases={[]}
        onSave={jest.fn()}
      />,
    );
    expect(screen.queryByText(/^目標を/)).toBeNull();
    fireEvent.changeText(screen.getByLabelText("現在BPM入力"), "100");
    expect(screen.getByText("目標を128にする（元のテンポ）")).toBeTruthy();
  });

  it("4回叩くとテンポを知らせ、範囲の外の元のテンポは候補に出さない", () => {
    jest.useFakeTimers({ now: 0 });
    const onTapTempo = jest.fn();
    render(
      <SavePhraseSheet
        visible
        onClose={jest.fn()}
        defaultBpm={80}
        defaultBeatsPerBar={4}
        originalTempo={300}
        onTapTempo={onTapTempo}
        range={RANGE}
        canNudge={() => true}
        onNudge={jest.fn()}
        existingPhrases={[]}
        onSave={jest.fn()}
      />,
    );
    const button = screen.getByRole("button", { name: "タップでテンポを測る" });
    for (let i = 0; i < 4; i += 1) {
      fireEvent.press(button);
      jest.advanceTimersByTime(600);
    }
    jest.useRealTimers();

    expect(onTapTempo.mock.calls).toEqual([[100]]);
    expect(announceSpy).toHaveBeenLastCalledWith("約100 BPM");
    expect(screen.queryByText(/^目標を/)).toBeNull();
    expect(screen.getByText("動画の元のテンポは約300 BPM")).toBeTruthy();
  });

  describe("名前欄から打ってreturnで保存できる", () => {
    it("シートを開くと名前欄にフォーカスが入り、returnキーは完了になる", () => {
      setup(jest.fn());

      const nameInput = screen.getByLabelText("フレーズ名入力");
      expect(nameInput.props.autoFocus).toBe(true);
      expect(nameInput.props.returnKeyType).toBe("done");
    });

    it("名前を入れてreturnを押すと、onSaveが1回呼ばれる", async () => {
      const onSave = jest.fn().mockResolvedValue(undefined);
      setup(onSave);

      fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "速弾き");
      fireEvent(screen.getByLabelText("フレーズ名入力"), "submitEditing");
      await flushPromises();

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith({ name: "速弾き", currentBpm: 80, targetBpm: 100, beatsPerBar: 4 });
    });

    it("名前が空のままreturnを押すと、名前のエラーが出て保存しない", () => {
      const onSave = jest.fn();
      setup(onSave);

      fireEvent(screen.getByLabelText("フレーズ名入力"), "submitEditing");

      expect(screen.getByTestId("save-phrase-error-name")).toHaveTextContent("フレーズの名前を入力してください");
      expect(onSave).not.toHaveBeenCalled();
    });
  });

  describe("保存済みのフレーズと同じ名前", () => {
    const DUPLICATE_MESSAGE = "同じ名前のフレーズがあります（区別しやすい名前がおすすめです）";

    it("「ソロ」があるとき「ソロ 」と入れると注意が出て読み上げ、「保存する」はそのまま押せる", async () => {
      const onSave = jest.fn().mockResolvedValue(undefined);
      setup(onSave, 80, [{ name: "ソロ" }]);

      fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "ソロ ");

      expect(screen.getByTestId("save-phrase-duplicate-name")).toHaveTextContent(DUPLICATE_MESSAGE);
      expect(announceSpy).toHaveBeenCalledWith(DUPLICATE_MESSAGE);

      pressSave();
      await flushPromises();

      expect(onSave).toHaveBeenCalledWith({ name: "ソロ", currentBpm: 80, targetBpm: 100, beatsPerBar: 4 });
    });

    it("アーカイブ済みのフレーズとだけ同名なら、注意は出ない", () => {
      setup(jest.fn(), 80, [{ name: "ソロ", archivedAt: "2026-01-01T00:00:00.000Z" }]);

      fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "ソロ");

      expect(screen.queryByText(DUPLICATE_MESSAGE)).toBeNull();
    });

    it("名前を変えて重ならなくなると、注意は消える", () => {
      setup(jest.fn(), 80, [{ name: "ソロ" }]);

      fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "ソロ");
      fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "ソロ（サビ）");

      expect(screen.queryByText(DUPLICATE_MESSAGE)).toBeNull();
    });
  });

  describe("入力の誤りは、該当する欄の下に文字で出して読み上げる", () => {
    it.each([
      {
        case: "名前が空",
        edits: { name: "", currentBpm: "80", targetBpm: "100" },
        message: "フレーズの名前を入力してください",
        testID: "save-phrase-error-name",
      },
      {
        case: "現在BPMが範囲外",
        edits: { name: "速弾き", currentBpm: "30", targetBpm: "100" },
        message: "現在のBPMは40〜239の範囲で入力してください",
        testID: "save-phrase-error-currentBpm",
      },
      {
        case: "目標BPMが範囲外",
        edits: { name: "速弾き", currentBpm: "80", targetBpm: "300" },
        message: "目標BPMは40〜240の範囲で入力してください",
        testID: "save-phrase-error-targetBpm",
      },
      {
        case: "目標が現在以下",
        edits: { name: "速弾き", currentBpm: "120", targetBpm: "110" },
        message: "目標BPMは現在のBPMより大きい値にしてください",
        testID: "save-phrase-error-targetBpm",
      },
    ])("$case", ({ edits, message, testID }) => {
      const onSave = jest.fn();
      setup(onSave);
      fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), edits.name);
      fireEvent.changeText(screen.getByLabelText("現在BPM入力"), edits.currentBpm);
      fireEvent.changeText(screen.getByLabelText("目標BPM入力"), edits.targetBpm);

      pressSave();

      expect(alertSpy).not.toHaveBeenCalled();
      expect(onSave).not.toHaveBeenCalled();
      const error = screen.getByTestId(testID);
      expect(error).toHaveTextContent(message);
      expect(error.props.accessibilityRole).toBe("alert");
      expect(announceSpy).toHaveBeenCalledWith(message);
    });

    it("現在BPMに240を入れたときは、受け付ける範囲40〜239を示す", () => {
      setup(jest.fn());
      fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "速弾き");
      fireEvent.changeText(screen.getByLabelText("現在BPM入力"), "240");

      pressSave();

      expect(screen.getByTestId("save-phrase-error-currentBpm")).toHaveTextContent(
        "現在のBPMは40〜239の範囲で入力してください",
      );
    });

    it("目標BPMに小数の「130.5」を入れて保存すると、onSaveは呼ばれず小数のエラーが出る", () => {
      const onSave = jest.fn();
      setup(onSave);
      fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "速弾き");
      fireEvent.changeText(screen.getByLabelText("目標BPM入力"), "130.5");

      pressSave();

      expect(onSave).not.toHaveBeenCalled();
      expect(screen.getByTestId("save-phrase-error-targetBpm")).toHaveTextContent(
        "小数は入力できません。整数で入力してください",
      );
    });

    it("入力を直すとエラーの文字は消える", () => {
      setup(jest.fn());
      pressSave();
      expect(screen.getByTestId("save-phrase-error-name")).toBeTruthy();

      fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "速弾き");

      expect(screen.queryByTestId("save-phrase-error-name")).toBeNull();
    });
  });

  it("保存する区間をA点・B点の時刻で表示する", () => {
    setup(jest.fn());

    const range = screen.getByTestId("save-phrase-range");
    expect(range).toHaveTextContent(/0:32/);
    expect(range).toHaveTextContent(/0:45/);
  });

  it("1時間を超える区間は時の桁を揃えて表示する", () => {
    render(
      <SavePhraseSheet
        visible
        onClose={jest.fn()}
        defaultBpm={80}
        defaultBeatsPerBar={4}
        originalTempo={null}
        onTapTempo={jest.fn()}
        range={{ pointA: 3590, pointB: 3605 }}
        canNudge={() => true}
        onNudge={jest.fn()}
        existingPhrases={[]}
        onSave={jest.fn()}
      />,
    );

    expect(screen.getByTestId("save-phrase-point-A")).toHaveTextContent("A 0:59:50.0");
    expect(screen.getByTestId("save-phrase-point-B")).toHaveTextContent("B 1:00:05.0");
  });

  it("区間を0.1秒単位で表示し、動かすボタンが点と向きを渡す。動かせない向きは押せない", () => {
    const onNudge = jest.fn();
    render(
      <SavePhraseSheet
        visible
        onClose={jest.fn()}
        defaultBpm={80}
        defaultBeatsPerBar={4}
        originalTempo={null}
        onTapTempo={jest.fn()}
        range={{ pointA: 0, pointB: 58.300000000000004 }}
        canNudge={(point, delta) => !(point === "A" && delta < 0)}
        onNudge={onNudge}
        existingPhrases={[]}
        onSave={jest.fn()}
      />,
    );
    expect(screen.getByTestId("save-phrase-point-B")).toHaveTextContent("B 00:58.3");
    expect(screen.getByLabelText("B点 58.3秒")).toBeTruthy();

    fireEvent.press(screen.getByRole("button", { name: "A点を0.1秒後ろへ" }));
    fireEvent.press(screen.getByRole("button", { name: "B点を0.1秒前へ" }));
    fireEvent.press(screen.getByRole("button", { name: "A点を0.1秒前へ" }));

    expect(onNudge.mock.calls).toEqual([
      ["A", 0.1],
      ["B", -0.1],
    ]);
    expect(screen.getByRole("button", { name: "A点を0.1秒前へ" })).toBeDisabled();
  });

  it("onSaveがrejectした後も、もう一度押すとonSaveが呼ばれる", async () => {
    const onSave = jest.fn().mockRejectedValueOnce(new Error("失敗")).mockResolvedValue(undefined);
    setup(onSave);
    fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "速弾き");

    pressSave();
    await flushPromises();
    pressSave();
    await flushPromises();

    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("保存中に連打してもonSaveは1回だけ呼ばれる", async () => {
    let resolveSave: () => void = () => {};
    const onSave = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
    );
    setup(onSave);
    fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "速弾き");

    pressSave();
    pressSave();
    pressSave();
    expect(onSave).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSave();
    });
  });

  describe("キーボード表示中の背景タップ", () => {
    let isVisibleSpy: jest.SpyInstance;
    let dismissSpy: jest.SpyInstance;

    beforeEach(() => {
      isVisibleSpy = jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
      dismissSpy = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
    });

    afterEach(() => {
      isVisibleSpy.mockRestore();
      dismissSpy.mockRestore();
    });

    /** onCloseで実際にシートを閉じる親（閉じると次に開いたとき入力が初期化される） */
    function SheetHost() {
      const [visible, setVisible] = useState(true);
      return (
        <SavePhraseSheet
          visible={visible}
          onClose={() => setVisible(false)}
          defaultBpm={80}
          defaultBeatsPerBar={4}
          originalTempo={null}
          onTapTempo={jest.fn()}
          range={RANGE}
          canNudge={() => true}
          onNudge={jest.fn()}
          existingPhrases={[]}
          onSave={jest.fn()}
        />
      );
    }

    it("名前と目標BPMを入力した後に背景を押しても、シートは閉じず入力が残る", () => {
      render(<SheetHost />);
      fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "サビのソロ");
      fireEvent.changeText(screen.getByLabelText("目標BPM入力"), "140");

      fireEvent.press(screen.getByTestId("bottom-sheet-backdrop", { includeHiddenElements: true }));

      expect(dismissSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText("フレーズ名入力").props.value).toBe("サビのソロ");
      expect(screen.getByLabelText("目標BPM入力").props.value).toBe("140");
    });
  });
});

describe("SavePhraseSheet を入力の途中で閉じるとき", () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  function renderSheet() {
    const onClose = jest.fn();
    render(
      <SavePhraseSheet
        visible
        onClose={onClose}
        defaultBpm={80}
        defaultBeatsPerBar={4}
        originalTempo={null}
        onTapTempo={jest.fn()}
        range={RANGE}
        canNudge={() => true}
        onNudge={jest.fn()}
        existingPhrases={[]}
        onSave={jest.fn()}
      />,
    );
    return { onClose };
  }

  it("名前を入れて右上の「閉じる」を押すと、破棄の確認を出して閉じない", () => {
    const { onClose } = renderSheet();
    fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "サビのソロ");

    fireEvent.press(screen.getByRole("button", { name: "閉じる" }));

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0][0]).toBe("入力した内容を破棄しますか？");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("目標BPMだけ変えて閉じても、破棄の確認を出す", () => {
    const { onClose } = renderSheet();
    fireEvent.changeText(screen.getByLabelText("目標BPM入力"), "140");

    fireEvent.press(screen.getByRole("button", { name: "閉じる" }));

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("何も変えずに「閉じる」を押すと、確認なしで閉じる", () => {
    const { onClose } = renderSheet();

    fireEvent.press(screen.getByRole("button", { name: "閉じる" }));

    expect(alertSpy).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("入力してから初期値に戻したときは、確認なしで閉じる", () => {
    const { onClose } = renderSheet();
    fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "サビ");
    fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "");

    fireEvent.press(screen.getByRole("button", { name: "閉じる" }));

    expect(alertSpy).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("SavePhraseSheet の文字を大きくしたとき", () => {
  it("入力欄と「保存する」はシートの縦スクロールの中に描き、画面からはみ出しても届く", () => {
    setup(jest.fn());

    expect(isInsideVerticalScroll(screen.getByLabelText("フレーズ名入力"))).toBe(true);
    expect(isInsideVerticalScroll(screen.getByLabelText("目標BPM入力"))).toBe(true);
    expect(isInsideVerticalScroll(screen.getByText("保存する"))).toBe(true);
  });
});

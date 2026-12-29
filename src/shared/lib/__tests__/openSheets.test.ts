import { registerOpenSheet, runAfterSheetsClosed } from "../openSheets";

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

function openSheet({ hasTouchedInput = false } = {}) {
  const sheet = { hasTouchedInput: () => hasTouchedInput, close: jest.fn() };
  const dismissed = registerOpenSheet(sheet);
  return {
    close: sheet.close,
    dismissed: () => {
      dismissed();
      jest.runAllTimers();
    },
  };
}

describe("runAfterSheetsClosed", () => {
  it("シートが無ければすぐ行う", () => {
    const action = jest.fn();
    runAfterSheetsClosed(action);
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("開いているシートを閉じ、閉じ終わってから1回だけ行う", () => {
    const action = jest.fn();
    const sheet = openSheet();

    runAfterSheetsClosed(action);
    expect(sheet.close).toHaveBeenCalledTimes(1);
    expect(action).not.toHaveBeenCalled();

    sheet.dismissed();
    sheet.dismissed();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("手を付けた入力があるシートは閉じず、利用者が閉じるまで待つ", () => {
    const action = jest.fn();
    const sheet = openSheet({ hasTouchedInput: true });

    runAfterSheetsClosed(action);
    expect(sheet.close).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();

    sheet.dismissed();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("閉じ終わりをきっかけに次のシートが開いたら、それも閉じてから行う", () => {
    const action = jest.fn();
    const first = registerOpenSheet({ hasTouchedInput: () => false, close: jest.fn() });
    runAfterSheetsClosed(action);

    first();
    const second = openSheet();
    jest.runAllTimers();
    expect(second.close).toHaveBeenCalledTimes(1);
    expect(action).not.toHaveBeenCalled();

    second.dismissed();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("待っている間に続けて呼ばれたら、後のものだけを行う", () => {
    const [older, newer] = [jest.fn(), jest.fn()];
    const sheet = openSheet({ hasTouchedInput: true });
    runAfterSheetsClosed(older);
    runAfterSheetsClosed(newer);

    sheet.dismissed();
    expect(older).not.toHaveBeenCalled();
    expect(newer).toHaveBeenCalledTimes(1);
  });
});

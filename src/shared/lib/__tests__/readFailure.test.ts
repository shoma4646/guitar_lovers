import { readStatus } from "../readFailure";

const pending = { isError: false, data: undefined };
const ready = { isError: false, data: [] };
const failed = { isError: true, data: undefined };
const failedWithStaleData = { isError: true, data: [] };

describe("readStatus", () => {
  it("値が届いていないクエリがあれば、0件と区別して pending を返す", () => {
    expect(readStatus(pending)).toBe("pending");
    expect(readStatus(ready, pending)).toBe("pending");
  });

  it("失敗が確定したクエリが1つでもあれば、他が読み込み中でも error を返す", () => {
    expect(readStatus(pending, failed)).toBe("error");
  });

  it("全クエリに値があれば、空配列でも ready を返す", () => {
    expect(readStatus(ready, ready)).toBe("ready");
  });

  it("取り直しに失敗しても以前の値が残っていれば ready のまま", () => {
    expect(readStatus(failedWithStaleData, ready)).toBe("ready");
  });
});

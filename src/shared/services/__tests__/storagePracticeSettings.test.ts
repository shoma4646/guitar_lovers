import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { STORAGE_KEYS, getPracticeSettings, savePracticeSettings } from "../storage";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  (console.error as jest.Mock).mockRestore();
});

describe("練習設定の保存と読み出し", () => {
  it("未保存なら、休みは0秒・1周ごとに数える", async () => {
    await expect(getPracticeSettings()).resolves.toEqual({ loopGapSec: 0, countsLoops: true });
  });

  it("保存した設定を読み出せる", async () => {
    await savePracticeSettings({ loopGapSec: 2, countsLoops: false });
    await expect(getPracticeSettings()).resolves.toEqual({ loopGapSec: 2, countsLoops: false });
  });

  it.each([{ loopGapSec: 5, countsLoops: true }, { loopGapSec: 1 }, "x"])("壊れた値（%j）は既定値になる", async (value) => {
    await AsyncStorage.setItem(STORAGE_KEYS.PRACTICE_SETTINGS, JSON.stringify(value));
    await expect(getPracticeSettings()).resolves.toEqual({ loopGapSec: 0, countsLoops: true });
  });
});

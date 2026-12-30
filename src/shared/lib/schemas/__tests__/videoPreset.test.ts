import { videoPresetSchema } from "../videoPreset";

const PRESET = { id: "p1", videoId: "abc123def45", title: "見本", category: "chord" };
const LOOP = { startSec: 12.5, endSec: 18, bpm: 72 };

let errorSpy: jest.SpyInstance;
beforeEach(() => {
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errorSpy.mockRestore());

describe("videoPresetSchema の見本の区間", () => {
  it("付いていなくても受け付ける", () => {
    expect(videoPresetSchema.parse(PRESET).loop).toBeUndefined();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["小数の区間", LOOP],
    ["0秒から・BPMの下限", { startSec: 0, endSec: 4, bpm: 40 }],
    ["BPMの上限", { ...LOOP, bpm: 240 }],
  ])("%sを受け付ける", (_name, loop) => {
    expect(videoPresetSchema.parse({ ...PRESET, loop }).loop).toEqual(loop);
  });

  it.each([
    ["開始と終了が同じ", { ...LOOP, endSec: 12.5 }],
    ["開始が終了より後", { ...LOOP, startSec: 20 }],
    ["開始が負", { ...LOOP, startSec: -1 }],
    ["BPMが下限未満", { ...LOOP, bpm: 39 }],
    ["BPMが上限超え", { ...LOOP, bpm: 241 }],
    ["BPMが小数", { ...LOOP, bpm: 72.5 }],
    ["BPMが無い", { startSec: 12.5, endSec: 18 }],
    ["オブジェクトでない", "12-18"],
    ["null", null],
  ])("%sなら、区間だけを無視して動画は残し、エラーログに出す", (_name, loop) => {
    const parsed = videoPresetSchema.parse({ ...PRESET, loop });

    expect(parsed).toMatchObject(PRESET);
    expect(parsed.loop).toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});

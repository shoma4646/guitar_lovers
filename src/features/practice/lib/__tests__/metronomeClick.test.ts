import type { AudioContext } from "react-native-audio-api";
import { scheduleClick } from "../metronomeClick";

/** scheduleClickが触る部分だけを持つAudioContextの偽物 */
function createFakeContext() {
  const oscillator = {
    frequency: { setValueAtTime: jest.fn() },
    connect: jest.fn(),
    start: jest.fn(),
    stop: jest.fn(),
  };
  const gain = {
    gain: { setValueAtTime: jest.fn(), exponentialRampToValueAtTime: jest.fn() },
    connect: jest.fn(),
  };
  const destination = {};
  const ctx = {
    currentTime: 10,
    destination,
    createOscillator: jest.fn(() => oscillator),
    createGain: jest.fn(() => gain),
  };
  return { ctx: ctx as unknown as AudioContext, oscillator, gain, destination };
}

describe("scheduleClick", () => {
  it("予約した時刻に鳴り始め、0.03秒後に止まる", () => {
    const { ctx, oscillator } = createFakeContext();

    scheduleClick(ctx, 12.5, false);

    expect(oscillator.start).toHaveBeenCalledTimes(1);
    expect(oscillator.start).toHaveBeenCalledWith(12.5);
    expect(oscillator.stop).toHaveBeenCalledTimes(1);
    expect(oscillator.stop.mock.calls[0][0]).toBeCloseTo(12.53, 10);
  });

  it("音量は予約した時刻から0.03秒かけて減衰する", () => {
    const { ctx, gain } = createFakeContext();

    scheduleClick(ctx, 12.5, false);

    const [target, endTime] = gain.gain.exponentialRampToValueAtTime.mock.calls[0];
    expect(target).toBeLessThan(0.01);
    expect(endTime).toBeCloseTo(12.53, 10);
  });

  it("強拍は1000Hz・音量1.0で鳴らす", () => {
    const { ctx, oscillator, gain } = createFakeContext();

    scheduleClick(ctx, 12.5, true);

    expect(oscillator.frequency.setValueAtTime).toHaveBeenCalledWith(1000, 12.5);
    expect(gain.gain.setValueAtTime).toHaveBeenCalledWith(1.0, 12.5);
  });

  it("通常拍は800Hz・音量0.7で鳴らす", () => {
    const { ctx, oscillator, gain } = createFakeContext();

    scheduleClick(ctx, 12.5, false);

    expect(oscillator.frequency.setValueAtTime).toHaveBeenCalledWith(800, 12.5);
    expect(gain.gain.setValueAtTime).toHaveBeenCalledWith(0.7, 12.5);
  });

  it("発振器→音量→出力の順につなぐ", () => {
    const { ctx, oscillator, gain, destination } = createFakeContext();

    scheduleClick(ctx, 12.5, false);

    expect(oscillator.connect).toHaveBeenCalledWith(gain);
    expect(gain.connect).toHaveBeenCalledWith(destination);
  });

  it("鳴り終わる時刻を返し、取り消すと予約した時刻を待たずに止める", () => {
    const { ctx, oscillator } = createFakeContext();

    const click = scheduleClick(ctx, 12.5, false);
    expect(click.endTime).toBeCloseTo(12.53, 10);

    click.cancel();

    expect(oscillator.stop).toHaveBeenCalledTimes(2);
    expect(oscillator.stop).toHaveBeenLastCalledWith();
  });
});

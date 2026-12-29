import { usePracticeStore } from "../practice";

it("全てのデータを消した後は初期状態に戻し、練習の続きの読み出し済みの印と動画の読み込み番号は引き継ぐ", () => {
  const initial = usePracticeStore.getInitialState();
  const store = usePracticeStore.getState();
  store.markPracticeDraftSettled();
  store.loadVideo("abc123def45", "動画");
  store.setPracticeSubTab("favorites");
  const before = usePracticeStore.getState();

  store.resetAll();

  expect(usePracticeStore.getState()).toEqual({
    ...initial,
    isPracticeDraftSettled: true,
    videoLoadNonce: before.videoLoadNonce,
    videoRetargetNonce: before.videoRetargetNonce,
    dataResetCount: before.dataResetCount + 1,
  });
  expect(before.videoLoadNonce).not.toBe(initial.videoLoadNonce);
});

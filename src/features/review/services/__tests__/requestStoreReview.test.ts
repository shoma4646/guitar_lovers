import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
import * as StoreReview from "expo-store-review";
import { registerOpenSheet } from "@/shared/lib/openSheets";
import { STORAGE_KEYS, getStoreReviewRequestedAt } from "@/shared/services/storage";
import type { ActivePhrasePractice } from "@/stores/practice";
import { usePracticeStore } from "@/stores/practice";
import { requestStoreReviewAfterGraduation } from "../requestStoreReview";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);
jest.mock("expo-store-review", () => ({ isAvailableAsync: jest.fn(), requestReview: jest.fn() }));

/** 卒業を1分前に記録し、何も開いていない状態 */
const IDLE = {
  pendingReviewGraduation: { attemptId: "a1", recordedAt: Date.now() - 60_000 },
  activePhrasePractice: null,
  loadedVideoId: null,
  practiceStartTime: null,
  metronomeEnabled: false,
};
const request = () => requestStoreReviewAfterGraduation(() => true);

const DAY_MS = 24 * 60 * 60 * 1000;
const requestReview = StoreReview.requestReview as jest.Mock;
const isAvailableAsync = StoreReview.isAvailableAsync as jest.Mock;

beforeEach(async () => {
  await AsyncStorage.clear();
  requestReview.mockReset().mockResolvedValue(undefined);
  isAvailableAsync.mockReset().mockResolvedValue(true);
  usePracticeStore.setState(IDLE);
  AppState.currentState = "active";
});

function requestedDaysAgo(days: number) {
  const requestedAt = new Date(Date.now() - days * DAY_MS).toISOString();
  return AsyncStorage.setItem(STORAGE_KEYS.STORE_REVIEW_REQUESTED_AT, JSON.stringify(requestedAt));
}

it("卒業を記録した後に1回だけ頼み、その日時を残す", async () => {
  await Promise.all([request(), request()]);
  await request();

  expect(requestReview).toHaveBeenCalledTimes(1);
  expect(Date.now() - Date.parse((await getStoreReviewRequestedAt())!)).toBeLessThan(DAY_MS);
});

it("卒業を記録していなければ頼まない", async () => {
  usePracticeStore.setState({ pendingReviewGraduation: null });
  await request();
  expect(requestReview).not.toHaveBeenCalled();
});

it.each<[string, Partial<ReturnType<typeof usePracticeStore.getState>>]>([
  ["フレーズの練習中", { activePhrasePractice: {} as ActivePhrasePractice }],
  ["動画を開いている", { loadedVideoId: "abc123def45" }],
  ["練習タイマーが動いている", { practiceStartTime: Date.now() }],
  ["メトロノームが鳴っている", { metronomeEnabled: true }],
  ["卒業を記録した直後", { pendingReviewGraduation: { attemptId: "a1", recordedAt: Date.now() } }],
])("%sは頼まず、落ち着いた後の機会に回す", async (_label, busy) => {
  usePracticeStore.setState(busy);
  await request();
  expect(requestReview).not.toHaveBeenCalled();

  usePracticeStore.setState(IDLE);
  await request();
  expect(requestReview).toHaveBeenCalledTimes(1);
});

it("シートを開いている間は頼まず、閉じた後の機会に回す", async () => {
  const unregister = registerOpenSheet({ hasTouchedInput: () => true, close: () => {} });
  await request();
  expect(requestReview).not.toHaveBeenCalled();
  unregister();
  await request();
  expect(requestReview).toHaveBeenCalledTimes(1);
});

it("アプリが裏にある間は頼まない", async () => {
  AppState.currentState = "background";
  await request();
  expect(requestReview).not.toHaveBeenCalled();
});

it("確かめている間に練習を始めたり画面を離れたりしたら頼まず、次の機会に回す", async () => {
  isAvailableAsync.mockImplementationOnce(async () => {
    usePracticeStore.setState({ loadedVideoId: "abc123def45" });
    return true;
  });
  await request();
  usePracticeStore.setState({ loadedVideoId: null });
  await requestStoreReviewAfterGraduation(() => false);
  expect(requestReview).not.toHaveBeenCalled();

  await request();
  expect(requestReview).toHaveBeenCalledTimes(1);
});

it.each([
  ["59日前", 59, 0],
  ["61日前", 61, 1],
  ["端末の時計が戻り、100日後になっている", -100, 1],
])("前回のお願いが%sのとき、頼む回数は%i日差で%i回", async (_label, days, times) => {
  await requestedDaysAgo(days);
  await request();
  expect(requestReview).toHaveBeenCalledTimes(times);
});

it("お願いを出せない環境では何もせず、日時も残さない", async () => {
  isAvailableAsync.mockResolvedValue(false);
  await request();
  expect(requestReview).not.toHaveBeenCalled();
  expect(await getStoreReviewRequestedAt()).toBeNull();
});

it("OSがお願いを受け付けなくても失敗にせず、出した日時も残さない", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  requestReview.mockRejectedValue(new Error("no scene"));
  await expect(request()).resolves.toBeUndefined();
  expect(await getStoreReviewRequestedAt()).toBeNull();
  warn.mockRestore();
});

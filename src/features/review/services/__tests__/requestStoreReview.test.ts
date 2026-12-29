import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as StoreReview from "expo-store-review";
import { STORAGE_KEYS, getStoreReviewRequestedAt } from "@/shared/services/storage";
import type { ActivePhrasePractice } from "@/stores/practice";
import { usePracticeStore } from "@/stores/practice";
import { requestStoreReviewAfterGraduation } from "../requestStoreReview";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);
jest.mock("expo-store-review", () => ({ isAvailableAsync: jest.fn(), requestReview: jest.fn() }));

const DAY_MS = 24 * 60 * 60 * 1000;
const requestReview = StoreReview.requestReview as jest.Mock;
const isAvailableAsync = StoreReview.isAvailableAsync as jest.Mock;

beforeEach(async () => {
  await AsyncStorage.clear();
  requestReview.mockReset().mockResolvedValue(undefined);
  isAvailableAsync.mockReset().mockResolvedValue(true);
  usePracticeStore.setState({ storeReviewReady: true, activePhrasePractice: null });
});

function requestedDaysAgo(days: number) {
  const requestedAt = new Date(Date.now() - days * DAY_MS).toISOString();
  return AsyncStorage.setItem(STORAGE_KEYS.STORE_REVIEW_REQUESTED_AT, JSON.stringify(requestedAt));
}

it("卒業を記録した後に1回だけ頼み、その日時を残す", async () => {
  await Promise.all([requestStoreReviewAfterGraduation(), requestStoreReviewAfterGraduation()]);
  await requestStoreReviewAfterGraduation();

  expect(requestReview).toHaveBeenCalledTimes(1);
  expect(Date.now() - Date.parse((await getStoreReviewRequestedAt())!)).toBeLessThan(DAY_MS);
});

it("卒業を記録していなければ頼まない", async () => {
  usePracticeStore.setState({ storeReviewReady: false });
  await requestStoreReviewAfterGraduation();
  expect(requestReview).not.toHaveBeenCalled();
});

it("練習中は頼まず、練習を終えた後の機会に回す", async () => {
  usePracticeStore.setState({ activePhrasePractice: {} as ActivePhrasePractice });
  await requestStoreReviewAfterGraduation();
  expect(requestReview).not.toHaveBeenCalled();

  usePracticeStore.setState({ activePhrasePractice: null });
  await requestStoreReviewAfterGraduation();
  expect(requestReview).toHaveBeenCalledTimes(1);
});

it.each([
  ["59日前", 59, 0],
  ["61日前", 61, 1],
  ["端末の時計が戻り、100日後になっている", -100, 1],
])("前回のお願いが%sのとき、頼む回数は%i日差で%i回", async (_label, days, times) => {
  await requestedDaysAgo(days);
  await requestStoreReviewAfterGraduation();
  expect(requestReview).toHaveBeenCalledTimes(times);
});

it("お願いを出せない環境では何もせず、日時も残さない", async () => {
  isAvailableAsync.mockResolvedValue(false);
  await requestStoreReviewAfterGraduation();
  expect(requestReview).not.toHaveBeenCalled();
  expect(await getStoreReviewRequestedAt()).toBeNull();
});

it("OSがお願いを受け付けなくても失敗にしない", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  requestReview.mockRejectedValue(new Error("no scene"));
  await expect(requestStoreReviewAfterGraduation()).resolves.toBeUndefined();
  warn.mockRestore();
});

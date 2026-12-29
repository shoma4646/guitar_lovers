import { useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { focusManager } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import RootLayout from "@/app/_layout";
import { REMINDER_DATA_TYPE } from "@/features/reminder/lib/planReminder";

const mockMounts = { stack: 0, reminderBridge: 0, recentVideoRecorder: 0, videoTitleResolver: 0, practiceDraftKeeper: 0 };
let mockStackThrows = false;

function mockMountCounter(key: keyof typeof mockMounts) {
  return function MountCounter() {
    useEffect(() => {
      mockMounts[key] += 1;
    }, []);
    return null;
  };
}

jest.mock("../../global.css", () => ({}));
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
}));
const mockRemoveExpiredBackups = jest.fn(async () => {});
const mockGetTermsConsentedAt = jest.fn<Promise<string | null>, []>();
const mockMarkTermsConsented = jest.fn(async () => {});
jest.mock("@/shared/services/storage", () => ({
  removeExpiredBackups: () => mockRemoveExpiredBackups(),
  getTermsConsentedAt: () => mockGetTermsConsentedAt(),
  markTermsConsented: () => mockMarkTermsConsented(),
}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("expo-router", () => {
  const StackMount = mockMountCounter("stack");
  function Stack() {
    if (mockStackThrows) throw new Error("stack failed");
    return <StackMount />;
  }
  Stack.Screen = function StackScreen() {
    return null;
  };
  return { Stack };
});
jest.mock("@/features/reminder/components/ReminderBridge", () => ({
  ReminderBridge: mockMountCounter("reminderBridge"),
}));
jest.mock("@/features/practice/components/RecentVideoRecorder", () => ({
  RecentVideoRecorder: mockMountCounter("recentVideoRecorder"),
}));
jest.mock("@/features/practice/components/VideoTitleResolver", () => ({
  VideoTitleResolver: mockMountCounter("videoTitleResolver"),
}));
jest.mock("@/features/practice/components/PracticeDraftKeeper", () => ({
  PracticeDraftKeeper: mockMountCounter("practiceDraftKeeper"),
}));

type NotificationHandler = Parameters<typeof Notifications.setNotificationHandler>[0];

// 登録はモジュール読み込み時の1回だけなので、モックのリセットより前に控えておく
const registeredHandler = (Notifications.setNotificationHandler as jest.Mock).mock
  .calls[0]?.[0] as NotificationHandler | undefined;

function notificationWith(data: Record<string, unknown> | undefined) {
  return { request: { content: { data } } } as unknown as Notifications.Notification;
}

/** 起動して、同意の記録の読み込みが終わるまで待つ */
async function renderLayout() {
  const view = render(<RootLayout />);
  await act(async () => {});
  return view;
}

describe("RootLayout の配線", () => {
  let appStateListener: ((state: AppStateStatus) => void) | undefined;
  let removeAppStateListener: jest.Mock;

  beforeEach(() => {
    mockMounts.stack = 0;
    mockMounts.reminderBridge = 0;
    mockMounts.recentVideoRecorder = 0;
    mockMounts.videoTitleResolver = 0;
    mockMounts.practiceDraftKeeper = 0;
    mockStackThrows = false;
    mockGetTermsConsentedAt.mockResolvedValue("2026-09-01T00:00:00.000Z");
    appStateListener = undefined;
    removeAppStateListener = jest.fn();
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      appStateListener = listener;
      return { remove: removeAppStateListener };
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("Stack・ReminderBridge・RecentVideoRecorder・VideoTitleResolver・PracticeDraftKeeper をそれぞれ1回マウントする", async () => {
    await renderLayout();

    expect(mockMounts).toEqual({ stack: 1, reminderBridge: 1, recentVideoRecorder: 1, videoTitleResolver: 1, practiceDraftKeeper: 1 });
  });

  it("同意していない間は同意画面だけを出し、同意すると画面と常駐の部品を出す", async () => {
    mockGetTermsConsentedAt.mockResolvedValue(null);
    await renderLayout();
    expect(mockMounts).toEqual({ stack: 0, reminderBridge: 0, recentVideoRecorder: 0, videoTitleResolver: 0, practiceDraftKeeper: 0 });

    fireEvent.press(screen.getByRole("button", { name: "同意して始める" }));

    expect(mockMounts).toEqual({ stack: 1, reminderBridge: 1, recentVideoRecorder: 1, videoTitleResolver: 1, practiceDraftKeeper: 1 });
  });

  it("起動時に、期限を過ぎた退避データを1回だけ片付ける", async () => {
    mockRemoveExpiredBackups.mockClear();
    const { rerender } = await renderLayout();
    rerender(<RootLayout />);

    expect(mockRemoveExpiredBackups).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["リマインド通知", false, { type: REMINDER_DATA_TYPE }],
    ["他の通知", true, { type: "other" }],
    ["data の無い通知", true, undefined],
  ])("前面で受けた%sはバナー表示=%s、通知一覧には残す", async (_label, banner, data) => {
    expect(registeredHandler).toBeDefined();

    const behavior = await registeredHandler!.handleNotification(notificationWith(data));

    expect(behavior).toEqual(
      expect.objectContaining({ shouldShowBanner: banner, shouldShowList: true }),
    );
  });

  it("AppState の変化を focusManager に伝え、アンマウントで購読を解除する", async () => {
    const setFocused = jest.spyOn(focusManager, "setFocused");
    const { unmount } = await renderLayout();

    appStateListener!("background");
    appStateListener!("active");

    expect(setFocused.mock.calls).toEqual([[false], [true]]);
    expect(removeAppStateListener).not.toHaveBeenCalled();
    unmount();
    expect(removeAppStateListener).toHaveBeenCalledTimes(1);
  });

  it("画面の描画で例外が出ても ErrorBoundary の画面を出す", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    mockStackThrows = true;

    await renderLayout();

    expect(screen.getByText("問題が発生しました")).toBeOnTheScreen();
  });
});

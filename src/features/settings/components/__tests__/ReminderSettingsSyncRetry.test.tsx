import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import {
  getLastSyncError,
  getScheduledReminderFireAt,
  syncReminder,
} from "@/features/reminder/services/reminderScheduler";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import { ReminderSettingsSection } from "../ReminderSettingsSection";

const RETRY_LABEL = "もう一度予約する";
const OLD_FIRE_AT = new Date(2026, 11, 10, 20, 0);
const NEW_FIRE_AT = new Date(2026, 11, 10, 21, 30);

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("@/features/reminder/api/useReminderSettings", () => ({
  ...jest.requireActual("@/features/reminder/api/useReminderSettings"),
  useReminderSettings: () => ({ data: { enabled: true, timeOverride: null } }),
}));
jest.mock("@/features/reminder/api/useReminderPermission", () => ({
  useReminderPermission: () => ({
    data: { granted: true, canAskAgain: true, undetermined: false },
    refetch: jest.fn(),
  }),
}));
jest.mock("@/features/reminder/api/useUpdateReminderSettings", () => ({
  useUpdateReminderSettings: () => ({ mutate: jest.fn() }),
}));
jest.mock("@/features/reminder/services/reminderScheduler", () => ({
  ensureReminderPermission: jest.fn(),
  getLastSyncError: jest.fn(),
  getScheduledReminderFireAt: jest.fn(),
  syncReminder: jest.fn(),
}));

const mockedLastSyncError = jest.mocked(getLastSyncError);
const mockedFireAt = jest.mocked(getScheduledReminderFireAt);
const mockedSync = jest.mocked(syncReminder);

function renderSection() {
  const client = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<ReminderSettingsSection />, { wrapper });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedLastSyncError.mockReturnValue(null);
  mockedFireAt.mockResolvedValue(null);
  mockedSync.mockResolvedValue(undefined);
});

describe("リマインドの予約に失敗したとき", () => {
  beforeEach(() => {
    mockedLastSyncError.mockReturnValue(new Error("boom"));
  });

  it("予約が無ければ失敗を伝え、「もう一度お試しください」とは書かずに「もう一度予約する」ボタンを出す", async () => {
    renderSection();

    expect(await screen.findByText("予約に失敗しました")).toBeOnTheScreen();
    expect(screen.queryByText(/もう一度お試しください/)).toBeNull();
    const retry = screen.getByRole("button", { name: RETRY_LABEL });
    const style = StyleSheet.flatten(retry.props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
  });

  it("古い予約が残っていても、失敗といまの予約日時の両方を出す", async () => {
    mockedFireAt.mockResolvedValue(OLD_FIRE_AT);

    renderSection();

    expect(
      await screen.findByText("予約の更新に失敗しました（いまの予約: 12/10 20:00）"),
    ).toBeOnTheScreen();
    expect(screen.queryByText("次回: 12/10 20:00")).toBeNull();
    expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeOnTheScreen();
  });

  it("「もう一度予約する」で予約を1回作り直し、成功したら「次回: …」に変わってボタンが消える", async () => {
    mockedFireAt.mockResolvedValue(OLD_FIRE_AT);
    mockedSync.mockImplementation(async () => {
      mockedLastSyncError.mockReturnValue(null);
      mockedFireAt.mockResolvedValue(NEW_FIRE_AT);
    });
    renderSection();

    fireEvent.press(await screen.findByRole("button", { name: RETRY_LABEL }));

    expect(await screen.findByText("次回: 12/10 21:30")).toBeOnTheScreen();
    expect(mockedSync).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: RETRY_LABEL })).toBeNull();
  });

  it("作り直しの間はボタンを無効にし、また失敗したら失敗の表示とボタンを残す", async () => {
    let finishSync: () => void = () => {};
    mockedSync.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishSync = resolve;
        }),
    );
    renderSection();

    fireEvent.press(await screen.findByRole("button", { name: RETRY_LABEL }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeDisabled(),
    );
    fireEvent.press(screen.getByRole("button", { name: RETRY_LABEL }));
    await act(async () => finishSync());

    await waitFor(() =>
      expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeEnabled(),
    );
    expect(screen.getByText("予約に失敗しました")).toBeOnTheScreen();
    expect(mockedSync).toHaveBeenCalledTimes(1);
  });
});

describe("リマインドの予約に失敗していないとき", () => {
  it.each([
    ["予約があれば「次回: …」", OLD_FIRE_AT, "次回: 12/10 20:00"],
    ["予約が無ければ保存の案内", null, "フレーズを保存すると予約されます"],
  ])("%sを出し、「もう一度予約する」は出さない", async (_label, fireAt, message) => {
    mockedFireAt.mockResolvedValue(fireAt);

    renderSection();

    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: RETRY_LABEL })).toBeNull();
  });
});

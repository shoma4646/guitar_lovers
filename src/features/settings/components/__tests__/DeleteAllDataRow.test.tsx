import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { Alert, type AlertButton } from "react-native";
import { useReminderSettings } from "@/features/reminder/api/useReminderSettings";
import { getLastSyncError, syncReminder } from "@/features/reminder/services/reminderScheduler";
import { DEFAULT_REMINDER_SETTINGS } from "@/shared/lib/schemas/reminderSettings";
import { STORAGE_KEYS, updateReminderSettings } from "@/shared/services/storage";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import { usePracticeStore } from "@/stores/practice";
import { DeleteAllDataRow } from "../DeleteAllDataRow";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

jest.mock("@/features/reminder/services/reminderScheduler", () => ({
  syncReminder: jest.fn(async () => {}),
  getLastSyncError: jest.fn(() => null),
}));

let client: QueryClient;
let alertSpy: jest.SpyInstance;
let shownSettings: unknown;

function SettingsProbe() {
  shownSettings = useReminderSettings().data;
  return null;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  await updateReminderSettings({ enabled: !DEFAULT_REMINDER_SETTINGS.enabled });
  usePracticeStore.getState().loadVideo("abc123def45", "動画");
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  client = createTestQueryClient();
  render(
    <QueryClientProvider client={client}>
      <SettingsProbe />
      <DeleteAllDataRow />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(shownSettings).toMatchObject({ enabled: !DEFAULT_REMINDER_SETTINGS.enabled }));
});

afterEach(() => {
  client.clear();
  jest.restoreAllMocks();
});

function openConfirmation(): AlertButton[] {
  fireEvent.press(screen.getByRole("button", { name: "すべてのデータを削除" }));
  expect(alertSpy.mock.calls[0][0]).toBe("すべてのデータを削除しますか？");
  return alertSpy.mock.calls[0][2];
}

it("確認でキャンセルすると、何も消さない", async () => {
  const cancel = openConfirmation().find((b) => b.style === "cancel");
  await act(async () => cancel?.onPress?.());

  expect(await AsyncStorage.getItem(STORAGE_KEYS.REMINDER_SETTINGS)).not.toBeNull();
  expect(usePracticeStore.getState().loadedVideoId).toBe("abc123def45");
});

it("削除すると、開いている動画を閉じ、設定の表示を既定値に戻し、リマインドの予約を作り直す", async () => {
  const settingsAtSync: unknown[] = [];
  (syncReminder as jest.Mock).mockImplementationOnce(async (load: () => Promise<{ settings: unknown }>) => {
    settingsAtSync.push((await load()).settings);
  });
  openConfirmation().find((b) => b.style === "destructive")?.onPress?.();

  await waitFor(() => expect(alertSpy).toHaveBeenLastCalledWith("すべてのデータを削除しました", undefined));
  expect(await AsyncStorage.getItem(STORAGE_KEYS.REMINDER_SETTINGS)).toBeNull();
  expect(usePracticeStore.getState().loadedVideoId).toBeNull();
  await waitFor(() => expect(shownSettings).toEqual(DEFAULT_REMINDER_SETTINGS));
  expect(settingsAtSync).toEqual([DEFAULT_REMINDER_SETTINGS]);
  expect(usePracticeStore.getState().dataResetCount).toBeGreaterThan(0);
});

it("リマインドの予約を取り消せなかったら、そのことも知らせる", async () => {
  (getLastSyncError as jest.Mock).mockReturnValueOnce(new Error("cancel"));
  openConfirmation().find((b) => b.style === "destructive")?.onPress?.();

  await waitFor(() =>
    expect(alertSpy).toHaveBeenLastCalledWith("すべてのデータを削除しました", expect.stringContaining("リマインド")),
  );
});

it("設定画面を閉じた後に失敗しても知らせ、開いている動画はそのままにする", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  (AsyncStorage.multiRemove as jest.Mock).mockRejectedValueOnce(new Error("disk"));
  openConfirmation().find((b) => b.style === "destructive")?.onPress?.();
  screen.unmount();

  await waitFor(() => expect(alertSpy).toHaveBeenLastCalledWith("削除できませんでした", expect.any(String)));
  expect(usePracticeStore.getState().loadedVideoId).toBe("abc123def45");
});

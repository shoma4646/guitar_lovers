import type { ReactNode } from "react";
import { Alert } from "react-native";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getPracticeSettings, updatePracticeSettings } from "@/shared/services/storage";
import { usePracticeSettings } from "../usePracticeSettings";

jest.mock("@/shared/services/storage", () => ({
  getPracticeSettings: jest.fn(),
  updatePracticeSettings: jest.fn(),
  StorageValidationError: class extends Error {},
}));

const get = getPracticeSettings as jest.Mock;
const save = updatePracticeSettings as jest.Mock;

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => usePracticeSettings(), { wrapper });
}

beforeEach(() => {
  jest.clearAllMocks();
  get.mockResolvedValue({ loopGapSec: 1, countsLoops: false });
  save.mockImplementation(async (patch) => ({ loopGapSec: 1, countsLoops: false, ...patch }));
});

describe("usePracticeSettings", () => {
  it("一部だけを変えて保存し、残りは保存済みの値を保つ", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.settings.loopGapSec).toBe(1));

    act(() => result.current.updateSettings({ loopGapSec: 3 }));

    await waitFor(() => expect(result.current.settings).toEqual({ loopGapSec: 3, countsLoops: false }));
    expect(save.mock.calls[0][0]).toEqual({ loopGapSec: 3 });
  });

  it("保存済みの設定を読めていない間に変えても、ほかの設定を既定値で上書きしない", async () => {
    get.mockReturnValue(new Promise(() => {}));
    const { result } = setup();

    act(() => result.current.updateSettings({ loopGapSec: 3 }));

    expect(result.current.settings.loopGapSec).toBe(0);
    await waitFor(() => expect(result.current.settings).toEqual({ loopGapSec: 3, countsLoops: false }));
  });

  it("保存に失敗したら知らせて、保存済みの値へ戻す", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
    save.mockRejectedValue(new Error("保存できない"));
    const { result } = setup();
    await waitFor(() => expect(result.current.settings.loopGapSec).toBe(1));

    act(() => result.current.updateSettings({ loopGapSec: 3 }));

    await waitFor(() => expect(alert).toHaveBeenCalled());
    await waitFor(() => expect(result.current.settings.loopGapSec).toBe(1));
  });
});

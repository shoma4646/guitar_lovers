import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { AccessibilityInfo, Alert } from "react-native";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import { SCHEMA_VERSION, STORAGE_KEYS, getFavoriteVideos, getRecentVideos } from "@/shared/services/storage";
import type { FavoriteVideo, RecentVideo } from "@/shared/types/models";
import { FavoritesTab } from "../FavoritesTab";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);
jest.mock("expo-crypto", () => ({ randomUUID: () => "new-favorite-id" }));
jest.mock("@/features/practice/hooks/useConfirmPhraseSwitch", () => ({
  useConfirmPhraseSwitch: () => jest.fn(),
}));

const FAVORITES: FavoriteVideo[] = [
  { id: "f1", videoId: "aaaaaaaaaa1", title: "一本目", addedAt: "2026-09-03T00:00:00.000Z" },
  { id: "f2", videoId: "bbbbbbbbbb2", title: "二本目", addedAt: "2026-09-02T00:00:00.000Z" },
  { id: "f3", videoId: "cccccccccc3", title: "三本目", addedAt: "2026-09-01T00:00:00.000Z" },
];

const RECENTS: RecentVideo[] = [
  { videoId: "bbbbbbbbbb2", title: "二本目", lastWatchedAt: "2026-09-05T00:00:00.000Z" },
  { videoId: "dddddddddd4", title: "未登録の動画", lastWatchedAt: "2026-09-04T00:00:00.000Z" },
];

let client: QueryClient | undefined;

async function renderTab(favorites: FavoriteVideo[], recents: RecentVideo[] = []) {
  await AsyncStorage.multiSet([
    [STORAGE_KEYS.SCHEMA_VERSION, String(SCHEMA_VERSION)],
    [STORAGE_KEYS.FAVORITE_VIDEOS, JSON.stringify(favorites)],
    [STORAGE_KEYS.RECENT_VIDEOS, JSON.stringify(recents)],
  ]);
  client = createTestQueryClient();
  render(
    <QueryClientProvider client={client}>
      <FavoritesTab />
    </QueryClientProvider>,
  );
  await waitFor(() => {
    expect(screen.queryByTestId("favorites-loading")).toBeNull();
    expect(screen.queryByTestId("recents-loading")).toBeNull();
  });
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setImmediate(resolve));
  });
}

function favoriteCard(title: string) {
  return screen.getByRole("button", { name: new RegExp(`^${title}を再生`) });
}

function starIconNames(card: ReturnType<typeof favoriteCard>): string[] {
  return within(card)
    .UNSAFE_queryAllByProps({ size: 22 })
    .map((icon) => icon.props.name)
    .filter((name): name is string => typeof name === "string");
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

afterEach(() => {
  client?.clear();
  client = undefined;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("お気に入りの★の形", () => {
  it("お気に入りに入っている動画は塗りの星、入っていない動画は輪郭だけの星で区別する", async () => {
    await renderTab(FAVORITES, RECENTS);

    expect(starIconNames(favoriteCard("二本目"))).toContain("star");
    expect(starIconNames(favoriteCard("未登録の動画"))).toContain("star-outline");
    expect(starIconNames(favoriteCard("未登録の動画"))).not.toContain("star");
  });
});

describe("お気に入りが0件のとき", () => {
  it("空状態に追加の方法を書く", async () => {
    await renderTab([], RECENTS);

    expect(screen.getByText("最近見た動画の☆を押すとここに追加されます")).toBeTruthy();
    expect(screen.queryByText("お気に入りはありません")).toBeNull();
  });
});

describe("お気に入りから外したときの取り消し", () => {
  it("外すと「元に戻す」付きの知らせを読み上げ、押すと元の位置に戻る", async () => {
    const announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await renderTab(FAVORITES);

    fireEvent.press(within(favoriteCard("二本目")).getByLabelText("お気に入りから削除"), {
      stopPropagation: () => {},
    });
    await flush();

    expect((await getFavoriteVideos()).map((f) => f.id)).toEqual(["f1", "f3"]);
    const toast = screen.getByTestId("undo-toast");
    expect(within(toast).getByText("「二本目」をお気に入りから外しました")).toBeTruthy();
    expect(announceSpy).toHaveBeenCalledTimes(1);
    expect(announceSpy).toHaveBeenCalledWith("「二本目」をお気に入りから外しました");

    fireEvent.press(within(toast).getByRole("button", { name: "元に戻す" }));
    await flush();

    expect(await getFavoriteVideos()).toEqual(FAVORITES);
    expect(screen.queryByTestId("undo-toast")).toBeNull();
    expect(
      screen.getAllByRole("button", { name: /を再生/ }).map((card) => card.props.accessibilityLabel.split("を再生")[0]),
    ).toEqual(["一本目", "二本目", "三本目"]);
  });

  it("外した動画を最近見ていれば最近見た動画へ移り、元に戻すと同じお気に入り（追加日時ごと）が元の位置に戻る", async () => {
    await renderTab(FAVORITES, RECENTS);

    fireEvent.press(within(favoriteCard("二本目")).getByLabelText("お気に入りから削除"), { stopPropagation: () => {} });
    await flush();
    expect(starIconNames(favoriteCard("二本目"))).toContain("star-outline");
    fireEvent.press(within(screen.getByTestId("undo-toast")).getByRole("button", { name: "元に戻す" }));
    await flush();

    expect(await getFavoriteVideos()).toEqual(FAVORITES);
    expect(starIconNames(favoriteCard("二本目"))).toContain("star");
  });

  it("元に戻さないまま時間がたつと知らせが消え、外したままになる", async () => {
    await renderTab(FAVORITES);
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick", "queueMicrotask"] });

    fireEvent.press(within(favoriteCard("二本目")).getByLabelText("お気に入りから削除"), {
      stopPropagation: () => {},
    });
    await flush();
    expect(screen.getByTestId("undo-toast")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(6000);
    });

    expect(screen.queryByTestId("undo-toast")).toBeNull();
    expect((await getFavoriteVideos()).map((f) => f.id)).toEqual(["f1", "f3"]);
  });
});

describe("スクリーンリーダー利用時の取り消し", () => {
  async function removeSecond() {
    fireEvent.press(within(favoriteCard("二本目")).getByLabelText("お気に入りから削除"), {
      stopPropagation: () => {},
    });
    await flush();
  }

  it("スクリーンリーダーが有効なら、時間がたっても「元に戻す」の知らせを消さない", async () => {
    jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
    await renderTab(FAVORITES);
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick", "queueMicrotask"] });

    await removeSecond();
    act(() => {
      jest.advanceTimersByTime(60_000);
    });

    expect(screen.getByTestId("undo-toast")).toBeTruthy();
    fireEvent.press(within(screen.getByTestId("undo-toast")).getByRole("button", { name: "元に戻す" }));
    await flush();
    expect(await getFavoriteVideos()).toEqual(FAVORITES);
  });

  it("スクリーンリーダーが無効なら、5秒で知らせを消す", async () => {
    jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
    await renderTab(FAVORITES);
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick", "queueMicrotask"] });

    await removeSecond();
    act(() => {
      jest.advanceTimersByTime(4999);
    });
    expect(screen.getByTestId("undo-toast")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId("undo-toast")).toBeNull();
  });

  it("OSが推奨する待ち時間が5秒より長ければ、その時間まで知らせを残す", async () => {
    jest.spyOn(AccessibilityInfo, "getRecommendedTimeoutMillis").mockResolvedValue(20_000);
    await renderTab(FAVORITES);
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick", "queueMicrotask"] });

    await removeSecond();
    act(() => {
      jest.advanceTimersByTime(19_999);
    });
    expect(screen.getByTestId("undo-toast")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId("undo-toast")).toBeNull();
  });

  it("知らせを出したら「元に戻す」へ読み上げのフォーカスを移す", async () => {
    const focusSpy = jest.spyOn(AccessibilityInfo, "setAccessibilityFocus");
    await renderTab(FAVORITES);
    focusSpy.mockClear();

    await removeSecond();

    expect(focusSpy).toHaveBeenCalledTimes(1);
  });
});

describe("最近見た動画の並び", () => {
  const recent = (n: number): RecentVideo => ({
    videoId: `recent0000${n}`,
    title: `最近${n}`,
    lastWatchedAt: "2026-09-05T00:00:00.000Z",
  });

  it("お気に入りを除いた3件だけを出し、残りは「もっと見る」のシートで出す", async () => {
    await renderTab(FAVORITES, [RECENTS[0], ...[1, 2, 3, 4].map(recent)]);

    expect(screen.getAllByRole("button", { name: /^二本目を再生/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^最近3を再生/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^最近4を再生/ })).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "最近見た動画をもっと見る。全4件" }));
    expect(screen.getByRole("button", { name: /^最近4を再生/ })).toBeTruthy();
  });

  it("最近見た動画をお気に入りに追加すると、お気に入りへ移って読み上げる", async () => {
    const announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await renderTab(FAVORITES, [RECENTS[1]]);
    fireEvent.press(within(favoriteCard("未登録の動画")).getByLabelText("お気に入りに追加"), {
      stopPropagation: () => {},
    });
    await waitFor(() => expect(starIconNames(favoriteCard("未登録の動画"))).toContain("star"));

    expect(announceSpy).toHaveBeenCalledWith("お気に入りに追加しました");
  });

  it("3件以下なら「もっと見る」を出さず、すべてお気に入りならそう書く", async () => {
    await renderTab(FAVORITES, [RECENTS[0]]);
    expect(screen.queryByRole("button", { name: /もっと見る/ })).toBeNull();
    expect(screen.getByText("最近見た動画は、すべてお気に入りに入っています")).toBeTruthy();
  });
});

describe("最近見た動画の履歴を消す", () => {
  it("カードの長押しで1件だけ消え、元に戻せる", async () => {
    await renderTab([], RECENTS);
    fireEvent(favoriteCard("二本目"), "longPress");
    await flush();
    expect(screen.queryByRole("button", { name: /^二本目を再生/ })).toBeNull();
    expect(await getRecentVideos()).toEqual([RECENTS[1]]);

    const toast = screen.getByTestId("undo-toast");
    expect(within(toast).getByText("「二本目」を履歴から消しました")).toBeTruthy();
    fireEvent.press(within(toast).getByRole("button", { name: "元に戻す" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /^二本目を再生/ })).toBeTruthy());
    expect(await getRecentVideos()).toEqual(RECENTS);
  });

  it("読み上げの操作でも消せる。お気に入りのカードには出さない", async () => {
    await renderTab(FAVORITES, RECENTS);
    expect(favoriteCard("一本目").props.accessibilityActions).toHaveLength(1);
    fireEvent(favoriteCard("未登録の動画"), "accessibilityAction", { nativeEvent: { actionName: "removeRecent" } });
    await flush();
    expect(screen.queryByRole("button", { name: /^未登録の動画を再生/ })).toBeNull();
  });

  it("履歴を消すのは確認してから。お気に入りは残り、直前の1件の取り消しも受け付けない", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderTab(FAVORITES, RECENTS);
    fireEvent(favoriteCard("未登録の動画"), "longPress");
    await flush();
    fireEvent.press(screen.getByRole("button", { name: "最近見た動画の履歴を消す" }));
    expect(await getRecentVideos()).toHaveLength(1);

    const buttons = alertSpy.mock.calls[0][2] ?? [];
    await act(async () => buttons.find((b) => b.style === "destructive")?.onPress?.());
    await waitFor(() => expect(screen.getByText("最近視聴した動画はありません")).toBeTruthy());
    expect(await getRecentVideos()).toEqual([]);
    expect(await getFavoriteVideos()).toEqual(FAVORITES);
    expect(screen.queryByTestId("undo-toast")).toBeNull();
  });

  it("履歴を消しても、外したばかりのお気に入りは元に戻せる", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderTab(FAVORITES, RECENTS);
    fireEvent.press(within(favoriteCard("一本目")).getByLabelText("お気に入りから削除"), { stopPropagation: () => {} });
    await flush();
    fireEvent.press(screen.getByRole("button", { name: "最近見た動画の履歴を消す" }));
    const buttons = alertSpy.mock.calls[0][2] ?? [];
    await act(async () => buttons.find((b) => b.style === "destructive")?.onPress?.());

    fireEvent.press(within(screen.getByTestId("undo-toast")).getByRole("button", { name: "元に戻す" }));
    await flush();
    expect(await getFavoriteVideos()).toEqual(FAVORITES);
  });

  it("「もっと見る」のシートの中でも消して戻せ、最後の1件を消すとシートを閉じる", async () => {
    const many = [1, 2, 3, 4].map((n) => ({
      videoId: `sheetvideo${n}`,
      title: `動画${n}`,
      lastWatchedAt: `2026-09-0${9 - n}T00:00:00.000Z`,
    }));
    await renderTab([], many);
    fireEvent.press(screen.getByRole("button", { name: /もっと見る/ }));
    const lastCard = (title: string) => screen.getAllByRole("button", { name: new RegExp(`^${title}を再生`) }).at(-1)!;

    fireEvent(lastCard("動画4"), "longPress");
    await flush();
    fireEvent.press(within(screen.getByTestId("undo-toast")).getByRole("button", { name: "元に戻す" }));
    await flush();
    expect(await getRecentVideos()).toEqual(many);

    for (const { title } of many) {
      fireEvent(lastCard(title), "longPress");
      await flush();
    }
    expect(screen.queryByRole("header", { name: "最近見た動画" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "閉じる" })).toBeNull();
    expect(screen.getByTestId("undo-toast")).toBeTruthy();
  });
});

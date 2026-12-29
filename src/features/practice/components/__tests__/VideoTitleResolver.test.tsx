import { QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import { useRecentVideos } from "@/features/practice/api/useRecentVideos";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import {
  addFavoriteVideo,
  addRecentVideo,
  getFavoriteVideos,
  getPracticePhrases,
  getRecentVideos,
  savePracticePhrase,
} from "@/shared/services/storage";
import { usePracticeStore } from "@/stores/practice";
import { RecentVideoRecorder } from "../RecentVideoRecorder";
import { VideoTitleResolver } from "../VideoTitleResolver";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
const mockFetchVideoTitle = jest.fn<Promise<string>, [string]>();
jest.mock("@/features/practice/services/fetchVideoTitle", () => ({
  fetchVideoTitle: (videoId: string) => mockFetchVideoTitle(videoId),
}));

const ID = "abc123def45";
const OTHER = "zyx987wvu65";
const PROVISIONAL = `YouTube動画 (${ID})`;
const NOW = "2026-12-01T03:00:00.000Z";

const phrase = (id: string, videoId: string, videoTitle: string) => ({
  id,
  videoId,
  videoTitle,
  name: id,
  startSec: 1,
  endSec: 5,
  initialBpm: 80,
  targetBpm: 100,
  playbackRate: 1 as const,
  createdAt: NOW,
  updatedAt: NOW,
});

function RecentTitles() {
  const { data = [] } = useRecentVideos();
  return <Text>{data.map((v) => v.title).join(",")}</Text>;
}

function renderResolver() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <RecentVideoRecorder />
      <VideoTitleResolver />
      <RecentTitles />
    </QueryClientProvider>,
  );
}

const initialState = usePracticeStore.getState();
const store = () => usePracticeStore.getState();

/** 取得や保存の続きの処理を最後まで進める */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

beforeEach(async () => {
  usePracticeStore.setState(initialState, true);
  await AsyncStorage.clear();
  mockFetchVideoTitle.mockReset();
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

it("仮の名前で開くと、画面・最近見た動画・お気に入り・フレーズに残るその動画の仮の名前を置き換える", async () => {
  mockFetchVideoTitle.mockResolvedValue("本当の名前");
  await addFavoriteVideo({ id: "f1", videoId: ID, title: PROVISIONAL, addedAt: NOW });
  await savePracticePhrase(phrase("p1", ID, PROVISIONAL));
  await savePracticePhrase(phrase("p3", OTHER, `YouTube動画 (${OTHER})`));
  renderResolver();

  act(() => store().loadVideo(ID, PROVISIONAL));

  expect(await screen.findByText("本当の名前")).toBeOnTheScreen();
  expect(store().videoTitle).toBe("本当の名前");
  expect((await getRecentVideos())[0].title).toBe("本当の名前");
  expect((await getFavoriteVideos())[0].title).toBe("本当の名前");
  expect((await getPracticePhrases()).map((p) => [p.id, p.videoTitle])).toEqual([
    ["p3", `YouTube動画 (${OTHER})`],
    ["p1", "本当の名前"],
  ]);
});

it("動画の読み込みは名前の取得を待たず、取得できなければ仮の名前のまま使う", async () => {
  mockFetchVideoTitle.mockRejectedValue(new Error("offline"));
  renderResolver();

  act(() => store().loadVideo(ID, PROVISIONAL));
  expect(store()).toMatchObject({ loadedVideoId: ID, videoTitle: PROVISIONAL });
  await settle();

  expect(store()).toMatchObject({ loadedVideoId: ID, videoTitle: PROVISIONAL });
  expect((await getRecentVideos())[0].title).toBe(PROVISIONAL);
});

it("取得に失敗した動画は、次に開いたときにもう一度調べる", async () => {
  mockFetchVideoTitle.mockRejectedValueOnce(new Error("offline")).mockResolvedValue("本当の名前");
  renderResolver();

  act(() => store().loadVideo(ID, PROVISIONAL));
  await settle();
  act(() => store().loadVideo(OTHER, "別の動画"));
  act(() => store().loadVideo(ID, PROVISIONAL));

  await waitFor(() => expect(store().videoTitle).toBe("本当の名前"));
});

it("名前が付いている動画では問い合わせない", async () => {
  renderResolver();

  act(() => store().loadVideo(ID, "メニュー集の動画"));
  await settle();

  expect(mockFetchVideoTitle).not.toHaveBeenCalled();
});

it("取得中に別の動画へ切り替えたら、開いている動画の名前は変えず、前の動画の記録だけを置き換える", async () => {
  let respond: (title: string) => void = () => {};
  mockFetchVideoTitle.mockReturnValue(new Promise((resolve) => (respond = resolve)));
  renderResolver();
  act(() => store().loadVideo(ID, PROVISIONAL));
  act(() => store().loadVideo(OTHER, "別の動画"));
  await settle();

  await act(async () => respond("本当の名前"));
  await settle();

  expect(store().videoTitle).toBe("別の動画");
  expect((await getRecentVideos()).map((v) => v.title)).toEqual(["別の動画", "本当の名前"]);
});

it("取得中に最近見た動画から消した動画は、名前が分かっても戻さない", async () => {
  let respond: (title: string) => void = () => {};
  mockFetchVideoTitle.mockReturnValue(new Promise((resolve) => (respond = resolve)));
  renderResolver();
  act(() => store().loadVideo(ID, PROVISIONAL));
  await settle();
  await AsyncStorage.clear();

  await act(async () => respond("本当の名前"));
  await settle();

  expect(await getRecentVideos()).toEqual([]);
});

it("取得に失敗した動画を、閉じずに同じURLから開き直してももう一度調べる", async () => {
  mockFetchVideoTitle.mockRejectedValueOnce(new Error("offline")).mockResolvedValue("本当の名前");
  renderResolver();
  act(() => store().loadVideo(ID, PROVISIONAL));
  await settle();

  act(() => store().loadVideo(ID, PROVISIONAL));

  await waitFor(() => expect(store().videoTitle).toBe("本当の名前"));
});

it.each(["最近見た動画", "お気に入り", "フレーズ"])(
  "%sに名前が残っている動画は、通信できないときに仮の名前で開き直しても名前を失わない",
  async (place) => {
    mockFetchVideoTitle.mockRejectedValue(new Error("offline"));
    if (place === "最近見た動画") await addRecentVideo({ videoId: ID, title: "本当の名前", lastWatchedAt: NOW });
    if (place === "お気に入り") await addFavoriteVideo({ id: "f1", videoId: ID, title: "本当の名前", addedAt: NOW });
    if (place === "フレーズ") await savePracticePhrase(phrase("p1", ID, "本当の名前"));
    renderResolver();

    act(() => store().loadVideo(ID, PROVISIONAL));
    await settle();

    expect(store().videoTitle).toBe("本当の名前");
    expect((await getRecentVideos())[0].title).toBe("本当の名前");
    expect(mockFetchVideoTitle).not.toHaveBeenCalled();
  },
);

it("取得中に、メニュー集などから同じ動画を名前付きで開いたら、その名前を残す", async () => {
  let respond: (title: string) => void = () => {};
  mockFetchVideoTitle.mockReturnValue(new Promise((resolve) => (respond = resolve)));
  renderResolver();
  act(() => store().loadVideo(ID, PROVISIONAL));
  await settle();
  act(() => store().loadVideo(ID, "メニュー集の名前"));

  await act(async () => respond("本当の名前"));
  await settle();

  expect(store().videoTitle).toBe("メニュー集の名前");
});

it("一度分かった名前は、古い仮の名前で開き直しても問い合わせずに使う", async () => {
  mockFetchVideoTitle.mockResolvedValue("本当の名前");
  renderResolver();
  act(() => store().loadVideo(ID, PROVISIONAL));
  await waitFor(() => expect(store().videoTitle).toBe("本当の名前"));

  act(() => store().loadVideo(ID, PROVISIONAL));
  await waitFor(() => expect(store().videoTitle).toBe("本当の名前"));

  await settle();
  expect(mockFetchVideoTitle).toHaveBeenCalledTimes(1);
});

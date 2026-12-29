import { createRef } from "react";
import { Linking, StyleSheet } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import type WebView from "react-native-webview";
import { YOUTUBE_EMBED_ORIGIN } from "@/features/practice/lib/youtubeHtml";
import { VideoPlayerCard } from "../VideoPlayerCard";

type MockWebViewProps = {
  thirdPartyCookiesEnabled?: boolean;
  allowsLinkPreview?: boolean;
  allowsFullscreenVideo?: boolean;
  onLoadStart?: (event: { nativeEvent: { url: string } }) => void;
  onMessage?: (event: { nativeEvent: { data: string; url: string } }) => void;
  onError?: () => void;
  mediaCapturePermissionGrantType?: string;
  source?: { html?: string; baseUrl?: string };
  originWhitelist?: string[];
  onShouldStartLoadWithRequest?: (req: { url: string; isTopFrame?: boolean }) => boolean;
  onOpenWindow?: (event: { nativeEvent: { targetUrl: string } }) => void;
};
const mockWebView: { props: MockWebViewProps | null; stopLoading: jest.Mock } = {
  props: null,
  stopLoading: jest.fn(),
};
jest.mock("react-native-webview", () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    default: forwardRef(function MockWebView(props: MockWebViewProps, ref) {
      mockWebView.props = props;
      useImperativeHandle(ref, () => ({ stopLoading: mockWebView.stopLoading }));
      return null;
    }),
  };
});

const mockWindow = { width: 393, height: 852, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));

function renderCard({
  isLoading = false,
  compact,
  maxHeight,
}: { isLoading?: boolean; compact?: boolean; maxHeight?: number } = {}) {
  const onTimeUpdate = jest.fn();
  const onPlayerReady = jest.fn();
  const onDurationKnown = jest.fn();
  const onPlayerError = jest.fn();
  const onUnexpectedNavigation = jest.fn();
  const onProcessGone = jest.fn();
  const onPlayingChange = jest.fn();
  const onRateChange = jest.fn();
  const ref = createRef<WebView>();
  render(
    <VideoPlayerCard
      ref={ref}
      videoId="abc123def45"
      isLoading={isLoading}
      compact={compact}
      maxHeight={maxHeight}
      onTimeUpdate={onTimeUpdate}
      onPlayerReady={onPlayerReady}
      onDurationKnown={onDurationKnown}
      onPlayerError={onPlayerError}
      onUnexpectedNavigation={onUnexpectedNavigation}
      onProcessGone={onProcessGone}
      onPlayingChange={onPlayingChange}
      onRateChange={onRateChange}
      onLoopCompleted={jest.fn()}
    />,
  );
  return {
    onTimeUpdate,
    onPlayerReady,
    onDurationKnown,
    onPlayerError,
    onUnexpectedNavigation,
    onPlayingChange,
    onRateChange,
    ref,
  };
}

function loadStart(url: string) {
  if (!mockWebView.props?.onLoadStart) throw new Error("WebViewにonLoadStartが渡されていない");
  const { onLoadStart } = mockWebView.props;
  act(() => onLoadStart({ nativeEvent: { url } }));
}

function receiveMessage(payload: object, url: string = `${YOUTUBE_EMBED_ORIGIN}/`) {
  if (!mockWebView.props?.onMessage) throw new Error("WebViewにonMessageが渡されていない");
  const { onMessage } = mockWebView.props;
  act(() => onMessage({ nativeEvent: { data: JSON.stringify(payload), url } }));
}

beforeEach(() => {
  mockWindow.width = 393;
  mockWindow.height = 852;
  mockWebView.props = null;
  mockWebView.stopLoading.mockClear();
});

describe("VideoPlayerCard の長押しの守り", () => {
  it("リンクの長押しでOS標準のプレビューを出さない（許可リストを通らずに読み込まれるため）", () => {
    renderCard();

    expect(mockWebView.props?.allowsLinkPreview).toBe(false);
  });
});

describe("VideoPlayerCard の全画面再生", () => {
  it("全画面再生を許可しない（Androidの戻る操作が、全画面の解除ではなく動画を閉じる操作になるため）", () => {
    renderCard();

    expect(mockWebView.props?.allowsFullscreenVideo ?? false).toBe(false);
  });
});

describe("VideoPlayerCard の Cookie の扱い", () => {
  it("YouTube・広告のサードパーティ Cookie を受け付けない（Android の既定は受け付けるため）", () => {
    renderCard();

    expect(mockWebView.props?.thirdPartyCookiesEnabled).toBe(false);
  });
});

describe("VideoPlayerCard の大きさ", () => {
  function frameSize(): { width: unknown; height: unknown } {
    const { width, height } = StyleSheet.flatten(screen.getByTestId("video-player-frame").props.style);
    return { width, height };
  }

  it("縦に余裕が無い画面では、高さを画面の3割までに抑える。通常は幅に対して16:9のまま", () => {
    mockWindow.width = 430;
    mockWindow.height = 780;
    renderCard();
    expect(frameSize().height).toBe(242);
    screen.unmount();

    renderCard({ compact: true });
    expect(frameSize()).toEqual({ width: 430, height: 234 });
  });

  it("縦に余裕が無くても、YouTubeの埋め込みプレイヤーの最小の高さ200は下回らない", () => {
    mockWindow.width = 375;
    mockWindow.height = 600;
    renderCard({ compact: true });

    expect(frameSize().height).toBe(200);
  });

  it("幅320の端末でも、YouTubeの埋め込みプレイヤーの最小サイズ（200×200）を下回らない", () => {
    mockWindow.width = 320;
    renderCard();

    const { width, height } = frameSize();
    expect(width).toBe(320);
    expect(height).toBeGreaterThanOrEqual(200);
  });

  it.each([
    [375, 211],
    [390, 219],
  ])("幅%iでは今までどおり16:9の高さ%iになる", (screenWidth, expectedHeight) => {
    mockWindow.width = screenWidth;
    renderCard();

    expect(frameSize()).toEqual({ width: screenWidth, height: expectedHeight });
  });

  it("広い画面では幅を600までにし、渡された上限まで高さを抑える。最小の高さ200は下回らない", () => {
    Object.assign(mockWindow, { width: 1280, height: 800 });
    renderCard();
    expect(frameSize()).toEqual({ width: 600, height: 338 });
    screen.unmount();

    renderCard({ maxHeight: 250 });
    expect(frameSize()).toEqual({ width: 600, height: 250 });
    screen.unmount();

    renderCard({ maxHeight: 180 });
    expect(frameSize().height).toBe(200);
  });
});

describe("VideoPlayerCard の事後の遷移の守り", () => {
  it("プレイヤー枠でyoutube.comの読み込みが始まったら、読み込みを止めてプレイヤーの作り直しを求める", () => {
    const { onUnexpectedNavigation } = renderCard();

    loadStart("https://www.youtube.com/watch?v=x");

    expect(mockWebView.stopLoading).toHaveBeenCalledTimes(1);
    expect(onUnexpectedNavigation).toHaveBeenCalledTimes(1);
  });

  it.each(["about:blank", YOUTUBE_EMBED_ORIGIN, `${YOUTUBE_EMBED_ORIGIN}/`])(
    "プレイヤーHTMLの読み込み（%s）では何もしない",
    (url) => {
      const { onUnexpectedNavigation } = renderCard();

      loadStart(url);

      expect(mockWebView.stopLoading).not.toHaveBeenCalled();
      expect(onUnexpectedNavigation).not.toHaveBeenCalled();
    },
  );

  it("呼び出し側から渡したrefにも同じWebViewが渡る", () => {
    const { ref } = renderCard();

    expect(ref.current?.stopLoading).toBe(mockWebView.stopLoading);
  });
});

describe("VideoPlayerCard のプレイヤーからの知らせの振り分け", () => {
  it("再生位置の知らせは、再生位置のコールバックだけにその値を渡す", () => {
    const { onTimeUpdate, onPlayerReady, onPlayerError } = renderCard();

    receiveMessage({ type: "time", currentTime: 12.5 });

    expect(onTimeUpdate).toHaveBeenCalledTimes(1);
    expect(onTimeUpdate).toHaveBeenCalledWith(12.5);
    expect(onPlayerReady).not.toHaveBeenCalled();
    expect(onPlayerError).not.toHaveBeenCalled();
  });

  it("準備完了の知らせは、準備完了のコールバックだけに動画の長さを渡す", () => {
    const { onTimeUpdate, onPlayerReady, onPlayerError } = renderCard();

    receiveMessage({ type: "ready", duration: 245 });

    expect(onPlayerReady).toHaveBeenCalledTimes(1);
    expect(onPlayerReady).toHaveBeenCalledWith(245);
    expect(onTimeUpdate).not.toHaveBeenCalled();
    expect(onPlayerError).not.toHaveBeenCalled();
  });

  it("長さ0の準備完了の知らせは、準備完了のコールバックへ長さ不明（null）として渡す", () => {
    const { onPlayerReady, onDurationKnown } = renderCard();

    receiveMessage({ type: "ready", duration: 0 });

    expect(onPlayerReady).toHaveBeenCalledWith(null);
    expect(onDurationKnown).not.toHaveBeenCalled();
  });

  it("後から届いた長さの知らせは、長さのコールバックだけにその値を渡す", () => {
    const { onPlayerReady, onDurationKnown } = renderCard();

    receiveMessage({ type: "duration", duration: 245 });

    expect(onDurationKnown).toHaveBeenCalledWith(245);
    expect(onPlayerReady).not.toHaveBeenCalled();
  });

  it("エラーの知らせは、エラーのコールバックだけにそのコードを渡す", () => {
    const { onTimeUpdate, onPlayerReady, onPlayerError } = renderCard();

    receiveMessage({ type: "error", code: 150 });

    expect(onPlayerError).toHaveBeenCalledTimes(1);
    expect(onPlayerError).toHaveBeenCalledWith(150);
    expect(onTimeUpdate).not.toHaveBeenCalled();
    expect(onPlayerReady).not.toHaveBeenCalled();
  });

  it.each([true, false])("再生状態の知らせ（%s）は、再生状態のコールバックだけにその値を渡す", (playing) => {
    const { onTimeUpdate, onPlayerReady, onPlayerError, onPlayingChange } = renderCard();

    receiveMessage({ type: "state", playing });

    expect(onPlayingChange).toHaveBeenCalledTimes(1);
    expect(onPlayingChange).toHaveBeenCalledWith(playing);
    expect(onTimeUpdate).not.toHaveBeenCalled();
    expect(onPlayerReady).not.toHaveBeenCalled();
    expect(onPlayerError).not.toHaveBeenCalled();
  });

  it("再生速度の知らせは、再生速度のコールバックに渡す", () => {
    const { onRateChange, onPlayingChange } = renderCard();
    receiveMessage({ type: "rate", rate: 0.5 });
    expect(onRateChange).toHaveBeenCalledWith(0.5);
    expect(onPlayingChange).not.toHaveBeenCalled();
  });

  it.each([
    { type: "time", currentTime: 12.5 },
    { type: "ready", duration: 245 },
    { type: "duration", duration: 245 },
    { type: "error", code: 150 },
    { type: "state", playing: true },
  ])("プレイヤーHTML以外のページ（m.youtube.com）から届いた知らせ（%o）は捨てる", (payload) => {
    const { onTimeUpdate, onPlayerReady, onDurationKnown, onPlayerError, onPlayingChange } = renderCard();

    receiveMessage(payload, "https://m.youtube.com/watch?v=abc123def45");

    expect(onTimeUpdate).not.toHaveBeenCalled();
    expect(onPlayerReady).not.toHaveBeenCalled();
    expect(onDurationKnown).not.toHaveBeenCalled();
    expect(onPlayerError).not.toHaveBeenCalled();
    expect(onPlayingChange).not.toHaveBeenCalled();
  });

  it("WebView自体の読み込みに失敗したら、エラーコード-1を渡す", () => {
    const { onTimeUpdate, onPlayerReady, onPlayerError } = renderCard();
    if (!mockWebView.props?.onError) throw new Error("WebViewにonErrorが渡されていない");
    const { onError } = mockWebView.props;

    act(() => onError());

    expect(onPlayerError).toHaveBeenCalledTimes(1);
    expect(onPlayerError).toHaveBeenCalledWith(-1);
    expect(onTimeUpdate).not.toHaveBeenCalled();
    expect(onPlayerReady).not.toHaveBeenCalled();
  });
});

describe("VideoPlayerCard の読み込み中の表示", () => {
  it("準備前は枠に「動画を読み込み中」を重ね、読み上げにも同じ言葉を渡す", () => {
    renderCard({ isLoading: true });

    expect(screen.getByLabelText("動画を読み込み中")).toBeTruthy();
  });

  it("準備ができたら読み込み中の表示を出さない", () => {
    renderCard({ isLoading: false });

    expect(screen.queryByLabelText("動画を読み込み中")).toBeNull();
  });
});

describe("VideoPlayerCard の端末機能の権限", () => {
  it("プレイヤーのページからのマイク・カメラ要求を確認なしで拒否する", () => {
    renderCard();

    expect(mockWebView.props?.mediaCapturePermissionGrantType).toBe("deny");
  });
});

describe("VideoPlayerCard の外部リンクの守りの配線", () => {
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    // jest-expo では Linking.openURL が元から jest.fn のため、spyOn は同じ関数を返し呼び出し記録が前のテストから残る
    openURL = jest.spyOn(Linking, "openURL").mockClear().mockResolvedValue(true);
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function shouldStartLoad(url: string): boolean {
    if (!mockWebView.props?.onShouldStartLoadWithRequest) {
      throw new Error("WebViewにonShouldStartLoadWithRequestが渡されていない");
    }
    return mockWebView.props.onShouldStartLoadWithRequest({ url, isTopFrame: true });
  }

  function openWindow(targetUrl: string) {
    if (!mockWebView.props?.onOpenWindow) throw new Error("WebViewにonOpenWindowが渡されていない");
    const { onOpenWindow } = mockWebView.props;
    act(() => onOpenWindow({ nativeEvent: { targetUrl } }));
  }

  it.each(["about:blank", `${YOUTUBE_EMBED_ORIGIN}/`])("プレイヤーHTMLの読み込み（%s）は枠の中で許可する", (url) => {
    renderCard();

    expect(shouldStartLoad(url)).toBe(true);
    expect(openURL).not.toHaveBeenCalled();
  });

  it("YouTubeの動画ページへの遷移は枠の中では読み込まず、外部で1回だけ開く", () => {
    renderCard();

    expect(shouldStartLoad("https://www.youtube.com/watch?v=abc123def45")).toBe(false);
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith("https://www.youtube.com/watch?v=abc123def45");
  });

  it("許可していないサイトへの遷移は枠の中でも外部でも開かない", () => {
    renderCard();

    expect(shouldStartLoad("https://example.com")).toBe(false);
    expect(openURL).not.toHaveBeenCalled();
  });

  it("すべてのURLを遷移の判定に回す（許可リストを外れたURLはライブラリが判定を通さず外部アプリで開くため）", () => {
    renderCard();

    expect(mockWebView.props?.originWhitelist).toEqual(["*"]);
  });

  it("新しいウインドウで開くリンクは、許可リスト内のURLなら外部で開く", () => {
    renderCard();

    openWindow("https://www.youtube.com/watch?v=abc123def45");

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith("https://www.youtube.com/watch?v=abc123def45");
  });

  it.each(["https://example.com", "tel:0120000000"])("新しいウインドウで開くリンクでも、%s は開かない", (url) => {
    renderCard();

    openWindow(url);

    expect(openURL).not.toHaveBeenCalled();
  });

  it("プレイヤーHTMLを埋め込みのoriginを基準URLにして読み込む（無いとYouTubeが埋め込みを拒否するため）", () => {
    renderCard();

    expect(mockWebView.props?.source).toEqual({
      html: expect.stringContaining("iframe_api"),
      baseUrl: YOUTUBE_EMBED_ORIGIN,
    });
  });
});

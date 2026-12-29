/**
 * YouTube動画プレイヤーカード
 *
 * WebViewのrefはPracticeTab側で所有し（sendToPlayerで使うため）、
 * このコンポーネントはforwardRefで受け渡し、内部では想定外の遷移を止めるためだけに参照する。
 * ScreenFrameの左右16pxパディングを打ち消し、本文の幅いっぱいのフルブリードで表示する。
 */

import { forwardRef, memo, useCallback, useRef, useState, type ForwardedRef } from "react";
import { ActivityIndicator, View, StyleSheet, Text, useWindowDimensions } from "react-native";
import WebView from "react-native-webview";
import { usePlayerLoadTimeout } from "@/features/practice/hooks/usePlayerLoadTimeout";
import {
  handlePlayerNavigationRequest,
  isUnexpectedTopNavigation,
  openExternally,
  parsePlayerMessage,
  PLAYER_ORIGIN_WHITELIST,
} from "@/features/practice/lib/webViewNavigation";
import { PLAYER_LOAD_FAILED_CODE } from "@/features/practice/lib/playerError";
import { buildYouTubeHtml, YOUTUBE_EMBED_ORIGIN } from "@/features/practice/lib/youtubeHtml";
import type { PlaybackRate } from "@/shared/constants/playback";
import { CONTENT_MAX_WIDTH, SCREEN_HORIZONTAL_PADDING } from "@/shared/constants/layout";
import { colors } from "@/shared/theme";

type Props = {
  videoId: string;
  /** 初期再生位置（秒）。フレーズ練習の再開時にA点から始めるために使う。マウント時の値だけを使う */
  startSeconds?: number;
  /** 初期再生速度。フレーズ練習の再開時にそのフレーズの速度から始めるために使う。マウント時の値だけを使う */
  initialRate?: number;
  /** 準備ができても再生を始めないか。マウント時の値だけを使う */
  startsPaused?: boolean;
  /** 縦に余裕が無い画面で、下の操作が見えるように動画の高さを抑えるか */
  compact?: boolean;
  /** 動画の高さの上限。プレイヤーの最小の高さは下回らない */
  maxHeight?: number;
  /** プレイヤーの準備ができるまで。枠に読み込み中の表示を重ねる */
  isLoading: boolean;
  onTimeUpdate: (time: number) => void;
  /** プレイヤーの準備完了。長さがまだ分からなければnull */
  onPlayerReady: (duration: number | null) => void;
  /** 準備完了時に分からなかった長さが、後から分かったとき */
  onDurationKnown: (duration: number) => void;
  /** YouTube IFrame APIのエラーコード、またはWebView自体の読み込み失敗・読み込みの時間切れではPLAYER_LOAD_FAILED_CODEを渡す */
  onPlayerError: (code: number) => void;
  /** プレイヤー枠がプレイヤーHTML以外のページへ置き換わり始めたとき。読み込みは止めてあり、呼び出し側でプレイヤーを作り直す */
  onUnexpectedNavigation: () => void;
  /** 動画を表示しているOSのプロセスが終了したとき。このプレイヤーは表示も命令も受け付けないため、呼び出し側で作り直す */
  onProcessGone: () => void;
  /** 再生が始まった（true）・一時停止や終了で止まった（false）とき。読み込み待ちでは呼ばない */
  onPlayingChange: (playing: boolean) => void;
  /** 再生速度が、アプリで選べる別の速度に変わったとき。プレイヤーの設定メニューで変えた場合も含む */
  onRateChange: (rate: PlaybackRate) => void;
  /** ABループの区間を、A点からB点までシークせずに弾き終えてA点へ戻ったとき */
  onLoopCompleted: () => void;
};

/** YouTube API の Required Minimum Functionality が定める埋め込みプレイヤーの最小の縦横（200×200） */
const YOUTUBE_MIN_PLAYER_SIZE = 200;

/** 高さを抑えるときの上限（画面の高さに対する割合）。余った左右はプレイヤーが黒い余白にする */
const COMPACT_MAX_HEIGHT_RATIO = 0.3;

/** forwardRefで受け取ったref（関数・オブジェクトのどちらでも）へWebViewを渡す */
function assignRef(ref: ForwardedRef<WebView>, value: WebView | null): void {
  if (typeof ref === "function") ref(value);
  else if (ref) ref.current = value;
}

export const VideoPlayerCard = memo(
  forwardRef<WebView, Props>(function VideoPlayerCard(
    {
      videoId,
      startSeconds = 0,
      initialRate = 1,
      startsPaused = false,
      compact = false,
      maxHeight = Infinity,
      isLoading,
      onTimeUpdate,
      onPlayerReady,
      onDurationKnown,
      onPlayerError,
      onUnexpectedNavigation,
      onProcessGone,
      onPlayingChange,
      onRateChange,
      onLoopCompleted,
    },
    ref,
  ) {
    const { width: screenWidth, height: screenHeight } = useWindowDimensions();
    const width = Math.min(screenWidth, CONTENT_MAX_WIDTH);
    const fullHeight = Math.round(width * (9 / 16));
    const compactHeight = compact ? Math.round(screenHeight * COMPACT_MAX_HEIGHT_RATIO) : Infinity;
    const height = Math.min(fullHeight, compactHeight, maxHeight);
    // sourceが変わるとWebViewがページごと読み込み直すため、作り直しはkeyの変更（再マウント）だけに任せる
    const [source] = useState(() => ({
      html: buildYouTubeHtml(videoId, startSeconds, initialRate, startsPaused),
      baseUrl: YOUTUBE_EMBED_ORIGIN,
    }));
    const handleLoadFailed = useCallback(() => onPlayerError(PLAYER_LOAD_FAILED_CODE), [onPlayerError]);
    usePlayerLoadTimeout(isLoading, handleLoadFailed);
    const webViewRef = useRef<WebView | null>(null);
    const setWebViewRef = useCallback(
      (webView: WebView | null) => {
        webViewRef.current = webView;
        assignRef(ref, webView);
      },
      [ref],
    );
    return (
      <View
        testID="video-player-frame"
        className="bg-surface-container-highest overflow-hidden"
        style={{
          width,
          height: Math.max(YOUTUBE_MIN_PLAYER_SIZE, height),
          marginHorizontal: -SCREEN_HORIZONTAL_PADDING,
        }}
      >
        <WebView
          ref={setWebViewRef}
          // baseUrl無しだとWKWebViewのoriginがnullになりYouTubeが埋め込みを拒否する
          source={source}
          style={styles.webView}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          javaScriptEnabled
          domStorageEnabled
          mediaCapturePermissionGrantType="deny"
          originWhitelist={PLAYER_ORIGIN_WHITELIST}
          onShouldStartLoadWithRequest={handlePlayerNavigationRequest}
          // iOSの長押しプレビューはonShouldStartLoadWithRequestを通らずにリンク先を読み込む
          allowsLinkPreview={false}
          // Androidの既定はtrueで、YouTube・広告の追跡用Cookieが端末に残り続ける
          thirdPartyCookiesEnabled={false}
          // AndroidのWebViewは遷移判定の返事を250msしか待たず、間に合わなければ許可して進むため事後にも止める
          onLoadStart={(event) => {
            if (!isUnexpectedTopNavigation(event.nativeEvent.url)) return;
            webViewRef.current?.stopLoading();
            onUnexpectedNavigation();
          }}
          onOpenWindow={(event) => openExternally(event.nativeEvent.targetUrl)}
          onMessage={(event) => {
            const message = parsePlayerMessage(event.nativeEvent);
            if (message?.type === "time") {
              onTimeUpdate(message.currentTime);
            } else if (message?.type === "ready") {
              onPlayerReady(message.duration);
            } else if (message?.type === "duration") {
              onDurationKnown(message.duration);
            } else if (message?.type === "state") {
              onPlayingChange(message.playing);
            } else if (message?.type === "rate") {
              onRateChange(message.rate);
            } else if (message?.type === "loopCompleted") {
              onLoopCompleted();
            } else if (message?.type === "error") {
              onPlayerError(message.code);
            }
          }}
          onError={handleLoadFailed}
          onContentProcessDidTerminate={onProcessGone}
          onRenderProcessGone={onProcessGone}
        />
        {isLoading && (
          <View
            accessible
            accessibilityLabel="動画を読み込み中"
            accessibilityLiveRegion="polite"
            pointerEvents="none"
            style={styles.loading}
          >
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.loadingText}>動画を読み込み中</Text>
          </View>
        )}
      </View>
    );
  }),
);

const styles = StyleSheet.create({
  webView: {
    flex: 1,
  },
  loading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.surfaceContainerHighest,
  },
  loadingText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
});

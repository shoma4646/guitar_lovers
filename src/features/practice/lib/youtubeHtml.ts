/**
 * YouTube埋め込みのorigin。WebViewのbaseUrlとplayerVars.originの両方に使う
 * （baseUrl無しだとWKWebViewのoriginがnullになり、YouTubeがError 153で埋め込みを拒否するため）
 */
export const YOUTUBE_EMBED_ORIGIN = "https://shoma4646.github.io";

/** 再生中にアプリへ再生位置を送る間隔（シークバー表示用） */
const TIME_POST_INTERVAL_MS = 200;
/** 再生中にB点到達を判定する間隔。B点を過ぎて鳴る音の長さの上限になる */
const LOOP_CHECK_INTERVAL_MS = 50;

/**
 * WebViewに表示するYouTube IFrame APIラッパーHTMLを生成する。
 * マイク・カメラ・位置情報のAPIはYouTubeのスクリプトを読み込む前にページから外す。
 * postMessageで再生中の再生位置・duration（準備完了時に0なら、判明した時点で送り直す）・再生状態（読み込み待ちでは送らない）・プレイヤーの設定からも変えられる再生速度・コマンド受信を扱い、ABループのB点判定と
 * A点への巻き戻しはアプリへの往復を待たずプレイヤー内で行う（区間は setLoop コマンドで受け取る）。
 * @param videoId - YouTube動画ID
 * @param startSeconds - 再生開始位置（秒）。フレーズ練習の再開時に、初回シークの
 *   postMessageレース（player未初期化時に送ると無視される）を避けるため
 *   playerVars.startへ焼き込む
 * @param initialRate - 初期再生速度。同じ理由でonReady内で直接setPlaybackRateする
 * @param startsPaused - 準備完了時に再生を始めず、再生の命令か再生ボタンを待つか
 */
export function buildYouTubeHtml(
  videoId: string,
  startSeconds = 0,
  initialRate = 1,
  startsPaused = false,
): string {
  const safeId = videoId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeStart = Math.max(0, Math.floor(startSeconds));
  const safeRate = Number.isFinite(initialRate) && initialRate > 0 ? initialRate : 1;
  return `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { height: 100%; overflow: hidden; }
    body { background: #1f2a22; }
    #player { display: block; width: 100%; height: 100%; }
  </style>
</head>
<body>
  <div id="player"></div>
  <script>
    // Androidは端末のマイク権限があればページの要求を確認なしで許可するため、読み込むスクリプトより先に封じる
    ['mediaDevices', 'geolocation', 'getUserMedia', 'webkitGetUserMedia'].forEach(function(name) {
      try {
        Object.defineProperty(navigator, name, { value: undefined, writable: false, configurable: false });
      } catch (e) {}
    });
    var tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    // オフライン時はscriptの読み込み自体が失敗しonErrorが発火しないため、ここで通知する
    tag.onerror = function() {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', code: -1 }));
    };
    document.head.appendChild(tag);
    var player;
    var playerReady = false;
    var hasStarted = false;
    var wantPlaying = ${!startsPaused};
    var pendingSeek = null;
    var desiredRate = ${safeRate};
    var durationPosted = false;
    var TIME_POST_INTERVAL_MS = ${TIME_POST_INTERVAL_MS};
    var LOOP_CHECK_INTERVAL_MS = ${LOOP_CHECK_INTERVAL_MS};
    var loop = { enabled: false, pointA: null, pointB: null };
    var timeTimer = null;
    var loopTimer = null;
    function post(msg) {
      window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    }
    function isLoopActive(range) {
      return range.enabled && range.pointA !== null && range.pointB !== null && range.pointA < range.pointB;
    }
    function shouldSeekToLoopStart(currentTime, range) {
      return isLoopActive(range) && currentTime >= range.pointB;
    }
    function postTime() {
      if (player && player.getCurrentTime) {
        post({ type: 'time', currentTime: player.getCurrentTime() });
      }
      postDurationOnceKnown();
    }
    function checkLoop() {
      if (!player || !player.getCurrentTime) return;
      if (shouldSeekToLoopStart(player.getCurrentTime(), loop)) {
        player.seekTo(loop.pointA, true);
        postTime();
      }
    }
    function startPolling() {
      if (timeTimer === null) timeTimer = setInterval(postTime, TIME_POST_INTERVAL_MS);
      if (loopTimer === null) loopTimer = setInterval(checkLoop, LOOP_CHECK_INTERVAL_MS);
    }
    function stopPolling() {
      if (timeTimer !== null) { clearInterval(timeTimer); timeTimer = null; }
      if (loopTimer !== null) { clearInterval(loopTimer); loopTimer = null; }
    }
    function postDurationOnceKnown() {
      if (durationPosted || !player || !player.getDuration) return;
      var duration = player.getDuration();
      if (!(duration > 0)) return;
      durationPosted = true;
      post({ type: 'duration', duration: duration });
    }
    function toPoint(value) {
      return typeof value === 'number' && isFinite(value) ? value : null;
    }
    function applyPendingSeek() {
      if (pendingSeek === null) return;
      var time = pendingSeek;
      pendingSeek = null;
      player.seekTo(time, true);
    }
    function canSeekNow() {
      // 一度も再生していないプレイヤーへのseekToは再生を始めてしまうため、止めたい間は保留する
      return playerReady && (hasStarted || wantPlaying);
    }
    function onYouTubeIframeAPIReady() {
      player = new YT.Player('player', {
        videoId: '${safeId}',
        // 再生を始めるかはonReadyでwantPlayingを見て決めるため、自動再生させない
        playerVars: { playsinline: 1, start: ${safeStart}, autoplay: 0, origin: '${YOUTUBE_EMBED_ORIGIN}' },
        events: {
          onReady: function(e) {
            playerReady = true;
            e.target.setPlaybackRate(desiredRate);
            if (wantPlaying) {
              applyPendingSeek();
              e.target.playVideo();
            }
            var duration = e.target.getDuration();
            durationPosted = duration > 0;
            post({ type: 'ready', duration: duration });
          },
          onStateChange: function(e) {
            // getDurationはメタデータの読み込み（通常は再生開始直後）まで0を返し、readyは1回しか届かないため
            postDurationOnceKnown();
            if (e.data === YT.PlayerState.PLAYING) {
              hasStarted = true;
              applyPendingSeek();
              startPolling();
              post({ type: 'state', playing: true });
            } else if (e.data === YT.PlayerState.ENDED && isLoopActive(loop)) {
              // B点が動画末尾と重なると50ms判定より先に終了するため、終了時点でも巻き戻す
              player.seekTo(loop.pointA, true);
              player.playVideo();
            } else {
              stopPolling();
              postTime();
              // BUFFERINGは再生中の読み込み待ちでも挟まるため、停止とはみなさず直前の再生状態を保たせる
              if (e.data !== YT.PlayerState.BUFFERING) post({ type: 'state', playing: false });
            }
          },
          onPlaybackRateChange: function(e) {
            post({ type: 'rate', rate: e.data });
          },
          onError: function(e) {
            post({ type: 'error', code: e.data });
          }
        }
      });
    }
    document.addEventListener('message', function(e) { handleMsg(e.data); });
    window.addEventListener('message', function(e) {
      // アプリからの命令は source が null で届く。YouTube の iframe や広告の枠から届いたものは捨てる
      if (e.source !== null) return;
      handleMsg(e.data);
    });
    function handleMsg(data) {
      try {
        var cmd = JSON.parse(data);
        if (cmd.action === 'setLoop') {
          loop = { enabled: cmd.enabled === true, pointA: toPoint(cmd.pointA), pointB: toPoint(cmd.pointB) };
          return;
        }
        if (cmd.action === 'play') {
          wantPlaying = true;
          if (playerReady) {
            applyPendingSeek();
            player.playVideo();
          }
        }
        if (cmd.action === 'pause') {
          wantPlaying = false;
          if (playerReady) player.pauseVideo();
        }
        if (cmd.action === 'seek') {
          var time = toPoint(cmd.time);
          if (time !== null && time >= 0) {
            if (canSeekNow()) player.seekTo(time, true);
            else pendingSeek = time;
          }
        }
        if (cmd.action === 'setRate') {
          var rate = toPoint(cmd.rate);
          if (rate !== null && rate > 0) {
            desiredRate = rate;
            if (playerReady) player.setPlaybackRate(rate);
          }
        }
      } catch(e) {}
    }
  </script>
</body>
</html>
`;
}

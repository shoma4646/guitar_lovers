/**
 * YouTube埋め込みのorigin。どのアプリからの再生かをYouTubeへ名乗る値で、WebViewのbaseUrlとplayerVars.originの両方に使う
 * YouTubeの規約に従い、アプリのID（iOSのbundleIdentifier、Androidのpackage）をホスト名にしたURLにする。実在するサイトではない
 * baseUrlを省くとWKWebViewのoriginがnullになり、YouTubeがError 153で埋め込みを拒否する
 */
export const YOUTUBE_EMBED_ORIGIN = "https://jp.shoma.guitarlovers";

/** 再生中にアプリへ再生位置を送る間隔（シークバー表示用） */
const TIME_POST_INTERVAL_MS = 200;
/** 再生中にB点到達を判定する間隔。B点を過ぎて鳴る音の長さの上限になる */
const LOOP_CHECK_INTERVAL_MS = 50;
/** 前の判定からこの秒数を超えて位置が進んでいたら、続けて弾いたのではなくシークしたとみなす */
const MAX_CONTINUOUS_STEP_SEC = 1;
/** 弾き始めがA点からこの秒数以内（短い区間では区間の半分以内）なら、A点から弾き始めたとみなす */
const LAP_START_TOLERANCE_SEC = 1;
/** シークした後、移動前の位置が返り続けてもB点に着いたとみなさない時間 */
const SEEK_SETTLE_MS = 1000;

/**
 * WebViewに表示するYouTube IFrame APIラッパーHTMLを生成する。
 * マイク・カメラ・位置情報のAPIはYouTubeのスクリプトを読み込む前にページから外す。
 * postMessageで再生中の再生位置・duration（準備完了時に0なら、判明した時点で送り直す）・再生状態（読み込み待ちでは送らない）・プレイヤーの設定からも変えられる再生速度・コマンド受信を扱い、ABループのB点判定と
 * A点への巻き戻しはアプリへの往復を待たずプレイヤー内で行う（区間と、巻き戻す前の休みの秒数は setLoop コマンドで受け取る）。
 * A点からB点までシークせずに弾き終えて巻き戻したときは、1周ごとに1回だけ知らせる。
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
    var MAX_CONTINUOUS_STEP_SEC = ${MAX_CONTINUOUS_STEP_SEC};
    var LAP_START_TOLERANCE_SEC = ${LAP_START_TOLERANCE_SEC};
    var SEEK_SETTLE_MS = ${SEEK_SETTLE_MS};
    var loop = { enabled: false, pointA: null, pointB: null, gapSec: 0 };
    var gapTimer = null;
    var isGapPaused = false;
    var isPausing = false;
    var isRunning = false;
    var seekedAt = null;
    var stoppedAtEnd = false;
    var lapStart = null;
    var lastPosition = null;
    var lapDone = false;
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
    function forgetLap() {
      lapStart = null;
      lastPosition = null;
    }
    function trackLap(now) {
      if (lapDone) {
        // 巻き戻した直後はgetCurrentTimeがB点付近を返し続けることがあり、数え直すと1周が2回になる
        if (now >= (loop.pointA + loop.pointB) / 2) return;
        lapDone = false;
        forgetLap();
      }
      if (lapStart === null || Math.abs(now - lastPosition) > MAX_CONTINUOUS_STEP_SEC) lapStart = now;
      lastPosition = now;
    }
    function finishLap() {
      var tolerance = Math.min(LAP_START_TOLERANCE_SEC, (loop.pointB - loop.pointA) / 2);
      var played = !lapDone && lapStart !== null && Math.abs(lapStart - loop.pointA) <= tolerance;
      lapDone = true;
      if (played) post({ type: 'loopCompleted' });
    }
    function cancelGap() {
      if (gapTimer === null) return false;
      clearTimeout(gapTimer);
      gapTimer = null;
      return true;
    }
    function seekPlayer(time) {
      seekedAt = isLoopActive(loop) && time < loop.pointB ? Date.now() : null;
      player.seekTo(time, true);
    }
    function isSettlingSeek(now) {
      if (seekedAt === null) return false;
      if (now < loop.pointB || Date.now() - seekedAt >= SEEK_SETTLE_MS) seekedAt = null;
      return seekedAt !== null;
    }
    function returnToLoopStart(ended) {
      finishLap();
      if (!(loop.gapSec > 0)) {
        seekPlayer(loop.pointA);
        if (ended) player.playVideo();
        else postTime();
        return;
      }
      gapTimer = setTimeout(function() {
        gapTimer = null;
        if (seekedAt !== null) seekedAt = Date.now();
        applyPendingSeek();
        player.playVideo();
      }, loop.gapSec * 1000);
      isGapPaused = ended;
      if (ended) {
        // 終了後のseekToは再生を始めてしまうため、休みが明けるまで保留する
        stoppedAtEnd = true;
        pendingSeek = loop.pointA;
        stopPolling();
        return;
      }
      player.pauseVideo();
      seekPlayer(loop.pointA);
      postTime();
    }
    function checkLoop() {
      if (!player || !player.getCurrentTime || gapTimer !== null || isPausing) return;
      if (!isLoopActive(loop)) return;
      var now = player.getCurrentTime();
      if (isSettlingSeek(now)) return;
      trackLap(now);
      if (shouldSeekToLoopStart(now, loop)) returnToLoopStart(false);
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
      seekPlayer(time);
    }
    function canSeekNow() {
      // 一度も再生していない・最後まで再生し終えたプレイヤーへのseekToは再生を始めてしまうため、止めたい間は保留する
      return playerReady && !stoppedAtEnd && (hasStarted || wantPlaying);
    }
    function onYouTubeIframeAPIReady() {
      player = new YT.Player('player', {
        // 視聴をYouTubeの広告やおすすめの個人向け表示に使わせない、プライバシー強化モードのホスト
        host: 'https://www.youtube-nocookie.com',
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
            isRunning = e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.BUFFERING;
            if (isPausing && e.data === YT.PlayerState.PLAYING) {
              // 停止を頼む前の再生が遅れて届いたもの。ここで再生中に戻すと、B点でループの続きが始まる
              player.pauseVideo();
              return;
            }
            var wasPausing = isPausing;
            if (e.data !== YT.PlayerState.BUFFERING) isPausing = false;
            if (e.data === YT.PlayerState.PLAYING) {
              if (gapTimer !== null && !isGapPaused) {
                // 休みに入る前の再生が遅れて届いたもの。利用者の操作ではないので、休みを続ける
                player.pauseVideo();
                return;
              }
              cancelGap();
              hasStarted = true;
              stoppedAtEnd = false;
              applyPendingSeek();
              startPolling();
              post({ type: 'state', playing: true });
            } else if (e.data === YT.PlayerState.ENDED && isLoopActive(loop) && !wasPausing) {
              // B点が動画末尾と重なると50ms判定より先に終了するため、終了時点でも巻き戻す
              if (gapTimer !== null) return;
              trackLap(player.getCurrentTime());
              returnToLoopStart(true);
            } else {
              if (e.data === YT.PlayerState.PAUSED) isGapPaused = true;
              if (e.data === YT.PlayerState.ENDED) {
                stoppedAtEnd = true;
                if (isLoopActive(loop)) pendingSeek = loop.pointA;
              }
              stopPolling();
              postTime();
              // BUFFERINGは再生中の読み込み待ちでも挟まるため、停止とはみなさず直前の再生状態を保たせる
              // ループの休みは再生の続きなので、停止とは伝えない
              if (e.data !== YT.PlayerState.BUFFERING && gapTimer === null) post({ type: 'state', playing: false });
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
          var next = {
            enabled: cmd.enabled === true,
            pointA: toPoint(cmd.pointA),
            pointB: toPoint(cmd.pointB),
            gapSec: toPoint(cmd.gapSec) || 0
          };
          if (next.enabled !== loop.enabled || next.pointA !== loop.pointA || next.pointB !== loop.pointB) {
            lapDone = false;
            forgetLap();
            if (cancelGap()) post({ type: 'state', playing: false });
          }
          loop = next;
          return;
        }
        if (cmd.action === 'play') {
          wantPlaying = true;
          isPausing = false;
          cancelGap();
          if (playerReady) {
            applyPendingSeek();
            player.playVideo();
          }
        }
        if (cmd.action === 'pause') {
          wantPlaying = false;
          // 休みの間は既に止まっていて、pauseVideoを呼んでも停止の知らせが届かない
          if (cancelGap()) post({ type: 'state', playing: false });
          if (playerReady) {
            // 止まるまでの間にB点に着いても、ループの続きを始めない
            isPausing = isRunning;
            player.pauseVideo();
          }
        }
        if (cmd.action === 'seek') {
          var time = toPoint(cmd.time);
          if (time !== null && time >= 0) {
            var wasInGap = cancelGap();
            lapDone = false;
            forgetLap();
            if (canSeekNow()) {
              pendingSeek = null;
              seekPlayer(time);
            } else {
              pendingSeek = time;
            }
            if (wasInGap) {
              applyPendingSeek();
              player.playVideo();
            }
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

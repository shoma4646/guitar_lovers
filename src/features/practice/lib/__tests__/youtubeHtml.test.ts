import appConfig from "../../../../../app.json";
import { buildYouTubeHtml, YOUTUBE_EMBED_ORIGIN } from "../youtubeHtml";
import type { PlayerCommand } from "../playerFocus";

describe("buildYouTubeHtml", () => {
  it("YouTubeへ名乗るoriginは、iOSとAndroidのアプリのIDをホスト名にしたURL", () => {
    expect(YOUTUBE_EMBED_ORIGIN).toBe(`https://${appConfig.expo.ios.bundleIdentifier}`);
    expect(YOUTUBE_EMBED_ORIGIN).toBe(`https://${appConfig.expo.android.package}`);
  });

  it("プライバシー強化モードのホストでプレイヤーを作る", () => {
    expect(buildYouTubeHtml("dQw4w9WgXcQ")).toContain("host: 'https://www.youtube-nocookie.com'");
  });

  it("playerVarsにembed originを含める", () => {
    const html = buildYouTubeHtml("abc123def45");

    expect(html).toContain(`origin: '${YOUTUBE_EMBED_ORIGIN}'`);
  });

  it("videoIdの不正文字を除去する", () => {
    const html = buildYouTubeHtml("abc123<script>");

    expect(html).toContain("videoId: 'abc123script'");
  });

  it("startSecondsを埋め込む", () => {
    const html = buildYouTubeHtml("abc123def45", 42, 1.5);

    expect(html).toContain("start: 42");
  });

  it("自動再生させない（再生を始めるかは準備完了時に決める）", () => {
    expect(buildYouTubeHtml("abc123def45")).toContain("autoplay: 0");
  });
});

describe("プレイヤーHTMLのマイク・位置情報の封鎖", () => {
  it("navigator.mediaDevicesを無効化するコードがiframe_apiの読み込みより前にある", () => {
    const html = buildYouTubeHtml("abc123def45");
    const blockAt = html.indexOf("mediaDevices");

    expect(blockAt).toBeGreaterThanOrEqual(0);
    expect(blockAt).toBeLessThan(html.indexOf("iframe_api"));
  });

  it("実行後はマイク・位置情報のAPIがページから使えない", () => {
    const { navigator } = bootPlayerScript();

    expect(navigator.mediaDevices).toBeUndefined();
    expect(navigator.geolocation).toBeUndefined();
    expect(navigator.getUserMedia).toBeUndefined();
    expect(navigator.webkitGetUserMedia).toBeUndefined();
    expect(navigator.userAgent).toBe("fake");
  });

  it("後から読み込まれたスクリプトが代入し直しても無効のまま", () => {
    const { navigator } = bootPlayerScript();

    try {
      navigator.mediaDevices = { getUserMedia: jest.fn() };
    } catch {
      // strict mode では書き込み不可プロパティへの代入が例外になる
    }

    expect(navigator.mediaDevices).toBeUndefined();
  });
});

const PLAYER_STATE = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };

type FakePlayer = {
  currentTime: number;
  duration: number;
  getCurrentTime: () => number;
  getDuration: () => number;
  seekTo: jest.Mock;
  playVideo: jest.Mock;
  pauseVideo: jest.Mock;
  setPlaybackRate: jest.Mock;
};

type PlayerEvents = {
  onReady: (e: { target: FakePlayer }) => void;
  onStateChange: (e: { data: number }) => void;
  onPlaybackRateChange: (e: { data: number }) => void;
  onError: (e: { data: number }) => void;
};

type BootOptions = {
  /**
   * 既定の true では準備完了まで進め、そこまでの呼び出し記録と送信メッセージを消してから返す。
   * false なら準備完了（onReady）前の、操作関数を持たないプレイヤーのまま返す
   */
  ready?: boolean;
  initialRate?: number;
  startsPaused?: boolean;
  /** 準備完了時点で getDuration が返す長さ（既定 120） */
  duration?: number;
};

type PlayerScript = {
  onYouTubeIframeAPIReady: () => void;
  handleMsg: (data: string) => void;
  shouldSeekToLoopStart: (
    currentTime: number,
    range: { enabled: boolean; pointA: number | null; pointB: number | null },
  ) => boolean;
};

/** WebViewのnavigatorと同じく、端末機能のAPIをプロトタイプのgetterで持つ偽物 */
function createFakeNavigator(): Record<string, unknown> {
  const getUserMedia = jest.fn(async () => ({}));
  const proto = {
    get mediaDevices() {
      return { getUserMedia };
    },
    get geolocation() {
      return { getCurrentPosition: jest.fn(), watchPosition: jest.fn() };
    },
    getUserMedia: jest.fn(),
    webkitGetUserMedia: jest.fn(),
    userAgent: "fake",
  };
  return Object.create(proto) as Record<string, unknown>;
}

/** 生成HTMLの<script>を、YouTube IFrame APIとWebViewブリッジの偽物の上で実行する */
function bootPlayerScript({
  ready = true,
  initialRate = 1,
  startsPaused = false,
  duration = 120,
}: BootOptions = {}) {
  const html = buildYouTubeHtml("abc123def45", 0, initialRate, startsPaused);
  const source = /<script>([\s\S]*)<\/script>/.exec(html)?.[1] ?? "";
  const posted: Record<string, unknown>[] = [];
  const player: FakePlayer = {
    currentTime: 0,
    duration,
    getCurrentTime: () => player.currentTime,
    getDuration: () => player.duration,
    seekTo: jest.fn((time: number) => {
      player.currentTime = time;
    }),
    playVideo: jest.fn(),
    pauseVideo: jest.fn(),
    setPlaybackRate: jest.fn(),
  };
  const instance: Partial<FakePlayer> = {};
  let events: PlayerEvents | null = null;
  const YT = {
    PlayerState: PLAYER_STATE,
    Player: function FakeYTPlayer(_id: string, config: { events: PlayerEvents }) {
      events = config.events;
      return instance;
    },
  };
  const fakeWindow = {
    ReactNativeWebView: { postMessage: (msg: string) => posted.push(JSON.parse(msg)) },
    addEventListener: jest.fn(),
  };
  const createdElements: { src?: string; onerror?: () => void }[] = [];
  const fakeDocument = {
    createElement: () => {
      const element = {};
      createdElements.push(element);
      return element;
    },
    head: { appendChild: jest.fn() },
    addEventListener: jest.fn(),
  };
  const fakeNavigator = createFakeNavigator();
  const run = new Function(
    "window",
    "document",
    "YT",
    "navigator",
    `${source}\nreturn { onYouTubeIframeAPIReady, handleMsg, shouldSeekToLoopStart };`,
  ) as (w: unknown, d: unknown, yt: unknown, nav: unknown) => PlayerScript;
  const script = run(fakeWindow, fakeDocument, YT, fakeNavigator);
  script.onYouTubeIframeAPIReady();
  const fire = () => {
    if (events === null) throw new Error("YT.Player が生成されていない");
    return events;
  };
  const becomeReady = () => {
    Object.assign(instance, player);
    fire().onReady({ target: instance as FakePlayer });
  };
  if (ready) {
    becomeReady();
    [player.seekTo, player.playVideo, player.pauseVideo, player.setPlaybackRate].forEach((fn) => fn.mockClear());
    posted.length = 0;
  }
  const listenerOf = (target: { addEventListener: jest.Mock }) => {
    const call = target.addEventListener.mock.calls.find(([type]) => type === "message");
    if (!call) throw new Error("message リスナーが登録されていない");
    return call[1] as (e: { source: unknown; origin: string; data: string }) => void;
  };
  return {
    script,
    navigator: fakeNavigator,
    player,
    instance,
    posted,
    fire,
    becomeReady,
    windowListener: listenerOf(fakeWindow),
    documentListener: listenerOf(fakeDocument),
    createdElements,
  };
}

function timeMessages(posted: Record<string, unknown>[]) {
  return posted.filter((m) => m.type === "time");
}

describe("プレイヤーHTML内のABループ判定", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("shouldSeekToLoopStart", () => {
    it("ループ有効・A/B両方設定済み・B点到達で真", () => {
      const { script } = bootPlayerScript();
      const range = { enabled: true, pointA: 10, pointB: 20 };
      expect(script.shouldSeekToLoopStart(20, range)).toBe(true);
      expect(script.shouldSeekToLoopStart(25, range)).toBe(true);
      expect(script.shouldSeekToLoopStart(19.9, range)).toBe(false);
    });

    it("ループ無効・どちらかの点が未設定・区間が逆転なら偽", () => {
      const { script } = bootPlayerScript();
      expect(script.shouldSeekToLoopStart(25, { enabled: false, pointA: 10, pointB: 20 })).toBe(false);
      expect(script.shouldSeekToLoopStart(25, { enabled: true, pointA: 10, pointB: null })).toBe(false);
      expect(script.shouldSeekToLoopStart(25, { enabled: true, pointA: null, pointB: 20 })).toBe(false);
      expect(script.shouldSeekToLoopStart(25, { enabled: true, pointA: 20, pointB: 20 })).toBe(false);
    });
  });

  it("setLoopで受けた区間を、再生中だけ50ms間隔で判定してA点へ戻す", () => {
    const { script, player, fire } = bootPlayerScript();
    script.handleMsg(JSON.stringify({ action: "setLoop", enabled: true, pointA: 10, pointB: 12.3 }));
    fire().onStateChange({ data: PLAYER_STATE.PLAYING });

    player.currentTime = 12.31;
    jest.advanceTimersByTime(50);
    expect(player.seekTo).toHaveBeenCalledWith(10, true);
  });

  it("一時停止中はB点を過ぎていても判定しない", () => {
    const { script, player, fire } = bootPlayerScript();
    script.handleMsg(JSON.stringify({ action: "setLoop", enabled: true, pointA: 10, pointB: 12.3 }));
    fire().onStateChange({ data: PLAYER_STATE.PLAYING });
    fire().onStateChange({ data: PLAYER_STATE.PAUSED });

    player.currentTime = 13;
    jest.advanceTimersByTime(1000);
    expect(player.seekTo).not.toHaveBeenCalled();
  });

  it("ループ無効の区間を受けたら巻き戻さない", () => {
    const { script, player, fire } = bootPlayerScript();
    script.handleMsg(JSON.stringify({ action: "setLoop", enabled: false, pointA: 10, pointB: 12.3 }));
    fire().onStateChange({ data: PLAYER_STATE.PLAYING });

    player.currentTime = 13;
    jest.advanceTimersByTime(200);
    expect(player.seekTo).not.toHaveBeenCalled();
  });

  it("B点と動画末尾が重なって終了したらA点から再生し直す", () => {
    const { script, player, fire } = bootPlayerScript();
    script.handleMsg(JSON.stringify({ action: "setLoop", enabled: true, pointA: 10, pointB: 120 }));
    fire().onStateChange({ data: PLAYER_STATE.ENDED });

    expect(player.seekTo).toHaveBeenCalledWith(10, true);
    expect(player.playVideo).toHaveBeenCalled();
  });

  it("再生位置は再生中だけ200msごとに送り、一時停止で最後の位置を1回だけ送って止める", () => {
    const { player, posted, fire } = bootPlayerScript();
    fire().onReady({ target: player });
    expect(timeMessages(posted)).toHaveLength(0);

    fire().onStateChange({ data: PLAYER_STATE.PLAYING });
    jest.advanceTimersByTime(600);
    expect(timeMessages(posted)).toHaveLength(3);

    player.currentTime = 42;
    fire().onStateChange({ data: PLAYER_STATE.PAUSED });
    expect(timeMessages(posted)).toHaveLength(4);
    expect(timeMessages(posted).at(-1)).toEqual({ type: "time", currentTime: 42 });

    jest.advanceTimersByTime(2000);
    expect(timeMessages(posted)).toHaveLength(4);
  });

  it("準備完了前にsetLoopを受けても区間を保持する", () => {
    const { script, player, fire, becomeReady } = bootPlayerScript({ ready: false });
    script.handleMsg(JSON.stringify({ action: "setLoop", enabled: true, pointA: 1, pointB: 2 }));
    becomeReady();
    fire().onStateChange({ data: PLAYER_STATE.PLAYING });

    player.currentTime = 2.05;
    jest.advanceTimersByTime(50);
    expect(player.seekTo).toHaveBeenCalledWith(1, true);
  });
});

describe("プレイヤーHTML内のループの休みと1周の知らせ", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function bootLoop({
    gapSec = 0,
    pointA = 10,
    pointB = 12,
    /** 命令してから状態の知らせが届くまでの時間。0なら命令した時点で届く */
    delayMs = 0,
  }: { gapSec?: number; pointA?: number; pointB?: number; delayMs?: number } = {}) {
    const boot = bootPlayerScript();
    const { script, player, posted, fire } = boot;
    const send = (cmd: Record<string, unknown>) => script.handleMsg(JSON.stringify(cmd));
    const state = (data: number) => fire().onStateChange({ data });
    const later = (data: number) => () => {
      if (delayMs === 0) state(data);
      else setTimeout(() => state(data), delayMs);
    };
    player.pauseVideo.mockImplementation(later(PLAYER_STATE.PAUSED));
    player.playVideo.mockImplementation(later(PLAYER_STATE.PLAYING));
    send({ action: "setLoop", enabled: true, pointA, pointB, gapSec });
    state(PLAYER_STATE.PLAYING);
    /** 今の位置から time まで、0.05秒ずつ再生を進める。巻き戻ったらそこで止める */
    const playTo = (time: number) => {
      while (player.currentTime < time) {
        const before = Math.round((player.currentTime + 0.05) * 100) / 100;
        player.currentTime = before;
        jest.advanceTimersByTime(50);
        if (player.currentTime < before) return;
      }
    };
    const laps = () => posted.filter((m) => m.type === "loopCompleted").length;
    const states = () => posted.filter((m) => m.type === "state").map((m) => m.playing);
    return { ...boot, send, state, playTo, laps, states };
  }

  it("休みがあれば、止めてA点へ移してから、その秒数の後に再生する", () => {
    const { player, playTo, states } = bootLoop({ gapSec: 1 });
    player.currentTime = 10;
    playTo(12);

    expect(player.seekTo.mock.calls).toEqual([[10, true]]);
    expect(player.pauseVideo.mock.invocationCallOrder[0]).toBeLessThan(player.seekTo.mock.invocationCallOrder[0]);
    jest.advanceTimersByTime(990);
    expect(player.playVideo).not.toHaveBeenCalled();
    jest.advanceTimersByTime(20);
    expect(player.playVideo).toHaveBeenCalledTimes(1);
    expect(states()).not.toContain(false);
  });

  it("休み0秒なら止めずに戻る", () => {
    const { player, playTo } = bootLoop();
    player.currentTime = 10;
    playTo(12);

    expect(player.seekTo).toHaveBeenCalledWith(10, true);
    expect(player.pauseVideo).not.toHaveBeenCalled();
  });

  it.each([
    ["一時停止", { action: "pause" }],
    ["ループOFF", { action: "setLoop", enabled: false, pointA: 10, pointB: 12, gapSec: 1 }],
    ["区間の変更", { action: "setLoop", enabled: true, pointA: 9, pointB: 12, gapSec: 1 }],
  ])("休みの間の%sで再生を取りやめ、止まったことを知らせる", (_name, cmd) => {
    const { player, playTo, send, states } = bootLoop({ gapSec: 2 });
    player.currentTime = 10;
    playTo(12);
    send(cmd);

    jest.advanceTimersByTime(5000);
    expect(player.playVideo).not.toHaveBeenCalled();
    expect(states().at(-1)).toBe(false);
  });

  it("休みの間に再生を押す・別の位置へ移ると、待たずに再生する", () => {
    const first = bootLoop({ gapSec: 3 });
    first.player.currentTime = 10;
    first.playTo(12);
    first.send({ action: "play" });
    expect(first.player.playVideo).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1000);
    expect(first.player.playVideo).toHaveBeenCalledTimes(1);

    const second = bootLoop({ gapSec: 3 });
    second.player.currentTime = 10;
    second.playTo(12);
    second.send({ action: "seek", time: 30 });
    expect(second.player.seekTo).toHaveBeenLastCalledWith(30, true);
    expect(second.player.playVideo).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["再生中", []],
    ["読み込み待ちの間", [PLAYER_STATE.BUFFERING]],
  ])("%sに停止を頼んだ後、遅れて再生の知らせが届き、止まる前にB点を過ぎても、再生し直さない", (_name, before) => {
    const { player, playTo, send, state, states } = bootLoop({ gapSec: 1, delayMs: 200 });
    player.currentTime = 11.9;
    before.forEach(state);
    send({ action: "pause" });
    state(PLAYER_STATE.PLAYING);
    playTo(12.1);

    jest.advanceTimersByTime(5000);
    expect(player.seekTo).not.toHaveBeenCalled();
    expect(player.playVideo).not.toHaveBeenCalled();
    expect(states().at(-1)).toBe(false);

    send({ action: "play" });
    jest.advanceTimersByTime(200);
    expect(states().at(-1)).toBe(true);
  });

  it("休みの秒数だけを変えても、待っている再生は取りやめない", () => {
    const { player, playTo, send } = bootLoop({ gapSec: 1 });
    player.currentTime = 10;
    playTo(12);
    send({ action: "setLoop", enabled: true, pointA: 10, pointB: 12, gapSec: 3 });

    jest.advanceTimersByTime(1000);
    expect(player.playVideo).toHaveBeenCalledTimes(1);
  });

  it("B点が動画の末尾と重なるときも、休みが明けてからA点へ移して再生する", () => {
    const { player, playTo, state, laps, states } = bootLoop({ gapSec: 1, pointA: 118, pointB: 120 });
    player.currentTime = 118;
    playTo(119.9);
    state(PLAYER_STATE.ENDED);
    expect(player.seekTo).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1000);
    expect(player.seekTo).toHaveBeenLastCalledWith(118, true);
    expect(player.playVideo).toHaveBeenCalledTimes(1);
    expect(states()).not.toContain(false);
    expect(laps()).toBe(1);
  });

  it("末尾の休みの間に止めた後、再生を押すとA点から始まる", () => {
    const { player, playTo, state, send } = bootLoop({ gapSec: 2, pointB: 120 });
    player.currentTime = 118;
    playTo(119.9);
    state(PLAYER_STATE.ENDED);
    send({ action: "pause" });
    jest.advanceTimersByTime(5000);
    expect(player.playVideo).not.toHaveBeenCalled();

    send({ action: "play" });
    expect(player.seekTo).toHaveBeenLastCalledWith(10, true);
  });

  it("A点からB点まで弾き終えるたびに1回だけ知らせる", () => {
    const { player, playTo, laps } = bootLoop();
    player.currentTime = 10;
    playTo(12);
    expect(laps()).toBe(1);
    playTo(12);
    expect(laps()).toBe(2);
  });

  it("巻き戻した直後にB点付近の位置が返り続けても、二重に知らせない", () => {
    const { player, playTo, laps } = bootLoop();
    player.seekTo.mockImplementation(() => {});
    player.currentTime = 10;
    playTo(12);
    for (const time of [12.05, 11.98, 12.02]) {
      player.currentTime = time;
      jest.advanceTimersByTime(50);
    }
    expect(laps()).toBe(1);
  });

  it("B点の判定の直後に動画が終了しても、二重に知らせない", () => {
    const { player, playTo, state, laps } = bootLoop({ pointA: 118, pointB: 119.95 });
    player.seekTo.mockImplementation(() => {});
    player.currentTime = 118;
    playTo(119.95);
    state(PLAYER_STATE.ENDED);
    expect(laps()).toBe(1);
  });

  it("途中で止めて続きから弾いても1周と数える", () => {
    const { player, playTo, state, laps } = bootLoop();
    player.currentTime = 10;
    playTo(11);
    state(PLAYER_STATE.PAUSED);
    jest.advanceTimersByTime(10_000);
    state(PLAYER_STATE.PLAYING);
    playTo(12);
    expect(laps()).toBe(1);
  });

  it("B点より後ろへ飛ばした・A点より前から再生した・ループOFFでは知らせない", () => {
    const skipped = bootLoop({ pointB: 20 });
    skipped.player.currentTime = 10;
    skipped.playTo(12);
    skipped.player.currentTime = 25;
    jest.advanceTimersByTime(50);
    expect(skipped.player.seekTo).toHaveBeenCalledWith(10, true);
    expect(skipped.laps()).toBe(0);

    const fromBefore = bootLoop();
    fromBefore.player.currentTime = 5;
    fromBefore.playTo(12);
    expect(fromBefore.player.seekTo).toHaveBeenCalledWith(10, true);
    expect(fromBefore.laps()).toBe(0);

    const off = bootLoop();
    off.send({ action: "setLoop", enabled: false, pointA: 10, pointB: 12, gapSec: 0 });
    off.player.currentTime = 10;
    off.playTo(13);
    expect(off.laps()).toBe(0);
  });

  it("区間の途中へ移ってからB点まで弾いた周は知らせない", () => {
    const { player, playTo, send, laps } = bootLoop({ pointB: 40 });
    player.currentTime = 10;
    send({ action: "seek", time: 38 });
    playTo(40);
    expect(player.seekTo).toHaveBeenLastCalledWith(10, true);
    expect(laps()).toBe(0);
  });

  it("再生位置が少し戻って見えても、A点より前から弾き始めたことを忘れない", () => {
    const { player, playTo, laps } = bootLoop();
    player.currentTime = 5;
    playTo(10.5);
    player.currentTime = 10.3;
    playTo(12);
    expect(laps()).toBe(0);
  });

  it("止まるまでの間にB点に着いても、休みを始めず再生し直さない", () => {
    for (const stopAt of [11.9, 11.95, 11.98]) {
      const { player, playTo, send, states, posted } = bootLoop({ gapSec: 1, delayMs: 120 });
      player.currentTime = 10;
      playTo(stopAt);
      send({ action: "pause" });
      player.currentTime = 12.05;
      jest.advanceTimersByTime(5000);
      expect(player.playVideo).not.toHaveBeenCalled();
      expect(states().at(-1)).toBe(false);
      expect(posted.at(-1)).toEqual({ type: "state", playing: false });
    }
  });

  it("止まるまでの間に動画が終わっても再生し直さず、再生を押すとA点から始まる", () => {
    const { player, playTo, send, state } = bootLoop({ pointA: 118, pointB: 120, delayMs: 120 });
    player.currentTime = 118;
    playTo(119.9);
    send({ action: "pause" });
    state(PLAYER_STATE.ENDED);
    expect(player.playVideo).not.toHaveBeenCalled();

    send({ action: "play" });
    expect(player.seekTo).toHaveBeenLastCalledWith(118, true);
  });

  it("休みに入った直後に、遅れた再生の知らせが届いても休みを続ける", () => {
    const { player, playTo, state, states } = bootLoop({ gapSec: 1, delayMs: 60 });
    player.currentTime = 10;
    playTo(12);
    state(PLAYER_STATE.PLAYING);
    jest.advanceTimersByTime(900);
    expect(player.playVideo).not.toHaveBeenCalled();
    jest.advanceTimersByTime(200);
    expect(player.playVideo).toHaveBeenCalledTimes(1);
    expect(states()).not.toContain(false);
  });

  it("休みが明けた後に移動前の位置が返っても、もう一度休まない。戻らないままなら移し直す", () => {
    const { player, playTo } = bootLoop({ gapSec: 1 });
    player.seekTo.mockImplementation(() => {});
    player.currentTime = 10;
    playTo(12);
    jest.advanceTimersByTime(1000);
    expect(player.playVideo).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(500);
    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
    expect(player.seekTo).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(600);
    expect(player.seekTo).toHaveBeenCalledTimes(2);
  });

  it("最後まで再生し終えた後の移動では再生を始めず、再生を押したときにその位置から始める", () => {
    const { player, state, send } = bootLoop();
    send({ action: "setLoop", enabled: false, pointA: null, pointB: null, gapSec: 0 });
    state(PLAYER_STATE.ENDED);
    send({ action: "seek", time: 30 });
    expect(player.seekTo).not.toHaveBeenCalled();

    send({ action: "play" });
    expect(player.seekTo).toHaveBeenCalledWith(30, true);
    expect(player.playVideo).toHaveBeenCalledTimes(1);
  });
});

describe("プレイヤーHTMLの命令受信", () => {
  const COMMANDS = {
    pause: { action: "pause" },
    play: { action: "play" },
    setLoop: { action: "setLoop", enabled: false, pointA: null, pointB: null, gapSec: 0 },
    seek: { action: "seek", time: 30 },
    setRate: { action: "setRate", rate: 2 },
  } satisfies { [K in PlayerCommand["action"]]: Extract<PlayerCommand, { action: K }> };

  const EFFECTS: {
    [K in PlayerCommand["action"]]: {
      arrange?: (boot: ReturnType<typeof bootPlayerScript>) => void;
      assert: (boot: ReturnType<typeof bootPlayerScript>) => void;
    };
  } = {
    pause: { assert: ({ player }) => expect(player.pauseVideo).toHaveBeenCalledTimes(1) },
    play: { assert: ({ player }) => expect(player.playVideo).toHaveBeenCalledTimes(1) },
    seek: { assert: ({ player }) => expect(player.seekTo).toHaveBeenCalledWith(30, true) },
    setRate: { assert: ({ player }) => expect(player.setPlaybackRate).toHaveBeenCalledWith(2) },
    setLoop: {
      arrange: ({ script }) =>
        script.handleMsg(JSON.stringify({ action: "setLoop", enabled: true, pointA: 10, pointB: 12 })),
      assert: ({ player, fire }) => {
        fire().onStateChange({ data: PLAYER_STATE.PLAYING });
        player.currentTime = 12.5;
        jest.advanceTimersByTime(50);
        expect(player.seekTo).not.toHaveBeenCalled();
      },
    },
  };

  function fromFrame(cmd: Record<string, unknown>) {
    return { source: {}, origin: "https://example.com", data: JSON.stringify(cmd) };
  }

  function fromApp(cmd: Record<string, unknown>) {
    return { source: null, origin: "", data: JSON.stringify(cmd) };
  }

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each(Object.keys(COMMANDS) as PlayerCommand["action"][])(
    "アプリが送る命令 %s はプレイヤーに効果がある",
    (action) => {
      const boot = bootPlayerScript();
      EFFECTS[action].arrange?.(boot);
      boot.script.handleMsg(JSON.stringify(COMMANDS[action]));

      EFFECTS[action].assert(boot);
    },
  );

  it("windowに別の枠から届いた命令は実行しない", () => {
    const { player, windowListener } = bootPlayerScript();
    windowListener(fromFrame(COMMANDS.pause));
    windowListener(fromFrame(COMMANDS.play));
    windowListener(fromFrame(COMMANDS.seek));
    windowListener(fromFrame(COMMANDS.setRate));

    expect(player.pauseVideo).not.toHaveBeenCalled();
    expect(player.playVideo).not.toHaveBeenCalled();
    expect(player.seekTo).not.toHaveBeenCalled();
    expect(player.setPlaybackRate).not.toHaveBeenCalled();
  });

  it("windowに別の枠から届いたsetLoopではABループが外れない", () => {
    const { script, player, fire, windowListener } = bootPlayerScript();
    script.handleMsg(JSON.stringify({ action: "setLoop", enabled: true, pointA: 10, pointB: 12 }));
    windowListener(fromFrame(COMMANDS.setLoop));
    fire().onStateChange({ data: PLAYER_STATE.PLAYING });

    player.currentTime = 12.5;
    jest.advanceTimersByTime(50);
    expect(player.seekTo).toHaveBeenCalledWith(10, true);
  });

  it("windowにアプリから届いた命令（sourceがnull）は実行する", () => {
    const { player, windowListener } = bootPlayerScript();
    windowListener(fromApp(COMMANDS.seek));
    windowListener(fromApp(COMMANDS.setRate));
    windowListener(fromApp(COMMANDS.pause));

    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
    expect(player.seekTo).toHaveBeenCalledWith(30, true);
    expect(player.setPlaybackRate).toHaveBeenCalledWith(2);
  });

  it("windowにアプリから届いたsetLoopでABループを外せる", () => {
    const { script, player, fire, windowListener } = bootPlayerScript();
    script.handleMsg(JSON.stringify({ action: "setLoop", enabled: true, pointA: 10, pointB: 12 }));
    windowListener(fromApp(COMMANDS.setLoop));
    fire().onStateChange({ data: PLAYER_STATE.PLAYING });

    player.currentTime = 12.5;
    jest.advanceTimersByTime(50);
    expect(player.seekTo).not.toHaveBeenCalled();
  });

  it("documentに届いた命令（Androidのアプリからの経路）は従来どおり実行する", () => {
    const { player, documentListener } = bootPlayerScript();
    documentListener(fromApp(COMMANDS.pause));
    documentListener(fromApp(COMMANDS.play));
    documentListener(fromApp(COMMANDS.seek));
    documentListener(fromApp(COMMANDS.setRate));

    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
    expect(player.playVideo).toHaveBeenCalledTimes(1);
    expect(player.seekTo).toHaveBeenCalledWith(30, true);
    expect(player.setPlaybackRate).toHaveBeenCalledWith(2);
  });

  it.each([["abc"], [-1], [null], [Number.POSITIVE_INFINITY], ["30"]])(
    "seekの位置が有限の0以上の数でない（%p）なら実行しない",
    (time) => {
      const { script, player } = bootPlayerScript();
      script.handleMsg(JSON.stringify({ action: "seek", time }));

      expect(player.seekTo).not.toHaveBeenCalled();
    },
  );

  it("seekの位置0は実行する", () => {
    const { script, player } = bootPlayerScript();
    script.handleMsg(JSON.stringify({ action: "seek", time: 0 }));

    expect(player.seekTo).toHaveBeenCalledWith(0, true);
  });

  it.each([[0], [-1], [Number.NaN], ["2"], [null]])(
    "setRateの速度が有限の正の数でない（%p）なら実行しない",
    (rate) => {
      const { script, player } = bootPlayerScript();
      script.handleMsg(JSON.stringify({ action: "setRate", rate }));

      expect(player.setPlaybackRate).not.toHaveBeenCalled();
    },
  );
});

describe("プレイヤーHTMLが準備完了前に受けた命令", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function send(script: PlayerScript, cmd: PlayerCommand) {
    script.handleMsg(JSON.stringify(cmd));
  }

  it("命令が無ければ、準備完了時に初期速度で再生を始める", () => {
    const { player, becomeReady } = bootPlayerScript({ ready: false, initialRate: 1.5 });

    becomeReady();

    expect(player.setPlaybackRate).toHaveBeenCalledWith(1.5);
    expect(player.playVideo).toHaveBeenCalledTimes(1);
  });

  it("準備前は操作関数が無く、そこへ届いた一時停止を覚えておき、準備完了時に再生しない", () => {
    const { script, player, instance, posted, becomeReady } = bootPlayerScript({ ready: false });
    expect(instance.pauseVideo).toBeUndefined();

    send(script, { action: "pause" });
    becomeReady();

    expect(player.playVideo).not.toHaveBeenCalled();
    expect(posted).toContainEqual({ type: "ready", duration: 120 });
  });

  it("準備前に一時停止したあと、準備完了後に再生の命令を受けたら再生する", () => {
    const { script, player, becomeReady } = bootPlayerScript({ ready: false });
    send(script, { action: "pause" });
    becomeReady();

    send(script, { action: "play" });

    expect(player.playVideo).toHaveBeenCalledTimes(1);
  });

  it("止めた状態で始める指定なら、準備完了時に再生せず、再生の命令を受けてから保留したシークを反映して再生する", () => {
    const { script, player, becomeReady } = bootPlayerScript({ ready: false, startsPaused: true });

    becomeReady();
    send(script, { action: "seek", time: 14.6 });
    expect(player.playVideo).not.toHaveBeenCalled();
    expect(player.seekTo).not.toHaveBeenCalled();

    send(script, { action: "play" });
    expect(player.seekTo.mock.calls).toEqual([[14.6, true]]);
    expect(player.playVideo).toHaveBeenCalledTimes(1);
  });

  it("準備前に一時停止→再生と届いたら、最後の再生に従って準備完了時に再生する", () => {
    const { script, player, becomeReady } = bootPlayerScript({ ready: false });
    send(script, { action: "pause" });
    send(script, { action: "play" });

    becomeReady();

    expect(player.playVideo).toHaveBeenCalledTimes(1);
  });

  it("準備前のシーク・速度変更は、最後の値を準備完了時に再生より先に反映する", () => {
    const { script, player, becomeReady } = bootPlayerScript({ ready: false });
    send(script, { action: "seek", time: 12 });
    send(script, { action: "seek", time: 30 });
    send(script, { action: "setRate", rate: 0.75 });
    send(script, { action: "setRate", rate: 2 });

    becomeReady();

    expect(player.seekTo.mock.calls).toEqual([[30, true]]);
    expect(player.setPlaybackRate).toHaveBeenLastCalledWith(2);
    expect(player.seekTo.mock.invocationCallOrder[0]).toBeLessThan(player.playVideo.mock.invocationCallOrder[0]);
  });

  it("止めたままのシークは、一度も再生していないうちは実行せず（再生が始まるため）、再生の命令で反映する", () => {
    const { script, player, becomeReady } = bootPlayerScript({ ready: false });
    send(script, { action: "pause" });
    send(script, { action: "seek", time: 30 });
    becomeReady();
    send(script, { action: "seek", time: 31 });
    expect(player.seekTo).not.toHaveBeenCalled();

    send(script, { action: "play" });

    expect(player.seekTo.mock.calls).toEqual([[31, true]]);
    expect(player.seekTo.mock.invocationCallOrder[0]).toBeLessThan(player.playVideo.mock.invocationCallOrder[0]);
  });

  it("保留したシークは、プレイヤー自身の再生ボタンで再生が始まったときにも反映する", () => {
    const { script, player, fire, becomeReady } = bootPlayerScript({ ready: false });
    send(script, { action: "pause" });
    send(script, { action: "seek", time: 30 });
    becomeReady();

    fire().onStateChange({ data: PLAYER_STATE.PLAYING });

    expect(player.seekTo.mock.calls).toEqual([[30, true]]);
  });

  it("一度再生したあとは、一時停止中でもシークをすぐ実行する", () => {
    const { script, player, fire } = bootPlayerScript();
    fire().onStateChange({ data: PLAYER_STATE.PLAYING });
    send(script, { action: "pause" });
    fire().onStateChange({ data: PLAYER_STATE.PAUSED });

    send(script, { action: "seek", time: 30 });

    expect(player.seekTo).toHaveBeenCalledWith(30, true);
  });
});

describe("プレイヤーHTMLからアプリへの動画の長さの知らせ", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function durationMessages(posted: Record<string, unknown>[]) {
    return posted.filter((m) => m.type === "duration");
  }

  it("準備完了時に長さが0なら、再生が始まって長さが分かった時点で1回だけ送り直す", () => {
    const { player, posted, fire, becomeReady } = bootPlayerScript({ ready: false, duration: 0 });
    becomeReady();
    expect(posted).toContainEqual({ type: "ready", duration: 0 });

    fire().onStateChange({ data: PLAYER_STATE.BUFFERING });
    expect(durationMessages(posted)).toEqual([]);

    player.duration = 245;
    fire().onStateChange({ data: PLAYER_STATE.PLAYING });
    fire().onStateChange({ data: PLAYER_STATE.PAUSED });
    fire().onStateChange({ data: PLAYER_STATE.PLAYING });

    expect(durationMessages(posted)).toEqual([{ type: "duration", duration: 245 }]);
  });

  it("再生が始まった時点でも長さが0なら、再生中の位置の送信に合わせて分かり次第送る", () => {
    const { player, posted, fire } = bootPlayerScript({ duration: 0 });
    fire().onStateChange({ data: PLAYER_STATE.PLAYING });
    jest.advanceTimersByTime(200);
    expect(durationMessages(posted)).toEqual([]);

    player.duration = 245;
    jest.advanceTimersByTime(600);

    expect(durationMessages(posted)).toEqual([{ type: "duration", duration: 245 }]);
  });

  it("準備完了時に長さが分かっていれば、送り直さない", () => {
    const { posted, fire } = bootPlayerScript({ duration: 120 });

    fire().onStateChange({ data: PLAYER_STATE.PLAYING });

    expect(durationMessages(posted)).toEqual([]);
  });
});

it("プレイヤーHTMLは、再生速度が変わったら新しい速度をアプリへ送る", () => {
  const { posted, fire } = bootPlayerScript();
  fire().onPlaybackRateChange({ data: 0.5 });
  expect(posted.filter((m) => m.type === "rate")).toEqual([{ type: "rate", rate: 0.5 }]);
});

describe("プレイヤーHTMLからアプリへの再生状態の知らせ", () => {
  function stateMessages(posted: Record<string, unknown>[]) {
    return posted.filter((m) => m.type === "state");
  }

  it("再生が始まったら再生中、一時停止・終了したら停止中をアプリへ送る", () => {
    const { posted, fire } = bootPlayerScript();

    fire().onStateChange({ data: PLAYER_STATE.PLAYING });
    fire().onStateChange({ data: PLAYER_STATE.PAUSED });
    fire().onStateChange({ data: PLAYER_STATE.PLAYING });
    fire().onStateChange({ data: PLAYER_STATE.ENDED });

    expect(stateMessages(posted)).toEqual([
      { type: "state", playing: true },
      { type: "state", playing: false },
      { type: "state", playing: true },
      { type: "state", playing: false },
    ]);
  });

  it("読み込み待ち（BUFFERING）は再生中の途中でも挟まるため、再生状態を送らない", () => {
    const { posted, fire } = bootPlayerScript();

    fire().onStateChange({ data: PLAYER_STATE.PLAYING });
    fire().onStateChange({ data: PLAYER_STATE.BUFFERING });

    expect(stateMessages(posted)).toEqual([{ type: "state", playing: true }]);
  });

  it("ABループ中に動画末尾で終了したときは、A点から再生し直すため停止中を送らない", () => {
    const { script, posted, fire } = bootPlayerScript();
    script.handleMsg(JSON.stringify({ action: "setLoop", enabled: true, pointA: 10, pointB: 120 }));

    fire().onStateChange({ data: PLAYER_STATE.ENDED });

    expect(stateMessages(posted)).toEqual([]);
  });

  it("止めた状態で始めたプレイヤーは、準備完了しても再生中を送らない", () => {
    const { posted, becomeReady } = bootPlayerScript({ ready: false, startsPaused: true });

    becomeReady();

    expect(stateMessages(posted)).toEqual([]);
  });

  it("別の枠から届いた再生の命令では、再生を始めず再生中も送らない", () => {
    const { player, posted, windowListener } = bootPlayerScript({ startsPaused: true });

    windowListener({ source: {}, origin: "https://www.youtube.com", data: JSON.stringify({ action: "play" }) });

    expect(player.playVideo).not.toHaveBeenCalled();
    expect(stateMessages(posted)).toEqual([]);
  });
});

describe("プレイヤーHTMLからアプリへのエラーの知らせ", () => {
  it.each([[100], [101], [150]])(
    "YouTubeプレイヤーがエラー %p を出したら、そのコードをアプリへ送る",
    (code) => {
      const { posted, fire } = bootPlayerScript();

      fire().onError({ data: code });

      expect(posted.filter((m) => m.type === "error")).toEqual([{ type: "error", code }]);
    },
  );

  it("YouTubeの再生スクリプトが読み込めなかったら（オフライン）、コード-1をアプリへ送る", () => {
    const { posted, createdElements } = bootPlayerScript();
    const [iframeApiTag] = createdElements;
    expect(iframeApiTag.src).toBe("https://www.youtube.com/iframe_api");

    iframeApiTag.onerror?.();

    expect(posted).toEqual([{ type: "error", code: -1 }]);
  });
});

describe("プレイヤーHTMLの大きさ", () => {
  function styleRules(): string {
    const html = buildYouTubeHtml("abc123def45");
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";
    return style.replace(/\s+/g, " ");
  }

  it("html・body をWebViewの高さいっぱいにする（無いとiframeが既定の150pxになり枠より小さく表示される）", () => {
    expect(styleRules()).toMatch(/html, body \{[^}]*height: 100%;[^}]*\}/);
  });

  it("html・body の余白を0にし、はみ出しでスクロールさせない", () => {
    const rules = styleRules();
    expect(rules).toMatch(/\* \{[^}]*margin: 0;[^}]*\}/);
    expect(rules).toMatch(/html, body \{[^}]*overflow: hidden;[^}]*\}/);
  });

  it("プレイヤー（iframe）をブロック表示で枠いっぱいに広げる", () => {
    expect(styleRules()).toMatch(/#player \{[^}]*display: block;[^}]*width: 100%;[^}]*height: 100%;[^}]*\}/);
  });
});

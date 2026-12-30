import * as fc from "fast-check";
import { DEFAULT_TARGET_REPS, extractStartSeconds, extractVideoId, practiceTimerSeconds, usePracticeStore } from "../practice";
import type { PracticePhrase } from "@/shared/types/models";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";

const initialState = usePracticeStore.getState();

function makePhrase(overrides: Partial<PracticePhrase> = {}): PracticePhrase {
  return {
    id: "p1",
    videoId: "abc123def45",
    videoTitle: "テスト動画",
    name: "フレーズ",
    startSec: 10,
    endSec: 20,
    initialBpm: 80,
    targetBpm: 120,
    playbackRate: 1,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
});

describe("extractVideoId", () => {
  it("youtu.beの短縮URLからIDを抽出する", () => {
    expect(extractVideoId("https://youtu.be/abcdefghijk?si=xxxx")).toBe("abcdefghijk");
  });

  it("watch URLからIDを抽出する", () => {
    expect(extractVideoId("https://www.youtube.com/watch?v=abcdefghijk&t=30s")).toBe(
      "abcdefghijk",
    );
  });

  it("vが先頭でないwatch URLからもIDを抽出する", () => {
    expect(
      extractVideoId("https://m.youtube.com/watch?app=desktop&v=abcdefghijk&feature=share"),
    ).toBe("abcdefghijk");
  });

  it("shorts URLからIDを抽出する", () => {
    expect(extractVideoId("https://www.youtube.com/shorts/abcdefghijk")).toBe("abcdefghijk");
  });

  it("live URLからIDを抽出する", () => {
    expect(extractVideoId("https://www.youtube.com/live/abcdefghijk?feature=share")).toBe(
      "abcdefghijk",
    );
  });

  it("生の動画IDをそのまま受け付ける", () => {
    expect(extractVideoId("abcdefghijk")).toBe("abcdefghijk");
  });

  it("不正なURLはnullを返す", () => {
    expect(extractVideoId("https://example.com/not-a-video")).toBeNull();
  });

  it("embed URLからIDを抽出する", () => {
    expect(extractVideoId("https://www.youtube.com/embed/abcdefghijk?start=10")).toBe(
      "abcdefghijk",
    );
  });

  it("スキームを省いたURLや末尾の#付きURLからもIDを抽出する", () => {
    expect(extractVideoId("youtube.com/watch?v=abcdefghijk")).toBe("abcdefghijk");
    expect(extractVideoId("https://youtu.be/abcdefghijk#t=30")).toBe("abcdefghijk");
  });

  it.each([
    ["YouTube以外のホストのクエリに含まれるURL", "https://evil.example/?next=youtu.be/dQw4w9WgXcQ"],
    ["末尾が欠けたyoutu.beのURL", "https://youtu.be/dQw4w9WgX#t=30"],
    ["vが11文字に満たずハッシュに別のvがあるURL", "https://www.youtube.com/watch?v=abc#v=dQw4w9WgXcQ"],
    ["youtube.comで終わる別ドメイン", "https://notyoutube.com/watch?v=dQw4w9WgXcQ"],
    ["IDに記号を含むURL", "https://www.youtube.com/watch?v=dQw4w9W%27%3E"],
    ["ユーザー情報で別ホストに向けたURL", "https://youtube.com@evil.example/watch?v=dQw4w9WgXcQ"],
    ["動画IDの位置にない11文字", "https://www.youtube.com/channel/dQw4w9WgXcQ"],
  ])("%sはnullを返す", (_label, input) => {
    expect(extractVideoId(input)).toBeNull();
  });
});

describe("extractStartSeconds", () => {
  it.each([
    ["https://youtu.be/dQw4w9WgXcQ?t=83", 83],
    ["https://youtu.be/dQw4w9WgXcQ?si=abc&t=83", 83],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=83s", 83],
    ["https://www.youtube.com/watch?t=1m23s&v=dQw4w9WgXcQ", 83],
    ["https://youtu.be/dQw4w9WgXcQ?t=1h2m3s", 3723],
    ["https://youtu.be/dQw4w9WgXcQ?t=2m", 120],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ?start=83", 83],
    ["https://youtu.be/dQw4w9WgXcQ#t=83", 83],
    ["https://youtu.be/dQw4w9WgXcQ?t=0", 0],
  ])("%s は %i 秒", (url, seconds) => {
    expect(extractStartSeconds(url)).toBe(seconds);
  });

  it.each([
    ["指定なし", "https://youtu.be/dQw4w9WgXcQ?si=abc"],
    ["数字でない", "https://youtu.be/dQw4w9WgXcQ?t=abc"],
    ["負の値", "https://youtu.be/dQw4w9WgXcQ?t=-5"],
    ["空", "https://youtu.be/dQw4w9WgXcQ?t="],
    ["小数", "https://youtu.be/dQw4w9WgXcQ?t=1.5"],
    ["桁が大きすぎる", `https://youtu.be/dQw4w9WgXcQ?t=${"9".repeat(30)}`],
    ["動画IDだけ", "dQw4w9WgXcQ"],
    ["YouTube以外", "https://example.com/watch?t=83"],
  ])("%sならnull", (_label, url) => {
    expect(extractStartSeconds(url)).toBeNull();
  });
});

describe("loadVideo の再生開始位置", () => {
  it("startSecondsを渡すとそこから始め、無ければ0から始める", () => {
    usePracticeStore.getState().loadVideo("dQw4w9WgXcQ", "", { startSeconds: 83 });
    expect(usePracticeStore.getState().videoStartSeconds).toBe(83);

    usePracticeStore.getState().loadVideo("dQw4w9WgXcQ");
    expect(usePracticeStore.getState().videoStartSeconds).toBe(0);
  });
});

const ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-".split("");

const videoIdArb = fc
  .array(fc.constantFrom(...ID_CHARS), { minLength: 11, maxLength: 11 })
  .map((chars) => chars.join(""));

const schemeArb = fc.constantFrom("", "http://", "https://", "Https://", "HTTPS://");

const portArb = fc.option(
  fc.integer({ min: 0, max: 65535 }).map((port) => `:${port}`),
  { nil: "" },
);

const youtubeHostArb = fc.mixedCase(
  fc.constantFrom("", "www.", "m.", "music.").map((sub) => `${sub}youtube.com`),
);

const shortHostArb = fc.mixedCase(fc.constant("youtu.be"));

const extraQueryArb = fc.constantFrom("", "?si=AbCd_-12&t=30s");

const fragmentArb = fc.constantFrom("", "#t=30");

const queryParamArb = fc
  .tuple(
    fc.oneof(
      fc.constantFrom("ev", "rev", "app", "feature", "list", "t", "si"),
      fc.stringMatching(/^[a-z]{1,5}$/),
    ),
    fc.stringMatching(/^[A-Za-z0-9_.~-]{0,12}$/),
  )
  .filter(([key]) => key !== "v")
  .map(([key, value]) => `${key}=${value}`);

const watchUrlArb = (idArb: fc.Arbitrary<string>) =>
  fc
    .record({
      scheme: schemeArb,
      host: youtubeHostArb,
      port: portArb,
      before: fc.array(queryParamArb, { maxLength: 3 }),
      id: idArb,
      after: fc.array(queryParamArb, { maxLength: 3 }),
      fragment: fragmentArb,
    })
    .map(({ scheme, host, port, before, id, after, fragment }) => ({
      id,
      url: `${scheme}${host}${port}/watch?${[...before, `v=${id}`, ...after].join("&")}${fragment}`,
    }));

const pathUrlArb = (idArb: fc.Arbitrary<string>) =>
  fc
    .record({
      scheme: schemeArb,
      host: youtubeHostArb,
      port: portArb,
      prefix: fc.constantFrom("shorts", "live", "embed"),
      id: idArb,
      query: extraQueryArb,
      fragment: fragmentArb,
    })
    .map(({ scheme, host, port, prefix, id, query, fragment }) => ({
      id,
      url: `${scheme}${host}${port}/${prefix}/${id}${query}${fragment}`,
    }));

const shortUrlArb = (idArb: fc.Arbitrary<string>, extraPathArb: fc.Arbitrary<string>) =>
  fc
    .record({
      scheme: schemeArb,
      host: shortHostArb,
      port: portArb,
      id: idArb,
      extraPath: extraPathArb,
      query: extraQueryArb,
      fragment: fragmentArb,
    })
    .map(({ scheme, host, port, id, extraPath, query, fragment }) => ({
      id,
      url: `${scheme}${host}${port}/${id}${extraPath}${query}${fragment}`,
    }));

// 末尾のパスが11文字だと「最後のパスをIDとして取る」誤りを見逃しうるため、8文字までに抑える
const extraPathArb = fc.option(fc.stringMatching(/^(\/[a-z0-9]{1,8}){1,3}$/), { nil: "" });

const validUrlArb = fc.oneof(
  watchUrlArb(videoIdArb),
  pathUrlArb(videoIdArb),
  shortUrlArb(videoIdArb, extraPathArb),
);

// URLの区切りになる # ? & / を含めると、切り詰められた残りが正しいIDになりうるため除く
const invalidIdArb = fc.oneof(
  fc
    .array(fc.constantFrom(...ID_CHARS), { maxLength: 20 })
    .filter((chars) => chars.length !== 11)
    .map((chars) => chars.join("")),
  fc
    .tuple(
      fc.array(fc.constantFrom(...ID_CHARS), { minLength: 10, maxLength: 10 }),
      fc.constantFrom(..."!$'()*+,;:@%.=~".split("")),
      fc.nat({ max: 10 }),
    )
    .map(([chars, symbol, index]) => {
      const mixed = [...chars];
      mixed.splice(index, 0, symbol);
      return mixed.join("");
    }),
);

const foreignHostArb = fc
  .tuple(
    fc.constantFrom("", "notyoutube.com.", "youtube.com.", "youtu.be.", "www."),
    fc.stringMatching(/^[a-z0-9-]{1,10}$/),
    fc.constantFrom("example", "test", "invalid", "com"),
  )
  .map(([prefix, label, tld]) => `${prefix}${label}.${tld}`)
  .filter((host) => !/(^|\.)(youtube\.com|youtu\.be)$/.test(host));

const foreignUrlArb = fc
  .record({
    scheme: schemeArb,
    host: foreignHostArb,
    port: portArb,
    embedded: validUrlArb,
    placement: fc.constantFrom("query", "userinfo", "path"),
  })
  .map(({ scheme, host, port, embedded, placement }) => {
    const { url } = embedded;
    if (placement === "query") return `${scheme}${host}${port}/?next=${url}`;
    if (placement === "path") return `${scheme}${host}${port}/redirect/${url}`;
    return `${scheme}${url.replace(/^[a-z]*:\/\//i, "").replace(/[/?#].*$/, "")}@${host}${port}/watch?v=${embedded.id}`;
  });

describe("extractVideoId（URLの書き方の揺れ）", () => {
  it("スキーム・ホストの大文字小文字・ポート・前後のパラメータ・末尾が揺れても、正しい形のURLならそのIDを返す", () => {
    fc.assert(
      fc.property(validUrlArb, ({ id, url }) => {
        expect(extractVideoId(url)).toBe(id);
      }),
    );
  });

  it("v= で終わる別のパラメータに11文字の値があっても、v= の値をIDとして返す", () => {
    fc.assert(
      fc.property(
        schemeArb,
        youtubeHostArb,
        fc.constantFrom("ev", "rev", "dev", "nav"),
        videoIdArb,
        videoIdArb,
        (scheme, host, decoyKey, decoyId, id) => {
          expect(extractVideoId(`${scheme}${host}/watch?${decoyKey}=${decoyId}&v=${id}`)).toBe(id);
          expect(extractVideoId(`${scheme}${host}/watch?${decoyKey}=${decoyId}`)).toBeNull();
        },
      ),
    );
  });

  it("ホストが youtube.com・youtu.be で終わらないURLは、YouTubeのURLを埋め込んでいてもnullを返す", () => {
    fc.assert(
      fc.property(foreignUrlArb, (url) => {
        expect(extractVideoId(url)).toBeNull();
      }),
    );
  });

  it("IDが11文字でない・使えない記号を含むURLはnullを返す", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          watchUrlArb(invalidIdArb),
          pathUrlArb(invalidIdArb),
          shortUrlArb(invalidIdArb, fc.constant("")),
        ),
        ({ url }) => {
          expect(extractVideoId(url)).toBeNull();
        },
      ),
    );
  });
});

describe("startPhrasePractice", () => {
  it("目標回数を既定値、弾き終えた回数を0にして練習を始める", () => {
    usePracticeStore.getState().startPhrasePractice(makePhrase(), todayGoalBpm(85));

    const { activePhrasePractice, metronomeBpm } = usePracticeStore.getState();
    expect(activePhrasePractice).toMatchObject({
      goalBpm: 85,
      targetReps: DEFAULT_TARGET_REPS,
      completedReps: 0,
    });
    expect(DEFAULT_TARGET_REPS).toBe(3);
    expect(metronomeBpm).toBe(85);
  });

  it("同じフレーズを開始し直すと弾き終えた回数は0に戻る", () => {
    const { startPhrasePractice, incrementCompletedReps } = usePracticeStore.getState();
    startPhrasePractice(makePhrase(), todayGoalBpm(85));
    incrementCompletedReps();

    startPhrasePractice(makePhrase(), todayGoalBpm(85));

    expect(usePracticeStore.getState().activePhrasePractice?.completedReps).toBe(0);
  });
});

describe("動画を読み込むと練習サブタブは「練習」に戻る", () => {
  it.each(["presets", "favorites"] as const)(
    "%sを開いたままstartPhrasePracticeを呼ぶとpracticeになる",
    (subTab) => {
      usePracticeStore.getState().setPracticeSubTab(subTab);

      usePracticeStore.getState().startPhrasePractice(makePhrase(), todayGoalBpm(85));

      expect(usePracticeStore.getState().practiceSubTab).toBe("practice");
    },
  );

  it.each(["presets", "favorites"] as const)(
    "%sを開いたままloadVideoを呼ぶとpracticeになる",
    (subTab) => {
      usePracticeStore.getState().setPracticeSubTab(subTab);

      usePracticeStore.getState().loadVideo("abc123def45", "テスト動画");

      expect(usePracticeStore.getState().practiceSubTab).toBe("practice");
    },
  );
});

describe("startPracticeOnLoadedVideo", () => {
  function prepareLoadedVideo() {
    const store = usePracticeStore.getState();
    store.loadVideo("abc123def45", "テスト動画");
    store.markPlayerReady(120);
    store.setABLoop({ pointA: 10, pointB: 20, enabled: true });
    store.addBookmark({ id: "b1", time: 15, label: "サビ前", createdAt: "2026-09-01T00:00:00.000Z" });
  }

  it("読み込み済みの動画を作り直さず、ブックマークも残したまま練習中にする", () => {
    prepareLoadedVideo();
    const before = usePracticeStore.getState();

    usePracticeStore.getState().startPracticeOnLoadedVideo(makePhrase(), todayGoalBpm(90));

    const after = usePracticeStore.getState();
    expect(after.videoLoadNonce).toBe(before.videoLoadNonce);
    expect(after.videoRetargetNonce).toBe(before.videoRetargetNonce);
    expect(after.bookmarks).toEqual(before.bookmarks);
    expect(after.abLoop).toEqual(before.abLoop);
    expect(after.activePhrasePractice?.phrase.id).toBe("p1");
  });

  it("目標BPM・目標回数・回数・開始時刻・メトロノームBPMは、選び直して始める経路と同じ値になる", () => {
    jest.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const phrase = makePhrase({ id: "p2" });

    prepareLoadedVideo();
    usePracticeStore.getState().startPracticeOnLoadedVideo(phrase, todayGoalBpm(90));
    const viaSave = usePracticeStore.getState();

    usePracticeStore.setState(initialState, true);
    usePracticeStore.getState().startPhrasePractice(phrase, todayGoalBpm(90));
    const viaReselect = usePracticeStore.getState();

    expect(viaSave.activePhrasePractice).toEqual(viaReselect.activePhrasePractice);
    expect(viaSave.metronomeBpm).toBe(viaReselect.metronomeBpm);
    expect(viaSave.pendingAttemptId).toBeNull();
    jest.restoreAllMocks();
  });

  it("別のフレーズの練習中でも、新しいフレーズの回数0から始め、前の結果記録用IDを持ち越さない", () => {
    const store = usePracticeStore.getState();
    store.startPhrasePractice(makePhrase({ id: "old", videoId: "abc123def45" }), todayGoalBpm(85));
    store.markPlayerReady(120);
    store.incrementCompletedReps();
    store.beginResultEntry("attempt-old");

    usePracticeStore.getState().startPracticeOnLoadedVideo(makePhrase({ id: "new" }), todayGoalBpm(90));

    const state = usePracticeStore.getState();
    expect(state.activePhrasePractice).toMatchObject({ phrase: { id: "new" }, completedReps: 0, goalBpm: 90 });
    expect(state.pendingAttemptId).toBeNull();
    expect(state.metronomeBpm).toBe(90);
  });

  it("読み込み中の動画と別の動画のフレーズなら、そのフレーズの動画を読み込んで始める", () => {
    prepareLoadedVideo();
    const before = usePracticeStore.getState();

    usePracticeStore.getState().startPracticeOnLoadedVideo(makePhrase({ videoId: "zyx987wvu65" }), todayGoalBpm(90));

    const after = usePracticeStore.getState();
    expect(after.loadedVideoId).toBe("zyx987wvu65");
    expect(after.videoLoadNonce).toBe(before.videoLoadNonce + 1);
    expect(after.activePhrasePractice?.completedReps).toBe(0);
  });
});

describe("restorePhraseSettings", () => {
  it("区間を解除した後でも、フレーズの開始・終了位置・有効なABループに戻し、回数と開始時刻は保つ", () => {
    const { startPhrasePractice, incrementCompletedReps, clearABLoop, setPlaybackRate, setMetronomeBpm } =
      usePracticeStore.getState();
    const phrase = makePhrase({ startSec: 12, endSec: 34, playbackRate: 0.75 });
    startPhrasePractice(phrase, todayGoalBpm(85));
    incrementCompletedReps();
    incrementCompletedReps();
    const startedAt = usePracticeStore.getState().activePhrasePractice?.startedAt;
    clearABLoop();
    setPlaybackRate(1);
    setMetronomeBpm(100);

    usePracticeStore.getState().restorePhraseSettings(phrase, todayGoalBpm(85));

    const state = usePracticeStore.getState();
    expect(state.abLoop).toEqual({ pointA: 12, pointB: 34, enabled: true });
    expect(state.playbackRate).toBe(0.75);
    expect(state.metronomeBpm).toBe(85);
    expect(state.activePhrasePractice?.completedReps).toBe(2);
    expect(state.activePhrasePractice?.startedAt).toBe(startedAt);
  });

  it("練習中のフレーズと別のフレーズを渡したときは何もしない", () => {
    const { startPhrasePractice, clearABLoop } = usePracticeStore.getState();
    startPhrasePractice(makePhrase(), todayGoalBpm(85));
    clearABLoop();
    const before = usePracticeStore.getState();

    usePracticeStore.getState().restorePhraseSettings(makePhrase({ id: "p2", startSec: 1, endSec: 2 }), todayGoalBpm(60));

    const after = usePracticeStore.getState();
    expect(after.abLoop).toEqual(before.abLoop);
    expect(after.metronomeBpm).toBe(before.metronomeBpm);
    expect(after.activePhrasePractice).toBe(before.activePhrasePractice);
  });
});

describe("incrementCompletedReps", () => {
  it("増やした後の回数を返し、目標回数を超えても数え続ける", () => {
    const { startPhrasePractice, incrementCompletedReps } = usePracticeStore.getState();
    startPhrasePractice(makePhrase(), todayGoalBpm(85));

    expect([1, 2, 3, 4].map(() => incrementCompletedReps())).toEqual([1, 2, 3, 4]);
    expect(usePracticeStore.getState().activePhrasePractice?.completedReps).toBe(4);
  });

  it("練習中でなければ0を返し状態を変えない", () => {
    expect(usePracticeStore.getState().incrementCompletedReps()).toBe(0);
    expect(usePracticeStore.getState().activePhrasePractice).toBeNull();
  });

  it("別の動画を読み込むと練習中の状態ごと解除される", () => {
    const { startPhrasePractice, incrementCompletedReps, loadVideo } = usePracticeStore.getState();
    startPhrasePractice(makePhrase(), todayGoalBpm(85));
    incrementCompletedReps();

    loadVideo("zyx987wvu65");

    expect(usePracticeStore.getState().activePhrasePractice).toBeNull();
    expect(usePracticeStore.getState().incrementCompletedReps()).toBe(0);
  });
});

describe("decrementCompletedReps", () => {
  it("減らした後の回数を返し、0未満にはしない", () => {
    const { startPhrasePractice, incrementCompletedReps, decrementCompletedReps } = usePracticeStore.getState();
    startPhrasePractice(makePhrase(), todayGoalBpm(85));
    incrementCompletedReps();
    incrementCompletedReps();

    expect([1, 2, 3].map(() => decrementCompletedReps())).toEqual([1, 0, 0]);
    expect(usePracticeStore.getState().activePhrasePractice?.completedReps).toBe(0);
  });

  it("練習中でなければ0を返し状態を変えない", () => {
    expect(usePracticeStore.getState().decrementCompletedReps()).toBe(0);
    expect(usePracticeStore.getState().activePhrasePractice).toBeNull();
  });
});

describe("pendingAttemptIdの寿命", () => {
  it("記録の入力を2回始めても、1回目に払い出したIDを返す", () => {
    const { startPhrasePractice, beginResultEntry } = usePracticeStore.getState();
    startPhrasePractice(makePhrase(), todayGoalBpm(85));
    const first = beginResultEntry("id-1");

    expect(beginResultEntry("id-2")).toBe(first);
    expect(usePracticeStore.getState().pendingAttemptId).toBe("id-1");
  });

  it("同じフレーズを開始し直しても保存失敗後のpendingAttemptIdは保持される", () => {
    const { startPhrasePractice, beginResultEntry } = usePracticeStore.getState();
    const phrase = makePhrase();
    startPhrasePractice(phrase, todayGoalBpm(85));
    const pendingId = beginResultEntry("pending-1");

    startPhrasePractice(phrase, todayGoalBpm(85));

    expect(usePracticeStore.getState().pendingAttemptId).toBe(pendingId);
  });

  it("別のフレーズを開始するとpendingAttemptIdはクリアされる", () => {
    const { startPhrasePractice, beginResultEntry } = usePracticeStore.getState();
    startPhrasePractice(makePhrase({ id: "p1" }), todayGoalBpm(85));
    beginResultEntry("pending-1");

    startPhrasePractice(makePhrase({ id: "p2" }), todayGoalBpm(85));

    expect(usePracticeStore.getState().pendingAttemptId).toBeNull();
  });
});

describe("reloadVideo", () => {
  it("読み込み失敗の状態から、練習中のフレーズと区間を保ったまま動画を読み込み直す", () => {
    const phrase = makePhrase();
    usePracticeStore.getState().startPhrasePractice(phrase, todayGoalBpm(85));
    usePracticeStore.getState().incrementCompletedReps();
    usePracticeStore.getState().setPlayerError(-1);
    const before = usePracticeStore.getState();

    usePracticeStore.getState().reloadVideo();

    const after = usePracticeStore.getState();
    expect(after.videoLoadNonce).toBe(before.videoLoadNonce + 1);
    expect(after.playerError).toBeNull();
    expect(after.activePhrasePractice).toBe(before.activePhrasePractice);
    expect(after.abLoop).toBe(before.abLoop);
    expect(after.loadedVideoId).toBe(phrase.videoId);
    expect(after.videoStartSeconds).toBe(phrase.startSec);
    expect(after.pendingAttemptId).toBe(before.pendingAttemptId);
  });
});

describe("rebuildPlayer", () => {
  it("練習の内容を保ったまま、渡した再生位置から一時停止の状態でプレイヤーを作り直す", () => {
    usePracticeStore.getState().startPhrasePractice(makePhrase(), todayGoalBpm(85));
    usePracticeStore.getState().incrementCompletedReps();
    usePracticeStore.getState().beginResultEntry("pending-1");
    usePracticeStore.getState().addBookmark({ id: "b1", time: 5, label: "1", createdAt: "2026-09-01T00:00:00.000Z" });
    usePracticeStore.getState().markPlayerReady(200);
    usePracticeStore.getState().setPlaybackRate(0.75);
    const before = usePracticeStore.getState();

    usePracticeStore.getState().rebuildPlayer(14.6);

    expect(usePracticeStore.getState()).toEqual({
      ...before,
      playerReady: false,
      duration: null,
      videoStartSeconds: 14.6,
      videoInitialRate: 0.75,
      videoLoadNonce: before.videoLoadNonce + 1,
      videoStartsPaused: true,
    });
  });

  it("その後に「もう一度読み込む」を押したら、同じ再生位置から再生を始める", () => {
    usePracticeStore.getState().startPhrasePractice(makePhrase(), todayGoalBpm(85));
    usePracticeStore.getState().rebuildPlayer(14.6);

    usePracticeStore.getState().reloadVideo();

    expect(usePracticeStore.getState()).toMatchObject({ videoStartSeconds: 14.6, videoStartsPaused: false });
  });

  it("動画を開いていなければ何もしない", () => {
    const before = usePracticeStore.getState();

    usePracticeStore.getState().rebuildPlayer(14.6);

    expect(usePracticeStore.getState()).toEqual(before);
  });
});

describe("loadVideo のプレイヤー再利用", () => {
  it("準備済みの同じ動画の別フレーズへ切り替えると、作り直さずに区間と開始位置だけを差し替える", () => {
    const first = makePhrase({ id: "p1", startSec: 10, endSec: 20 });
    const second = makePhrase({ id: "p2", startSec: 30.9, endSec: 40, playbackRate: 0.75 });
    usePracticeStore.getState().startPhrasePractice(first, todayGoalBpm(85));
    usePracticeStore.getState().markPlayerReady(200);
    const before = usePracticeStore.getState();

    usePracticeStore.getState().startPhrasePractice(second, todayGoalBpm(90));

    const after = usePracticeStore.getState();
    expect(after.videoLoadNonce).toBe(before.videoLoadNonce);
    expect(after.videoRetargetNonce).toBe(before.videoRetargetNonce + 1);
    expect(after.duration).toBe(200);
    expect(after.videoStartSeconds).toBe(30.9);
    expect(after.videoInitialRate).toBe(0.75);
    expect(after.abLoop).toEqual({ pointA: 30.9, pointB: 40, enabled: true });
    expect(after.activePhrasePractice?.phrase.id).toBe("p2");
  });

  it("同じ動画でもプレイヤーの準備前なら作り直す", () => {
    usePracticeStore.getState().startPhrasePractice(makePhrase({ id: "p1" }), todayGoalBpm(85));
    const before = usePracticeStore.getState();

    usePracticeStore.getState().startPhrasePractice(makePhrase({ id: "p2" }), todayGoalBpm(85));

    const after = usePracticeStore.getState();
    expect(after.videoLoadNonce).toBe(before.videoLoadNonce + 1);
    expect(after.videoRetargetNonce).toBe(before.videoRetargetNonce);
  });

  it("別の動画なら準備済みでも作り直し、準備前・長さ不明に戻す", () => {
    usePracticeStore.getState().startPhrasePractice(makePhrase({ id: "p1" }), todayGoalBpm(85));
    usePracticeStore.getState().markPlayerReady(200);
    const before = usePracticeStore.getState();

    usePracticeStore.getState().startPhrasePractice(makePhrase({ id: "p2", videoId: "zyx987wvu65" }), todayGoalBpm(85));

    const after = usePracticeStore.getState();
    expect(after.videoLoadNonce).toBe(before.videoLoadNonce + 1);
    expect(after.videoRetargetNonce).toBe(before.videoRetargetNonce);
    expect(after.playerReady).toBe(false);
    expect(after.duration).toBeNull();
  });

  it("読み込みエラー中は同じ動画でも作り直す", () => {
    usePracticeStore.getState().startPhrasePractice(makePhrase({ id: "p1" }), todayGoalBpm(85));
    usePracticeStore.getState().markPlayerReady(200);
    usePracticeStore.getState().setPlayerError(150);
    const before = usePracticeStore.getState();

    usePracticeStore.getState().startPhrasePractice(makePhrase({ id: "p2" }), todayGoalBpm(85));

    expect(usePracticeStore.getState().videoLoadNonce).toBe(before.videoLoadNonce + 1);
    expect(usePracticeStore.getState().playerError).toBeNull();
  });

  it("reloadVideo は準備済みでも従来どおり作り直す", () => {
    usePracticeStore.getState().startPhrasePractice(makePhrase({ id: "p1" }), todayGoalBpm(85));
    usePracticeStore.getState().markPlayerReady(200);
    const before = usePracticeStore.getState();

    usePracticeStore.getState().reloadVideo();

    const after = usePracticeStore.getState();
    expect(after.videoLoadNonce).toBe(before.videoLoadNonce + 1);
    expect(after.videoRetargetNonce).toBe(before.videoRetargetNonce);
    expect(after.playerReady).toBe(false);
    expect(after.duration).toBeNull();
  });
});

describe("プレイヤーの準備と動画の長さ", () => {
  it("長さ不明（null）の準備完了でも準備済みになり、同じ動画への切り替えでプレイヤーを作り直さない", () => {
    usePracticeStore.getState().startPhrasePractice(makePhrase({ id: "p1" }), todayGoalBpm(85));
    usePracticeStore.getState().markPlayerReady(null);
    const before = usePracticeStore.getState();

    usePracticeStore.getState().startPhrasePractice(makePhrase({ id: "p2" }), todayGoalBpm(85));

    const after = usePracticeStore.getState();
    expect(before.playerReady).toBe(true);
    expect(before.duration).toBeNull();
    expect(after.videoLoadNonce).toBe(before.videoLoadNonce);
    expect(after.videoRetargetNonce).toBe(before.videoRetargetNonce + 1);
    expect(after.playerReady).toBe(true);
  });

  it("後から届いた長さを記録し、長さ不明の準備完了が後に届いても消さない", () => {
    usePracticeStore.getState().loadVideo("abc123def45");
    usePracticeStore.getState().setDuration(240);

    usePracticeStore.getState().markPlayerReady(null);

    expect(usePracticeStore.getState()).toMatchObject({ playerReady: true, duration: 240 });
  });

  it("resetPlayerReady で準備前・長さ不明に戻る", () => {
    usePracticeStore.getState().loadVideo("abc123def45");
    usePracticeStore.getState().markPlayerReady(240);

    usePracticeStore.getState().resetPlayerReady();

    expect(usePracticeStore.getState()).toMatchObject({ playerReady: false, duration: null });
  });
});

describe("練習タイマー", () => {
  function stoppedSeconds(): number {
    const state = usePracticeStore.getState();
    expect(state.practiceStartTime).toBeNull();
    return practiceTimerSeconds(state, Date.now());
  }

  function measureSegments(segmentsMs: number[], nowSpy: jest.SpyInstance): void {
    const { startPracticeTimer, stopPracticeTimer } = usePracticeStore.getState();
    let now = 1_000_000;
    for (const ms of segmentsMs) {
      nowSpy.mockReturnValue(now);
      startPracticeTimer();
      now += ms;
      nowSpy.mockReturnValue(now);
      stopPracticeTimer();
      now += 5_000;
    }
  }

  it("開始と停止を繰り返すと、停止ごとの経過時間が足し合わされる（10.9秒＋5秒＝15秒）", () => {
    const nowSpy = jest.spyOn(Date, "now");
    const { startPracticeTimer, stopPracticeTimer } = usePracticeStore.getState();

    nowSpy.mockReturnValue(1_000_000);
    startPracticeTimer();
    nowSpy.mockReturnValue(1_010_900);
    stopPracticeTimer();
    expect(stoppedSeconds()).toBe(10);

    nowSpy.mockReturnValue(2_000_000);
    startPracticeTimer();
    nowSpy.mockReturnValue(2_005_000);
    stopPracticeTimer();

    expect(stoppedSeconds()).toBe(15);
    nowSpy.mockRestore();
  });

  it("1.9秒ずつ10回止めては再開すると、端数を捨てずに19秒になる", () => {
    const nowSpy = jest.spyOn(Date, "now");

    measureSegments(Array(10).fill(1_900), nowSpy);

    expect(stoppedSeconds()).toBe(19);
    nowSpy.mockRestore();
  });

  it("何回止めても、停止後の経過秒は区間の合計ミリ秒を1回だけ切り捨てた値になる", () => {
    const nowSpy = jest.spyOn(Date, "now");
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 600_000 }), { minLength: 1, maxLength: 20 }), (segmentsMs) => {
        usePracticeStore.getState().resetPracticeTimer();

        measureSegments(segmentsMs, nowSpy);

        const totalMs = segmentsMs.reduce((sum, ms) => sum + ms, 0);
        expect(stoppedSeconds()).toBe(Math.floor(totalMs / 1000));
      }),
      { numRuns: 300, seed: 482 },
    );
    nowSpy.mockRestore();
  });

  it("計測していないときに停止しても経過時間は変わらない", () => {
    usePracticeStore.setState({ elapsedMs: 12_000 });

    usePracticeStore.getState().stopPracticeTimer();

    expect(usePracticeStore.getState().elapsedMs).toBe(12_000);
  });

  it("リセットすると経過時間が0になり、計測も止まる", () => {
    usePracticeStore.setState({ elapsedMs: 30_000, practiceStartTime: 1_000_000 });

    usePracticeStore.getState().resetPracticeTimer();

    expect(usePracticeStore.getState()).toMatchObject({ elapsedMs: 0, practiceStartTime: null });
  });
});

describe("ブックマーク", () => {
  function bookmark(id: string, time: number) {
    return { id, time, label: id, createdAt: "2026-09-01T00:00:00.000Z" };
  }

  it("順不同で追加しても時刻の昇順に並ぶ", () => {
    const { addBookmark } = usePracticeStore.getState();
    addBookmark(bookmark("b1", 50));
    addBookmark(bookmark("b2", 10));
    addBookmark(bookmark("b3", 30));

    expect(usePracticeStore.getState().bookmarks.map((b) => b.id)).toEqual(["b2", "b3", "b1"]);
  });

  it("削除すると指定した1件だけが消え、残りは順序を保つ", () => {
    const { addBookmark, removeBookmark } = usePracticeStore.getState();
    addBookmark(bookmark("b1", 10));
    addBookmark(bookmark("b2", 20));
    addBookmark(bookmark("b3", 30));

    removeBookmark("b2");

    expect(usePracticeStore.getState().bookmarks.map((b) => b.id)).toEqual(["b1", "b3"]);
  });

  it("動画を閉じるとブックマークは空になる", () => {
    const { loadVideo, addBookmark, clearVideo } = usePracticeStore.getState();
    loadVideo("abc123def45", "テスト動画");
    addBookmark(bookmark("b1", 10));

    clearVideo();

    expect(usePracticeStore.getState().bookmarks).toEqual([]);
  });
});

describe("記録シートを開く依頼", () => {
  beforeEach(() => {
    usePracticeStore.setState({ resultEntryRequest: null, toolsSheetOpen: false, addVideoSheetOpen: false });
  });

  it("シートが開いていなければ、すぐ開ける依頼にし、受け取る練習サブタブへ切り替える", () => {
    usePracticeStore.setState({ practiceSubTab: "favorites" });

    usePracticeStore.getState().requestResultEntry();

    expect(usePracticeStore.getState().resultEntryRequest).toBe("ready");
    expect(usePracticeStore.getState().practiceSubTab).toBe("practice");
  });

  it.each(["toolsSheetOpen", "addVideoSheetOpen"] as const)(
    "%s のシートが開いていれば閉じ、閉じ終わりの知らせを受けてから開ける依頼にする",
    (sheet) => {
      usePracticeStore.setState({ [sheet]: true });

      usePracticeStore.getState().requestResultEntry();
      expect(usePracticeStore.getState()[sheet]).toBe(false);
      expect(usePracticeStore.getState().resultEntryRequest).toBe("afterSheetDismissed");

      usePracticeStore.getState().notifySheetDismissed();
      expect(usePracticeStore.getState().resultEntryRequest).toBe("ready");
    },
  );

  it("依頼が無いときに閉じ終わりの知らせを受けても依頼にしない", () => {
    usePracticeStore.getState().notifySheetDismissed();

    expect(usePracticeStore.getState().resultEntryRequest).toBeNull();
  });
});

describe("拍子", () => {
  it("フレーズの練習を始めると、そのフレーズの拍子になる。決めていないフレーズは4拍", () => {
    const store = usePracticeStore.getState();
    store.startPhrasePractice(makePhrase({ beatsPerBar: 3 }), todayGoalBpm(90));
    expect(usePracticeStore.getState().metronomeBeatsPerBar).toBe(3);

    store.startPhrasePractice(makePhrase({ id: "p2" }), todayGoalBpm(90));
    expect(usePracticeStore.getState().metronomeBeatsPerBar).toBe(4);
  });

  it("フレーズの拍子は、同じ動画を開き直しても残り、別の動画を開くか閉じると4拍に戻る", () => {
    const store = usePracticeStore.getState();
    const phrase = makePhrase({ beatsPerBar: 6 });
    store.startPhrasePractice(phrase, todayGoalBpm(90));
    store.loadVideo(phrase.videoId);
    expect(usePracticeStore.getState().metronomeBeatsPerBar).toBe(6);
    store.loadVideo("zyx987wvu65");
    expect(usePracticeStore.getState().metronomeBeatsPerBar).toBe(4);

    store.startPhrasePractice(phrase, todayGoalBpm(90));
    store.clearVideo();
    expect(usePracticeStore.getState().metronomeBeatsPerBar).toBe(4);
  });

  it("練習中に変えた拍子は、設定を元に戻すとフレーズの拍子に戻る", () => {
    const phrase = makePhrase({ beatsPerBar: 6 });
    const store = usePracticeStore.getState();
    store.startPhrasePractice(phrase, todayGoalBpm(90));
    store.setMetronomeBeatsPerBar(2);
    store.restorePhraseSettings(phrase, todayGoalBpm(90));
    expect(usePracticeStore.getState().metronomeBeatsPerBar).toBe(6);
  });
});

describe("動画の元のテンポ", () => {
  it("同じ動画を開き直しても残り、別の動画を開くか閉じると消える", () => {
    const store = usePracticeStore.getState();
    store.loadVideo("abc123def45");
    store.setOriginalTempo(128.4);
    store.loadVideo("abc123def45");
    expect(usePracticeStore.getState().originalTempo).toBe(128.4);

    store.loadVideo("zyx987wvu65");
    expect(usePracticeStore.getState().originalTempo).toBeNull();

    store.setOriginalTempo(100);
    store.clearVideo();
    expect(usePracticeStore.getState().originalTempo).toBeNull();
  });
});

describe("loadPreset", () => {
  const PRESET = { id: "preset-1", videoId: "abc123def45", title: "見本", category: "chord" as const };
  const LOOP = { startSec: 12.5, endSec: 18, bpm: 72 };

  it("見本の区間があれば、ループをオンにしてA点から始め、BPMを合わせる（メトロノームは鳴らさない）", () => {
    usePracticeStore.getState().loadPreset({ ...PRESET, loop: LOOP }, { offersSaveGuide: true });

    expect(usePracticeStore.getState()).toMatchObject({
      loadedVideoId: PRESET.videoId,
      videoTitle: "見本",
      abLoop: { pointA: 12.5, pointB: 18, enabled: true },
      videoStartSeconds: 12.5,
      metronomeBpm: 72,
      metronomeEnabled: false,
      sampleLoop: { startSec: 12.5, endSec: 18, offersSaveGuide: true },
    });
  });

  it("見本の区間が無ければ、先頭から区間なしで開き、BPMは変えず、案内も出さない", () => {
    usePracticeStore.getState().setMetronomeBpm(95);

    usePracticeStore.getState().loadPreset(PRESET, { offersSaveGuide: true });

    expect(usePracticeStore.getState()).toMatchObject({
      loadedVideoId: PRESET.videoId,
      abLoop: { pointA: null, pointB: null, enabled: false },
      videoStartSeconds: 0,
      metronomeBpm: 95,
      sampleLoop: null,
    });
  });

  it.each([
    ["別の動画を開く", () => usePracticeStore.getState().loadVideo("zyx987wvu65")],
    ["同じ動画をURLから開き直す", () => usePracticeStore.getState().loadVideo(PRESET.videoId)],
    ["動画を閉じる", () => usePracticeStore.getState().clearVideo()],
  ])("%sと、見本の区間の扱いをやめる", (_name, leave) => {
    usePracticeStore.getState().loadPreset({ ...PRESET, loop: LOOP }, { offersSaveGuide: true });

    leave();

    expect(usePracticeStore.getState().sampleLoop).toBeNull();
  });
});

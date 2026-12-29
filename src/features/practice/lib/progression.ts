import type { PhraseAttempt, PracticePhrase, TodayGoalBpm } from "@/shared/types/models";
import { BPM_MAX } from "@/shared/constants/bpm";
import type { PlaybackRate } from "@/shared/constants/playback";
import { isSamePracticeDay, practiceDateOf, toPracticeDay, type PracticeDay } from "@/shared/lib/practiceDay";

/** 今日の目標を達成した次の練習で引き上げるBPMの幅 */
const BPM_STEP = 5;

/** 今日の分のうち、並び順の先頭から選ぶ本数 */
const TODAY_PRIORITY_SLOTS = 2;

/** 今日の分として出すフレーズの最大本数。並び順の先頭に、いちばん長く練習していない1本を足す */
export const TODAY_MENU_SIZE = TODAY_PRIORITY_SLOTS + 1;

/** 今日の練習メニューでの優先区分。retry=前回あやしい/弾けなかった, stale=記録あり, fresh=未記録, graduated=目標BPM到達済み */
export type TodayMenuPriority = "retry" | "stale" | "fresh" | "graduated";

/** フレーズの「今日の記録を除いた目標」と、その目標に対する当日の達成状況 */
export type TodayProgress = {
  /** 今日の目標BPM。当日の記録を足しても変わらない（当日に基準を置き直したときだけ、そのBPMになる） */
  targetBeforeToday: TodayGoalBpm;
  /** 当日の記録を除いた到達BPM（当日に基準を置き直していれば、そのBPM）。今日の目標と並べて出す「前回」はこれを使う（targetBeforeTodayを上回らない） */
  reachedBeforeToday: number;
  /** 当日のok記録のうち最大のBPM（無ければundefined）。当日に基準を置き直していれば、それより前の記録は含めない */
  todayBestOkBpm: number | undefined;
  /** todayBestOkBpmがtargetBeforeToday以上なら達成 */
  reached: boolean;
};

/** 今日の練習メニューの1行分 */
export type TodayMenuEntry = {
  phrase: PracticePhrase;
  /** このフレーズの練習結果（順不同） */
  attempts: PhraseAttempt[];
  latest: PhraseAttempt | undefined;
  /** 今日の目標と達成状況。目標BPMはどの導線でもここを使う */
  today: TodayProgress;
  /** 練習を始めるときの動画の再生速度 */
  playbackRate: PlaybackRate;
  priority: TodayMenuPriority;
  /** 今日の分に入っているか。今日の練習を始める前の状態で選ぶため、当日の記録では変わらない */
  isInTodaySet: boolean;
};

const PRIORITY_ORDER: Record<TodayMenuPriority, number> = {
  retry: 0,
  stale: 1,
  fresh: 2,
  graduated: 3,
};

/**
 * 練習結果一覧から最新の1件を返す（dateで降順比較）
 * @param attempts - 対象フレーズの練習結果一覧
 */
export function getLatestAttempt(
  attempts: PhraseAttempt[],
): PhraseAttempt | undefined {
  if (attempts.length === 0) return undefined;
  return [...attempts].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  )[0];
}

/**
 * フレーズの練習を始めるときの再生速度を返す。最後に記録したときの速度で、速度の残る記録が無ければ保存時の速度
 * @param phrase - 対象フレーズ
 * @param attempts - 対象フレーズの練習結果一覧（順不同で可）
 */
export function resolvePlaybackRate(
  phrase: Pick<PracticePhrase, "playbackRate">,
  attempts: PhraseAttempt[],
): PlaybackRate {
  return getLatestAttempt(attempts.filter((a) => a.playbackRate !== undefined))?.playbackRate ?? phrase.playbackRate;
}

/** 到達BPMを数え始める起点 */
export type ReachedBpmBaseline = {
  bpm: number;
  /** 基準を置き直した日時。置き直していなければundefined（起点は保存時のBPM） */
  rebasedAt: string | undefined;
  /** 起点以降の練習結果（順不同）。到達BPM・卒業・目標BPMはこれだけから求める */
  attempts: PhraseAttempt[];
};

/**
 * 到達BPMの起点を返す
 *
 * 基準を置き直した記録（rebased）があれば最後の1件、無ければ保存時のBPM
 * @param phrase - 対象フレーズ
 * @param attempts - 対象フレーズの練習結果一覧（順不同で可）
 */
export function resolveBaseline(
  phrase: Pick<PracticePhrase, "initialBpm">,
  attempts: PhraseAttempt[],
): ReachedBpmBaseline {
  const base = getLatestAttempt(attempts.filter(isRebase));
  if (!base) return { bpm: phrase.initialBpm, rebasedAt: undefined, attempts };
  const rebasedTime = Date.parse(base.date);
  return {
    bpm: base.bpm,
    rebasedAt: base.date,
    attempts: attempts.filter((a) => Date.parse(a.date) >= rebasedTime),
  };
}

function isRebase(attempt: PhraseAttempt): boolean {
  return attempt.rebased === true && attempt.result === "ok";
}

/**
 * フレーズの到達BPMを返す（到達BPMの唯一の算出元）
 *
 * 起点のBPMと、起点以降の「弾けた」記録の最大BPMの大きい方。保存はしないため、記録を消せばその分だけ下がる
 * @param phrase - 対象フレーズ
 * @param attempts - 対象フレーズの練習結果一覧（順不同で可）
 */
export function resolveCurrentBpm(
  phrase: Pick<PracticePhrase, "initialBpm">,
  attempts: PhraseAttempt[],
): number {
  const baseline = resolveBaseline(phrase, attempts);
  return baseline.attempts.reduce(
    (max, attempt) =>
      attempt.result === "ok" && attempt.bpm > max ? attempt.bpm : max,
    baseline.bpm,
  );
}

type BpmProgression = { reachedBpm: number; goalBpm: number };

/**
 * 与えられた記録のあとの、到達BPMと次の練習日の目標BPMを求める
 *
 * 練習日ごとに、その日の目標以上で「弾けた」記録があれば到達BPMの+5へ進め、無ければ据え置く。
 * 同じ日の記録の順番や、達成したあとの失敗・遅いテンポの記録では変わらない
 */
function resolveProgression(
  phrase: Pick<PracticePhrase, "targetBpm" | "initialBpm">,
  attempts: PhraseAttempt[],
): BpmProgression {
  const baseline = resolveBaseline(phrase, attempts);
  let progression: BpmProgression = { reachedBpm: baseline.bpm, goalBpm: baseline.bpm };
  for (const dayAttempts of groupByDay(baseline.attempts)) {
    const goalBpm = resolveDayGoalBpm(progression, dayAttempts, phrase.targetBpm);
    const bestOkBpm = bestOkBpmOf(dayAttempts) ?? 0;
    const reachedBpm = Math.max(progression.reachedBpm, bestOkBpm);
    progression = {
      reachedBpm,
      goalBpm: bestOkBpm >= goalBpm ? capGoalBpm(reachedBpm + BPM_STEP, reachedBpm, phrase.targetBpm) : goalBpm,
    };
  }
  return progression;
}

/**
 * その日の目標BPMを返す
 *
 * 記録したときに出していた目標が残っていればそれを使う。今の目標BPMで計算し直すと、
 * 目標BPMを引き上げたときに過去や当日の達成が未達成に変わるため
 */
function resolveDayGoalBpm(before: BpmProgression, dayAttempts: PhraseAttempt[], targetBpm: number): number {
  const shownGoalBpms = dayAttempts.flatMap((a) => (a.goalBpm === undefined ? [] : [a.goalBpm]));
  const goalBpm = shownGoalBpms.length > 0 ? Math.max(...shownGoalBpms) : before.goalBpm;
  return capGoalBpm(goalBpm, before.reachedBpm, targetBpm);
}

/** 目標を到達BPM以上に保ち、フレーズの目標BPM（既に超えていれば到達BPM）とメトロノーム上限で止める */
function capGoalBpm(goalBpm: number, reachedBpm: number, targetBpm: number): number {
  return Math.min(Math.max(goalBpm, reachedBpm), Math.max(targetBpm, reachedBpm), BPM_MAX);
}

function bestOkBpmOf(attempts: PhraseAttempt[]): number | undefined {
  const okBpms = attempts.filter((a) => a.result === "ok").map((a) => a.bpm);
  return okBpms.length > 0 ? Math.max(...okBpms) : undefined;
}

/** 記録を練習日ごとにまとめ、日付の古い順に返す */
function groupByDay(attempts: PhraseAttempt[]): PhraseAttempt[][] {
  const byDay = new Map<PracticeDay, PhraseAttempt[]>();
  for (const attempt of attempts) {
    const day = toPracticeDay(new Date(attempt.date));
    byDay.set(day, [...(byDay.get(day) ?? []), attempt]);
  }
  return [...byDay].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, dayAttempts]) => dayAttempts);
}

/**
 * フレーズの当日の目標達成状況を計算する（今日の目標BPMの唯一の算出元）
 *
 * 当日の記録を含めて目標を求めると、今日ok記録を残すたびに目標が前進して達成判定がずれるため、
 * 目標は当日より前の記録から求める。当日に基準を置き直したときだけ、置き直したBPMを目標にする
 * @param phrase - 対象フレーズ
 * @param attempts - 対象フレーズの練習結果一覧（順不同で可）
 * @param now - 「今日」を決める基準日時（通知文面なら通知が届く日時）
 */
export function resolveTodayProgress(
  phrase: Pick<PracticePhrase, "targetBpm" | "initialBpm">,
  attempts: PhraseAttempt[],
  now: Date,
): TodayProgress {
  const practiceDay = toPracticeDay(now);
  const isToday = (date: string) => toPracticeDay(new Date(date)) === practiceDay;
  const baseline = resolveBaseline(phrase, attempts);
  const todayAttempts = baseline.attempts.filter((a) => isToday(a.date));
  const beforeToday =
    baseline.rebasedAt !== undefined && isToday(baseline.rebasedAt)
      ? { reachedBpm: baseline.bpm, goalBpm: baseline.bpm }
      : resolveProgression(phrase, attempts.filter((a) => !isToday(a.date)));

  const goalBpm = resolveDayGoalBpm(beforeToday, todayAttempts, phrase.targetBpm);
  const todayBestOkBpm = bestOkBpmOf(todayAttempts);

  return {
    targetBeforeToday: goalBpm as TodayGoalBpm,
    reachedBeforeToday: beforeToday.reachedBpm,
    todayBestOkBpm,
    reached: todayBestOkBpm !== undefined && todayBestOkBpm >= goalBpm,
  };
}

/**
 * 今回の結果を記録したと仮定したときの、翌日の目標BPMを返す
 * @param phrase - 対象フレーズ
 * @param attempts - 対象フレーズの保存済みの練習結果一覧（順不同で可。今回の結果は含めない）
 * @param current - これから記録する内容
 * @param now - 記録する日時
 */
export function previewNextTargetBpm(
  phrase: Pick<PracticePhrase, "id" | "targetBpm" | "initialBpm">,
  attempts: PhraseAttempt[],
  current: Pick<PhraseAttempt, "bpm" | "result" | "rebased">,
  now: Date,
): number {
  const recorded: PhraseAttempt = {
    id: "",
    phraseId: phrase.id,
    date: now.toISOString(),
    bpm: current.bpm,
    result: current.result,
    rebased: current.rebased,
  };
  const tomorrow = practiceDateOf(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return resolveTodayProgress(phrase, [recorded, ...attempts], tomorrow).targetBeforeToday;
}

/**
 * フレーズが目標BPMに到達済み（卒業）かを返す
 * @param resolvedCurrentBpm - resolveCurrentBpmで求めた到達BPM
 * @param targetBpm - フレーズの目標BPM
 */
export function isGraduated(resolvedCurrentBpm: number, targetBpm: number): boolean {
  return resolvedCurrentBpm >= targetBpm;
}

function classifyTodayMenuPriority(
  latest: PhraseAttempt | undefined,
  resolvedCurrentBpm: number,
  targetBpm: number,
): TodayMenuPriority {
  if (isGraduated(resolvedCurrentBpm, targetBpm)) return "graduated";
  if (!latest) return "fresh";
  return latest.result === "ok" ? "stale" : "retry";
}

type MenuSortKey = Pick<TodayMenuEntry, "phrase" | "latest" | "priority">;

function compareTodayMenuEntries(a: MenuSortKey, b: MenuSortKey): number {
  const byPriority = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
  if (byPriority !== 0) return byPriority;
  if (a.latest && b.latest) {
    const byLatestDate = Date.parse(a.latest.date) - Date.parse(b.latest.date);
    if (byLatestDate !== 0) return byLatestDate;
  }
  const byUpdatedAt = Date.parse(a.phrase.updatedAt) - Date.parse(b.phrase.updatedAt);
  if (byUpdatedAt !== 0) return byUpdatedAt;
  return a.phrase.id < b.phrase.id ? -1 : a.phrase.id > b.phrase.id ? 1 : 0;
}

/**
 * アーカイブ済みを除いたフレーズを今日の練習順に並べる
 *
 * 前回あやしい/弾けなかった → 前回弾けた → 未記録 → 目標BPM到達済みの順。
 * 記録ありは区分内で最終記録の古い順。同順位はupdatedAtの古い順、最後にidの順
 * @param phrases - 全フレーズ
 * @param attempts - 全練習結果
 * @param now - 「今日」を決める基準日時
 */
export function buildTodayMenu(
  phrases: PracticePhrase[],
  attempts: PhraseAttempt[],
  now: Date,
): TodayMenuEntry[] {
  const attemptsByPhrase = new Map<string, PhraseAttempt[]>();
  for (const attempt of attempts) {
    const list = attemptsByPhrase.get(attempt.phraseId);
    if (list) {
      list.push(attempt);
    } else {
      attemptsByPhrase.set(attempt.phraseId, [attempt]);
    }
  }

  // 今日の分を終えたあとに整理しても次のフレーズが繰り上がらないよう、当日にアーカイブしたものも選ぶところまでは含める
  const entries = phrases
    .filter((phrase) => !phrase.archivedAt || isSamePracticeDay(new Date(phrase.archivedAt), now))
    .map((phrase) => {
      const phraseAttempts = attemptsByPhrase.get(phrase.id) ?? [];
      const latest = getLatestAttempt(phraseAttempts);
      return {
        phrase,
        attempts: phraseAttempts,
        latest,
        today: resolveTodayProgress(phrase, phraseAttempts, now),
        playbackRate: resolvePlaybackRate(phrase, phraseAttempts),
        priority: classifyTodayMenuPriority(latest, resolveCurrentBpm(phrase, phraseAttempts), phrase.targetBpm),
      };
    });
  const todaySetIds = pickTodaySetIds(entries, now);
  return entries
    .filter((entry) => !entry.phrase.archivedAt)
    .map((entry) => ({ ...entry, isInTodaySet: todaySetIds.has(entry.phrase.id) }))
    .sort(compareTodayMenuEntries);
}

/**
 * 今日の分に入るフレーズのidを、当日より前の状態から選ぶ
 *
 * 並び順の先頭だけで選ぶと、前回うまくいかなかったフレーズや練習済みのフレーズが毎日枠を占め、
 * 未記録のフレーズがいつまでも出ない。残りの1枠を、最後に練習した日時（未記録なら保存日時）が最も古いものに充てる
 */
function pickTodaySetIds(entries: Omit<TodayMenuEntry, "isInTodaySet">[], now: Date): Set<string> {
  const practiceDay = toPracticeDay(now);
  const beforeToday = entries
    .map(({ phrase, attempts, today }) => {
      const latest = getLatestAttempt(attempts.filter((a) => toPracticeDay(new Date(a.date)) !== practiceDay));
      return {
        phrase,
        latest,
        priority: classifyTodayMenuPriority(latest, today.reachedBeforeToday, phrase.targetBpm),
      };
    })
    .filter(({ priority }) => priority !== "graduated")
    .sort(compareTodayMenuEntries);
  const prioritized = beforeToday.slice(0, TODAY_PRIORITY_SLOTS);
  const lastTouched = ({ phrase, latest }: MenuSortKey) => Date.parse(latest?.date ?? phrase.createdAt);
  const longestUntouched = beforeToday
    .slice(TODAY_PRIORITY_SLOTS)
    .sort((a, b) => lastTouched(a) - lastTouched(b))
    .slice(0, TODAY_MENU_SIZE - TODAY_PRIORITY_SLOTS);
  return new Set([...prioritized, ...longestUntouched].map(({ phrase }) => phrase.id));
}

/** 今日の分のうち、まだ今日の目標に届いていない行かを返す */
export function isOpenToday(entry: TodayMenuEntry): boolean {
  return entry.isInTodaySet && entry.priority !== "graduated" && !entry.today.reached;
}

/**
 * 並び替え済みメニューから今日の1本を返す
 *
 * 今日の分のうち、まだ今日の目標に届いていない先頭。今日の分を終えたか、練習するフレーズが無ければundefined
 * @param menu - buildTodayMenuの戻り値
 */
export function pickTodayPick(menu: TodayMenuEntry[]): TodayMenuEntry | undefined {
  return menu.find(isOpenToday);
}

/**
 * 今日の分を終えたあとに「もう1本」として勧める行を返す
 *
 * 未卒業のうち、今日まだ目標に届いていない先頭。全て届いていれば並び順の先頭。全て卒業済みならundefined
 * @param menu - buildTodayMenuの戻り値
 */
export function pickExtraEntry(menu: TodayMenuEntry[]): TodayMenuEntry | undefined {
  const notGraduated = menu.filter((entry) => entry.priority !== "graduated");
  return notGraduated.find((entry) => !entry.today.reached) ?? notGraduated[0];
}

/**
 * これから付ける記録でフレーズが卒業するかを返す。既に卒業していればfalse
 * @param phrase - 対象フレーズ
 * @param attempts - 対象フレーズの保存済みの練習結果一覧（順不同で可。今回の結果は含めない）
 * @param current - これから記録するBPMと結果
 */
export function willGraduate(
  phrase: Pick<PracticePhrase, "initialBpm" | "targetBpm">,
  attempts: PhraseAttempt[],
  current: Pick<PhraseAttempt, "bpm" | "result">,
): boolean {
  return (
    current.result === "ok" &&
    current.bpm >= phrase.targetBpm &&
    !isGraduated(resolveCurrentBpm(phrase, attempts), phrase.targetBpm)
  );
}

/**
 * 卒業していればその日時を返し、未卒業ならundefinedを返す
 *
 * 日時は目標BPM以上で弾けた最初の記録の日時。起点のBPMで既に目標に届いていれば、その到達日時との早い方
 * @param phrase - 対象フレーズ
 * @param attempts - 対象フレーズの練習結果一覧（順不同で可）
 */
export function resolveGraduatedAt(
  phrase: Pick<PracticePhrase, "initialBpm" | "targetBpm" | "updatedAt">,
  attempts: PhraseAttempt[],
): string | undefined {
  if (!isGraduated(resolveCurrentBpm(phrase, attempts), phrase.targetBpm)) {
    return undefined;
  }
  const baseline = resolveBaseline(phrase, attempts);
  const reachedDates = baseline.attempts
    .filter((a) => a.result === "ok" && a.bpm >= phrase.targetBpm)
    .map((a) => a.date);
  if (isGraduated(baseline.bpm, phrase.targetBpm)) reachedDates.push(baseline.rebasedAt ?? phrase.updatedAt);
  return reachedDates.sort((a, b) => Date.parse(a) - Date.parse(b))[0];
}

import type { PhraseAttempt, PracticePhrase, TodayGoalBpm } from "@/shared/types/models";
import { BPM_MAX } from "@/shared/constants/bpm";
import { toLocalDay, type LocalDay } from "@/shared/lib/localDay";
import { isSameLocalDay } from "@/features/reminder/lib/reminderTime";

/** 今日の目標を達成した次の練習で引き上げるBPMの幅 */
const BPM_STEP = 5;

/** 今日の練習メニューでの優先区分。retry=前回あやしい/弾けなかった, stale=記録あり, fresh=未記録, graduated=目標BPM到達済み */
export type TodayMenuPriority = "retry" | "stale" | "fresh" | "graduated";

/** フレーズの「今日の記録を除いた目標」と、その目標に対する当日の達成状況 */
export type TodayProgress = {
  /** 今日始める前に提示されていた目標BPM（当日の記録を除いて計算するため1日を通して変わらない） */
  targetBeforeToday: TodayGoalBpm;
  /** 当日の記録を除いた到達BPM。今日の目標と並べて出す「前回」はこれを使う（targetBeforeTodayを上回らない） */
  reachedBeforeToday: number;
  /** 当日のok記録のうち最大のBPM（無ければundefined）。当日に基準を置き直していれば、それより前の記録は含めない */
  todayBestOkBpm: number | undefined;
  /** todayBestOkBpmがtargetBeforeToday以上か、当日に基準を置き直していれば達成 */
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
  priority: TodayMenuPriority;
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

/**
 * 与えられた記録の次の練習日の目標BPMを求める
 *
 * 練習日ごとに、その日の目標以上で「弾けた」記録があれば到達BPMの+5へ進め、無ければ据え置く。
 * 同じ日の記録の順番や、達成したあとの失敗・遅いテンポの記録では変わらない。
 * 上限はフレーズの目標BPM（既に超えていれば到達BPM）とメトロノーム上限のいずれか低い方
 */
function resolveNextTargetBpm(
  phrase: Pick<PracticePhrase, "targetBpm" | "initialBpm">,
  attempts: PhraseAttempt[],
): number {
  const baseline = resolveBaseline(phrase, attempts);
  let reachedBpm = baseline.bpm;
  let goalBpm = baseline.bpm;
  for (const bestOkBpm of dailyBestOkBpms(baseline.attempts)) {
    reachedBpm = Math.max(reachedBpm, bestOkBpm);
    if (bestOkBpm >= goalBpm) {
      goalBpm = Math.min(reachedBpm + BPM_STEP, Math.max(phrase.targetBpm, reachedBpm), BPM_MAX);
    }
  }
  return goalBpm;
}

/** 「弾けた」記録のある日ごとの最大BPMを、日付の古い順に返す */
function dailyBestOkBpms(attempts: PhraseAttempt[]): number[] {
  const bestByDay = new Map<LocalDay, number>();
  for (const attempt of attempts) {
    if (attempt.result !== "ok") continue;
    const day = toLocalDay(new Date(attempt.date));
    bestByDay.set(day, Math.max(bestByDay.get(day) ?? 0, attempt.bpm));
  }
  return [...bestByDay].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, bpm]) => bpm);
}

/**
 * フレーズの当日の目標達成状況を計算する（今日の目標BPMの唯一の算出元）
 *
 * 当日の記録を含めて目標を求めると、今日ok記録を残すたびに目標が前進して達成判定がずれるため、
 * 目標は当日より前の記録だけから求める
 * @param phrase - 対象フレーズ
 * @param attempts - 対象フレーズの練習結果一覧（順不同で可）
 * @param now - 「今日」を決める基準日時（通知文面なら通知が届く日時）
 */
export function resolveTodayProgress(
  phrase: Pick<PracticePhrase, "targetBpm" | "initialBpm">,
  attempts: PhraseAttempt[],
  now: Date,
): TodayProgress {
  const attemptsBeforeToday = attempts.filter((a) => !isSameLocalDay(new Date(a.date), now));
  const targetBeforeToday = resolveNextTargetBpm(phrase, attemptsBeforeToday) as TodayGoalBpm;

  const { rebasedAt, attempts: countedAttempts } = resolveBaseline(phrase, attempts);
  const todayOkBpms = countedAttempts
    .filter((a) => a.result === "ok" && isSameLocalDay(new Date(a.date), now))
    .map((a) => a.bpm);
  const todayBestOkBpm = todayOkBpms.length > 0 ? Math.max(...todayOkBpms) : undefined;
  const rebasedToday = rebasedAt !== undefined && isSameLocalDay(new Date(rebasedAt), now);

  return {
    targetBeforeToday,
    reachedBeforeToday: resolveCurrentBpm(phrase, attemptsBeforeToday),
    todayBestOkBpm,
    reached: rebasedToday || (todayBestOkBpm !== undefined && todayBestOkBpm >= targetBeforeToday),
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
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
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

function compareTodayMenuEntries(a: TodayMenuEntry, b: TodayMenuEntry): number {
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

  return phrases
    .filter((phrase) => !phrase.archivedAt)
    .map((phrase) => {
      const phraseAttempts = attemptsByPhrase.get(phrase.id) ?? [];
      const latest = getLatestAttempt(phraseAttempts);
      const resolvedCurrentBpm = resolveCurrentBpm(phrase, phraseAttempts);
      return {
        phrase,
        attempts: phraseAttempts,
        latest,
        today: resolveTodayProgress(phrase, phraseAttempts, now),
        priority: classifyTodayMenuPriority(latest, resolvedCurrentBpm, phrase.targetBpm),
      };
    })
    .sort(compareTodayMenuEntries);
}

/**
 * 並び替え済みメニューから今日の1本を返す
 * 目標BPM到達済みのフレーズは選ばない（全件到達済み・空ならundefined）
 * @param menu - buildTodayMenuの戻り値
 */
export function pickTodayPick(menu: TodayMenuEntry[]): TodayMenuEntry | undefined {
  const first = menu[0];
  return first && first.priority !== "graduated" ? first : undefined;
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

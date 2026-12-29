import { Alert, Modal, ScrollView, StyleSheet } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { PracticePhrase, PracticeSession } from "@/shared/types/models";
import { formatRelativeDay } from "@/features/progress/lib/relativeDay";
import { countNestedVerticalScrolls, isInsideVerticalScroll } from "@/shared/testing/sheetScroll";
import { RecentSessionsSheet } from "../RecentSessionsSheet";
import { SessionRow } from "../SessionRow";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/features/progress/lib/relativeDay", () => {
  const actual = jest.requireActual("@/features/progress/lib/relativeDay");
  return { ...actual, formatRelativeDay: jest.fn(actual.formatRelativeDay) };
});

function renderSheet(sessions: PracticeSession[]) {
  render(
    <RecentSessionsSheet attempts={[]} phrases={[]}
      visible
      onClose={jest.fn()}
      sessions={sessions}
      onDelete={jest.fn()}
      onAddPress={jest.fn()}
    />,
  );
}

describe("RecentSessionsSheet", () => {
  it("記録が1件以上あるとき「長押しで削除」を表示する", () => {
    renderSheet([{ id: "s1", date: new Date(2026, 9, 20, 9).toISOString(), duration: 54000 }]);
    expect(screen.getByText("タイマーと手動の記録は長押しで削除")).toBeTruthy();
  });

  it("記録が0件のとき「長押しで削除」を出さない", () => {
    renderSheet([]);
    expect(screen.getByText("練習記録がありません")).toBeTruthy();
    expect(screen.queryByText(/長押しで削除/)).toBeNull();
  });
});

it("練習結果も新しい順に混ぜて並べ、件数に数える。セッションが無ければ削除の案内は出さない", () => {
  const at = (day: number) => new Date(2026, 8, day, 12).toISOString();
  const attempts = [
    { id: "a1", phraseId: "p1", date: at(10), bpm: 90, result: "ng" as const },
    { id: "a2", phraseId: "p1", date: at(12), bpm: 95, result: "ok" as const, reps: 3, durationSec: 600 },
  ];
  const phrases = [{ id: "p1", name: "イントロ" } as PracticePhrase];
  const sheet = (sessions: PracticeSession[]) => (
    <RecentSessionsSheet
      visible
      onClose={jest.fn()}
      sessions={sessions}
      attempts={attempts}
      phrases={phrases}
      onDelete={jest.fn()}
      onAddPress={jest.fn()}
    />
  );
  render(sheet([{ id: "s1", date: at(11), duration: 1800 }]));

  expect(screen.getByText("最近の記録（3件）")).toBeTruthy();
  expect(screen.getAllByLabelText(/^9月/).map((row) => row.props.accessibilityLabel)).toEqual([
    "9月12日、イントロ、95 BPM、弾けた、3回、練習10分",
    "9月11日、練習30分",
    "9月10日、イントロ、90 BPM、弾けなかった",
  ]);

  screen.rerender(sheet([]));
  expect(screen.queryByText(/長押しで削除/)).toBeNull();
});

describe("RecentSessionsSheet のスクロール", () => {
  it("記録の一覧は自前のスクロール1つの中に描き、シートのスクロールと二重にしない", () => {
    renderSheet([{ id: "s1", date: new Date(2026, 9, 20, 9).toISOString(), duration: 54000 }]);

    expect(isInsideVerticalScroll(screen.getByText("タイマーと手動の記録は長押しで削除"))).toBe(false);
    expect(countNestedVerticalScrolls()).toBe(0);
  });
});

function makeSessions(count: number): PracticeSession[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    date: new Date(2026, 9, 20 - i, 9).toISOString(),
    duration: 600,
  }));
}

describe("RecentSessionsSheet の一覧の高さ", () => {
  it("一覧のスクロールに固定の maxHeight を持たず、シートの上限まで縮みながら伸びる", () => {
    renderSheet(makeSessions(12));
    const [scroll] = screen.UNSAFE_getAllByType(ScrollView);
    const style = StyleSheet.flatten(scroll.props.style);
    expect(style.maxHeight).toBeUndefined();
    expect(style.height).toBeUndefined();
    expect(style.flexShrink).toBe(1);
  });

  it("記録の行は1枚のカードの中に並び、先頭以外の行は上に区切り線を持つ", () => {
    renderSheet(makeSessions(3));
    const rows = screen.getAllByLabelText(/月\d+日、練習/);
    expect(rows).toHaveLength(3);
    const borders = rows.map((row) => StyleSheet.flatten(row.props.style).borderTopWidth ?? 0);
    expect(borders).toEqual([0, 1, 1]);
  });
});

const VIEWPORT_HEIGHT = 600;
const ROW_HEIGHT = 56;

const ROW_LABEL = /月\d+日.*、練習/;

function renderedRows() {
  return screen
    .UNSAFE_getAllByType(SessionRow)
    .map((row) => ({ row, index: Number(row.props.session.id.slice(1)) }));
}

/** 描かれている行と一覧の大きさを通知し、続けて描かれる行が出るまで待つ。端末の配置計算の代わり */
function layoutList() {
  const scroll = screen.UNSAFE_getByType(ScrollView);
  act(() => {
    fireEvent(scroll, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: VIEWPORT_HEIGHT } } });
    for (const { row, index } of renderedRows()) {
      fireEvent(row, "layout", {
        nativeEvent: { layout: { x: 0, y: index * ROW_HEIGHT, width: 300, height: ROW_HEIGHT } },
      });
    }
    fireEvent(scroll, "contentSizeChange", 300, contentHeight());
  });
  act(() => {
    jest.advanceTimersByTime(100);
  });
}

function contentHeight(): number {
  return (Math.max(...renderedRows().map(({ index }) => index)) + 1) * ROW_HEIGHT;
}

function scrollTo(offset: number) {
  act(() => {
    fireEvent.scroll(screen.UNSAFE_getByType(ScrollView), {
      timeStamp: Date.now(),
      nativeEvent: {
        contentOffset: { x: 0, y: offset },
        contentSize: { width: 300, height: contentHeight() },
        layoutMeasurement: { width: 300, height: VIEWPORT_HEIGHT },
      },
    });
  });
  layoutList();
}

/** 描かれている範囲の下端までのスクロールを、行が増えなくなるまで繰り返す */
function scrollToEnd() {
  layoutList();
  let previousHeight = 0;
  while (contentHeight() > previousHeight) {
    previousHeight = contentHeight();
    scrollTo(previousHeight - VIEWPORT_HEIGHT);
  }
}

/** 記録ごとに内容の違う一覧。新しい順に並び、末尾が最も古い */
function makeNumberedSessions(count: number): PracticeSession[] {
  return makeSessions(count).map((session, i) => ({ ...session, notes: `メモ${i}番` }));
}

/** 保存領域から読み直したときと同じく、内容は同じで参照の違う記録にする */
function reread(sessions: PracticeSession[]): PracticeSession[] {
  return sessions.map((session) => ({ ...session }));
}

describe("RecentSessionsSheet の大量の記録", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 9, 22, 8) });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function sheet(sessions: PracticeSession[], overrides: { visible?: boolean; onDelete?: (id: string) => void } = {}) {
    return (
      <RecentSessionsSheet attempts={[]} phrases={[]}
        visible={overrides.visible ?? true}
        onClose={noop}
        sessions={sessions}
        onDelete={overrides.onDelete ?? noop}
        onAddPress={noop}
      />
    );
  }

  it("365件を渡しても、最初の描画で作る行は20件以下で、新しい記録から並ぶ", () => {
    render(sheet(makeNumberedSessions(365)));

    const rows = screen.getAllByLabelText(ROW_LABEL);
    expect(rows.length).toBeLessThanOrEqual(20);
    expect(rows.length * ROW_HEIGHT).toBeGreaterThanOrEqual(VIEWPORT_HEIGHT);
    expect(rows[0].props.accessibilityLabel).toContain("メモ0番");
    expect(screen.getByText("最近の記録（365件）")).toBeTruthy();
  });

  it("末尾までスクロールすると最も古い記録が出る", () => {
    render(sheet(makeNumberedSessions(365)));
    expect(screen.queryByText("メモ364番")).toBeNull();

    scrollToEnd();

    expect(screen.getByText("メモ364番")).toBeTruthy();
  });

  it("後から描かれた行でも、長押しと読み上げの操作メニューから削除できる", () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const onDelete = jest.fn();
    render(sheet(makeNumberedSessions(365), { onDelete }));
    scrollToEnd();
    const oldest = screen.getByLabelText(/メモ364番/);

    fireEvent(oldest, "longPress");
    fireEvent(oldest, "accessibilityAction", { nativeEvent: { actionName: "delete" } });

    expect(alertSpy).toHaveBeenCalledTimes(2);
    for (const [, , buttons] of alertSpy.mock.calls) {
      buttons?.find((button) => button.text === "削除")?.onPress?.();
    }
    expect(onDelete.mock.calls).toEqual([["s364"], ["s364"]]);
  });

  it("1件削除しても、読み直しで参照が変わった他の行を描き直さない", () => {
    const sessions = makeNumberedSessions(365);
    const { rerender } = render(sheet(sessions));
    jest.mocked(formatRelativeDay).mockClear();

    rerender(sheet(reread(sessions.filter((session) => session.id !== "s5"))));

    expect(screen.queryByText("メモ5番")).toBeNull();
    expect(screen.getByText("メモ6番")).toBeTruthy();
    const alreadyShown = new Set(sessions.slice(0, 14).map((session) => session.date));
    const redrawn = jest.mocked(formatRelativeDay).mock.calls.filter(([date]) => alreadyShown.has(date));
    expect(redrawn).toEqual([]);
  });

  it("先頭の記録を削除すると、繰り上がった先頭行の区切り線が消える", () => {
    const sessions = makeNumberedSessions(5);
    const { rerender } = render(sheet(sessions));

    rerender(sheet(reread(sessions.slice(1))));

    const borders = screen
      .getAllByLabelText(ROW_LABEL)
      .map((row) => StyleSheet.flatten(row.props.style).borderTopWidth ?? 0);
    expect(borders).toEqual([0, 1, 1, 1]);
  });

  it("記録の内容が変わった行は描き直す", () => {
    const sessions = makeNumberedSessions(3);
    const { rerender } = render(sheet(sessions));

    rerender(sheet(sessions.map((s) => (s.id === "s1" ? { ...s, notes: "書き直したメモ" } : s))));

    expect(screen.getByText("書き直したメモ")).toBeTruthy();
    expect(screen.queryByText("メモ1番")).toBeNull();
  });

  it("開いたメモは、画面外へスクロールして戻しても開いたまま", () => {
    render(sheet(makeNumberedSessions(365)));
    layoutList();
    layoutList();
    fireEvent.press(screen.getByLabelText(/メモ20番/));
    expect(screen.getByText("メモ20番").props.numberOfLines).toBeUndefined();

    scrollToEnd();
    expect(screen.queryByText("メモ20番")).toBeNull();
    scrollTo(0);
    layoutList();

    expect(screen.getByText("メモ20番").props.numberOfLines).toBeUndefined();
    expect(screen.getByText("メモ21番").props.numberOfLines).toBe(1);
  });

  it("シートを閉じて開き直すと、開いたメモは1行表示に戻る", () => {
    const sessions = makeNumberedSessions(3);
    const { rerender } = render(sheet(sessions));
    fireEvent.press(screen.getByLabelText(/メモ1番/));
    expect(screen.getByText("メモ1番").props.numberOfLines).toBeUndefined();

    rerender(sheet(sessions, { visible: false }));
    for (const modal of screen.UNSAFE_getAllByType(Modal)) act(() => modal.props.onDismiss?.());
    rerender(sheet(sessions));

    expect(screen.getByText("メモ1番").props.numberOfLines).toBe(1);
  });

  it("シートを開いたまま日付が変わると、「今日」が「昨日」に変わる", () => {
    jest.setSystemTime(new Date(2026, 9, 21, 3, 59));
    render(sheet(makeSessions(1)));
    expect(screen.getByText("今日")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(2 * 60 * 1000);
    });

    expect(screen.queryByText("今日")).toBeNull();
    expect(screen.getByText("昨日")).toBeTruthy();
  });

  it("後から足した過去の日付の記録は、日時の新しい順の位置に並ぶ", () => {
    jest.setSystemTime(new Date(2026, 9, 20, 21));
    const [today, , twoDaysAgo] = makeSessions(3);
    const yesterday = { id: "added", date: new Date(2026, 9, 19, 12).toISOString(), duration: 900 };
    render(sheet([yesterday, today, twoDaysAgo]));

    const labels = screen.getAllByText(/^(今日|昨日|10\/18)$/).map((node) => node.props.children);
    expect(labels).toEqual(["今日", "昨日", "10/18"]);
  });
});

function noop() {}

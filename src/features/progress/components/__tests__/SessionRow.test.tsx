import { useState, type ComponentProps } from "react";
import { Alert, StyleSheet } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { PracticeSession } from "@/shared/types/models";
import { toPracticeDay } from "@/shared/lib/practiceDay";
import { colors, spacing } from "@/shared/theme";
import tailwindConfig from "../../../../../tailwind.config.js";
import { SessionRow as ControlledSessionRow } from "../SessionRow";

const tailwindFontSize: Record<string, readonly (string | { lineHeight?: string })[]> =
  tailwindConfig.theme.extend.fontSize;

/** classNameに含まれる text-<サイズ名> から、行の高さ(pt)を求める */
function lineHeightOf(className: string | undefined): number {
  const sizeName = (className ?? "")
    .split(/\s+/)
    .map((name) => name.replace(/^text-/, ""))
    .find((name) => name in tailwindFontSize);
  if (sizeName === undefined) throw new Error(`文字サイズのクラスがありません: ${className}`);
  const [fontSize, options] = tailwindFontSize[sizeName];
  if (typeof fontSize !== "string" || typeof options !== "object" || options.lineHeight === undefined) {
    throw new Error(`${sizeName}の定義が[文字サイズ, { lineHeight }]の形ではありません`);
  }
  const { lineHeight } = options;
  return lineHeight.endsWith("px") ? parseFloat(lineHeight) : parseFloat(lineHeight) * parseFloat(fontSize);
}

const NOW = new Date(2026, 9, 22, 8, 0, 0, 0);

function makeSession(overrides: Partial<PracticeSession> = {}): PracticeSession {
  return {
    id: "s1",
    date: new Date(2026, 9, 21, 23, 0, 0, 0).toISOString(),
    duration: 900,
    ...overrides,
  };
}

/** 一覧の代わりに、今日の暦日とメモの開閉の状態を渡す */
function SessionRow(
  props: Omit<ComponentProps<typeof ControlledSessionRow>, "today" | "notesExpanded" | "onToggleNotes">,
) {
  const [notesExpanded, setNotesExpanded] = useState(false);
  return (
    <ControlledSessionRow
      {...props}
      today={toPracticeDay(NOW)}
      notesExpanded={notesExpanded}
      onToggleNotes={() => setNotesExpanded((expanded) => !expanded)}
    />
  );
}

describe("SessionRow", () => {
  beforeEach(() => {
    jest.useFakeTimers({
      now: NOW,
      doNotFake: [
        "nextTick",
        "setImmediate",
        "clearImmediate",
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "queueMicrotask",
        "requestAnimationFrame",
        "cancelAnimationFrame",
      ],
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("前日深夜の記録は「昨日」と表示し、英語の文言を出さない", () => {
    render(<SessionRow session={makeSession()} onDelete={jest.fn()} isFirst />);
    expect(screen.getByText("昨日")).toBeTruthy();
    expect(screen.getByText("練習")).toBeTruthy();
    expect(screen.queryByText(/Today|Yesterday|Practice Session/)).toBeNull();
  });

  it("行は日付・練習時間・メモをまとめたラベルを持つ1要素として取得できる", () => {
    render(<SessionRow session={makeSession({ notes: "Aメロ" })} onDelete={jest.fn()} isFirst />);
    const row = screen.getByLabelText("10月21日（昨日）、練習15分、メモ Aメロ");
    expect(row.props.accessible).toBe(true);
    expect(row.props.accessibilityActions).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "delete" })]),
    );
  });

  it("メモの無い行はタップ操作を持たず、ボタンとして読み上げない。ヒントで削除方法だけを伝える", () => {
    render(<SessionRow session={makeSession()} onDelete={jest.fn()} isFirst />);
    const row = screen.getByLabelText(/10月21日/);
    const pressables = screen.UNSAFE_getAllByProps({ delayLongPress: 500 });
    expect(pressables.length).toBeGreaterThan(0);
    for (const pressable of pressables) expect(pressable.props.onPress).toBeUndefined();
    expect(row.props.accessibilityRole).not.toBe("button");
    expect(row.props.accessibilityState?.expanded).toBeUndefined();
    expect(row.props.accessibilityHint).toBe("長押し、または操作メニューで削除");
  });

  it("メモの無い行は、タップしても何も変わらない", () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    render(<SessionRow session={makeSession()} onDelete={jest.fn()} isFirst />);

    fireEvent.press(screen.getByLabelText(/10月21日/));

    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByText("練習").props.numberOfLines).toBe(1);
  });

  describe("メモの全文表示", () => {
    const LONG_NOTES = "左手の小指がまだ遅い。メトロノーム80からやり直す。次は16分音符の粒をそろえてから90に上げる。";

    function renderWithNotes() {
      render(<SessionRow session={makeSession({ notes: LONG_NOTES })} onDelete={jest.fn()} isFirst />);
      return () => screen.getByLabelText(/10月21日/);
    }

    it("最初はメモを1行で表示し、閉じた状態のボタンとして読み上げる", () => {
      const row = renderWithNotes();
      expect(screen.getByText(LONG_NOTES).props.numberOfLines).toBe(1);
      expect(row().props.accessibilityRole).toBe("button");
      expect(row().props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }));
      expect(row().props.accessibilityHint).toBe("タップでメモを全文表示。長押し、または操作メニューで削除");
    });

    it("タップで全文を折り返して表示し、もう一度タップで1行に戻す", () => {
      const row = renderWithNotes();

      fireEvent.press(row());
      expect(screen.getByText(LONG_NOTES).props.numberOfLines).toBeUndefined();
      expect(row().props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }));
      expect(row().props.accessibilityHint).toBe("タップでメモを1行に戻す。長押し、または操作メニューで削除");

      fireEvent.press(row());
      expect(screen.getByText(LONG_NOTES).props.numberOfLines).toBe(1);
      expect(row().props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }));
    });

    it("全文表示では行の高さ18pt以上の文字スタイルで折り返し、1行表示では今と同じ13ptの1行ラベルに戻す", () => {
      const row = renderWithNotes();
      expect(screen.getByText(LONG_NOTES).props.className).toBe("text-label-sm");
      expect(lineHeightOf(screen.getByText(LONG_NOTES).props.className)).toBe(13);

      fireEvent.press(row());
      expect(lineHeightOf(screen.getByText(LONG_NOTES).props.className)).toBeGreaterThanOrEqual(18);

      fireEvent.press(row());
      expect(screen.getByText(LONG_NOTES).props.className).toBe("text-label-sm");
    });

    it("全文表示で行が伸びるよう、行に固定の高さを付けない", () => {
      const row = renderWithNotes();

      fireEvent.press(row());

      const style = StyleSheet.flatten(row().props.style);
      expect(style.height).toBeUndefined();
      expect(style.maxHeight).toBeUndefined();
      expect(style.minHeight).toBe(56);
    });

    it("全文表示中も長押しで削除確認を出す", () => {
      const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      const row = renderWithNotes();

      fireEvent.press(row());
      fireEvent(row(), "longPress");

      expect(alertSpy).toHaveBeenCalledWith("削除確認", "この練習記録を削除しますか？", expect.any(Array));
    });

    it("タップしても削除確認は出さない", () => {
      const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      const row = renderWithNotes();

      fireEvent.press(row());

      expect(alertSpy).not.toHaveBeenCalled();
    });
  });

  it("2暦日以上前の記録はラベルに相対日付を重ねない", () => {
    const session = makeSession({ date: new Date(2026, 9, 20, 9).toISOString(), duration: 45 });
    render(<SessionRow session={session} onDelete={jest.fn()} isFirst />);
    expect(screen.getByLabelText("10月20日、練習45秒")).toBeTruthy();
  });

  it("練習時間は「分」で表示し、時刻に見える「分:秒」の形では出さない", () => {
    render(<SessionRow session={makeSession({ duration: 840 })} onDelete={jest.fn()} isFirst />);
    expect(screen.getByText("14分")).toBeTruthy();
    expect(screen.queryByText("14:00")).toBeNull();
  });

  it("1時間を超える練習時間は「時間」と「分」で表示する", () => {
    render(<SessionRow session={makeSession({ duration: 5400 })} onDelete={jest.fn()} isFirst />);
    expect(screen.getByText("1時間30分")).toBeTruthy();
    expect(screen.queryByText("90:00")).toBeNull();
  });

  it("2暦日以上前の記録は日付を行内に1回だけ表示する", () => {
    const session = makeSession({ date: new Date(2026, 9, 20, 9).toISOString() });
    render(<SessionRow session={session} onDelete={jest.fn()} isFirst />);
    expect(screen.getAllByText("10/20")).toHaveLength(1);
  });

  it("今日の記録は「今日」を表示する", () => {
    const session = makeSession({ date: new Date(2026, 9, 22, 7).toISOString() });
    render(<SessionRow session={session} onDelete={jest.fn()} isFirst />);
    expect(screen.getByText("今日")).toBeTruthy();
    expect(screen.getAllByText("10/22")).toHaveLength(1);
  });

  it("削除アクションで長押しと同じ削除確認を出し、確定で onDelete が呼ばれる", () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const onDelete = jest.fn();
    render(<SessionRow session={makeSession()} onDelete={onDelete} isFirst />);
    const row = screen.getByLabelText(/10月21日/);

    fireEvent(row, "accessibilityAction", { nativeEvent: { actionName: "delete" } });

    expect(alertSpy).toHaveBeenCalledWith("削除確認", "この練習記録を削除しますか？", expect.any(Array));
    const buttons = alertSpy.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === "削除")?.onPress?.();
    expect(onDelete).toHaveBeenCalledWith("s1");
  });

  it("長押しでも同じ削除確認を出す", () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    render(<SessionRow session={makeSession()} onDelete={jest.fn()} isFirst />);
    fireEvent(screen.getByLabelText(/10月21日/), "longPress");
    expect(alertSpy).toHaveBeenCalledWith("削除確認", "この練習記録を削除しますか？", expect.any(Array));
  });

  describe("行の作り", () => {
    function rowStyle(isFirst: boolean) {
      render(<SessionRow session={makeSession()} onDelete={jest.fn()} isFirst={isFirst} />);
      return StyleSheet.flatten(screen.getByLabelText(/10月21日/).props.style);
    }

    it("影付きの単独カードではなく、トークン外の角丸16・余白20を持たない", () => {
      const style = rowStyle(true);
      expect(style.borderRadius).not.toBe(16);
      expect(style.padding).not.toBe(20);
      expect(style.shadowOpacity ?? 0).toBe(0);
      expect(style.elevation ?? 0).toBe(0);
    });

    it("一覧の他の行と同じく高さ56pt以上で、余白はトークンの値", () => {
      const style = rowStyle(true);
      expect(style.minHeight).toBe(56);
      expect(style.paddingVertical).toBe(spacing.xs);
    });

    it("先頭行には区切り線を引かず、2行目以降は上に区切り線を引く", () => {
      expect(rowStyle(true).borderTopWidth ?? 0).toBe(0);
      screen.unmount();
      const second = rowStyle(false);
      expect(second.borderTopWidth).toBe(1);
      expect(second.borderTopColor).toBe(colors.divider);
    });

    it("全件同じ音符アイコンのタイルを出さない", () => {
      render(<SessionRow session={makeSession()} onDelete={jest.fn()} isFirst />);
      expect(screen.UNSAFE_queryAllByProps({ name: "music_note" })).toHaveLength(0);
    });
  });
  describe("練習時間の縦位置", () => {
    const TODAY = new Date(2026, 9, 22, 7, 0, 0, 0).toISOString();
    const THREE_DAYS_AGO = new Date(2026, 9, 19, 21, 0, 0, 0).toISOString();
    const cases = [
      ["今日・メモなし", TODAY, undefined],
      ["今日・メモあり", TODAY, "イントロのリフを重点的に練習した"],
      ["3日前・メモなし", THREE_DAYS_AGO, undefined],
      ["3日前・メモあり", THREE_DAYS_AGO, "イントロのリフを重点的に練習した"],
    ] as const;

    it.each(cases)("%sの行は上揃えで、練習時間の列を中央に寄せない", (_, date, notes) => {
      render(<SessionRow session={makeSession({ date, notes })} onDelete={jest.fn()} isFirst />);

      const rowStyle = StyleSheet.flatten(screen.getByLabelText(/練習15分/).props.style);
      const rightColStyle = StyleSheet.flatten(screen.getByTestId("session-row-right-col").props.style);
      expect(rowStyle.alignItems).toBe("flex-start");
      expect(rightColStyle.alignSelf).not.toBe("center");
    });
  });
});

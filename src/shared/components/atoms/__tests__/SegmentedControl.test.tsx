import { render, fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SegmentedControl } from "../SegmentedControl";

const items = [
  { value: "improving" as const, label: "上達中", suffix: "5" },
  { value: "graduated" as const, label: "卒業", suffix: "3" },
];

describe("SegmentedControl", () => {
  it("選択中の項目にselectedを立てる", () => {
    render(
      <SegmentedControl
        items={items}
        value="improving"
        onChange={jest.fn()}
        accessibilityLabel="フレーズの表示切り替え"
      />,
    );
    expect(screen.getByRole("tab", { name: "上達中" }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByRole("tab", { name: "卒業" }).props.accessibilityState.selected).toBe(false);
  });

  it("未選択の項目を押すとonChangeにその値を渡す", () => {
    const onChange = jest.fn();
    render(
      <SegmentedControl
        items={items}
        value="improving"
        onChange={onChange}
        accessibilityLabel="フレーズの表示切り替え"
      />,
    );
    fireEvent.press(screen.getByRole("tab", { name: "卒業" }));
    expect(onChange).toHaveBeenCalledWith("graduated");
  });

  it("role=radioなら排他選択として読み上げる", () => {
    render(
      <SegmentedControl
        items={items}
        value="graduated"
        onChange={jest.fn()}
        role="radio"
        accessibilityLabel="チューニングのプリセット"
      />,
    );
    expect(screen.getByRole("radio", { name: "卒業" }).props.accessibilityState.checked).toBe(true);
  });
});

describe("SegmentedControl の狭い幅・大きい文字", () => {
  const tuningItems = [
    { value: "standard" as const, label: "スタンダード" },
    { value: "halfDown" as const, label: "半音下げ" },
    { value: "dropD" as const, label: "ドロップD" },
  ];

  it("各セグメントに左右4ptの余白があり、隣のラベルとつながって見えない", () => {
    render(
      <SegmentedControl items={tuningItems} value="halfDown" onChange={jest.fn()} accessibilityLabel="チューニング" />,
    );

    for (const item of tuningItems) {
      const style = StyleSheet.flatten(screen.getByRole("tab", { name: item.label }).props.style);
      expect(style.paddingHorizontal).toBe(4);
    }
  });

  it("入りきらないラベルは「…」で切らず、0.7倍まで縮めて全部見せる", () => {
    render(
      <SegmentedControl items={tuningItems} value="halfDown" onChange={jest.fn()} accessibilityLabel="チューニング" />,
    );

    for (const item of tuningItems) {
      const label = screen.getByText(item.label);
      expect(label.props.numberOfLines).toBe(1);
      expect(label.props.adjustsFontSizeToFit).toBe(true);
      expect(label.props.minimumFontScale).toBe(0.7);
      expect(StyleSheet.flatten(label.props.style).flexShrink).toBe(1);
    }
  });

  it("数字付きのセグメントでは、ラベルが縮み、数字は1行のまま縮めずに残す", () => {
    render(<SegmentedControl items={items} value="improving" onChange={jest.fn()} accessibilityLabel="進捗" />);

    const label = screen.getByText("上達中");
    expect(label.props.adjustsFontSizeToFit).toBe(true);
    expect(StyleSheet.flatten(label.props.style).flexShrink).toBe(1);

    const suffix = screen.getByText("5");
    expect(suffix.props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(suffix.props.style).flexShrink).toBe(0);
  });
});

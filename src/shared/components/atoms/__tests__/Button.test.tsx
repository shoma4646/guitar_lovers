import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { Button } from "../Button";

describe("Button の長いラベル", () => {
  it("ラベルは1行に収め、収まらなければ文字を縮める", () => {
    render(<Button label="URLを貼り付けて読み込む" icon="content_paste" onPress={() => {}} />);

    const label = screen.getByText("URLを貼り付けて読み込む");
    expect(label.props.numberOfLines).toBe(1);
    expect(label.props.adjustsFontSizeToFit).toBe(true);
    expect(label.props.minimumFontScale).toBeGreaterThan(0);
    expect(label.props.minimumFontScale).toBeLessThan(1);
  });

  it("ラベルを包む要素が縮むため、アイコンと並んでもボタンの枠の外へ押し出さない", () => {
    render(<Button label="URLを貼り付けて読み込む" icon="content_paste" onPress={() => {}} />);

    const wrapper = screen.getByText("URLを貼り付けて読み込む").parent?.parent;
    expect(StyleSheet.flatten(wrapper?.props.style)).toMatchObject({ flexShrink: 1 });
  });
});

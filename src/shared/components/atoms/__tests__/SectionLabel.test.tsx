import { render, screen } from "@testing-library/react-native";
import { textStyles } from "@/shared/theme";
import { SectionLabel } from "../SectionLabel";

describe("SectionLabel", () => {
  it("見出しとして読まれ、小ラベルの書式で1行に収める", () => {
    render(<SectionLabel style={{ marginBottom: 4 }}>今日のメニュー</SectionLabel>);

    const label = screen.getByRole("header", { name: "今日のメニュー" });
    const { fontSize, fontWeight, letterSpacing } = textStyles.labelSm;
    expect(label).toHaveStyle({ fontSize, fontWeight, letterSpacing, marginBottom: 4 });
    expect(label.props.numberOfLines).toBe(1);
  });
});

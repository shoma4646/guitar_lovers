import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { AllPhrasesSheet } from "../AllPhrasesSheet";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: [], isError: false, refetch: jest.fn() }),
}));
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => ({ data: [], isError: false, refetch: jest.fn() }),
}));
jest.mock("@/features/practice/hooks/usePhraseLongPressActions", () => ({
  usePhraseLongPressActions: () => jest.fn(),
}));

describe("AllPhrasesSheet の一覧の高さ", () => {
  it("一覧は固定の高さで止めず、シートの上限まで伸びて縮められる", () => {
    render(<AllPhrasesSheet onEditPhrase={jest.fn()} visible onClose={jest.fn()} onStartPhrase={jest.fn()} />);

    const style = StyleSheet.flatten(screen.getByTestId("all-phrases-scroll").props.style);
    expect(style.maxHeight).toBeUndefined();
    expect(style.flexShrink).toBe(1);
  });
});

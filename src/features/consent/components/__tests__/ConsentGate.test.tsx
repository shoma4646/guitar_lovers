import { act, fireEvent, render, screen } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking, Text } from "react-native";
import { STORAGE_KEYS } from "@/shared/services/storage";
import { ConsentGate } from "../ConsentGate";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: jest.requireActual("react-native").View,
}));

/** アプリを起動し、同意の記録の読み込みが終わるまで待つ */
async function launch() {
  const view = render(
    <ConsentGate>
      <Text>アプリの中身</Text>
    </ConsentGate>,
  );
  await screen.findByText(/アプリの中身|使い始める前に/);
  return view;
}

const agree = () => fireEvent.press(screen.getByRole("button", { name: "同意して始める" }));

beforeEach(async () => {
  await AsyncStorage.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

it("同意するまではアプリの中身を描かず、同意した後は起動し直しても同意画面を出さない", async () => {
  const { unmount } = await launch();
  expect(screen.queryByText("アプリの中身")).toBeNull();

  agree();
  expect(screen.getByText("アプリの中身")).toBeOnTheScreen();
  await act(async () => {});
  unmount();

  await launch();
  expect(screen.getByText("アプリの中身")).toBeOnTheScreen();
  expect(screen.queryByText("使い始める前に")).toBeNull();
});

it("同意の記録を読み終えるまでは、同意画面もアプリの中身も出さない", async () => {
  render(
    <ConsentGate>
      <Text>アプリの中身</Text>
    </ConsentGate>,
  );
  expect(screen.queryByText("アプリの中身")).toBeNull();
  expect(screen.queryByText("使い始める前に")).toBeNull();
  await screen.findByText("使い始める前に");
});

it("同意の記録が壊れているときは、同意画面を出す", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  await AsyncStorage.setItem(STORAGE_KEYS.TERMS_CONSENTED_AT, '"yes"');

  await launch();

  expect(screen.getByText("使い始める前に")).toBeOnTheScreen();
});

it("同意の記録を読めなかったときは、同意画面を出す", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const getItem = jest.spyOn(AsyncStorage, "getItem").mockRejectedValue(new Error("read failed"));

  await launch();

  expect(screen.getByText("使い始める前に")).toBeOnTheScreen();
  getItem.mockRestore();
});

it("同意を保存できなくても使い始められ、次の起動で同意画面をもう一度出す", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const { unmount } = await launch();
  const setItem = jest.spyOn(AsyncStorage, "setItem").mockRejectedValue(new Error("disk full"));

  agree();
  await act(async () => {});
  expect(screen.getByText("アプリの中身")).toBeOnTheScreen();
  unmount();
  setItem.mockRestore();

  await launch();
  expect(screen.getByText("使い始める前に")).toBeOnTheScreen();
});

it.each([
  ["YouTube利用規約", "https://www.youtube.com/t/terms"],
  ["Googleプライバシーポリシー", "https://www.google.com/policies/privacy"],
  ["このアプリのプライバシーポリシー", "https://shoma4646.github.io/guitar_lovers/privacy.html"],
])("同意する前に「%s」を開ける", async (label, url) => {
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  await launch();

  fireEvent.press(screen.getByRole("link", { name: label }));

  expect(openURL).toHaveBeenCalledWith(url);
  expect(screen.queryByText("アプリの中身")).toBeNull();
});

// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

/** 引用符の有無を問わず、fontSizeの指定に当たるセレクタ */
const FONT_SIZE_PROPERTY = "Property:matches([key.name='fontSize'], [key.value='fontSize'])";

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*"],
  },
  {
    files: ["jest.setup.js"],
    languageOptions: {
      globals: { jest: "readonly" },
    },
  },
  {
    files: ["scripts/**/*.js"],
    languageOptions: {
      globals: { __dirname: "readonly" },
    },
  },
  {
    files: ["src/**/*.{ts,tsx}", "jest.setup.js"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@expo/vector-icons",
              message:
                "入口から読み込むと全アイコンセットのフォントが同梱される。@expo/vector-icons/MaterialIcons のようにセットごとのパスから読み込む",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "JSXOpeningElement[name.name='Pressable'] > JSXAttribute[name.name='style'] > JSXExpressionContainer > :matches(ArrowFunctionExpression, FunctionExpression)",
          message:
            "NativeWindのcss-interopはPressableの関数形式styleを呼ばずに捨て、見た目が全て消える。静的なstyleと className=\"active:opacity-80\" で押下表現を書く",
        },
        {
          selector: `${FONT_SIZE_PROPERTY} > Literal.value[value<11], ${FONT_SIZE_PROPERTY} > ConditionalExpression > Literal[value<11]`,
          message: "11未満の文字は読めない。補助ラベルは textStyles.labelXs を使う",
        },
      ],
    },
  },
]);

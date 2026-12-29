/**
 * デザイントークンの集約エクスポート
 *
 * Stitch DESIGN.md（modern_guitarist）準拠の Modern Light テーマ。
 *
 * - 色（`colors`）と Typography（`textStyles`）は Stitch トークン名で展開しており、
 *   StyleSheet からも NativeWind 経由でも同じ命名で使える。
 * - `spacing` / `radius` も、StyleSheet と NativeWind のクラスで同じ名前が同じ値になる。
 */

export { colors, type ColorKey } from "./colors";
export {
  fontFamily,
  textStyles,
  fontSize,
  fontWeight,
  type FontFamilyKey,
  type TextStyleKey,
  type FontSizeKey,
  type FontWeightKey,
} from "./typography";
export { spacing, type SpacingKey } from "./spacing";
export { radius, type RadiusKey } from "./radius";
export { shadows, type ShadowKey } from "./shadows";

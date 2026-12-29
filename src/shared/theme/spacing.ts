/** 余白トークン。値の正本は `spacingTokens.js` で、NativeWind のクラス（`mb-lg` 等）も同じ値になる */

import { spacing } from "./spacingTokens";

export { spacing };

export type SpacingKey = keyof typeof spacing;

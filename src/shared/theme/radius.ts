/** 角丸トークン。値の正本は `spacingTokens.js` で、NativeWind のクラス（`rounded-lg` 等）も同じ値になる */

import { radius } from "./spacingTokens";

export { radius };

export type RadiusKey = keyof typeof radius;

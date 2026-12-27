# Guitar Lovers

ギターの練習を記録するExpo（React Native）アプリ。公開リポジトリなので、個人情報や非公開の情報を書かない。

- プロダクトの定義: `docs/product-definition.md`
- 公開までの作業: `docs/release-checklist.md`
- 検証: `npm run typecheck` / `npm run lint` / `npm test`

## Web版での動作確認

クラウドなどシミュレーターの無い環境では、Web版をブラウザで動かして確かめる。Web版は確認専用で、公開しない。

```bash
npm run web -- --port 8081
```

- データはブラウザに保存される。最初の状態に戻すには、新しいブラウザコンテキストで開く


Webでは動かないため、Macのシミュレーターか実機で確かめるもの:

- 練習リマインドの通知（Web版では、許可されていない端末と同じ振る舞いになる）
- YouTubeの再生とABループの実際の動き（WebViewが動かない）
- チューナーのマイク入力と、メトロノームの音
- `Alert.alert`のダイアログ（Webでは何も表示されない）
- 「元に戻す」付きの知らせが時間で消えること（Web版は常にスクリーンリーダー有効と判定され、消えない）


ブラウザのコンソールに出る次のエラーは、Web版だけの既知のもの:

- `Cannot manually set color scheme`
- `AudioRecorder is not a constructor`（チューナーを開いたとき）

幅390px前後で開いて操作する。Webで動いても、iOS・Androidでの見た目と操作の確認の代わりにはならない。

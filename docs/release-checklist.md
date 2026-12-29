# リリースチェックリスト

Guitar Loversをストア公開するための作業一覧。上から順に進める。

## (a) アカウント・費用

- [ ] Apple Developer Program（99USD/年）に登録済みか確認する
- [ ] Google Play Console（25USD、一回払い）に登録済みか確認する
- [ ] Google Playの開発者アカウントが**個人アカウント**の場合、アカウント作成日を確認する
  - [ ] 2023年11月13日以降に作成されたアカウントは、本番公開前に**12名以上のテスターによる14日間以上のクローズドテスト**が必須（Google Playの新規開発者向けポリシー）。該当する場合は先にクローズドテストのトラックを作成し、テスターを確保する

- [ ] Google Playで本番公開する前に、価格モデルが定義書の7章（本体無料・将来アプリ内課金）のままでよいか確かめる。一度無料で公開すると、同じパッケージ名では有料アプリに変えられない

## (b) 公開URL

- [ ] GitHub Actions の「Publish legal pages」workflow（`docs/privacy-policy.md` / `docs/support.md` を変更して main に入れると自動実行。手動実行も可）の最新の実行が成功していることを確認する
- [ ] https://shoma4646.github.io/guitar_lovers/privacy.html と https://shoma4646.github.io/guitar_lovers/support.html がブラウザで開け、md の最新の内容になっていることを確認する（開けない場合はリポジトリ設定の Pages の公開元が gh-pages ブランチになっているか確認する）
- [ ] `src/shared/constants/links.ts` の `PRIVACY_POLICY_URL` / `SUPPORT_URL` が実際に公開されたURLと一致しているか確認する
- [ ] プライバシーポリシーの「運営者」が、Play Consoleの開発者名・App Storeの販売元と一致していることを確認する（`REPLACE_WITH_DEVELOPER_NAME`が残っていないこと）
- [ ] 公開された2つのページのお問い合わせ欄に問い合わせ先メールアドレスが表示され、タップするとメールの作成画面が開くことを確認する（アプリの設定とエラー画面からは、メールの作成画面を直接開く）

## (c) EAS

- [ ] `eas init` を実行し、EASプロジェクトを紐付ける
- [ ] `eas.json` の `submit.production.ios.ascAppId` を、App Store ConnectのアプリIDへ差し替える（`REPLACE_WITH_APP_STORE_CONNECT_APP_ID`）
- [ ] 上のアプリIDが決まったら、設定画面に「App Storeで評価する」（`https://apps.apple.com/app/id<アプリID>?action=write-review`）のリンクを足す
- [ ] `eas build --profile preview --platform ios` を実行し、内部配布ビルドで動作確認する
  - [ ] YouTubeの動画URLをコピーして「動画を追加」シートを開き、貼り付けボタンを1回押すと動画が読み込まれることを確認する（iOS 16以上はOS標準の「ペースト」ボタンで許可ダイアログが出ないこと。Androidの代わりのボタンも同様に確認する）
- [ ] 本番ビルド（`eas build --profile production --platform ios` / `--platform android`）を実行する
- [ ] expo-notificationsのconfig pluginが`aps-environment`を追加するため、App IDでPush Notificationsのcapabilityが有効か確認する（EAS Buildは自動同期、ローカルのXcode署名では手動で有効化）
- [ ] Androidの通知用小アイコン（96x96の白い透過PNG）を用意し、`app.json`の`expo-notifications`プラグインの`icon`に設定する

- [ ] Google Cloud Consoleで本アプリ用のプロジェクトを1つ作り、YouTubeの規約上の問い合わせに答えられるようにする（IFrame Player APIと、動画の名前を調べるoEmbedだけを使う今はAPIキーは不要で、アプリにも埋め込まない）
- [ ] iOS・Androidの実機でプリセット動画（`assets/json/practice_presets.json`）を全て再生し、次を確認する
  - [ ] エラー（101・150・153）が出ない。再生元として名乗る値をアプリのID（`https://jp.shoma.guitarlovers`）にしてあるため、153が出たら`YOUTUBE_EMBED_ORIGIN`と、プレイヤーの`host`（`youtube-nocookie.com`）を見直す
  - [ ] プレイヤーの読み込み先が`youtube-nocookie.com`になっている（iOSはSafariのWebインスペクタ、Androidは`chrome://inspect`で見る）。ポリシーと申告はこれを前提にしている
  - [ ] アプリに出るタイトルが、YouTube上のタイトルと同じになっている（違うものは直し、再生できないものは差し替える）
- [ ] URLから開いた動画に、数秒でYouTube上の名前が付くことを確認する
- [ ] 設定の「ご意見・不具合を送る」でメールの作成画面が開き、件名と本文の日本語・改行が崩れないことを確認する。メールアプリの無い端末では、アドレスをコピーできる案内が出ることを確認する
- [ ] iPhoneをiCloudかパソコンのバックアップから復元し、フレーズと練習の記録が戻ること、リマインドがONだったときはフレーズを保存すると通知の許可をもう一度尋ねることを確認する（入れ替えられる端末があるとき）
- [ ] 初回の起動で同意画面が出て、3つのリンクが開け、同意した後は起動し直しても出ないことを確認する

## (d) App Store Connect

- [ ] スクリーンショットを用意する（6.9インチ: 1290x2796 等、必要なサイズをApp Store Connectの要求に合わせて用意）
- [x] アプリアイコン（1024px、透過なし）を用意する（`assets/icon.png`）
- [ ] 年齢レーティングを新体系で設定する。回答は次のとおり（定義は [Age ratings](https://developer.apple.com/help/app-store-connect/reference/age-ratings)）
  - 無制限Webアクセス（Unrestricted Web Access）: いいえ。アプリ内のWeb表示はYouTubeの埋め込みプレイヤー専用で、任意のページへは移動できず、外へのリンクはYouTubeアプリかブラウザで開く。前提は`npx jest webViewNavigation VideoPlayerCard`で確かめている（「はい」と答えると16歳以上向けになる）
  - ユーザー生成コンテンツ（User-Generated Content）: いいえ。定義は「アプリの利用者が作ったものを広く配信すること」で、本アプリには投稿・共有の機能が無い。YouTubeの動画は外部サービスの内容として、審査メモで説明する
  - メッセージとチャット（Messaging and Chat）: いいえ。利用者どうしのやりとりは無い
  - 広告（Advertising）: アプリ自身は広告を出さない。YouTubeプレイヤーの中に広告が出ることがあるため、「はい」と答える
  - ペアレンタルコントロール・年齢確認（In-App Controls）: いいえ。どちらの機能も無い
  - 暴力・性的表現・医療・賭け事など、内容の頻度を問う設問: なし。アプリが用意する内容はギターの練習だけ。利用者がURLで開く動画はYouTubeが管理する内容で、審査メモで説明する
- [ ] App Privacy（プライバシー情報）は「データを収集する」とし、次のとおり答える。アプリの機能として使うWebViewでの収集は、YouTube/Googleによるものでも申告の対象になる（[App privacy details](https://developer.apple.com/support/app-privacy-on-the-app-store/)の「Your app has web views」）
  - 使用状況データ（Usage Data）: 製品の操作（Product Interaction。動画の視聴）、広告データ（Advertising Data）
  - 識別子（Identifiers）: デバイスID（Device ID）
  - 位置情報（Location）: おおよその位置（Coarse Location。IPアドレスからYouTube/Googleが地域を推定しうるため）
  - 診断（Diagnostics）: その他の診断データ（Other Diagnostic Data）
  - 目的: アプリの機能、分析、サードパーティ広告（YouTubeのプレイヤー内の広告）
  - ユーザーにリンクされるか: はい（YouTube/Google側で切り離されると確かめられないため、控えめに答える）
  - トラッキングに使うか: いいえ。視聴を広告の個人向け表示に使わないプライバシー強化モード（`youtube-nocookie.com`）で埋め込んでいるため。広告の効果測定に使われないことまでは確かめられておらず、`iframe_api`・サムネイル・名前の問い合わせは通常のドメインのままなので、提出の前に本人が判断する。`youtube.com`へ戻すなら、答えを「はい」にしてApp Tracking Transparencyの許可も実装する
  - 練習の記録・マイクの音声: 端末の外へ送らないため申告しない。問い合わせのメールは、広告やトラッキングに使わず、まれで任意で、主な機能ではなく、利用者が内容を見て毎回自分で送るため、任意開示の条件を満たすとみて申告しない
- [ ] App Privacyの回答が決まったら、同じ内容を`app.json`の`ios.privacyManifests`の`NSPrivacyCollectedDataTypes`に書く
- [ ] `app.json` の `ios.privacyManifests`（使用APIの理由の申告）が依存ライブラリの申告と一致しているか確認する（依存を更新したときも。`npx jest src/__tests__/privacyManifest.test.ts` が通れば一致）
- [ ] 輸出コンプライアンス（Export Compliance）が設定済みであることを確認する（`app.json`の`ITSAppUsesNonExemptEncryption: false`と整合させる）
- [ ] アプリ名・サブタイトルに「YouTube」を含めない（YouTubeブランドガイドライン抵触回避）

## (e) App Review Notes（審査担当者への説明・そのまま貼付可）

### 日本語

```
本アプリは動画の再生にYouTube公式のIFrame Player APIのみを使用し、公開された再生制御メソッド
（playVideo / pauseVideo / seekTo による区間再生、setPlaybackRate による再生速度変更、
getCurrentTime / getDuration による再生位置の取得）だけを呼び出しています。動画のダウンロードや
バックグラウンド再生は行わず、プレイヤーの標準コントロール・ブランディングも
改変していません。動画の名前は、YouTubeが公開している埋め込み情報（oEmbed）から取得して表示します。

アプリ内でWebを閲覧する機能はありません。アプリ内のWeb表示はYouTubeの埋め込みプレイヤー専用で、
外部へのリンクはYouTubeアプリかブラウザで開きます。利用者は練習したい動画のYouTubeのURLを
貼って開けますが、動画はYouTubeが提供・管理する内容です。利用者が投稿・共有する機能はありません。

初回の起動時に、YouTube利用規約とプライバシーポリシーへの同意画面が出ます。
「同意して始める」を押すと練習タブが開きます。

フレーズ作成の手順:
1. 練習タブでサンプル動画を読み込み、再生を試す
2. A/B区間とBPMを設定してABループを確認する
3. 「フレーズとして保存」をタップして練習メニューに登録する
```

### English

```
For playback, this app uses only the official YouTube IFrame Player API and its
documented playback methods: playVideo, pauseVideo, seekTo (for A/B loop
playback), setPlaybackRate (for playback speed control), and getCurrentTime /
getDuration (to read the playback position).
It does not download videos or play audio in the background, and it does not
modify the player's standard controls or branding. Video titles come from
YouTube's public oEmbed endpoint.

The app has no web browsing feature. Its only web view is the embedded YouTube
player, and external links open in the YouTube app or the browser. Users
can paste a YouTube URL to practice with a video of their choice; all videos are
hosted and moderated by YouTube. Users cannot post or share content in the app.

On first launch, the app asks the user to agree to the YouTube Terms of Service
and the privacy policies. Tap the button at the bottom to continue to the
Practice tab.

Steps to create a practice phrase:
1. On the Practice tab, load a sample video and try playback
2. Set the A/B loop points and target BPM to verify the loop
3. Tap "Save as phrase" to add it to the practice menu
```

## (f) Google Play

- [ ] アイコン（512px）を用意する
- [ ] フィーチャーグラフィック（1024x500）を用意する
- [ ] Data safety（データセーフティ）フォームは次のとおり答える。アプリが動きを決めているWebViewでの収集・共有は申告の対象になる（[Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)のwebviewの項）
  - データを収集・共有するか: はい
  - 収集し、第三者（YouTube/Google）と共有するもの: アプリのアクティビティ（アプリの操作）、アプリの情報とパフォーマンス（診断）、デバイスまたはその他のID、おおよその位置情報
  - 目的: アプリの機能、分析、広告またはマーケティング（YouTubeのプレイヤー内の広告）。収集は必須（動画の再生に伴うため）
  - 転送中の暗号化: はい
  - 削除を依頼する方法: いいえ。開発者はデータを受け取っておらず、端末内のデータは設定画面から消せる。YouTube/Googleが持つ情報はGoogleの方法で消す
- [ ] IARC（国際年齢レーティング連合）のコンテンツレーティング調査に、(d)の年齢レーティングと同じ考え方で回答する（Webの閲覧・投稿・やりとりの機能は無い）
- [ ] `targetSdkVersion`がExpo SDK 54既定値（36）を満たしているか確認する
- [ ] 本番AABの権限一覧が次の想定どおりであることを確認する（`app.json`の`android.blockedPermissions`で外した重ね表示・ストレージ権限が出ていないこと）
  - アプリの機能に必要: `RECORD_AUDIO`（チューナー）、`POST_NOTIFICATIONS`（リマインド）、`INTERNET`（YouTube）、`VIBRATE`（メトロノーム）、`RECEIVE_BOOT_COMPLETED`（端末の再起動後に予約済みのリマインドを入れ直す。expo-notifications が追加）
  - ライブラリが自動で足す（このアプリはリモートプッシュを使わないため実質未使用）: expo-notifications が取り込む Firebase Messaging 由来の `WAKE_LOCK`・`ACCESS_NETWORK_STATE`・`com.google.android.c2dm.permission.RECEIVE` など
  - 注意: `RECEIVE_BOOT_COMPLETED` は「余分な権限」ではない。`blockedPermissions` に入れると、再起動後にアプリを開くまでリマインドが届かなくなる
  - 確認方法: `bundletool dump manifest --bundle <aab>` の `uses-permission`、または Play Console の App bundle explorer の権限一覧を見る

## (g) 提出前の最終確認

### ローカルビルドの出力先

`xcodebuild` に `-derivedDataPath` を渡すときは `ios/build/` 配下かリポジトリ外を指定する。
`ios/build-sim` のような別名にすると、その後の `pod install` が必ず失敗する。
React Native の post-install フックがプロジェクト配下の `Info.plist` を総なめしてテキストとして読む一方、
除外対象が `build/` `Pods` `.bundle` 等に限られており、ビルド成果物のバイナリ plist に当たって
`invalid byte sequence in UTF-8` で落ちるため。踏んでしまった場合は該当ディレクトリを削除すれば直る。

- [ ] 注意: 保存データを`SCHEMA_VERSION` 7へ移行した端末で6以前のビルドへ戻すと、フレーズが形式違反として退避され、一覧から消える
- [ ] 注意: `SCHEMA_VERSION` 9で開いた端末で8以前のビルドへ戻すと、それまでの練習結果は表示されない（消えてはいない）。9以降へ上げ直すと、戻していた間の記録も合わせて表示される
- [ ] `mise exec -- npx tsc --noEmit` が通ることを確認する
- [ ] `mise exec -- npx expo lint` が通ることを確認する
- [ ] テストスイートが通ることを確認する
- [ ] 提出するコミットで CI（GitHub Actions の `CI` ワークフロー: tsc・lint・jest）が通っていることを確認する
- [ ] 実機でチューナー機能（マイクによるピッチ検出）を確認する
- [ ] 実機でメトロノーム機能を確認する
- [ ] Androidの実機で、メトロノームをON→OFFにした後、止めている間に有線イヤホンとBluetoothをそれぞれ抜き差しし、次の1回のONで鳴ることを確認する
- [ ] iOS・Androidの実機（またはシミュレータ）で、ホーム画面のアイコンと起動画面が新しいロゴになり、欠けや余白の偏りが無いことを確認する
- [ ] iOS VoiceOverとAndroid TalkBackで、チューナーを約3分無音にして自動で一時停止したとき、「しばらく音が無いので一時停止しました」が1回だけ読まれることを確認する
- [ ] iOS VoiceOverとAndroid TalkBackで「フレーズとして保存」シートを開くと、最初に見出しが読まれることを確認する
- [ ] 実機で、練習中（回数・区間・ブックマーク・計測中のタイマーあり）にアプリを強制終了して起動し直すと、動画が一時停止のまま続きが戻り、「前回の続きを復元しました」が表示され、VoiceOver / TalkBackで読み上げられることを確認する
- [ ] 機内モードなどネットワーク切断時に、動画読み込み失敗が適切にエラー表示されることを確認する
- [ ] 実機で、通信がつながらない・極端に遅い状態で動画を開くと、遅くとも15秒後に「もう一度読み込む」付きのエラー表示へ切り替わることを確認する
- [ ] Android 16のタブレット（エミュレータで可）を横向きにし、練習・進捗・記録シートが中央に寄り、BPMの＋/−がスクロールなしで見えることを確認する。練習中に向きを変えても、動画・区間・回数が保たれることも確認する
- [ ] iOSの開発用ビルドで、フレーズを卒業させた直後には評価のお願いが出ず、記録から10秒以上たって動画を閉じた状態で進捗タブか練習タブを開くと、約1秒後に1回だけ出ることを確認する（TestFlightでは出ない。Androidは内部テスト版の配布で確認する）
- [ ] iOS・Androidの実機で、練習中に長時間裏へ回して戻っても動画が真っ白のままにならず、読み込み直した場合は一時停止の状態で区間・回数が保たれることを確認する

## (h) 公開後

- [ ] 公開から8週後と12週後に、定義書の7章「課金を検討し始める判定」を行い、結果を記録する

### 課金を導入するとき

- [ ] App Store Connectで有料アプリの契約に同意し、口座と税務の情報を登録する
- [ ] Appleの[App Store Small Business Program](https://developer.apple.com/app-store/small-business-program/)へ申請する（申請しないと手数料は15%にならない）
- [ ] Google Playで支払いプロファイルを登録し、アカウントグループを作って[手数料15%の規約](https://support.google.com/googleplay/android-developer/answer/10632485)に同意する
- [ ] 価格を円で設定し、設定画面の「購入を復元」が動くことを確認する
- [ ] プライバシーポリシーとストアの申告（App Privacy・Data safety）に、購入の情報を足す

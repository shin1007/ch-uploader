# ch-uploader

Chrome Web Store デベロッパーダッシュボードへの登録作業(プライバシー設定・ストア掲載情報・パッケージアップロード)を自動化するローカル実行ツール。

## 目的

Chrome拡張機能をストアに公開する際、デベロッパーダッシュボード上で毎回手入力している以下3項目を自動化する。

1. **プライバシー設定タブ**: 単一用途の説明 / 権限が必要な理由 / データ使用に関する開示
2. **ストアの掲載情報タブ**: ショップアイコン、ストアの説明、カテゴリ、ローカライズ版アセット、全言語向けアセット、プロモーションタイル、マーキープロモーションタイル
3. **パッケージタブ**: 拡張機能(zip)のアップロード

## なぜブラウザ拡張ではなくローカル実行か

- ファイルアップロード系の項目(パッケージzip、アイコン、プロモーション画像)は `<input type="file">` への値セットが必要。Chrome拡張のcontent scriptはセキュリティ制約上これができない。
- Playwrightでユーザーの永続プロファイルを使ってChromiumを起動すれば、ログイン状態を引き継ぎつつ `setInputFiles` でファイル操作も自動化できる。
- Chrome Web Store公式のPublish API (`chromewebstore.googleapis.com`) はパッケージアップロードや一部メタデータはカバーするが、プライバシー開示項目やローカライズ版アセットなど一部UI項目は非対応の可能性が高い。UI操作に統一したほうがシンプル。

## 技術スタック

- Node.js + TypeScript
- [Playwright](https://playwright.dev/) (`chromium.launchPersistentContext` でユーザープロファイルを永続化し、手動ログイン状態を再利用する)
- 設定ファイルは YAML または JSON (拡張機能ごとに1ファイル)

## ディレクトリ構成

```
ch-uploader/
├── CLAUDE.md                    # このファイル
├── package.json
├── tsconfig.json
├── .env.example                 # BROWSER_PROFILE_DIR / BROWSER_EXECUTABLE_PATH など環境変数のサンプル
├── bin/
│   ├── ch-upload.cmd            # 外部リポジトリのAIエージェントが直接叩けるランチャー(cwd非依存・ASCIIのみ)
│   └── ch-upload.sh             # 同上(bash/WSL用)
├── src/
│   ├── cli.ts                   # エントリポイント。`npm run upload -- <入稿データのパス>` 等
│   ├── config/
│   │   ├── schema.ts            # zodによる設定ファイルのスキーマ定義・バリデーション
│   │   ├── loadConfig.ts        # 外部パスで渡された config.yaml の読み込み・パス解決
│   │   ├── uploadState.ts       # 前回アップロードしたスクリーンショットのハッシュ記録と差分計画、項目ごとの反映日時(appliedAt)の記録(.ch-uploader-state.json)
│   │   └── preflight.ts         # ブラウザ起動前のローカル検証(ファイル存在・画像サイズ/アルファ・説明文長)
│   ├── browser/
│   │   ├── launch.ts            # launchPersistentContext のラッパー、profile dir管理
│   │   └── ensureLoggedIn.ts    # ログイン状態チェック。未ログインならユーザーに手動ログインを促して待機
│   ├── steps/                   # 1タブ = 1ステップとして分離。冪等に再実行可能にする
│   │   ├── privacy.ts           # 単一用途 / 権限理由 / データ使用の入力
│   │   ├── storeListing.ts      # アイコン・説明・カテゴリ・ローカライズ資産・プロモタイル入力
│   │   └── packageUpload.ts     # zipアップロード、アップロード完了待機
│   ├── pages/                   # Page Object Model。ダッシュボードのDOM変更に強くするための境界
│   │   ├── DashboardPage.ts     # 拡張機能一覧・詳細ページへの遷移
│   │   ├── PrivacyTab.ts
│   │   ├── StoreListingTab.ts
│   │   └── PackageTab.ts
│   └── utils/
│       ├── imageInfo.ts         # PNG/JPEGヘッダからサイズ・アルファ有無を読む(preflight用)
│       ├── logger.ts
│       └── retry.ts             # ダッシュボードの遅延読み込み・保存ボタン待機などのリトライ処理
├── extensions/                  # ローカル検証用の置き場のみ(.gitignore対象)。通常の入稿データは外部リポジトリ側
├── docs/
│   └── AGENT_INPUT_SPEC.md       # 「使う側」のAIエージェント向け:入稿データの準備方法(拡張機能リポジトリにコピーして配る用)
└── tests/
    ├── config/                   # schema / loadConfig / preflight の単体テスト(`npm test`、ダッシュボード不要)
    └── utils/                    # imageInfo の単体テスト
```

## 入稿データの所在(拡張機能本体は別リポジトリ)

拡張機能本体は**このリポジトリでは作らない**。ch-uploader はストア入稿を自動化するだけの汎用CLIであり、
入稿データ(`config.yaml` / `package.zip` / `assets/`)は**拡張機能ごとのリポジトリ側**が所有する。

- 実行時に入稿データのパスを引数で渡す: `npm run upload -- <config.yaml または それを含むディレクトリ>`
  - 例: `npm run upload -- ../my-extension/store`
  - 例: `npm run upload -- "C:/ローカルリポジトリ/my-extension/store/config.yaml" --only=storeListing`
  - 相対パスは ch-uploader の実行時カレントディレクトリから解決する。
- `config.yaml` 内のパス項目(`icon` / `screenshots` / `zip` 等)は、**その `config.yaml` が置かれている
  ディレクトリからの相対パス**として解決する(`LoadedConfig.baseDir`)。ch-uploader のリポジトリルートは基準にしない。
- 新規作成時の `extensionId` 書き戻し先も、渡された外部の `config.yaml`(`LoadedConfig.configPath`)。
  この値は拡張機能側リポジトリでバージョン管理してもらう。
- `extensions/` ディレクトリは ch-uploader 側のローカル検証用の置き場としてのみ残してあり、`.gitignore` 対象。
  コード側に `extensions/` を前提としたパス解決を再導入しないこと。

## 設定ファイル仕様 (`config.yaml`)

> 実装済み。正の定義は `src/config/schema.ts` (zod)。このドキュメントの内容とズレた場合はコードを正とする。
> 外部の拡張機能開発エージェント向けの説明は `docs/AGENT_INPUT_SPEC.md` を参照。

```yaml
extensionId: "abcdefghijklmnopabcdefghijklmnop"  # 既存拡張の更新時のみ

privacy:
  singlePurpose: "単一用途の説明文"
  permissionJustifications:
    activeTab: "このタブ操作権限が必要な理由"
    storage: "..."
  usesRemoteCode: false
  dataUsage:
    collects: ["userActivity"]      # 収集しなければ []
    certifications:
      noSellingToThirdParties: true
      noUseUnrelatedToSinglePurpose: true
      noUseForCreditworthinessOrLending: true
  privacyPolicyUrl: "https://example.com/privacy"   # collects が空なら省略可

storeListing:
  category: "デベロッパー ツール"   # 日本語UI表記を完全一致で指定
  defaultLocale: "ja"
  icon: "assets/icon.png"
  promoTileSmall: "assets/promo-tile-440x280.png"
  marqueeTile: "assets/marquee-1400x560.png"
  locales:
    ja:
      description: "assets/locales/ja/description.txt"
      screenshots: ["assets/locales/ja/screenshots/01.png"]   # 1〜5枚
    en:
      description: "assets/locales/en/description.txt"
      screenshots: ["assets/locales/en/screenshots/01.png"]

package:
  zip: "package.zip"
```

## エージェント向けの実装方針

- **セレクタはPage Objectに閉じ込める**: ダッシュボードのDOM変更に備え、`src/pages/*.ts` 以外でCSS/XPathセレクタを直書きしない。
- **各stepは冪等(config と同じ状態に収束させる)**: テキスト・ファイルは上書き、データ使用の収集カテゴリは config に無いものはチェックを外す、
  ローカライズ版スクリーンショットは**差分更新**する。ダッシュボードに画像の日付等の識別情報が無いため、前回アップロードした
  画像の内容ハッシュ(SHA-256)を入稿データ側の `.ch-uploader-state.json`(`src/config/uploadState.ts`)に記録し、
  config との先頭からの一致数だけ残して、食い違った位置以降を削除(確認ダイアログの「削除」を押す)→追加する(順序変更も同じ扱い)。
  記録が無い・記録の枚数とダッシュボードの枚数が違う・`--reset-screenshots` 指定のときは全削除→入れ直しにフォールバック。
  更新日時ではなくハッシュを使うのは、git checkout やコピーで mtime が変わるため。
  記録はダッシュボードを触る前に「不明」へ戻し、下書き保存の成功後にだけ書き込む(途中失敗時に古い記録を信じないため)。
  保存は「アイテムが保存されました。」トーストを確認し、確認できなければ失敗として終了する。ボタンが無効なら警告ログを出してスキップ。
  プライバシーポリシーURLは config 未指定なら既存値を消して空にする。成人向けコンテンツは config 未指定ならオフに揃える(値が変わるときは警告)。
- **うまく動かなかった部分は利用者に必ず伝える**: `logger.warn` は実行中に蓄積され、終了時に「要確認」として再掲される(処理は完了扱い・終了コード0)。
  実行ログは `logs/run-<日時>.log`(直近30件、`.gitignore` 対象)に毎回残り、失敗時は同じ `logs/` に失敗時点の画面(PNG)とDOM(HTML)も保存してパスを表示する。
  実機でうまくいかなかったときは、まずこの `logs/` を見てセレクタ等を直す。UI依存部分でスキップ・フォールバック・値の上書きをするときは、
  `logger.info` ではなく `logger.warn` を使うこと。
- **ログイン・認証情報は保存しない**: Playwrightの永続プロファイル(`BROWSER_PROFILE_DIR`環境変数で指定)にブラウザ側のCookieとして保持させ、パスワード等をコード・設定ファイルに書かない。
- **ツール自動実行は「下書き保存」のみ**: 各タブで入力完了後は「下書きとして保存する」ボタン（`Save as draft`）を自動クリックして変更を保存する。「審査のため送信」（`Submit for review`）ボタンはツールで一切実行しない — 拡張機能を公開審査に進める際はユーザーがダッシュボード上で手動クリックする。
- **入稿後に画面(ブラウザ)を閉じないのが仕様**: ユーザーが目視確認して閉じるまで開いたままにする。エージェントからの実行でも `--close` は付けず、バックグラウンドで起動する(詳細は `docs/AGENT_INPUT_SPEC.md`)。
- **selector変更時のデバッグ**: `npx playwright codegen https://chrome.google.com/webstore/devconsole` で実際の操作を記録し、Page Objectに反映する運用を想定。
- **秘匿情報の扱い**: `.env` と `extensions/`(ローカル検証用の入稿データ置き場)はこのリポジトリにコミットしない。拡張機能側リポジトリでは `config.yaml` のテキスト項目をバージョン管理してよい。

## ダッシュボードUI構造(2026-09-29 実機確認済み)

Playwrightで実際のBraveプロファイルに接続し、既存アイテムの編集画面を調査した結果。

### URL / 画面遷移

- 一覧: `https://chrome.google.com/webstore/devconsole`
- アイテム編集: `https://chrome.google.com/webstore/devconsole/<publisherId>/<itemId>/edit`
- 左サイドナビは3グループ: 「ビルド」(ステータス/パッケージ/ストアの掲載情報/プライバシー/販売地域)、「アクセス」(テスト手順)、「アナリティクス」(インストール数など)。各サブメニューのテキストリンクをクリックすることでタブ遷移する(`page.getByText('ストアの掲載情報').click()` 等で到達可能、`role=tab` ではなく通常のリンク/ボタン要素)。
- ページ読み込みは `networkidle` まで待つとタイムアウトする(裏で常時ポーリングがある模様)。`domcontentloaded` + 数秒の明示待機を使うこと。
- コンテンツ領域は内部スクロールコンテナになっており、`page.screenshot({fullPage:true})` では全体を捉えきれない。`mouse.wheel` でスクロールしながら要素を探す必要がある。

### プライバシータブ

上から順に以下のセクション(ラベルは日本語UI):

1. **単一用途** — 「単一用途の説明」テキストエリア(1000文字上限)
2. **権限が必要な理由** — manifestの権限ごとにテキストエリアが動的生成される(例: 「storage が必要な理由」「ホスト権限 が必要な理由」)。権限名はmanifest.jsonの`permissions`/`host_permissions`から自動的に決まるため、Page Object側は権限名でラベルを動的マッチングする設計にする。
3. **リモートコードを使用していますか?** — ラジオボタン(いいえ/はい)
4. **データ使用に関する開示** — チェックボックス群(認証情報/個人的コミュニケーション/位置情報/ウェブ履歴/ユーザーのアクティビティ/ウェブサイトのコンテンツ 等)+ 下部に3つの誓約チェックボックス(第三者への販売・転送をしない/目的外使用をしない/信用力判断目的で使用しない)
5. **プライバシーポリシー** — 「プライバシー ポリシーの URL」テキスト入力(2048文字上限)。データを収集しない場合は不要(config上も `collects` が空なら `privacyPolicyUrl` 省略可)

保存ボタンはページ右上に固定: 「下書きとして保存する」(ツール自動実行)/「審査のため送信」(ユーザー手動操作のみ、ツールでは実行しない)。

### ストアの掲載情報タブ

1. **商品の詳細**: 「パッケージのタイトル」(表示のみ、manifest由来)、「パッケージの概要」(表示のみ)、「説明」テキストエリア(16,000文字上限)
2. **カテゴリ**: `role="combobox"` (`select`ではなくAngular Material相当のコンボボックス)。選択肢は21種類、`data-value`は以下の通り(2026-09-29 実機確認済み):
   `CATEGORY_PRODUCTIVITY`(仕事効率化) / `CATEGORY_COMMUNICATION`(コミュニケーション) / `CATEGORY_TOOLS`(ツール) / `CATEGORY_DEVELOPER_TOOLS`(デベロッパー ツール) / `CATEGORY_WORKFLOW_AND_PLANNING`(ワークフローと計画) / `CATEGORY_EDUCATION`(教育) / `CATEGORY_LIFESTYLE`(ライフスタイル) / `CATEGORY_EXTENSIONS_ART_AND_DESIGN`(アート＆デザイン) / `CATEGORY_EXTENSIONS_ENTERTAINMENT`(エンタテイメント) / `CATEGORY_GAMES`(ゲーム) / `CATEGORY_SHOPPING`(ショッピング) / `CATEGORY_SOCIAL_NETWORKING`(ソーシャル ネットワーク) / `CATEGORY_NEWS_AND_WEATHER`(ニュース＆天気) / `CATEGORY_WELL_BEING`(健康な暮らし) / `CATEGORY_HOUSEHOLD`(家関係) / `CATEGORY_TRAVEL`(旅行) / `CATEGORY_JUST_FOR_FUN`(楽しみ) / `CATEGORY_MAKE_CHROME_YOURS`(あなただけの CHROME) / `CATEGORY_PRIVACY_AND_SECURITY`(プライバシー&セキュリティ) / `CATEGORY_ACCESSIBILITY`(ユーザー補助機能) / `CATEGORY_FUNCTIONALITY_AND_UI`(機能と UI)
   なお `role="option"` はページ内の他コンボボックス(言語選択・URL選択など)の選択肢と同じDOMツリーに同居しているため、開いたリストを取得する際はコンボボックス自体でスコープを絞る必要がある(`StoreListingTab.selectCategory` 実装時に注意)。
3. **言語**: セレクトボックス(アイテムのデフォルト言語)
4. **画像アセット**: 「ショップ アイコン」128x128px — ドラッグ&ドロップ領域(内部に隠れた`<input type="file">`があるため`setInputFiles`で直接投入可能)
5. **全言語向けアセット**:
   - 「全言語向けプロモーション動画」YouTube URL テキスト入力
   - 「スクリーンショット」1280x800 または 640x400、JPEG/24bit PNG(アルファなし)、最大5枚、ドラッグ&ドロップ
   - 「プロモーション タイル(小)」440x280 キャンバス、ドラッグ&ドロップ
   - 「マーキー プロモーション タイル」1400x560 キャンバス、ドラッグ&ドロップ
6. **ローカライズ版アセット**: 「編集中の言語」コンボボックスで言語を切り替え、各言語の説明文・スクリーンショットを設定する(実装済み。詳細は下記「ロケール切り替えUI」セクション参照)
7. その他: 「公式 URL」(確認済みサイトを選ぶコンボボックス。任意URLは入力不可・ツール対象外)、「ホームページ URL」(入力欄。config の `homepageUrl` / 旧キー `websiteUrl`)、「サポート URL」、「成人向けコンテンツ」(`role="switch"`)、Google アナリティクス連携、アイテムサポート公開設定
   - デフォルト言語を選ぶ独立したセレクトは無い。「言語」コンボボックスに「日本語 – ja （デフォルト）」と表示され、manifest の `default_locale` で決まる。config の `defaultLocale`(未指定は `ja`)は不一致検知と処理順にのみ使う。
   - 各ドロップゾーンの見出しは入力欄の数階層上にあり、`<input type="file">` は1枚ずつ(`multiple=false`、`.png,.jpg,.jpeg`)。小タイルの見出しは「プロモーション タイル（小）」(全角括弧)。
   - カテゴリの選択肢は表示テキストのspanをクリックすると親の `li[role=option]` に横取りされるため、`data-value`(`CATEGORY_*`)で選ぶ。

### パッケージタブ

- 「ドラフト」列と「公開済み」列で現在のパッケージ情報(バージョン/権限/CRXファイル/公開鍵)を表示
- 「新しいパッケージをアップロード」ボタン(右上)→ モーダルダイアログが開く
  - モーダル内は「ZIP ファイルまたは CRX ファイルをここにドロップするか、ファイルを選択します」+「ファイルを選択」ボタン(標準の`<input type="file">`、`accept=".zip,.crx"`想定)
  - `page.getByText('ファイルを選択').click()` を `page.waitForEvent('filechooser')` と組み合わせるか、隠れた`input[type=file]`を直接`setInputFiles`するのが確実

### 実装上の注意点

- **Brave対応**: `chromium.launchPersistentContext(userDataDir, { executablePath: '<Brave実行ファイル>' })` で実プロファイルをそのまま使える。同一プロファイルを使う他のBraveプロセスが起動しているとロック競合するため、起動前のプロセスチェックは実装済み(`src/browser/launch.ts` の `assertBrowserNotRunning`)。
- ファイルアップロードは全てドラッグ&ドロップUIの裏に`<input type="file">`が隠れている想定。`setInputFiles`で直接操作すれば、実際のドラッグ&ドロップイベントを模倣する必要はない(ただし実装時に隠しinputの存在を都度確認すること)。
- 調査に使ったスクリプト(`explore.mjs`)やスクリーンショットは実データを含むためリポジトリにコミットしない(`.gitignore`対象)。DOM調査をやり直す場合は同様のスクリプトをscratchpad等に都度作成する。

## ロケール切り替えUI(2026-09-29 実機確認済み・実装済み)

- ストアの掲載情報タブ上部に「編集中の言語」セクションがあり、`role="combobox"`(`hasText: '言語'`で特定可能)をクリックするとロケール一覧がプルダウン表示される。
- 各選択肢(`role="option"`)は `data-value` 属性にロケールコード(`en`/`ja`/`es`/`fr`/`zh-CN` 等)を持つ。表示テキスト(「日本語 – ja」等)は言語によって変わるため使わず、`data-value` で選択すること。
- **表示される選択肢は拡張機能パッケージの `_locales` に既に存在する言語のみ**。このダッシュボードUIから新規言語を追加する手段はない(config.yamlに存在しない言語を指定するとエラーになる設計、`StoreListingTab.switchToLocale`参照)。追加したい言語がある場合はパッケージ側の `_locales/<lang>/messages.json` を用意してからアップロードし直す必要がある。
- ロケールを切り替えると「説明」テキストエリアと「ローカライズ版スクリーンショット」欄の中身がそのロケール用のものに入れ替わる(「全言語向けスクリーンショット」欄とは別物なので混同しないこと。過去に部分一致セレクタでこの2つを取り違えるバグがあった)。
- `src/steps/storeListing.ts` は `config.storeListing.locales` の全キーをループし、各ロケールに切り替えて説明・スクリーンショットを設定してから最後に一度だけ下書き保存する。

## 新規アイテム作成フロー・パッケージアップロード完了検知(実装済み)

- 新規作成/完了検知まわりの挙動と実機検証で判明した注意点は、実装済みのため各コードのコメントに集約した: `DashboardPage.createNewItem()`, `loadConfig.persistExtensionId()`, `PackageTab.uploadPackage()`, `fieldHelpers.clickFileSelectButton()`。
- `config.yaml` に `extensionId` が無い場合は新規作成として動作し、新規作成時点でzipは既にアップロード済みのため同一実行内での `package` ステップはスキップする。


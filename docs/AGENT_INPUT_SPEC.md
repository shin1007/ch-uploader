# ch-uploader 入稿データ準備ガイド(拡張機能開発AIエージェント向け)

このドキュメントは、**Chrome拡張機能を開発しているあなた(拡張機能側のリポジトリで作業しているAIエージェント)** が、
`ch-uploader` にストア入稿を自動化させるために、成果物をどのフォルダ・ファイル構成で用意すればよいかを示す。

ch-uploader自体の実装方針(Page Object、Playwright運用ルールなど)は関知しなくてよい。
ここに書かれた**入力フォーマットだけ**を満たせば、あとはch-uploader側が自動でダッシュボードに入力する。

## 大前提: 入稿データはあなたのリポジトリが持つ

ch-uploaderは入稿データを一切持たない汎用CLIである。あなたのリポジトリ内に入稿データ一式を作り、
ch-uploader実行時にそのパスを引数で渡す運用になる。ch-uploaderのリポジトリにファイルをコピーする必要はない。

```
npm run upload -- <config.yaml または それを含むディレクトリのパス> [--only=privacy,storeListing,package]
```

実行例(ch-uploaderのリポジトリ内で実行する):

```
npm run upload -- ../my-extension/store
npm run upload -- "C:/ローカルリポジトリ/my-extension/store/config.yaml" --only=storeListing
```

## あなたがやること(要約)

1. 拡張機能をビルドし、`.zip` パッケージを作る
2. ストア掲載用の画像アセット(アイコン・スクリーンショット・プロモーションタイル)を用意する
3. プライバシー関連の説明文(単一用途・権限理由・データ使用実態)を書き出す
4. 下記のディレクトリ構成で、**あなたのリポジトリ内**(推奨: リポジトリルート直下の `store/`)に配置する
5. `config.yaml` を1つ作成する
6. ユーザーに「ch-uploaderに `<このパス>` を渡して実行してください」と伝える

## ディレクトリ構成

配置場所はあなたのリポジトリ内のどこでもよい(以下は `store/` に置く例)。
**`config.yaml` 内のパスは、その `config.yaml` が置かれているディレクトリからの相対パスとして解決される。**

```
<あなたのリポジトリ>/store/
├── config.yaml                                 # 必須。下記スキーマ参照
├── package.zip                                  # 必須。ビルド済みのzipパッケージ(unpacked dirではなくzip化したもの)
└── assets/
    ├── icon.png                                 # 必須。128x128px、24bit PNG(アルファ可)
    ├── promo-tile-440x280.png                   # 任意。440x280キャンバス、JPEG/24bit PNG(アルファなし)
    ├── marquee-1400x560.png                     # 任意。1400x560キャンバス、JPEG/24bit PNG(アルファなし)
    └── locales/
        └── <locale>/                            # 例: ja, en。config.yamlのdefaultLocaleは必ず1つ用意する
            ├── description.txt                  # 必須。ストア説明文プレーンテキスト、16,000文字以内
            └── screenshots/
                ├── 01.png                        # 1280x800 または 640x400、JPEG/24bit PNG(アルファなし)
                ├── 02.png
                └── ...(最大5枚、1枚は必須)
```

- ファイル名・ディレクトリ名は自由。`config.yaml` 側でパスを明示的に指定する。
- 画像サイズはChrome Web Storeの要件そのもの。要件を満たさないファイルを渡すと審査で弾かれるため、
  可能であればこの時点でピクセルサイズを検証しておくこと(あなたの環境にImageMagick等があれば`identify`で確認するとよい)。
- `package.zip` は unpacked ディレクトリではなく、manifest.json を含むフォルダの中身を直接zip化したもの
  (zipを展開した直下に `manifest.json` が来る構造)。
- `package.zip` と `assets/` をバージョン管理するかはあなたのリポジトリの方針に従う(ビルド生成物なら
  `.gitignore` して構わない)。`config.yaml` はテキストなのでコミット推奨。

## `config.yaml` スキーマ

`src/config/schema.ts` (ch-uploader側のzodスキーマ)がバリデーションの正としてリポジトリに存在する。
以下は現時点の要約。**古くなっている可能性があるため、対応しているch-uploaderのバージョンで
`src/config/schema.ts` を直接確認することを推奨する。**

```yaml
# extensionId: 既存アイテムを更新する場合に指定する。32文字のID。
# 省略した場合、ch-uploaderはダッシュボードで新規アイテムを作成し、払い出されたIDを
# この config.yaml の先頭行に自動で書き戻す(= あなたのリポジトリのファイルが書き換わる)。
extensionId: "abcdefghijklmnopabcdefghijklmnop"

privacy:
  # 単一用途の説明。1〜1000文字。
  singlePurpose: "Amazon.co.jpの商品ページに、楽天市場で販売されている同じ商品へのリンクと価格を表示します。"

  # manifest.json の permissions / host_permissions のキーごとに、必要な理由を書く。
  # キー名はmanifestの値と完全一致させること(例: "storage", "activeTab", "host permission" など)。
  permissionJustifications:
    storage: "楽天市場の店舗が改装中(休止・閉店)かどうかの判定結果を24時間キャッシュし、同じ店舗への確認アクセスを減らすために使用します。"
    host permission: "Amazon.co.jpの商品ページから商品名・JAN・ISBN・型番・価格を読み取り、楽天市場へのリンクを表示するために使用します。"

  # リモートコード(拡張機能パッケージに含まれないJS/Wasm)を使っているか
  usesRemoteCode: false

  dataUsage:
    # 収集するデータの種類。現時点でch-uploaderが対応しているキーは以下6つのみ:
    #   authenticationInfo, personalCommunications, location,
    #   webHistory, userActivity, websiteContent
    # (個人情報/健康情報/金融情報 のUIラベルは未確認のため、該当する場合はch-uploader側の対応を待つか、
    #  この項目を手動でダッシュボードに入力してもらうようユーザーに伝えること)
    collects: []

    # 3つの誓約。全てtrueでなければならない(Chrome Web Storeのポリシー上、公開には必須)。
    # 実態に反してtrueにしないこと。
    certifications:
      noSellingToThirdParties: true
      noUseUnrelatedToSinglePurpose: true
      noUseForCreditworthinessOrLending: true

  privacyPolicyUrl: "https://example.com/privacy-policy"

storeListing:
  category: "ショッピング"       # ダッシュボードのカテゴリ名(日本語UI表記)
  defaultLocale: "ja"
  icon: "assets/icon.png"
  promoTileSmall: "assets/promo-tile-440x280.png"     # 省略可
  marqueeTile: "assets/marquee-1400x560.png"          # 省略可
  promoVideoUrl: "https://www.youtube.com/watch?v=xxxxxxxxxxx"  # 省略可
  websiteUrl: "https://example.com"                    # 省略可
  supportUrl: "https://example.com/support"             # 省略可
  adultContent: false

  # 複数ロケールを書くと、ch-uploaderが各ロケールに切り替えて説明文・スクリーンショットを入力する。
  # ただしダッシュボードに表示されるロケールは、パッケージの _locales に存在する言語のみ。
  # ここに書いた言語の _locales/<lang>/messages.json をパッケージに含めること。
  locales:
    ja:
      description: "assets/locales/ja/description.txt"
      screenshots:
        - "assets/locales/ja/screenshots/01.png"
        - "assets/locales/ja/screenshots/02.png"

package:
  zip: "package.zip"
```

## 制約・未対応事項(2026-09-29時点)

- **データ使用カテゴリは6種類のみ対応**(上記参照)。それ以外が実態として当てはまる場合は
  `collects` に含めず、ユーザーに手動入力を依頼すること(誤ったカテゴリを機械的に埋めない)。
- **`locales` に書ける言語はパッケージの `_locales` にある言語だけ**。ダッシュボードUIから新規言語を
  追加する手段はないため、言語を増やす場合はパッケージ側に `_locales/<lang>/messages.json` を用意して
  アップロードし直す必要がある。
- ch-uploaderは「下書きとして保存する」までしか自動実行しない。「審査のため送信」はユーザーが
  ダッシュボードで手動クリックする運用。

## あなたへのお願い

- **プライバシー・データ使用に関する記述は正確に。** manifest.jsonの実際の権限とpermissionJustificationsが
  対応していること、dataUsage.collectsが実装の実態と一致していることを必ず確認してから書き出すこと。
  ここで嘘の申告をするとChrome Web Storeの審査ポリシー違反になる。
- 画像アセットが用意できない項目(プロモーションタイル等、任意項目)は `config.yaml` からキー自体を省略してよい。
- 不明な点(カテゴリの正式名称、権限名の書き方など)があれば、`ch-uploader/CLAUDE.md` の
  「ダッシュボードUI構造」セクションを参照するか、ユーザーに確認すること。

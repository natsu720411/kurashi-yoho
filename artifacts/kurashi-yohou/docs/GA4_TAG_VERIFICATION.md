# GA4の計測確認（無料・機密情報不要）

このページは週次SEO点検とブラウザー内の自動検査を区別するための手順です。

## 自動で検証すること

- `tests/site-integrity.test.mjs` は全記事に共通GA4スクリプトがあるか確認します。
- `scripts/browser-smoke.mjs` はChromeでサイトを開き、`G-3B091E5CBH` の `gtag('config', ...)` と、記事から計算ツールへのクリックイベント（`comparison_article_click`）が `dataLayer` に登録されたか確認します。
- `weekly_seo_audit.py` はGA4 Data APIから確定済み28日間のホスト別イベント数を読み込みます。
- ブラウザーのdataLayerへ登録されることと、Googleのサーバーに配信・処理されることは別です。外部通信の成功までをテスト合格と読み替えないでください。

## GA4の受信を確認する方法

1. Google Analyticsの「管理」で対象ウェブデータストリームを開き、測定ID `G-3B091E5CBH` と一致するか確認します（GA4プロパティIDは別の数字です）。
2. ブラウザーの広告ブロッカー等を無効にしたテスト環境で、`https://kurashi-yoho.vercel.app/appliance-replacement-guide/` にアクセスします。
3. Chromeの開発者ツール「ネットワーク」で `googletagmanager.com/gtag/js` の読み込みと、`google-analytics.com/g/collect`（または `analytics.google.com/g/collect`）への送信を調べます。ブロッカーで通信が止まる場合があります。
4. 公式のTag Assistant（https://tagassistant.google.com/）かGA4「管理」→「データの表示」→「DebugView」でイベントを確認します。Tag Assistantのデバッグモードを利用すると、通常の一般ユーザーイベントと区別しやすくなります。
5. 記事の「修理・買い替え費用を比較」から移動し、`comparison_article_click` を確認します。サンプル入力なら `comparison_sample_preview`、実際に金額を編集して計算する場合のみ `comparison_calculation_complete` の発火を確認します。**入力した金額そのものをGA4に送らないでください。**

## 数値を読む際の注意

Search Consoleの「表示回数」は検索結果に出た回数で、GA4のページ閲覧とは異なります。両者の数値が等しくなるとは限りません。ページ閲覧が少数であることだけでは計測不良とは判断できません。GA4の通常の集計には処理時間を要するため、リアルタイムの確認と28日間の分析を区別します。

公式参考：Google Developers「Google アナリティクスの設定を確認してトラブルシューティングする」
https://developers.google.com/analytics/devguides/collection/ga4/troubleshoot?hl=ja

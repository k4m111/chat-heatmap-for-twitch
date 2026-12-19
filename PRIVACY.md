# Privacy Policy — Chat Heatmap for Twitch

Last updated: December 20, 2026

[日本語は下にあります](#プライバシーポリシー)

Chat Heatmap for Twitch ("the extension") shows where the chat of a Twitch video was busiest. This policy explains what the extension reads, what it stores, and what it does not do.

## What the extension reads

While you watch a Twitch video, or a live stream you have rewound with the Twitch player, the extension reads the following from Twitch:

- The chat replay of that video (the time of each message, and the words and emotes in it, to count them)
- The clips made from that video (time, title, view count)
- Information about that video (length, start time, whether it is still recording)
- The list of seek bar preview images that Twitch provides for that video

It reads these from Twitch's endpoints (gql.twitch.tv, and Twitch's preview image servers on cloudfront.net) without your Twitch login or cookies, in the same way the Twitch website loads public video data.

## What the extension stores

Only in your browser (`chrome.storage.local`):

- The number of chat messages per section of each video you opened
- For each hype moment: its time, its chat rate, and its most frequent words or emotes (up to 3, with how many people typed them)
- Which hype moments you have already watched
- Your settings (display options, keys, language, how far before a moment to start playback, list position and size, hill height and color, time format)

It does **not** store message text as a whole, usernames, who wrote what, or anything about you. Data for videos beyond the latest 60 is deleted automatically. You can delete everything at any time with "Clear" in the extension's settings, or by removing the extension.

## What the extension does not do

- It does not send any data to the developer or to any third party. There is no server, analytics or tracking.
- It does not use your Twitch account, login, cookies or messages.
- It does not read your browsing history or any site other than twitch.tv.
- It does not sell or share data, and it does not use data for advertising.

## Permissions

- `storage`: to keep the data above in your browser
- `https://gql.twitch.tv/*`: to read chat replay, clips and video information from Twitch

The extension runs only on twitch.tv. The list of preview images is read from the twitch.tv page in the same way the Twitch player reads it, so no extra permission is needed for it.

## Changes

If this policy changes, the new version will be published here with a new date.

## Contact

Please open an issue in this extension's GitHub repository.

---

# プライバシーポリシー

最終更新日：2026 年 12 月 20 日

チャット盛り上がりマップ for Twitch（英語名 Chat Heatmap for Twitch。以下「この拡張機能」）は、Twitch の動画でチャットが盛り上がった場面を表示します。このポリシーでは、この拡張機能が何を読み取り、何を保存し、何をしないかを説明します。

## 読み取るもの

Twitch の動画、または Twitch のプレイヤーで巻き戻したライブ配信を見ている間、次のものを Twitch から読み取ります。

- その動画のチャットのリプレイ（数えるために、各コメントの時刻と、中の言葉・スタンプ）
- その動画から作られたクリップ（時刻・題名・再生数）
- その動画の情報（長さ・開始時刻・録画中かどうか）
- Twitch が用意している、その動画のシークバーのプレビュー画像の一覧

これらは、Twitch の問い合わせ口（gql.twitch.tv）と、Twitch のプレビュー画像のサーバー（cloudfront.net）から、Twitch のログインの情報やクッキーを使わずに読み取ります。Twitch の Web サイトが公開されている動画の情報を読み込むのと同じ方法です。

## 保存するもの

保存先はブラウザの中（`chrome.storage.local`）だけです。

- 開いた動画の、区間ごとのコメントの数
- 盛り上がりごとの、時刻・毎分のコメントの数・多かった言葉やスタンプ（3 つまで。何人が書いたか）
- 見た盛り上がりの記録
- 設定（表示の切り替え・キー・言語・盛り上がり始めの何秒前から再生するか・一覧の位置と大きさ・山の高さと色・時刻の出し方）

コメントの本文そのもの、ユーザー名、だれが何を書いたか、あなたについての情報は**保存しません**。最新の 60 本を超えた動画の分は自動で消えます。設定画面の「消す」か、この拡張機能を削除すれば、いつでも全部消せます。

## しないこと

- 開発者を含め、外部にデータを送りません。サーバー・アクセス解析・追跡はありません。
- Twitch のアカウント・ログイン・クッキー・メッセージは使いません。
- 閲覧履歴や、twitch.tv 以外のサイトは読み取りません。
- データを売ったり共有したり、広告に使ったりしません。

## 権限

- `storage`：上のデータをブラウザに保存するため
- `https://gql.twitch.tv/*`：Twitch からチャットのリプレイ・クリップ・動画の情報を読み取るため

動くのは twitch.tv のページだけです。プレビュー画像の一覧は、Twitch のプレイヤーと同じように twitch.tv のページから読むので、そのための権限は要りません。

## 変更

このポリシーを変えたときは、新しい日付でここに公開します。

## 問い合わせ

この拡張機能の GitHub リポジトリの Issues からお願いします。

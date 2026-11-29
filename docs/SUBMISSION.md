# Final submission

Google Cloud AI Builder Cup 2026 の最終提出物 4 点の下書きと、残りの作業。

| 提出物 | 状態 | 値 |
|---|---|---|
| 動画（3〜4 分） | 台本と下書きあり。**3 分に届かない**ので足す | （YouTube などの URL） |
| デプロイ済みのリンク | 稼働中。**審査員のログイン方法が未整備** | <https://hachicall.web.app> |
| GitHub リポジトリ | 公開済み | <https://github.com/japan-gse-builders/hachi> |
| 説明文 | 下書きあり（下記） | — |

## 1. 説明文（Brief description）

提出フォームにそのまま貼る。文字数の上限が分かったら、長い版か短い版を選ぶ。

### 長い版（約 300 語）

> **Hachi — a daily AI check-in phone call for older people who live alone**
>
> Hachi phones each enrolled older person once a day for a short, friendly chat. They need only a
> telephone: no app, no smartphone, no account. Hachi listens to what they say (chest pain, days
> without eating) and to how they say it (slower answers, more restarted sentences, a narrower
> vocabulary, compared only with their own four-week baseline). It turns these signs into one queue
> for care staff, with a one-line reason for each case. In an emergency it acts during the call: it
> alerts staff and family and phones them to join the call. Family get a simpler dashboard that never
> shows recordings or transcripts. We are starting with English speakers in Japan, where local
> services speak Japanese.
>
> - **Gemini:** The Gemini Live API on Vertex AI holds the real-time voice conversation. A gateway
>   bridges Twilio phone audio to it, and Gemini raises emergencies through a `report_emergency` tool
>   call. After the call, Gemini Flash reviews it with structured output: urgency signals, a
>   plain-language summary, the self-repairs it hears in the resident's own audio channel, and topic
>   coherence.
> - **Cloud Run:** Five services run on Cloud Run: telephony (dialling, Twilio webhooks, emergency
>   bridging), the voice gateway (audio bridge and stereo recording to Cloud Storage), the analyzer,
>   the notifier (SMS, email, voice alerts) and the REST API. Cloud Tasks and Cloud Scheduler connect
>   them.
> - **Firestore:** Residents, calls, transcripts, cases, organizations and the notification outbox
>   live in Firestore. Before the phone rings, a Firestore transaction reserves the call's worst-case
>   AI cost against a monthly budget. Browsers have no direct access: every read goes through the API.
> - **Firebase:** Firebase Authentication signs in staff and family (Google, email link, password).
>   Firebase Hosting serves the staff and family web app, a React PWA.

### 短い版（約 120 語）

> Hachi phones older people who live alone for a daily AI check-in. They need only a telephone. It
> listens to what they say and how they say it, compared with their own baseline, and gives care
> staff one prioritised queue. In an emergency it alerts staff and family during the call.
> **Gemini** Live API holds the voice conversation and raises emergencies by tool call; Gemini Flash
> reviews each call with structured output. **Cloud Run** hosts five services: telephony, the voice
> gateway, the analyzer, the notifier and the API. **Firestore** stores residents, calls, cases and
> the notification outbox, and guards the monthly AI budget in a transaction. **Firebase**
> Authentication and Hosting serve the staff and family web app.

書いていないこと：Firebase Cloud Messaging（実装はあるが本番で未設定）、BigQuery（未マージ）。設定やマージが
済んだら足す。

## 2. デプロイ済みのリンク

URL は <https://hachicall.web.app>。トップはサインイン画面で、職員は `/staff`、家族は `/family`。

### 審査員のログイン（未整備・要決定）

今のままでは、審査員が自分の Google アカウントで職員側にサインインすると、**空の新しい組織**の持ち主に
なるだけで、デモの患者は何も見えない。家族側も、家族のメールアドレスが登録された患者がいなければ空になる。
案：

1. 審査員専用のメール＋パスワードのアカウントを作る：
   `node infra/create-test-users.mjs hachicall-nao <職員用メール> <家族用メール> credentials-judge.json`
2. 職員用アカウントを架空の 3 社に入れる：
   `npm run demo:companies -- --project hachicall-nao --viewer-email <職員用メール> --apply`
   （[DEMO_COMPANIES.md](DEMO_COMPANIES.md)。架空の患者だけで電話番号は空なので、押しても電話はかからない）
3. 架空の患者 1 人の家族メールに家族用アカウントを登録する。
4. 2 つのアカウントでサインインし、職員の待ち行列・ケース画面・家族ダッシュボードが見えるか確かめる。
5. 提出フォーム（と README）にアカウントを書く。パスワードは本番の実データにつながらないアカウントにだけ
   使い、決勝のあとで無効にする。

確かめること：`demo:companies` のスクリプトは admin 権限を付ける。審査員を本物のテスト患者がいる組織に
入れない（「Call now」で本物の電話がかかる）。

### 決勝の日まで止めないためのチェック

- [ ] 決勝の前日から、本番へのデプロイを止める（または main を凍結する）。
- [ ] 最後のデプロイのあとで、`.cursor/rules/deploy-target.mdc` の確認をする（旧サイトの 301 と、新しい
      `assets/index-*.js`）。
- [ ] Cloud Run 5 サービスが Ready。最小インスタンスは telephony・voice gateway・notifier が 1、API と
      analyzer が 0（API は最初のアクセスでコールドスタートする。当日は事前に一度開いておく）。
- [ ] Cloud Scheduler の `hachi-dispatch`（毎日の電話）は今 **PAUSED**。ライブで電話を見せるなら、当日だけ
      動かすか「Call now」を使う。
- [ ] 月の AI 予算の上限に近づいていない（90% で定例の電話が止まる。[COST_CONTROL.md](COST_CONTROL.md)）。
- [ ] Twilio はトライアルで、確認済みの番号にしか電話できない。会場で鳴らす電話の番号を事前に確認済みに
      しておく。
- [ ] 請求先アカウントとクレジットが決勝の日まで切れない。
- [ ] ライブデモが動かなかったときは動画に切り替える（動画をローカルにも保存しておく）。

## 3. GitHub リポジトリ

<https://github.com/japan-gse-builders/hachi>（公開。旧名 `nao-playground` からのリダイレクトあり）。

- [ ] 開いている PR（[#45](https://github.com/japan-gse-builders/hachi/pull/45)、
      [#46](https://github.com/japan-gse-builders/hachi/pull/46)）を、提出までに入れるか決める。
- [ ] README の冒頭に、本番の URL、動画の URL、審査員のアカウントを足す（値が揃ってから。下書きは下記）。
- [ ] 秘密情報が入っていないか最後に見る（`credentials*.json` と `.env.*` は `.gitignore` 済み）。
- [ ] 審査期間中はリポジトリを非公開にしない、名前を変えない。

README に足す下書き：

```md
**Try it:** [hachicall.web.app](https://hachicall.web.app) · **Demo video:** <URL> ·
Judges can sign in as staff with `<email>` / `<password>` and as family with `<email>` / `<password>`.
All people shown are fictional, and no real calls are placed from the demo companies.
```

## 4. 動画（3〜4 分）

台本は [DEMO_SCRIPT.md](DEMO_SCRIPT.md)（約 2 分 51 秒）、アニメーション版のピッチ動画は約 2 分 52 秒。
**どちらも 3 分に届かない**。4 分を超えると減点がありうるので、**3 分 30 秒前後**を目標にする。

要項は「動く機能をはっきり見せる」こと。今の画面収録はローカルプレビュー（メモリ上の API）なので、
足す 40 秒前後は本番で動いている証拠に使う。候補：

1. **本物の電話を 1 本（推奨、20〜30 秒）**。テスト患者に「Call now」でかけ、Hachi が名乗って話す様子を、
   電話の音声と画面を並べて撮る。電話のあとで、同じ通話のケースや要約が本番の画面に出るところまで見せる。
   電話番号はぼかす。
2. **職員の操作を 1 つ（10〜15 秒）**。毎日の電話の時刻を変える、架空の会社を切り替える、など。
3. **緊急の場面を本物にする**。台本の第 6 節は完成イメージのまま。合成の緊急デモ患者を作るか、テスト
   患者の通話を使う（DEMO_SCRIPT.md の「あとで決めること」）。

改修が落ち着くまで待たずにできること：

- [ ] 第 2 節（問題）・第 8 節（仕組み）・第 9 節（評価）は画面に依存しないので、ナレーションと絵を先に
      仕上げる。
- [ ] ナレーションの声を決める（Hachi の声と別の声）。
- [ ] 足す場面の台本を書き、語数を 1 分あたり 130 語で計算し直す。
- [ ] 公開先を決める（YouTube の限定公開など。審査期間中ずっと見られること）。

改修が終わってから：

- [ ] 本番に最新の画面を出してから、本番で撮り直す（DEMO_SCRIPT.md の「収録前のチェックリスト」）。
- [ ] 最終の長さが 3:00〜4:00 に収まっているか確かめる。

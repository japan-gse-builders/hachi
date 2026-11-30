# Final submission

Google Cloud AI Builder Cup 2026 の最終提出物 4 点の下書きと、残りの作業。

| 提出物 | 状態 | 値 |
|---|---|---|
| 動画（3〜4 分） | 台本を約 3 分 28 秒に延ばした。撮影はこれから | （YouTube などの URL） |
| デプロイ済みのリンク | 稼働中。審査員の職員アカウントは用意済み、家族アカウントはデモ組織待ち | <https://hachicall.web.app> |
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

### 審査員のログイン

審査員が自分の Google アカウントで職員側にサインインすると、**空の新しい組織**の持ち主になるだけで、
患者は何も見えない。そこで審査員用のアカウントを本番（`hachicall-nao`）に用意した。

**デモ用のアカウント（2026-11-30）**：職員 3 人と家族 3 人。デモ組織 Japan GSE Care Center
（`org-gse-corporation`）の患者が見える。提出フォームにはこの 6 つを書く。

| | メール | 見えるもの |
|---|---|---|
| 職員 | `staff1@hachicall.example`〜`staff3@hachicall.example` | Japan GSE Care Center の member。待ち行列・ケース画面・Patients（10 人）が見える |
| 家族 | `family1@hachicall.example` | Helen Foster、Edith Carter の家族画面 |
| 家族 | `family2@hachicall.example` | David Mori、Walter Hughes の家族画面 |
| 家族 | `family3@hachicall.example` | Grace Yamashita、Margaret Ellis の家族画面 |

- パスワードはアカウントごとに別で、Nao の手元の `credentials-demo-accounts.json`（gitignore 済み）にある。
  **提出フォームにだけ書き、README には書かない**。公開リポジトリに書くと、誰でもサインインしてパスワードを
  変え、審査員を締め出せる（アカウントページでパスワードを変えられる）。
- 作り方・締め出されたときの復旧：`node infra/set-demo-accounts.mjs hachicall-nao org-gse-corporation credentials-demo-accounts.json`。
  もう一度実行すると、全員のパスワードがファイルのものに戻る。職員は member として足す（すでに owner や
  admin の人は下げない）。
- 患者は 10 人：
  - 架空の会社の患者 5 人（Helen Foster、David Mori、Grace Yamashita、Peter Collins、Rose Takeda。
    Harbor の架空の患者を `demo-gse-patient-1`〜`5` として写した）。
  - 録音付きの架空の患者 3 人（Edith Carter、Walter Hughes、Margaret Ellis。`seed:demo` で 15 回ずつの合成
    通話を本番の分析に通した）。
  - 実機テストの George Bennett と Peter Sugimoto。
  - 架空の 8 人には、担当職員（staff1〜3）、家族のアカウント、肖像、気分の共有の同意を付けた。Edith の
    肖像は動画に合わせて `grandmother-3`。
- 古いテスト利用者 9 人（とそのケース・通知・録音）と、使っていなかった組織 Yume carehome は削除した。
  Peter Sugimoto の実機テストでできた Immediate action のケースは「テスト通話で、本当の緊急ではない」として
  閉じた。
- デモ組織なので、電話がかかるのは登録したテスト用の電話だけで、毎日の電話はかけず、電話番号は伏せて
  表示する。職員画面の上部に出ていたデモ組織の帯は
  [#52](https://github.com/japan-gse-builders/hachi/pull/52) で消した。
- `.example` のドメインはメールを受け取れないので、「Reset my password」や「Email me a sign-in link」を
  押されても何も起きない。

**以前のアカウント（2026-11-29）**：次の 2 つもそのまま使える。

| | メール | 状態 |
|---|---|---|
| 職員 | `judge@hachicall.example` | 架空の 3 社（[DEMO_COMPANIES.md](DEMO_COMPANIES.md)）と Japan GSE Care Center の member |
| 家族 | `judge-family@hachicall.example` | Edith Carter の家族画面 |

- パスワードは、作った人の手元の `credentials-judges.json`（gitignore 済み）にある。
- 作り方：`node infra/create-test-users.mjs hachicall-nao judge@hachicall.example judge-family@hachicall.example credentials-judges.json`
  のあと、`npm run demo:companies -- --project hachicall-nao --viewer-email judge@hachicall.example --apply`。
  同じコマンドをもう一度実行すると、パスワードだけが作り直される（締め出されたときの復旧方法）。
- スクリプトは審査員を **admin** にするが、3 社とも **member に下げた**。admin は Team ページから任意の
  宛先に招待メール（Firebase のサインインリンク）を送れるため。member でも、待ち行列・ケース・Patients は
  すべて見える。担当でない患者は編集できない。
- 3 社は未検証の組織のままにしてある。審査員が患者を追加しても、Hachi は電話もメッセージも送らない。
  画面の上部に「Hachi has not verified … yet」の帯が出るが、これは正しい表示。

**家族画面と組織の検証**：家族画面は、検証済みの組織の患者しか出さない（よその組織が勝手に家族のメールを
登録できないようにするため）。架空の 3 社は未検証なので、家族のアカウントには出ない。家族のアカウントが
見るのはデモ組織（[ADR 0005](adr/0005-demo-organizations.md)）の患者で、各患者の Family access に
メールを足してある。家族の連絡先（通知の宛先）ではないので、誰にも通知は行かない。架空の 3 社のどれかを
検証する案は採らない（審査員が本物の番号で患者を追加して「Call now」を押すと、本当に電話がかかる）。

- [x] デモ利用者を作り直して通話を今日の日付にした（2026-11-30、`seed:demo`。45 回の通話すべてを分析し、
      Edith と Walter に R3 のケースができた）。
- [ ] 録音付きの 3 人の最後の通話は 11/30。日がたつと家族画面の「Today's call」が空になり、14 日の表も
      古くなるので、審査の直前にもう一度作り直す。`seed:demo --reset` は担当・Family access・肖像・同意も
      消すので、作り直したあとで付け直す。
- [x] 家族のサインインを提出フォーム用の表（上）と README に足した。

決勝のあとで、ここに書いたアカウントをすべて無効にする。

### 決勝の日まで止めないためのチェック

- [ ] 決勝の前日から、本番へのデプロイを止める（または main を凍結する）。
- [ ] 最後のデプロイのあとで、`.cursor/rules/deploy-target.mdc` の確認をする（旧サイトの 301 と、新しい
      `assets/index-*.js`）。
- [ ] Cloud Run 5 サービスが Ready。最小インスタンスは telephony・voice gateway・notifier が 1、API と
      analyzer が 0（API は最初のアクセスでコールドスタートする。当日は事前に一度開いておく）。
- [ ] Cloud Scheduler の `hachi-dispatch`（毎日の電話）は今 **PAUSED**。ライブで電話を見せるなら、当日だけ
      動かすか「Call now」を使う。
- [ ] 月の AI 予算の上限に近づいていない（90% で定例の電話が止まる。[COST_CONTROL.md](COST_CONTROL.md)）。
- [x] Twilio は有料の契約（トライアルではない）で、確認済みでない番号にもかけられる。日本と米国への発信は
      国別の許可で有効（2026-11-29 に確認）。会場で鳴らす電話（Kohei Tokorodani、Shuta Suzuki の日本の携帯、
      Shuta Suzuki の米国の携帯）は 3 つとも有効な番号だった。番号はこのリポジトリに書かない。
- [ ] 米国の携帯には SMS の通知が届かない（SMS は +81 だけ）。電話と通話中の三者通話は届く。
- [x] 2026-11-29 18:30 ごろ、main の `f098f0b`（#45・#46・#48・#49 を含む）を本番に出した。analyzer は
      `deploy-analyzer.sh`（録音の削除権限のため、#46 の手順どおり先に）、残り 4 つは `deploy-code.sh`、
      Web は GitHub の自動デプロイ。旧サイトの 301 も確認済み。
- [x] 同時に Japan GSE Care Center（`org-gse-corporation`）をデモ組織にし、上の 3 つの電話をテスト用の
      電話として登録した。同意は Kohei Tokorodani が 11/29 10:50、Shuta Suzuki が 11/29 11:00（日本と米国の
      両方）。一覧は Nao の手元の `credentials-demo-destinations.json`（gitignore 済み）。職員画面の上部に
      デモ組織の表示が出て、電話番号がすべて伏せられていることを確認した。この組織で電話の対象だった本物の
      利用者 2 人は、番号が一覧にないので電話がかからない。
- [x] 11/29 19:07 に Nao の携帯もテスト用の電話に加えた（全部で 4 つ）。
- [x] テスト用の電話への「Call now」を実機で確かめた（11/29 19:11、Peter Sugimoto → Nao の携帯）。5 秒で
      呼び出し、10 秒で Hachi が話し始め、189 秒で終了。Gemini Live のセッションは 1 回で切断なし。ステレオの
      録音が Cloud Storage に保存され、通話の 1 分後に analyzer が職員向けと家族向けの要約を作った（17 秒）。
      確認画面と Patients のカードで、電話番号は伏せられていた。
- [ ] 緊急時の呼び出し（三者通話）を実機で 1 回確かめる（#48 で未確認の項目）。
- [ ] #46 の録音の保存期間：Hosting と API の更新から 15 分以上たってから、必要なら **Team → Organization**
      で期間を設定する（最初は未設定）。
- [ ] 請求先アカウントとクレジットが決勝の日まで切れない。
- [ ] ライブデモが動かなかったときは動画に切り替える（動画をローカルにも保存しておく）。

## 3. GitHub リポジトリ

<https://github.com/japan-gse-builders/hachi>（公開。旧名 `nao-playground` からのリダイレクトあり）。

- [ ] 開いている PR（[#45](https://github.com/japan-gse-builders/hachi/pull/45)、
      [#46](https://github.com/japan-gse-builders/hachi/pull/46)）を、提出までに入れるか決める。
- [x] README の冒頭に、本番の URL と審査員向けの案内を足した（パスワードは書かない）。
- [ ] 動画を公開したら、README の「Try it」の行に動画の URL を足す。
- [ ] 秘密情報が入っていないか最後に見る（`credentials*.json` と `.env.*` は `.gitignore` 済み）。
- [ ] 審査期間中はリポジトリを非公開にしない、名前を変えない。

## 4. 動画（3〜4 分）

台本は [DEMO_SCRIPT.md](DEMO_SCRIPT.md)。もとは約 2 分 51 秒で 3 分に届かなかったので、第 8 節「本物の
電話（本番）」（約 38 秒）を足して**約 3 分 28 秒**にした。アニメーション版のピッチ動画（約 2 分 52 秒）は
そのままでは短すぎるので、提出には使わない。

第 8 節を足した理由：要項は「動く機能をはっきり見せる」こと。第 3〜7 節は架空の Edith で撮るので、本番で
今かけた電話が、Hachi との会話から待ち行列のケースになるまでを見せる場面にした。

まだ決まっていないこと：

- 緊急の場面（第 6 節）は完成イメージのまま。合成の緊急デモ患者を作るか、テスト患者の通話を使う
  （DEMO_SCRIPT.md の「あとで決めること」）。

改修が落ち着くまで待たずにできること：

- [ ] 第 2 節（問題）・第 9 節（仕組み）・第 10 節（評価）は画面に依存しないので、ナレーションと絵を先に
      仕上げる。
- [ ] ナレーションの声を決める（Hachi の声と別の声）。
- [ ] 第 8 節で電話を受けるのは Kohei Tokorodani か Shuta Suzuki。どちらにするか決め、その人の初回承認を
      Hachi に記録する。
- [ ] 公開先を決める（YouTube の限定公開など。審査期間中ずっと見られること）。

改修が終わってから：

- [ ] 本番に最新の画面を出してから、本番で撮り直す（DEMO_SCRIPT.md の「収録前のチェックリスト」）。
- [ ] 最終の長さが 3:00〜4:00 に収まっているか確かめる。

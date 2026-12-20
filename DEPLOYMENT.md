# kaito-Twitter デプロイ手順

表記・UI・機能・デザインはそのままで、**Render / Vercel / Google Apps Script (GAS)** の3環境にデプロイできます。

---

## 1. Render にデプロイ
リポジトリに `render.yaml` を同梱済みです。

1. GitHub にリポジトリを push
2. Render で **New + → Blueprint** を選択し、リポジトリを指定（または **Web Service** を新規作成）
3. 手動作成する場合の設定:
   - **Runtime**: `Node`
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
   - **Environment Variables**: `NODE_ENV=production`, `NODE_VERSION=22`

---

## 2. Vercel にデプロイ
リポジトリに `vercel.json` と `api/index.ts` を同梱済みです。

1. GitHub にリポジトリを push
2. Vercel で **Add New → Project** からリポジトリをインポート
3. 設定は `vercel.json` から自動認識されます（Build: `npx vite build` / Output: `dist` / API: `/api/index.ts`）
4. **Deploy** をクリック

---

## 3. Google Apps Script (GAS) にデプロイ
UI・表記・デザイン・機能は100%同一のまま、単一HTML (`gas/index.html`) と GAS バックエンド (`gas/Code.gs`) で動作します。

1. 最新ソースを更新した場合は `npm run build:gas` を実行して `gas/index.html` を再生成
2. [Google Apps Script](https://script.google.com/) で新しいプロジェクトを作成
3. プロジェクト設定で **「appsscript.json」マニフェスト ファイルをエディタで表示する** を有効化
4. 以下の3ファイルをそのままコピー＆ペースト（または `clasp` で push）:
   - `gas/Code.gs` → `コード.gs`（または `Code.gs`）
   - `gas/index.html` → 新規 HTML ファイル `index`（名前は `index`、拡張子なし）
   - `gas/appsscript.json` → `appsscript.json`
5. 右上の **デプロイ → 新しいデプロイ → ウェブアプリ**
   - **次のユーザーとして実行**: 自分
   - **アクセスできるユーザー**: 全員（または任意の範囲）
6. **デプロイ** → 承認して発行された URL を開く

※ GAS ではサーバー側バイナリ中継ができないため、動画ストリームはブラウザから直接 HTTPS 再生し、大容量動画以外の画像・メディア保存は `UrlFetchApp` 経由の base64 ダウンロードで動作します。

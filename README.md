# 我的像素衣櫥 Pixel Closet

拍下衣服，自動變成像素素材收進衣櫥。用 Google 登入，每個人都有自己的衣櫥和穿搭日曆，AI 會幫衣服分類、取名。

Snap your clothes into pixel-art sprites. Sign in with Google for your own closet and outfit calendar, and AI sorts and names each item for you.

<p align="center"><img src="public/logo.svg" width="128" alt="Pixel Closet logo"></p>

## 功能

- **Google 帳號登入**（Firebase Authentication），每個帳號只能讀寫自己的資料（Firestore 安全規則）。
- **衣櫥**：像素風格背包格子，依類型篩選；點衣服可以改名、換類型、重新調整像素圖、刪除。
- **新增衣服**：拍照或選照片，在瀏覽器裡轉成像素圖（自動去背、壓色塊、加外框，可用滑桿微調）。
  - 「拍照自動辨識」：由後端呼叫 **Gemini 免費 API**，判斷類型、照素材命名風格取名，並框出衣服位置。
  - 「我自己選類型」：先選類型再上傳。
- **內建 32 件像素素材**，空衣櫥時可以一鍵收進來。
- **穿搭日曆**：每天點選穿了哪些衣服、寫備註；每月統計記錄天數和最常穿的衣服。
- **設定（齒輪）**：字體大小、介面主題色、文字／框線顏色，跟著帳號同步。

## 技術架構

| 部分 | 用什麼 |
|---|---|
| 前端 | Vite + 原生 JavaScript（`index.html`、`src/`） |
| 登入 | Firebase Authentication（Google） |
| 資料庫 | Cloud Firestore：`users/{uid}`、`users/{uid}/items`、`users/{uid}/photos`、`users/{uid}/months` |
| 後端 | Vercel Serverless Function `api/classify.js`（驗證 Firebase 登入 → 呼叫 Gemini） |
| CI/CD | GitHub Actions 跑測試與建置；Vercel 連 GitHub，推到 `main` 自動部署正式站、PR 自動產生預覽網址 |

圖片都以小型 data URL 存在 Firestore 文件裡（像素圖約 5–15 KB、原始照片壓到 230 KB 以內），所以**不需要** Firebase Storage，免費的 Spark 方案就能用。

```
├─ index.html            # 登入畫面 + 衣櫥 / 日曆畫面
├─ src/
│  ├─ main.js            # 介面與功能
│  ├─ cloud.js           # Firebase 登入與 Firestore
│  └─ style.css
├─ shared/catalog.js     # 類型清單、AI 提示詞、內建素材（前後端共用）
├─ api/classify.js       # Vercel 後端：Gemini 辨識
├─ public/               # 像素素材、字型、圖示
├─ firestore.rules       # 每個人只能存取自己的資料
├─ tests/                # Vitest
└─ .github/workflows/ci.yml
```

---

## 部署步驟

### 1. 建立 Firebase 專案

1. 到 [Firebase 主控台](https://console.firebase.google.com/) →「新增專案」，名稱例如 `pixel-closet`（Google Analytics 可以關掉）。
2. **Authentication** →「開始使用」→「登入方式」→ 啟用 **Google**，選一個支援電子郵件後儲存。
3. **Firestore Database** →「建立資料庫」→ 位置選 `asia-east1`（台灣）→ 以**正式版模式**建立。
4. Firestore →「規則」分頁，把 [`firestore.rules`](firestore.rules) 的內容整段貼上 →「發布」。
5. 專案設定（齒輪）→「一般」→ 下方「你的應用程式」按 `</>` 新增網頁應用程式 → 會看到一段 `firebaseConfig`，把這幾個值記下來：
   `apiKey`、`authDomain`、`projectId`、`appId`、`messagingSenderId`

### 2. 拿 Gemini 免費 API 金鑰（AI 辨識用）

到 [Google AI Studio](https://aistudio.google.com/apikey) →「Create API key」。
沒有設定這把金鑰也能用，只是上傳時要自己選類型、自己取名。

### 3. 用 Vercel 部署（連 GitHub 自動 CI/CD）

1. 到 [Vercel](https://vercel.com/new) 用 GitHub 登入 →「Import」這個 repo（`Pixel-Closet`）。
2. Framework 會自動偵測成 **Vite**，不用改。
3. 展開 **Environment Variables**，加入：

   | 名稱 | 值 |
   |---|---|
   | `VITE_FIREBASE_API_KEY` | firebaseConfig 的 apiKey |
   | `VITE_FIREBASE_AUTH_DOMAIN` | authDomain（例如 `pixel-closet.firebaseapp.com`） |
   | `VITE_FIREBASE_PROJECT_ID` | projectId |
   | `VITE_FIREBASE_APP_ID` | appId |
   | `VITE_FIREBASE_MESSAGING_SENDER_ID` | messagingSenderId |
   | `GEMINI_API_KEY` | 第 2 步拿到的金鑰（**不要**加 `VITE_` 前綴，它只在後端用） |
   | `GEMINI_MODEL` | （選填）指定模型；不填會先用有免費額度的 `gemini-3.1-flash-lite` |

4. 按 **Deploy**。完成後會拿到網址，例如 `https://pixel-closet.vercel.app`。
5. 回到 Firebase → **Authentication** →「設定」→「授權網域」→ 新增你的 Vercel 網域（例如 `pixel-closet.vercel.app`）。
   沒加的話，按 Google 登入會出現「網域未授權」。

之後每次 push 到 `main`，Vercel 就會自動重新部署；開 Pull Request 會自動產生預覽網址，GitHub Actions 也會跑測試和建置。
> 預覽網址（`pixel-closet-git-xxx.vercel.app`）若也要能登入，要一樣加進 Firebase 的授權網域。

---

## 本機開發

```bash
npm install
cp .env.example .env.local   # 填入 Firebase 的值
npm run dev                  # http://localhost:5173
npm test                     # 單元測試
```

- 沒填 Firebase 設定時，網站會用 **本機預覽模式** 開啟（不用登入，資料只存在瀏覽器），方便先看介面。
- `npm run dev` 不會啟動 `/api`；要在本機測 AI 辨識，請用 [Vercel CLI](https://vercel.com/docs/cli)：`npx vercel dev`。
- `localhost` 預設已在 Firebase 授權網域裡，可以直接測 Google 登入。

## 免費額度提醒

- **Firebase Spark（免費）**：Firestore 每天 5 萬次讀取、2 萬次寫入、1 GiB 儲存，個人和朋友使用綽綽有餘。
- **Gemini API**：預設用 `gemini-3.1-flash-lite`，在免費方案內不收費，但有每分鐘／每天的次數上限，用完時網站會提示改成自己選類型。免費方案送出的內容（衣服照片）可能會被 Google 拿去改善產品，介意的話可以不設定金鑰。額度會變動，請以 [Google 官方說明](https://ai.google.dev/gemini-api/docs/pricing) 為準。
- 三個服務的免費方案都**不用綁信用卡**；超過額度時是暫停服務，不會自動扣款。
- **Vercel Hobby（免費）**：個人非商業使用。

## 授權

- 程式碼：MIT
- 字型：[俐方體 11 號 Cubic 11](https://github.com/ACh-K/Cubic-11)，依其授權（SIL Open Font License 1.1）隨附於 `public/fonts/`。
- `public/sprites/` 的 32 件像素衣服素材屬於專案擁有者，未經同意請勿另作他用。

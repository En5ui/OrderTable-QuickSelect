# OrderTable-QuickSelect（inline 快速選位 Tampermonkey 助手）

專為 **inline 線上訂位系統**（`https://inline.app/booking/*`）打造的 Tampermonkey（篡改猴）前端輔助工具。  
它會在頁面既有的 **「⚡ 一鍵填表 (Alt+Q)」** 按鈕**正上方**自動掛載 **「⚡ 快速選位 (Alt+S)」** 操作列，並透過**單次手動點擊**以貼近人類的操作節奏依序完成：

1. 選取**大人／小孩用餐人數**（支援原生 `<select>` 與自訂下拉選單）。
2. 展開日曆並選取**用餐日期**，支援兩種模式：
   - **複選指定日期（依優先順序）**：可加入多個目標日期（如 `2027-02-06`, `2027-02-07`），前項客滿或當日無可訂時段時自動跳下一個日期，並可選勾「全滿時自動改選第一個有空位的日期」。
   - **只要有位置的日期都可以**：自動從目前日曆月份起掃描第一個可預訂且有空位時段的日期（支援自動跨月）。
3. 依偏好順序選取**用餐桌型**（例如優先「板前(吧台)座位」，若顯示無空位或不可選則自動備援切換「一般座位」）。
4. 選取**用餐時段**（支援指定時段／餐期如 `中午`、`12:00`，未指定或指定時段已滿時預設自動選取第一個可訂時段，並自動跳過灰字加線／刪除線／已滿時段）。
5. **溫和長間隔空位提醒（`🔔 長間隔提醒`）**：可設定每 **2 / 3 / 5 / 10 / 15 分鐘**（強制 ≥ 2 分鐘並額外加上 **0–35% 隨機延遲**）溫和重整檢查空位，**找到空位後立即播放提醒音效＋桌面通知＋閃爍分頁標題並自動停止監測**，交由您手動完成訂位。

> **合規與安全底線**
> - **絕不做高頻刷單**：快速選位為單次手動觸發；長間隔提醒強制最低 2 分鐘以上並加上隨機抖動（無 `setInterval` 高頻輪詢）與單次上限保護。
> - **絕不繞過驗證或自動付款**：一旦偵測到 reCAPTCHA / Cloudflare Turnstile / hCaptcha、HTTP 429 限流、簡訊 OTP 驗證碼或信用卡／付訂金欄位，立即中止所有動作並通知交由使用者手動接手。
> - **純本機儲存**：所有偏好條件僅透過 `GM_getValue` / `GM_setValue` 存於本機瀏覽器，不外傳任何資料。

---

## 快速安裝（Tampermonkey）

1. 先於 Chrome / Edge / Firefox 安裝 [Tampermonkey](https://www.tampermonkey.net/) 擴充功能。
2. 點擊下方 Raw 腳本連結即可一鍵安裝與自動更新：  
   👉 **[安裝 `src/userscript.user.js`](https://raw.githubusercontent.com/En5ui/OrderTable-QuickSelect/main/src/userscript.user.js)**
3. 開啟任一 `https://inline.app/booking/*` 餐廳訂位頁，於右下角「⚡ 一鍵填表 (Alt+Q)」正上方即可看到 **「⚡ 快速選位 (Alt+S)」** 與 **「⚙️」** 設定鈕。

---

## 專案目錄結構

```text
OrderTable-QuickSelect/
├── package.json                 # 建置、型別檢查與單元測試指令
├── tsconfig.json                # 嚴格模式 TypeScript 設定
├── vitest.config.ts             # Vitest + jsdom DOM 互動測試設定
├── scripts/
│   └── build.mjs                # esbuild 打包腳本（注入 ==UserScript== 標頭）
├── src/
│   ├── types.ts                 # 設定、選擇器與執行結果型別定義
│   ├── config.ts                # GM 儲存讀寫、預設偏好、集中化 INLINE_SELECTORS 與日期解析
│   ├── humanActions.ts          # 貼近人類操作機制（humanClick / humanType / humanSelect / DOM 等待 / 合規守衛）
│   ├── inlineSelectors.ts       # inline 人數、跨月日曆、桌型優先／備援選取核心流程
│   ├── ui.ts                    # 掛載於「一鍵填表 (Alt+Q)」正上方的浮動按鈕列、Toast 與設定 Modal
│   ├── index.ts                 # 主入口點、MutationObserver 安全掛載與 DevTools 除錯介面
│   └── userscript.user.js       # 建置產出、可直接安裝於 Tampermonkey 的完整腳本
├── tests/
│   └── quickSelect.test.ts      # 事件鏈、跨月翻頁、桌型備援、SPA 延遲掛載與合規阻斷測試
└── docs/
    ├── SELECTOR_TUNING.md       # inline DOM 選擇器與日期／桌型比對微調指南
    └── DEBUG_GUIDE.md           # Chrome DevTools Console 測試與除錯指引
```

---

## 貼近人類操作互動機制（`src/humanActions.ts`）

- **平滑捲動與可視化定位（`humanClick`）**：點擊前先呼叫 `scrollIntoView({ behavior: 'smooth', block: 'center' })` 捲動元素至畫面中央並加上短暫藍色外框提示，接著依序觸發完整瀏覽器事件鏈 `pointerover → mouseover → pointerdown → mousedown → focus → pointerup → mouseup → click`，讓 React / Vue 元件穩定響應。
- **自然逐字輸入節奏（`humanType`）**：先 `focus`，逐字派發 `keydown` → 原生 setter 更新值與 `InputEvent` → `keyup`（每字隨機間隔 `45–105ms`），最後派發 `change` 與 `blur`，確保即時表單驗證正確解除按鈕鎖定。
- **穩健原生下拉選單（`humanSelect`）**：透過 `HTMLSelectElement.prototype.value` setter 設值後派發 `input`、`change` 與 `blur` 事件，同步更新框架狀態。
- **動態 DOM 等待與自然步驟間隔（`waitForVisibleElement`、`waitForDomSettled`、`waitNaturalPause`）**：透過 `MutationObserver` 等待目標元件可見與頁面渲染穩定，避免瞬間連點未載入完成的 DOM。

---

## 與「一鍵填表 (Alt+Q)」的相容與定位方式

腳本會依序偵測頁面既有的「一鍵填表」元件：

1. **Tampermonkey 版 `OrderTable-QuickFill`**（`#ordertable-tm-root`）：直接插入至 `#ordertable-tm-root` 內、「⚡ 一鍵填表 (Alt+Q)」操作列的正上方，開啟設定面板時彼此不遮擋。
2. **Chrome 擴充功能版 `OrderTable-QuickFill`**（`#ordertable-quickfill-fab`）或其他含「一鍵填表／Alt+Q」文字的按鈕：自動透過 `getBoundingClientRect()` 與 `ResizeObserver` 精準對齊在該按鈕正上方 `8px`。
3. **單獨使用或 SPA 延遲出現**：先於右下角安全掛載，並以 `MutationObserver` 監聽，當「一鍵填表 (Alt+Q)」出現時自動搬移對齊且保證絕不重複插入多顆按鈕。

---

## 本機開發與建置

```bash
# 安裝開發相依套件
npm install

# TypeScript 型別檢查
npm run typecheck

# 建置產出可直接安裝的 src/userscript.user.js
npm run build

# 監聽模式（修改 src/*.ts 時自動重建 src/userscript.user.js）
npm run build:watch

# 執行 Vitest + jsdom 單元與 DOM 整合測試
npm test
```

---

## 進階文件

- [inline 選擇器與日期／桌型比對微調指南](docs/SELECTOR_TUNING.md)
- [Chrome DevTools Console 測試與除錯指引](docs/DEBUG_GUIDE.md)

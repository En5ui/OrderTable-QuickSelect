# inline 訂位頁選擇器（Selector）與日期／桌型比對微調指南

inline（`https://inline.app/booking/*`）為 SPA 前端應用，不同餐廳分店或版本更新時可能微調 DOM 屬性。本專案將所有 DOM 選擇器集中在 [`src/config.ts`](../src/config.ts) 的 `INLINE_SELECTORS`，改版時只需調整該設定檔並重新執行 `npm run build` 即可更新 `src/userscript.user.js`。

---

## 1. 如何快速檢查 inline 實際 DOM 結構

1. 在 Chrome 開啟目標餐廳的 `https://inline.app/booking/...` 頁面。
2. 按 `F12` 開啟 DevTools，點選左上角 **元素檢查器（Inspect，`Ctrl+Shift+C`）**，依序點選：
   - 大人人數下拉選單（常見為 `#adult-picker` 或 `[data-cy="adult-picker"]`）
   - 小孩人數下拉選單（常見為 `#kid-picker` 或 `[data-cy="kid-picker"]`）
   - 日期觸發器與展開後的日曆（常見為 `#date-picker`、`[data-cy="bt-calendar"]`、`[data-cy="bt-cal-day"]`、`data-date="YYYY-MM-DD"`）
   - 桌型／座位區選擇按鈕或 `<select>`（例如「板前(吧台)座位」、「一般座位」）
3. 優先記錄穩定屬性（順序由穩到弱）：
   1. `data-cy` / `data-testid` / `data-date`
   2. 語意化 `id` / `name` / `aria-label` / `role`
   3. 固定語意 class（避開像 `sc-1a2b3c` 這類動態雜湊 CSS-in-JS class）

---

## 2. 調整 `INLINE_SELECTORS` 各區塊說明

開啟 [`src/config.ts`](../src/config.ts) 內的 `INLINE_SELECTORS`：

### (A) 掛載錨點（`quickFillAnchors`）
```ts
quickFillAnchors: {
  tmRootId: 'ordertable-tm-root',
  chromeFabId: 'ordertable-quickfill-fab',
  buttonTextKeywords: ['一鍵填表', 'Alt+Q'],
}
```
- 若你的「一鍵填表」按鈕改了 ID 或文字，只要將新 ID 或文字片段加入 `buttonTextKeywords`，腳本就會自動掛載於其正上方。

### (B) 大人／小孩人數（`adultSelectors`、`kidSelectors`）
- **原生 `<select>`**：會透過 `humanSelect()` 比對 `option.value === "2"` 或選項文字（如 `2位大人`、`2 Adults`、`0位小孩`），設值後自動派發 `input`、`change`、`blur`。
- **自訂下拉元件（非 `<select>`）**：若餐廳改用客製化 Button + Popover，請把觸發按鈕的選擇器加到 `adultSelectors` / `kidSelectors` 前方；點擊後腳本會以 `MutationObserver` 等待 `[role="option"]` / `[role="menuitem"]` / `[role="listbox"] li` 出現再執行 `humanClick()`。

### (C) 日曆與跨月切換（`datePickerTriggers`、`calendar*`）
- **日曆展開**：若頁面預設已展開日曆，`getCalendarContainer()` 會直接定位而不會多點觸發器。
- **目前月份判斷（`calendarMonthHeaders`）**：支援 `2027年2月`、`2027 / 02`、`2027-02`、`February 2027`、`2月`。若餐廳使用其他標題格式，可在 `src/inlineSelectors.ts` 的 `parseCalendarMonthHeader()` 補上對應正則表達式。
- **翻月箭頭（`calendarNextMonthButtons` / `calendarPrevMonthButtons`）**：跨月時腳本會依序點擊箭頭並呼叫 `waitForDomSettled()` 等待新月份渲染完成，最多翻頁 `maxMonthSteps` 次（預設 `12` 次）防無窮迴圈。
- **日期儲存格比對（`calendarDayCells`）**：比對順序為：
  1. 精準比對 `[data-date="YYYY-MM-DD"]`（最可靠）。
  2. 比對儲存格的 `aria-label` / `title` / 顯示文字是否符合 `2月6日`、`2/6`、`2027-02-06`。
  3. 確認月份標題已切到目標月份後，比對非 `outside-month` 且文字為目標日號（例如 `6`）的可用儲存格。

### (D) 桌型偏好與備援規則（`seatingOptionSelectors`、`unavailableKeywords`）
- 比對前會自動正規化全半形括號與空白（例如 `板前（吧台）座位` 與 `板前(吧台)座位` 視為完全相符）。
- 只要候選元素（或其所屬卡片容器）符合以下任一條件，就視為**不可選**並自動跳往下一順位備援桌型：
  - 元素有 `disabled` 或 `aria-disabled="true"`
  - `class` 含有 `disabled` / `is-disabled` / `sold-out` / `unavailable`
  - 文字包含 `unavailableKeywords`（預設含：`已滿`、`客滿`、`額滿`、`無空位`、`無法預訂`、`候補`、`公休`、`full`、`sold out`、`waitlist` 等）
- 若特定餐廳用「已訂滿」或「預約額滿」等其他字詞，直接加進 `unavailableKeywords` 即可。

---

## 3. 修改後重新建置

```bash
npm run typecheck
npm test
npm run build
```

建置完成後，[`src/userscript.user.js`](../src/userscript.user.js) 會同步更新；若透過 GitHub Raw URL 安裝於 Tampermonkey，推送到 `main` 後在 Tampermonkey 點「檢查更新」即可套用。

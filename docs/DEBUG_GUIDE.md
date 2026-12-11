# Chrome DevTools Console 測試與除錯指引

腳本掛載後會在 `window.__INLINE_QUICK_SELECT__` 暴露唯讀檢查與手動測試工具，方便你在實際 `https://inline.app/booking/*` 頁面的 Chrome DevTools Console 中逐項驗證元素定位與事件觸發是否生效。

---

## 1. 檢查腳本掛載與「一鍵填表 (Alt+Q)」錨點狀態

打開 Chrome DevTools（`F12`）→ 切換到 **Console** 分頁，貼上執行：

```js
// 1) 確認腳本已載入與目前儲存的偏好設定
console.log('Version:', window.__INLINE_QUICK_SELECT__.version);
console.table(window.__INLINE_QUICK_SELECT__.getSettings());

// 2) 檢查是否成功定位到「一鍵填表 (Alt+Q)」上方
console.log('Anchor:', window.__INLINE_QUICK_SELECT__.findAnchor());
// 預期輸出：
// - 若同時安裝 Tampermonkey QuickFill：{ mode: "tm_root", anchorElement: div#ordertable-tm-root }
// - 若安裝 Chrome Extension QuickFill：{ mode: "floating_anchor", anchorElement: button#ordertable-quickfill-fab }
// - 若未安裝任何填表工具：{ mode: "standalone", anchorElement: null }

// 3) 確認畫面上絕沒有重複插入多顆快速選位按鈕（預期結果必為 1）
console.log('Button count:', document.querySelectorAll('#ot-quickselect-bar').length);
```

---

## 2. 驗證 inline 頁面元素選取是否命中

```js
const inspected = window.__INLINE_QUICK_SELECT__.inspectElements();
console.log('大人控制項:', inspected.adultControl);
console.log('小孩控制項:', inspected.kidControl);
console.log('日期觸發器:', inspected.dateTrigger);
console.log('日曆目前是否可見:', inspected.calendarVisible);
console.table(
  inspected.seatingCandidates.map((c) => ({
    text: c.text,
    available: c.available,
    tag: c.element.tagName,
  }))
);
console.table(
  inspected.timeSlotCandidates.map((c) => ({
    time: c.time,
    text: c.text,
    available: c.available,
    reason: c.reason || 'ok',
    tag: c.element.tagName,
  }))
);
```

若其中任一項為 `null`，請用 Elements 面板檢查該元件的實際 `id` / `data-cy` / `aria-label`，並對照 [SELECTOR_TUNING.md](SELECTOR_TUNING.md) 補充到 `INLINE_SELECTORS`。

---

## 3. 驗證事件觸發是否被 React / Vue 框架正確接收

### (A) 驗證原生 `<select>` 的 `input` + `change` 同步
在 Console 掛一個暫時監聽器，再呼叫 `humanSelect` 確認框架確實收到事件並更新畫面：

```js
const adultSelect = window.__INLINE_QUICK_SELECT__.inspectElements().adultControl;
if (adultSelect instanceof HTMLSelectElement) {
  adultSelect.addEventListener('input', () => console.log('[Event] input fired, value =', adultSelect.value), { once: true });
  adultSelect.addEventListener('change', () => console.log('[Event] change fired, value =', adultSelect.value), { once: true });

  await window.__INLINE_QUICK_SELECT__.humanActions.humanSelect(
    adultSelect,
    (opt) => opt.value === '2' || (opt.textContent || '').includes('2')
  );
}
```

### (B) 驗證 `humanClick` 的平滑捲動、藍色外框與完整事件鏈
```js
const trigger = window.__INLINE_QUICK_SELECT__.inspectElements().dateTrigger;
if (trigger) {
  ['pointerover', 'mouseover', 'pointerdown', 'mousedown', 'focus', 'pointerup', 'mouseup', 'click'].forEach((ev) => {
    trigger.addEventListener(ev, () => console.log('[humanClick]', ev), { once: true });
  });
  await window.__INLINE_QUICK_SELECT__.humanActions.humanClick(trigger);
}
```
觀察重點：
1. 頁面是否平滑捲動至該按鈕並閃現藍色外框。
2. Console 是否依序印出 8 個事件。
3. inline 的日曆面板是否隨即順利展開。

### (C) 驗證合規安全守衛（CAPTCHA / OTP / 付款偵測）
```js
console.log('Safety check:', window.__INLINE_QUICK_SELECT__.detectSafetyBlocker());
// 正常訂位選位頁應輸出：{ blocked: false }
// 若頁面已出現 Turnstile / reCAPTCHA / OTP / 信用卡輸入框，應輸出：{ blocked: true, category: '...', reason: '...' }
```

---

## 4. 單次手動試跑並檢視每一步詳細報告

```js
const result = await window.__INLINE_QUICK_SELECT__.runQuickSelect();
console.log('Headline:', result.headline);
console.table(result.steps);
```

---

## 5. 常見排錯清單

| 現象 | 可能原因與排查方式 |
| --- | --- |
| 頁面看不到「⚡ 快速選位」按鈕 | 確認網址是否符合 `https://inline.app/booking/*`，以及 Tampermonkey 腳本已啟用；若在分店介紹頁而非 `/booking/` 路徑則不會啟動。 |
| 按鈕顯示在右下角而非「一鍵填表」正上方 | 在 Console 執行 `window.__INLINE_QUICK_SELECT__.findAnchor()`，確認「一鍵填表」按鈕文字或容器 ID 是否與 `quickFillAnchors` 一致。 |
| 選了人數但時段沒更新 | 確認該元素是原生 `<select>` 還是客製化下拉；若是客製化下拉，將其觸發器與選項選擇器加入 `adultSelectors`。 |
| 找不到跨月目標日期 | 確認設定中的日期格式為 `YYYY-MM-DD`（例：`2027-02-06`），並檢查 `calendarMonthHeaders` 與 `calendarNextMonthButtons` 是否命中當頁日曆。 |
| 桌型沒選到或誤判已滿 | 執行 `inspectElements().seatingCandidates` 檢查抓到的文字是否包含 `unavailableKeywords` 或全半形字差異。 |
| 按下後顯示「🛑 偵測到驗證／付款」 | 代表頁面存在人機驗證、簡訊驗證碼或付款表單，此為合規安全設計，請直接由您手動完成驗證或付款。 |

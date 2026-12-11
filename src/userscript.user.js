// ==UserScript==
// @name         OrderTable inline 快速選位助手 (QuickSelect)
// @namespace    https://github.com/En5ui/OrderTable-QuickSelect
// @version      1.1.0
// @description  在 inline 線上訂位頁面的「一鍵填表 (Alt+Q)」正上方新增單次手動觸發「⚡ 快速選位」按鈕，以貼近人類操作節奏依序選取大人／小孩人數、目標日期（支援跨月切換）與優先／備援桌型。絕不自動輪詢刷單或繞過任何驗證。
// @author       En5ui
// @match        https://inline.app/booking/*
// @match        https://*.inline.app/booking/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @updateURL    https://raw.githubusercontent.com/En5ui/OrderTable-QuickSelect/main/src/userscript.user.js
// @downloadURL  https://raw.githubusercontent.com/En5ui/OrderTable-QuickSelect/main/src/userscript.user.js
// @run-at       document-idle
// ==/UserScript==

"use strict";
(() => {
  // src/config.ts
  var STORAGE_KEY = "ordertable_inline_quickselect_settings_v1";
  var UI_ROOT_ATTR = "data-ot-quickselect-ui";
  var DEFAULT_SETTINGS = {
    adults: 2,
    kids: 0,
    targetDate: "2027-02-06",
    seatingPreferences: ["板前(吧台)座位", "一般座位"],
    preferredTimes: [],
    autoSelectFirstAvailableTime: true,
    humanPace: true,
    highlightTarget: true,
    maxMonthSteps: 12
  };
  var INLINE_SELECTORS = {
    quickFillAnchors: {
      tmRootId: "ordertable-tm-root",
      chromeFabId: "ordertable-quickfill-fab",
      buttonTextKeywords: ["一鍵填表", "Alt+Q"]
    },
    adultSelectors: [
      "#adult-picker",
      'select[data-cy*="adult" i]',
      'select[name*="adult" i]',
      'select[id*="adult" i]',
      'select[aria-label*="大人"]',
      'select[aria-label*="人數"]',
      'select[aria-label*="adult" i]',
      '[data-cy*="adult-picker" i]',
      '[data-testid*="adult" i]',
      'button[aria-label*="大人"]',
      'button[aria-label*="人數"]'
    ],
    kidSelectors: [
      "#kid-picker",
      "#child-picker",
      'select[data-cy*="kid" i]',
      'select[data-cy*="child" i]',
      'select[name*="kid" i]',
      'select[name*="child" i]',
      'select[id*="kid" i]',
      'select[id*="child" i]',
      'select[aria-label*="小孩"]',
      'select[aria-label*="兒童"]',
      'select[aria-label*="kid" i]',
      'select[aria-label*="child" i]',
      '[data-cy*="kid-picker" i]',
      '[data-cy*="child-picker" i]',
      'button[aria-label*="小孩"]',
      'button[aria-label*="兒童"]'
    ],
    datePickerTriggers: [
      "#date-picker",
      '[data-cy="date-picker"]',
      '[data-testid*="date-picker" i]',
      'button[aria-label*="日期"]',
      'button[aria-label*="date" i]',
      'input[aria-label*="日期"]',
      '[class*="date-picker" i] button',
      '[class*="datePicker" i]'
    ],
    calendarContainers: [
      '[data-cy="bt-calendar"]',
      '[data-cy*="calendar" i]',
      '[data-testid*="calendar" i]',
      '[role="dialog"][aria-label*="日曆"]',
      '[role="grid"]',
      ".react-datepicker",
      '[class*="calendar" i]'
    ],
    calendarMonthHeaders: [
      '[data-cy="bt-cal-month"]',
      '[data-cy*="month" i]',
      '[class*="calendar" i] [class*="month" i]',
      '[class*="calendar" i] [class*="header" i]',
      ".react-datepicker__current-month",
      '[role="heading"]',
      "caption"
    ],
    calendarNextMonthButtons: [
      '[data-cy="bt-cal-next"]',
      '[data-cy*="next-month" i]',
      'button[aria-label*="下個月"]',
      'button[aria-label*="下一個月"]',
      'button[aria-label*="next month" i]',
      'button[aria-label*="Next" i]',
      ".react-datepicker__navigation--next",
      '[class*="calendar" i] button[class*="next" i]'
    ],
    calendarPrevMonthButtons: [
      '[data-cy="bt-cal-prev"]',
      '[data-cy*="prev-month" i]',
      'button[aria-label*="上個月"]',
      'button[aria-label*="上一個月"]',
      'button[aria-label*="previous month" i]',
      'button[aria-label*="Prev" i]',
      ".react-datepicker__navigation--previous",
      '[class*="calendar" i] button[class*="prev" i]'
    ],
    calendarDayCells: [
      '[data-cy="bt-cal-day"]',
      "[data-date]",
      '[role="gridcell"] button',
      '[role="gridcell"]',
      ".react-datepicker__day",
      '[class*="calendar" i] button',
      '[class*="calendar" i] [class*="day" i]'
    ],
    seatingOptionSelectors: [
      '[data-cy*="seat" i] button',
      '[data-cy*="table" i] button',
      '[data-cy*="zone" i] button',
      '[data-cy*="area" i] button',
      '[data-testid*="seat" i]',
      '[data-testid*="table-type" i]',
      'select[name*="seat" i]',
      'select[id*="seat" i]',
      'select[name*="table" i]',
      'select[aria-label*="桌型"]',
      'select[aria-label*="座位"]',
      'button[role="radio"]',
      '[role="radio"]',
      '[role="tab"]',
      'label[class*="seat" i]',
      'label[class*="table" i]',
      "button",
      "label"
    ],
    timeSlotSelectors: [
      '[data-cy="book-now-time-slot-box"]',
      '[data-cy*="time-slot" i]',
      'button[data-cy*="time" i]',
      '[data-testid*="time-slot" i]',
      "button.time-slot",
      ".time-slot",
      '[class*="time-slot" i]',
      '[class*="timeSlot" i]',
      '[role="button"]',
      '[role="radio"]',
      "button",
      "label",
      "a"
    ],
    unavailableKeywords: [
      "已滿",
      "客滿",
      "額滿",
      "無空位",
      "無法預訂",
      "不可預訂",
      "暫無座位",
      "售罄",
      "候補",
      "公休",
      "休息",
      "full",
      "sold out",
      "unavailable",
      "waitlist"
    ]
  };
  function clampInt(value, min, max, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(min, Math.min(max, Math.round(num)));
  }
  function normalizeStringList(raw, fallback = []) {
    if (Array.isArray(raw)) {
      const cleaned = raw.map((item) => String(item).trim()).filter(Boolean);
      return cleaned.length > 0 ? cleaned : [...fallback];
    }
    if (typeof raw === "string") {
      const cleaned = raw.split(/[\n,，、]+/).map((item) => item.trim()).filter(Boolean);
      return cleaned.length > 0 ? cleaned : [...fallback];
    }
    return [...fallback];
  }
  function normalizeSettings(raw) {
    const source = raw ?? {};
    return {
      adults: clampInt(source.adults, 1, 20, DEFAULT_SETTINGS.adults),
      kids: clampInt(source.kids, 0, 20, DEFAULT_SETTINGS.kids),
      targetDate: typeof source.targetDate === "string" && source.targetDate.trim() ? source.targetDate.trim() : DEFAULT_SETTINGS.targetDate,
      seatingPreferences: normalizeStringList(
        source.seatingPreferences,
        DEFAULT_SETTINGS.seatingPreferences
      ),
      preferredTimes: normalizeStringList(source.preferredTimes, []),
      autoSelectFirstAvailableTime: typeof source.autoSelectFirstAvailableTime === "boolean" ? source.autoSelectFirstAvailableTime : DEFAULT_SETTINGS.autoSelectFirstAvailableTime,
      humanPace: typeof source.humanPace === "boolean" ? source.humanPace : DEFAULT_SETTINGS.humanPace,
      highlightTarget: typeof source.highlightTarget === "boolean" ? source.highlightTarget : DEFAULT_SETTINGS.highlightTarget,
      maxMonthSteps: clampInt(source.maxMonthSteps, 1, 24, DEFAULT_SETTINGS.maxMonthSteps)
    };
  }
  function loadSettings() {
    try {
      if (typeof GM_getValue === "function") {
        const saved = GM_getValue(STORAGE_KEY, null);
        if (saved && typeof saved === "object") {
          return normalizeSettings(saved);
        }
        if (typeof saved === "string" && saved.trim()) {
          return normalizeSettings(JSON.parse(saved));
        }
      }
    } catch {
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return normalizeSettings(JSON.parse(raw));
      }
    } catch {
    }
    return { ...DEFAULT_SETTINGS };
  }
  function saveSettings(partial) {
    const merged = normalizeSettings({ ...loadSettings(), ...partial });
    try {
      if (typeof GM_setValue === "function") {
        GM_setValue(STORAGE_KEY, merged);
      }
    } catch {
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch {
    }
    return merged;
  }
  function parseTargetDate(input) {
    const raw = (input || "").trim();
    if (!raw) return null;
    let year = null;
    let month = 0;
    let day = 0;
    const isoMatch = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    const zhFullMatch = raw.match(/^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?$/);
    const zhShortMatch = raw.match(/^(\d{1,2})\s*月\s*(\d{1,2})\s*日?$/);
    const slashShortMatch = raw.match(/^(\d{1,2})[-/.](\d{1,2})$/);
    if (isoMatch) {
      year = Number(isoMatch[1]);
      month = Number(isoMatch[2]);
      day = Number(isoMatch[3]);
    } else if (zhFullMatch) {
      year = Number(zhFullMatch[1]);
      month = Number(zhFullMatch[2]);
      day = Number(zhFullMatch[3]);
    } else if (zhShortMatch) {
      month = Number(zhShortMatch[1]);
      day = Number(zhShortMatch[2]);
    } else if (slashShortMatch) {
      month = Number(slashShortMatch[1]);
      day = Number(slashShortMatch[2]);
    } else {
      return null;
    }
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const mm = String(month).padStart(2, "0");
    const dd = String(day).padStart(2, "0");
    const isoDate = year ? `${year}-${mm}-${dd}` : null;
    const labelPatterns = [
      `${month}月${day}日`,
      `${mm}月${dd}日`,
      `${month}/${day}`,
      `${mm}/${dd}`,
      ...isoDate ? [isoDate, `${year}/${month}/${day}`, `${year}年${month}月${day}日`] : []
    ];
    return {
      raw,
      year,
      month,
      day,
      isoDate,
      labelPatterns
    };
  }

  // src/humanActions.ts
  function randomBetween(minMs, maxMs) {
    const low = Math.min(minMs, maxMs);
    const high = Math.max(minMs, maxMs);
    return Math.floor(low + Math.random() * (high - low + 1));
  }
  function sleep(ms) {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }
  async function waitNaturalPause(minMs = 220, maxMs = 420, humanPace = true) {
    if (!humanPace) {
      await sleep(30);
      return;
    }
    await sleep(randomBetween(minMs, maxMs));
  }
  function isOurUiElement(el) {
    if (!el) return false;
    return Boolean(el.closest(`[${UI_ROOT_ATTR}]`));
  }
  function isElementVisible(el) {
    if (!el || !(el instanceof HTMLElement)) return false;
    if (!el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0" || style.pointerEvents === "none") {
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      const isJsdom = /jsdom/i.test(window.navigator?.userAgent || "");
      if (isJsdom) {
        return !el.hidden && style.display !== "none" && style.visibility !== "hidden";
      }
      return false;
    }
    return true;
  }
  function isElementDisabled(el) {
    if (!el) return true;
    if (el instanceof HTMLButtonElement || el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement || el instanceof HTMLOptionElement) {
      if (el.disabled) return true;
    }
    if (el.getAttribute("aria-disabled") === "true") return true;
    if (el.hasAttribute("disabled")) return true;
    const cls = (el.getAttribute("class") || "").toLowerCase();
    if (/\b(disabled|is-disabled|sold-out|unavailable|inactive)\b/.test(cls)) {
      return true;
    }
    return false;
  }
  function highlightElement(el, durationMs = 650) {
    const prevOutline = el.style.outline;
    const prevOutlineOffset = el.style.outlineOffset;
    const prevBoxShadow = el.style.boxShadow;
    const prevTransition = el.style.transition;
    el.style.transition = prevTransition ? `${prevTransition}, outline 0.12s ease, box-shadow 0.12s ease` : "outline 0.12s ease, box-shadow 0.12s ease";
    el.style.outline = "3px solid #2563eb";
    el.style.outlineOffset = "2px";
    el.style.boxShadow = "0 0 0 6px rgba(37, 99, 235, 0.24)";
    let restored = false;
    const restore = () => {
      if (restored) return;
      restored = true;
      el.style.outline = prevOutline;
      el.style.outlineOffset = prevOutlineOffset;
      el.style.boxShadow = prevBoxShadow;
      el.style.transition = prevTransition;
    };
    window.setTimeout(restore, durationMs);
    return restore;
  }
  function safeScrollIntoView(el) {
    if (typeof el.scrollIntoView === "function") {
      try {
        el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      } catch {
        el.scrollIntoView();
      }
    }
  }
  function createPointerOrMouseEvent(type, x, y) {
    const baseInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: type.includes("down") ? 1 : 0
    };
    if (type.startsWith("pointer") && typeof window.PointerEvent === "function") {
      return new window.PointerEvent(type, {
        ...baseInit,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true
      });
    }
    return new MouseEvent(type, baseInit);
  }
  async function humanClick(el, options = {}) {
    const { humanPace = true, highlightTarget = true, highlightMs = 700 } = options;
    safeScrollIntoView(el);
    if (highlightTarget) {
      highlightElement(el, highlightMs);
    }
    await waitNaturalPause(110, 210, humanPace);
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    el.dispatchEvent(createPointerOrMouseEvent("pointerover", centerX, centerY));
    el.dispatchEvent(createPointerOrMouseEvent("mouseover", centerX, centerY));
    await waitNaturalPause(25, 65, humanPace);
    el.dispatchEvent(createPointerOrMouseEvent("pointerdown", centerX, centerY));
    el.dispatchEvent(createPointerOrMouseEvent("mousedown", centerX, centerY));
    if (typeof el.focus === "function") {
      el.focus({ preventScroll: true });
    }
    await waitNaturalPause(30, 75, humanPace);
    el.dispatchEvent(createPointerOrMouseEvent("pointerup", centerX, centerY));
    el.dispatchEvent(createPointerOrMouseEvent("mouseup", centerX, centerY));
    el.dispatchEvent(createPointerOrMouseEvent("click", centerX, centerY));
  }
  var nativeInputSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value"
  )?.set;
  var nativeTextareaSetter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    "value"
  )?.set;
  var nativeSelectSetter = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    "value"
  )?.set;
  function setElementValueNative(el, nextValue) {
    if (el instanceof HTMLTextAreaElement && nativeTextareaSetter) {
      nativeTextareaSetter.call(el, nextValue);
    } else if (el instanceof HTMLInputElement && nativeInputSetter) {
      nativeInputSetter.call(el, nextValue);
    } else {
      el.value = nextValue;
    }
  }
  async function humanType(el, value, options = {}) {
    const {
      humanPace = true,
      highlightTarget = true,
      highlightMs = 800,
      clearFirst = true
    } = options;
    safeScrollIntoView(el);
    if (highlightTarget) {
      highlightElement(el, highlightMs);
    }
    el.focus({ preventScroll: true });
    await waitNaturalPause(60, 120, humanPace);
    if (clearFirst && el.value) {
      setElementValueNative(el, "");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      await waitNaturalPause(35, 70, humanPace);
    }
    let current = el.value;
    for (const ch of value) {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: ch, bubbles: true, cancelable: true }));
      current += ch;
      setElementValueNative(el, current);
      if (typeof window.InputEvent === "function") {
        el.dispatchEvent(
          new InputEvent("input", {
            data: ch,
            inputType: "insertText",
            bubbles: true,
            cancelable: false
          })
        );
      } else {
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
      el.dispatchEvent(new KeyboardEvent("keyup", { key: ch, bubbles: true }));
      if (humanPace) {
        await sleep(randomBetween(45, 105));
      }
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }
  async function humanSelect(selectEl, matcher, options = {}) {
    const { humanPace = true, highlightTarget = true, highlightMs = 700 } = options;
    const targetOption = Array.from(selectEl.options).find(
      (opt) => !opt.disabled && matcher(opt)
    );
    if (!targetOption) {
      return { selected: false };
    }
    safeScrollIntoView(selectEl);
    if (highlightTarget) {
      highlightElement(selectEl, highlightMs);
    }
    selectEl.focus({ preventScroll: true });
    await waitNaturalPause(90, 180, humanPace);
    if (selectEl.value !== targetOption.value) {
      if (nativeSelectSetter) {
        nativeSelectSetter.call(selectEl, targetOption.value);
      } else {
        selectEl.value = targetOption.value;
      }
      selectEl.dispatchEvent(new Event("input", { bubbles: true }));
      selectEl.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await waitNaturalPause(40, 90, humanPace);
    selectEl.dispatchEvent(new Event("blur", { bubbles: true }));
    return {
      selected: true,
      label: (targetOption.textContent || "").trim(),
      value: targetOption.value
    };
  }
  function waitForVisibleElement(finder, timeoutMs = 2500, root = document.body) {
    const immediate = finder();
    if (immediate && isElementVisible(immediate)) {
      return Promise.resolve(immediate);
    }
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        window.clearTimeout(timer);
        resolve(result);
      };
      const observer = new MutationObserver(() => {
        const found = finder();
        if (found && isElementVisible(found)) {
          finish(found);
        }
      });
      const timer = window.setTimeout(() => {
        const lastTry = finder();
        finish(lastTry && isElementVisible(lastTry) ? lastTry : null);
      }, timeoutMs);
      observer.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "style", "aria-hidden", "hidden", "disabled"]
      });
    });
  }
  function waitForDomSettled(quietMs = 260, maxWaitMs = 1500, root = document.body) {
    return new Promise((resolve) => {
      let settled = false;
      let quietTimer = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        if (quietTimer !== null) window.clearTimeout(quietTimer);
        window.clearTimeout(maxTimer);
        resolve();
      };
      const resetQuiet = () => {
        if (quietTimer !== null) window.clearTimeout(quietTimer);
        quietTimer = window.setTimeout(finish, quietMs);
      };
      const observer = new MutationObserver(() => {
        resetQuiet();
      });
      const maxTimer = window.setTimeout(finish, maxWaitMs);
      observer.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true
      });
      resetQuiet();
    });
  }
  var CAPTCHA_SELECTORS = [
    'iframe[src*="recaptcha"]',
    'iframe[src*="hcaptcha"]',
    'iframe[src*="challenges.cloudflare.com"]',
    ".g-recaptcha",
    ".cf-turnstile",
    "[data-sitekey]"
  ];
  var OTP_KEYWORDS = ["簡訊驗證", "驗證碼", "otp", "sms verification", "verification code"];
  var PAYMENT_KEYWORDS = ["信用卡", "卡號", "訂金", "預付", "刷卡", "tappay", "cvv", "credit card"];
  function detectSafetyBlocker(doc = document) {
    for (const sel of CAPTCHA_SELECTORS) {
      const el = doc.querySelector(sel);
      if (el && !isOurUiElement(el) && isElementVisible(el)) {
        return {
          blocked: true,
          category: "captcha",
          reason: "偵測到人機驗證（reCAPTCHA / Turnstile / hCaptcha），已停止並交由手動確認",
          element: el
        };
      }
    }
    const visibleInputs = Array.from(doc.querySelectorAll("input")).filter(
      (input) => !isOurUiElement(input) && isElementVisible(input)
    );
    for (const input of visibleInputs) {
      const hint = [
        input.name,
        input.id,
        input.placeholder,
        input.getAttribute("aria-label") || "",
        input.autocomplete
      ].join(" ").toLowerCase();
      if (hint.includes("one-time-code") || OTP_KEYWORDS.some((kw) => hint.includes(kw))) {
        return {
          blocked: true,
          category: "otp",
          reason: "偵測到簡訊驗證碼（OTP）欄位，已停止並交由手動輸入",
          element: input
        };
      }
      if (hint.includes("cc-number") || hint.includes("cardnumber") || PAYMENT_KEYWORDS.some((kw) => hint.includes(kw))) {
        return {
          blocked: true,
          category: "payment",
          reason: "偵測到信用卡／付訂金步驟，已停止並交由手動確認",
          element: input
        };
      }
    }
    return { blocked: false };
  }

  // src/inlineSelectors.ts
  var ENGLISH_MONTHS = {
    january: 1,
    jan: 1,
    february: 2,
    feb: 2,
    march: 3,
    mar: 3,
    april: 4,
    apr: 4,
    may: 5,
    june: 6,
    jun: 6,
    july: 7,
    jul: 7,
    august: 8,
    aug: 8,
    september: 9,
    sep: 9,
    sept: 9,
    october: 10,
    oct: 10,
    november: 11,
    nov: 11,
    december: 12,
    dec: 12
  };
  function normalizeMatchText(text) {
    return (text || "").replace(/（/g, "(").replace(/）/g, ")").replace(/\s+/g, "").toLowerCase();
  }
  function queryFirstVisible(selectors, root = document) {
    for (const selector of selectors) {
      let nodes;
      try {
        nodes = root.querySelectorAll(selector);
      } catch {
        continue;
      }
      for (const node of Array.from(nodes)) {
        if (!isOurUiElement(node) && isElementVisible(node)) {
          return node;
        }
      }
    }
    return null;
  }
  function queryAllVisible(selectors, root = document) {
    const seen = /* @__PURE__ */ new Set();
    const results = [];
    for (const selector of selectors) {
      let nodes;
      try {
        nodes = root.querySelectorAll(selector);
      } catch {
        continue;
      }
      for (const node of Array.from(nodes)) {
        if (isOurUiElement(node) || !isElementVisible(node)) continue;
        if (!seen.has(node)) {
          seen.add(node);
          results.push(node);
        }
      }
    }
    return results;
  }
  function findPartyControl(kind, selectors = INLINE_SELECTORS) {
    const list = kind === "adult" ? selectors.adultSelectors : selectors.kidSelectors;
    const direct = queryFirstVisible(list);
    if (direct) return direct;
    const keywords = kind === "adult" ? ["大人", "成人", "adult"] : ["小孩", "兒童", "kid", "child"];
    const selects = Array.from(document.querySelectorAll("select")).filter(
      (el) => !isOurUiElement(el) && isElementVisible(el)
    );
    for (const sel of selects) {
      const optionText = Array.from(sel.options).slice(0, 4).map((o) => o.textContent || "").join(" ").toLowerCase();
      const containerText = (sel.closest("div, label, section")?.textContent || "").slice(0, 80).toLowerCase();
      const combined = `${optionText} ${containerText}`;
      if (keywords.some((kw) => combined.includes(kw))) {
        return sel;
      }
    }
    return null;
  }
  function matchCountOptionText(text, value, count, kind) {
    const normVal = (value || "").trim();
    if (normVal === String(count)) return true;
    const trimmed = (text || "").replace(/\s+/g, " ").trim();
    const lower = trimmed.toLowerCase();
    const unitRegex = kind === "adult" ? new RegExp(`^${count}\\s*(位|人)?\\s*(大人|成人|adults?)?$`, "i") : new RegExp(`^${count}\\s*(位|人)?\\s*(小孩|兒童|kids?|children)?$`, "i");
    if (unitRegex.test(trimmed)) return true;
    const numMatch = lower.match(/\d+/);
    if (!numMatch) return false;
    if (Number(numMatch[0]) !== count) return false;
    const unitKeywords = kind === "adult" ? ["大人", "成人", "位", "adult"] : ["小孩", "兒童", "位", "kid", "child"];
    return unitKeywords.some((kw) => lower.includes(kw));
  }
  async function selectPartyCount(kind, count, actionOpts, selectors = INLINE_SELECTORS) {
    const step = kind === "adult" ? "adults" : "kids";
    const labelZh = kind === "adult" ? "大人" : "小孩";
    const control = findPartyControl(kind, selectors);
    if (!control) {
      return {
        step,
        status: kind === "kid" && count === 0 ? "skipped" : "not_found",
        detail: kind === "kid" && count === 0 ? "頁面未顯示小孩人數欄位，已略過（目標 0 位）" : `找不到${labelZh}人數選擇器`
      };
    }
    if (control instanceof HTMLSelectElement) {
      const res = await humanSelect(
        control,
        (opt) => matchCountOptionText(opt.textContent || "", opt.value, count, kind),
        actionOpts
      );
      if (res.selected) {
        await waitForDomSettled(200, 900);
        return {
          step,
          status: "success",
          detail: `已選取${labelZh}人數：${res.label || count}`,
          matchedText: res.label || String(count)
        };
      }
      return {
        step,
        status: "not_found",
        detail: `${labelZh}下拉選單中找不到「${count}」對應選項`
      };
    }
    await humanClick(control, actionOpts);
    const optionEl = await waitForVisibleElement(() => {
      const candidates = Array.from(
        document.querySelectorAll('[role="option"], [role="menuitem"], [role="listbox"] li, [class*="option" i], [class*="menu" i] button')
      ).filter((el) => !isOurUiElement(el) && isElementVisible(el) && !isElementDisabled(el));
      return candidates.find(
        (el) => matchCountOptionText(el.textContent || "", el.getAttribute("data-value") || "", count, kind)
      ) ?? null;
    }, 2e3);
    if (!optionEl) {
      return {
        step,
        status: "not_found",
        detail: `已開啟${labelZh}選單，但找不到「${count}」選項`
      };
    }
    const matchedText = (optionEl.textContent || "").trim();
    await humanClick(optionEl, actionOpts);
    await waitForDomSettled(220, 1e3);
    return {
      step,
      status: "success",
      detail: `已選取${labelZh}人數：${matchedText || count}`,
      matchedText: matchedText || String(count)
    };
  }
  function parseCalendarMonthHeader(text) {
    const cleaned = (text || "").replace(/\s+/g, " ").trim();
    if (!cleaned) return null;
    const zhFull = cleaned.match(/(\d{4})\s*年\s*(\d{1,2})\s*月/);
    if (zhFull) {
      return { year: Number(zhFull[1]), month: Number(zhFull[2]) };
    }
    const numericFull = cleaned.match(/(\d{4})\s*[-/.]\s*(\d{1,2})/);
    if (numericFull) {
      return { year: Number(numericFull[1]), month: Number(numericFull[2]) };
    }
    const engMatch = cleaned.match(/([A-Za-z]+)\s+(\d{4})/);
    if (engMatch) {
      const month = ENGLISH_MONTHS[engMatch[1].toLowerCase()];
      if (month) {
        return { year: Number(engMatch[2]), month };
      }
    }
    const engYearFirst = cleaned.match(/(\d{4})\s+([A-Za-z]+)/);
    if (engYearFirst) {
      const month = ENGLISH_MONTHS[engYearFirst[2].toLowerCase()];
      if (month) {
        return { year: Number(engYearFirst[1]), month };
      }
    }
    const zhMonthOnly = cleaned.match(/(?:^|\s)(\d{1,2})\s*月/);
    if (zhMonthOnly) {
      const month = Number(zhMonthOnly[1]);
      if (month >= 1 && month <= 12) {
        return { year: null, month };
      }
    }
    return null;
  }
  function getCalendarContainer(selectors = INLINE_SELECTORS) {
    return queryFirstVisible(selectors.calendarContainers);
  }
  function getDisplayedCalendarMonth(calendarRoot, selectors = INLINE_SELECTORS) {
    const headers = queryAllVisible(selectors.calendarMonthHeaders, calendarRoot);
    for (const el of headers) {
      const raw = (el.textContent || "").trim();
      const parsed = parseCalendarMonthHeader(raw);
      if (parsed) {
        return { ...parsed, raw };
      }
    }
    return null;
  }
  function isUnavailableText(text, selectors = INLINE_SELECTORS) {
    const lower = (text || "").toLowerCase();
    return selectors.unavailableKeywords.some((kw) => lower.includes(kw.toLowerCase()));
  }
  function isOutsideMonthCell(el) {
    const cls = (el.getAttribute("class") || "").toLowerCase();
    return cls.includes("outside") || cls.includes("other-month") || cls.includes("prev-month") || cls.includes("next-month") || el.getAttribute("data-outside-month") === "true";
  }
  function escapeCssValue(value) {
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
      return CSS.escape(value);
    }
    return value.replace(/["\\]/g, "\\$&");
  }
  function findMatchingDayCell(target, calendarRoot, currentMonthMatches, selectors = INLINE_SELECTORS) {
    if (target.isoDate) {
      const exactDataDate = calendarRoot.querySelector(
        `[data-date="${escapeCssValue(target.isoDate)}"]`
      );
      if (exactDataDate && !isOurUiElement(exactDataDate) && isElementVisible(exactDataDate)) {
        const available = !isElementDisabled(exactDataDate) && !isUnavailableText(exactDataDate.textContent || "", selectors);
        return { element: exactDataDate, available };
      }
    }
    const cells = queryAllVisible(selectors.calendarDayCells, calendarRoot);
    const normPatterns = target.labelPatterns.map(normalizeMatchText);
    for (const cell of cells) {
      const dataDate = (cell.getAttribute("data-date") || "").trim();
      const aria = (cell.getAttribute("aria-label") || "").trim();
      const title = (cell.getAttribute("title") || "").trim();
      const text = (cell.textContent || "").replace(/\s+/g, " ").trim();
      const normCombined = normalizeMatchText(`${dataDate} ${aria} ${title} ${text}`);
      const exactLabelHit = normPatterns.some((p) => p && normCombined.includes(p));
      const exactSuffixHit = dataDate && !target.year && dataDate.endsWith(`-${String(target.month).padStart(2, "0")}-${String(target.day).padStart(2, "0")}`);
      const dayNumberHit = currentMonthMatches && !isOutsideMonthCell(cell) && new RegExp(`^0?${target.day}(?:日)?(?:\\s|$)`).test(text) && text.length <= 16;
      if (exactLabelHit || exactSuffixHit || dayNumberHit) {
        const available = !isElementDisabled(cell) && !isUnavailableText(`${aria} ${text}`, selectors);
        return { element: cell, available };
      }
    }
    return null;
  }
  function compareMonth(displayed, target) {
    if (displayed.year !== null && target.year !== null) {
      const diff = target.year * 12 + target.month - (displayed.year * 12 + displayed.month);
      return Math.sign(diff);
    }
    if (displayed.month === target.month) return 0;
    const forwardDist = (target.month - displayed.month + 12) % 12;
    return forwardDist <= 6 ? 1 : -1;
  }
  function findDateTrigger(selectors = INLINE_SELECTORS) {
    const direct = queryFirstVisible(selectors.datePickerTriggers);
    if (direct) return direct;
    const buttons = Array.from(document.querySelectorAll("button")).filter(
      (btn) => !isOurUiElement(btn) && isElementVisible(btn) && !isElementDisabled(btn)
    );
    return buttons.find((btn) => {
      const text = (btn.textContent || "").trim();
      return text.length <= 24 && /(\d{1,2}\s*月\s*\d{1,2}\s*日|選擇日期|用餐日期)/.test(text);
    }) ?? null;
  }
  async function selectTargetDate(settings, actionOpts, callbacks, selectors = INLINE_SELECTORS) {
    const parsed = parseTargetDate(settings.targetDate);
    if (!parsed) {
      return {
        step: "date",
        status: "not_found",
        detail: `日期格式無法解析：${settings.targetDate}（請使用 YYYY-MM-DD 或 2月6日）`
      };
    }
    let calendarRoot = getCalendarContainer(selectors);
    if (!calendarRoot) {
      const trigger = findDateTrigger(selectors);
      if (trigger) {
        callbacks.onStatus?.("⏳ 展開日曆中...");
        await humanClick(trigger, actionOpts);
        calendarRoot = await waitForVisibleElement(
          () => getCalendarContainer(selectors),
          2200
        );
        await waitNaturalPause(180, 320, actionOpts.humanPace);
      }
    }
    const searchRoot = calendarRoot ?? document;
    for (let stepIdx = 0; stepIdx <= settings.maxMonthSteps; stepIdx += 1) {
      const blocker = detectSafetyBlocker();
      if (blocker.blocked) {
        return {
          step: "date",
          status: "blocked",
          detail: blocker.reason || "偵測到驗證或付款步驟"
        };
      }
      const displayed = getDisplayedCalendarMonth(searchRoot, selectors);
      const monthDiff = displayed ? compareMonth(displayed, parsed) : 0;
      const currentMonthMatches = displayed ? monthDiff === 0 : true;
      const match = findMatchingDayCell(parsed, searchRoot, currentMonthMatches, selectors);
      if (match && (currentMonthMatches || parsed.isoDate)) {
        if (!match.available) {
          return {
            step: "date",
            status: "not_found",
            detail: `找到目標日期 ${parsed.raw}，但該日期目前不可選或已額滿`,
            matchedText: (match.element.textContent || "").trim()
          };
        }
        callbacks.onStatus?.(`⏳ 選取日期 ${parsed.month}/${parsed.day}...`);
        await humanClick(match.element, actionOpts);
        await waitForDomSettled(260, 1400);
        return {
          step: "date",
          status: "success",
          detail: `已選取用餐日期：${parsed.isoDate || `${parsed.month}月${parsed.day}日`}`,
          matchedText: parsed.isoDate || `${parsed.month}月${parsed.day}日`
        };
      }
      if (stepIdx === settings.maxMonthSteps) {
        break;
      }
      const goPrev = monthDiff < 0;
      const arrowSelectors = goPrev ? selectors.calendarPrevMonthButtons : selectors.calendarNextMonthButtons;
      const arrowBtn = queryFirstVisible(arrowSelectors, searchRoot) ?? queryFirstVisible(arrowSelectors, document);
      if (!arrowBtn || isElementDisabled(arrowBtn)) {
        break;
      }
      callbacks.onStatus?.(goPrev ? "⏳ 切換至上一個月..." : "⏳ 切換至下一個月...");
      await humanClick(arrowBtn, actionOpts);
      await waitForDomSettled(220, 1e3);
      await waitNaturalPause(180, 320, actionOpts.humanPace);
    }
    return {
      step: "date",
      status: "not_found",
      detail: `在目前日曆範圍內找不到可選日期「${parsed.raw}」`
    };
  }
  function collectSeatingCandidates(selectors = INLINE_SELECTORS) {
    const elements = queryAllVisible(selectors.seatingOptionSelectors);
    const candidates = [];
    for (const el of elements) {
      if (el instanceof HTMLSelectElement) {
        const text2 = Array.from(el.options).map((o) => o.textContent || "").join(" / ");
        candidates.push({
          text: text2,
          available: !isElementDisabled(el),
          element: el
        });
        continue;
      }
      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!text || text.length > 60) continue;
      const containerText = (el.closest('[role="radiogroup"] > div, li, label')?.textContent || text).replace(/\s+/g, " ").trim();
      const available = !isElementDisabled(el) && !isUnavailableText(text, selectors) && !(containerText.length <= 80 && isUnavailableText(containerText, selectors));
      candidates.push({
        text,
        available,
        element: el
      });
    }
    return candidates;
  }
  function seatingTextMatches(candidateText, targetPreference) {
    const normCandidate = normalizeMatchText(candidateText);
    const normPref = normalizeMatchText(targetPreference);
    if (!normCandidate || !normPref) return false;
    return normCandidate.includes(normPref) || normPref.includes(normCandidate);
  }
  async function selectPreferredSeating(settings, actionOpts, callbacks, selectors = INLINE_SELECTORS) {
    const prefs = settings.seatingPreferences.filter(Boolean);
    if (prefs.length === 0) {
      return {
        step: "seating",
        status: "skipped",
        detail: "未設定桌型偏好，已略過桌型選取"
      };
    }
    const candidates = collectSeatingCandidates(selectors);
    const skippedReasons = [];
    for (let i = 0; i < prefs.length; i += 1) {
      const pref = prefs[i];
      const isPrimary = i === 0;
      for (const c of candidates) {
        if (!(c.element instanceof HTMLSelectElement) || !c.available) continue;
        const matchedOpt = Array.from(c.element.options).find(
          (opt) => seatingTextMatches(opt.textContent || "", pref)
        );
        if (!matchedOpt) continue;
        const optText = (matchedOpt.textContent || "").trim();
        const optAvailable = !matchedOpt.disabled && !isUnavailableText(optText, selectors);
        if (!optAvailable) {
          skippedReasons.push(`${pref}（無空位/不可選）`);
          continue;
        }
        callbacks.onStatus?.(`⏳ 選取桌型：${pref}...`);
        const res = await humanSelect(c.element, (opt) => opt === matchedOpt, actionOpts);
        if (res.selected) {
          await waitForDomSettled(220, 1e3);
          return {
            step: "seating",
            status: isPrimary ? "success" : "fallback",
            detail: isPrimary ? `已選取優先桌型：${optText}` : `${skippedReasons.join("、")} → 已備援切換：${optText}`,
            matchedText: optText
          };
        }
      }
      const matchingNodes = candidates.filter(
        (c) => !(c.element instanceof HTMLSelectElement) && seatingTextMatches(c.text, pref)
      );
      if (matchingNodes.length === 0) {
        skippedReasons.push(`${pref}（未找到）`);
        continue;
      }
      const availableNode = matchingNodes.find((c) => c.available);
      if (!availableNode) {
        skippedReasons.push(`${pref}（無空位/不可選）`);
        continue;
      }
      callbacks.onStatus?.(`⏳ 選取桌型：${pref}...`);
      await humanClick(availableNode.element, actionOpts);
      await waitForDomSettled(240, 1100);
      return {
        step: "seating",
        status: isPrimary ? "success" : "fallback",
        detail: isPrimary ? `已選取優先桌型：${availableNode.text}` : `${skippedReasons.join("、")} → 已備援切換：${availableNode.text}`,
        matchedText: availableNode.text
      };
    }
    return {
      step: "seating",
      status: "not_found",
      detail: `所有偏好桌型皆無空位或未找到（${skippedReasons.join("、")}）`
    };
  }
  var MEAL_PERIOD_RANGES = [
    { keywords: ["中午", "午餐", "中餐", "lunch"], startMin: 11 * 60, endMin: 14 * 60 + 29 },
    { keywords: ["下午茶", "下午餐", "下午", "afternoon"], startMin: 14 * 60 + 30, endMin: 16 * 60 + 59 },
    { keywords: ["晚餐", "晚上", "晚間", "dinner"], startMin: 17 * 60, endMin: 23 * 60 + 59 },
    { keywords: ["早餐", "早上", "breakfast"], startMin: 6 * 60, endMin: 10 * 60 + 59 }
  ];
  function timeToMinutes(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
  }
  function normalizeTimeStr(raw) {
    const m = (raw || "").match(/\b(\d{1,2}):(\d{2})\b/);
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  }
  function isMutedGrayColor(colorStr) {
    const match = (colorStr || "").match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (!match) return false;
    const r = Number(match[1]);
    const g = Number(match[2]);
    const b = Number(match[3]);
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    const avg = (r + g + b) / 3;
    return spread <= 18 && avg >= 135;
  }
  function inspectTimeSlotAvailability(el, text, selectors) {
    if (isElementDisabled(el)) {
      return { available: false, reason: "disabled" };
    }
    const dataDisabled = el.getAttribute("data-disabled");
    const dataAvailable = el.getAttribute("data-available");
    const dataFull = el.getAttribute("data-full");
    if (dataDisabled === "true" || dataAvailable === "false" || dataFull === "true") {
      return { available: false, reason: "data-attribute-unavailable" };
    }
    const cls = (el.getAttribute("class") || "").toLowerCase();
    if (/\b(full|waitlist|booked|closed|cannot|strike|line-through|muted)\b/.test(cls)) {
      return { available: false, reason: "unavailable-class" };
    }
    const aria = (el.getAttribute("aria-label") || "").trim();
    const title = (el.getAttribute("title") || "").trim();
    if (isUnavailableText(`${text} ${aria} ${title}`, selectors)) {
      return { available: false, reason: "unavailable-keyword" };
    }
    if (el.querySelector("s, del")) {
      return { available: false, reason: "strikethrough-tag" };
    }
    const nodesToCheck = [el, ...Array.from(el.querySelectorAll("span, p, div, a, strong"))];
    for (const node of nodesToCheck) {
      const style = window.getComputedStyle(node);
      const deco = `${style.textDecorationLine || ""} ${style.textDecoration || ""}`.toLowerCase();
      if (deco.includes("line-through")) {
        return { available: false, reason: "line-through-style" };
      }
      if (style.cursor === "not-allowed") {
        return { available: false, reason: "cursor-not-allowed" };
      }
      const opacity = parseFloat(style.opacity || "1");
      if (Number.isFinite(opacity) && opacity < 0.7) {
        return { available: false, reason: "low-opacity" };
      }
      if (deco.includes("underline") && isMutedGrayColor(style.color)) {
        return { available: false, reason: "muted-underlined-slot" };
      }
    }
    return { available: true };
  }
  function collectTimeSlotCandidates(selectors = INLINE_SELECTORS) {
    const rawElements = queryAllVisible(selectors.timeSlotSelectors);
    const matched = [];
    for (const el of rawElements) {
      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!text || text.length > 32) continue;
      const allTimeMatches = text.match(/\b\d{1,2}:\d{2}\b/g);
      if (!allTimeMatches || allTimeMatches.length !== 1) continue;
      const normalizedTime = normalizeTimeStr(allTimeMatches[0]);
      if (!normalizedTime) continue;
      matched.push({ el, time: normalizedTime, text });
    }
    const deduped = matched.filter((item) => {
      const hasInteractiveAncestor = matched.some(
        (other) => other.el !== item.el && other.el.contains(item.el) && /^(BUTTON|A|LABEL)$/.test(other.el.tagName)
      );
      if (hasInteractiveAncestor) return false;
      const hasInteractiveDescendant = matched.some(
        (other) => other.el !== item.el && item.el.contains(other.el) && !/^(BUTTON|A|LABEL)$/.test(item.el.tagName)
      );
      return !hasInteractiveDescendant;
    });
    return deduped.map(({ el, time, text }) => {
      const status = inspectTimeSlotAvailability(el, text, selectors);
      return {
        time,
        text,
        available: status.available,
        reason: status.reason,
        element: el
      };
    });
  }
  function matchTimePreference(candidate, pref) {
    const normPrefTime = normalizeTimeStr(pref);
    if (normPrefTime) {
      return candidate.time === normPrefTime;
    }
    const lowerPref = pref.trim().toLowerCase();
    const mealRange = MEAL_PERIOD_RANGES.find(
      (r) => r.keywords.some((kw) => lowerPref.includes(kw))
    );
    if (mealRange) {
      const mins = timeToMinutes(candidate.time);
      return mins >= mealRange.startMin && mins <= mealRange.endMin;
    }
    return normalizeMatchText(candidate.text).includes(normalizeMatchText(pref));
  }
  async function selectPreferredTimeSlot(settings, actionOpts, callbacks, selectors = INLINE_SELECTORS) {
    const prefs = settings.preferredTimes.filter(Boolean);
    const allowAutoFirst = settings.autoSelectFirstAvailableTime;
    if (prefs.length === 0 && !allowAutoFirst) {
      return {
        step: "time",
        status: "skipped",
        detail: "未指定時段偏好且已關閉自動選時段，交由手動挑選"
      };
    }
    let candidates = collectTimeSlotCandidates(selectors);
    if (candidates.length === 0) {
      callbacks.onStatus?.("⏳ 等待用餐時段載入...");
      await waitForVisibleElement(
        () => collectTimeSlotCandidates(selectors)[0]?.element ?? null,
        settings.humanPace ? 1800 : 120
      );
      candidates = collectTimeSlotCandidates(selectors);
    }
    if (candidates.length === 0) {
      return {
        step: "time",
        status: prefs.length > 0 ? "not_found" : "skipped",
        detail: prefs.length > 0 ? `找不到指定時段（${prefs.join(" / ")}）` : "頁面目前未出現用餐時段選項，已略過"
      };
    }
    const availableSlots = candidates.filter((c) => c.available);
    if (availableSlots.length === 0) {
      return {
        step: "time",
        status: "not_found",
        detail: `已找到 ${candidates.length} 個時段，但皆已額滿或不可選（${candidates.map((c) => c.time).join("、")}）`
      };
    }
    for (let i = 0; i < prefs.length; i += 1) {
      const pref = prefs[i];
      const hit = availableSlots.find((c) => matchTimePreference(c, pref));
      if (hit) {
        callbacks.onStatus?.(`⏳ 選取用餐時段 ${hit.time}...`);
        await humanClick(hit.element, actionOpts);
        await waitForDomSettled(220, 1e3);
        return {
          step: "time",
          status: i === 0 ? "success" : "fallback",
          detail: i === 0 ? `已選取優先時段：${hit.time}` : `前序偏好時段不可選 → 已備援選取：${hit.time}`,
          matchedText: hit.time
        };
      }
    }
    if (allowAutoFirst) {
      const firstAvailable = availableSlots[0];
      callbacks.onStatus?.(`⏳ 自動選取可訂時段 ${firstAvailable.time}...`);
      await humanClick(firstAvailable.element, actionOpts);
      await waitForDomSettled(220, 1e3);
      return {
        step: "time",
        status: prefs.length === 0 ? "success" : "fallback",
        detail: prefs.length === 0 ? `已自動選取第一個可訂時段：${firstAvailable.time}` : `指定時段（${prefs.join(" / ")}）皆不可選 → 已自動選取可訂時段：${firstAvailable.time}`,
        matchedText: firstAvailable.time
      };
    }
    return {
      step: "time",
      status: "not_found",
      detail: `找不到指定時段（${prefs.join(" / ")}）`
    };
  }
  async function executeQuickSelectOnce(settings, callbacks = {}, selectors = INLINE_SELECTORS) {
    const steps = [];
    const actionOpts = {
      humanPace: settings.humanPace,
      highlightTarget: settings.highlightTarget
    };
    const initialBlocker = detectSafetyBlocker();
    if (initialBlocker.blocked) {
      const reason = initialBlocker.reason || "偵測到驗證或付款步驟，已交由手動處理";
      steps.push({ step: "safety", status: "blocked", detail: reason });
      return {
        ok: false,
        blocked: true,
        blockerReason: reason,
        steps,
        headline: "🛑 偵測到驗證／付款，已交由手動"
      };
    }
    callbacks.onStatus?.(`⏳ 選取大人 ${settings.adults} 位...`);
    const adultRes = await selectPartyCount("adult", settings.adults, actionOpts, selectors);
    steps.push(adultRes);
    await waitNaturalPause(220, 380, settings.humanPace);
    callbacks.onStatus?.(`⏳ 選取小孩 ${settings.kids} 位...`);
    const kidRes = await selectPartyCount("kid", settings.kids, actionOpts, selectors);
    steps.push(kidRes);
    await waitNaturalPause(240, 420, settings.humanPace);
    const dateRes = await selectTargetDate(settings, actionOpts, callbacks, selectors);
    steps.push(dateRes);
    if (dateRes.status === "blocked") {
      return {
        ok: false,
        blocked: true,
        blockerReason: dateRes.detail,
        steps,
        headline: "🛑 偵測到驗證／付款，已交由手動"
      };
    }
    await waitNaturalPause(260, 450, settings.humanPace);
    const postDateBlocker = detectSafetyBlocker();
    if (postDateBlocker.blocked) {
      const reason = postDateBlocker.reason || "偵測到驗證或付款步驟，已交由手動處理";
      steps.push({ step: "safety", status: "blocked", detail: reason });
      return {
        ok: false,
        blocked: true,
        blockerReason: reason,
        steps,
        headline: "🛑 偵測到驗證／付款，已交由手動"
      };
    }
    let seatingRes = await selectPreferredSeating(settings, actionOpts, callbacks, selectors);
    steps.push(seatingRes);
    let timeRes = null;
    if (settings.preferredTimes.length > 0 || settings.autoSelectFirstAvailableTime) {
      await waitNaturalPause(240, 400, settings.humanPace);
      timeRes = await selectPreferredTimeSlot(settings, actionOpts, callbacks, selectors);
      steps.push(timeRes);
      if (seatingRes.status === "not_found" && (timeRes.status === "success" || timeRes.status === "fallback")) {
        await waitNaturalPause(240, 380, settings.humanPace);
        const retrySeating = await selectPreferredSeating(settings, actionOpts, callbacks, selectors);
        if (retrySeating.status === "success" || retrySeating.status === "fallback") {
          seatingRes = retrySeating;
          const idx = steps.findIndex((s) => s.step === "seating");
          if (idx >= 0) steps[idx] = retrySeating;
        }
      }
    }
    const succeededCount = steps.filter((s) => s.status === "success" || s.status === "fallback").length;
    const missingSteps = steps.filter((s) => s.status === "not_found");
    const usedFallback = steps.some((s) => s.status === "fallback");
    let headline = "✓ 快速選位完成";
    if (succeededCount === 0) {
      headline = "⚠️ 未找到可選目標";
    } else if (missingSteps.length > 0) {
      const labels = {
        safety: "驗證",
        adults: "大人",
        kids: "小孩",
        date: "日期",
        seating: "桌型",
        time: "時段"
      };
      headline = `⚠️ 部分完成（未找到：${missingSteps.map((s) => labels[s.step]).join("、")}）`;
    } else if (usedFallback && seatingRes.matchedText && seatingRes.status === "fallback") {
      const timeSuffix = timeRes?.matchedText ? `・${timeRes.matchedText}` : "";
      headline = `✓ 已改選備援：${seatingRes.matchedText}${timeSuffix}`;
    } else {
      const timeLabel = timeRes?.matchedText ? `・${timeRes.matchedText}` : "";
      const seatLabel = seatingRes.matchedText ? `・${seatingRes.matchedText}` : "";
      const parsedDate = parseTargetDate(settings.targetDate);
      const dateShort = parsedDate ? `${parsedDate.month}/${parsedDate.day}` : settings.targetDate;
      headline = `✓ ${settings.adults}大${settings.kids}小・${dateShort}${timeLabel}${seatLabel}`;
    }
    return {
      ok: succeededCount > 0 && missingSteps.length === 0,
      blocked: false,
      steps,
      headline
    };
  }

  // src/ui.ts
  var BAR_ID = "ot-quickselect-bar";
  var FLOAT_ROOT_ID = "ot-quickselect-float-root";
  var MODAL_ID = "ot-quickselect-modal";
  var TOAST_ID = "ot-quickselect-toast";
  function findQuickFillAnchor(selectors = INLINE_SELECTORS) {
    const { tmRootId, chromeFabId, buttonTextKeywords } = selectors.quickFillAnchors;
    const tmRoot = document.getElementById(tmRootId);
    if (tmRoot && isElementVisible(tmRoot)) {
      const buttons = Array.from(tmRoot.querySelectorAll("button")).filter(
        (btn) => !isOurUiElement(btn)
      );
      const fillBtn = buttons.find((btn) => {
        const txt = (btn.textContent || "").trim();
        return buttonTextKeywords.some((kw) => txt.includes(kw));
      });
      const fillBar = fillBtn && fillBtn.parentElement && fillBtn.parentElement !== tmRoot ? fillBtn.parentElement : fillBtn ?? null;
      return {
        mode: "tm_root",
        anchorElement: tmRoot,
        insertBeforeElement: fillBar
      };
    }
    const chromeFab = document.getElementById(chromeFabId);
    if (chromeFab && !isOurUiElement(chromeFab) && isElementVisible(chromeFab)) {
      return {
        mode: "floating_anchor",
        anchorElement: chromeFab
      };
    }
    const allButtons = Array.from(document.querySelectorAll("button")).filter(
      (btn) => !isOurUiElement(btn) && isElementVisible(btn)
    );
    const matchedBtn = allButtons.find((btn) => {
      const txt = (btn.textContent || "").trim();
      return buttonTextKeywords.some((kw) => txt.includes(kw));
    });
    if (matchedBtn) {
      return {
        mode: "floating_anchor",
        anchorElement: matchedBtn
      };
    }
    return {
      mode: "standalone",
      anchorElement: null
    };
  }
  var DEFAULT_BTN_LABEL = "⚡ 快速選位 (Alt+S)";
  var DEFAULT_BTN_BG = "#0d9488";
  function createQuickSelectUI(onExecute) {
    let isRunning = false;
    let resetTimer = null;
    let toastTimer = null;
    let resizeObserver = null;
    let trackedAnchor = null;
    const bar = document.createElement("div");
    bar.id = BAR_ID;
    bar.setAttribute(UI_ROOT_ATTR, "true");
    Object.assign(bar.style, {
      display: "flex",
      gap: "6px",
      alignItems: "center",
      justifyContent: "flex-end",
      fontFamily: "'Segoe UI', 'Microsoft JhengHei', sans-serif"
    });
    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.id = "ot-quickselect-trigger";
    actionBtn.textContent = DEFAULT_BTN_LABEL;
    actionBtn.title = "單次手動觸發：依序選取人數、日期與偏好桌型（Alt+S）";
    Object.assign(actionBtn.style, {
      padding: "10px 14px",
      borderRadius: "999px",
      border: "none",
      background: DEFAULT_BTN_BG,
      color: "#ffffff",
      fontSize: "13px",
      fontWeight: "700",
      lineHeight: "1.2",
      boxShadow: "0 6px 18px rgba(13, 148, 136, 0.34)",
      cursor: "pointer",
      whiteSpace: "nowrap",
      transition: "transform 0.12s ease, background 0.15s ease, opacity 0.15s ease"
    });
    actionBtn.addEventListener("mouseenter", () => {
      if (!isRunning) actionBtn.style.transform = "translateY(-1px)";
    });
    actionBtn.addEventListener("mouseleave", () => {
      actionBtn.style.transform = "translateY(0)";
    });
    const gearBtn = document.createElement("button");
    gearBtn.type = "button";
    gearBtn.id = "ot-quickselect-settings-btn";
    gearBtn.textContent = "⚙️";
    gearBtn.title = "設定快速選位條件（人數／日期／桌型）";
    Object.assign(gearBtn.style, {
      width: "38px",
      height: "38px",
      borderRadius: "999px",
      border: "1px solid #cbd5e1",
      background: "#ffffff",
      color: "#0f172a",
      fontSize: "15px",
      lineHeight: "1",
      boxShadow: "0 4px 12px rgba(15, 23, 42, 0.12)",
      cursor: "pointer",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center"
    });
    bar.appendChild(actionBtn);
    bar.appendChild(gearBtn);
    const floatRoot = document.createElement("div");
    floatRoot.id = FLOAT_ROOT_ID;
    floatRoot.setAttribute(UI_ROOT_ATTR, "true");
    Object.assign(floatRoot.style, {
      position: "fixed",
      right: "18px",
      bottom: "18px",
      zIndex: "2147483647",
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-end",
      gap: "8px",
      fontFamily: "'Segoe UI', 'Microsoft JhengHei', sans-serif"
    });
    const toastEl = document.createElement("div");
    toastEl.id = TOAST_ID;
    toastEl.setAttribute(UI_ROOT_ATTR, "true");
    Object.assign(toastEl.style, {
      position: "fixed",
      right: "18px",
      bottom: "122px",
      zIndex: "2147483647",
      maxWidth: "340px",
      padding: "10px 14px",
      borderRadius: "10px",
      background: "#0f172a",
      color: "#f8fafc",
      fontSize: "12.5px",
      lineHeight: "1.45",
      boxShadow: "0 10px 26px rgba(15, 23, 42, 0.25)",
      fontFamily: "'Segoe UI', 'Microsoft JhengHei', sans-serif",
      display: "none",
      whiteSpace: "pre-line"
    });
    const modalBackdrop = document.createElement("div");
    modalBackdrop.id = MODAL_ID;
    modalBackdrop.setAttribute(UI_ROOT_ATTR, "true");
    Object.assign(modalBackdrop.style, {
      position: "fixed",
      inset: "0",
      zIndex: "2147483647",
      background: "rgba(15, 23, 42, 0.42)",
      display: "none",
      alignItems: "center",
      justifyContent: "center",
      padding: "16px",
      fontFamily: "'Segoe UI', 'Microsoft JhengHei', sans-serif"
    });
    const modalCard = document.createElement("div");
    Object.assign(modalCard.style, {
      width: "100%",
      maxWidth: "370px",
      background: "#ffffff",
      borderRadius: "14px",
      border: "1px solid #cbd5e1",
      padding: "18px",
      boxShadow: "0 20px 50px rgba(15, 23, 42, 0.28)",
      color: "#0f172a",
      fontSize: "13px"
    });
    modalCard.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <strong style="font-size:15px;color:#0f172a;">⚡ inline 快速選位設定</strong>
      <button type="button" id="ot-qs-close" aria-label="關閉設定" style="border:none;background:transparent;font-size:18px;cursor:pointer;color:#64748b;line-height:1;">×</button>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
      <div>
        <label for="ot-qs-adults" style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:#334155;">大人人數</label>
        <input id="ot-qs-adults" type="number" min="1" max="20" style="width:100%;box-sizing:border-box;height:34px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;" />
      </div>
      <div>
        <label for="ot-qs-kids" style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:#334155;">小孩人數</label>
        <input id="ot-qs-kids" type="number" min="0" max="20" style="width:100%;box-sizing:border-box;height:34px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;" />
      </div>
    </div>

    <div style="margin-bottom:10px;">
      <label for="ot-qs-date" style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:#334155;">目標用餐日期（YYYY-MM-DD 或 2月6日）</label>
      <input id="ot-qs-date" type="text" placeholder="2027-02-06" style="width:100%;box-sizing:border-box;height:34px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;" />
    </div>

    <div style="margin-bottom:10px;">
      <label for="ot-qs-seats" style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:#334155;">桌型偏好順序（每行一個，前者無空位自動備援下一個）</label>
      <textarea id="ot-qs-seats" rows="3" placeholder="板前(吧台)座位&#10;一般座位" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;resize:vertical;font-family:inherit;"></textarea>
    </div>

    <div style="margin-bottom:10px;">
      <label for="ot-qs-times" style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:#334155;">偏好用餐時段或餐期（選填，逗號分隔如 中午, 12:00, 18:00）</label>
      <input id="ot-qs-times" type="text" placeholder="留空時若勾選下方選項會自動挑第一個可訂時段" style="width:100%;box-sizing:border-box;height:34px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;" />
    </div>

    <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:14px;font-size:12px;color:#334155;">
      <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
        <input id="ot-qs-auto-time" type="checkbox" /> 未指定時段或指定時段已滿時，自動選擇第一個可訂時段
      </label>
      <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
        <input id="ot-qs-human-pace" type="checkbox" /> 啟用貼近人類操作節奏（平滑捲動＋自然停頓）
      </label>
      <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
        <input id="ot-qs-highlight" type="checkbox" /> 操作目標元素時顯示藍色外框提示
      </label>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1.2fr;gap:8px;">
      <button type="button" id="ot-qs-save-only" style="height:36px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;color:#0f172a;font-weight:600;cursor:pointer;font-size:13px;">僅儲存設定</button>
      <button type="button" id="ot-qs-save-run" style="height:36px;border:none;border-radius:8px;background:#0d9488;color:#ffffff;font-weight:700;cursor:pointer;font-size:13px;">儲存並立即選位</button>
    </div>

    <p style="margin:10px 0 0;font-size:11px;color:#64748b;line-height:1.45;">
      合規提醒：僅單次手動點擊觸發，絕不自動輪詢搶位；遇 CAPTCHA、簡訊驗證碼或付訂金步驟會立即停止交由您操作。
    </p>
  `;
    modalBackdrop.appendChild(modalCard);
    function ensureOverlaysAttached() {
      if (!document.body) return;
      if (!toastEl.isConnected) {
        document.body.appendChild(toastEl);
      }
      if (!modalBackdrop.isConnected) {
        document.body.appendChild(modalBackdrop);
      }
    }
    function syncFloatingPosition(anchor) {
      if (!anchor || !anchor.isConnected) {
        floatRoot.style.right = "18px";
        floatRoot.style.bottom = "18px";
        return;
      }
      const rect = anchor.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        floatRoot.style.right = "18px";
        floatRoot.style.bottom = "68px";
        return;
      }
      const bottomPx = Math.max(66, Math.round(window.innerHeight - rect.top + 8));
      const rightPx = Math.max(18, Math.round(window.innerWidth - rect.right));
      floatRoot.style.bottom = `${bottomPx}px`;
      floatRoot.style.right = `${rightPx}px`;
      toastEl.style.bottom = `${bottomPx + 54}px`;
    }
    function attachAnchorResizeTracking(anchor) {
      if (trackedAnchor === anchor) return;
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      trackedAnchor = anchor;
      if (anchor && typeof ResizeObserver === "function") {
        resizeObserver = new ResizeObserver(() => {
          if (floatRoot.isConnected) {
            syncFloatingPosition(anchor);
          }
        });
        resizeObserver.observe(anchor);
      }
    }
    function mountOrRelocate() {
      ensureOverlaysAttached();
      const detected = findQuickFillAnchor();
      if (detected.mode === "tm_root" && detected.anchorElement) {
        if (floatRoot.isConnected) {
          floatRoot.remove();
        }
        attachAnchorResizeTracking(null);
        const targetParent = detected.anchorElement;
        const beforeEl = detected.insertBeforeElement ?? null;
        const alreadyInRightPlace = bar.parentElement === targetParent && (beforeEl ? bar.nextElementSibling === beforeEl : targetParent.lastElementChild === bar);
        if (!alreadyInRightPlace) {
          if (beforeEl && beforeEl.parentElement === targetParent) {
            targetParent.insertBefore(bar, beforeEl);
          } else {
            targetParent.appendChild(bar);
          }
        }
        toastEl.style.bottom = "122px";
        return detected;
      }
      if (bar.parentElement !== floatRoot) {
        floatRoot.appendChild(bar);
      }
      if (!floatRoot.isConnected && document.body) {
        document.body.appendChild(floatRoot);
      }
      syncFloatingPosition(detected.anchorElement);
      attachAnchorResizeTracking(detected.anchorElement);
      return detected;
    }
    function setButtonState(text, color = DEFAULT_BTN_BG, disabled = false) {
      actionBtn.textContent = text;
      actionBtn.style.background = color;
      actionBtn.disabled = disabled;
      actionBtn.style.opacity = disabled ? "0.88" : "1";
      actionBtn.style.cursor = disabled ? "wait" : "pointer";
    }
    function scheduleButtonReset(delayMs = 3e3) {
      if (resetTimer !== null) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        if (!isRunning) {
          setButtonState(DEFAULT_BTN_LABEL, DEFAULT_BTN_BG, false);
        }
      }, delayMs);
    }
    function showToast(message, tone = "info") {
      ensureOverlaysAttached();
      const bgMap = {
        info: "#0f172a",
        success: "#14532d",
        warn: "#92400e",
        error: "#991b1b"
      };
      toastEl.textContent = message;
      toastEl.style.background = bgMap[tone];
      toastEl.style.display = "block";
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => {
        toastEl.style.display = "none";
      }, 5200);
    }
    function populateModalFields(settings) {
      const adultsInput = modalCard.querySelector("#ot-qs-adults");
      const kidsInput = modalCard.querySelector("#ot-qs-kids");
      const dateInput = modalCard.querySelector("#ot-qs-date");
      const seatsInput = modalCard.querySelector("#ot-qs-seats");
      const timesInput = modalCard.querySelector("#ot-qs-times");
      const autoTimeInput = modalCard.querySelector("#ot-qs-auto-time");
      const paceInput = modalCard.querySelector("#ot-qs-human-pace");
      const highlightInput = modalCard.querySelector("#ot-qs-highlight");
      if (adultsInput) adultsInput.value = String(settings.adults);
      if (kidsInput) kidsInput.value = String(settings.kids);
      if (dateInput) dateInput.value = settings.targetDate;
      if (seatsInput) seatsInput.value = settings.seatingPreferences.join("\n");
      if (timesInput) timesInput.value = settings.preferredTimes.join(", ");
      if (autoTimeInput) autoTimeInput.checked = settings.autoSelectFirstAvailableTime;
      if (paceInput) paceInput.checked = settings.humanPace;
      if (highlightInput) highlightInput.checked = settings.highlightTarget;
    }
    function readModalSettings() {
      const adultsInput = modalCard.querySelector("#ot-qs-adults");
      const kidsInput = modalCard.querySelector("#ot-qs-kids");
      const dateInput = modalCard.querySelector("#ot-qs-date");
      const seatsInput = modalCard.querySelector("#ot-qs-seats");
      const timesInput = modalCard.querySelector("#ot-qs-times");
      const autoTimeInput = modalCard.querySelector("#ot-qs-auto-time");
      const paceInput = modalCard.querySelector("#ot-qs-human-pace");
      const highlightInput = modalCard.querySelector("#ot-qs-highlight");
      return saveSettings({
        adults: Number(adultsInput?.value ?? 2),
        kids: Number(kidsInput?.value ?? 0),
        targetDate: (dateInput?.value || "").trim(),
        seatingPreferences: normalizeStringList(seatsInput?.value || ""),
        preferredTimes: normalizeStringList(timesInput?.value || "", []),
        autoSelectFirstAvailableTime: Boolean(autoTimeInput?.checked ?? true),
        humanPace: Boolean(paceInput?.checked ?? true),
        highlightTarget: Boolean(highlightInput?.checked ?? true)
      });
    }
    function openSettingsModal() {
      ensureOverlaysAttached();
      populateModalFields(loadSettings());
      modalBackdrop.style.display = "flex";
    }
    function closeSettingsModal() {
      modalBackdrop.style.display = "none";
    }
    async function triggerQuickSelect() {
      if (isRunning) return null;
      isRunning = true;
      if (resetTimer !== null) {
        window.clearTimeout(resetTimer);
        resetTimer = null;
      }
      const settings = loadSettings();
      setButtonState("⏳ 開始快速選位...", "#0369a1", true);
      try {
        const summary = await onExecute(settings, (statusMsg) => {
          setButtonState(statusMsg, "#0369a1", true);
        });
        const detailLines = summary.steps.filter((s) => s.status !== "skipped").map((s) => {
          const icon = s.status === "success" ? "✓" : s.status === "fallback" ? "↪" : s.status === "blocked" ? "🛑" : "⚠️";
          return `${icon} ${s.detail}`;
        }).join("\n");
        if (summary.blocked) {
          setButtonState(summary.headline, "#b91c1c", false);
          showToast(detailLines || summary.blockerReason || summary.headline, "error");
        } else if (summary.ok) {
          setButtonState(summary.headline, "#15803d", false);
          showToast(detailLines || summary.headline, "success");
        } else {
          setButtonState(summary.headline, "#b45309", false);
          showToast(detailLines || summary.headline, "warn");
        }
        scheduleButtonReset(3600);
        return summary;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setButtonState("⚠️ 選位發生錯誤", "#b91c1c", false);
        showToast(`執行失敗：${msg}`, "error");
        scheduleButtonReset(3600);
        return null;
      } finally {
        isRunning = false;
      }
    }
    actionBtn.addEventListener("click", () => {
      void triggerQuickSelect();
    });
    gearBtn.addEventListener("click", openSettingsModal);
    modalCard.querySelector("#ot-qs-close")?.addEventListener("click", closeSettingsModal);
    modalBackdrop.addEventListener("click", (e) => {
      if (e.target === modalBackdrop) closeSettingsModal();
    });
    modalCard.querySelector("#ot-qs-save-only")?.addEventListener("click", () => {
      const saved = readModalSettings();
      closeSettingsModal();
      showToast(
        `✓ 設定已儲存：${saved.adults}大${saved.kids}小・${saved.targetDate}・${saved.seatingPreferences.join(" → ")}`,
        "success"
      );
    });
    modalCard.querySelector("#ot-qs-save-run")?.addEventListener("click", () => {
      readModalSettings();
      closeSettingsModal();
      void triggerQuickSelect();
    });
    const handleResize = () => {
      if (floatRoot.isConnected) {
        syncFloatingPosition(trackedAnchor);
      }
    };
    window.addEventListener("resize", handleResize);
    const handleKeydown = (e) => {
      if (e.key === "Escape" && modalBackdrop.style.display === "flex") {
        closeSettingsModal();
        return;
      }
      if (e.altKey && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        void triggerQuickSelect();
      }
    };
    window.addEventListener("keydown", handleKeydown);
    return {
      mountOrRelocate,
      openSettingsModal,
      closeSettingsModal,
      triggerQuickSelect,
      setButtonState,
      showToast,
      destroy: () => {
        if (resetTimer !== null) window.clearTimeout(resetTimer);
        if (toastTimer !== null) window.clearTimeout(toastTimer);
        if (resizeObserver) resizeObserver.disconnect();
        window.removeEventListener("resize", handleResize);
        window.removeEventListener("keydown", handleKeydown);
        bar.remove();
        floatRoot.remove();
        toastEl.remove();
        modalBackdrop.remove();
      }
    };
  }

  // src/index.ts
  var VERSION = true ? "1.1.0" : "1.1.0";
  function bootstrapQuickSelect() {
    if (document.getElementById(BAR_ID)) {
      throw new Error("[OrderTable-QuickSelect] UI is already mounted.");
    }
    const ui = createQuickSelectUI(
      (settings, onStatus) => executeQuickSelectOnce(settings, { onStatus }, INLINE_SELECTORS)
    );
    let relocateQueued = false;
    const safeMount = () => {
      relocateQueued = false;
      ui.mountOrRelocate();
    };
    safeMount();
    const observer = new MutationObserver(() => {
      if (relocateQueued) return;
      relocateQueued = true;
      window.requestAnimationFrame(safeMount);
    });
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
    const retryTimers = [600, 1800, 3500].map(
      (delay) => window.setTimeout(() => {
        ui.mountOrRelocate();
      }, delay)
    );
    if (typeof GM_registerMenuCommand === "function") {
      GM_registerMenuCommand("⚡ 執行單次快速選位 (Alt+S)", () => {
        void ui.triggerQuickSelect();
      });
      GM_registerMenuCommand("⚙️ 設定快速選位條件", () => {
        ui.openSettingsModal();
      });
    }
    const debugApi = {
      version: VERSION,
      getSettings: loadSettings,
      saveSettings,
      getSelectors: () => INLINE_SELECTORS,
      detectSafetyBlocker: () => detectSafetyBlocker(document),
      findAnchor: () => {
        const res = findQuickFillAnchor(INLINE_SELECTORS);
        return { mode: res.mode, anchorElement: res.anchorElement };
      },
      inspectElements: () => ({
        adultControl: findPartyControl("adult", INLINE_SELECTORS),
        kidControl: findPartyControl("kid", INLINE_SELECTORS),
        dateTrigger: findDateTrigger(INLINE_SELECTORS),
        calendarVisible: Boolean(
          INLINE_SELECTORS.calendarContainers.some((sel) => document.querySelector(sel))
        ),
        seatingCandidates: collectSeatingCandidates(INLINE_SELECTORS),
        timeSlotCandidates: collectTimeSlotCandidates(INLINE_SELECTORS)
      }),
      humanActions: {
        humanClick: (el) => humanClick(el),
        humanType: (el, value) => humanType(el, value),
        humanSelect: (el, matcher) => humanSelect(el, matcher)
      },
      runQuickSelect: async () => {
        const summary = await ui.triggerQuickSelect();
        return summary ?? {
          ok: false,
          blocked: false,
          steps: [],
          headline: "目前正在執行中，請稍候"
        };
      }
    };
    window.__INLINE_QUICK_SELECT__ = debugApi;
    return {
      ui,
      dispose: () => {
        observer.disconnect();
        retryTimers.forEach((t) => window.clearTimeout(t));
        ui.destroy();
        delete window.__INLINE_QUICK_SELECT__;
      }
    };
  }
  var isTestEnv = typeof process !== "undefined" && Boolean(process.env?.VITEST);
  if (!isTestEnv && typeof document !== "undefined") {
    const start = () => {
      if (!document.getElementById(BAR_ID)) {
        bootstrapQuickSelect();
      }
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start, { once: true });
    } else {
      start();
    }
  }
})();

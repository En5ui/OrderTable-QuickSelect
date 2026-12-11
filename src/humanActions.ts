import { UI_ROOT_ATTR } from './config';
import type { SafetyBlockerResult } from './types';

export interface HumanActionOptions {
  humanPace?: boolean;
  highlightTarget?: boolean;
  highlightMs?: number;
}

export function randomBetween(minMs: number, maxMs: number): number {
  const low = Math.min(minMs, maxMs);
  const high = Math.max(minMs, maxMs);
  return Math.floor(low + Math.random() * (high - low + 1));
}

export function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/**
 * 在步驟間加入自然操作停頓，避免瞬間連點未渲染完成的元件。
 */
export async function waitNaturalPause(
  minMs = 220,
  maxMs = 420,
  humanPace = true
): Promise<void> {
  if (!humanPace) {
    await sleep(30);
    return;
  }
  await sleep(randomBetween(minMs, maxMs));
}

export function isOurUiElement(el: Element | null): boolean {
  if (!el) return false;
  return Boolean(el.closest(`[${UI_ROOT_ATTR}]`));
}

export function isElementVisible(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (!el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.opacity === '0' ||
    style.pointerEvents === 'none'
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  // jsdom 測試環境中 getBoundingClientRect() 預設為 0x0，故額外檢查非隱藏屬性
  if (rect.width === 0 && rect.height === 0) {
    const isJsdom = /jsdom/i.test(window.navigator?.userAgent || '');
    if (isJsdom) {
      return !el.hidden && style.display !== 'none' && style.visibility !== 'hidden';
    }
    return false;
  }
  return true;
}

export function isElementDisabled(el: Element | null): boolean {
  if (!el) return true;
  if (
    el instanceof HTMLButtonElement ||
    el instanceof HTMLInputElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLOptionElement
  ) {
    if (el.disabled) return true;
  }
  if (el.getAttribute('aria-disabled') === 'true') return true;
  if (el.hasAttribute('disabled')) return true;
  const cls = (el.getAttribute('class') || '').toLowerCase();
  if (/\b(disabled|is-disabled|sold-out|unavailable|inactive)\b/.test(cls)) {
    return true;
  }
  return false;
}

/**
 * 替目標元素加上短暫藍色外框提示，方便使用者目視追蹤目前操作的元件。
 */
export function highlightElement(el: HTMLElement, durationMs = 650): () => void {
  const prevOutline = el.style.outline;
  const prevOutlineOffset = el.style.outlineOffset;
  const prevBoxShadow = el.style.boxShadow;
  const prevTransition = el.style.transition;

  el.style.transition = prevTransition
    ? `${prevTransition}, outline 0.12s ease, box-shadow 0.12s ease`
    : 'outline 0.12s ease, box-shadow 0.12s ease';
  el.style.outline = '3px solid #2563eb';
  el.style.outlineOffset = '2px';
  el.style.boxShadow = '0 0 0 6px rgba(37, 99, 235, 0.24)';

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

function safeScrollIntoView(el: HTMLElement): void {
  if (typeof el.scrollIntoView === 'function') {
    try {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    } catch {
      el.scrollIntoView();
    }
  }
}

function createPointerOrMouseEvent(type: string, x: number, y: number): Event {
  const baseInit: MouseEventInit = {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: x,
    clientY: y,
    button: 0,
    buttons: type.includes('down') ? 1 : 0,
  };

  if (type.startsWith('pointer') && typeof window.PointerEvent === 'function') {
    return new window.PointerEvent(type, {
      ...baseInit,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
    });
  }
  return new MouseEvent(type, baseInit);
}

/**
 * 平滑捲動與可視化定位點擊：
 * 1. scrollIntoView({ behavior: 'smooth', block: 'center' }) + 短暫藍色外框
 * 2. 依序派發完整瀏覽器事件鏈：
 *    pointerover → mouseover → pointerdown → mousedown → focus → pointerup → mouseup → click
 */
export async function humanClick(
  el: HTMLElement,
  options: HumanActionOptions = {}
): Promise<void> {
  const { humanPace = true, highlightTarget = true, highlightMs = 700 } = options;

  safeScrollIntoView(el);
  if (highlightTarget) {
    highlightElement(el, highlightMs);
  }
  await waitNaturalPause(110, 210, humanPace);

  const rect = el.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  el.dispatchEvent(createPointerOrMouseEvent('pointerover', centerX, centerY));
  el.dispatchEvent(createPointerOrMouseEvent('mouseover', centerX, centerY));
  await waitNaturalPause(25, 65, humanPace);

  el.dispatchEvent(createPointerOrMouseEvent('pointerdown', centerX, centerY));
  el.dispatchEvent(createPointerOrMouseEvent('mousedown', centerX, centerY));

  if (typeof el.focus === 'function') {
    el.focus({ preventScroll: true });
  }
  await waitNaturalPause(30, 75, humanPace);

  el.dispatchEvent(createPointerOrMouseEvent('pointerup', centerX, centerY));
  el.dispatchEvent(createPointerOrMouseEvent('mouseup', centerX, centerY));
  el.dispatchEvent(createPointerOrMouseEvent('click', centerX, centerY));
}

const nativeInputSetter = Object.getOwnPropertyDescriptor(
  window.HTMLInputElement.prototype,
  'value'
)?.set;
const nativeTextareaSetter = Object.getOwnPropertyDescriptor(
  window.HTMLTextAreaElement.prototype,
  'value'
)?.set;
const nativeSelectSetter = Object.getOwnPropertyDescriptor(
  window.HTMLSelectElement.prototype,
  'value'
)?.set;

function setElementValueNative(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string
): void {
  if (el instanceof HTMLTextAreaElement && nativeTextareaSetter) {
    nativeTextareaSetter.call(el, nextValue);
  } else if (el instanceof HTMLInputElement && nativeInputSetter) {
    nativeInputSetter.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
}

/**
 * 自然逐字輸入節奏：
 * focus → 逐字觸發 keydown / InputEvent / keyup（每字間隔 45–105ms）→ change + blur
 */
export async function humanType(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string,
  options: HumanActionOptions & { clearFirst?: boolean } = {}
): Promise<void> {
  const {
    humanPace = true,
    highlightTarget = true,
    highlightMs = 800,
    clearFirst = true,
  } = options;

  safeScrollIntoView(el);
  if (highlightTarget) {
    highlightElement(el, highlightMs);
  }
  el.focus({ preventScroll: true });
  await waitNaturalPause(60, 120, humanPace);

  if (clearFirst && el.value) {
    setElementValueNative(el, '');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await waitNaturalPause(35, 70, humanPace);
  }

  let current = el.value;
  for (const ch of value) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }));
    current += ch;
    setElementValueNative(el, current);

    if (typeof window.InputEvent === 'function') {
      el.dispatchEvent(
        new InputEvent('input', {
          data: ch,
          inputType: 'insertText',
          bubbles: true,
          cancelable: false,
        })
      );
    } else {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }

    el.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
    if (humanPace) {
      await sleep(randomBetween(45, 105));
    }
  }

  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur', { bubbles: true }));
}

/**
 * 穩健操作原生 <select>：修改 value 後派發完整 input / change / blur 事件讓 React / Vue 同步更新。
 */
export async function humanSelect(
  selectEl: HTMLSelectElement,
  matcher: (opt: HTMLOptionElement) => boolean,
  options: HumanActionOptions = {}
): Promise<{ selected: boolean; label?: string; value?: string }> {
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
    selectEl.dispatchEvent(new Event('input', { bubbles: true }));
    selectEl.dispatchEvent(new Event('change', { bubbles: true }));
  }

  await waitNaturalPause(40, 90, humanPace);
  selectEl.dispatchEvent(new Event('blur', { bubbles: true }));

  return {
    selected: true,
    label: (targetOption.textContent || '').trim(),
    value: targetOption.value,
  };
}

/**
 * 使用 MutationObserver 等待目標元素出現且實際可見（非輪詢刷單）。
 */
export function waitForVisibleElement<T extends HTMLElement = HTMLElement>(
  finder: () => T | null,
  timeoutMs = 2500,
  root: Node = document.body
): Promise<T | null> {
  const immediate = finder();
  if (immediate && isElementVisible(immediate)) {
    return Promise.resolve(immediate);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: T | null) => {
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
      attributeFilter: ['class', 'style', 'aria-hidden', 'hidden', 'disabled'],
    });
  });
}

/**
 * 點擊日期／人數後，利用 MutationObserver 等待 SPA 畫面渲染穩定，避免連點導致請求異常。
 */
export function waitForDomSettled(
  quietMs = 260,
  maxWaitMs = 1500,
  root: Node = document.body
): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    let quietTimer: number | null = null;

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
      attributes: true,
    });
    resetQuiet();
  });
}

const CAPTCHA_SELECTORS = [
  'iframe[src*="recaptcha"]',
  'iframe[src*="hcaptcha"]',
  'iframe[src*="challenges.cloudflare.com"]',
  '.g-recaptcha',
  '.cf-turnstile',
  '[data-sitekey]',
];

const OTP_KEYWORDS = ['簡訊驗證', '驗證碼', 'otp', 'sms verification', 'verification code'];
const PAYMENT_KEYWORDS = ['信用卡', '卡號', '訂金', '預付', '刷卡', 'tappay', 'cvv', 'credit card'];

const RATE_LIMIT_KEYWORDS = [
  'too many requests',
  'error 1015',
  'checking your browser',
  'verify you are human',
  '驗證您是人類',
  '存取受限',
  'access denied',
];

/**
 * 合規安全守衛：絕不繞過驗證或自動付款。
 * 若偵測到可見的 CAPTCHA、簡訊 OTP 欄位、付款／訂金表單或限流／Cloudflare 挑戰頁，立即回傳阻斷訊號交由使用者手動接手。
 */
export function detectSafetyBlocker(doc: Document = document): SafetyBlockerResult {
  for (const sel of CAPTCHA_SELECTORS) {
    const el = doc.querySelector(sel);
    if (el && !isOurUiElement(el) && isElementVisible(el)) {
      return {
        blocked: true,
        category: 'captcha',
        reason: '偵測到人機驗證（reCAPTCHA / Turnstile / hCaptcha），已停止並交由手動確認',
        element: el,
      };
    }
  }

  const bodyTextSample = (doc.body?.textContent || '').slice(0, 3000).toLowerCase();
  for (const kw of RATE_LIMIT_KEYWORDS) {
    if (bodyTextSample.includes(kw)) {
      return {
        blocked: true,
        category: 'rate_limit',
        reason: `偵測到網站限流或安全驗證頁（${kw}），已立即停止並交由手動確認`,
      };
    }
  }

  const visibleInputs = Array.from(doc.querySelectorAll('input')).filter(
    (input) => !isOurUiElement(input) && isElementVisible(input)
  );

  for (const input of visibleInputs) {
    const hint = [
      input.name,
      input.id,
      input.placeholder,
      input.getAttribute('aria-label') || '',
      input.autocomplete,
    ]
      .join(' ')
      .toLowerCase();

    if (
      hint.includes('one-time-code') ||
      OTP_KEYWORDS.some((kw) => hint.includes(kw))
    ) {
      return {
        blocked: true,
        category: 'otp',
        reason: '偵測到簡訊驗證碼（OTP）欄位，已停止並交由手動輸入',
        element: input,
      };
    }

    if (
      hint.includes('cc-number') ||
      hint.includes('cardnumber') ||
      PAYMENT_KEYWORDS.some((kw) => hint.includes(kw))
    ) {
      return {
        blocked: true,
        category: 'payment',
        reason: '偵測到信用卡／付訂金步驟，已停止並交由手動確認',
        element: input,
      };
    }
  }

  return { blocked: false };
}

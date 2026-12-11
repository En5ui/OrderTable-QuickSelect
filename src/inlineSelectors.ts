import { INLINE_SELECTORS, parseTargetDate } from './config';
import {
  detectSafetyBlocker,
  humanClick,
  humanSelect,
  isElementDisabled,
  isElementVisible,
  isOurUiElement,
  waitForDomSettled,
  waitForVisibleElement,
  waitNaturalPause,
  type HumanActionOptions,
} from './humanActions';
import type {
  ParsedTargetDate,
  QuickSelectRunSummary,
  QuickSelectSettings,
  SelectorConfig,
  StepResult,
} from './types';

export interface RunProgressCallbacks {
  onStatus?: (message: string) => void;
}

const ENGLISH_MONTHS: Record<string, number> = {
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
  dec: 12,
};

export function normalizeMatchText(text: string): string {
  return (text || '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function queryFirstVisible(selectors: string[], root: ParentNode = document): HTMLElement | null {
  for (const selector of selectors) {
    let nodes: NodeListOf<Element>;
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

function queryAllVisible(selectors: string[], root: ParentNode = document): HTMLElement[] {
  const seen = new Set<HTMLElement>();
  const results: HTMLElement[] = [];

  for (const selector of selectors) {
    let nodes: NodeListOf<Element>;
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

/**
 * 依據常見選擇器或相鄰標籤文字尋找大人／小孩人數控制項
 */
export function findPartyControl(
  kind: 'adult' | 'kid',
  selectors: SelectorConfig = INLINE_SELECTORS
): HTMLElement | null {
  const list = kind === 'adult' ? selectors.adultSelectors : selectors.kidSelectors;
  const direct = queryFirstVisible(list);
  if (direct) return direct;

  // 退回掃描原生 <select> 的選項文字或相鄰 <label>
  const keywords = kind === 'adult' ? ['大人', '成人', 'adult'] : ['小孩', '兒童', 'kid', 'child'];
  const selects = Array.from(document.querySelectorAll('select')).filter(
    (el) => !isOurUiElement(el) && isElementVisible(el)
  );

  for (const sel of selects) {
    const optionText = Array.from(sel.options)
      .slice(0, 4)
      .map((o) => o.textContent || '')
      .join(' ')
      .toLowerCase();
    const containerText = (sel.closest('div, label, section')?.textContent || '')
      .slice(0, 80)
      .toLowerCase();
    const combined = `${optionText} ${containerText}`;

    if (keywords.some((kw) => combined.includes(kw))) {
      return sel;
    }
  }

  return null;
}

function matchCountOptionText(text: string, value: string, count: number, kind: 'adult' | 'kid'): boolean {
  const normVal = (value || '').trim();
  if (normVal === String(count)) return true;

  const trimmed = (text || '').replace(/\s+/g, ' ').trim();
  const lower = trimmed.toLowerCase();
  const unitRegex =
    kind === 'adult'
      ? new RegExp(`^${count}\\s*(位|人)?\\s*(大人|成人|adults?)?$`, 'i')
      : new RegExp(`^${count}\\s*(位|人)?\\s*(小孩|兒童|kids?|children)?$`, 'i');

  if (unitRegex.test(trimmed)) return true;

  const numMatch = lower.match(/\d+/);
  if (!numMatch) return false;
  if (Number(numMatch[0]) !== count) return false;

  const unitKeywords = kind === 'adult' ? ['大人', '成人', '位', 'adult'] : ['小孩', '兒童', '位', 'kid', 'child'];
  return unitKeywords.some((kw) => lower.includes(kw));
}

async function selectPartyCount(
  kind: 'adult' | 'kid',
  count: number,
  actionOpts: HumanActionOptions,
  selectors: SelectorConfig = INLINE_SELECTORS
): Promise<StepResult> {
  const step = kind === 'adult' ? 'adults' : 'kids';
  const labelZh = kind === 'adult' ? '大人' : '小孩';
  const control = findPartyControl(kind, selectors);

  if (!control) {
    return {
      step,
      status: kind === 'kid' && count === 0 ? 'skipped' : 'not_found',
      detail:
        kind === 'kid' && count === 0
          ? '頁面未顯示小孩人數欄位，已略過（目標 0 位）'
          : `找不到${labelZh}人數選擇器`,
    };
  }

  // Case 1: 原生 <select>
  if (control instanceof HTMLSelectElement) {
    const res = await humanSelect(
      control,
      (opt) => matchCountOptionText(opt.textContent || '', opt.value, count, kind),
      actionOpts
    );
    if (res.selected) {
      await waitForDomSettled(200, 900);
      return {
        step,
        status: 'success',
        detail: `已選取${labelZh}人數：${res.label || count}`,
        matchedText: res.label || String(count),
      };
    }
    return {
      step,
      status: 'not_found',
      detail: `${labelZh}下拉選單中找不到「${count}」對應選項`,
    };
  }

  // Case 2: 自訂下拉元件（點擊觸發後等待選項出現再以 humanClick 選取）
  await humanClick(control, actionOpts);
  const optionEl = await waitForVisibleElement<HTMLElement>(() => {
    const candidates = Array.from(
      document.querySelectorAll('[role="option"], [role="menuitem"], [role="listbox"] li, [class*="option" i], [class*="menu" i] button')
    ).filter((el): el is HTMLElement => !isOurUiElement(el) && isElementVisible(el) && !isElementDisabled(el));

    return (
      candidates.find((el) =>
        matchCountOptionText(el.textContent || '', el.getAttribute('data-value') || '', count, kind)
      ) ?? null
    );
  }, 2000);

  if (!optionEl) {
    return {
      step,
      status: 'not_found',
      detail: `已開啟${labelZh}選單，但找不到「${count}」選項`,
    };
  }

  const matchedText = (optionEl.textContent || '').trim();
  await humanClick(optionEl, actionOpts);
  await waitForDomSettled(220, 1000);

  return {
    step,
    status: 'success',
    detail: `已選取${labelZh}人數：${matchedText || count}`,
    matchedText: matchedText || String(count),
  };
}

/**
 * 解析日曆標題上的年份與月份，支援：
 * - "2027年2月" / "2027 年 02 月"
 * - "2027-02" / "2027 / 2"
 * - "February 2027" / "Feb 2027"
 * - "2月"（僅月份）
 */
export function parseCalendarMonthHeader(text: string): { year: number | null; month: number } | null {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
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

function getCalendarContainer(selectors: SelectorConfig = INLINE_SELECTORS): HTMLElement | null {
  return queryFirstVisible(selectors.calendarContainers);
}

function getDisplayedCalendarMonth(
  calendarRoot: ParentNode,
  selectors: SelectorConfig = INLINE_SELECTORS
): { year: number | null; month: number; raw: string } | null {
  const headers = queryAllVisible(selectors.calendarMonthHeaders, calendarRoot);
  for (const el of headers) {
    const raw = (el.textContent || '').trim();
    const parsed = parseCalendarMonthHeader(raw);
    if (parsed) {
      return { ...parsed, raw };
    }
  }
  return null;
}

function isUnavailableText(text: string, selectors: SelectorConfig = INLINE_SELECTORS): boolean {
  const lower = (text || '').toLowerCase();
  return selectors.unavailableKeywords.some((kw) => lower.includes(kw.toLowerCase()));
}

function isOutsideMonthCell(el: HTMLElement): boolean {
  const cls = (el.getAttribute('class') || '').toLowerCase();
  return (
    cls.includes('outside') ||
    cls.includes('other-month') ||
    cls.includes('prev-month') ||
    cls.includes('next-month') ||
    el.getAttribute('data-outside-month') === 'true'
  );
}

function escapeCssValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

function findMatchingDayCell(
  target: ParsedTargetDate,
  calendarRoot: ParentNode,
  currentMonthMatches: boolean,
  selectors: SelectorConfig = INLINE_SELECTORS
): { element: HTMLElement; available: boolean } | null {
  // 1. 優先精準比對 data-date="YYYY-MM-DD"
  if (target.isoDate) {
    const exactDataDate = calendarRoot.querySelector<HTMLElement>(
      `[data-date="${escapeCssValue(target.isoDate)}"]`
    );
    if (exactDataDate && !isOurUiElement(exactDataDate) && isElementVisible(exactDataDate)) {
      const available =
        !isElementDisabled(exactDataDate) &&
        !isUnavailableText(exactDataDate.textContent || '', selectors);
      return { element: exactDataDate, available };
    }
  }

  // 2. 掃描日曆日期儲存格（aria-label / title / data-date 尾段 / 單純日號文字）
  const cells = queryAllVisible(selectors.calendarDayCells, calendarRoot);
  const normPatterns = target.labelPatterns.map(normalizeMatchText);

  for (const cell of cells) {
    const dataDate = (cell.getAttribute('data-date') || '').trim();
    const aria = (cell.getAttribute('aria-label') || '').trim();
    const title = (cell.getAttribute('title') || '').trim();
    const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
    const normCombined = normalizeMatchText(`${dataDate} ${aria} ${title} ${text}`);

    const exactLabelHit = normPatterns.some((p) => p && normCombined.includes(p));
    const exactSuffixHit =
      dataDate &&
      !target.year &&
      dataDate.endsWith(`-${String(target.month).padStart(2, '0')}-${String(target.day).padStart(2, '0')}`);

    const dayNumberHit =
      currentMonthMatches &&
      !isOutsideMonthCell(cell) &&
      new RegExp(`^0?${target.day}(?:日)?(?:\\s|$)`).test(text) &&
      text.length <= 16;

    if (exactLabelHit || exactSuffixHit || dayNumberHit) {
      const available = !isElementDisabled(cell) && !isUnavailableText(`${aria} ${text}`, selectors);
      return { element: cell, available };
    }
  }

  return null;
}

function compareMonth(
  displayed: { year: number | null; month: number },
  target: ParsedTargetDate
): number {
  if (displayed.year !== null && target.year !== null) {
    const diff = target.year * 12 + target.month - (displayed.year * 12 + displayed.month);
    return Math.sign(diff);
  }
  if (displayed.month === target.month) return 0;
  // 若未提供年份，預設計畫訂未來的日期，往前翻月
  const forwardDist = (target.month - displayed.month + 12) % 12;
  return forwardDist <= 6 ? 1 : -1;
}

export function findDateTrigger(selectors: SelectorConfig = INLINE_SELECTORS): HTMLElement | null {
  const direct = queryFirstVisible(selectors.datePickerTriggers);
  if (direct) return direct;

  // 退回搜尋按鈕文字含「月」「日」或「日期」的觸發器
  const buttons = Array.from(document.querySelectorAll('button')).filter(
    (btn) => !isOurUiElement(btn) && isElementVisible(btn) && !isElementDisabled(btn)
  );
  return (
    buttons.find((btn) => {
      const text = (btn.textContent || '').trim();
      return text.length <= 24 && /(\d{1,2}\s*月\s*\d{1,2}\s*日|選擇日期|用餐日期)/.test(text);
    }) ?? null
  );
}

async function selectTargetDate(
  settings: QuickSelectSettings,
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: SelectorConfig = INLINE_SELECTORS
): Promise<StepResult> {
  const parsed = parseTargetDate(settings.targetDate);
  if (!parsed) {
    return {
      step: 'date',
      status: 'not_found',
      detail: `日期格式無法解析：${settings.targetDate}（請使用 YYYY-MM-DD 或 2月6日）`,
    };
  }

  // 若日曆尚未展開，先點擊日期選擇器
  let calendarRoot: ParentNode | null = getCalendarContainer(selectors);
  if (!calendarRoot) {
    const trigger = findDateTrigger(selectors);
    if (trigger) {
      callbacks.onStatus?.('⏳ 展開日曆中...');
      await humanClick(trigger, actionOpts);
      calendarRoot = await waitForVisibleElement(
        () => getCalendarContainer(selectors),
        2200
      );
      await waitNaturalPause(180, 320, actionOpts.humanPace);
    }
  }

  const searchRoot: ParentNode = calendarRoot ?? document;

  // 跨月切換迴圈（受 maxMonthSteps 嚴格上限保護，單次操作絕不無窮翻頁）
  for (let stepIdx = 0; stepIdx <= settings.maxMonthSteps; stepIdx += 1) {
    const blocker = detectSafetyBlocker();
    if (blocker.blocked) {
      return {
        step: 'date',
        status: 'blocked',
        detail: blocker.reason || '偵測到驗證或付款步驟',
      };
    }

    const displayed = getDisplayedCalendarMonth(searchRoot, selectors);
    const monthDiff = displayed ? compareMonth(displayed, parsed) : 0;
    const currentMonthMatches = displayed ? monthDiff === 0 : true;

    const match = findMatchingDayCell(parsed, searchRoot, currentMonthMatches, selectors);
    if (match && (currentMonthMatches || parsed.isoDate)) {
      if (!match.available) {
        return {
          step: 'date',
          status: 'not_found',
          detail: `找到目標日期 ${parsed.raw}，但該日期目前不可選或已額滿`,
          matchedText: (match.element.textContent || '').trim(),
        };
      }

      callbacks.onStatus?.(`⏳ 選取日期 ${parsed.month}/${parsed.day}...`);
      await humanClick(match.element, actionOpts);
      await waitForDomSettled(260, 1400);

      return {
        step: 'date',
        status: 'success',
        detail: `已選取用餐日期：${parsed.isoDate || `${parsed.month}月${parsed.day}日`}`,
        matchedText: parsed.isoDate || `${parsed.month}月${parsed.day}日`,
      };
    }

    if (stepIdx === settings.maxMonthSteps) {
      break;
    }

    // 決定翻下個月還是上個月
    const goPrev = monthDiff < 0;
    const arrowSelectors = goPrev
      ? selectors.calendarPrevMonthButtons
      : selectors.calendarNextMonthButtons;
    const arrowBtn =
      queryFirstVisible(arrowSelectors, searchRoot) ?? queryFirstVisible(arrowSelectors, document);

    if (!arrowBtn || isElementDisabled(arrowBtn)) {
      break;
    }

    callbacks.onStatus?.(goPrev ? '⏳ 切換至上一個月...' : '⏳ 切換至下一個月...');
    await humanClick(arrowBtn, actionOpts);
    await waitForDomSettled(220, 1000);
    await waitNaturalPause(180, 320, actionOpts.humanPace);
  }

  return {
    step: 'date',
    status: 'not_found',
    detail: `在目前日曆範圍內找不到可選日期「${parsed.raw}」`,
  };
}

export interface SeatingCandidate {
  text: string;
  available: boolean;
  element: HTMLElement;
}

export function collectSeatingCandidates(
  selectors: SelectorConfig = INLINE_SELECTORS
): SeatingCandidate[] {
  const elements = queryAllVisible(selectors.seatingOptionSelectors);
  const candidates: SeatingCandidate[] = [];

  for (const el of elements) {
    if (el instanceof HTMLSelectElement) {
      // 原生 select 單獨記錄，實際選取時會檢查各 option
      const text = Array.from(el.options)
        .map((o) => o.textContent || '')
        .join(' / ');
      candidates.push({
        text,
        available: !isElementDisabled(el),
        element: el,
      });
      continue;
    }

    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 60) continue;

    const containerText = (el.closest('[role="radiogroup"] > div, li, label')?.textContent || text)
      .replace(/\s+/g, ' ')
      .trim();
    const available =
      !isElementDisabled(el) &&
      !isUnavailableText(text, selectors) &&
      !(containerText.length <= 80 && isUnavailableText(containerText, selectors));

    candidates.push({
      text,
      available,
      element: el,
    });
  }

  return candidates;
}

function seatingTextMatches(candidateText: string, targetPreference: string): boolean {
  const normCandidate = normalizeMatchText(candidateText);
  const normPref = normalizeMatchText(targetPreference);
  if (!normCandidate || !normPref) return false;
  return normCandidate.includes(normPref) || normPref.includes(normCandidate);
}

async function selectPreferredSeating(
  settings: QuickSelectSettings,
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: SelectorConfig = INLINE_SELECTORS
): Promise<StepResult> {
  const prefs = settings.seatingPreferences.filter(Boolean);
  if (prefs.length === 0) {
    return {
      step: 'seating',
      status: 'skipped',
      detail: '未設定桌型偏好，已略過桌型選取',
    };
  }

  const candidates = collectSeatingCandidates(selectors);
  const skippedReasons: string[] = [];

  for (let i = 0; i < prefs.length; i += 1) {
    const pref = prefs[i];
    const isPrimary = i === 0;

    // 1. 先檢查原生 <select> 是否包含對應桌型
    for (const c of candidates) {
      if (!(c.element instanceof HTMLSelectElement) || !c.available) continue;
      const matchedOpt = Array.from(c.element.options).find((opt) =>
        seatingTextMatches(opt.textContent || '', pref)
      );
      if (!matchedOpt) continue;

      const optText = (matchedOpt.textContent || '').trim();
      const optAvailable = !matchedOpt.disabled && !isUnavailableText(optText, selectors);
      if (!optAvailable) {
        skippedReasons.push(`${pref}（無空位/不可選）`);
        continue;
      }

      callbacks.onStatus?.(`⏳ 選取桌型：${pref}...`);
      const res = await humanSelect(c.element, (opt) => opt === matchedOpt, actionOpts);
      if (res.selected) {
        await waitForDomSettled(220, 1000);
        return {
          step: 'seating',
          status: isPrimary ? 'success' : 'fallback',
          detail: isPrimary
            ? `已選取優先桌型：${optText}`
            : `${skippedReasons.join('、')} → 已備援切換：${optText}`,
          matchedText: optText,
        };
      }
    }

    // 2. 檢查按鈕／radio／卡片式桌型選項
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
      step: 'seating',
      status: isPrimary ? 'success' : 'fallback',
      detail: isPrimary
        ? `已選取優先桌型：${availableNode.text}`
        : `${skippedReasons.join('、')} → 已備援切換：${availableNode.text}`,
      matchedText: availableNode.text,
    };
  }

  return {
    step: 'seating',
    status: 'not_found',
    detail: `所有偏好桌型皆無空位或未找到（${skippedReasons.join('、')}）`,
  };
}

export interface TimeSlotCandidate {
  time: string;
  text: string;
  available: boolean;
  reason?: string;
  element: HTMLElement;
}

const MEAL_PERIOD_RANGES: Array<{
  keywords: string[];
  startMin: number;
  endMin: number;
}> = [
  { keywords: ['中午', '午餐', '中餐', 'lunch'], startMin: 11 * 60, endMin: 14 * 60 + 29 },
  { keywords: ['下午茶', '下午餐', '下午', 'afternoon'], startMin: 14 * 60 + 30, endMin: 16 * 60 + 59 },
  { keywords: ['晚餐', '晚上', '晚間', 'dinner'], startMin: 17 * 60, endMin: 23 * 60 + 59 },
  { keywords: ['早餐', '早上', 'breakfast'], startMin: 6 * 60, endMin: 10 * 60 + 59 },
];

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function normalizeTimeStr(raw: string): string | null {
  const m = (raw || '').match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function isMutedGrayColor(colorStr: string): boolean {
  const match = (colorStr || '').match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!match) return false;
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  const spread = Math.max(r, g, b) - Math.min(r, g, b);
  const avg = (r + g + b) / 3;
  // 淡灰不可選文字（例如 rgb(160,160,160) ~ rgb(215,215,215)）
  return spread <= 18 && avg >= 135;
}

function inspectTimeSlotAvailability(
  el: HTMLElement,
  text: string,
  selectors: SelectorConfig
): { available: boolean; reason?: string } {
  if (isElementDisabled(el)) {
    return { available: false, reason: 'disabled' };
  }

  const dataDisabled = el.getAttribute('data-disabled');
  const dataAvailable = el.getAttribute('data-available');
  const dataFull = el.getAttribute('data-full');
  if (dataDisabled === 'true' || dataAvailable === 'false' || dataFull === 'true') {
    return { available: false, reason: 'data-attribute-unavailable' };
  }

  const cls = (el.getAttribute('class') || '').toLowerCase();
  if (/\b(full|waitlist|booked|closed|cannot|strike|line-through|muted)\b/.test(cls)) {
    return { available: false, reason: 'unavailable-class' };
  }

  const aria = (el.getAttribute('aria-label') || '').trim();
  const title = (el.getAttribute('title') || '').trim();
  if (isUnavailableText(`${text} ${aria} ${title}`, selectors)) {
    return { available: false, reason: 'unavailable-keyword' };
  }

  if (el.querySelector('s, del')) {
    return { available: false, reason: 'strikethrough-tag' };
  }

  const nodesToCheck: HTMLElement[] = [el, ...Array.from(el.querySelectorAll<HTMLElement>('span, p, div, a, strong'))];
  for (const node of nodesToCheck) {
    const style = window.getComputedStyle(node);
    const deco = `${style.textDecorationLine || ''} ${style.textDecoration || ''}`.toLowerCase();
    if (deco.includes('line-through')) {
      return { available: false, reason: 'line-through-style' };
    }
    if (style.cursor === 'not-allowed') {
      return { available: false, reason: 'cursor-not-allowed' };
    }
    const opacity = parseFloat(style.opacity || '1');
    if (Number.isFinite(opacity) && opacity < 0.7) {
      return { available: false, reason: 'low-opacity' };
    }
    // inline 候補／額滿時段常以「淡灰字＋底線」呈現（例：灰字加底線的 11:30）
    if (deco.includes('underline') && isMutedGrayColor(style.color)) {
      return { available: false, reason: 'muted-underlined-slot' };
    }
  }

  return { available: true };
}

/**
 * 掃描頁面上所有「用餐時段」候選元件，過濾外層多時段容器並精準判斷是否可訂（排除刪除線、淡灰底線、disabled、已滿／候補）。
 */
export function collectTimeSlotCandidates(
  selectors: SelectorConfig = INLINE_SELECTORS
): TimeSlotCandidate[] {
  const rawElements = queryAllVisible(selectors.timeSlotSelectors);
  const matched: Array<{ el: HTMLElement; time: string; text: string }> = [];

  for (const el of rawElements) {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 32) continue;

    // 僅接受只包含單一時段（HH:MM）的卡片／按鈕，排除同時包住多個時段的外層容器
    const allTimeMatches = text.match(/\b\d{1,2}:\d{2}\b/g);
    if (!allTimeMatches || allTimeMatches.length !== 1) continue;

    const normalizedTime = normalizeTimeStr(allTimeMatches[0]);
    if (!normalizedTime) continue;

    matched.push({ el, time: normalizedTime, text });
  }

  // 若父子元素同時命中（例如 <button><span>12:00</span></button>），優先保留互動標籤（button/a/label/[role=button]）
  const deduped = matched.filter((item) => {
    const hasInteractiveAncestor = matched.some(
      (other) =>
        other.el !== item.el &&
        other.el.contains(item.el) &&
        /^(BUTTON|A|LABEL)$/.test(other.el.tagName)
    );
    if (hasInteractiveAncestor) return false;

    const hasInteractiveDescendant = matched.some(
      (other) =>
        other.el !== item.el &&
        item.el.contains(other.el) &&
        !/^(BUTTON|A|LABEL)$/.test(item.el.tagName)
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
      element: el,
    };
  });
}

function matchTimePreference(candidate: TimeSlotCandidate, pref: string): boolean {
  const normPrefTime = normalizeTimeStr(pref);
  if (normPrefTime) {
    return candidate.time === normPrefTime;
  }

  const lowerPref = pref.trim().toLowerCase();
  const mealRange = MEAL_PERIOD_RANGES.find((r) =>
    r.keywords.some((kw) => lowerPref.includes(kw))
  );
  if (mealRange) {
    const mins = timeToMinutes(candidate.time);
    return mins >= mealRange.startMin && mins <= mealRange.endMin;
  }

  return normalizeMatchText(candidate.text).includes(normalizeMatchText(pref));
}

async function selectPreferredTimeSlot(
  settings: QuickSelectSettings,
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: SelectorConfig = INLINE_SELECTORS
): Promise<StepResult> {
  const prefs = settings.preferredTimes.filter(Boolean);
  const allowAutoFirst = settings.autoSelectFirstAvailableTime;

  if (prefs.length === 0 && !allowAutoFirst) {
    return {
      step: 'time',
      status: 'skipped',
      detail: '未指定時段偏好且已關閉自動選時段，交由手動挑選',
    };
  }

  // 選完日期／桌型後 inline 可能非同步載入時段，先短暫等待時段元件出現
  let candidates = collectTimeSlotCandidates(selectors);
  if (candidates.length === 0) {
    callbacks.onStatus?.('⏳ 等待用餐時段載入...');
    await waitForVisibleElement(
      () => collectTimeSlotCandidates(selectors)[0]?.element ?? null,
      settings.humanPace ? 1800 : 120
    );
    candidates = collectTimeSlotCandidates(selectors);
  }

  if (candidates.length === 0) {
    return {
      step: 'time',
      status: prefs.length > 0 ? 'not_found' : 'skipped',
      detail:
        prefs.length > 0
          ? `找不到指定時段（${prefs.join(' / ')}）`
          : '頁面目前未出現用餐時段選項，已略過',
    };
  }

  const availableSlots = candidates.filter((c) => c.available);
  if (availableSlots.length === 0) {
    return {
      step: 'time',
      status: 'not_found',
      detail: `已找到 ${candidates.length} 個時段，但皆已額滿或不可選（${candidates.map((c) => c.time).join('、')}）`,
    };
  }

  // 1. 優先依使用者設定的偏好時段／餐期順序比對
  for (let i = 0; i < prefs.length; i += 1) {
    const pref = prefs[i];
    const hit = availableSlots.find((c) => matchTimePreference(c, pref));
    if (hit) {
      callbacks.onStatus?.(`⏳ 選取用餐時段 ${hit.time}...`);
      await humanClick(hit.element, actionOpts);
      await waitForDomSettled(220, 1000);
      return {
        step: 'time',
        status: i === 0 ? 'success' : 'fallback',
        detail:
          i === 0
            ? `已選取優先時段：${hit.time}`
            : `前序偏好時段不可選 → 已備援選取：${hit.time}`,
        matchedText: hit.time,
      };
    }
  }

  // 2. 若未指定時段（或指定時段皆已滿）且開啟自動選取第一個可訂時段
  if (allowAutoFirst) {
    const firstAvailable = availableSlots[0];
    callbacks.onStatus?.(`⏳ 自動選取可訂時段 ${firstAvailable.time}...`);
    await humanClick(firstAvailable.element, actionOpts);
    await waitForDomSettled(220, 1000);
    return {
      step: 'time',
      status: prefs.length === 0 ? 'success' : 'fallback',
      detail:
        prefs.length === 0
          ? `已自動選取第一個可訂時段：${firstAvailable.time}`
          : `指定時段（${prefs.join(' / ')}）皆不可選 → 已自動選取可訂時段：${firstAvailable.time}`,
      matchedText: firstAvailable.time,
    };
  }

  return {
    step: 'time',
    status: 'not_found',
    detail: `找不到指定時段（${prefs.join(' / ')}）`,
  };
}

/**
 * 單次手動觸發主流程：
 * 1. 合規安全檢查（CAPTCHA / OTP / 付款即停）
 * 2. 選大人人數 → 選小孩人數
 * 3. 選目標日期（必要時跨月切換）
 * 4. 依偏好順序選取桌型（無空位時自動備援）
 * 5. 選取用餐時段（依偏好時段／餐期，或自動挑第一個可訂時段；若選完時段後才顯示桌型則再補選一次桌型）
 * 6. 絕不自動送出最終訂位或付款
 */
export async function executeQuickSelectOnce(
  settings: QuickSelectSettings,
  callbacks: RunProgressCallbacks = {},
  selectors: SelectorConfig = INLINE_SELECTORS
): Promise<QuickSelectRunSummary> {
  const steps: StepResult[] = [];
  const actionOpts: HumanActionOptions = {
    humanPace: settings.humanPace,
    highlightTarget: settings.highlightTarget,
  };

  // Step 0: 合規守衛檢查
  const initialBlocker = detectSafetyBlocker();
  if (initialBlocker.blocked) {
    const reason = initialBlocker.reason || '偵測到驗證或付款步驟，已交由手動處理';
    steps.push({ step: 'safety', status: 'blocked', detail: reason });
    return {
      ok: false,
      blocked: true,
      blockerReason: reason,
      steps,
      headline: '🛑 偵測到驗證／付款，已交由手動',
    };
  }

  // Step 1: 選取大人數
  callbacks.onStatus?.(`⏳ 選取大人 ${settings.adults} 位...`);
  const adultRes = await selectPartyCount('adult', settings.adults, actionOpts, selectors);
  steps.push(adultRes);
  await waitNaturalPause(220, 380, settings.humanPace);

  // Step 2: 選取小孩數
  callbacks.onStatus?.(`⏳ 選取小孩 ${settings.kids} 位...`);
  const kidRes = await selectPartyCount('kid', settings.kids, actionOpts, selectors);
  steps.push(kidRes);
  await waitNaturalPause(240, 420, settings.humanPace);

  // Step 3: 選取用餐日期（含跨月翻頁）
  const dateRes = await selectTargetDate(settings, actionOpts, callbacks, selectors);
  steps.push(dateRes);
  if (dateRes.status === 'blocked') {
    return {
      ok: false,
      blocked: true,
      blockerReason: dateRes.detail,
      steps,
      headline: '🛑 偵測到驗證／付款，已交由手動',
    };
  }
  await waitNaturalPause(260, 450, settings.humanPace);

  // Step 4: 選取桌型（優先 + 備援）
  const postDateBlocker = detectSafetyBlocker();
  if (postDateBlocker.blocked) {
    const reason = postDateBlocker.reason || '偵測到驗證或付款步驟，已交由手動處理';
    steps.push({ step: 'safety', status: 'blocked', detail: reason });
    return {
      ok: false,
      blocked: true,
      blockerReason: reason,
      steps,
      headline: '🛑 偵測到驗證／付款，已交由手動',
    };
  }

  let seatingRes = await selectPreferredSeating(settings, actionOpts, callbacks, selectors);
  steps.push(seatingRes);

  // Step 5: 選取用餐時段（偏好時段／餐期，或自動選取第一個可訂時段）
  let timeRes: StepResult | null = null;
  if (settings.preferredTimes.length > 0 || settings.autoSelectFirstAvailableTime) {
    await waitNaturalPause(240, 400, settings.humanPace);
    timeRes = await selectPreferredTimeSlot(settings, actionOpts, callbacks, selectors);
    steps.push(timeRes);

    // 若該餐廳為「先選時段才展開桌型」版面，於成功選時段後再補選一次桌型
    if (
      seatingRes.status === 'not_found' &&
      (timeRes.status === 'success' || timeRes.status === 'fallback')
    ) {
      await waitNaturalPause(240, 380, settings.humanPace);
      const retrySeating = await selectPreferredSeating(settings, actionOpts, callbacks, selectors);
      if (retrySeating.status === 'success' || retrySeating.status === 'fallback') {
        seatingRes = retrySeating;
        const idx = steps.findIndex((s) => s.step === 'seating');
        if (idx >= 0) steps[idx] = retrySeating;
      }
    }
  }

  const succeededCount = steps.filter((s) => s.status === 'success' || s.status === 'fallback').length;
  const missingSteps = steps.filter((s) => s.status === 'not_found');
  const usedFallback = steps.some((s) => s.status === 'fallback');

  let headline = '✓ 快速選位完成';
  if (succeededCount === 0) {
    headline = '⚠️ 未找到可選目標';
  } else if (missingSteps.length > 0) {
    const labels: Record<StepResult['step'], string> = {
      safety: '驗證',
      adults: '大人',
      kids: '小孩',
      date: '日期',
      seating: '桌型',
      time: '時段',
    };
    headline = `⚠️ 部分完成（未找到：${missingSteps.map((s) => labels[s.step]).join('、')}）`;
  } else if (usedFallback && seatingRes.matchedText && seatingRes.status === 'fallback') {
    const timeSuffix = timeRes?.matchedText ? `・${timeRes.matchedText}` : '';
    headline = `✓ 已改選備援：${seatingRes.matchedText}${timeSuffix}`;
  } else {
    const timeLabel = timeRes?.matchedText ? `・${timeRes.matchedText}` : '';
    const seatLabel = seatingRes.matchedText ? `・${seatingRes.matchedText}` : '';
    const parsedDate = parseTargetDate(settings.targetDate);
    const dateShort = parsedDate ? `${parsedDate.month}/${parsedDate.day}` : settings.targetDate;
    headline = `✓ ${settings.adults}大${settings.kids}小・${dateShort}${timeLabel}${seatLabel}`;
  }

  return {
    ok: succeededCount > 0 && missingSteps.length === 0,
    blocked: false,
    steps,
    headline,
  };
}

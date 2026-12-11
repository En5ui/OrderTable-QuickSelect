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

export interface CalendarDayCandidate {
  key: string;
  label: string;
  element: HTMLElement;
}

function isCalendarDayCellAvailable(
  cell: HTMLElement,
  selectors: SelectorConfig = INLINE_SELECTORS
): boolean {
  if (isOutsideMonthCell(cell) || isElementDisabled(cell)) {
    return false;
  }

  const dataDisabled = cell.getAttribute('data-disabled');
  const dataAvailable = cell.getAttribute('data-available');
  const dataFull = cell.getAttribute('data-full');
  if (dataDisabled === 'true' || dataAvailable === 'false' || dataFull === 'true') {
    return false;
  }

  const cls = (cell.getAttribute('class') || '').toLowerCase();
  if (/\b(full|waitlist|booked|closed|past|muted|strike|line-through)\b/.test(cls)) {
    return false;
  }

  const aria = (cell.getAttribute('aria-label') || '').trim();
  const title = (cell.getAttribute('title') || '').trim();
  const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
  if (isUnavailableText(`${aria} ${title} ${text}`, selectors)) {
    return false;
  }

  if (cell.querySelector('s, del')) {
    return false;
  }

  const style = window.getComputedStyle(cell);
  const deco = `${style.textDecorationLine || ''} ${style.textDecoration || ''}`.toLowerCase();
  if (deco.includes('line-through') || style.cursor === 'not-allowed') {
    return false;
  }
  const opacity = parseFloat(style.opacity || '1');
  if (Number.isFinite(opacity) && opacity < 0.6) {
    return false;
  }

  return true;
}

function extractDayNumber(cell: HTMLElement): number | null {
  const dataDate = (cell.getAttribute('data-date') || '').trim();
  const isoMatch = dataDate.match(/\d{4}-\d{1,2}-(\d{1,2})$/);
  if (isoMatch) {
    const day = Number(isoMatch[1]);
    return day >= 1 && day <= 31 ? day : null;
  }

  const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 16) return null;
  const numMatch = text.match(/^0?(\d{1,2})(?:日)?(?:\s|$)/);
  if (!numMatch) return null;
  const day = Number(numMatch[1]);
  return day >= 1 && day <= 31 ? day : null;
}

function buildCalendarDayIdentity(
  cell: HTMLElement,
  displayedMonth: { year: number | null; month: number } | null
): { key: string; label: string } | null {
  const dataDate = (cell.getAttribute('data-date') || '').trim();
  if (dataDate) {
    return { key: dataDate, label: dataDate };
  }

  const day = extractDayNumber(cell);
  if (day === null) return null;

  if (displayedMonth) {
    const mm = String(displayedMonth.month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    if (displayedMonth.year) {
      const iso = `${displayedMonth.year}-${mm}-${dd}`;
      return { key: iso, label: iso };
    }
    return {
      key: `m${mm}-d${dd}`,
      label: `${displayedMonth.month}月${day}日`,
    };
  }

  return { key: `d${day}`, label: `${day}日` };
}

/**
 * 掃描目前日曆月份中所有「可點選」的日期儲存格（依 DOM 順序由早到晚）。
 */
export function collectAvailableCalendarDays(
  calendarRoot: ParentNode = document,
  selectors: SelectorConfig = INLINE_SELECTORS
): CalendarDayCandidate[] {
  const displayed = getDisplayedCalendarMonth(calendarRoot, selectors);
  const rawCells = queryAllVisible(selectors.calendarDayCells, calendarRoot);

  // 僅保留真正的日期儲存格（排除星期標題、按鈕箭頭等）
  const dayCells = rawCells.filter((cell) => {
    const dataDate = (cell.getAttribute('data-date') || '').trim();
    if (dataDate) return true;
    return extractDayNumber(cell) !== null;
  });

  // 父子去重：若 [role="gridcell"] 內含 <button>，只保留實際可點擊的內層或具 data-date 者
  const deduped = dayCells.filter((cell) => {
    const hasChildDay = dayCells.some(
      (other) => other !== cell && cell.contains(other)
    );
    return !hasChildDay;
  });

  const results: CalendarDayCandidate[] = [];
  const seenKeys = new Set<string>();

  for (const cell of deduped) {
    if (!isCalendarDayCellAvailable(cell, selectors)) continue;
    const identity = buildCalendarDayIdentity(cell, displayed);
    if (!identity || seenKeys.has(identity.key)) continue;
    seenKeys.add(identity.key);
    results.push({
      key: identity.key,
      label: identity.label,
      element: cell,
    });
  }

  return results;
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
      return {
        element: exactDataDate,
        available: isCalendarDayCellAvailable(exactDataDate, selectors),
      };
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
      return {
        element: cell,
        available: isCalendarDayCellAvailable(cell, selectors),
      };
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

async function ensureCalendarOpen(
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: SelectorConfig = INLINE_SELECTORS
): Promise<ParentNode> {
  let calendarRoot: ParentNode | null = getCalendarContainer(selectors);
  if (!calendarRoot) {
    const trigger = findDateTrigger(selectors);
    if (trigger) {
      callbacks.onStatus?.('⏳ 展開日曆中...');
      await humanClick(trigger, actionOpts);
      calendarRoot = await waitForVisibleElement(
        () => getCalendarContainer(selectors),
        actionOpts.humanPace ? 2200 : 250
      );
      await waitNaturalPause(180, 320, actionOpts.humanPace);
    }
  }
  return calendarRoot ?? document;
}

interface DateClickAttempt {
  status: 'selected' | 'unavailable' | 'not_found' | 'blocked';
  key?: string;
  label?: string;
  reason?: string;
}

async function trySelectSpecificDateOnCalendar(
  parsed: ParsedTargetDate,
  maxMonthSteps: number,
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: SelectorConfig = INLINE_SELECTORS
): Promise<DateClickAttempt> {
  const searchRoot = await ensureCalendarOpen(actionOpts, callbacks, selectors);

  for (let stepIdx = 0; stepIdx <= maxMonthSteps; stepIdx += 1) {
    const blocker = detectSafetyBlocker();
    if (blocker.blocked) {
      return {
        status: 'blocked',
        reason: blocker.reason || '偵測到驗證或付款步驟',
      };
    }

    const displayed = getDisplayedCalendarMonth(searchRoot, selectors);
    const monthDiff = displayed ? compareMonth(displayed, parsed) : 0;
    const currentMonthMatches = displayed ? monthDiff === 0 : true;

    const match = findMatchingDayCell(parsed, searchRoot, currentMonthMatches, selectors);
    if (match && (currentMonthMatches || parsed.isoDate)) {
      const label = parsed.isoDate || `${parsed.month}月${parsed.day}日`;
      const key =
        (match.element.getAttribute('data-date') || '').trim() || label;

      if (!match.available) {
        return {
          status: 'unavailable',
          key,
          label,
          reason: `${label}（不可選／已客滿）`,
        };
      }

      callbacks.onStatus?.(`⏳ 選取日期 ${parsed.month}/${parsed.day}...`);
      await humanClick(match.element, actionOpts);
      await waitForDomSettled(260, 1400);

      return {
        status: 'selected',
        key,
        label,
      };
    }

    if (stepIdx === maxMonthSteps) {
      break;
    }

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
    status: 'not_found',
    label: parsed.raw,
    reason: `${parsed.raw}（日曆範圍內未找到）`,
  };
}

/**
 * 「只要有位置的日期都可以」掃描器：
 * 從目前日曆月份起依序掃描第一個尚未試過的可選日期；若當月無可選日期，安全往後翻月（受 maxMonthSteps 限制）。
 */
async function trySelectNextAnyAvailableDateOnCalendar(
  triedKeys: Set<string>,
  maxMonthSteps: number,
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: SelectorConfig = INLINE_SELECTORS
): Promise<DateClickAttempt> {
  const searchRoot = await ensureCalendarOpen(actionOpts, callbacks, selectors);

  for (let stepIdx = 0; stepIdx <= maxMonthSteps; stepIdx += 1) {
    const blocker = detectSafetyBlocker();
    if (blocker.blocked) {
      return {
        status: 'blocked',
        reason: blocker.reason || '偵測到驗證或付款步驟',
      };
    }

    const availableDays = collectAvailableCalendarDays(searchRoot, selectors);
    const nextCandidate = availableDays.find((d) => !triedKeys.has(d.key));

    if (nextCandidate) {
      callbacks.onStatus?.(`⏳ 自動選取有位日期 ${nextCandidate.label}...`);
      await humanClick(nextCandidate.element, actionOpts);
      await waitForDomSettled(260, 1400);
      return {
        status: 'selected',
        key: nextCandidate.key,
        label: nextCandidate.label,
      };
    }

    if (stepIdx === maxMonthSteps) {
      break;
    }

    const nextArrow =
      queryFirstVisible(selectors.calendarNextMonthButtons, searchRoot) ??
      queryFirstVisible(selectors.calendarNextMonthButtons, document);

    if (!nextArrow || isElementDisabled(nextArrow)) {
      break;
    }

    callbacks.onStatus?.('⏳ 當月無可訂日期，切換至下一個月...');
    await humanClick(nextArrow, actionOpts);
    await waitForDomSettled(220, 1000);
    await waitNaturalPause(180, 320, actionOpts.humanPace);
  }

  return {
    status: 'not_found',
    reason: '在日曆範圍內找不到任何可預訂日期',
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

interface DateEvaluationOutcome {
  blocked: boolean;
  blockerReason?: string;
  seatingRes: StepResult;
  timeRes: StepResult | null;
  hasAvailableSlot: boolean;
}

async function evaluateSelectedDate(
  settings: QuickSelectSettings,
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: SelectorConfig
): Promise<DateEvaluationOutcome> {
  await waitNaturalPause(240, 420, settings.humanPace);

  const postDateBlocker = detectSafetyBlocker();
  if (postDateBlocker.blocked) {
    const reason = postDateBlocker.reason || '偵測到驗證或付款步驟，已交由手動處理';
    return {
      blocked: true,
      blockerReason: reason,
      seatingRes: { step: 'seating', status: 'blocked', detail: reason },
      timeRes: null,
      hasAvailableSlot: false,
    };
  }

  let seatingRes = await selectPreferredSeating(settings, actionOpts, callbacks, selectors);
  let timeRes: StepResult | null = null;

  if (settings.preferredTimes.length > 0 || settings.autoSelectFirstAvailableTime) {
    await waitNaturalPause(220, 380, settings.humanPace);
    timeRes = await selectPreferredTimeSlot(settings, actionOpts, callbacks, selectors);

    // 若該餐廳為「先選時段才展開桌型」版面，於成功選時段後再補選一次桌型
    if (
      seatingRes.status === 'not_found' &&
      (timeRes.status === 'success' || timeRes.status === 'fallback')
    ) {
      await waitNaturalPause(220, 360, settings.humanPace);
      const retrySeating = await selectPreferredSeating(settings, actionOpts, callbacks, selectors);
      if (retrySeating.status === 'success' || retrySeating.status === 'fallback') {
        seatingRes = retrySeating;
      }
    }
  }

  // 若頁面有時段列表且為 not_found，代表該日期沒有符合條件的可訂時段
  const timeMissing = timeRes !== null && timeRes.status === 'not_found';
  const hasAvailableSlot = !timeMissing;

  return {
    blocked: false,
    seatingRes,
    timeRes,
    hasAvailableSlot,
  };
}

function formatShortDateLabel(raw: string | undefined): string {
  if (!raw) return '';
  const parsed = parseTargetDate(raw);
  if (parsed) return `${parsed.month}/${parsed.day}`;
  return raw;
}

/**
 * 單次手動觸發主流程：
 * 1. 合規安全檢查（CAPTCHA / OTP / 付款即停）
 * 2. 選大人人數 → 選小孩人數
 * 3. 依模式選取日期：
 *    - specific：依複選日期優先順序逐一嘗試；遇滿位自動跳下一個日期，可選擇備援改選第一個有空位的日期
 *    - any_available：由目前日曆月份起自動掃描第一個有空位的日期（支援跨月，受 maxMonthSteps / maxDateProbes 保護）
 * 4. 針對選中的日期選取桌型（優先 + 備援）與用餐時段（偏好或第一個可訂時段）
 * 5. 若某個可點日期點完後當日所有時段皆額滿，自動試探下一個候選日期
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

  // Step 3 + 4 + 5: 日期（複選優先 / 只要有位置都可以）＋ 桌型 ＋ 用餐時段
  const triedDateKeys = new Set<string>();
  const skippedDateReasons: string[] = [];
  const maxDateProbes = Math.max(1, settings.maxDateProbes || 6);
  let probesUsed = 0;

  let finalDateRes: StepResult | null = null;
  let finalSeatingRes: StepResult | null = null;
  let finalTimeRes: StepResult | null = null;
  let lockedAvailableDate = false;

  const candidateDateStrings =
    settings.dateMode === 'specific'
      ? settings.targetDates.length > 0
        ? settings.targetDates
        : settings.targetDate
          ? [settings.targetDate]
          : []
      : [];

  // Phase A: specific 模式下依複選日期優先順序嘗試
  for (let i = 0; i < candidateDateStrings.length; i += 1) {
    const rawDate = candidateDateStrings[i];
    const parsed = parseTargetDate(rawDate);
    if (!parsed) {
      skippedDateReasons.push(`${rawDate}（格式錯誤）`);
      continue;
    }

    const attempt = await trySelectSpecificDateOnCalendar(
      parsed,
      settings.maxMonthSteps,
      actionOpts,
      callbacks,
      selectors
    );

    if (attempt.status === 'blocked') {
      const reason = attempt.reason || '偵測到驗證或付款步驟';
      steps.push({ step: 'date', status: 'blocked', detail: reason });
      return {
        ok: false,
        blocked: true,
        blockerReason: reason,
        steps,
        headline: '🛑 偵測到驗證／付款，已交由手動',
      };
    }

    if (attempt.key) triedDateKeys.add(attempt.key);

    if (attempt.status !== 'selected') {
      skippedDateReasons.push(attempt.reason || `${rawDate}（不可選）`);
      continue;
    }

    probesUsed += 1;
    const chosenLabel = attempt.label || rawDate;
    const evalOutcome = await evaluateSelectedDate(settings, actionOpts, callbacks, selectors);

    if (evalOutcome.blocked) {
      const reason = evalOutcome.blockerReason || '偵測到驗證或付款步驟';
      steps.push({ step: 'safety', status: 'blocked', detail: reason });
      return {
        ok: false,
        blocked: true,
        blockerReason: reason,
        steps,
        headline: '🛑 偵測到驗證／付款，已交由手動',
      };
    }

    const isPrimaryDate = i === 0 && skippedDateReasons.length === 0;
    finalDateRes = {
      step: 'date',
      status: isPrimaryDate ? 'success' : 'fallback',
      detail: isPrimaryDate
        ? `已選取用餐日期：${chosenLabel}`
        : `${skippedDateReasons.join('、')} → 已改選優先日期：${chosenLabel}`,
      matchedText: chosenLabel,
    };
    finalSeatingRes = evalOutcome.seatingRes;
    finalTimeRes = evalOutcome.timeRes;

    const hasMoreSpecificDates = i < candidateDateStrings.length - 1;
    const canProbeMore =
      probesUsed < maxDateProbes && (hasMoreSpecificDates || settings.fallbackToAnyAvailableDate);

    if (evalOutcome.hasAvailableSlot || !canProbeMore) {
      lockedAvailableDate = evalOutcome.hasAvailableSlot;
      break;
    }

    // 該日期雖可點但當日所有時段皆額滿，繼續試下一個候選日期
    skippedDateReasons.push(`${chosenLabel}（當日無可訂時段）`);
  }

  // Phase B: 「只要有位置的日期都可以」模式，或 specific 模式的自動備援
  const shouldScanAnyAvailable =
    !lockedAvailableDate &&
    (settings.dateMode === 'any_available' || settings.fallbackToAnyAvailableDate);

  if (shouldScanAnyAvailable) {
    while (probesUsed < maxDateProbes) {
      const attempt = await trySelectNextAnyAvailableDateOnCalendar(
        triedDateKeys,
        settings.maxMonthSteps,
        actionOpts,
        callbacks,
        selectors
      );

      if (attempt.status === 'blocked') {
        const reason = attempt.reason || '偵測到驗證或付款步驟';
        steps.push({ step: 'date', status: 'blocked', detail: reason });
        return {
          ok: false,
          blocked: true,
          blockerReason: reason,
          steps,
          headline: '🛑 偵測到驗證／付款，已交由手動',
        };
      }

      if (attempt.status !== 'selected') {
        break;
      }

      if (attempt.key) triedDateKeys.add(attempt.key);
      probesUsed += 1;

      const chosenLabel = attempt.label || '可訂日期';
      const evalOutcome = await evaluateSelectedDate(settings, actionOpts, callbacks, selectors);

      if (evalOutcome.blocked) {
        const reason = evalOutcome.blockerReason || '偵測到驗證或付款步驟';
        steps.push({ step: 'safety', status: 'blocked', detail: reason });
        return {
          ok: false,
          blocked: true,
          blockerReason: reason,
          steps,
          headline: '🛑 偵測到驗證／付款，已交由手動',
        };
      }

      const isAnyMode = settings.dateMode === 'any_available';
      finalDateRes = {
        step: 'date',
        status: isAnyMode ? 'success' : 'fallback',
        detail: isAnyMode
          ? skippedDateReasons.length > 0
            ? `${skippedDateReasons.join('、')} → 已自動選取有位日期：${chosenLabel}`
            : `已自動選取有位日期：${chosenLabel}`
          : skippedDateReasons.length > 0
            ? `${skippedDateReasons.join('、')} → 已自動備援有位日期：${chosenLabel}`
            : `已自動備援有位日期：${chosenLabel}`,
        matchedText: chosenLabel,
      };
      finalSeatingRes = evalOutcome.seatingRes;
      finalTimeRes = evalOutcome.timeRes;

      if (evalOutcome.hasAvailableSlot) {
        lockedAvailableDate = true;
        break;
      }

      skippedDateReasons.push(`${chosenLabel}（當日無可訂時段）`);
    }
  }

  // 若完全沒找到任何可選日期，仍嘗試目前頁面的桌型與時段（避免空白步驟報告）
  if (!finalDateRes) {
    finalDateRes = {
      step: 'date',
      status: 'not_found',
      detail:
        skippedDateReasons.length > 0
          ? `找不到可預訂日期（${skippedDateReasons.join('、')}）`
          : '在日曆範圍內找不到任何可預訂日期',
    };
    const fallbackEval = await evaluateSelectedDate(settings, actionOpts, callbacks, selectors);
    if (fallbackEval.blocked) {
      const reason = fallbackEval.blockerReason || '偵測到驗證或付款步驟';
      steps.push({ step: 'safety', status: 'blocked', detail: reason });
      return {
        ok: false,
        blocked: true,
        blockerReason: reason,
        steps,
        headline: '🛑 偵測到驗證／付款，已交由手動',
      };
    }
    finalSeatingRes = fallbackEval.seatingRes;
    finalTimeRes = fallbackEval.timeRes;
  }

  steps.push(finalDateRes);
  if (finalSeatingRes) steps.push(finalSeatingRes);
  if (finalTimeRes) steps.push(finalTimeRes);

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
  } else if (usedFallback && finalDateRes.status === 'fallback' && finalDateRes.matchedText) {
    const dateShort = formatShortDateLabel(finalDateRes.matchedText);
    const timeSuffix = finalTimeRes?.matchedText ? `・${finalTimeRes.matchedText}` : '';
    const seatSuffix = finalSeatingRes?.matchedText ? `・${finalSeatingRes.matchedText}` : '';
    headline = `✓ 已改選有位日期：${dateShort}${timeSuffix}${seatSuffix}`;
  } else if (usedFallback && finalSeatingRes?.matchedText && finalSeatingRes.status === 'fallback') {
    const timeSuffix = finalTimeRes?.matchedText ? `・${finalTimeRes.matchedText}` : '';
    headline = `✓ 已改選備援：${finalSeatingRes.matchedText}${timeSuffix}`;
  } else {
    const dateShort = formatShortDateLabel(finalDateRes.matchedText || settings.targetDate);
    const timeLabel = finalTimeRes?.matchedText ? `・${finalTimeRes.matchedText}` : '';
    const seatLabel = finalSeatingRes?.matchedText ? `・${finalSeatingRes.matchedText}` : '';
    headline = `✓ ${settings.adults}大${settings.kids}小・${dateShort}${timeLabel}${seatLabel}`;
  }

  return {
    ok: succeededCount > 0 && missingSteps.length === 0,
    blocked: false,
    steps,
    headline,
  };
}

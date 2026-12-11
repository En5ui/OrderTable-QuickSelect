import type { ParsedTargetDate, QuickSelectSettings, SelectorConfig } from './types';

export const STORAGE_KEY = 'ordertable_inline_quickselect_settings_v1';
export const UI_ROOT_ATTR = 'data-ot-quickselect-ui';

export const DEFAULT_SETTINGS: QuickSelectSettings = {
  adults: 2,
  kids: 0,
  dateMode: 'specific',
  targetDates: ['2027-02-06'],
  targetDate: '2027-02-06',
  fallbackToAnyAvailableDate: true,
  maxDateProbes: 6,
  seatingPreferences: ['板前(吧台)座位', '一般座位'],
  preferredTimes: [],
  autoSelectFirstAvailableTime: true,
  humanPace: true,
  highlightTarget: true,
  maxMonthSteps: 12,
  monitorIntervalSeconds: 60,
  monitorSoundEnabled: true,
  monitorNotifyEnabled: true,
  monitorMaxChecks: 40,
};

/**
 * inline 線上訂位頁面（https://inline.app/booking/*）集中化選擇器設定。
 * 若 inline 改版，優先修改此物件與 docs/SELECTOR_TUNING.md 對應段落即可。
 */
export const INLINE_SELECTORS: SelectorConfig = {
  quickFillAnchors: {
    tmRootId: 'ordertable-tm-root',
    chromeFabId: 'ordertable-quickfill-fab',
    buttonTextKeywords: ['一鍵填表', 'Alt+Q'],
  },
  adultSelectors: [
    '#adult-picker',
    'select[data-cy*="adult" i]',
    'select[name*="adult" i]',
    'select[id*="adult" i]',
    'select[aria-label*="大人"]',
    'select[aria-label*="人數"]',
    'select[aria-label*="adult" i]',
    '[data-cy*="adult-picker" i]',
    '[data-testid*="adult" i]',
    'button[aria-label*="大人"]',
    'button[aria-label*="人數"]',
  ],
  kidSelectors: [
    '#kid-picker',
    '#child-picker',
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
    'button[aria-label*="兒童"]',
  ],
  datePickerTriggers: [
    '#date-picker',
    '[data-cy="date-picker"]',
    '[data-testid*="date-picker" i]',
    'button[aria-label*="日期"]',
    'button[aria-label*="date" i]',
    'input[aria-label*="日期"]',
    '[class*="date-picker" i] button',
    '[class*="datePicker" i]',
  ],
  calendarContainers: [
    '[data-cy="bt-calendar"]',
    '[data-cy*="calendar" i]',
    '[data-testid*="calendar" i]',
    '[role="dialog"][aria-label*="日曆"]',
    '[role="grid"]',
    '.react-datepicker',
    '[class*="calendar" i]',
  ],
  calendarMonthHeaders: [
    '[data-cy="bt-cal-month"]',
    '[data-cy*="month" i]',
    '[class*="calendar" i] [class*="month" i]',
    '[class*="calendar" i] [class*="header" i]',
    '.react-datepicker__current-month',
    '[role="heading"]',
    'caption',
  ],
  calendarNextMonthButtons: [
    '[data-cy="bt-cal-next"]',
    '[data-cy*="next-month" i]',
    'button[aria-label*="下個月"]',
    'button[aria-label*="下一個月"]',
    'button[aria-label*="next month" i]',
    'button[aria-label*="Next" i]',
    '.react-datepicker__navigation--next',
    '[class*="calendar" i] button[class*="next" i]',
  ],
  calendarPrevMonthButtons: [
    '[data-cy="bt-cal-prev"]',
    '[data-cy*="prev-month" i]',
    'button[aria-label*="上個月"]',
    'button[aria-label*="上一個月"]',
    'button[aria-label*="previous month" i]',
    'button[aria-label*="Prev" i]',
    '.react-datepicker__navigation--previous',
    '[class*="calendar" i] button[class*="prev" i]',
  ],
  calendarDayCells: [
    '[data-cy="bt-cal-day"]',
    '[data-date]',
    '[role="gridcell"] button',
    '[role="gridcell"]',
    '.react-datepicker__day',
    '[class*="calendar" i] button',
    '[class*="calendar" i] [class*="day" i]',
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
    'button',
    'label',
  ],
  timeSlotSelectors: [
    '[data-cy="book-now-time-slot-box"]',
    '[data-cy*="time-slot" i]',
    'button[data-cy*="time" i]',
    '[data-testid*="time-slot" i]',
    'button.time-slot',
    '.time-slot',
    '[class*="time-slot" i]',
    '[class*="timeSlot" i]',
    '[role="button"]',
    '[role="radio"]',
    'button',
    'label',
    'a',
  ],
  unavailableKeywords: [
    '已滿',
    '客滿',
    '額滿',
    '無空位',
    '無法預訂',
    '不可預訂',
    '暫無座位',
    '售罄',
    '候補',
    '公休',
    '休息',
    'full',
    'sold out',
    'unavailable',
    'waitlist',
  ],
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function normalizeStringList(raw: unknown, fallback: string[] = []): string[] {
  if (Array.isArray(raw)) {
    const cleaned = raw.map((item) => String(item).trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned : [...fallback];
  }
  if (typeof raw === 'string') {
    const cleaned = raw
      .split(/[\n,，、]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned : [...fallback];
  }
  return [...fallback];
}

function dedupeList(items: string[]): string[] {
  return Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)));
}

export function normalizeSettings(raw: Partial<QuickSelectSettings> | null | undefined): QuickSelectSettings {
  const source = raw ?? {};
  const dateMode = source.dateMode === 'any_available' ? 'any_available' : 'specific';

  let targetDates: string[];
  if (Array.isArray(source.targetDates)) {
    targetDates = dedupeList(source.targetDates.map(String));
  } else if (typeof source.targetDate === 'string' && source.targetDate.trim()) {
    targetDates = dedupeList(normalizeStringList(source.targetDate, []));
  } else {
    targetDates = [...DEFAULT_SETTINGS.targetDates];
  }

  if (dateMode === 'specific' && targetDates.length === 0 && !source.fallbackToAnyAvailableDate) {
    targetDates = [...DEFAULT_SETTINGS.targetDates];
  }

  return {
    adults: clampInt(source.adults, 1, 20, DEFAULT_SETTINGS.adults),
    kids: clampInt(source.kids, 0, 20, DEFAULT_SETTINGS.kids),
    dateMode,
    targetDates,
    targetDate: targetDates[0] || '',
    fallbackToAnyAvailableDate:
      typeof source.fallbackToAnyAvailableDate === 'boolean'
        ? source.fallbackToAnyAvailableDate
        : DEFAULT_SETTINGS.fallbackToAnyAvailableDate,
    maxDateProbes: clampInt(source.maxDateProbes, 1, 20, DEFAULT_SETTINGS.maxDateProbes),
    seatingPreferences: normalizeStringList(
      source.seatingPreferences,
      DEFAULT_SETTINGS.seatingPreferences
    ),
    preferredTimes: normalizeStringList(source.preferredTimes, []),
    autoSelectFirstAvailableTime:
      typeof source.autoSelectFirstAvailableTime === 'boolean'
        ? source.autoSelectFirstAvailableTime
        : DEFAULT_SETTINGS.autoSelectFirstAvailableTime,
    humanPace: typeof source.humanPace === 'boolean' ? source.humanPace : DEFAULT_SETTINGS.humanPace,
    highlightTarget:
      typeof source.highlightTarget === 'boolean'
        ? source.highlightTarget
        : DEFAULT_SETTINGS.highlightTarget,
    maxMonthSteps: clampInt(source.maxMonthSteps, 1, 24, DEFAULT_SETTINGS.maxMonthSteps),
    // 可自訂秒數（最低保護下限 15 秒，最高 3600 秒）；向下相容舊版 monitorIntervalMinutes
    monitorIntervalSeconds: clampInt(
      typeof source.monitorIntervalSeconds === 'number' && Number.isFinite(source.monitorIntervalSeconds)
        ? source.monitorIntervalSeconds
        : typeof source.monitorIntervalMinutes === 'number' && Number.isFinite(source.monitorIntervalMinutes)
          ? source.monitorIntervalMinutes * 60
          : DEFAULT_SETTINGS.monitorIntervalSeconds,
      15,
      3600,
      DEFAULT_SETTINGS.monitorIntervalSeconds
    ),
    monitorSoundEnabled:
      typeof source.monitorSoundEnabled === 'boolean'
        ? source.monitorSoundEnabled
        : DEFAULT_SETTINGS.monitorSoundEnabled,
    monitorNotifyEnabled:
      typeof source.monitorNotifyEnabled === 'boolean'
        ? source.monitorNotifyEnabled
        : DEFAULT_SETTINGS.monitorNotifyEnabled,
    monitorMaxChecks: clampInt(source.monitorMaxChecks, 1, 120, DEFAULT_SETTINGS.monitorMaxChecks),
  };
}

export function loadSettings(): QuickSelectSettings {
  try {
    if (typeof GM_getValue === 'function') {
      const saved = GM_getValue<unknown>(STORAGE_KEY, null);
      if (saved && typeof saved === 'object') {
        return normalizeSettings(saved as Partial<QuickSelectSettings>);
      }
      if (typeof saved === 'string' && saved.trim()) {
        return normalizeSettings(JSON.parse(saved) as Partial<QuickSelectSettings>);
      }
    }
  } catch {
    // 退回 localStorage
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return normalizeSettings(JSON.parse(raw) as Partial<QuickSelectSettings>);
    }
  } catch {
    // 忽略儲存空間讀取錯誤
  }

  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(partial: Partial<QuickSelectSettings>): QuickSelectSettings {
  const merged = normalizeSettings({ ...loadSettings(), ...partial });
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(STORAGE_KEY, merged);
    }
  } catch {
    // ignore GM storage error
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // ignore localStorage error
  }
  return merged;
}

/**
 * 解析目標日期字串，支援：
 * - ISO 格式：2027-02-06、2027/2/6
 * - 中文顯示格式：2027年2月6日、2月6日
 * - 短斜線格式：2/6、02/06
 */
export function parseTargetDate(input: string): ParsedTargetDate | null {
  const raw = (input || '').trim();
  if (!raw) return null;

  let year: number | null = null;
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

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const isoDate = year ? `${year}-${mm}-${dd}` : null;

  const labelPatterns = [
    `${month}月${day}日`,
    `${mm}月${dd}日`,
    `${month}/${day}`,
    `${mm}/${dd}`,
    ...(isoDate ? [isoDate, `${year}/${month}/${day}`, `${year}年${month}月${day}日`] : []),
  ];

  return {
    raw,
    year,
    month,
    day,
    isoDate,
    labelPatterns,
  };
}

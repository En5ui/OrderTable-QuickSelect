export type DateSelectionMode = 'specific' | 'any_available';

export interface QuickSelectSettings {
  /** 用餐大人數（例：2） */
  adults: number;
  /** 用餐小孩數（例：0） */
  kids: number;
  /** 日期選擇模式：specific（依複選日期優先順序）或 any_available（只要有位置的日期都可以） */
  dateMode: DateSelectionMode;
  /** 複選目標日期清單（依優先順序，例：["2027-02-06", "2027-02-07"]；亦支援 "2月6日"） */
  targetDates: string[];
  /** 向下相容欄位：等同於 targetDates[0] */
  targetDate: string;
  /** 在 specific 模式下，若所有指定日期皆無空位，是否自動備援改選第一個有空位的日期 */
  fallbackToAnyAvailableDate: boolean;
  /** 單次點擊最多試探幾個候選日期（避免連續翻點過多天） */
  maxDateProbes: number;
  /** 桌型偏好順序，由高到低；若前項不可選則自動備援下一項 */
  seatingPreferences: string[];
  /** 可選：偏好時段或餐期清單（例：["中午", "12:00", "18:00"]）；未命中時可自動選第一個可訂時段 */
  preferredTimes: string[];
  /** 未指定時段或指定時段已滿時，是否自動選取第一個可訂時段（預設開啟） */
  autoSelectFirstAvailableTime: boolean;
  /** 是否啟用貼近人類的自然操作間隔與逐字輸入節奏 */
  humanPace: boolean;
  /** 點擊或選取前是否顯示藍色外框可視化提示 */
  highlightTarget: boolean;
  /** 跨月翻頁最大步數上限（防止異常頁面無窮翻月） */
  maxMonthSteps: number;
  /** 空位監測基準秒數（可自訂秒數，最低 15 秒、最高 3600 秒，實際會加上 0–25% 隨機抖動） */
  monitorIntervalSeconds: number;
  /** 向下相容舊版設定（分鐘） */
  monitorIntervalMinutes?: number;
  /** 監測找到空位時是否播放提醒音效 */
  monitorSoundEnabled: boolean;
  /** 監測找到空位時是否發送桌面通知 */
  monitorNotifyEnabled: boolean;
  /** 單次啟動監測最多檢查次數上限（防止忘記關分頁無限執行） */
  monitorMaxChecks: number;
}

export interface SafetyBlockerResult {
  blocked: boolean;
  category?: 'captcha' | 'otp' | 'payment' | 'rate_limit';
  reason?: string;
  element?: Element | null;
}

export type StepStatus = 'success' | 'fallback' | 'skipped' | 'not_found' | 'blocked';

export interface StepResult {
  step: 'safety' | 'adults' | 'kids' | 'date' | 'seating' | 'time';
  status: StepStatus;
  detail: string;
  matchedText?: string;
}

export interface QuickSelectRunSummary {
  ok: boolean;
  blocked: boolean;
  blockerReason?: string;
  steps: StepResult[];
  headline: string;
}

export interface SelectorConfig {
  /** 既有「一鍵填表 (Alt+Q)」浮動列／按鈕偵測規則 */
  quickFillAnchors: {
    tmRootId: string;
    chromeFabId: string;
    buttonTextKeywords: string[];
  };
  /** 大人人數選擇器（原生 select 或自訂觸發按鈕） */
  adultSelectors: string[];
  /** 小孩人數選擇器（原生 select 或自訂觸發按鈕） */
  kidSelectors: string[];
  /** 日期選擇器觸發按鈕 */
  datePickerTriggers: string[];
  /** 日曆容器 */
  calendarContainers: string[];
  /** 日曆目前月份標題 */
  calendarMonthHeaders: string[];
  /** 日曆下個月按鈕 */
  calendarNextMonthButtons: string[];
  /** 日曆上個月按鈕 */
  calendarPrevMonthButtons: string[];
  /** 日曆日期儲存格 */
  calendarDayCells: string[];
  /** 桌型／座位區塊或選項按鈕 */
  seatingOptionSelectors: string[];
  /** 時段按鈕／卡片選擇器 */
  timeSlotSelectors: string[];
  /** 代表不可選／客滿／售罄的文字關鍵字 */
  unavailableKeywords: string[];
}

export interface ParsedTargetDate {
  raw: string;
  year: number | null;
  month: number;
  day: number;
  isoDate: string | null;
  labelPatterns: string[];
}

export interface DebugApi {
  version: string;
  getSettings: () => QuickSelectSettings;
  saveSettings: (partial: Partial<QuickSelectSettings>) => QuickSelectSettings;
  getSelectors: () => SelectorConfig;
  detectSafetyBlocker: () => SafetyBlockerResult;
  findAnchor: () => {
    mode: 'tm_root' | 'floating_anchor' | 'standalone';
    anchorElement: HTMLElement | null;
  };
  inspectElements: () => {
    adultControl: HTMLElement | null;
    kidControl: HTMLElement | null;
    dateTrigger: HTMLElement | null;
    calendarVisible: boolean;
    seatingCandidates: Array<{ text: string; available: boolean; element: HTMLElement }>;
    timeSlotCandidates: Array<{
      time: string;
      text: string;
      available: boolean;
      reason?: string;
      element: HTMLElement;
    }>;
  };
  humanActions: {
    humanClick: (el: HTMLElement) => Promise<void>;
    humanType: (el: HTMLInputElement | HTMLTextAreaElement, value: string) => Promise<void>;
    humanSelect: (
      el: HTMLSelectElement,
      matcher: (opt: HTMLOptionElement) => boolean
    ) => Promise<{ selected: boolean; label?: string; value?: string }>;
  };
  runQuickSelect: () => Promise<QuickSelectRunSummary>;
}

declare global {
  const __APP_VERSION__: string | undefined;

  function GM_getValue<T = unknown>(key: string, defaultValue?: T): T;
  function GM_setValue(key: string, value: unknown): void;
  function GM_registerMenuCommand(name: string, callback: () => void): void;
  function GM_notification(details: {
    title?: string;
    text: string;
    silent?: boolean;
    timeout?: number;
    onclick?: () => void;
  }): void;

  interface Window {
    __INLINE_QUICK_SELECT__?: DebugApi;
  }
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, parseTargetDate } from '../src/config';
import {
  detectSafetyBlocker,
  humanClick,
  humanSelect,
  humanType,
} from '../src/humanActions';
import {
  executeQuickSelectOnce,
  parseCalendarMonthHeader,
} from '../src/inlineSelectors';
import {
  MIN_MONITOR_INTERVAL_MS,
  computeNextGentleDelayMs,
  createGentleMonitor,
} from '../src/monitor';
import { bootstrapQuickSelect, type BootstrapHandle } from '../src/index';
import { BAR_ID, findQuickFillAnchor } from '../src/ui';

describe('Date and month parsers', () => {
  it('parses ISO and Chinese date formats', () => {
    expect(parseTargetDate('2027-02-06')).toMatchObject({
      year: 2027,
      month: 2,
      day: 6,
      isoDate: '2027-02-06',
    });
    expect(parseTargetDate('2月6日')).toMatchObject({
      year: null,
      month: 2,
      day: 6,
      isoDate: null,
    });
  });

  it('parses Chinese and English calendar month headers', () => {
    expect(parseCalendarMonthHeader('2027年2月')).toEqual({ year: 2027, month: 2 });
    expect(parseCalendarMonthHeader('February 2027')).toEqual({ year: 2027, month: 2 });
    expect(parseCalendarMonthHeader('2027 / 02')).toEqual({ year: 2027, month: 2 });
  });
});

describe('humanActions', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('dispatches full browser pointer/mouse/focus/click sequence in humanClick', async () => {
    const btn = document.createElement('button');
    btn.textContent = '確認';
    const scrollSpy = vi.fn();
    btn.scrollIntoView = scrollSpy;
    document.body.appendChild(btn);

    const events: string[] = [];
    for (const ev of [
      'pointerover',
      'mouseover',
      'pointerdown',
      'mousedown',
      'focus',
      'pointerup',
      'mouseup',
      'click',
    ]) {
      btn.addEventListener(ev, () => events.push(ev));
    }

    await humanClick(btn, { humanPace: false, highlightTarget: true, highlightMs: 10 });

    expect(scrollSpy).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'center',
      inline: 'nearest',
    });
    expect(events).toEqual([
      'pointerover',
      'mouseover',
      'pointerdown',
      'mousedown',
      'focus',
      'pointerup',
      'mouseup',
      'click',
    ]);
  });

  it('types character by character and fires input/change/blur in humanType', async () => {
    const input = document.createElement('input');
    input.scrollIntoView = vi.fn();
    document.body.appendChild(input);

    const log: string[] = [];
    input.addEventListener('keydown', (e) => log.push(`kd:${e.key}`));
    input.addEventListener('input', () => log.push(`in:${input.value}`));
    input.addEventListener('keyup', (e) => log.push(`ku:${e.key}`));
    input.addEventListener('change', () => log.push('change'));
    input.addEventListener('blur', () => log.push('blur'));

    await humanType(input, '09', { humanPace: false, highlightTarget: false });

    expect(input.value).toBe('09');
    expect(log).toEqual([
      'kd:0',
      'in:0',
      'ku:0',
      'kd:9',
      'in:09',
      'ku:9',
      'change',
      'blur',
    ]);
  });

  it('dispatches input and change on native <select> in humanSelect', async () => {
    const sel = document.createElement('select');
    sel.scrollIntoView = vi.fn();
    sel.innerHTML = `
      <option value="1">1位大人</option>
      <option value="2">2位大人</option>
    `;
    document.body.appendChild(sel);

    const fired: string[] = [];
    sel.addEventListener('input', () => fired.push('input'));
    sel.addEventListener('change', () => fired.push('change'));
    sel.addEventListener('blur', () => fired.push('blur'));

    const res = await humanSelect(sel, (o) => o.value === '2', {
      humanPace: false,
      highlightTarget: false,
    });

    expect(res).toEqual({ selected: true, label: '2位大人', value: '2' });
    expect(sel.value).toBe('2');
    expect(fired).toEqual(['input', 'change', 'blur']);
  });

  it('detects CAPTCHA, OTP, and credit card blockers', () => {
    document.body.innerHTML = `<div class="cf-turnstile">verify</div>`;
    expect(detectSafetyBlocker().category).toBe('captcha');

    document.body.innerHTML = `<input type="text" placeholder="請輸入簡訊驗證碼" />`;
    expect(detectSafetyBlocker().category).toBe('otp');

    document.body.innerHTML = `<input type="text" placeholder="請輸入信用卡卡號" />`;
    expect(detectSafetyBlocker().category).toBe('payment');
  });
});

describe('UI mounting above QuickFill (Alt+Q)', () => {
  let handle: BootstrapHandle | null = null;

  beforeEach(() => {
    document.body.innerHTML = '';
    window.localStorage.clear();
  });

  afterEach(() => {
    handle?.dispose();
    handle = null;
  });

  it('inserts QuickSelect directly above the QuickFill bar inside #ordertable-tm-root', () => {
    document.body.innerHTML = `
      <div id="ordertable-tm-root">
        <div id="qf-panel" style="display:none;"></div>
        <div id="qf-bar">
          <button type="button">⚡ 一鍵填表 (Alt+Q)</button>
          <button type="button">⚙️</button>
        </div>
      </div>
    `;

    handle = bootstrapQuickSelect();

    const tmRoot = document.getElementById('ordertable-tm-root')!;
    const qsBar = document.getElementById(BAR_ID)!;
    const qfBar = document.getElementById('qf-bar')!;

    expect(qsBar.parentElement).toBe(tmRoot);
    expect(qsBar.nextElementSibling).toBe(qfBar);
    expect(document.querySelectorAll(`#${BAR_ID}`).length).toBe(1);
  });

  it('relocates without duplicating when #ordertable-tm-root renders late', () => {
    handle = bootstrapQuickSelect();
    expect(findQuickFillAnchor().mode).toBe('standalone');
    expect(document.querySelectorAll(`#${BAR_ID}`).length).toBe(1);

    // 模擬 SPA 延遲插入 OrderTable-QuickFill
    const tmRoot = document.createElement('div');
    tmRoot.id = 'ordertable-tm-root';
    tmRoot.innerHTML = `
      <div id="qf-bar">
        <button type="button">⚡ 一鍵填表 (Alt+Q)</button>
      </div>
    `;
    document.body.appendChild(tmRoot);

    const relocated = handle.ui.mountOrRelocate();
    expect(relocated.mode).toBe('tm_root');
    expect(document.querySelectorAll(`#${BAR_ID}`).length).toBe(1);
    expect(document.getElementById(BAR_ID)?.parentElement).toBe(tmRoot);
  });
});

describe('executeQuickSelectOnce on simulated inline booking page', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  function mountSimulatedInlinePage(options: { counterFull: boolean }) {
    document.body.innerHTML = `
      <main>
        <select id="adult-picker">
          <option value="1">1位大人</option>
          <option value="2">2位大人</option>
          <option value="3">3位大人</option>
        </select>
        <select id="kid-picker">
          <option value="0">0位小孩</option>
          <option value="1">1位小孩</option>
        </select>
        <button id="date-picker" type="button">選擇日期</button>
        <div data-cy="bt-calendar" style="display:none;">
          <div data-cy="bt-cal-month">2027年1月</div>
          <button data-cy="bt-cal-prev" type="button">上一月</button>
          <button data-cy="bt-cal-next" type="button">下一月</button>
          <div id="days-grid">
            <button data-cy="bt-cal-day" data-date="2027-01-15" type="button">15</button>
          </div>
        </div>
        <div data-cy="seat-selector">
          <button type="button" id="seat-counter" ${options.counterFull ? 'disabled' : ''}>
            ${options.counterFull ? '板前(吧台)座位 (已滿)' : '板前(吧台)座位'}
          </button>
          <button type="button" id="seat-normal">一般座位</button>
        </div>
      </main>
    `;

    // 模擬點擊日曆展開與翻月
    const dateBtn = document.getElementById('date-picker')!;
    const cal = document.querySelector<HTMLElement>('[data-cy="bt-calendar"]')!;
    const monthHeader = document.querySelector<HTMLElement>('[data-cy="bt-cal-month"]')!;
    const nextBtn = document.querySelector<HTMLElement>('[data-cy="bt-cal-next"]')!;
    const daysGrid = document.getElementById('days-grid')!;

    dateBtn.addEventListener('click', () => {
      cal.style.display = 'block';
    });

    nextBtn.addEventListener('click', () => {
      monthHeader.textContent = '2027年2月';
      daysGrid.innerHTML = `
        <button data-cy="bt-cal-day" data-date="2027-02-05" type="button">5</button>
        <button data-cy="bt-cal-day" data-date="2027-02-06" type="button">6</button>
      `;
    });
  }

  it('selects adults, kids, navigates across month to 2027-02-06, and picks primary seating', async () => {
    mountSimulatedInlinePage({ counterFull: false });

    let clickedDate = '';
    let clickedSeat = '';
    document.body.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.dataset.date) clickedDate = target.dataset.date;
      if (target.id === 'seat-counter' || target.id === 'seat-normal') {
        clickedSeat = target.id;
      }
    });

    const summary = await executeQuickSelectOnce({
      ...DEFAULT_SETTINGS,
      adults: 2,
      kids: 0,
      targetDate: '2027-02-06',
      seatingPreferences: ['板前(吧台)座位', '一般座位'],
      humanPace: false,
      highlightTarget: false,
    });

    expect(summary.ok).toBe(true);
    expect(summary.blocked).toBe(false);
    expect((document.getElementById('adult-picker') as HTMLSelectElement).value).toBe('2');
    expect((document.getElementById('kid-picker') as HTMLSelectElement).value).toBe('0');
    expect(clickedDate).toBe('2027-02-06');
    expect(clickedSeat).toBe('seat-counter');
  });

  it('falls back to secondary seating when primary seating is full/disabled', async () => {
    mountSimulatedInlinePage({ counterFull: true });

    let clickedSeat = '';
    document.getElementById('seat-normal')!.addEventListener('click', () => {
      clickedSeat = 'seat-normal';
    });

    const summary = await executeQuickSelectOnce({
      ...DEFAULT_SETTINGS,
      adults: 2,
      kids: 0,
      targetDate: '2027-02-06',
      seatingPreferences: ['板前(吧台)座位', '一般座位'],
      humanPace: false,
      highlightTarget: false,
    });

    expect(summary.ok).toBe(true);
    expect(clickedSeat).toBe('seat-normal');
    const seatingStep = summary.steps.find((s) => s.step === 'seating');
    expect(seatingStep?.status).toBe('fallback');
    expect(summary.headline).toContain('一般座位');
  });

  it('stops immediately when CAPTCHA is detected', async () => {
    mountSimulatedInlinePage({ counterFull: false });
    const captcha = document.createElement('div');
    captcha.className = 'g-recaptcha';
    captcha.textContent = 'captcha';
    document.body.appendChild(captcha);

    const summary = await executeQuickSelectOnce({
      ...DEFAULT_SETTINGS,
      humanPace: false,
      highlightTarget: false,
    });

    expect(summary.blocked).toBe(true);
    expect(summary.ok).toBe(false);
    expect(summary.steps[0].step).toBe('safety');
  });

  it('auto-selects first available time slot (12:00) and skips muted-underlined 11:30 even when preferredTimes is empty', async () => {
    mountSimulatedInlinePage({ counterFull: false });

    const section = document.createElement('section');
    section.innerHTML = `
      <h3>用餐時段</h3>
      <div>中午</div>
      <div class="slots-grid">
        <button type="button" id="slot-1130" class="time-slot">
          <span style="color: rgb(176, 176, 176); text-decoration: underline;">11:30</span>
        </button>
        <button type="button" id="slot-1200" class="time-slot">
          <span style="color: rgb(51, 51, 51);">12:00</span>
        </button>
      </div>
    `;
    document.body.appendChild(section);

    let clickedSlot = '';
    section.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button');
      if (btn) clickedSlot = btn.id;
    });

    const summary = await executeQuickSelectOnce({
      ...DEFAULT_SETTINGS,
      adults: 2,
      kids: 0,
      targetDate: '2027-02-06',
      seatingPreferences: ['板前(吧台)座位', '一般座位'],
      preferredTimes: [],
      autoSelectFirstAvailableTime: true,
      humanPace: false,
      highlightTarget: false,
    });

    expect(summary.ok).toBe(true);
    expect(clickedSlot).toBe('slot-1200');
    const timeStep = summary.steps.find((s) => s.step === 'time');
    expect(timeStep?.status).toBe('success');
    expect(timeStep?.matchedText).toBe('12:00');
  });

  it('matches meal period keyword (中午) and skips strikethrough/disabled 11:30 to pick 12:00', async () => {
    mountSimulatedInlinePage({ counterFull: false });

    const section = document.createElement('section');
    section.innerHTML = `
      <div role="button" id="slot-1130" style="text-decoration: line-through;">11:30</div>
      <div role="button" id="slot-1200">12:00</div>
      <div role="button" id="slot-1800">18:00</div>
    `;
    document.body.appendChild(section);

    let clickedSlot = '';
    section.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest('[role="button"]');
      if (target) clickedSlot = target.id;
    });

    const summary = await executeQuickSelectOnce({
      ...DEFAULT_SETTINGS,
      adults: 2,
      kids: 0,
      targetDate: '2027-02-06',
      seatingPreferences: ['板前(吧台)座位', '一般座位'],
      preferredTimes: ['中午'],
      autoSelectFirstAvailableTime: true,
      humanPace: false,
      highlightTarget: false,
    });

    expect(summary.ok).toBe(true);
    expect(clickedSlot).toBe('slot-1200');
    expect(summary.headline).toContain('12:00');
  });

  it('tries multiple targetDates in priority order and skips disabled first date to pick second date', async () => {
    mountSimulatedInlinePage({ counterFull: false });
    const nextBtn = document.querySelector<HTMLElement>('[data-cy="bt-cal-next"]')!;
    const daysGrid = document.getElementById('days-grid')!;
    const monthHeader = document.querySelector<HTMLElement>('[data-cy="bt-cal-month"]')!;

    // 覆寫翻月行為：2/5 已滿停用、2/6 可訂
    nextBtn.addEventListener('click', () => {
      monthHeader.textContent = '2027年2月';
      daysGrid.innerHTML = `
        <button data-cy="bt-cal-day" data-date="2027-02-05" type="button" disabled>5</button>
        <button data-cy="bt-cal-day" data-date="2027-02-06" type="button">6</button>
      `;
    });

    let clickedDate = '';
    document.body.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.dataset.date) clickedDate = target.dataset.date;
    });

    const summary = await executeQuickSelectOnce({
      ...DEFAULT_SETTINGS,
      dateMode: 'specific',
      targetDates: ['2027-02-05', '2027-02-06'],
      targetDate: '2027-02-05',
      fallbackToAnyAvailableDate: false,
      humanPace: false,
      highlightTarget: false,
    });

    expect(summary.ok).toBe(true);
    expect(clickedDate).toBe('2027-02-06');
    const dateStep = summary.steps.find((s) => s.step === 'date');
    expect(dateStep?.status).toBe('fallback');
    expect(dateStep?.matchedText).toBe('2027-02-06');
  });

  it('probes next candidate date when first date is clickable but all its time slots are full', async () => {
    mountSimulatedInlinePage({ counterFull: false });

    const slotsBox = document.createElement('div');
    slotsBox.id = 'dynamic-slots';
    document.body.appendChild(slotsBox);

    let selectedSlotId = '';
    document.body.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const dateAttr = target.getAttribute('data-date');
      if (dateAttr === '2027-02-05') {
        // 2/5 點了之後全部時段都客滿
        slotsBox.innerHTML = `
          <button type="button" id="s-full-1" class="time-slot" disabled>11:30</button>
          <button type="button" id="s-full-2" class="time-slot" style="text-decoration: line-through;">12:00</button>
        `;
      } else if (dateAttr === '2027-02-06') {
        // 2/6 有 12:00 空位
        slotsBox.innerHTML = `
          <button type="button" id="s-0206-1130" class="time-slot" disabled>11:30</button>
          <button type="button" id="s-0206-1200" class="time-slot">12:00</button>
        `;
      } else if (target.classList.contains('time-slot')) {
        selectedSlotId = target.id;
      }
    });

    const summary = await executeQuickSelectOnce({
      ...DEFAULT_SETTINGS,
      dateMode: 'specific',
      targetDates: ['2027-02-05', '2027-02-06'],
      targetDate: '2027-02-05',
      autoSelectFirstAvailableTime: true,
      humanPace: false,
      highlightTarget: false,
    });

    expect(summary.ok).toBe(true);
    expect(selectedSlotId).toBe('s-0206-1200');
    expect(summary.steps.find((s) => s.step === 'date')?.matchedText).toBe('2027-02-06');
    expect(summary.steps.find((s) => s.step === 'time')?.matchedText).toBe('12:00');
  });

  it('automatically scans across months in any_available mode to find the first open date and time slot', async () => {
    document.body.innerHTML = `
      <main>
        <select id="adult-picker">
          <option value="2">2位大人</option>
        </select>
        <button id="date-picker" type="button">選擇日期</button>
        <div data-cy="bt-calendar" style="display:none;">
          <div data-cy="bt-cal-month">2027年1月</div>
          <button data-cy="bt-cal-next" type="button">下一月</button>
          <div id="days-grid">
            <button data-cy="bt-cal-day" data-date="2027-01-20" type="button" disabled>20</button>
            <button data-cy="bt-cal-day" data-date="2027-01-21" type="button" class="full">21</button>
          </div>
        </div>
        <div data-cy="seat-selector">
          <button type="button" id="seat-normal">一般座位</button>
        </div>
        <div id="slots-box"></div>
      </main>
    `;

    const cal = document.querySelector<HTMLElement>('[data-cy="bt-calendar"]')!;
    const monthHeader = document.querySelector<HTMLElement>('[data-cy="bt-cal-month"]')!;
    const daysGrid = document.getElementById('days-grid')!;
    const slotsBox = document.getElementById('slots-box')!;

    document.getElementById('date-picker')!.addEventListener('click', () => {
      cal.style.display = 'block';
    });

    document.querySelector('[data-cy="bt-cal-next"]')!.addEventListener('click', () => {
      monthHeader.textContent = '2027年2月';
      daysGrid.innerHTML = `
        <button data-cy="bt-cal-day" data-date="2027-02-01" type="button" disabled>1</button>
        <button data-cy="bt-cal-day" data-date="2027-02-08" type="button">8</button>
      `;
    });

    let pickedDate = '';
    let pickedSlot = '';
    document.body.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      if (el.dataset.date === '2027-02-08') {
        pickedDate = el.dataset.date;
        slotsBox.innerHTML = `<button type="button" class="time-slot">12:00</button>`;
      } else if (el.classList.contains('time-slot')) {
        pickedSlot = (el.textContent || '').trim();
      }
    });

    const summary = await executeQuickSelectOnce({
      ...DEFAULT_SETTINGS,
      dateMode: 'any_available',
      targetDates: [],
      targetDate: '',
      seatingPreferences: ['一般座位'],
      autoSelectFirstAvailableTime: true,
      humanPace: false,
      highlightTarget: false,
    });

    expect(summary.ok).toBe(true);
    expect(pickedDate).toBe('2027-02-08');
    expect(pickedSlot).toBe('12:00');
    expect(summary.steps.find((s) => s.step === 'date')?.matchedText).toBe('2027-02-08');
  });
});

describe('Gentle long-interval monitor & sound alert guardrails', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.sessionStorage.clear();
  });

  it('strictly enforces >= 2 minutes base interval and applies 0-35% random jitter', () => {
    expect(computeNextGentleDelayMs(0, () => 0)).toBeGreaterThanOrEqual(MIN_MONITOR_INTERVAL_MS);
    expect(computeNextGentleDelayMs(1, () => 0)).toBe(120_000);
    expect(computeNextGentleDelayMs(3, () => 0)).toBe(180_000);
    expect(computeNextGentleDelayMs(3, () => 1)).toBe(Math.round(180_000 * 1.35));
  });

  it('stops immediately and triggers alert callback when availability is found', async () => {
    const onAlertFound = vi.fn();
    const onStoppedWithReason = vi.fn();
    const reloadSpy = vi.fn();

    const monitor = createGentleMonitor({
      runCheck: async () => ({
        ok: true,
        blocked: false,
        headline: '✓ 2大0小・2/6・12:00・板前(吧台)座位',
        steps: [
          { step: 'adults', status: 'success', detail: '2位大人' },
          { step: 'date', status: 'success', detail: '2027-02-06', matchedText: '2027-02-06' },
          { step: 'seating', status: 'success', detail: '板前(吧台)座位', matchedText: '板前(吧台)座位' },
          { step: 'time', status: 'success', detail: '12:00', matchedText: '12:00' },
        ],
      }),
      onStateChange: () => {},
      onAlertFound,
      onStoppedWithReason,
      reloadPage: reloadSpy,
    });

    await monitor.start();

    expect(onAlertFound).toHaveBeenCalledTimes(1);
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(monitor.getSnapshot().active).toBe(false);
    expect(monitor.getSnapshot().phase).toBe('found');
    monitor.dispose();
  });

  it('stops immediately when rate-limit or CAPTCHA blocker is detected', async () => {
    document.body.innerHTML = `<div>Error 1015 - Too Many Requests</div>`;
    expect(detectSafetyBlocker().category).toBe('rate_limit');

    const onAlertFound = vi.fn();
    const onStoppedWithReason = vi.fn();
    const reloadSpy = vi.fn();

    const monitor = createGentleMonitor({
      runCheck: async () => ({
        ok: false,
        blocked: true,
        blockerReason: '偵測到網站限流或安全驗證頁',
        headline: '🛑 偵測到驗證／付款，已交由手動',
        steps: [{ step: 'safety', status: 'blocked', detail: 'rate_limit' }],
      }),
      onStateChange: () => {},
      onAlertFound,
      onStoppedWithReason,
      reloadPage: reloadSpy,
    });

    await monitor.start();

    expect(onAlertFound).not.toHaveBeenCalled();
    expect(onStoppedWithReason).toHaveBeenCalledTimes(1);
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(monitor.getSnapshot().active).toBe(false);
    monitor.dispose();
  });
});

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
});

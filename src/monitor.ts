import { loadSettings } from './config';
import {
  playFoundAlertSound,
  requestBrowserNotificationPermissionIfNeeded,
  sendFoundNotification,
  startTitleAlert,
  stopTitleAlert,
  unlockAudio,
} from './soundAlert';
import type { QuickSelectRunSummary, QuickSelectSettings } from './types';

export const MONITOR_SESSION_KEY = 'ordertable_inline_quickselect_monitor_v1';

/** 最低安全下限（秒 / 毫秒）：15 秒，避免 0 秒無限重整 */
export const MIN_MONITOR_INTERVAL_SEC = 15;
export const MIN_MONITOR_INTERVAL_MS = MIN_MONITOR_INTERVAL_SEC * 1000;

export interface MonitorSession {
  active: boolean;
  urlKey: string;
  pendingCheckAfterReload: boolean;
  checksDone: number;
  startedAt: number;
  nextCheckAt: number | null;
}

export type MonitorPhase = 'idle' | 'checking' | 'waiting' | 'found' | 'stopped';

export interface MonitorStateSnapshot {
  active: boolean;
  phase: MonitorPhase;
  checksDone: number;
  maxChecks: number;
  remainingMs: number;
  message?: string;
}

export interface GentleMonitorCallbacks {
  runCheck: () => Promise<QuickSelectRunSummary | null>;
  onStateChange: (state: MonitorStateSnapshot) => void;
  onAlertFound: (summary: QuickSelectRunSummary, audioPlayed: boolean) => void;
  onStoppedWithReason: (reason: string, tone: 'info' | 'warn' | 'error') => void;
  reloadPage?: () => void;
}

export interface GentleMonitorController {
  start: () => Promise<void>;
  stop: (reason?: string) => void;
  toggle: () => Promise<void>;
  resumeIfPendingAfterReload: () => void;
  getSnapshot: () => MonitorStateSnapshot;
  dispose: () => void;
}

export function getCurrentUrlKey(): string {
  try {
    return `${window.location.origin}${window.location.pathname}`;
  } catch {
    return 'default';
  }
}

/**
 * 計算下一次檢查的延遲毫秒數：
 * 基準為 monitorIntervalSeconds（可自訂秒數，強制 >= 15 秒），再額外加上 0% ~ 25% 隨機抖動，避免固定節奏。
 */
export function computeNextGentleDelayMs(
  intervalSeconds: number,
  randomFn: () => number = Math.random
): number {
  const safeSeconds = Math.max(
    MIN_MONITOR_INTERVAL_SEC,
    Math.min(3600, Math.round(Number(intervalSeconds) || 60))
  );
  const baseMs = Math.max(MIN_MONITOR_INTERVAL_MS, safeSeconds * 1000);
  const jitterRatio = Math.max(0, Math.min(1, randomFn())) * 0.25;
  return Math.round(baseMs * (1 + jitterRatio));
}

export function isAvailabilityFound(summary: QuickSelectRunSummary | null): boolean {
  if (!summary || summary.blocked || !summary.ok) return false;
  const dateStep = summary.steps.find((s) => s.step === 'date');
  if (!dateStep || (dateStep.status !== 'success' && dateStep.status !== 'fallback')) {
    return false;
  }
  const timeStep = summary.steps.find((s) => s.step === 'time');
  if (timeStep && timeStep.status === 'not_found') {
    return false;
  }
  const seatingStep = summary.steps.find((s) => s.step === 'seating');
  if (seatingStep && seatingStep.status === 'not_found') {
    return false;
  }
  return true;
}

function readMonitorSession(): MonitorSession | null {
  try {
    const raw = window.sessionStorage.getItem(MONITOR_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MonitorSession>;
    if (typeof parsed.urlKey !== 'string') return null;
    return {
      active: Boolean(parsed.active),
      urlKey: parsed.urlKey,
      pendingCheckAfterReload: Boolean(parsed.pendingCheckAfterReload),
      checksDone: Number(parsed.checksDone) || 0,
      startedAt: Number(parsed.startedAt) || Date.now(),
      nextCheckAt: typeof parsed.nextCheckAt === 'number' ? parsed.nextCheckAt : null,
    };
  } catch {
    return null;
  }
}

function writeMonitorSession(session: MonitorSession | null): void {
  try {
    if (!session) {
      window.sessionStorage.removeItem(MONITOR_SESSION_KEY);
    } else {
      window.sessionStorage.setItem(MONITOR_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

export function formatCountdownMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createGentleMonitor(
  callbacks: GentleMonitorCallbacks
): GentleMonitorController {
  let phase: MonitorPhase = 'idle';
  let active = false;
  let checksDone = 0;
  let nextCheckAt: number | null = null;
  let waitTimer: number | null = null;
  let countdownTimer: number | null = null;
  let resumeTimer: number | null = null;

  const reloadPage = callbacks.reloadPage ?? (() => window.location.reload());

  function clearTimers(): void {
    if (waitTimer !== null) {
      window.clearTimeout(waitTimer);
      waitTimer = null;
    }
    if (countdownTimer !== null) {
      window.clearTimeout(countdownTimer);
      countdownTimer = null;
    }
    if (resumeTimer !== null) {
      window.clearTimeout(resumeTimer);
      resumeTimer = null;
    }
  }

  function getSnapshot(settings: QuickSelectSettings = loadSettings()): MonitorStateSnapshot {
    const remainingMs = nextCheckAt ? Math.max(0, nextCheckAt - Date.now()) : 0;
    return {
      active,
      phase,
      checksDone,
      maxChecks: settings.monitorMaxChecks,
      remainingMs,
    };
  }

  function emitState(): void {
    callbacks.onStateChange(getSnapshot());
  }

  function stopInternal(newPhase: MonitorPhase, reason?: string, tone: 'info' | 'warn' | 'error' = 'info'): void {
    clearTimers();
    active = false;
    phase = newPhase;
    nextCheckAt = null;
    writeMonitorSession(null);
    emitState();
    if (reason) {
      callbacks.onStoppedWithReason(reason, tone);
    }
  }

  function scheduleCountdownTick(): void {
    if (!active || phase !== 'waiting' || nextCheckAt === null) return;
    emitState();
    if (nextCheckAt - Date.now() > 0) {
      countdownTimer = window.setTimeout(scheduleCountdownTick, 1000);
    }
  }

  function scheduleNextReloadCheck(settings: QuickSelectSettings): void {
    clearTimers();
    const delayMs = computeNextGentleDelayMs(settings.monitorIntervalSeconds);
    nextCheckAt = Date.now() + delayMs;
    phase = 'waiting';
    active = true;

    writeMonitorSession({
      active: true,
      urlKey: getCurrentUrlKey(),
      pendingCheckAfterReload: false,
      checksDone,
      startedAt: Date.now(),
      nextCheckAt,
    });

    scheduleCountdownTick();

    waitTimer = window.setTimeout(() => {
      if (!active) return;
      // 準備溫和重整以取得最新伺服器空位資料
      writeMonitorSession({
        active: true,
        urlKey: getCurrentUrlKey(),
        pendingCheckAfterReload: true,
        checksDone,
        startedAt: Date.now(),
        nextCheckAt: null,
      });
      reloadPage();
    }, delayMs);
  }

  async function runSingleMonitorCycle(): Promise<void> {
    if (!active) return;
    const settings = loadSettings();

    if (checksDone >= settings.monitorMaxChecks) {
      stopInternal(
        'stopped',
        `已達單次長間隔監測上限（${settings.monitorMaxChecks} 次），已自動停止以保護帳號安全`,
        'info'
      );
      return;
    }

    phase = 'checking';
    nextCheckAt = null;
    emitState();

    const summary = await callbacks.runCheck();
    checksDone += 1;

    // 執行期間可能被使用者手動按停止
    if (!active) return;

    if (!summary) {
      scheduleNextReloadCheck(settings);
      return;
    }

    // 1. 偵測到驗證／限流／OTP／付款 → 立即停機交由手動
    if (summary.blocked) {
      const reason = summary.blockerReason || '偵測到網站驗證或限流，已立即停止監測';
      stopInternal('stopped', `🛑 ${reason}`, 'error');
      if (settings.monitorNotifyEnabled) {
        sendFoundNotification('🛑 inline 監測已暫停（需手動確認）', reason);
      }
      return;
    }

    // 2. 找到符合條件的可訂日期與時段 → 立即停止並發聲音與桌面通知！
    if (isAvailabilityFound(summary)) {
      stopInternal('found');

      let audioPlayed = false;
      if (settings.monitorSoundEnabled) {
        audioPlayed = await playFoundAlertSound(2);
      }
      if (settings.monitorNotifyEnabled) {
        sendFoundNotification(
          '🎉 inline 發現空位！',
          `${summary.headline}\n請立即切回瀏覽器分頁確認並完成訂位。`
        );
      }
      startTitleAlert(`🔔【有空位】${summary.headline}`);
      callbacks.onAlertFound(summary, audioPlayed);
      return;
    }

    // 3. 尚未找到空位，檢查是否達上限或排程下一輪長間隔
    if (checksDone >= settings.monitorMaxChecks) {
      stopInternal(
        'stopped',
        `已完成 ${checksDone} 次長間隔檢查仍無空位，已自動停止監測`,
        'info'
      );
      return;
    }

    scheduleNextReloadCheck(settings);
  }

  async function start(): Promise<void> {
    if (active) return;
    stopTitleAlert();
    await unlockAudio();
    requestBrowserNotificationPermissionIfNeeded();

    active = true;
    checksDone = 0;
    phase = 'checking';
    nextCheckAt = null;
    writeMonitorSession({
      active: true,
      urlKey: getCurrentUrlKey(),
      pendingCheckAfterReload: false,
      checksDone: 0,
      startedAt: Date.now(),
      nextCheckAt: null,
    });
    emitState();

    await runSingleMonitorCycle();
  }

  function stop(reason = '已停止長間隔空位監測'): void {
    stopTitleAlert();
    stopInternal('idle', reason, 'info');
  }

  async function toggle(): Promise<void> {
    if (active) {
      stop();
    } else {
      await start();
    }
  }

  function resumeIfPendingAfterReload(): void {
    const saved = readMonitorSession();
    const currentKey = getCurrentUrlKey();
    if (!saved || !saved.active || saved.urlKey !== currentKey) {
      return;
    }

    active = true;
    checksDone = saved.checksDone;

    if (saved.pendingCheckAfterReload) {
      // 清除 pending 標記避免異常重入，等待 SPA 初始渲染穩定後執行單次檢查
      writeMonitorSession({
        ...saved,
        pendingCheckAfterReload: false,
      });
      phase = 'checking';
      emitState();

      resumeTimer = window.setTimeout(() => {
        void runSingleMonitorCycle();
      }, 1800);
      return;
    }

    // 若使用者在倒數期間手動重整，恢復剩餘倒數（或重新排程長間隔）
    const settings = loadSettings();
    const remaining = saved.nextCheckAt ? saved.nextCheckAt - Date.now() : 0;
    if (remaining > 5000) {
      nextCheckAt = saved.nextCheckAt;
      phase = 'waiting';
      scheduleCountdownTick();
      waitTimer = window.setTimeout(() => {
        if (!active) return;
        writeMonitorSession({
          active: true,
          urlKey: currentKey,
          pendingCheckAfterReload: true,
          checksDone,
          startedAt: saved.startedAt,
          nextCheckAt: null,
        });
        reloadPage();
      }, remaining);
    } else {
      scheduleNextReloadCheck(settings);
    }
  }

  return {
    start,
    stop,
    toggle,
    resumeIfPendingAfterReload,
    getSnapshot,
    dispose: () => {
      clearTimers();
      stopTitleAlert();
    },
  };
}

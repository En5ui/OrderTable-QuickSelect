import { INLINE_SELECTORS, loadSettings, saveSettings } from './config';
import {
  detectSafetyBlocker,
  humanClick,
  humanSelect,
  humanType,
} from './humanActions';
import {
  collectSeatingCandidates,
  collectTimeSlotCandidates,
  executeQuickSelectOnce,
  findDateTrigger,
  findPartyControl,
} from './inlineSelectors';
import { createGentleMonitor, type GentleMonitorController } from './monitor';
import { BAR_ID, createQuickSelectUI, findQuickFillAnchor, type QuickSelectUIController } from './ui';
import type { DebugApi } from './types';

const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.4.0';

export interface BootstrapHandle {
  ui: QuickSelectUIController;
  monitor: GentleMonitorController;
  dispose: () => void;
}

/**
 * 掛載腳本並啟動安全 DOM 觀察器（偵測 SPA 延遲出現的「一鍵填表 (Alt+Q)」錨點）與溫和長間隔空位提醒控制器
 */
export function bootstrapQuickSelect(): BootstrapHandle {
  // 防止重複初始化插入多顆按鈕
  if (document.getElementById(BAR_ID)) {
    throw new Error('[OrderTable-QuickSelect] UI is already mounted.');
  }

  let monitor!: GentleMonitorController;

  const ui = createQuickSelectUI(
    (settings, onStatus) => executeQuickSelectOnce(settings, { onStatus }, INLINE_SELECTORS),
    async () => {
      await monitor.toggle();
    }
  );

  monitor = createGentleMonitor({
    runCheck: () => ui.triggerQuickSelect(),
    onStateChange: (snapshot) => {
      ui.updateMonitorState(snapshot);
    },
    onAlertFound: (summary, audioPlayed) => {
      const soundHint = audioPlayed
        ? '🔊 已播放提醒音效'
        : '🔔 已發送桌面提醒（點此頁面可確認音效）';
      ui.showToast(`🎉 發現空位！已自動停止監測\n${summary.headline}\n${soundHint}`, 'success');
    },
    onStoppedWithReason: (reason, tone) => {
      ui.showToast(reason, tone);
    },
  });

  let relocateQueued = false;
  const safeMount = () => {
    relocateQueued = false;
    ui.mountOrRelocate();
  };

  safeMount();
  monitor.resumeIfPendingAfterReload();

  // 使用 MutationObserver 安全監聽 SPA 動態渲染或「一鍵填表」按鈕延遲掛載
  const observer = new MutationObserver(() => {
    if (relocateQueued) return;
    relocateQueued = true;
    window.requestAnimationFrame(safeMount);
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // 有限次重試（僅補捉非 body 直接變動或擴充功能較晚注入的情況，3 次後即停止）
  const retryTimers = [600, 1800, 3500].map((delay) =>
    window.setTimeout(() => {
      ui.mountOrRelocate();
    }, delay)
  );

  // 註冊 Tampermonkey 選單指令
  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('⚡ 執行單次快速選位 (Alt+S)', () => {
      void ui.triggerQuickSelect();
    });
    GM_registerMenuCommand('🔔 開始／停止長間隔空位提醒', () => {
      void monitor.toggle();
    });
    GM_registerMenuCommand('⚙️ 設定快速選位與提醒條件', () => {
      ui.openSettingsModal();
    });
  }

  // 暴露除錯物件供 Chrome DevTools Console 測試與調整選擇器
  const debugApi: DebugApi = {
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
      adultControl: findPartyControl('adult', INLINE_SELECTORS),
      kidControl: findPartyControl('kid', INLINE_SELECTORS),
      dateTrigger: findDateTrigger(INLINE_SELECTORS),
      calendarVisible: Boolean(
        INLINE_SELECTORS.calendarContainers.some((sel) => document.querySelector(sel))
      ),
      seatingCandidates: collectSeatingCandidates(INLINE_SELECTORS),
      timeSlotCandidates: collectTimeSlotCandidates(INLINE_SELECTORS),
    }),
    humanActions: {
      humanClick: (el) => humanClick(el),
      humanType: (el, value) => humanType(el, value),
      humanSelect: (el, matcher) => humanSelect(el, matcher),
    },
    runQuickSelect: async () => {
      const summary = await ui.triggerQuickSelect();
      return (
        summary ?? {
          ok: false,
          blocked: false,
          steps: [],
          headline: '目前正在執行中，請稍候',
        }
      );
    },
  };

  window.__INLINE_QUICK_SELECT__ = debugApi;

  return {
    ui,
    monitor,
    dispose: () => {
      monitor.dispose();
      observer.disconnect();
      retryTimers.forEach((t) => window.clearTimeout(t));
      ui.destroy();
      delete window.__INLINE_QUICK_SELECT__;
    },
  };
}

// 僅在真實瀏覽器環境自動啟動（Vitest 測試環境下由測試案例顯式呼叫）
const isTestEnv =
  typeof process !== 'undefined' && Boolean(process.env?.VITEST);

if (!isTestEnv && typeof document !== 'undefined') {
  const start = () => {
    if (!document.getElementById(BAR_ID)) {
      bootstrapQuickSelect();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}

/**
 * 找到空位時的聲音提醒、桌面通知與分頁標題閃爍模組
 * 使用 Web Audio API 合成清脆提示音（不依賴外部音檔，不受網站 CSP 擋音檔 URL 影響）
 */

let sharedAudioCtx: AudioContext | null = null;
let titleFlashTimer: number | null = null;
let originalDocTitle: string | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * 在使用者點擊「開始監測」或「試聽音效」時預先解鎖瀏覽器 AudioContext
 */
export async function unlockAudio(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

/**
 * 播放清脆多音節提醒音（C5 → E5 → G5 → C6，重複兩輪）
 * 若頁面重整後因瀏覽器自動播放政策暫時 suspended，會回傳 false 並可搭配桌面通知與首次互動補播。
 */
export async function playFoundAlertSound(repeats = 2): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') {
      return false;
    }

    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    const now = ctx.currentTime + 0.03;

    for (let r = 0; r < repeats; r += 1) {
      const roundOffset = r * 0.72;
      notes.forEach((freq, idx) => {
        const start = now + roundOffset + idx * 0.13;
        const duration = idx === notes.length - 1 ? 0.34 : 0.15;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.28, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.02);
      });
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * 發送系統桌面通知（優先使用 Tampermonkey GM_notification，可附帶系統提示音並點擊切回分頁）
 */
export function sendFoundNotification(title: string, text: string): boolean {
  try {
    if (typeof GM_notification === 'function') {
      GM_notification({
        title,
        text,
        silent: false,
        timeout: 15000,
        onclick: () => {
          window.focus();
        },
      });
      return true;
    }
  } catch {
    // fallback to Web Notification API
  }

  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const n = new Notification(title, { body: text });
      n.onclick = () => {
        window.focus();
        n.close();
      };
      return true;
    }
  } catch {
    // ignore
  }

  return false;
}

export function requestBrowserNotificationPermissionIfNeeded(): void {
  if (typeof GM_notification === 'function') return;
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
  } catch {
    // ignore
  }
}

/**
 * 閃爍分頁標題提醒使用者，直到使用者切回頁面或點擊畫面為止
 */
export function startTitleAlert(alertTitle: string): void {
  stopTitleAlert();
  originalDocTitle = document.title;
  let toggle = false;

  const tick = () => {
    toggle = !toggle;
    document.title = toggle ? alertTitle : originalDocTitle || alertTitle;
    titleFlashTimer = window.setTimeout(tick, 900);
  };
  tick();

  const stopOnReturn = () => {
    stopTitleAlert();
  };
  window.addEventListener('focus', stopOnReturn, { once: true });
  window.addEventListener('pointerdown', stopOnReturn, { once: true });
}

export function stopTitleAlert(): void {
  if (titleFlashTimer !== null) {
    window.clearTimeout(titleFlashTimer);
    titleFlashTimer = null;
  }
  if (originalDocTitle !== null) {
    document.title = originalDocTitle;
    originalDocTitle = null;
  }
}

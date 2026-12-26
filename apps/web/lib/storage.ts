export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    return;
  }
}

export const storageKeys = {
  speedUnit: 'sl.speedUnit',
  consentVersion: 'sl.consentVersion',
  purchaseChannel: 'sl.purchaseChannel',
  warnLimitGb: 'sl.warnLimitGb',
  showOnMap: 'sl.showOnMap',
  lastEstimateMb: 'sl.lastEstimateMb',
  commentPromptOff: 'sl.commentPromptOff',
  commentPrompted: 'sl.commentPrompted',
  skyCity: 'sl.skyCity',
};

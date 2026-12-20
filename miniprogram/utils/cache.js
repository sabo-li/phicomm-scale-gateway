function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function formatSavedAt(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const clock = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  if (sameDay) return '今天 ' + clock;
  return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + clock;
}

function storageKey(baseUrl, slot) {
  return 'phicomm_cache_' + slot + '_' + String(baseUrl || 'default');
}

function saveSnapshot(baseUrl, slot, data) {
  if (!baseUrl || !slot) return;
  try {
    wx.setStorageSync(storageKey(baseUrl, slot), {
      savedAt: Date.now(),
      data
    });
  } catch (e) {
    // 忽略本地缓存空间不足等异常
  }
}

function loadSnapshot(baseUrl, slot) {
  if (!baseUrl || !slot) return null;
  try {
    const raw = wx.getStorageSync(storageKey(baseUrl, slot));
    if (!raw || typeof raw !== 'object' || raw.data === undefined) return null;
    return {
      savedAt: raw.savedAt || 0,
      savedTimeText: formatSavedAt(raw.savedAt),
      data: raw.data
    };
  } catch (e) {
    return null;
  }
}

module.exports = {
  saveSnapshot,
  loadSnapshot,
  formatSavedAt
};

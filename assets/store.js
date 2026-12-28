(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.TrainingStore = factory(root.TrainingCore);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';
  const KEY = 'training-follow-v2';
  const RECOVERY_KEY = `${KEY}-previous`;
  function open(storage, seeds = []) {
    let raw = null, blocked = false, problem = '', canRecover = false;
    let sessions = [];
    try {
      raw = storage.getItem(KEY);
      sessions = raw === null ? C.copy(seeds) : C.parseImport(raw);
    } catch (e) {
      blocked = true;
      canRecover = raw !== null;
      problem = '無法讀取瀏覽器紀錄，已停止寫入以保留原資料。你仍可匯出及使用匯入預覽。' + e.message;
    }
    return {
      sessions,
      get blocked() { return blocked; },
      get canRecover() { return canRecover; },
      get problem() { return problem; },
      commit(next) {
        if (blocked) return false;
        try {
          if (storage.getItem(KEY) !== raw) {
            blocked = true;
            problem = '另一個分頁已更新紀錄。此頁已停止寫入，請先匯出備份，再重新載入。';
            return false;
          }
          const nextRaw = JSON.stringify(C.backup(next));
          if (raw !== null) {
            try { storage.setItem(RECOVERY_KEY, raw); } catch { /* 主儲存仍可能可用 */ }
          }
          storage.setItem(KEY, nextRaw);
          raw = nextRaw;
          this.sessions = next;
          problem = '';
          return true;
        } catch (e) {
          problem = '無法儲存到瀏覽器，請立即匯出全部備份。' + e.message;
          return false;
        }
      },
      raw() { try { return storage.getItem(KEY) || ''; } catch { return ''; } },
      rebuild(next) {
        if (!canRecover) throw new Error('目前不是可重建的損壞資料狀態');
        if (storage.getItem(KEY) !== raw) throw new Error('其他分頁已更新資料，請先匯出並重新載入');
        const safe = next.map(C.validateSession);
        const quarantine = `${KEY}-damaged-${Date.now()}`;
        storage.setItem(quarantine, raw);
        if (storage.getItem(quarantine) !== raw) throw new Error('原始資料尚未安全保留，已取消重建');
        const nextRaw = JSON.stringify(C.backup(safe));
        storage.setItem(KEY, nextRaw);
        raw = nextRaw;
        blocked = false;
        canRecover = false;
        problem = '';
        this.sessions = next;
        return quarantine;
      },
      recovery() {
        const old = storage.getItem(RECOVERY_KEY);
        if (!old) throw new Error('尚無前一版備份');
        return old;
      }
    };
  }
  return { KEY, RECOVERY_KEY, open };
});

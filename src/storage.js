/**
 * Lưu trữ bền vững đa tầng:
 * - Chính: Backend SQLite (data/kho.db) qua API /api/state (không mất khi xóa cache hay đổi trình duyệt)
 * - Dự phòng: IndexedDB + localStorage khi mở file:// ngoại tuyến
 * - Hỗ trợ Export / Import JSON sao lưu
 */
(function (global) {
  'use strict';

  const DB_NAME = 'KhoERP_Vietnamese_DB';
  const DB_VERSION = 1;
  const STORE_NAME = 'app_state';
  const STATE_KEY = 'main_state';
  const LS_KEY = 'kho_erp_state_backup_v1';
  const SCHEMA_VERSION = 2;

  const Storage = {};

  function canUseServerAPI() {
    return typeof fetch === 'function' &&
      typeof window !== 'undefined' &&
      window.location &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:');
  }

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB không khả dụng'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = function (e) { resolve(e.target.result); };
      req.onerror = function (e) { reject(e.target.error || new Error('Lỗi IndexedDB')); };
    });
  }

  function readFromIDB() {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(STATE_KEY);
        req.onsuccess = function () { db.close(); resolve(req.result || null); };
        req.onerror = function () { db.close(); reject(req.error); };
      });
    });
  }

  function writeToIDB(state) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).put(state, STATE_KEY);
        req.onsuccess = function () { db.close(); resolve(true); };
        req.onerror = function () { db.close(); reject(req.error); };
      });
    });
  }

  function readFromLocalStorage() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function writeToLocalStorage(state) {
    try {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem(LS_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      return false;
    }
  }

  async function fetchServerState() {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  async function pushServerState(state, preBackupPrefix) {
    const body = preBackupPrefix ? Object.assign({}, state, { preBackupPrefix: preBackupPrefix }) : state;
    const res = await fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  Storage.normalizeState = function (raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const prevVer = Number(s.schemaVersion || 1);
    let products = Array.isArray(s.products) ? s.products : [];
    if (prevVer < 2 && s.schemaVersion !== undefined) {
      products = products.map(function (p) {
        if (Number(p.minStock) === 5 && Number(p.warningStock) === 2 && Number(p.criticalStock) === 1) {
          return Object.assign({}, p, { minStock: 3, warningStock: 2, criticalStock: 1 });
        }
        return p;
      });
    }
    products = products.map(function (p) {
      return Object.assign({ altName: '' }, p || {}, { altName: String((p && p.altName) || '') });
    });
    return {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: s.updatedAt || new Date().toISOString(),
      settings: Object.assign(
        {
          companyName: '',
          companyAddress: '',
          companyPhone: '',
          companyTaxCode: '',
          currentOperator: 'Thủ kho',
          paperSize: 'A4',
          defaultMinStock: 3,
        },
        s.settings || {}
      ),
      warehouses: Array.isArray(s.warehouses) ? s.warehouses : [],
      products: products,
      partners: Array.isArray(s.partners) ? s.partners : [],
      documents: Array.isArray(s.documents) ? s.documents : [],
      auditLogs: Array.isArray(s.auditLogs) ? s.auditLogs : [],
    };
  };

  async function readBestBrowserCache() {
    let idbData = null;
    try { idbData = await readFromIDB(); } catch (e) { idbData = null; }
    const lsData = readFromLocalStorage();

    if (idbData && typeof idbData === 'object') {
      const idbNorm = Storage.normalizeState(idbData);
      const lsNorm = (lsData && typeof lsData === 'object') ? Storage.normalizeState(lsData) : null;
      const useLS = !!(lsNorm && String(lsNorm.updatedAt || '') > String(idbNorm.updatedAt || ''));
      return { data: useLS ? lsNorm : idbNorm, source: useLS ? 'localStorage' : 'IndexedDB' };
    }
    if (lsData && typeof lsData === 'object') {
      return { data: Storage.normalizeState(lsData), source: 'localStorage' };
    }
    return null;
  }

  Storage.loadState = async function (createSampleFn) {
    if (canUseServerAPI()) {
      try {
        const srv = await fetchServerState();
        if (srv && srv.initialized && srv.state) {
          const normalized = Storage.normalizeState(srv.state);
          writeToLocalStorage(normalized);
          try { await writeToIDB(normalized); } catch (e) {}
          return { state: normalized, source: 'SQLite' };
        }
        // SQLite vừa tạo mới: nếu trình duyệt đang có sẵn dữ liệu cũ thì chuyển thẳng lên SQLite
        const cached = await readBestBrowserCache();
        if (cached && cached.data) {
          await pushServerState(cached.data);
          return { state: cached.data, source: 'SQLite' };
        }
        const seeded = Storage.normalizeState(createSampleFn ? createSampleFn() : {});
        await Storage.saveState(seeded);
        return { state: seeded, source: 'SQLite' };
      } catch (e) {
        // fallback nếu không gọi được API
      }
    }

    const cached = await readBestBrowserCache();
    if (cached && cached.data) {
      writeToLocalStorage(cached.data);
      try { await writeToIDB(cached.data); } catch (e) {}
      return { state: cached.data, source: cached.source };
    }

    const seeded = Storage.normalizeState(createSampleFn ? createSampleFn() : {});
    await Storage.saveState(seeded);
    return { state: seeded, source: 'Khởi tạo mẫu lần đầu' };
  };

  let saveQueue = Promise.resolve();

  Storage.saveState = function (state, opts) {
    const normalized = Storage.normalizeState(state);
    normalized.updatedAt = new Date().toISOString();
    const lsOk = writeToLocalStorage(normalized);

    const runPersist = async function () {
      let idbOk = false;
      try {
        idbOk = await writeToIDB(normalized);
      } catch (e) {
        idbOk = false;
      }
      let serverOk = false;
      if (canUseServerAPI()) {
        try {
          await pushServerState(normalized, opts && opts.preBackupPrefix);
          serverOk = true;
        } catch (e) {
          serverOk = false;
        }
      }
      return { serverOk: serverOk, idbOk: idbOk, lsOk: lsOk, updatedAt: normalized.updatedAt };
    };

    const nextTask = saveQueue.then(runPersist, runPersist);
    saveQueue = nextTask.then(function () {}, function () {});
    return nextTask;
  };

  Storage.buildBackupPayload = function (state) {
    return {
      app: 'KHO_ERP_PRO',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: Storage.normalizeState(state),
    };
  };

  Storage.parseBackupPayload = function (jsonText) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (e) {
      throw new Error('File JSON không hợp lệ hoặc bị lỗi cú pháp.');
    }
    const dataObj = parsed && parsed.data ? parsed.data : parsed;
    if (
      !dataObj ||
      !Array.isArray(dataObj.warehouses) ||
      !Array.isArray(dataObj.products) ||
      !Array.isArray(dataObj.documents)
    ) {
      throw new Error('Cấu trúc file sao lưu không đúng định dạng hệ thống Quản lý Kho.');
    }
    return Storage.normalizeState(dataObj);
  };

  Storage.isServerMode = canUseServerAPI;

  global.KhoStorage = Storage;
})(typeof window !== 'undefined' ? window : globalThis);

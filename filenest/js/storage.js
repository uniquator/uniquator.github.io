(function () {
  const DB_NAME = "filenest_library";
  const DB_VERSION = 1;
  const STORE_NAME = "files";
  const PREF_AUTO_SAVE = "filenest_auto_save";
  const PREF_BUDGET_BYTES = "filenest_storage_budget_bytes";
  const DEFAULT_BUDGET_BYTES = 1024 * 1024 * 1024; // ~1 GB

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB is not supported in this browser."));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("createdAt", "createdAt", { unique: false });
          store.createIndex("lastAccessedAt", "lastAccessedAt", { unique: false });
          store.createIndex("category", "category", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Failed to open local file library."));
    });
    return dbPromise;
  }

  function isAutoSaveEnabled() {
    try {
      const val = localStorage.getItem(PREF_AUTO_SAVE);
      return val === null ? true : val === "true";
    } catch {
      return true;
    }
  }

  function setAutoSaveEnabled(enabled) {
    try {
      localStorage.setItem(PREF_AUTO_SAVE, enabled ? "true" : "false");
    } catch {}
  }

  function getStorageBudget() {
    try {
      const raw = Number(localStorage.getItem(PREF_BUDGET_BYTES));
      if (Number.isFinite(raw) && raw >= 50 * 1024 * 1024) return raw;
    } catch {}
    return DEFAULT_BUDGET_BYTES;
  }

  function setStorageBudget(bytes) {
    try {
      const clamped = Math.max(50 * 1024 * 1024, Math.round(bytes));
      localStorage.setItem(PREF_BUDGET_BYTES, String(clamped));
    } catch {}
  }

  async function requestPersistence() {
    if (navigator.storage && typeof navigator.storage.persist === "function") {
      try {
        return await navigator.storage.persist();
      } catch {
        return false;
      }
    }
    return false;
  }

  async function isPersisted() {
    if (navigator.storage && typeof navigator.storage.persisted === "function") {
      try {
        return await navigator.storage.persisted();
      } catch {
        return false;
      }
    }
    return false;
  }

  async function getBrowserStorageEstimate() {
    if (navigator.storage && typeof navigator.storage.estimate === "function") {
      try {
        return await navigator.storage.estimate();
      } catch {}
    }
    return { usage: null, quota: null };
  }

  async function listFiles() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result || []).map((item) => {
          if (!item.blob && item.data) {
            item.blob = new Blob([item.data], { type: item.type || "application/octet-stream" });
          }
          return item;
        }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(items);
      };
      req.onerror = () => reject(req.error || new Error("Failed to read stored files."));
    });
  }

  async function getFile(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        const item = req.result || null;
        if (item) {
          if (!item.blob && item.data) {
            item.blob = new Blob([item.data], { type: item.type || "application/octet-stream" });
          }
          item.lastAccessedAt = Date.now();
          try {
            const toStore = { ...item };
            delete toStore.blob;
            store.put(toStore);
          } catch {}
        }
        resolve(item);
      };
      req.onerror = () => reject(req.error || new Error("Failed to read file."));
    });
  }

  async function deleteFile(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("Failed to delete file."));
    });
  }

  async function clearAll() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("Failed to clear library."));
    });
  }

  function detectCategory(mimeType, name) {
    const mime = (mimeType || "").toLowerCase();
    const lower = (name || "").toLowerCase();
    if (mime.includes("pdf") || lower.endsWith(".pdf")) return "PDF";
    if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg|bmp)$/.test(lower)) return "Image";
    if (mime.startsWith("audio/") || /\.(mp3|wav|ogg)$/.test(lower)) return "Audio";
    return "Other";
  }

  async function getLibraryStats() {
    const items = await listFiles();
    const usedBytes = items.reduce((sum, item) => sum + (item.size || (item.blob ? item.blob.size : 0)), 0);
    const budgetBytes = getStorageBudget();
    const browserEstimate = await getBrowserStorageEstimate();
    const persisted = await isPersisted();
    return {
      count: items.length,
      usedBytes,
      budgetBytes,
      remainingBytes: Math.max(0, budgetBytes - usedBytes),
      browserUsage: browserEstimate.usage,
      browserQuota: browserEstimate.quota,
      persisted
    };
  }

  async function cleanupForSpace(requiredBytes) {
    const budget = getStorageBudget();
    const items = await listFiles();
    let totalUsed = items.reduce((sum, item) => sum + (item.size || 0), 0);
    if (totalUsed + requiredBytes <= budget) {
      return { removedCount: 0, reclaimedBytes: 0, removedNames: [] };
    }

    // Oldest-first by lastAccessedAt (falling back to createdAt)
    const sorted = [...items].sort((a, b) => {
      const aTime = a.lastAccessedAt || a.createdAt || 0;
      const bTime = b.lastAccessedAt || b.createdAt || 0;
      return aTime - bTime;
    });

    const toDelete = [];
    let reclaimed = 0;
    for (const item of sorted) {
      if (totalUsed + requiredBytes - reclaimed <= budget) break;
      toDelete.push(item);
      reclaimed += item.size || 0;
    }

    for (const item of toDelete) {
      await deleteFile(item.id);
    }

    return {
      removedCount: toDelete.length,
      reclaimedBytes: reclaimed,
      removedNames: toDelete.map((i) => i.name)
    };
  }

  async function saveFile({ name, blob, mimeType, tool }) {
    if (!blob) throw new Error("No file data to save.");
    const size = blob.size || 0;
    const budget = getStorageBudget();
    if (size > budget) {
      throw new Error("File exceeds your configured My Files storage budget. Increase the budget in Settings or download directly.");
    }

    const estimate = await getBrowserStorageEstimate();
    if (estimate.quota && estimate.usage !== null) {
      const browserRemaining = estimate.quota - estimate.usage;
      if (size > browserRemaining) {
        const cleanup = await cleanupForSpace(size);
        const afterEstimate = await getBrowserStorageEstimate();
        const afterRemaining = afterEstimate.quota ? afterEstimate.quota - (afterEstimate.usage || 0) : browserRemaining;
        if (size > afterRemaining) {
          throw new Error("Not enough browser storage space available. Please free up space in My Files.");
        }
        return await putRecord({ name, blob, mimeType, tool, size, cleanup });
      }
    }

    const cleanup = await cleanupForSpace(size);
    return await putRecord({ name, blob, mimeType, tool, size, cleanup });
  }

  async function putRecord({ name, blob, mimeType, tool, size, cleanup }) {
    const data = await blob.arrayBuffer();
    const db = await openDb();
    const now = Date.now();
    const type = mimeType || blob.type || "application/octet-stream";
    const record = {
      id: `${now}-${Math.random().toString(36).slice(2, 9)}`,
      name: name || "filenest-output",
      type,
      category: detectCategory(type, name),
      size,
      tool: tool || "Filenest",
      createdAt: now,
      lastAccessedAt: now,
      data
    };

    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const req = tx.objectStore(STORE_NAME).put(record);
        req.onerror = () => reject(req.error || new Error("Failed to write file to My Files."));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("Failed to save file to My Files."));
      });
    } catch (err) {
      if (err && err.name === "QuotaExceededError") {
        throw new Error("Browser storage quota exceeded. Please delete older files in My Files.");
      }
      throw err;
    }

    return { record: { ...record, blob }, cleanup };
  }

  window.FilenestStorage = {
    DEFAULT_BUDGET_BYTES,
    isAutoSaveEnabled,
    setAutoSaveEnabled,
    getStorageBudget,
    setStorageBudget,
    requestPersistence,
    isPersisted,
    getBrowserStorageEstimate,
    listFiles,
    getFile,
    deleteFile,
    clearAll,
    getLibraryStats,
    saveFile
  };
})();

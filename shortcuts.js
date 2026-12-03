(function (factory) {
  const api = factory();
  globalThis.ShortcutList = api;
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  }
})(function () {
  'use strict';

  const MAX = 30;
  const TITLE_MAX = 40;
  const ID_MAX = 80;

  function emptyDocument() {
    return { version: 1, shortcuts: [] };
  }

  function newId() {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
    return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }

  function finish(list) {
    return {
      version: 1,
      shortcuts: list.map((item, index) => ({
        id: item.id,
        title: item.title,
        url: item.url,
        order: index,
      })),
    };
  }

  function hostnameOf(url) {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  }

  function cleanTitle(title, fallback) {
    if (title != null && typeof title !== 'string') return null;
    const trimmed = typeof title === 'string' ? title.trim() : '';
    const value = trimmed || String(fallback || '').trim();
    if (!value || value.length > TITLE_MAX) return null;
    return value.slice(0, TITLE_MAX);
  }

  function normalizeUrl(input) {
    if (typeof input !== 'string') return null;
    let raw = input.trim();
    if (!raw || /\s/.test(raw)) return null;
    if (/^(javascript|data|chrome|chrome-extension|file|about|blob|vbscript|ftp):/i.test(raw)) {
      return null;
    }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
      raw = `https://${raw.replace(/^\/\//, '')}`;
    } else if (/^http:\/\//i.test(raw)) {
      raw = `https://${raw.slice('http://'.length)}`;
    }
    let url;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' || !url.hostname) return null;
    return url.href;
  }

  function storedHttps(value) {
    if (typeof value !== 'string') return null;
    const raw = value.trim();
    if (!raw || /\s/.test(raw)) return null;
    if (!/^https:\/\//i.test(raw)) return null;
    let url;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' || !url.hostname) return null;
    return url.href;
  }

  function parseEntry(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    if (typeof entry.id !== 'string') return null;
    const id = entry.id.trim();
    if (!id || id.length > ID_MAX) return null;
    if (typeof entry.title !== 'string') return null;
    const title = entry.title.trim();
    if (!title || title.length > TITLE_MAX) return null;
    const url = storedHttps(entry.url);
    if (!url) return null;
    const order = typeof entry.order === 'number' && Number.isFinite(entry.order)
      ? entry.order
      : Number.MAX_SAFE_INTEGER;
    return { id, title, url, order };
  }

  function parseDocument(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyDocument();
    if (raw.version !== 1 || !Array.isArray(raw.shortcuts)) return emptyDocument();
    const ranked = [];
    raw.shortcuts.forEach((entry, index) => {
      const parsed = parseEntry(entry);
      if (!parsed) return;
      ranked.push({ parsed, index });
    });
    ranked.sort((a, b) => a.parsed.order - b.parsed.order || a.index - b.index);
    const seen = new Set();
    const kept = [];
    for (const row of ranked) {
      if (seen.has(row.parsed.id)) continue;
      seen.add(row.parsed.id);
      kept.push(row.parsed);
      if (kept.length === MAX) break;
    }
    return finish(kept);
  }

  function currentList(doc) {
    return parseDocument(doc).shortcuts.map((item) => ({
      id: item.id,
      title: item.title,
      url: item.url,
      order: item.order,
    }));
  }

  function canAdd(doc) {
    return currentList(doc).length < MAX;
  }

  function addShortcut(doc, input) {
    const current = currentList(doc);
    if (current.length >= MAX) return { ok: false, error: 'full' };
    const source = input || {};
    const url = normalizeUrl(source.url);
    if (!url) return { ok: false, error: 'invalid-url' };
    const title = cleanTitle(source.title, hostnameOf(url));
    if (!title) return { ok: false, error: 'invalid-title' };
    current.push({ id: newId(), title, url, order: current.length });
    return { ok: true, doc: finish(current) };
  }

  function updateShortcut(doc, id, input) {
    const current = currentList(doc);
    const index = current.findIndex((item) => item.id === id);
    if (index < 0) return { ok: false, error: 'not-found' };
    const source = input || {};
    const url = normalizeUrl(source.url);
    if (!url) return { ok: false, error: 'invalid-url' };
    const title = cleanTitle(source.title, hostnameOf(url));
    if (!title) return { ok: false, error: 'invalid-title' };
    const next = current.slice();
    next[index] = {
      id: current[index].id,
      title,
      url,
      order: current[index].order,
    };
    return { ok: true, doc: finish(next) };
  }

  function removeShortcut(doc, id) {
    const current = currentList(doc);
    if (!current.some((item) => item.id === id)) return { ok: false, error: 'not-found' };
    return { ok: true, doc: finish(current.filter((item) => item.id !== id)) };
  }

  function moveShortcut(doc, id, toIndex) {
    const current = currentList(doc);
    const from = current.findIndex((item) => item.id === id);
    if (from < 0) return { ok: false, error: 'not-found' };
    if (!Number.isInteger(toIndex)) return { ok: false, error: 'invalid-index' };
    const item = current[from];
    const next = current.filter((entry) => entry.id !== id);
    const index = Math.min(Math.max(toIndex, 0), next.length);
    next.splice(index, 0, item);
    return { ok: true, doc: finish(next) };
  }

  return {
    MAX,
    emptyDocument,
    parseDocument,
    addShortcut,
    updateShortcut,
    removeShortcut,
    moveShortcut,
    canAdd,
  };
});

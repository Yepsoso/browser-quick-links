(function () {
  'use strict';

  const KEY = 'shortcuts';
  const List = globalThis.ShortcutList;

  const grid = document.getElementById('shortcut-grid');
  const fullCount = document.getElementById('full-count');
  const searchForm = document.getElementById('search-form');
  const searchInput = document.getElementById('search-input');
  const backdrop = document.getElementById('backdrop');
  const dialog = document.getElementById('shortcut-dialog');
  const dialogHeading = document.getElementById('dialog-heading');
  const fieldTitle = document.getElementById('field-title');
  const fieldUrl = document.getElementById('field-url');
  const dialogError = document.getElementById('dialog-error');
  const contextMenu = document.getElementById('context-menu');

  let state = List.emptyDocument();
  let dialogMode = null;
  let editingId = null;
  let menuId = null;
  let dragId = null;
  let justDragged = false;
  let openedMenuAt = 0;

  function hasStorage() {
    return Boolean(globalThis.chrome && chrome.storage && chrome.storage.local);
  }

  function sameDoc(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function errorText(code) {
    if (code === 'invalid-url') return '请输入有效的网址';
    if (code === 'full') return `已达到 ${List.MAX} 个上限`;
    if (code === 'invalid-title') return '名称需为 1 到 40 个字符';
    return '无法保存';
  }

  function showError(message) {
    dialogError.textContent = message;
    dialogError.hidden = false;
  }

  function hideError() {
    dialogError.textContent = '';
    dialogError.hidden = true;
  }

  function closeMenu() {
    contextMenu.hidden = true;
    menuId = null;
  }

  function closeDialog() {
    backdrop.hidden = true;
    dialogMode = null;
    editingId = null;
    hideError();
  }

  function openDialog(mode, shortcut) {
    closeMenu();
    dialogMode = mode;
    editingId = shortcut ? shortcut.id : null;
    dialogHeading.textContent = mode === 'edit' ? '修改快捷方式' : '添加快捷方式';
    fieldTitle.value = shortcut ? shortcut.title : '';
    fieldUrl.value = shortcut ? shortcut.url : '';
    hideError();
    backdrop.hidden = false;
    fieldTitle.focus();
    fieldTitle.select();
  }

  function queryDestination(query) {
    const text = query.trim();
    if (!text) return null;
    if (/^https?:\/\//i.test(text)) return text;
    if (!/\s/.test(text) && (text.includes('.') || /^https?:/i.test(text))) {
      return `https://${text}`;
    }
    return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
  }

  function letterOf(title) {
    const first = Array.from(title.trim())[0] || '?';
    return first.toLocaleUpperCase();
  }

  function faviconUrl(pageUrl) {
    try {
      const host = new URL(pageUrl).hostname;
      if (!host) return '';
      return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
    } catch {
      return '';
    }
  }

  function makeCircle(shortcut) {
    const circle = document.createElement('span');
    circle.className = 'circle';
    const src = faviconUrl(shortcut.url);
    if (!src) {
      circle.append(letterNode(shortcut.title));
      return circle;
    }
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.referrerPolicy = 'no-referrer';
    img.src = src;
    img.addEventListener('error', () => {
      img.replaceWith(letterNode(shortcut.title));
    });
    circle.append(img);
    return circle;
  }

  function letterNode(title) {
    const span = document.createElement('span');
    span.className = 'letter';
    span.textContent = letterOf(title);
    return span;
  }

  function labelNode(text) {
    const span = document.createElement('span');
    span.className = 'label';
    span.textContent = text;
    return span;
  }

  function shortcutTile(shortcut) {
    const link = document.createElement('a');
    link.className = 'tile';
    link.href = shortcut.url;
    link.draggable = true;
    link.dataset.id = shortcut.id;
    link.title = shortcut.title;
    link.append(makeCircle(shortcut), labelNode(shortcut.title));

    link.addEventListener('click', (event) => {
      if (justDragged) {
        event.preventDefault();
        justDragged = false;
      }
    });

    link.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      event.stopPropagation();
      openedMenuAt = Date.now();
      openMenu(event.clientX, event.clientY, shortcut.id);
    });

    link.addEventListener('dragstart', (event) => {
      dragId = shortcut.id;
      justDragged = true;
      link.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', shortcut.id);
    });

    link.addEventListener('dragend', () => {
      dragId = null;
      link.classList.remove('dragging');
      clearDropTargets();
      setTimeout(() => {
        justDragged = false;
      }, 0);
    });

    link.addEventListener('dragover', (event) => {
      if (!dragId || dragId === shortcut.id) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      link.classList.add('drop-target');
    });

    link.addEventListener('dragleave', () => {
      link.classList.remove('drop-target');
    });

    link.addEventListener('drop', (event) => {
      event.preventDefault();
      link.classList.remove('drop-target');
      const fromId = dragId || event.dataTransfer.getData('text/plain');
      if (!fromId || fromId === shortcut.id) return;
      const result = List.moveShortcut(state, fromId, shortcut.order);
      if (result.ok) persist(result.doc);
    });

    return link;
  }

  function addTile() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tile add-tile';
    button.setAttribute('aria-label', '添加快捷方式');
    const circle = document.createElement('span');
    circle.className = 'circle';
    circle.append(plusIcon());
    button.append(circle, labelNode('添加快捷方式'));
    button.addEventListener('click', () => openDialog('add'));
    return button;
  }

  function plusIcon() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('fill', '#1a73e8');
    path.setAttribute('d', 'M11 4.5h2v6.5h6.5v2H13v6.5h-2V13H4.5v-2H11z');
    svg.append(path);
    return svg;
  }

  function clearDropTargets() {
    grid.querySelectorAll('.drop-target').forEach((node) => node.classList.remove('drop-target'));
  }

  function render() {
    const shortcuts = state.shortcuts.slice().sort((a, b) => a.order - b.order);
    const fragment = document.createDocumentFragment();
    shortcuts.forEach((shortcut) => fragment.append(shortcutTile(shortcut)));
    if (List.canAdd(state)) fragment.append(addTile());
    grid.replaceChildren(fragment);
    grid.hidden = false;
    const full = !List.canAdd(state);
    fullCount.hidden = !full;
    fullCount.textContent = `${shortcuts.length}/${List.MAX}`;
  }

  function persist(doc) {
    state = doc;
    render();
    if (!hasStorage()) return;
    chrome.storage.local.set({ [KEY]: doc }).catch(() => {});
  }

  function openMenu(x, y, id) {
    menuId = id;
    contextMenu.hidden = false;
    contextMenu.style.left = '0px';
    contextMenu.style.top = '0px';
    const rect = contextMenu.getBoundingClientRect();
    const left = Math.min(Math.max(8, x), window.innerWidth - rect.width - 8);
    const top = Math.min(Math.max(8, y), window.innerHeight - rect.height - 8);
    contextMenu.style.left = `${left}px`;
    contextMenu.style.top = `${top}px`;
  }

  searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const destination = queryDestination(searchInput.value);
    if (destination) location.assign(destination);
  });

  searchForm.addEventListener('click', (event) => {
    if (event.target === searchForm || event.target.closest('.search-icon, .search-tools')) {
      searchInput.focus();
    }
  });

  dialog.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = { title: fieldTitle.value, url: fieldUrl.value };
    const result = dialogMode === 'edit'
      ? List.updateShortcut(state, editingId, input)
      : List.addShortcut(state, input);
    if (!result.ok) {
      showError(errorText(result.error));
      fieldUrl.focus();
      return;
    }
    persist(result.doc);
    closeDialog();
  });

  dialog.addEventListener('click', (event) => event.stopPropagation());
  backdrop.addEventListener('click', () => closeDialog());
  document.getElementById('btn-cancel').addEventListener('click', () => closeDialog());

  contextMenu.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || !menuId) return;
    const id = menuId;
    const shortcut = state.shortcuts.find((item) => item.id === id);
    closeMenu();
    if (!shortcut) return;
    if (button.dataset.action === 'edit') openDialog('edit', shortcut);
    if (button.dataset.action === 'remove') {
      const result = List.removeShortcut(state, id);
      if (result.ok) persist(result.doc);
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (contextMenu.hidden) return;
    if (Date.now() - openedMenuAt < 400) return;
    if (event.button !== 0) return;
    if (contextMenu.contains(event.target)) return;
    closeMenu();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeMenu();
    if (!backdrop.hidden) closeDialog();
  });

  window.addEventListener('resize', () => {
    if (!contextMenu.hidden) closeMenu();
  });

  function onStorageChanged(changes, area) {
    if (area !== 'local' || !Object.prototype.hasOwnProperty.call(changes, KEY)) return;
    const next = List.parseDocument(changes[KEY] && changes[KEY].newValue);
    if (sameDoc(next, state)) return;
    state = next;
    render();
    if (editingId && !state.shortcuts.some((item) => item.id === editingId)) closeDialog();
  }

  async function boot() {
    if (hasStorage()) {
      try {
        const data = await chrome.storage.local.get(KEY);
        state = List.parseDocument(data[KEY]);
      } catch {
        state = List.emptyDocument();
      }
      chrome.storage.onChanged.addListener(onStorageChanged);
    }
    render();
    searchInput.focus();
  }

  boot();
})();

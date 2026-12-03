import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  MAX,
  emptyDocument,
  parseDocument,
  addShortcut,
  updateShortcut,
  removeShortcut,
  moveShortcut,
  canAdd,
} = require('../shortcuts.js');

function fill(count, doc = emptyDocument()) {
  for (let i = 0; i < count; i += 1) {
    const result = addShortcut(doc, {
      title: `站点${i}`,
      url: `https://site${i}.example/p`,
    });
    assert.equal(result.ok, true, result.error);
    doc = result.doc;
  }
  return doc;
}

function orders(doc) {
  return doc.shortcuts.map((item) => item.order);
}

test('MAX is 30 and an empty document can accept a shortcut', () => {
  assert.equal(MAX, 30);
  const empty = emptyDocument();
  assert.deepEqual(empty, { version: 1, shortcuts: [] });
  assert.equal(canAdd(empty), true);
});

test('caps at 30 and rejects the 31st without mutating the full document', () => {
  const full = fill(MAX);
  assert.equal(full.shortcuts.length, MAX);
  assert.equal(canAdd(full), false);
  assert.deepEqual(orders(full), Array.from({ length: MAX }, (_, index) => index));
  const snapshot = structuredClone(full);
  const rejected = addShortcut(full, { title: '溢出', url: 'https://overflow.example/' });
  assert.deepEqual(rejected, { ok: false, error: 'full' });
  assert.deepEqual(full, snapshot);
  assert.equal(canAdd(fill(MAX - 1)), true);
});

test('normalizes hosts, upgrades http, and rejects non-https schemes', () => {
  const added = addShortcut(emptyDocument(), { title: '  Example  ', url: 'example.com/docs' });
  assert.equal(added.ok, true);
  assert.equal(added.doc.shortcuts[0].title, 'Example');
  assert.equal(added.doc.shortcuts[0].url, 'https://example.com/docs');
  assert.equal(added.doc.shortcuts[0].order, 0);

  const derived = addShortcut(emptyDocument(), { title: '   ', url: 'http://www.example.com/a' });
  assert.equal(derived.ok, true);
  assert.equal(derived.doc.shortcuts[0].title, 'www.example.com');
  assert.equal(derived.doc.shortcuts[0].url, 'https://www.example.com/a');

  for (const url of [
    'javascript:alert(1)',
    'data:text/html,hi',
    'chrome://settings',
    'file:///tmp/x',
    'ftp://example.com',
    'not a url',
    '',
  ]) {
    assert.deepEqual(
      addShortcut(emptyDocument(), { title: '坏', url }),
      { ok: false, error: 'invalid-url' },
      url,
    );
  }

  const tooLong = addShortcut(emptyDocument(), {
    title: 'a'.repeat(41),
    url: 'https://example.com',
  });
  assert.deepEqual(tooLong, { ok: false, error: 'invalid-title' });
  assert.equal(addShortcut(emptyDocument(), { title: 'a'.repeat(40), url: 'https://example.com' }).ok, true);
});

test('update changes one shortcut and rejects a bad url', () => {
  const doc = fill(2);
  const target = doc.shortcuts[1];
  const snapshot = structuredClone(doc);
  const updated = updateShortcut(doc, target.id, {
    title: '  新名称  ',
    url: 'example.org/x',
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.doc.shortcuts[1].id, target.id);
  assert.equal(updated.doc.shortcuts[1].title, '新名称');
  assert.equal(updated.doc.shortcuts[1].url, 'https://example.org/x');
  assert.equal(updated.doc.shortcuts[1].order, 1);
  assert.equal(updated.doc.shortcuts[0].id, doc.shortcuts[0].id);
  assert.deepEqual(doc, snapshot);

  const rejected = updateShortcut(doc, target.id, { title: '新名称', url: 'javascript:alert(1)' });
  assert.deepEqual(rejected, { ok: false, error: 'invalid-url' });
  assert.deepEqual(updateShortcut(doc, 'missing', { title: '新名称', url: 'https://example.com' }), {
    ok: false,
    error: 'not-found',
  });
});

test('remove reindexes orders and does not mutate the input', () => {
  const doc = fill(4);
  const removedId = doc.shortcuts[1].id;
  const snapshot = structuredClone(doc);
  const next = removeShortcut(doc, removedId);
  assert.equal(next.ok, true);
  assert.equal(next.doc.shortcuts.length, 3);
  assert.equal(next.doc.shortcuts.some((item) => item.id === removedId), false);
  assert.deepEqual(orders(next.doc), [0, 1, 2]);
  assert.deepEqual(next.doc.shortcuts.map((item) => item.id), [
    doc.shortcuts[0].id,
    doc.shortcuts[2].id,
    doc.shortcuts[3].id,
  ]);
  assert.deepEqual(doc, snapshot);
  assert.deepEqual(removeShortcut(doc, 'missing'), { ok: false, error: 'not-found' });
});

test('move reindexes to a contiguous order and lands on the requested index', () => {
  const doc = fill(4);
  const moving = doc.shortcuts[0];
  const snapshot = structuredClone(doc);
  const moved = moveShortcut(doc, moving.id, 3);
  assert.equal(moved.ok, true);
  assert.deepEqual(moved.doc.shortcuts.map((item) => item.title), ['站点1', '站点2', '站点3', '站点0']);
  assert.deepEqual(orders(moved.doc), [0, 1, 2, 3]);
  assert.equal(moved.doc.shortcuts[3].id, moving.id);
  assert.deepEqual(doc, snapshot);

  const toFront = moveShortcut(moved.doc, moving.id, 0);
  assert.equal(toFront.ok, true);
  assert.equal(toFront.doc.shortcuts[0].id, moving.id);
  assert.deepEqual(orders(toFront.doc), [0, 1, 2, 3]);
  assert.deepEqual(moveShortcut(doc, 'missing', 0), { ok: false, error: 'not-found' });
});

test('parser drops bad urls, duplicate ids, long titles, and enforces the cap', () => {
  const shortcuts = [
    { id: 'js', title: '脚本', url: 'javascript:alert(1)', order: 0 },
    { id: 'http', title: '明文', url: 'http://http.example/', order: 1 },
    { id: 'ok', title: '  保留  ', url: 'https://ok.example/path', order: 5 },
    { id: 'ok', title: '重复', url: 'https://dup.example/', order: 6 },
    { id: 'long', title: 'x'.repeat(41), url: 'https://long.example/', order: 2 },
    { id: '', title: '无编号', url: 'https://noid.example/', order: 3 },
    { id: 'file', title: '文件', url: 'file:///tmp/x', order: 4 },
    { id: 'gap', title: '间隔', url: 'https://gap.example/', order: 9 },
  ];
  const raw = { version: 1, shortcuts };
  const snapshot = structuredClone(raw);
  const parsed = parseDocument(raw);
  assert.deepEqual(parsed.shortcuts.map((item) => item.id), ['ok', 'gap']);
  assert.deepEqual(parsed.shortcuts.map((item) => item.title), ['保留', '间隔']);
  assert.deepEqual(orders(parsed), [0, 1]);
  assert.equal(parsed.shortcuts[0].url, 'https://ok.example/path');
  assert.deepEqual(raw, snapshot);

  const overflow = [];
  for (let i = 0; i < MAX + 1; i += 1) {
    overflow.push({
      id: `id-${i}`,
      title: `T${i}`,
      url: `https://ex${i}.example/`,
      order: MAX - i,
    });
  }
  overflow.splice(3, 0, { id: 'bad', title: '坏', url: 'data:text/html,hi', order: -1 });
  const capped = parseDocument({ version: 1, shortcuts: overflow });
  assert.equal(capped.shortcuts.length, MAX);
  assert.deepEqual(orders(capped), Array.from({ length: MAX }, (_, index) => index));
  assert.equal(capped.shortcuts[0].id, `id-${MAX}`);
  assert.equal(capped.shortcuts[MAX - 1].id, 'id-1');
  assert.equal(capped.shortcuts.some((item) => item.id === 'id-0' || item.id === 'bad'), false);
});

test('parser returns an empty document for garbage', () => {
  const empty = emptyDocument();
  for (const raw of [null, undefined, 'shortcuts', 1, [], { version: 2, shortcuts: [] }, { version: 1 }, { shortcuts: [] }]) {
    assert.deepEqual(parseDocument(raw), empty);
  }
});

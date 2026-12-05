import assert from 'node:assert/strict';
import { test } from 'node:test';
import { history, redo, undo } from '@codemirror/commands';
import { EditorState, Transaction } from '@codemirror/state';
import { decodeSource, encodeSource, lineLayout, sourceExtensions } from '../src/source.ts';

test('UTF-8 fixtures round trip without newline or BOM normalization', () => {
  for (const source of [
    '', '\ufeff', '# TOML', '# TOML\n', '# TOML\r\n',
    '\ufeff# Zürich\r\n[city]\nname = "東京 🐙"\r\nnotes = """\nhello\r\n"""',
    '\ufeff\ufeffname = "first BOM remains metadata and second is text"',
  ]) {
    const bytes = new TextEncoder().encode(source);
    const { doc, layout } = decodeSource(bytes);
    assert.deepEqual(encodeSource(doc, layout), bytes);
  }
  assert.throws(() => decodeSource(Uint8Array.of(0xff, 0xfe, 0, 0)));
  assert.throws(() => decodeSource(new TextEncoder().encode('a\rb')));
});

test('mixed separators survive insertion, deletion, grouped undo and redo', () => {
  const original = 'a\r\nb\nc\r\n';
  const { doc, layout } = decodeSource(new TextEncoder().encode(original));
  let state = EditorState.create({ doc, extensions: [history(), sourceExtensions(layout)] });
  const editor = { get state() { return state; }, dispatch(transaction) { state = transaction.state; } };
  const source = () => new TextDecoder().decode(encodeSource(state.doc, state.field(lineLayout)));

  editor.dispatch(state.update({ changes: { from: 3, to: 4, insert: '' }, annotations: Transaction.userEvent.of('input.type') }));
  assert.equal(source(), 'a\r\nbc\r\n');
  editor.dispatch(state.update({ changes: { from: 3, insert: '\n' }, annotations: Transaction.userEvent.of('input.type') }));
  assert.equal(source(), 'a\r\nb\r\nc\r\n');
  assert.equal(undo(editor), true);
  if (source() !== original) assert.equal(undo(editor), true);
  assert.equal(source(), original);
  assert.equal(redo(editor), true);
  if (source() !== 'a\r\nb\r\nc\r\n') assert.equal(redo(editor), true);
  assert.equal(source(), 'a\r\nb\r\nc\r\n');
});

test('mixed separators track multiple simultaneous changes at line boundaries', () => {
  const { doc, layout } = decodeSource(new TextEncoder().encode('a\nb\r\nc\nd'));
  const state = EditorState.create({ doc, extensions: sourceExtensions(layout) });
  const { state: next } = state.update({ changes: [
    { from: 1, insert: '\nX' }, { from: 3, to: 4, insert: '-' }, { from: 6, insert: '\nY' },
  ] });
  assert.equal(new TextDecoder().decode(encodeSource(next.doc, next.field(lineLayout))), 'a\nX\nb-c\n\nYd');
});

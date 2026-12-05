import { invertedEffects } from '@codemirror/commands';
import { ChangeDesc, MapMode, StateEffect, StateField, Text } from '@codemirror/state';

type Separator = '\n' | '\r\n';
type LineBreak = { offset: number; separator: Separator };
type Layout = { bom: boolean; insertedSeparator: Separator; breaks: readonly LineBreak[] };

const utf8 = new TextEncoder();
const bomBytes = Uint8Array.of(0xef, 0xbb, 0xbf);

export function decodeSource(bytes: Uint8Array): { doc: Text; layout: Layout } {
  const bom = bomBytes.every((byte, index) => bytes[index] === byte);
  const original = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(bom ? 3 : 0));
  if (/\r(?!\n)/.test(original)) throw new Error('This prototype accepts LF and CRLF line endings.');

  const breaks: LineBreak[] = [];
  let removedCarriageReturns = 0;
  for (const match of original.matchAll(/\r?\n/g)) {
    const separator = match[0] as Separator;
    breaks.push({ offset: match.index - removedCarriageReturns, separator });
    if (separator === '\r\n') removedCarriageReturns++;
  }
  return {
    doc: Text.of(original.split(/\r?\n/)),
    layout: { bom, breaks, insertedSeparator: breaks[0]?.separator ?? '\n' },
  };
}

export function encodeSource(doc: Text, layout: Layout): Uint8Array {
  const lines = doc.toJSON();
  if (lines.length !== layout.breaks.length + 1) throw new Error('Line ending metadata is incomplete.');
  const chunks = [layout.bom ? '\ufeff' : '', lines[0]];
  for (const [index, entry] of layout.breaks.entries()) chunks.push(entry.separator, lines[index + 1]);
  const source = chunks.join('');
  if (!source.isWellFormed()) throw new Error('The editor contains an unpaired Unicode surrogate.');
  return utf8.encode(source);
}

function updateBreaks(layout: Layout, changes: ChangeDesc, doc: Text): Layout {
  const breaks: LineBreak[] = [];
  for (const entry of layout.breaks) {
    const offset = changes.mapPos(entry.offset, 1, MapMode.TrackAfter);
    if (offset !== null) breaks.push({ offset, separator: entry.separator });
  }
  changes.iterChangedRanges((_fromOld, _toOld, from, to) => {
    for (let line = doc.lineAt(from); line.to < to; line = doc.line(line.number + 1)) {
      breaks.push({ offset: line.to, separator: layout.insertedSeparator });
    }
  });
  breaks.sort((first, second) => first.offset - second.offset);
  return { ...layout, breaks };
}

const restoreLayout = StateEffect.define<Layout>();

export const lineLayout = StateField.define<Layout>({
  create: () => ({ bom: false, insertedSeparator: '\n', breaks: [] }),
  update(layout, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(restoreLayout)) layout = effect.value;
    }
    if (transaction.effects.some(effect => effect.is(restoreLayout))) return layout;
    return transaction.docChanged ? updateBreaks(layout, transaction.changes, transaction.newDoc) : layout;
  },
});

export function sourceExtensions(layout: Layout) {
  return [
    lineLayout.init(() => layout),
    invertedEffects.of(transaction => transaction.docChanged
      ? [restoreLayout.of(transaction.startState.field(lineLayout))]
      : []),
  ];
}

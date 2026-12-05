import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { tags } from '@lezer/highlight';

const highlight = HighlightStyle.define([
  { tag: tags.comment, color: 'var(--b3-theme-on-surface)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--b3-card-success-color)' },
  { tag: [tags.number, tags.bool, tags.atom], color: 'var(--b3-card-warning-color)' },
  { tag: [tags.definition(tags.propertyName), tags.propertyName, tags.variableName, tags.heading], color: 'var(--b3-theme-primary)' },
]);

export const tomlFormat = {
  id: 'toml',
  name: 'TOML',
  extension: '.toml',
  mime: 'application/toml',
  extensions: [StreamLanguage.define(toml), syntaxHighlighting(highlight)],
} as const;

export function formatForFile(fileName: string): typeof tomlFormat | undefined {
  return fileName.toLowerCase().endsWith(tomlFormat.extension) ? tomlFormat : undefined;
}

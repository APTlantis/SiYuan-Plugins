import { formatForFile } from './format.ts';

export type Outcome = 'imported' | 'recovered' | 'collision' | 'skipped' | 'failed';
export type ImportResult = { path: string; outcome: Outcome; detail?: string; anchorId?: string };
export type PickedFile = Pick<File, 'name' | 'webkitRelativePath' | 'arrayBuffer'>;
export type InputFile = { file: PickedFile; path: string; directories: string[]; name: string };

export function safeTitle(value: string): boolean {
  return value.length > 0 && [...value].length <= 512 && value.trim() === value && !value.endsWith('.')
    && !/[\\/<>:"|?*\u0000-\u001f\u007f]/.test(value)
    && !/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(value);
}

export function planInput(files: Iterable<PickedFile>, directory: boolean): (InputFile | ImportResult)[] {
  const input = Array.from(files, file => ({ file, path: directory ? file.webkitRelativePath : file.name }));
  const seen = new Set<string>();
  return input.map(({ file, path }) => {
    const parts = path.split('/');
    const name = parts.at(-1) ?? '';
    if ((directory && parts.length < 2) || parts.length > 129 || name !== file.name || !parts.every(safeTitle)) {
      return { path: path || file.name, outcome: 'skipped', detail: 'The selected path contains a name SiYuan cannot safely use.' };
    }
    if (!formatForFile(name)) return { path, outcome: 'skipped', detail: 'Unsupported extension.' };
    const key = path.normalize('NFC').toLowerCase();
    if (seen.has(key)) return { path, outcome: 'collision', detail: 'This relative path occurs more than once in the selection.' };
    seen.add(key);
    return { file, path, directories: parts.slice(0, -1), name };
  });
}

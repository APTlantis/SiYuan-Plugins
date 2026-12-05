import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { searchKeymap } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { tomlFormat } from './format.ts';
import { problem, type Anchor } from './import.ts';
import { decodeSource, encodeSource, lineLayout, sourceExtensions } from './source.ts';
import { RawSource, type Revision } from './storage.ts';
import { button } from './ui.ts';

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

function download(bytes: Uint8Array, name: string) {
  const blob = new Blob([Uint8Array.from(bytes)], { type: tomlFormat.mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export class SourceEditor {
  private view?: EditorView;
  private current?: Revision;
  private stopped = false;
  private changed = false;
  private timer?: ReturnType<typeof setTimeout>;
  private pending: Promise<void> = Promise.resolve();
  private readonly status = document.createElement('p');
  private readonly toolbar = document.createElement('div');
  private readonly mount = document.createElement('div');
  private readonly recovery = document.createElement('div');
  private readonly root: Element;
  private readonly store: RawSource;
  private readonly anchor: Anchor;
  private readonly removeTab: () => void;
  private readonly verifyAccess: () => Promise<void>;

  constructor(root: Element, store: RawSource, anchor: Anchor, removeTab: () => void, verifyAccess: () => Promise<void>) {
    this.root = root;
    this.store = store;
    this.anchor = anchor;
    this.removeTab = removeTab;
    this.verifyAccess = verifyAccess;
    root.classList.add('polyglot-source');
    this.toolbar.className = 'polyglot-source__bar';
    this.recovery.className = 'polyglot-source__recovery';
    this.mount.className = 'polyglot-source__mount';
    this.status.setAttribute('role', 'status');
    this.status.textContent = 'Loading TOML…';
    root.replaceChildren(this.toolbar, this.status, this.recovery, this.mount);
  }

  async open() {
    await this.verifyAccess();
    const revision = await this.store.read();
    if (this.stopped) return;
    if (!revision) throw new Error('The source has no verified revision. See the recovery guide.');
    this.current = revision;
    this.toolbar.append(
      button('Save', () => this.schedule(() => this.save())),
      button('Export TOML', () => this.requestExport()),
      button('Close', () => this.requestClose()),
    );
    this.mountSource(revision.bytes);
    await this.showRecovery(revision);
  }

  async dispose() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.pending;
    try {
      await this.checkpoint();
    } finally {
      this.view?.destroy();
    }
  }

  private async showRecovery(revision: Revision) {
    for (const token of await this.store.draftBases()) {
      const draft = await this.store.readDraft(token);
      if (!draft || sameBytes(draft, revision.bytes) || this.stopped) continue;
      const row = document.createElement('div');
      const text = document.createElement('span');
      text.textContent = token === revision.token ? 'An unsaved draft is available.' : `Draft based on revision ${Number(token.slice(0, 8))}.`;
      row.append(text);
      if (token === revision.token) row.append(button('Restore draft', () => {
        if (this.dirty()) {
          this.report(new Error('Save or export your current edits before restoring the draft.'));
          return;
        }
        this.mountSource(draft);
        this.changed = true;
        this.status.textContent = 'Draft restored. Save to commit it.';
        row.remove();
      }));
      row.append(button('Export draft', () => download(draft, this.draftName())),
        button('Discard draft', () => this.schedule(async () => {
          await this.store.removeDraft(token);
          row.remove();
        })));
      this.recovery.append(row);
    }
  }

  private mountSource(bytes: Uint8Array) {
    const { doc, layout } = decodeSource(bytes);
    this.view?.destroy();
    this.view = new EditorView({
      parent: this.mount,
      state: EditorState.create({
        doc,
        extensions: [
          lineNumbers(), history(), sourceExtensions(layout), tomlFormat.extensions,
          keymap.of([{ key: 'Mod-s', run: () => { this.schedule(() => this.save()); return true; } },
            ...searchKeymap, ...historyKeymap, ...defaultKeymap]),
          EditorView.contentAttributes.of({ 'aria-label': 'TOML source', spellcheck: 'false' }),
          EditorView.updateListener.of(update => {
            if (!update.docChanged) return;
            this.changed = true;
            this.status.textContent = 'Unsaved changes';
            clearTimeout(this.timer);
            this.timer = setTimeout(() => this.schedule(async () => {
              if (await this.checkpoint()) this.status.textContent = 'Draft checkpointed. Save to commit it.';
            }), 250);
          }),
        ],
      }),
    });
    this.status.textContent = 'Stored revision loaded.';
  }

  private bytes(): Uint8Array {
    if (!this.view) throw new Error('The TOML editor is still loading.');
    const { state } = this.view;
    return encodeSource(state.doc, state.field(lineLayout));
  }

  private dirty(): boolean {
    return !!this.view && !!this.current && !sameBytes(this.current.bytes, this.bytes());
  }

  private schedule(action: () => Promise<void>) {
    if (this.stopped) return;
    this.pending = this.pending.then(action).catch(error => this.report(error));
  }

  private report(error: unknown) {
    this.status.textContent = problem(error);
  }

  private async checkpoint(): Promise<boolean> {
    if (!this.view || !this.current || !this.changed) return false;
    const bytes = this.bytes();
    if (sameBytes(bytes, this.current.bytes)) {
      await this.store.removeDraft(this.current.token);
      return false;
    }
    await this.verifyAccess();
    await this.store.writeDraft(this.current.token, bytes);
    return true;
  }

  private async save() {
    if (!this.current) return;
    const bytes = this.bytes();
    const previous = this.current;
    if (sameBytes(bytes, previous.bytes)) {
      this.status.textContent = 'Stored revision is current.';
      return;
    }
    await this.verifyAccess();
    await this.store.writeDraft(previous.token, bytes);
    this.current = await this.store.commit(bytes, previous.token);
    await this.store.removeDraft(previous.token);
    this.recovery.replaceChildren();
    this.status.textContent = sameBytes(bytes, this.bytes()) ? 'Saved and verified.' : 'New changes are still unsaved.';
  }

  private draftName(): string {
    return `${this.anchor.fileName.slice(0, -tomlFormat.extension.length)}.draft.toml`;
  }

  private exportStored() {
    if (!this.current) return;
    download(this.current.bytes, this.anchor.fileName);
    this.status.textContent = 'Exported the stored revision.';
  }

  private requestExport() {
    if (!this.dirty()) {
      this.exportStored();
      return;
    }
    this.confirm('Export TOML', 'Choose which version to export.', [
      ['Save and export', dialog => this.schedule(async () => {
        await this.save();
        if (!this.dirty()) { this.exportStored(); dialog.close(); }
      })],
      ['Export committed file', dialog => { this.exportStored(); dialog.close(); }],
      ['Export draft', dialog => { download(this.bytes(), this.draftName()); dialog.close(); }],
    ]);
  }

  private requestClose() {
    if (!this.dirty()) { this.removeTab(); return; }
    this.confirm('Close TOML source', 'Save changes before closing?', [
      ['Save', () => this.schedule(async () => { await this.save(); if (!this.dirty()) this.removeTab(); })],
      ['Discard', () => this.schedule(async () => {
        if (!this.current) return;
        clearTimeout(this.timer);
        await this.store.removeDraft(this.current.token);
        this.mountSource(this.current.bytes);
        this.changed = false;
        this.removeTab();
      })],
    ]);
  }

  private confirm(title: string, message: string, actions: [string, (dialog: HTMLDialogElement) => void][]) {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', title);
    const prompt = document.createElement('p');
    prompt.textContent = message;
    dialog.append(prompt);
    for (const [label, action] of actions) dialog.append(button(label, () => action(dialog)));
    dialog.append(button('Cancel', () => dialog.close()));
    dialog.addEventListener('close', () => dialog.remove());
    this.root.append(dialog);
    dialog.showModal();
  }
}

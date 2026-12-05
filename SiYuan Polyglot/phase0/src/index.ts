import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { searchKeymap } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { Plugin, openTab, showMessage } from 'siyuan';
import { post, workspaceFiles } from './api.ts';
import { decodeSource, encodeSource, lineLayout, sourceExtensions } from './source.ts';
import { documentIdPattern, RawSource, storageRoot, type Revision } from './storage.ts';

const tabType = 'source';
const anchorTitle = 'polyglot-phase0.toml';
const anchorIntro = 'SiYuan Polyglot Phase 0 source anchor.';
const gatePath = `${storageRoot}/experiment.json`;
type Gate = { purpose: 'polyglot-disposable-phase0'; notebookId: string; anchorId: string };

const highlight = HighlightStyle.define([
  { tag: tags.comment, color: 'var(--b3-theme-on-surface)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--b3-card-success-color)' },
  { tag: [tags.number, tags.bool, tags.atom], color: 'var(--b3-card-warning-color)' },
  { tag: [tags.definition(tags.propertyName), tags.propertyName, tags.variableName, tags.heading], color: 'var(--b3-theme-primary)' },
]);

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function control(label: string, action: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'b3-button b3-button--outline';
  button.textContent = label;
  button.addEventListener('click', action);
  return button;
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

async function runExclusive<T>(id: string, action: () => Promise<T>): Promise<T> {
  if (!navigator.locks) throw new Error('This host does not provide the editor lock required by the experiment.');
  return navigator.locks.request(`siyuan-polyglot-phase0:${id}`, { ifAvailable: true }, async lock => {
    if (!lock) throw new Error('This TOML source is already open or busy in another window.');
    return action();
  });
}

class SourceEditor {
  private view?: EditorView;
  private current?: Revision;
  private disposed = false;
  private draftManaged = false;
  private timer?: ReturnType<typeof setTimeout>;
  private pending: Promise<void> = Promise.resolve();
  private readonly status = document.createElement('p');
  private readonly bar = document.createElement('div');
  private readonly mount = document.createElement('div');

  constructor(
    private readonly root: Element,
    private readonly store: RawSource,
    private readonly removeTab: () => void,
  ) {
    root.classList.add('polyglot-phase0');
    this.bar.className = 'polyglot-phase0__bar';
    this.mount.className = 'polyglot-phase0__mount';
    this.status.setAttribute('role', 'status');
    this.status.textContent = 'Loading stored TOML…';
    root.replaceChildren(this.bar, this.status, this.mount);
  }

  async open() {
    const revision = await this.store.read();
    if (this.disposed) return;
    if (!revision) throw new Error('The source has no verified revision. Check the storage recovery instructions.');
    this.current = revision;
    const draft = await this.store.readDraft(revision.token);
    if (this.disposed) return;
    this.bar.append(
      control('Save', () => this.schedule(() => this.save())),
      control('Export TOML', () => this.schedule(() => this.export())),
      control('Close', () => this.confirmClose()),
    );
    this.mountSource(revision.bytes);
    if (draft && !sameBytes(draft, revision.bytes)) {
      this.status.textContent = 'A checkpointed draft is available.';
      const decision = document.createElement('div');
      decision.append(control('Restore draft', () => {
        this.draftManaged = true;
        this.mountSource(draft);
        this.status.textContent = 'Draft restored. Save to commit it.';
        decision.remove();
      }), control('Discard draft', () => this.schedule(async () => {
        await this.store.removeDraft(revision.token);
        this.mountSource(revision.bytes);
        this.status.textContent = 'Draft discarded.';
        decision.remove();
      })));
      this.bar.hidden = true;
      this.mount.hidden = true;
      this.root.insertBefore(decision, this.mount);
    }
  }

  report(error: unknown) {
    this.status.textContent = errorText(error);
    showMessage(errorText(error), 5000, 'error');
  }

  async dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
    await this.pending;
    try {
      await this.checkpoint();
    } catch (error) {
      this.report(error);
    } finally {
      this.view?.destroy();
    }
  }

  private mountSource(bytes: Uint8Array) {
    const { doc, layout } = decodeSource(bytes);
    this.view?.destroy();
    this.bar.hidden = false;
    this.mount.hidden = false;
    this.view = new EditorView({
      parent: this.mount,
      state: EditorState.create({
        doc,
        extensions: [
          lineNumbers(), history(), sourceExtensions(layout), StreamLanguage.define(toml), syntaxHighlighting(highlight),
          keymap.of([{ key: 'Mod-s', run: () => { this.schedule(() => this.save()); return true; } },
            ...searchKeymap, ...historyKeymap, ...defaultKeymap]),
          EditorView.contentAttributes.of({ 'aria-label': 'TOML source', spellcheck: 'false' }),
          EditorView.updateListener.of(update => {
            if (!update.docChanged) return;
            this.draftManaged = true;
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
    if (!this.view) throw new Error('The TOML editor has not loaded.');
    const { state } = this.view;
    return encodeSource(state.doc, state.field(lineLayout));
  }

  private schedule(action: () => Promise<void>) {
    this.pending = this.pending.then(async () => {
      if (!this.disposed) await action();
    }).catch(error => this.report(error));
  }

  private async checkpoint(): Promise<boolean> {
    if (!this.view || !this.current || !this.draftManaged) return false;
    const bytes = this.bytes();
    if (sameBytes(bytes, this.current.bytes)) {
      await this.store.removeDraft(this.current.token);
      return false;
    }
    await this.store.writeDraft(this.current.token, bytes);
    return true;
  }

  private async save() {
    if (!this.current) return;
    const bytes = this.bytes();
    const previous = this.current;
    if (sameBytes(bytes, previous.bytes)) {
      await this.store.removeDraft(previous.token);
      this.status.textContent = 'No changes to save.';
      return;
    }
    await this.store.writeDraft(previous.token, bytes);
    this.current = await this.store.commit(bytes, previous.token);
    await this.store.removeDraft(previous.token);
    this.status.textContent = sameBytes(bytes, this.bytes()) ? 'Saved and verified.' : 'New changes are still unsaved.';
  }

  private async export() {
    if (!this.current) return;
    if (!sameBytes(this.current.bytes, this.bytes())) {
      this.status.textContent = 'Save your changes before exporting TOML.';
      return;
    }
    const blob = new Blob([Uint8Array.from(this.current.bytes)], { type: 'application/toml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = anchorTitle;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    this.status.textContent = 'Exported the stored revision.';
  }

  private confirmClose() {
    if (!this.current || sameBytes(this.current.bytes, this.bytes())) {
      this.removeTab();
      return;
    }
    const dialog = document.createElement('dialog');
    const prompt = document.createElement('p');
    prompt.textContent = 'Save changes before closing?';
    dialog.append(prompt, control('Save', () => this.schedule(async () => {
      await this.save();
      if (this.current && sameBytes(this.current.bytes, this.bytes())) this.removeTab();
    })), control('Discard', () => this.schedule(async () => {
      if (!this.current) return;
      clearTimeout(this.timer);
      await this.store.removeDraft(this.current.token);
      this.mountSource(this.current.bytes);
      this.removeTab();
    })), control('Cancel', () => dialog.close()));
    dialog.addEventListener('close', () => dialog.remove());
    this.root.append(dialog);
    dialog.showModal();
  }
}

export default class PolyglotPhase0 extends Plugin {
  private gate?: Gate;
  private readonly editors = new Map<Element, { close: () => void }>();

  onload() {
    const plugin = this;
    this.addTab({
      type: tabType,
      init() { plugin.mountEditor(this.element, this.data?.anchorId, () => this.tab.close()); },
      beforeDestroy() { plugin.editors.get(this.element)?.close(); },
      destroy() { plugin.editors.delete(this.element); },
    });
    this.eventBus.on('open-menu-doctree', ({ detail }) => {
      const gate = this.gate;
      if (!gate || detail.type !== 'doc' || detail.items.length !== 1 || detail.items[0].id !== gate.anchorId) return;
      detail.menu.addItem({ label: 'Open TOML source', click: () => {
        void this.openSource(gate.anchorId).catch(error => showMessage(errorText(error), 5000, 'error'));
      } });
    });
    void this.loadGate().catch(error => showMessage(errorText(error), 5000, 'error'));
  }

  onunload() {
    for (const editor of this.editors.values()) editor.close();
  }

  onDataChanged() {
    // The editor handles its own storage writes and verifies the revision on the next save.
  }

  private async loadGate() {
    const bytes = await workspaceFiles.read(gatePath);
    if (!bytes) return;
    const gate = JSON.parse(new TextDecoder().decode(bytes)) as Gate;
    if (gate.purpose !== 'polyglot-disposable-phase0' || !documentIdPattern.test(gate.notebookId)
      || !documentIdPattern.test(gate.anchorId)) throw new Error('Invalid disposable Phase 0 workspace marker.');
    this.gate = gate;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.toml';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.value = '';
      if (file) void this.importFixture(gate, file).catch(error => showMessage(errorText(error), 8000, 'error'));
    });
    this.addTopBar({
      id: 'import-toml-fixture', icon: 'iconUpload', title: 'Import Phase 0 TOML fixture', position: 'right',
      callback: () => input.click(),
    });
  }

  private async importFixture(gate: Gate, file: File) {
    if (!file.name.toLowerCase().endsWith('.toml')) throw new Error('Select a TOML fixture.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    decodeSource(bytes);
    await runExclusive(gate.anchorId, async () => {
      const store = new RawSource(workspaceFiles, gate.anchorId);
      const existing = await store.read();
      if (existing && (existing.parent !== null || !sameBytes(existing.bytes, bytes))) {
        throw new Error('This disposable experiment already has a different source.');
      }
      if (existing) {
        const { documents, missingIDs } = await post<{
          documents: { id: string; parentID: string | null; title: { text: string } }[];
          missingIDs: string[];
        }>('/api/filetree/getDocPaths', { notebook: gate.notebookId, ids: [gate.anchorId] });
        const known = documents[0];
        if (known) {
          const { kramdown } = await post<{ kramdown: string }>('/api/block/getBlockKramdown', { id: gate.anchorId });
          if (known.id !== gate.anchorId || known.parentID !== null || known.title.text !== anchorTitle
            || !kramdown.includes(anchorIntro)) throw new Error('The test anchor changed. Open it from the tree to recover the source.');
          return;
        }
        if (!missingIDs.includes(gate.anchorId)) throw new Error('SiYuan could not confirm the test anchor state.');
      } else {
        await store.commit(bytes, null);
      }
      const anchor = await post<{ id: string }>('/api/filetree/createDocByParent', {
        id: gate.anchorId,
        notebook: gate.notebookId,
        parentID: null,
        title: { format: 'plain', text: anchorTitle },
        nameConditions: [{ parentID: null, title: anchorTitle, expectedID: null }],
        markdown: `${anchorIntro} Use **Open TOML source** from this document’s tree menu. The verified TOML revisions are in the Phase 0 plugin storage directory.`,
      });
      if (anchor.id !== gate.anchorId) throw new Error('SiYuan returned an unexpected document ID.');
    });
    await this.openSource(gate.anchorId);
  }

  private async openSource(anchorId: string) {
    await openTab({ app: this.app, custom: { id: `${this.name}${tabType}`, title: anchorTitle, icon: 'iconCode', data: { anchorId } } });
  }

  private mountEditor(element: Element, anchorId: unknown, close: () => void) {
    let release: () => void = () => {};
    const closed = new Promise<void>(resolve => { release = resolve; });
    const handle = { close: release };
    this.editors.set(element, handle);
    void this.mountVerifiedEditor(element, anchorId, close, closed).catch(error => {
      element.textContent = errorText(error);
    });
  }

  private async mountVerifiedEditor(element: Element, anchorId: unknown, close: () => void, closed: Promise<void>) {
    const bytes = await workspaceFiles.read(gatePath);
    if (!bytes || typeof anchorId !== 'string' || !documentIdPattern.test(anchorId)) throw new Error('Disposable workspace marker required.');
    const gate = JSON.parse(new TextDecoder().decode(bytes)) as Gate;
    if (gate.purpose !== 'polyglot-disposable-phase0' || gate.anchorId !== anchorId) throw new Error('The tab does not belong to this experiment.');
    await runExclusive(anchorId, async () => {
      const editor = new SourceEditor(element, new RawSource(workspaceFiles, anchorId), close);
      try {
        await editor.open();
        await closed;
      } finally {
        await editor.dispose();
      }
    });
  }
}

import { Dialog, Menu, Plugin, openTab, showMessage } from 'siyuan';
import { post, workspaceFiles } from './api.ts';
import { SourceEditor } from './editor.ts';
import type { ImportResult, PickedFile } from './files.ts';
import { importFiles, listAnchors, problem, readAnchor } from './import.ts';
import { assertWritableNotebook, notebookHost, writableNotebook, type Destination } from './notebook.ts';
import { documentIdPattern, RawSource } from './storage.ts';
import { button, exclusive } from './ui.ts';

const tabType = 'source';
const labels = { imported: 'Imported', recovered: 'Recovered', collision: 'Collision', skipped: 'Skipped', failed: 'Failed' };

function alertError(error: unknown) {
  const text = document.createElement('span');
  text.textContent = problem(error);
  showMessage(text.innerHTML, 6000, 'error');
}

function body(dialog: Dialog): HTMLElement {
  return dialog.element.querySelector<HTMLElement>('.polyglot-dialog')!;
}

export default class SiYuanPolyglot extends Plugin {
  private readonly anchors = new Set<string>();
  private readonly editors = new Map<Element, { close: () => void; completed: Promise<void> }>();
  private readonly opening = new Set<string>();
  private updates?: BroadcastChannel;
  private refresh?: ReturnType<typeof setTimeout>;

  onload() {
    if (window.siyuan.config?.readonly || window.siyuan.isPublish) return;
    const plugin = this;
    this.addTab({
      type: tabType,
      init() { plugin.mountEditor(this.element, this.data?.anchorId, () => this.tab.close()); },
      beforeDestroy() { plugin.editors.get(this.element)?.close(); },
      destroy() { plugin.editors.delete(this.element); },
    });
    this.addTopBar({
      id: 'import-toml', icon: 'iconUpload', title: 'Polyglot import', position: 'right',
      callback: event => {
        const menu = new Menu('siyuan-polyglot-import');
        menu.addItem({ label: 'Import TOML file…', click: () => this.pick(false) });
        menu.addItem({ label: 'Import TOML directory…', click: () => this.pick(true) });
        menu.open({ x: event.clientX, y: event.clientY });
      },
    });
    this.eventBus.on('open-menu-doctree', ({ detail }) => {
      if (detail.items.length !== 1 || !['doc', 'notebook'].includes(detail.type)) return;
      const item = detail.items[0];
      const isNotebook = detail.type === 'notebook';
      const notebook = item.notebookId || (isNotebook ? item.id : '');
      if (!documentIdPattern.test(notebook) || !documentIdPattern.test(item.id)) return;
      if (!isNotebook && this.anchors.has(item.id)) {
        detail.menu.addItem({ label: 'Open TOML source', click: () => { void this.openSource(item.id).catch(alertError); } });
      }
      const target = { notebook, parentID: isNotebook || item.id === notebook ? null : item.id };
      detail.menu.addItem({ label: 'Import TOML file here…', click: () => this.pick(false, target) });
      detail.menu.addItem({ label: 'Import TOML directory here…', click: () => this.pick(true, target) });
    });
    this.updates = new BroadcastChannel('siyuan-polyglot-anchors');
    this.updates.onmessage = () => this.queueRefresh();
    return this.refreshAnchors().catch(alertError);
  }

  onDataChanged() {
    // Source writes are already tracked by the editor. Refresh the document menu only when imports notify it.
  }

  async onunload() {
    clearTimeout(this.refresh);
    const updates = this.updates;
    this.updates = undefined;
    updates?.close();
    const sessions = [...this.editors.values()];
    for (const editor of sessions) editor.close();
    await Promise.all(sessions.map(editor => editor.completed));
  }

  private queueRefresh() {
    clearTimeout(this.refresh);
    this.refresh = setTimeout(() => { void this.refreshAnchors().catch(alertError); }, 150);
  }

  private async refreshAnchors() {
    const ids = await listAnchors(workspaceFiles);
    this.anchors.clear();
    for (const id of ids) this.anchors.add(id);
  }

  private pick(directory: boolean, target?: Destination) {
    const input = document.createElement('input');
    input.type = 'file';
    if (directory) {
      input.setAttribute('webkitdirectory', '');
      input.multiple = true;
    } else input.accept = '.toml';
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])];
      if (files.length) void this.runImport(files, directory, target).catch(alertError);
    }, { once: true });
    input.click();
  }

  private async chooseNotebook(): Promise<Destination | null> {
    const notebooks = (await notebookHost.list()).filter(writableNotebook);
    if (!notebooks.length) throw new Error('Open an unencrypted SiYuan notebook before importing TOML.');
    return new Promise(resolve => {
      let selected: Destination | null = null;
      const dialog = new Dialog({
        title: 'Choose destination notebook', content: '<div class="polyglot-dialog"></div>', width: '420px',
        destroyCallback: () => resolve(selected),
      });
      const root = body(dialog);
      const label = document.createElement('label');
      label.textContent = 'Notebook';
      const select = document.createElement('select');
      select.className = 'b3-select';
      for (const notebook of notebooks) select.add(new Option(notebook.name, notebook.id));
      label.append(select);
      root.append(label, button('Import', () => {
        selected = { notebook: select.value, parentID: null };
        dialog.destroy();
      }), button('Cancel', () => dialog.destroy()));
      select.focus();
    });
  }

  private async runImport(files: PickedFile[], directory: boolean, target?: Destination) {
    const destination = target ?? await this.chooseNotebook();
    if (!destination) return;
    await exclusive('import', async () => {
      const dialog = new Dialog({ title: 'TOML import', content: '<div class="polyglot-dialog"></div>', width: '550px' });
      const root = body(dialog);
      const status = document.createElement('p');
      status.setAttribute('role', 'status');
      status.textContent = `Importing ${files.length} selected ${files.length === 1 ? 'file' : 'files'}…`;
      const list = document.createElement('ul');
      list.className = 'polyglot-dialog__results';
      root.append(status, list, button('Close', () => dialog.destroy()));
      const counts = { imported: 0, recovered: 0, collision: 0, skipped: 0, failed: 0 };
      try {
        await importFiles(notebookHost, workspaceFiles, destination, files, directory, result => {
          counts[result.outcome]++;
          this.showImportResult(list, result);
        });
        status.textContent = Object.entries(counts).filter(([, count]) => count > 0)
          .map(([kind, count]) => `${count} ${kind === 'collision' && count > 1 ? 'collisions' : kind}`).join(' · ');
      } catch (error) {
        status.textContent = problem(error);
      } finally {
        if (counts.imported || counts.recovered) this.updates?.postMessage('imports');
      }
    });
  }

  private showImportResult(list: HTMLElement, result: ImportResult) {
    const item = document.createElement('li');
    const entry = document.createElement('span');
    entry.textContent = `${result.path} · ${labels[result.outcome]}${result.detail ? ` · ${result.detail}` : ''}`;
    item.append(entry);
    if (result.anchorId) {
      const id = result.anchorId;
      this.anchors.add(id);
      item.append(button('Open source', () => { void this.openSource(id).catch(alertError); }));
    }
    list.append(item);
  }

  private async openSource(id: string) {
    const existing = this.getOpenedTab()[tabType]?.find(model => model.data?.anchorId === id);
    if (existing) {
      existing.tab.parent.switchTab(existing.tab.headElement);
      return;
    }
    if (this.opening.has(id)) return;
    this.opening.add(id);
    try {
      const anchor = await readAnchor(workspaceFiles, id);
      if (!anchor) throw new Error('The source record is missing. See the recovery guide.');
      await openTab({ app: this.app, openNewTab: true, custom: {
        id: `${this.name}${tabType}`, title: anchor.fileName, icon: 'iconCode', data: { anchorId: id },
      } });
    } finally {
      this.opening.delete(id);
    }
  }

  private mountEditor(element: Element, anchorId: unknown, close: () => void) {
    let release: () => void = () => {};
    const closed = new Promise<void>(resolve => { release = resolve; });
    const completed = this.mountVerifiedEditor(element, anchorId, close, closed).catch(error => {
      element.textContent = problem(error);
      alertError(error);
    });
    this.editors.set(element, { close: release, completed });
  }

  private async mountVerifiedEditor(element: Element, anchorId: unknown, close: () => void, closed: Promise<void>) {
    if (typeof anchorId !== 'string' || !documentIdPattern.test(anchorId)) throw new Error('Invalid TOML source ID.');
    await exclusive(anchorId, async () => {
      const anchor = await readAnchor(workspaceFiles, anchorId);
      if (!anchor) throw new Error('The source record is missing. See the recovery guide.');
      const verify = async () => {
        const location = await post<{ notebook: string }>('/api/filetree/getPathByID', { id: anchorId });
        await assertWritableNotebook(notebookHost, location.notebook);
      };
      const editor = new SourceEditor(element, new RawSource(workspaceFiles, anchorId), anchor, close, verify);
      try {
        await editor.open();
        await closed;
      } finally {
        await editor.dispose();
      }
    });
  }
}

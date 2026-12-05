import { Dialog, Plugin, fetchSyncPost, showMessage } from "siyuan";
import {
  analyzeSource,
  filenameFromTitle,
  makeIdentity,
  sourceFromMarkdown,
} from "./analyzer";
import {
  FIELD_ALIASES,
  mappedRecordValues,
  suggestedFieldMap,
} from "./database";
import type {
  AnalysisResult,
  ArtifactRecord,
  ArtifactState,
  AttributeViewKey,
  DatabaseTarget,
  Disposition,
  ExecutionState,
  PluginConfig,
  SourceBlock,
  TriageChoices,
} from "./types";

type ApiResponse<T> = { code: number; msg: string; data: T };
type SqlBlock = {
  id: string;
  root_id: string;
  box: string;
  hpath: string;
  content: string;
  markdown: string;
  type: string;
};
type Notebook = { id: string; name: string; closed: boolean };
type AttributeViewResponse = {
  name: string;
  viewID: string;
  view: {
    columns?: AttributeViewKey[];
    fields?: AttributeViewKey[];
    groups?: Array<{
      columns?: AttributeViewKey[];
      fields?: AttributeViewKey[];
    }>;
  };
};

const CONFIG_FILE = "config.json";
const ATTR_PREFIX = "custom-code-artifact-intake-";
const DEFAULT_CONFIG: PluginConfig = {
  database: null,
  fieldMap: {},
  sourceOrigin: "Imported chat/archive material",
  rememberChoices: true,
  defaults: {
    artifactState: "Full",
    executionState: "Untested",
    disposition: "Keep",
    notes: "",
  },
};

export default class CodeArtifactIntakePlugin extends Plugin {
  private dialog?: Dialog;
  private config: PluginConfig = structuredClone(DEFAULT_CONFIG);
  private databaseKeys: AttributeViewKey[] = [];
  private databases: DatabaseTarget[] = [];

  private readonly blockMenuHandler = (
    event: CustomEvent<{
      menu: { addItem: (item: unknown) => void };
      blockElements: HTMLElement[];
    }>,
  ) => {
    const element = event.detail.blockElements?.[0];
    if (
      event.detail.blockElements?.length !== 1 ||
      !isCodeBlockElement(element)
    )
      return;
    event.detail.menu.addItem({
      icon: "iconCode",
      label: this.i18n.openIntake ?? "Register code artifact",
      click: () => this.openFromElement(element),
    });
  };

  async onload(): Promise<void> {
    this.config = normalizeConfig(await this.loadData(CONFIG_FILE));
    this.addIcons(
      '<symbol id="iconCodeArtifactIntake" viewBox="0 0 32 32"><path d="M11.2 7 2 16l9.2 9 2.3-2.4L6.8 16l6.7-6.6L11.2 7zm9.6 0-2.3 2.4 6.7 6.6-6.7 6.6 2.3 2.4 9.2-9-9.2-9zM18.1 4l-7 24h3.5l7-24h-3.5z"/></symbol>',
    );
    this.addCommand({
      langKey: "openIntake",
      callback: () => this.openFromActiveBlock(),
    });
    this.addCommand({
      langKey: "configure",
      callback: () => this.openConfiguration(),
    });
    this.addTopBar({
      icon: "iconCodeArtifactIntake",
      title: this.i18n.topBarTitle ?? "Register the active code block",
      position: "right",
      callback: () => this.openFromActiveBlock(),
    });
    this.eventBus.on("click-blockicon", this.blockMenuHandler as never);
  }

  onunload(): void {
    this.eventBus.off("click-blockicon", this.blockMenuHandler as never);
    this.dialog?.destroy();
  }

  private async openFromActiveBlock(): Promise<void> {
    const selection = window.getSelection();
    const node = selection?.anchorNode;
    const element = (
      node instanceof Element ? node : node?.parentElement
    )?.closest<HTMLElement>("[data-node-id]");
    if (!element || !isCodeBlockElement(element)) {
      showMessage(
        "Place the cursor in one code block, then try again.",
        4000,
        "error",
      );
      return;
    }
    await this.openFromElement(element);
  }

  private async openFromElement(element: HTMLElement): Promise<void> {
    try {
      if (!this.config.database && !(await this.tryAutoConfigureDatabase())) {
        showMessage(
          "Choose a target SiYuan database before registering artifacts.",
          5000,
          "error",
        );
        await this.openConfiguration();
        return;
      }
      const source = await this.readSourceBlock(
        element.dataset.nodeId ?? "",
        nearestHeading(element),
      );
      const extracted = sourceFromMarkdown(source.markdown, source.content);
      const analysis = await analyzeSource(
        extracted.source,
        extracted.language,
      );
      const attrs = await this.getBlockAttrs(source.id);
      const identity =
        attrs[`${ATTR_PREFIX}identity`] ||
        makeIdentity(analysis.language, source.id);
      const duplicateIds = await this.findDuplicateBlocks(
        analysis.rawSha256,
        source.id,
      );
      this.openIntakeDialog(source, analysis, identity, attrs, duplicateIds);
    } catch (error) {
      showMessage(
        `Code Artifact Intake: ${errorMessage(error)}`,
        7000,
        "error",
      );
    }
  }

  private async readSourceBlock(
    id: string,
    heading: string,
  ): Promise<SourceBlock> {
    if (!/^\d{14}-[a-z0-9]{7}$/.test(id))
      throw new Error("The selected block has no valid SiYuan block ID.");
    const response = await apiPost<SqlBlock[]>("/api/query/sql", {
      stmt: `SELECT id, root_id, box, hpath, content, markdown, type FROM blocks WHERE id = '${id}' LIMIT 1`,
    });
    const row = response[0];
    if (!row || row.type !== "c")
      throw new Error("The selected block is not an indexed code block.");
    const notebookResponse = await apiPost<{ notebooks: Notebook[] }>(
      "/api/notebook/lsNotebooks",
      {},
    );
    const notebookName =
      notebookResponse.notebooks.find((notebook) => notebook.id === row.box)
        ?.name ?? row.box;
    const title = heading || filenameFromTitle("", row.hpath);
    return {
      id: row.id,
      rootId: row.root_id,
      notebookId: row.box,
      notebookName,
      hpath: row.hpath,
      content: row.content,
      markdown: row.markdown,
      title,
      filename: filenameFromTitle(title, row.hpath),
    };
  }

  private openIntakeDialog(
    source: SourceBlock,
    analysis: AnalysisResult,
    identity: string,
    attrs: Record<string, string>,
    duplicateIds: string[],
  ): void {
    this.dialog?.destroy();
    this.dialog = new Dialog({
      title: this.i18n.dialogTitle ?? "Code artifact intake",
      content: '<div class="code-artifact-intake-root"></div>',
      width: "560px",
    });
    const previousItem = attrs[`${ATTR_PREFIX}item-id`];
    const previousHash = attrs[`${ATTR_PREFIX}raw-sha256`];
    const status = previousItem
      ? previousHash === analysis.rawSha256
        ? `<div class="code-artifact-intake__notice">Already registered · Process updates the existing record.</div>`
        : `<div class="code-artifact-intake__notice code-artifact-intake__notice--warning">Previously registered, but the source changed · Process refreshes metadata and hashes.</div>`
      : "";
    const duplicate = duplicateIds.length
      ? `<div class="code-artifact-intake__notice code-artifact-intake__notice--warning">Duplicate raw hash on ${duplicateIds.length} other block${duplicateIds.length === 1 ? "" : "s"}: ${escapeHtml(duplicateIds.join(", "))}</div>`
      : "";
    this.dialogRoot().innerHTML = `<form class="code-artifact-intake">
      <div class="code-artifact-intake__summary">
        <div class="code-artifact-intake__title" title="${escapeHtml(source.title)}">${escapeHtml(source.title)}</div>
        <div>${escapeHtml(analysis.language)}</div>
        <div class="code-artifact-intake__meta">${analysis.lineCount.toLocaleString()} lines · ${analysis.characterCount.toLocaleString()} chars · ${analysis.dependencies.length} dependencies · ${analysis.functions.length} functions · ${analysis.classes.length} classes/types</div>
        <div class="code-artifact-intake__hash">${escapeHtml(analysis.rawSha256.slice(0, 8))}…${escapeHtml(analysis.rawSha256.slice(-4))}</div>
      </div>
      ${status}${duplicate}
      ${choiceGroup("artifactState", "Artifact state", ["Full", "Partial", "Stub", "Unknown"], this.config.defaults.artifactState, ["1", "2", "3", "4"])}
      ${choiceGroup("executionState", "Execution state", ["Untested", "Works", "Broken", "Partial"], this.config.defaults.executionState, ["Q", "W", "E", "R"])}
      ${choiceGroup("disposition", "Disposition", ["Keep", "Repair", "Promote", "Archive", "Ignore"], this.config.defaults.disposition, ["A", "S", "D", "F", "G"])}
      <details><summary class="code-artifact-intake__hint">Add notes</summary><textarea class="b3-text-field code-artifact-intake__notes" name="notes" rows="2" placeholder="Optional operator note"></textarea></details>
      <div class="b3-dialog__action"><button class="b3-button b3-button--cancel" type="button" data-action="cancel">Cancel</button><span class="fn__flex-1"></span><button class="b3-button b3-button--primary" type="submit" data-action="process">Process</button></div>
    </form>`;
    const form = this.dialogRoot().querySelector("form") as HTMLFormElement;
    form
      .querySelector("[data-action=cancel]")
      ?.addEventListener("click", () => this.dialog?.destroy());
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.processArtifact(
        source,
        analysis,
        identity,
        attrs,
        readChoices(form),
      );
    });
    form.addEventListener("keydown", (event) => this.handleShortcut(event));
    requestAnimationFrame(() =>
      (
        form.querySelector("[data-action=process]") as HTMLButtonElement
      )?.focus(),
    );
  }

  private handleShortcut(event: KeyboardEvent): void {
    if (
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.target instanceof HTMLTextAreaElement ||
      event.target instanceof HTMLInputElement
    )
      return;
    const shortcuts: Record<string, [string, string]> = {
      "1": ["artifactState", "Full"],
      "2": ["artifactState", "Partial"],
      "3": ["artifactState", "Stub"],
      "4": ["artifactState", "Unknown"],
      q: ["executionState", "Untested"],
      w: ["executionState", "Works"],
      e: ["executionState", "Broken"],
      r: ["executionState", "Partial"],
      a: ["disposition", "Keep"],
      s: ["disposition", "Repair"],
      d: ["disposition", "Promote"],
      f: ["disposition", "Archive"],
      g: ["disposition", "Ignore"],
    };
    const target = shortcuts[event.key.toLowerCase()];
    if (!target) return;
    const input = this.dialogRoot().querySelector<HTMLInputElement>(
      `input[name="${target[0]}"][value="${target[1]}"]`,
    );
    if (input) {
      input.checked = true;
      event.preventDefault();
    }
  }

  private async processArtifact(
    source: SourceBlock,
    analysis: AnalysisResult,
    identity: string,
    attrs: Record<string, string>,
    choices: TriageChoices,
  ): Promise<void> {
    const target = this.config.database;
    if (!target) return;
    const button = this.dialogRoot().querySelector(
      "[data-action=process]",
    ) as HTMLButtonElement;
    button.disabled = true;
    button.textContent = "Processing…";
    try {
      const sourceDocument =
        attrs[`${ATTR_PREFIX}source-document`] || source.hpath;
      const sourceFilename =
        attrs[`${ATTR_PREFIX}source-filename`] || source.filename;
      const sourceNotebook =
        attrs[`${ATTR_PREFIX}source-notebook`] || source.notebookName;
      const sourceNotebookId =
        attrs[`${ATTR_PREFIX}source-notebook-id`] || source.notebookId;
      const record = buildRecord(
        source,
        analysis,
        identity,
        choices,
        this.config.sourceOrigin,
        {
          sourceDocument,
          sourceFilename,
          sourceNotebook,
          sourceNotebookId,
        },
      );
      let itemId =
        attrs[`${ATTR_PREFIX}av-id`] === target.avId
          ? attrs[`${ATTR_PREFIX}item-id`]
          : "";
      if (!itemId) {
        itemId = newNodeId();
        await apiPost<null>("/api/av/addAttributeViewBlocks", {
          avID: target.avId,
          blockID: target.blockId,
          viewID: target.viewId,
          groupID: "",
          previousID: "",
          srcs: [
            {
              id: source.id,
              isDetached: false,
              content: identity,
              itemID: itemId,
            },
          ],
          ignoreDefaultFill: false,
        });
      }
      await this.setRegistrationAttrs(
        source,
        analysis,
        identity,
        target.avId,
        itemId,
        "pending",
        {
          sourceDocument,
          sourceFilename,
          sourceNotebook,
          sourceNotebookId,
        },
      );
      const keys = this.databaseKeys.length
        ? this.databaseKeys
        : await this.loadDatabaseKeys(target);
      for (const entry of mappedRecordValues(
        record,
        keys,
        this.config.fieldMap,
      )) {
        await apiPost("/api/av/setAttributeViewBlockAttr", {
          avID: target.avId,
          keyID: entry.key.id,
          itemID: itemId,
          value: entry.value,
        });
      }
      await this.setRegistrationAttrs(
        source,
        analysis,
        identity,
        target.avId,
        itemId,
        "complete",
        {
          sourceDocument,
          sourceFilename,
          sourceNotebook,
          sourceNotebookId,
        },
      );
      if (this.config.rememberChoices) {
        this.config.defaults = { ...choices, notes: "" };
        await this.saveData(CONFIG_FILE, this.config);
      }
      this.dialog?.destroy();
      showMessage(
        `✓ ${identity} registered · ${choices.artifactState} · ${choices.executionState} · ${choices.disposition} · ${analysis.dependencies.length} dependencies · ${analysis.functions.length} functions · SHA-256 ${analysis.rawSha256.slice(0, 4)}…${analysis.rawSha256.slice(-4)}`,
        5500,
      );
    } catch (error) {
      button.disabled = false;
      button.textContent = "Process";
      showMessage(
        `Registration stopped: ${errorMessage(error)}`,
        9000,
        "error",
      );
    }
  }

  private async setRegistrationAttrs(
    source: SourceBlock,
    analysis: AnalysisResult,
    identity: string,
    avId: string,
    itemId: string,
    state: string,
    provenance: {
      sourceDocument: string;
      sourceFilename: string;
      sourceNotebook: string;
      sourceNotebookId: string;
    },
  ): Promise<void> {
    await apiPost<null>("/api/attr/setBlockAttrs", {
      id: source.id,
      attrs: {
        [`${ATTR_PREFIX}identity`]: identity,
        [`${ATTR_PREFIX}av-id`]: avId,
        [`${ATTR_PREFIX}item-id`]: itemId,
        [`${ATTR_PREFIX}state`]: state,
        [`${ATTR_PREFIX}raw-sha256`]: analysis.rawSha256,
        [`${ATTR_PREFIX}normalized-sha256`]: analysis.normalizedSha256,
        [`${ATTR_PREFIX}source-document`]: provenance.sourceDocument,
        [`${ATTR_PREFIX}source-filename`]: provenance.sourceFilename,
        [`${ATTR_PREFIX}source-notebook`]: provenance.sourceNotebook,
        [`${ATTR_PREFIX}source-notebook-id`]: provenance.sourceNotebookId,
        [`${ATTR_PREFIX}processed-at`]: new Date().toISOString(),
      },
    });
  }

  private async getBlockAttrs(id: string): Promise<Record<string, string>> {
    return apiPost<Record<string, string>>("/api/attr/getBlockAttrs", { id });
  }

  private async findDuplicateBlocks(
    hash: string,
    currentId: string,
  ): Promise<string[]> {
    const rows = await apiPost<Array<{ id: string }>>("/api/query/sql", {
      stmt: `SELECT id FROM blocks WHERE id != '${currentId}' AND ial LIKE '%${ATTR_PREFIX}raw-sha256="${hash}"%' LIMIT 3`,
    });
    return rows.map((row) => row.id);
  }

  private async openConfiguration(): Promise<void> {
    try {
      this.databases = await this.discoverDatabases();
      this.dialog?.destroy();
      this.dialog = new Dialog({
        title: this.i18n.configureTitle ?? "Code artifact database",
        content: '<div class="code-artifact-intake-root"></div>',
        width: "680px",
      });
      await this.renderConfiguration(
        this.config.database?.avId ?? this.databases[0]?.avId ?? "",
      );
    } catch (error) {
      showMessage(
        `Could not load SiYuan databases: ${errorMessage(error)}`,
        7000,
        "error",
      );
    }
  }

  private async renderConfiguration(
    selectedAvId: string,
    error = "",
  ): Promise<void> {
    const target =
      this.databases.find((database) => database.avId === selectedAvId) ?? null;
    let keys: AttributeViewKey[] = [];
    if (target) keys = await this.loadDatabaseKeys(target);
    const mapping =
      target?.avId === this.config.database?.avId &&
      Object.keys(this.config.fieldMap).length
        ? this.config.fieldMap
        : suggestedFieldMap(keys);
    const options = this.databases
      .map(
        (database) =>
          `<option value="${escapeHtml(database.avId)}" ${database.avId === target?.avId ? "selected" : ""}>${escapeHtml(database.name)} — ${escapeHtml(database.hpath)}</option>`,
      )
      .join("");
    this.dialogRoot().innerHTML = `<form class="code-artifact-intake code-artifact-config">
      <p class="code-artifact-intake__hint">Choose the existing SiYuan database that receives one bound row per source code block. Missing columns are skipped; the source block is still registered as the primary row.</p>
      <label class="b3-label">Database<select class="b3-select fn__block" name="database"><option value="">Choose a database</option>${options}</select></label>
      <label class="b3-label">Source origin<input class="b3-text-field fn__block" name="sourceOrigin" value="${escapeHtml(this.config.sourceOrigin)}"></label>
      <label class="b3-label">Field mapping JSON<textarea class="b3-text-field fn__block code-artifact-config__mapping" name="fieldMap">${escapeHtml(JSON.stringify(mapping, null, 2))}</textarea></label>
      <div class="code-artifact-intake__hint">${keys.length ? `${Object.keys(mapping).length} of ${Object.keys(FIELD_ALIASES).length} logical fields matched across ${keys.length} database columns. Values may be a column name or key ID.` : "No database columns loaded."}</div>
      <label class="b3-label"><input class="b3-switch fn__flex-center" type="checkbox" name="rememberChoices" ${this.config.rememberChoices ? "checked" : ""}> Remember the last classification choices</label>
      <p class="ft__error">${escapeHtml(error)}</p>
      <div class="b3-dialog__action"><button class="b3-button b3-button--cancel" type="button" data-action="cancel">Cancel</button><span class="fn__flex-1"></span><button class="b3-button b3-button--primary" type="submit">Save</button></div>
    </form>`;
    const form = this.dialogRoot().querySelector("form") as HTMLFormElement;
    form
      .querySelector("[name=database]")
      ?.addEventListener("change", (event) => {
        void this.renderConfiguration(
          (event.target as HTMLSelectElement).value,
        ).catch((loadError) =>
          this.renderConfiguration(selectedAvId, errorMessage(loadError)),
        );
      });
    form
      .querySelector("[data-action=cancel]")
      ?.addEventListener("click", () => this.dialog?.destroy());
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.saveConfiguration(form, target);
    });
  }

  private async saveConfiguration(
    form: HTMLFormElement,
    target: DatabaseTarget | null,
  ): Promise<void> {
    try {
      if (!target) throw new Error("Choose a database.");
      const parsed = JSON.parse(
        (form.elements.namedItem("fieldMap") as HTMLTextAreaElement).value,
      ) as unknown;
      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed) ||
        Object.values(parsed).some((value) => typeof value !== "string")
      ) {
        throw new Error(
          "Field mapping must be a JSON object whose values are database column names or key IDs.",
        );
      }
      this.config = {
        ...this.config,
        database: target,
        fieldMap: parsed as Record<string, string>,
        sourceOrigin:
          (
            form.elements.namedItem("sourceOrigin") as HTMLInputElement
          ).value.trim() || DEFAULT_CONFIG.sourceOrigin,
        rememberChoices: (
          form.elements.namedItem("rememberChoices") as HTMLInputElement
        ).checked,
      };
      await this.saveData(CONFIG_FILE, this.config);
      this.dialog?.destroy();
      showMessage(
        `Code Artifact Intake will register into ${target.name}.`,
        4000,
      );
    } catch (error) {
      await this.renderConfiguration(target?.avId ?? "", errorMessage(error));
    }
  }

  private async loadDatabaseKeys(
    target: DatabaseTarget,
  ): Promise<AttributeViewKey[]> {
    const response = await apiPost<AttributeViewResponse>(
      "/api/av/renderAttributeView",
      {
        id: target.avId,
        blockID: target.blockId,
        viewID: target.viewId,
        page: 1,
        pageSize: 1,
        query: "",
        groupPaging: {},
        targetItemID: "",
        targetGroupID: "",
        createIfNotExist: false,
      },
    );
    const keys =
      response.view.columns ??
      response.view.fields ??
      response.view.groups?.[0]?.columns ??
      response.view.groups?.[0]?.fields ??
      [];
    this.databaseKeys = keys;
    if (!target.viewId && response.viewID) target.viewId = response.viewID;
    return keys;
  }

  private async tryAutoConfigureDatabase(): Promise<boolean> {
    const candidates = await this.discoverDatabases();
    const matches: Array<{
      target: DatabaseTarget;
      keys: AttributeViewKey[];
    }> = [];
    for (const target of candidates) {
      const keys = await this.loadDatabaseKeys(target);
      const names = new Set(keys.map((key) => key.name.trim().toLowerCase()));
      if (
        keys.some(
          (key) =>
            key.type === "block" &&
            key.name.trim().toLowerCase() === "artifact",
        ) &&
        ["identity", "artifact state", "source block id", "raw sha-256"].every(
          (name) => names.has(name),
        )
      ) {
        matches.push({ target, keys });
      }
    }
    if (matches.length !== 1) return false;
    const match = matches[0];
    this.databaseKeys = match.keys;
    this.config.database = match.target;
    this.config.fieldMap = suggestedFieldMap(match.keys);
    await this.saveData(CONFIG_FILE, this.config);
    return true;
  }

  private async discoverDatabases(): Promise<DatabaseTarget[]> {
    const response = await apiPost<{
      results: Array<{
        avID: string;
        avName: string;
        blockID: string;
        hPath: string;
        children?: Array<{
          viewID: string;
          viewName: string;
          blockID: string;
          hPath: string;
        }>;
      }>;
    }>("/api/av/searchAttributeView", {
      keyword: "",
      excludes: [],
      includeViewMatches: true,
    });
    return response.results.map((result) => {
      const view = result.children?.[0];
      return {
        avId: result.avID,
        blockId: view?.blockID || result.blockID,
        viewId: view?.viewID || "",
        name: result.avName,
        hpath: view?.hPath || result.hPath,
      };
    });
  }

  private dialogRoot(): HTMLElement {
    const root = this.dialog?.element.querySelector<HTMLElement>(
      ".code-artifact-intake-root",
    );
    if (!root) throw new Error("The intake panel could not be mounted.");
    return root;
  }
}

function buildRecord(
  source: SourceBlock,
  analysis: AnalysisResult,
  identity: string,
  choices: TriageChoices,
  sourceOrigin: string,
  provenance: {
    sourceDocument: string;
    sourceFilename: string;
    sourceNotebook: string;
    sourceNotebookId: string;
  },
): ArtifactRecord {
  const reviewState =
    choices.disposition === "Ignore"
      ? "ignored"
      : choices.disposition === "Promote"
        ? "promoted"
        : choices.executionState !== "Untested"
          ? "tested"
          : "triaged";
  return {
    identity,
    title: source.title,
    language: analysis.language,
    artifact_state: choices.artifactState,
    execution_state: choices.executionState,
    disposition: choices.disposition,
    review_state: reviewState,
    source_origin: sourceOrigin,
    source_document: provenance.sourceDocument,
    source_block_id: source.id,
    source_filename: provenance.sourceFilename,
    source_notebook: provenance.sourceNotebook,
    source_notebook_id: provenance.sourceNotebookId,
    source_path: provenance.sourceDocument,
    ingest_method: "SiYuan code block menu · Code Artifact Intake v0.1",
    current_document: source.hpath,
    current_notebook: source.notebookName,
    current_path: source.hpath,
    processed_date: new Date().toISOString(),
    line_count: analysis.lineCount,
    character_count: analysis.characterCount,
    dependencies: analysis.dependencies.join(", "),
    functions: analysis.functions.join(", "),
    classes_types: analysis.classes.join(", "),
    entrypoint: analysis.entrypoint,
    external_commands: analysis.externalCommands.join(", "),
    raw_sha256: analysis.rawSha256,
    normalized_sha256: analysis.normalizedSha256,
    notes: choices.notes,
  };
}

async function apiPost<T = unknown>(
  path: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = (await fetchSyncPost(
    path,
    body,
  )) as unknown as ApiResponse<T>;
  if (response.code !== 0) throw new Error(response.msg || `${path} failed.`);
  return response.data;
}

function choiceGroup(
  name: string,
  label: string,
  values: string[],
  selected: string,
  shortcuts: string[],
): string {
  return `<fieldset class="code-artifact-intake__group"><legend>${escapeHtml(label)}</legend><div class="code-artifact-intake__choices">${values.map((value, index) => `<label class="code-artifact-intake__choice"><input type="radio" name="${escapeHtml(name)}" value="${escapeHtml(value)}" ${value === selected ? "checked" : ""}><span>${escapeHtml(value)} <kbd>${shortcuts[index]}</kbd></span></label>`).join("")}</div></fieldset>`;
}

function readChoices(form: HTMLFormElement): TriageChoices {
  const data = new FormData(form);
  return {
    artifactState: String(data.get("artifactState")) as ArtifactState,
    executionState: String(data.get("executionState")) as ExecutionState,
    disposition: String(data.get("disposition")) as Disposition,
    notes: String(data.get("notes") ?? "").trim(),
  };
}

function normalizeConfig(value: unknown): PluginConfig {
  if (!value || typeof value !== "object")
    return structuredClone(DEFAULT_CONFIG);
  const stored = value as Partial<PluginConfig>;
  return {
    ...structuredClone(DEFAULT_CONFIG),
    ...stored,
    fieldMap:
      stored.fieldMap && typeof stored.fieldMap === "object"
        ? stored.fieldMap
        : {},
    defaults: { ...DEFAULT_CONFIG.defaults, ...(stored.defaults ?? {}) },
  };
}

function isCodeBlockElement(element?: HTMLElement): element is HTMLElement {
  return Boolean(
    element &&
    (element.dataset.type === "NodeCodeBlock" ||
      element.classList.contains("render-node--code")),
  );
}

function nearestHeading(element: HTMLElement): string {
  let sibling = element.previousElementSibling as HTMLElement | null;
  while (sibling) {
    if (sibling.dataset.type === "NodeHeading")
      return (sibling.textContent ?? "").trim();
    sibling = sibling.previousElementSibling as HTMLElement | null;
  }
  return "";
}

function newNodeId(): string {
  const now = new Date();
  const timestamp = [
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
  ]
    .map((value, index) => String(value).padStart(index === 0 ? 4 : 2, "0"))
    .join("");
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const random = Array.from(
    crypto.getRandomValues(new Uint8Array(7)),
    (value) => alphabet[value % alphabet.length],
  ).join("");
  return `${timestamp}-${random}`;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>'"]/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[
        character
      ] ?? character,
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

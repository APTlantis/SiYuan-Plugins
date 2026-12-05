export type ArtifactState = "Full" | "Partial" | "Stub" | "Unknown";
export type ExecutionState = "Untested" | "Works" | "Broken" | "Partial";
export type Disposition = "Keep" | "Repair" | "Promote" | "Archive" | "Ignore";

export interface TriageChoices {
  artifactState: ArtifactState;
  executionState: ExecutionState;
  disposition: Disposition;
  notes: string;
}

export interface SourceBlock {
  id: string;
  rootId: string;
  notebookId: string;
  notebookName: string;
  hpath: string;
  content: string;
  markdown: string;
  title: string;
  filename: string;
}

export interface AnalysisResult {
  language: string;
  lineCount: number;
  characterCount: number;
  dependencies: string[];
  functions: string[];
  classes: string[];
  entrypoint: string;
  externalCommands: string[];
  rawSha256: string;
  normalizedSha256: string;
}

export interface ArtifactRecord {
  [key: string]: string | number;
  identity: string;
  title: string;
  language: string;
  artifact_state: ArtifactState;
  execution_state: ExecutionState;
  disposition: Disposition;
  review_state: string;
  source_origin: string;
  source_document: string;
  source_block_id: string;
  source_filename: string;
  source_notebook: string;
  source_notebook_id: string;
  source_path: string;
  ingest_method: string;
  current_document: string;
  current_notebook: string;
  current_path: string;
  processed_date: string;
  line_count: number;
  character_count: number;
  dependencies: string;
  functions: string;
  classes_types: string;
  entrypoint: string;
  external_commands: string;
  raw_sha256: string;
  normalized_sha256: string;
  notes: string;
}

export interface DatabaseTarget {
  avId: string;
  blockId: string;
  viewId: string;
  name: string;
  hpath: string;
}

export interface PluginConfig {
  database: DatabaseTarget | null;
  fieldMap: Record<string, string>;
  sourceOrigin: string;
  rememberChoices: boolean;
  defaults: TriageChoices;
}

export interface AttributeViewKey {
  id: string;
  name: string;
  type: string;
  options?: Array<{ name: string; color: string }>;
}

import type { ArtifactRecord, AttributeViewKey } from "./types";

export const FIELD_ALIASES: Record<keyof ArtifactRecord, string[]> = {
  identity: ["identity", "artifact id", "artifact", "id"],
  title: ["title", "name", "filename/title"],
  language: ["language", "lang"],
  artifact_state: ["artifact state", "artifact_state", "completeness"],
  execution_state: ["execution state", "execution_state", "execution"],
  disposition: ["disposition", "decision"],
  review_state: ["review state", "review_state", "review"],
  source_origin: ["source origin", "source_origin", "origin"],
  source_document: ["source document", "source_document"],
  source_block_id: ["source block id", "source_block_id", "block id"],
  source_filename: ["source filename", "source_filename", "filename"],
  source_notebook: ["source notebook", "source_notebook"],
  source_notebook_id: [
    "source notebook id",
    "source_notebook_id",
    "notebook id",
  ],
  source_path: ["source path", "source_path"],
  ingest_method: ["ingest method", "ingest_method", "ingestion method"],
  current_document: ["current document", "current_document"],
  current_notebook: ["current notebook", "current_notebook"],
  current_path: ["current path", "current_path", "location"],
  processed_date: ["processed date", "processed_date", "date processed"],
  line_count: ["line count", "line_count", "lines"],
  character_count: ["character count", "character_count", "characters"],
  dependencies: ["dependencies", "imports", "modules"],
  functions: ["functions", "methods"],
  classes_types: ["classes/types", "classes types", "classes_types", "classes"],
  entrypoint: ["entrypoint", "main", "entrypoint/main"],
  external_commands: [
    "external commands",
    "external_commands",
    "executables",
    "commands",
  ],
  raw_sha256: ["raw sha-256", "raw sha256", "raw_sha256", "sha-256", "sha256"],
  normalized_sha256: [
    "normalized sha-256",
    "normalized sha256",
    "normalized_sha256",
  ],
  notes: ["notes", "note"],
};

export function resolveFieldMap(
  keys: AttributeViewKey[],
  overrides: Record<string, string> = {},
): Record<string, AttributeViewKey> {
  const result: Record<string, AttributeViewKey> = {};
  const available = keys.filter((key) => key.type !== "block");
  for (const [recordField, aliases] of Object.entries(FIELD_ALIASES)) {
    const requested = overrides[recordField]?.trim();
    const match = requested
      ? available.find(
          (key) =>
            key.id === requested ||
            normalizeName(key.name) === normalizeName(requested),
        )
      : available.find((key) =>
          aliases.some(
            (alias) => normalizeName(key.name) === normalizeName(alias),
          ),
        );
    if (match) result[recordField] = match;
  }
  return result;
}

export function suggestedFieldMap(
  keys: AttributeViewKey[],
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(resolveFieldMap(keys)).map(([field, key]) => [
      field,
      key.name,
    ]),
  );
}

export function buildCellValue(
  key: AttributeViewKey,
  raw: string | number,
): Record<string, unknown> | null {
  const text = String(raw);
  if (key.type === "text") return { type: "text", text: { content: text } };
  if (key.type === "number") {
    const number = typeof raw === "number" ? raw : Number(raw);
    return Number.isFinite(number)
      ? { type: "number", number: { content: number, isNotEmpty: true } }
      : null;
  }
  if (key.type === "date") {
    const timestamp = typeof raw === "number" ? raw : Date.parse(text);
    return Number.isFinite(timestamp)
      ? { type: "date", date: { content: timestamp, isNotEmpty: true } }
      : null;
  }
  if (key.type === "select" || key.type === "mSelect") {
    const values =
      key.type === "mSelect"
        ? text
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean)
        : [text];
    const mSelect = values.map((content, index) => ({
      content,
      color:
        key.options?.find(
          (option) => option.name.toLowerCase() === content.toLowerCase(),
        )?.color ?? String((index % 13) + 1),
    }));
    return {
      type: key.type,
      mSelect: key.type === "select" ? mSelect.slice(0, 1) : mSelect,
    };
  }
  if (key.type === "url") return { type: "url", url: { content: text } };
  if (key.type === "email") return { type: "email", email: { content: text } };
  if (key.type === "phone") return { type: "phone", phone: { content: text } };
  if (key.type === "checkbox")
    return {
      type: "checkbox",
      checkbox: { checked: /^(true|yes|1)$/i.test(text) },
    };
  return null;
}

export function mappedRecordValues(
  record: ArtifactRecord,
  keys: AttributeViewKey[],
  overrides: Record<string, string>,
): Array<{
  field: string;
  key: AttributeViewKey;
  value: Record<string, unknown>;
}> {
  const mapping = resolveFieldMap(keys, overrides);
  const values: Array<{
    field: string;
    key: AttributeViewKey;
    value: Record<string, unknown>;
  }> = [];
  for (const [field, key] of Object.entries(mapping)) {
    const raw = record[field];
    const value = buildCellValue(key, raw);
    if (value) values.push({ field, key, value });
  }
  return values;
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

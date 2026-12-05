import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCellValue,
  resolveFieldMap,
  suggestedFieldMap,
} from "../src/database";
import type { AttributeViewKey } from "../src/types";

const keys: AttributeViewKey[] = [
  { id: "primary", name: "Artifact", type: "block" },
  {
    id: "lang",
    name: "Language",
    type: "select",
    options: [{ name: "python", color: "6" }],
  },
  { id: "lines", name: "Line Count", type: "number" },
  { id: "hash", name: "Raw SHA-256", type: "text" },
  { id: "origin", name: "Source Origin", type: "text" },
];

test("maps aliases while excluding the primary block field", () => {
  const mapping = resolveFieldMap(keys);
  assert.equal(mapping.language.id, "lang");
  assert.equal(mapping.line_count.id, "lines");
  assert.equal(mapping.raw_sha256.id, "hash");
  assert.equal(mapping.source_origin.id, "origin");
  assert.equal(mapping.identity, undefined);
  assert.deepEqual(suggestedFieldMap(keys), {
    language: "Language",
    source_origin: "Source Origin",
    line_count: "Line Count",
    raw_sha256: "Raw SHA-256",
  });
});

test("honors explicit column ids and converts typed values", () => {
  assert.equal(resolveFieldMap(keys, { language: "lang" }).language.id, "lang");
  assert.deepEqual(buildCellValue(keys[1], "python"), {
    type: "select",
    mSelect: [{ content: "python", color: "6" }],
  });
  assert.deepEqual(buildCellValue(keys[2], 42), {
    type: "number",
    number: { content: 42, isNotEmpty: true },
  });
  assert.deepEqual(buildCellValue(keys[3], "abc"), {
    type: "text",
    text: { content: "abc" },
  });
});

test("maps the complete recommended intake schema", () => {
  const schemaNames = [
    "Artifact",
    "Artifact State",
    "Identity",
    "Title",
    "Language",
    "Execution State",
    "Disposition",
    "Review State",
    "Source Origin",
    "Source Document",
    "Source Block ID",
    "Source Filename",
    "Source Notebook",
    "Source Notebook ID",
    "Source Path",
    "Ingest Method",
    "Current Document",
    "Current Notebook",
    "Current Path",
    "Processed Date",
    "Line Count",
    "Character Count",
    "Dependencies",
    "Functions",
    "Classes/Types",
    "Entrypoint",
    "External Commands",
    "Raw SHA-256",
    "Normalized SHA-256",
    "Notes",
  ];
  const schema = schemaNames.map((name, index) => ({
    id: `field-${index}`,
    name,
    type: name === "Artifact" ? "block" : "text",
  }));
  assert.equal(Object.keys(resolveFieldMap(schema)).length, 29);
});

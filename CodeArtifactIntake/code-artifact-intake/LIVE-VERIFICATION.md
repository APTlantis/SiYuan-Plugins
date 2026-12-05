# Live SiYuan verification — 2026-09-18

## Environment

- SiYuan: `3.8.4`
- Workspace: `C:\Users\Administrator\Documents\Workspace`
- Target database: `Code`
- Database path: `Aptlantis Code Database/Aptlantis Code Database`
- Database ID: `20260918164205-ug3rpk4`
- Database block ID: `20260918164154-7k5xfog`
- Table view ID: `20260918164205-j2amhkz`

## Applied schema

The user-created empty database was extended in place. No rows were added or removed.

- The default primary field was renamed from `Language` to `Artifact`.
- The initial generic `Select` field was retained and renamed to `Artifact State`.
- Twenty-eight fields were added, producing 30 fields total.
- The database remained at `rowCount: 0` after schema setup.
- `Artifact State`, `Language`, `Execution State`, `Disposition`, and `Review State` are typed select fields with their v0.1 options pre-populated.
- `Line Count` and `Character Count` are numeric.
- `Processed Date` is a date field.
- All provenance, extraction, hash, and notes fields are text.

Read-back through `/api/av/renderAttributeView` returned `code: 0`, the expected table view, all 30 field names/types, and every configured select option.

## Build boundary

Unit tests, strict TypeScript checking, formatting, and production packaging passed. The installable archive is `dist/package.zip`.

No artifact row was inserted as part of verification. That first live registration should come from the plugin UI on an operator-selected code block, which proves the intended end-to-end path without creating a synthetic review record.

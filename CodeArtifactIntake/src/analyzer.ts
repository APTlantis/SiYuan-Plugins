import type { AnalysisResult } from "./types";

const LANGUAGE_ALIASES: Record<string, string> = {
  py: "python",
  python3: "python",
  ps1: "powershell",
  pwsh: "powershell",
  shell: "bash",
  sh: "bash",
  golang: "go",
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  rb: "ruby",
  rs: "rust",
  cs: "csharp",
  csharp: "csharp",
};

export function sourceFromMarkdown(
  markdown: string,
  fallback: string,
): { language: string; source: string } {
  const match = markdown.match(
    /^```([^\s`]*)[^\n]*\r?\n([\s\S]*?)\r?\n```\s*$/,
  );
  if (!match) return { language: "unknown", source: fallback };
  return { language: normalizeLanguage(match[1]), source: fallback };
}

export function normalizeLanguage(value: string): string {
  const normalized = value.trim().toLowerCase();
  return LANGUAGE_ALIASES[normalized] ?? (normalized || "unknown");
}

export function normalizeSource(source: string): string {
  const lines = source
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""));
  while (lines.length && lines[0] === "") lines.shift();
  while (lines.length && lines.at(-1) === "") lines.pop();
  return `${lines.join("\n")}\n`;
}

export async function sha256(source: string): Promise<string> {
  const result = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(source),
  );
  return Array.from(new Uint8Array(result), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function analyzeSource(
  source: string,
  language: string,
): Promise<AnalysisResult> {
  const parser =
    language === "python"
      ? analyzePython
      : language === "go"
        ? analyzeGo
        : language === "powershell"
          ? analyzePowerShell
          : analyzeGeneric;
  const parsed = parser(source);
  const normalized = normalizeSource(source);
  return {
    language,
    lineCount: source.length === 0 ? 0 : source.split(/\r\n?|\n/).length,
    characterCount: source.length,
    ...parsed,
    rawSha256: await sha256(source),
    normalizedSha256: await sha256(normalized),
  };
}

type Parsed = Pick<
  AnalysisResult,
  "dependencies" | "functions" | "classes" | "entrypoint" | "externalCommands"
>;

function analyzePython(source: string): Parsed {
  const dependencies: string[] = [];
  for (const match of source.matchAll(/^\s*import\s+([^#\n]+)/gm)) {
    for (const item of match[1].split(","))
      dependencies.push(
        item
          .trim()
          .split(/\s+as\s+/i)[0]
          .split(".")[0],
      );
  }
  for (const match of source.matchAll(/^\s*from\s+([\w.]+)\s+import\s+/gm))
    dependencies.push(match[1].split(".")[0]);
  const functions = matches(
    source,
    /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/gm,
  );
  const classes = matches(source, /^\s*class\s+([A-Za-z_]\w*)\b/gm);
  const externalCommands = unique([
    ...matches(
      source,
      /subprocess\.(?:run|Popen|call|check_call|check_output)\s*\(\s*(?:\[\s*)?["']([^"']+)/g,
    ).map(firstCommand),
    ...matches(source, /os\.system\s*\(\s*["']([^"']+)/g).map(firstCommand),
  ]);
  const hasMainGuard = /if\s+__name__\s*==\s*["']__main__["']\s*:/.test(source);
  return compact({
    dependencies,
    functions,
    classes,
    entrypoint: hasMainGuard
      ? functions.includes("main")
        ? "main() / __main__ guard"
        : "__main__ guard"
      : functions.includes("main")
        ? "main()"
        : "",
    externalCommands,
  });
}

function analyzeGo(source: string): Parsed {
  const dependencies: string[] = [];
  for (const match of source.matchAll(/^\s*import\s+(?:[\w.]+\s+)?"([^"]+)"/gm))
    dependencies.push(match[1]);
  const importBlock = source.match(/\bimport\s*\(([\s\S]*?)\)/m)?.[1] ?? "";
  for (const match of importBlock.matchAll(
    /(?:^|\n)\s*(?:[\w.]+\s+)?"([^"]+)"/g,
  ))
    dependencies.push(match[1]);
  const functions = matches(
    source,
    /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(/gm,
  );
  const classes = matches(
    source,
    /^\s*type\s+([A-Za-z_]\w*)\s+(?:struct|interface)\b/gm,
  );
  const packageName = source.match(/^\s*package\s+([A-Za-z_]\w*)/m)?.[1] ?? "";
  const hasMain = packageName === "main" && functions.includes("main");
  return compact({
    dependencies,
    functions,
    classes,
    entrypoint: hasMain
      ? "package main · main()"
      : packageName
        ? `package ${packageName}`
        : "",
    externalCommands: matches(
      source,
      /exec\.Command(?:Context)?\s*\(\s*["`]([^"`]+)/g,
    ),
  });
}

function analyzePowerShell(source: string): Parsed {
  const dependencies = [
    ...matches(source, /^\s*Import-Module\s+(?:-Name\s+)?["']?([^\s"';]+)/gim),
    ...matches(source, /^\s*#requires\s+-Modules?\s+(.+)$/gim).flatMap(
      (value) =>
        value.split(",").map((item) => item.trim().replace(/["']/g, "")),
    ),
  ];
  const functions = matches(source, /^\s*function\s+([\w-]+)/gim);
  const parameters = matches(
    source,
    /\[Parameter(?:\([^)]*\))?\]\s*(?:\[[^\]]+\]\s*)?\$([A-Za-z_]\w*)/gi,
  );
  const commands = matches(
    source,
    /(?:^\s*|[|;]\s*|&\s*)([A-Za-z][\w.-]*(?:-[A-Za-z][\w.-]*)?)\b/gm,
  ).filter((name) => !POWERSHELL_KEYWORDS.has(name.toLowerCase()));
  const externalCommands = unique([
    ...commands.filter(
      (name) => name.includes("-") || /\.(?:exe|cmd|bat)$/i.test(name),
    ),
    ...matches(source, /&\s*["']([^"']+)["']/g).map(firstCommand),
  ]);
  return compact({
    dependencies,
    functions: unique([
      ...functions,
      ...parameters.map((name) => `$${name} (parameter)`),
    ]),
    classes: matches(source, /^\s*class\s+([A-Za-z_]\w*)/gim),
    entrypoint: functions.some((name) => name.toLowerCase() === "main")
      ? "Main"
      : "",
    externalCommands,
  });
}

function analyzeGeneric(source: string): Parsed {
  const functions = unique([
    ...matches(source, /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g),
    ...matches(source, /\b(?:def|fn)\s+([A-Za-z_]\w*)\s*\(/g),
  ]);
  const classes = unique([
    ...matches(source, /\bclass\s+([A-Za-z_$][\w$]*)\b/g),
    ...matches(source, /\b(?:struct|interface|type)\s+([A-Za-z_]\w*)\b/g),
  ]);
  return {
    dependencies: [],
    functions,
    classes,
    entrypoint: functions.includes("main") ? "main" : "",
    externalCommands: [],
  };
}

const POWERSHELL_KEYWORDS = new Set([
  "if",
  "else",
  "elseif",
  "for",
  "foreach",
  "while",
  "switch",
  "try",
  "catch",
  "finally",
  "throw",
  "return",
  "function",
  "filter",
  "class",
  "param",
  "begin",
  "process",
  "end",
  "do",
  "until",
  "break",
  "continue",
  "trap",
  "data",
  "dynamicparam",
]);

function matches(source: string, pattern: RegExp): string[] {
  return Array.from(source.matchAll(pattern), (match) => match[1]).filter(
    Boolean,
  );
}

function firstCommand(value: string): string {
  return value
    .trim()
    .split(/[\s,]+/)[0]
    .replace(/^['"]|['"]$/g, "");
}

function compact(parsed: Parsed): Parsed {
  return {
    dependencies: unique(parsed.dependencies),
    functions: unique(parsed.functions),
    classes: unique(parsed.classes),
    entrypoint: parsed.entrypoint,
    externalCommands: unique(parsed.externalCommands),
  };
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b),
  );
}

export function filenameFromTitle(title: string, hpath: string): string {
  const cleanedTitle = title.replace(/^\s*\d+(?:\.\d+)*\s+/, "");
  const pathMatch = cleanedTitle.match(
    /(?:^|\s)([\w .@+-]+\/[\w .@+()\[\]-]+\.[A-Za-z0-9]+|[\w .@+()\[\]-]+\.[A-Za-z0-9]+)\s*$/,
  );
  if (pathMatch) return pathMatch[1].trim();
  return hpath.split("/").filter(Boolean).at(-1) ?? "Untitled code artifact";
}

export function makeIdentity(language: string, sourceBlockId: string): string {
  const prefixes: Record<string, string> = {
    python: "PY",
    powershell: "PS",
    go: "GO",
    bash: "SH",
    javascript: "JS",
    typescript: "TS",
    rust: "RS",
    ruby: "RB",
    csharp: "CS",
  };
  const suffix =
    sourceBlockId.split("-").at(-1)?.toUpperCase() ??
    sourceBlockId.slice(-7).toUpperCase();
  return `${prefixes[language] ?? "CODE"}-${suffix}`;
}

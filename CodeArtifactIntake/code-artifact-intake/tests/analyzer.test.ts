import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeSource,
  filenameFromTitle,
  makeIdentity,
  normalizeSource,
  sourceFromMarkdown,
} from "../src/analyzer";

test("extracts Python metadata and stable hashes", async () => {
  const source = `import os, json\nfrom pathlib import Path\nimport requests as http\n\nclass Worker:\n    pass\n\ndef helper():\n    return 1\n\ndef main():\n    import ignored_nested\n    return subprocess.run(["git", "status"])\n\nif __name__ == "__main__":\n    main()\n`;
  const result = await analyzeSource(source, "python");
  assert.deepEqual(result.dependencies, [
    "ignored_nested",
    "json",
    "os",
    "pathlib",
    "requests",
  ]);
  assert.deepEqual(result.functions, ["helper", "main"]);
  assert.deepEqual(result.classes, ["Worker"]);
  assert.equal(result.entrypoint, "main() / __main__ guard");
  assert.deepEqual(result.externalCommands, ["git"]);
  assert.equal(result.rawSha256.length, 64);
  assert.equal(result.normalizedSha256.length, 64);
});

test("extracts Go package, imports, functions, types, and commands", async () => {
  const source = `package main\n\nimport (\n  "fmt"\n  alias "os/exec"\n)\n\ntype Config struct{}\nfunc helper() {}\nfunc main() { exec.Command("git", "status") }\n`;
  const result = await analyzeSource(source, "go");
  assert.deepEqual(result.dependencies, ["fmt", "os/exec"]);
  assert.deepEqual(result.functions, ["helper", "main"]);
  assert.deepEqual(result.classes, ["Config"]);
  assert.equal(result.entrypoint, "package main · main()");
  assert.deepEqual(result.externalCommands, ["git"]);
});

test("extracts PowerShell modules, functions, parameters, and commands", async () => {
  const source = `#requires -Modules Pester, Microsoft.PowerShell.SecretStore\nImport-Module Microsoft.Graph\nfunction Invoke-Work {\n  param([Parameter(Mandatory)] [string] $Path)\n  Get-ChildItem $Path | Sort-Object Name\n  & "git.exe" status\n}\n`;
  const result = await analyzeSource(source, "powershell");
  assert.deepEqual(result.dependencies, [
    "Microsoft.Graph",
    "Microsoft.PowerShell.SecretStore",
    "Pester",
  ]);
  assert.ok(result.functions.includes("Invoke-Work"));
  assert.ok(result.functions.includes("$Path (parameter)"));
  assert.ok(result.externalCommands.includes("Get-ChildItem"));
  assert.ok(result.externalCommands.includes("git.exe"));
});

test("normalizes only transport and trailing whitespace", () => {
  assert.equal(
    normalizeSource("\r\nalpha  \r\nbeta\t\r\n\r\n"),
    "alpha\nbeta\n",
  );
});

test("reads fences, filenames, and identities", () => {
  assert.deepEqual(
    sourceFromMarkdown("```ps1\nWrite-Host ok\n```", "Write-Host ok"),
    { language: "powershell", source: "Write-Host ok" },
  );
  assert.equal(
    filenameFromTitle("1.16 python/Wiki_Data.py", "/Archive/Doc"),
    "python/Wiki_Data.py",
  );
  assert.equal(makeIdentity("python", "20260918140316-recerll"), "PY-RECERLL");
});

import {execFileSync} from "node:child_process";
import {cp, mkdir, readFile, rm} from "node:fs/promises";
import {resolve} from "node:path";

const environment = {...process.env, GOCACHE: resolve(".gocache")};
execFileSync(process.execPath, ["scripts/build-frontend.mjs"], {stdio: "inherit"});
execFileSync("go", ["-C", "backend", "build", "-trimpath", "-ldflags=-s", "-o", "windows-terminal.exe", "./cmd/windows-terminal"], {stdio: "inherit", env: environment});

const dist = resolve("dist");
await rm(dist, {recursive: true, force: true});
await mkdir(resolve(dist, "backend"), {recursive: true});
for (const file of ["index.js", "index.css", "plugin.json", "README.md", "LICENSE"]) await cp(file, resolve(dist, file));
await cp("backend/windows-terminal.exe", resolve(dist, "backend/windows-terminal.exe"));
await rm("package.zip", {force: true});
execFileSync("tar", ["-a", "-c", "-f", "package.zip", "-C", "dist", "."], {stdio: "inherit"});
console.log("Built package.zip");

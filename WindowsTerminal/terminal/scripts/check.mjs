import {execFileSync} from "node:child_process";
import {resolve} from "node:path";

const environment = {...process.env, GOCACHE: resolve(".gocache")};
execFileSync(process.execPath, [resolve("node_modules", "typescript", "bin", "tsc"), "--noEmit"], {stdio: "inherit", env: environment});
execFileSync("go", ["-C", "backend", "test", "./..."], {stdio: "inherit", env: environment});

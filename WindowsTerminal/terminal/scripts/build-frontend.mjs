import {build, context} from "esbuild";
import {copyFile, mkdir} from "node:fs/promises";

const watch = process.argv.includes("--watch");
const options = {
  entryPoints: ["src/index.ts"],
  bundle: true,
  outfile: "index.js",
  platform: "node",
  format: "cjs",
  target: "node20",
  external: ["siyuan"],
  loader: {".ttf": "dataurl", ".woff2": "dataurl"},
  sourcemap: watch,
  minify: !watch,
  footer: {js: "module.exports = module.exports.default;"},
  logLevel: "info",
};

if (watch) {
  const buildContext = await context(options);
  await buildContext.watch();
  console.log("Watching frontend sources…");
} else {
  await build(options);
}

import { build } from "esbuild";
import { cp, mkdir, access } from "node:fs/promises";
await mkdir("dist", { recursive: true });
await cp("public", "dist", { recursive: true });
await cp("node_modules/@mediapipe/tasks-vision/wasm", "dist/wasm", {
  recursive: true,
});
for (const entry of ["background", "content", "controller"])
  await build({
    entryPoints: [`src/${entry}.js`],
    bundle: true,
    outfile: `dist/${entry}.js`,
    format: "iife",
    target: "chrome120",
  });
for (const file of ["face_landmarker.task", "hand_landmarker.task"])
  await access(`dist/models/${file}`);
console.log("Load dist/ as an unpacked Chrome or Edge extension.");

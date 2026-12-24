import { build } from "esbuild";
import { cp, mkdir, access, readFile, writeFile } from "node:fs/promises";
await mkdir("dist", { recursive: true });
await cp("public", "dist", { recursive: true });
await cp("node_modules/@mediapipe/tasks-vision/wasm", "dist/wasm", {
  recursive: true,
});
// MediaPipe routes all WASM stderr through console.error, even backend notices.
for (const variant of ["internal", "nosimd_internal"]) {
  const file = "dist/wasm/vision_wasm_" + variant + ".js";
  const source = await readFile(file, "utf8");
  const marker = "var err=console.error.bind(console);";
  if (!source.includes(marker)) throw Error("Review MediaPipe logging adapter");
  await writeFile(
    file,
    source.replace(
      marker,
      `var err=(...args)=>{
 if(/^W[0-9]+ .*face_landmarker_graph[.]cc:[0-9]+\\] Sets FaceBlendshapesGraph acceleration to xnnpack by default[.]\\s*$/.test(args[0]))console.debug(...args);
 else console.error(...args);
 };`,
    ),
  );
}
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

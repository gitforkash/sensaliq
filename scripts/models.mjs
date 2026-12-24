import { mkdir, writeFile } from "node:fs/promises";
await mkdir("public/models", { recursive: true });
for (const name of ["face_landmarker", "hand_landmarker"]) {
  const url = `https://storage.googleapis.com/mediapipe-models/${name}/${name}/float16/1/${name}.task`;
  const response = await fetch(url);
  if (!response.ok) throw Error(`${name}: ${response.status}`);
  await writeFile(
    `public/models/${name}.task`,
    Buffer.from(await response.arrayBuffer()),
  );
  console.log(`Downloaded ${name}`);
}

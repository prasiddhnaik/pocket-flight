// Reduce the existing film skies to small RGBE probes for the live edition.
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { FloatType } from "three";
for (const [name, source] of [
  ["day", "kloofendal_48d_partly_cloudy_puresky"],
  ["dusk", "kloppenheim_06_puresky"],
]) {
  const raw = await Bun.file(
    "assets/tern27/debut/" + source + ".hdr",
  ).arrayBuffer();
  const { width, height, data } = new HDRLoader()
    .setDataType(FloatType)
    .parse(raw)!;
  const w = 768,
    h = w / 2,
    out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sums = [0, 0, 0];
      let count = 0;
      for (
        let j = Math.floor((y * height) / h);
        j < Math.floor(((y + 1) * height) / h);
        j++
      )
        for (
          let i = Math.floor((x * width) / w);
          i < Math.floor(((x + 1) * width) / w);
          i++
        ) {
          for (let c = 0; c < 3; c++) sums[c] += data[(j * width + i) * 4 + c];
          count++;
        }
      const off = (y * w + x) * 4,
        e = Math.ceil(Math.log2(Math.max(0.0000001, ...sums) / count));
      for (let c = 0; c < 3; c++)
        out[off + c] = Math.round((sums[c] / count) * 255 * 2 ** -e);
      out[off + 3] = e + 128;
    }
  const file = "public/assets/tern-sky-" + name + ".hdr";
  await Bun.write(
    file,
    Buffer.concat([
      Buffer.from(
        "#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y " + h + " +X " + w + "\n",
      ),
      out,
    ]),
  );
  console.log(file, out.length);
}

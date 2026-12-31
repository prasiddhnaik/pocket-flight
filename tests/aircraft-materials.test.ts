import { test, expect } from "bun:test";
import * as T from "three";
import { refineAircraftMaterials } from "../src/aircraft/aircraft-materials";

test("finish refinement preserves authored color, textures, sharing and matte rubber", () => {
  const root = new T.Group(),
    map = new T.Texture();
  const paint = new T.MeshStandardMaterial({
    color: "#125665",
    map,
    roughness: 1,
  });
  paint.name = "Paint ceramic";
  const rubber = new T.MeshStandardMaterial({
    color: "#111111",
    roughness: 0.88,
  });
  rubber.name = "Tire rubber";
  const a = new T.Mesh(new T.BoxGeometry(), paint),
    b = a.clone();
  const tire = new T.Mesh(new T.BoxGeometry(), rubber);
  root.add(a, b, tire);
  refineAircraftMaterials(root);
  expect(a.material).toBeInstanceOf(T.MeshPhysicalMaterial);
  expect(a.material).toBe(b.material);
  expect(a.material.map).toBe(map);
  expect(a.material.color.equals(paint.color)).toBe(true);
  expect(tire.material).toBe(rubber);
  expect(rubber.roughness).toBe(0.88);
  const refined = a.material;
  refineAircraftMaterials(root);
  expect(a.material).toBe(refined);
});

test("skin warm-up shares a shader that bounds mirrored decals before projection", () => {
  function skin(rootName: string, paintName: string) {
    const root = new T.Group();
    root.name = rootName;
    const mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshPhysicalMaterial());
    mesh.material.name = paintName;
    root.add(mesh);
    refineAircraftMaterials(root);

    // Warm-up runs before the mesh has seen a draw or a camera.
    const shader = { ...T.ShaderLib.physical, uniforms: {} } as T.WebGLProgramParametersWithUniforms;
    mesh.material.onBeforeCompile(shader, {} as T.WebGLRenderer);
    return { key: mesh.material.customProgramCacheKey(), shader };
  }
  const stormbird = skin("Stormbird_HX40", "Stormbird alloy 0");
  const finch = skin("Finch_U2", "Paint ceramic");
  expect(stormbird.key).toBe(finch.key);
  expect(stormbird.shader.uniforms.skinParams.value.x).toBe(1);
  expect(finch.shader.uniforms.skinParams.value.x).toBe(0.55);
  const fragment = stormbird.shader.fragmentShader;
  expect(fragment).toBe(finch.shader.fragmentShader);
  const loop = fragment.slice(fragment.indexOf("if (i >= decalCount)"), fragment.indexOf("float face ="));
  // Reject only outside both mirrored bounds, including the full projection depth.
  expect(loop).toContain("abs(vSkinPos.x) - abs(a.x)");
  expect(loop).toContain("max(max(b.x, b.y) * 0.5, b.z)");
  expect(loop).toContain("continue;");
  expect(fragment.slice(0, fragment.indexOf(loop))).toContain("dFdx(vSkinPos)");
  expect(fragment).toContain("textureGrad(decalAtlas");
  // The panel function takes its pixel size as an argument; deriving it inside is far slower.
  const panels = fragment.slice(fragment.indexOf("vec4 skinPanels("), fragment.indexOf("vec3 skinN ="));
  expect(panels).not.toMatch(/dFd[xy]|fwidth/);
});

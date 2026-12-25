import * as T from "three";
import { loadPilot } from "../../src/aircraft/pilot";
import { flightSuits, setOutfit, wardrobe } from "../../src/aircraft/pilot-outfit";
import { portraitShader } from "../../src/aircraft/pilot-suit-material";
import type { Suit } from "../../src/aircraft/pilot-suits";

// The head has no painted UV island in the original atlas. Render one shared
// portrait in its own UV space, matching paint_face in pilot-blender.py.
function bakePortrait(renderer: T.WebGLRenderer, camera: T.Camera) {
  const material = new T.ShaderMaterial({
    uniforms: { pilotGaze: { value: new T.Vector2() } },
    vertexShader: "varying vec2 point; void main() { point = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `varying vec2 point;
      ${portraitShader}
      void main() {
        float rough = 0.0;
        vec3 rest = vec3((point.x-0.5)*0.18, 1.52+point.y*0.27, -0.09);
        gl_FragColor = vec4(pilotPortrait(rest,rough), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  renderer.setSize(576, 864);
  renderer.render(quad, camera);
  const portrait = renderer.domElement.toDataURL();
  quad.geometry.dispose();
  material.dispose();
  return portrait;
}

// Reuse the game shader in UV space. Blender needs the base colour before
// lighting, and its own UV-independent materials for the extra fittings.
export async function bake() {
  const { scene: pilot } = await loadPilot();
  const wear = wardrobe(pilot);
  const body = pilot.getObjectByName("Pilot_body") as T.SkinnedMesh<T.BufferGeometry, T.MeshStandardMaterial>;
  const patch = pilot.getObjectByName("Pilot_marks") as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
  const renderer = new T.WebGLRenderer({ preserveDrawingBuffer: true, alpha: true });
  const portrait = bakePortrait(renderer, new T.Camera());
  const size = 2048;
  renderer.setSize(size, size);
  renderer.autoClear = false;
  const scene = new T.Scene(),
    camera = new T.Camera(),
    offset = new T.Vector2();
  const cloth = body.material,
    paint = cloth.onBeforeCompile.bind(cloth);
  cloth.side = T.DoubleSide;
  cloth.depthTest = false;
  cloth.onBeforeCompile = (shader, renderer) => {
    paint(shader, renderer);
    shader.uniforms.padding = { value: offset };
    shader.vertexShader =
      "uniform vec2 padding;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\n gl_Position = vec4(uv * vec2(2.,-2.) + vec2(-1.,1.) + padding, 0., 1.);",
      );
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", "gl_FragColor = vec4(diffuseColor.rgb, 1.0);");
  };
  const mesh = new T.Mesh(body.geometry, cloth);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return (id: Suit) => {
    const { outfit } = flightSuits.find((p) => p.outfit.suit === id)!;
    setOutfit(outfit);
    wear();
    mesh.geometry = body.geometry;
    renderer.clear();
    // Expand islands two texels and draw the original in the centre last.
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
      [-2, 0],
      [2, 0],
      [0, -2],
      [0, 2],
      [0, 0],
    ]) {
      offset.set((x * 2) / size, (y * 2) / size);
      renderer.render(scene, camera);
    }
    const kit = mesh.geometry.getAttribute("_kit"),
      parts = mesh.geometry.getAttribute("_part");
    const visible = new Set<string>();
    for (const i of mesh.geometry.index!.array) visible.add(parts.getX(i) + "/" + kit.getX(i));
    return {
      portrait: id === "valkyrie" ? portrait : null,
      atlas: renderer.domElement.toDataURL(),
      marks: (patch.material.map!.image as HTMLCanvasElement).toDataURL(),
      visible: [...visible],
      triangles: mesh.geometry.index!.count / 3,
      weights: Object.fromEntries(
        Object.entries(body.morphTargetDictionary!).map(([name, index]) => [name, body.morphTargetInfluences![index]]),
      ),
    };
  };
}

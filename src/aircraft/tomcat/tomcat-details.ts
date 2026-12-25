import * as T from "three";
import { tomcatFairings } from "./fairings";
import { tomcatPod } from "./rocket-pod";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Batch fixed artwork by finish. Removable models share paint but keep
// separate identities for the sandbox and saved flights.
export function tomcatDetails() {
  const group = new T.Group();
  group.name = "Tomcat exterior details";
  const ivory = 0xe8e6db,
    pewter = 0x777f80,
    graphite = 0x343a3a,
    blue = 0x387292;
  function storeGeometry() {
    const pieces: T.BufferGeometry[] = [];
    function paint(shape: T.BufferGeometry, color: number) {
      const geometry = shape.index ? shape.toNonIndexed() : shape;
      geometry.deleteAttribute("uv");
      const colors = new T.BufferAttribute(
        new Float32Array(geometry.getAttribute("position").count * 3),
        3,
      );
      const tint = new T.Color(color);
      for (let i = 0; i < colors.count; i++)
        colors.setXYZ(i, tint.r, tint.g, tint.b);
      geometry.setAttribute("color", colors);
      pieces.push(geometry);
    }
    const shell = (profile: [number, number][], color: number) => {
      const points = profile.map(
        ([radius, along]) => new T.Vector2(radius, along),
      );
      paint(new T.LatheGeometry(points, 24).rotateX(Math.PI / 2), color);
    };
    shell(
      [
        [0, -1.92],
        [0.04, -1.81],
        [0.088, -1.61],
        [0.117, -1.36],
        [0.12, -1.26],
      ],
      0xb8b9b3,
    );
    shell(
      [
        [0.12, -1.26],
        [0.12, 1.63],
        [0.106, 1.72],
        [0, 1.72],
      ],
      ivory,
    );
    for (const at of [-1.24, 0.62, 1.58])
      shell(
        [
          [0.122, at],
          [0.122, at + 0.072],
        ],
        at > 1 ? pewter : blue,
      );
    shell(
      [
        [0.104, 1.721],
        [0.088, 1.735],
        [0, 1.735],
      ],
      graphite,
    );
    for (let i = 0; i < 4; i++) {
      const angle = Math.PI / 4 + (i * Math.PI) / 2;
      for (const tail of [false, true]) {
        const fin = new T.Shape();
        fin.moveTo(0.108, 0);
        fin.lineTo(tail ? 0.315 : 0.26, tail ? 0.36 : 0.48);
        fin.lineTo(tail ? 0.315 : 0.26, 0.57);
        fin.lineTo(0.108, tail ? 0.6 : 0.88);
        const geometry = new T.ExtrudeGeometry(fin, {
          depth: 0.016,
          bevelEnabled: false,
        });
        geometry
          .translate(0, tail ? 1.01 : -0.76, -0.008)
          .rotateX(Math.PI / 2)
          .rotateZ(angle);
        paint(geometry, tail ? pewter : ivory);
      }
    }
    const merged = mergeGeometries(pieces);
    pieces.forEach((piece) => piece.dispose());
    return merged;
  }
  const body = storeGeometry();
  // Side-on artwork sits level with the fold. Keep the original game
  // pivots for saved flights and the alternate sandbox display.
  const outerScale = 0.83;
  const outerBody = body.clone().translate(0, (0.49 - 0.316) / outerScale, 0);
  const finish = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.53,
    metalness: 0.18,
  });
  function missile(
    slot: string,
    x: number,
    y: number,
    z: number,
    size: number,
  ) {
    const model = new T.Mesh(slot === "outer" ? outerBody : body, finish);
    model.name = "Tomcat_" + (x < 0 ? "L_" : "R_") + slot;
    model.position.set(x, y, z);
    model.scale.setScalar(size);
    model.castShadow = model.receiveShadow = true;
    model.userData.weaponStore = true;
    model.userData.storeLoad = "air-to-air";
    group.add(model);
  }
  group.add(tomcatFairings());
  const pod = tomcatPod();
  for (const side of [-1, 1]) {
    missile("outer", side * 4.08, -0.49, -0.64, outerScale);
    missile("middle", side * 3.6, -0.73, -0.41, 1.02);
    missile("inner", side * 0.3, -1.2, -1.47, 1.13);
    const alternate = pod.clone();
    alternate.name = side < 0 ? "Pod_Tomcat_L_outer" : "Pod_Tomcat_R_outer";
    alternate.position.set(side * 4.163, -0.316, -0.49);
    alternate.scale.x = side;
    alternate.visible = false;
    group.add(alternate);
  }

  // Legacy sandbox coordinates only. The GLB's TomcatCannon transform
  // anchors all visual effects, including the moving hangar artwork.
  const flash = new T.Object3D();
  flash.name = "Tomcat_flash";
  flash.position.set(-0.72451547, -0.24, -6.9);
  group.add(flash);
  return group;
}

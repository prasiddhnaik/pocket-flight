import * as T from "three";

// Local Z goes through each hub in the exported rig. The main wheel pivots
// are at the inboard ends of their axles, the nose pivot between the tires.
const legs = [
  { name: "Nose", radius: 0.295, offsets: [-0.15, 0.15] },
  { name: "Main.L", radius: 0.423, offsets: [-0.159] },
  { name: "Main.R", radius: 0.423, offsets: [0.159] },
];

export function ternWheels(nodes: ReadonlyMap<string, T.Object3D>) {
  const contacts = new T.Group();
  contacts.name = "Tern tire contact shadows";
  contacts.visible = false;
  const disc = new T.RingGeometry(0, 1, 24, 10).rotateX(-Math.PI / 2);
  const vertices = disc.attributes.position;
  const colors: number[] = [];
  for (let i = 0; i < vertices.count; i++) {
    const r = Math.hypot(vertices.getX(i), vertices.getZ(i));
    colors.push(1, 1, 1, Math.max(0, 1 - r * r) ** 5);
  }
  disc.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  const wheels = legs.map(({ name, radius, offsets }) => {
    const axle = nodes.get(name + " • axle")!;
    const swing = nodes.get(name + " • swing")!;
    const rest = axle.quaternion.clone();
    const material = new T.MeshBasicMaterial({
      color: 0x070c12,
      transparent: true,
      vertexColors: true,
      depthWrite: false,
    });
    const patches = offsets.map((offset) => {
      const patch = new T.Mesh(disc, material);
      patch.scale.setScalar(radius * 1.38);
      contacts.add(patch);
      return { patch, offset };
    });
    return { axle, rest, radius, patches, swing, nose: name === "Nose" };
  });

  return {
    contacts,
    pose(gear: number, distance?: number, steering = 0) {
      for (const { swing, axle, rest, radius, nose } of wheels) {
        // The doors have independent pivots. Cull the mechanical assembly
        // only after the last door is shut, including during replay seeks.
        swing.visible = gear > 0;
        if (distance === undefined) continue;
        axle.quaternion.copy(rest);
        // Match wheel-contact.ts at full extension. Turn the pair about its
        // upright hub before rolling it, then centre it as the gear folds.
        if (nose) axle.rotateY(steering * 0.4 * T.MathUtils.smoothstep(gear, 0.85, 1));
        axle.rotateZ(-distance / radius);
      }
    },
    // Project the actual hubs onto the pavement. Keep the patches level
    // when the nose comes up and fade each leg independently at liftoff.
    project(height?: number) {
      contacts.visible = height !== undefined;
      if (height === undefined) return;
      for (const { axle, radius, patches } of wheels) {
        for (const { patch, offset } of patches) {
          const p = axle.localToWorld(patch.position.set(0, 0, offset));
          const gap = p.y - radius - height;
          patch.material.opacity =
            0.85 * (1 - T.MathUtils.smoothstep(gap, 0, radius));
          patch.visible = patch.material.opacity > 0;
          if (!patch.visible) continue;
          p.y = height + 0.003;
          contacts.worldToLocal(p);
          contacts.getWorldQuaternion(patch.quaternion).invert();
        }
      }
    },
  };
}

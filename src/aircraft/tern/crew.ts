import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { loadPilot } from "../pilot";
import { disposePilotViews, onOutfit, outfitChosen, seated, wardrobe } from "../pilot-outfit";
import { PilotSkeleton } from "../pilot-skeleton";

/** Where a skeleton's joints stood when its mesh was bound: a frame with x to the pilot's right and y up, sized by the trunk. */
function restFrame(at: (name: string) => T.Matrix4) {
  const point = (name: string) => new T.Vector3().setFromMatrixPosition(at(name));
  const hips = point("hips"), up = point("neck").sub(hips), size = up.length();
  up.divideScalar(size);
  const right = point("upperarm_R").sub(point("upperarm_L")).projectOnPlane(up).normalize();
  return new T.Matrix4().makeBasis(right, up, right.clone().cross(up)).setPosition(hips).scale(new T.Vector3(size, size, size));
}

/**
 * The Tern ships its own pilot on an animated skeleton of the same proportions. Once the player has chosen an outfit,
 * the shared pilot takes that seat: each of its joints copies the Tern's, and its own fingers and helpers follow.
 */
export class TernCrew {
  private figure: T.Group | null = null;
  private skeleton: PilotSkeleton | null = null;
  get pilotSkeleton() { return this.skeleton; }
  /** The Tern's joints, parents first, with the turn from each one's axes to the shared pilot's. */
  private follows: { from: T.Object3D; to: T.Bone; offset: T.Matrix4 }[] = [];
  private wear: () => void = () => {};
  private inside = false;
  private loading?: Promise<void>;
  get ready() { return this.loading; }
  private disposed = false;
  private readonly stopListening: () => void;
  constructor(private readonly root: T.Object3D, private readonly own: readonly T.Object3D[]) {
    this.stopListening = onOutfit(() => this.sync());
    this.sync();
  }
  show(inside: boolean) {
    this.inside = inside;
    const dressed = !!this.figure && outfitChosen();
    for (const node of this.own) node.visible = !inside && !dressed;
    if (this.figure) this.figure.visible = !inside && dressed;
  }
  /** Follows the seat's animation. */
  update() {
    if (this.figure?.visible) this.follow();
  }
  private sync() {
    if (outfitChosen() && !this.figure && !this.loading) {
      this.loading = loadPilot().then((gltf) => {
        if (!this.disposed) this.seat(gltf.scene);
      }, () => {
        // The Tern's own pilot stays in the seat; the next change tries again.
      }).finally(() => { this.loading = undefined; });
    }
    this.wear();
    this.show(this.inside);
  }
  /** Puts a copy of the shared pilot in the Tern's seat. */
  seat(model: T.Object3D) {
    const figure = clone(model) as T.Group;
    figure.updateMatrixWorld(true);
    const skeleton = new PilotSkeleton(figure), bound = new Map<string, { bone: T.Bone; rest: T.Matrix4 }>();
    for (const node of this.own) node.traverse((child) => {
      if (child instanceof T.SkinnedMesh) child.skeleton.bones.forEach((bone, i) => bound.set(bone.name.replace(/^Crew[_ ]/, ""), { bone, rest: child.skeleton.boneInverses[i].clone().invert() }));
    });
    const own = (name: string) => skeleton.toRoot(skeleton.bone(name));
    const across = restFrame((name) => bound.get(name)!.rest).multiply(restFrame(own).invert());
    this.follows = [...skeleton.bones].flatMap(([name, to]) => {
      const from = bound.get(name);
      return from ? [{ from: from.bone, to, offset: from.rest.clone().invert().multiply(across).multiply(own(name)) }] : [];
    });
    skeleton.close("L", "throttle");
    skeleton.close("R", "stick");
    figure.traverse((node) => {
      if (!(node instanceof T.SkinnedMesh)) return;
      node.frustumCulled = false;
      node.castShadow = node.receiveShadow = true;
    });
    this.root.add(figure);
    this.figure = figure;
    this.skeleton = skeleton;
    this.wear = wardrobe(figure, seated);
    this.wear();
    this.follow();
    this.show(this.inside);
  }
  private follow() {
    const { skeleton } = this;
    if (!skeleton) return;
    for (const { from, to, offset } of this.follows) {
      const goal = offset.clone();
      for (let node: T.Object3D | null = from; node && node !== this.root; node = node.parent) {
        if (node.matrixAutoUpdate) node.updateMatrix();
        goal.premultiply(node.matrix);
      }
      const above = to.parent && to.parent !== skeleton.root ? skeleton.toRoot(to.parent) : new T.Matrix4();
      goal.premultiply(above.invert()).decompose(to.position, to.quaternion, to.scale);
      to.updateMatrix();
    }
    skeleton.ease();
  }
  /** Detaches the shared figure, whose geometry and textures belong to every aircraft. */
  dispose() {
    this.disposed = true;
    this.stopListening();
    if (this.figure) {
      this.figure.removeFromParent();
      disposePilotViews(this.figure);
    }
  }
}

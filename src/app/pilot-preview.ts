import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { loadPilot } from "../aircraft/pilot";
import { PilotMotion, pilotFlex } from "../aircraft/pilot-motion";
import { currentOutfit, onOutfit, wardrobe } from "../aircraft/pilot-outfit";
import { PilotSkeleton, type PilotPose, type PoseName } from "../aircraft/pilot-skeleton";

export type PreviewView = "body" | "head" | "side" | "chest" | "arm" | "legs" | "back" | "hand" | "gear";
/** Height looked at, framed height and the figure's turn, in metres and radians. */
const VIEWS: Record<PreviewView, { at: number; tall: number; turn: number }> = {
  body: { at: 0.8, tall: 2.34, turn: -0.5 },
  head: { at: 1.67, tall: 0.5, turn: -0.55 },
  side: { at: 1.67, tall: 0.5, turn: -1.35 },
  chest: { at: 1.33, tall: 0.86, turn: -0.35 },
  arm: { at: 1.36, tall: 0.62, turn: -1.35 },
  legs: { at: 0.55, tall: 1.2, turn: -0.5 },
  back: { at: 1.67, tall: 0.5, turn: Math.PI + 0.25 },
  hand: { at: 0.88, tall: 0.5, turn: -1.2 },
  gear: { at: 1.0, tall: 0.95, turn: -0.25 },
};

/** The pilot on a turntable. One renderer serves every visit, since its textures and shared materials outlive the panel. */
export class PilotPreview {
  readonly canvas: HTMLCanvasElement;
  readonly ready: Promise<void>;
  skeleton: PilotSkeleton | null = null;
  private readonly renderer: T.WebGLRenderer;
  private readonly scene = new T.Scene();
  private readonly camera = new T.PerspectiveCamera(24, 1, 0.1, 20);
  private readonly stand = new T.Group();
  private readonly eased = { at: VIEWS.body.at, tall: VIEWS.body.tall, turn: VIEWS.body.turn };
  private readonly goal = { ...this.eased };
  private host: HTMLElement | null = null;
  private frame = 0;
  private pending: PoseName | PilotPose = "stand";
  private readonly motion = new PilotMotion();
  private readonly reduced = matchMedia("(prefers-reduced-motion: reduce)");
  private lift: ReturnType<PilotSkeleton["pose"]> = {};
  private lastDraw = 0;
  private get dynamic() {
    return !this.still && !this.reduced.matches && currentOutfit().figure === "woman";
  }
  constructor(private readonly still = false) {
    this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: still });
    this.canvas = this.renderer.domElement;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    const room = new RoomEnvironment(), pmrem = new T.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    room.dispose();
    pmrem.dispose();
    const key = new T.DirectionalLight("#fff3df", 2.6), rim = new T.DirectionalLight("#bcd0ff", 2.2);
    key.position.set(-1.6, 3.4, -2.6);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(2048);
    Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 1.3, bottom: -1.3, near: 0.5, far: 8 });
    key.shadow.normalBias = 0.006;
    key.target.position.set(0, 0.9, 0);
    rim.position.set(2.2, 2.4, 2.6);
    const ground = new T.Mesh(new T.CircleGeometry(0.75, 48).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: 0.22 }));
    ground.receiveShadow = true;
    this.scene.add(key, key.target, rim, ground, this.stand);
    this.canvas.addEventListener("pointerdown", this.grab);
    this.ready = loadPilot().then((gltf) => {
      const figure = clone(gltf.scene);
      figure.traverse((node) => {
        if (!(node instanceof T.Mesh)) return;
        node.frustumCulled = false;
        node.castShadow = node.receiveShadow = true;
      });
      this.stand.add(figure);
      figure.updateMatrixWorld(true);
      this.skeleton = new PilotSkeleton(figure);
      const wear = wardrobe(figure);
      const refresh = () => {
        wear();
        this.motion.reset();
        this.motion.harness = currentOutfit().gear.harness;
        this.lift = this.skeleton!.pose(this.pending);
        this.draw();
      };
      refresh();
      onOutfit(refresh);
      this.draw();
    });
  }
  pose(pose: PoseName | PilotPose) {
    this.pending = pose;
    const skeleton = this.skeleton;
    if (skeleton) {
      const wrists = () => (skeleton.position(skeleton.bone("hand_L")).y + skeleton.position(skeleton.bone("hand_R")).y) / 2;
      const before = wrists(), lift = skeleton.pose(pose);
      if (this.dynamic) this.motion.changePose(this.lift, lift, wrists() - before);
      this.lift = lift;
    }
    this.draw();
  }
  look(view: PreviewView, now = false) {
    Object.assign(this.goal, VIEWS[view]);
    if (now || matchMedia("(prefers-reduced-motion: reduce)").matches) Object.assign(this.eased, this.goal);
    this.draw();
  }
  mount(host: HTMLElement) {
    this.host = host;
    host.append(this.canvas);
    const resize = new ResizeObserver(() => this.draw());
    resize.observe(host);
    this.draw();
    return () => {
      resize.disconnect();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.host = null;
      this.motion.reset();
      this.lastDraw = 0;
      this.canvas.remove();
    };
  }
  private readonly grab = (event: PointerEvent) => {
    let x = event.clientX;
    const move = (e: PointerEvent) => {
      const turn = (e.clientX - x) * 0.011;
      if (this.dynamic) this.motion.turn(turn);
      this.goal.turn += turn;
      x = e.clientX;
      this.eased.turn = this.goal.turn;
      this.draw();
    };
    const release = () => {
      this.canvas.removeEventListener("pointermove", move);
      this.canvas.removeEventListener("pointerup", release);
      this.canvas.removeEventListener("pointercancel", release);
    };
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.addEventListener("pointermove", move);
    this.canvas.addEventListener("pointerup", release);
    this.canvas.addEventListener("pointercancel", release);
  };
  turnBy(radians: number) {
    this.goal.turn += radians;
    this.draw();
  }
  /** Draws on the next frame, and keeps going only while the view is still easing. */
  private draw() {
    if (this.frame || !this.host) return;
    this.frame = requestAnimationFrame((time) => {
      this.frame = 0;
      const dt = this.lastDraw ? (time - this.lastDraw) / 1000 : 1 / 60;
      this.lastDraw = time;
      if (this.render(dt)) this.draw();
      else this.lastDraw = 0;
    });
  }
  /** Draws now. True while the view has further to ease. */
  render(dt = 1 / 60) {
    const width = this.host?.clientWidth ?? 0, height = this.host?.clientHeight ?? 0;
    if (!width || !height) return false;
    const ratio = Math.min(devicePixelRatio, 2);
    if (this.canvas.width !== Math.floor(width * ratio) || this.canvas.height !== Math.floor(height * ratio)) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(width, height);
    }
    let moving = false;
    for (const key of ["at", "tall", "turn"] as const) {
      const gap = this.goal[key] - this.eased[key];
      if (Math.abs(gap) > 0.002) moving = true;
      this.eased[key] += moving ? gap * 0.16 : gap;
    }
    if (this.dynamic) moving = this.motion.step(dt) || moving;
    else this.motion.reset();
    this.skeleton?.flex(pilotFlex(this.motion.offsets, this.lift));
    this.camera.aspect = width / height;
    // Narrow frames step back until the figure's width fits too.
    const tall = Math.max(this.eased.tall, (this.eased.tall * 0.62) / this.camera.aspect);
    const away = tall / 2 / Math.tan(T.MathUtils.degToRad(this.camera.fov / 2));
    this.camera.position.set(0, this.eased.at + away * 0.07, -away);
    this.camera.lookAt(0, this.eased.at, 0);
    this.camera.updateProjectionMatrix();
    this.stand.rotation.y = this.eased.turn;
    this.renderer.render(this.scene, this.camera);
    return moving;
  }
}
let shared: PilotPreview | null = null;
export const pilotPreview = () => (shared ??= new PilotPreview());

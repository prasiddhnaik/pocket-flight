import { Camera, Vector3 } from "three";
import type { CombatSimulation } from "../flight/combat/simulation";
import { stores, type WeaponKind } from "../flight/combat/loadout";

const LOCK_COLOUR = "#ff5a4d";
const GROUND_LABEL_RANGE = 800;
const LABEL_WIDTH = 136;

export class CombatHud {
  private root = document.createElement("div");
  private status = document.createElement("div");
  private sights = document.createElement("div");
  private markers = document.createElement("div");
  private buttons: HTMLButtonElement[] = [];
  private aim = document.createElement("div");
  private seeker = document.createElement("div");
  private box = document.createElement("div");
  private pipper = document.createElement("div");
  private inputs = { gun: false, rocket: false, missile: false, swap: false };
  constructor(container: HTMLElement) {
    this.root.dataset.combatHud = "true";
    Object.assign(this.root.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "none",
      zIndex: "1",
      color: "#fff0c7",
      font: "12px system-ui",
      display: "none",
    });
    const panel = document.createElement("section");
    panel.className = "combat-panel";
    panel.setAttribute("aria-label", "Weapons");
    this.status.setAttribute("role", "status");
    this.status.setAttribute("aria-live", "polite");
    Object.assign(this.aim.style, {
      position: "absolute",
      transform: "translate(-50%,-50%)",
      fontSize: "22px",
    });
    this.aim.textContent = "+";
    // The seeker circle marks the cone a drone must sit inside to lock.
    Object.assign(this.seeker.style, {
      position: "absolute",
      transform: "translate(-50%,-50%)",
      borderRadius: "50%",
      border: "1.5px dashed #fff0c766",
      display: "none",
    });
    Object.assign(this.box.style, {
      position: "absolute",
      border: "2px solid #ffd98a",
      display: "none",
    });
    // Rocket pipper: where a rocket fired now would land.
    Object.assign(this.pipper.style, {
      position: "absolute",
      width: "18px",
      height: "18px",
      transform: "translate(-50%,-50%)",
      borderRadius: "50%",
      border: "2px solid #ffba6b",
      background: "radial-gradient(circle, #ffba6b 0 2px, transparent 2.5px)",
      display: "none",
    });
    this.seeker.dataset.combatSeeker = "true";
    this.box.dataset.combatLockBox = "true";
    this.pipper.dataset.combatPipper = "true";
    this.sights.append(this.markers, this.seeker, this.box, this.pipper, this.aim);
    this.root.append(this.sights);
    const controls = document.createElement("div");
    controls.className = "combat-controls";
    for (const [kind, label] of [["rocket", "Rocket · K"], ["missile", "Missile · L"], ["gun", "Gun · J"], ["swap", "Swap · N"]] as const) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.onpointerdown = (event) => {
        event.stopPropagation();
        button.setPointerCapture(event.pointerId);
        this.inputs[kind] = true;
      };
      const release = () => {
        this.inputs[kind] = false;
      };
      button.onpointerup =
        button.onpointercancel =
        button.onlostpointercapture =
          release;
      button.onkeydown = (event) => {
        if (event.code === "Space" || event.code === "Enter") {
          event.stopPropagation();
          event.preventDefault();
          this.inputs[kind] = true;
        }
      };
      button.onkeyup = (event) => {
        if (event.code === "Space" || event.code === "Enter") {
          event.stopPropagation();
          this.inputs[kind] = false;
        }
      };
      button.onblur = release;
      this.buttons.push(button);
      controls.append(button);
    }
    panel.append(this.status, controls);
    this.root.append(panel);
    container.append(this.root);
  }
  pressed(kind: WeaponKind | "gun" | "swap") {
    return this.inputs[kind];
  }
  hide() {
    this.root.style.display = "none";
    this.suspend();
  }
  suspend() {
    this.inputs = { gun: false, rocket: false, missile: false, swap: false };
  }
  render(
    visible: boolean,
    simulation: CombatSimulation | null,
    ammunition: number | null,
    camera: Camera,
    position: Vector3,
    aim: Vector3 | null,
    seekerEdge: Vector3 | null,
    rocketImpact: Vector3 | null,
    feedback: string,
    rearming: number,
    interceptReload?: number,
  ) {
    const intercept = interceptReload !== undefined;
    this.root.classList.toggle("intercept-hud", intercept);
    this.root.style.display = visible ? "block" : "none";
    if (!visible || !simulation) {
      this.suspend();
      return;
    }
    const locked = simulation.locked;
    const missiles = simulation.ammunition("missile");
    const rockets = simulation.ammunition("rocket");
    const seeker = !missiles
      ? "NO MISSILES"
      : locked
        ? "LOCKED · L TO FIRE"
        : simulation.lock
          ? `ACQUIRING ${Math.round((simulation.lockTime / simulation.seeker.lockTime) * 100)}%`
          : "SEARCHING";
    const armed = missiles ? stores[simulation.armed ?? ""]?.label : undefined;
    const tracking = simulation.projectiles.filter((round) => round.kind === "missile" && round.target).length;
    const advice = interceptReload
      ? `MISSILES RELOADING · ${Math.ceil(interceptReload)} S` : rearming
      ? `REARMING ${rearming}s · hold the brakes`
      : !intercept && !missiles && !rockets && !ammunition
        ? "EMPTY · Stop on a runway to rearm"
        : `HITS ${simulation.hits} · DESTROYED ${simulation.destroyed}`;
    const gun = ammunition === null ? "" : `GUN ${ammunition} · `;
    const label = `${gun}ROCKET ${rockets} · MISSILE ${missiles}\n${armed ?? "SEEKER"} ${seeker}${tracking ? ` · ${tracking} TRACKING` : ""}\n${feedback || advice}`;
    if (this.status.textContent !== label) this.status.textContent = label;
    this.buttons[2].disabled = ammunition === null || ammunition === 0;
    this.buttons[0].disabled = rockets === 0;
    this.buttons[3].hidden = simulation.kinds < 2;
    this.buttons[1].disabled = missiles === 0 || !locked;
    this.sights.hidden = !aim;
    if (!aim) return;
    const place = (point: Vector3) => {
      const projected = point.clone().project(camera);
      if (projected.z < -1 || projected.z > 1) return null;
      return { x: (projected.x + 1) * 50, y: (1 - projected.y) * 50, ndc: projected };
    };
    const width = this.root.clientWidth, height = this.root.clientHeight;
    const contacts = simulation.targets.flatMap((target) => {
      if (target.health <= 0) return [];
      const at = place(target.position);
      if (!at || Math.abs(at.ndc.x) > 1 || Math.abs(at.ndc.y) > 1) return [];
      const range = target.position.distanceTo(position);
      if (target.kind === "ground" && range > GROUND_LABEL_RANGE) return [];
      return [{ target, range, at, selected: target.id === (simulation.designated ?? simulation.lock) }];
    });
    // Keep the lock and nearest labels readable. Clustered targets retain a
    // small square at their real position even when there is no room for text.
    contacts.sort((a, b) => Number(b.selected) - Number(a.selected) || a.range - b.range);
    const labels: { x: number; y: number }[] = [];
    for (const [i, { target, range, at, selected }] of contacts.entries()) {
      let marker = this.markers.children.item(i) as HTMLDivElement | null;
      if (!marker) {
        marker = document.createElement("div");
        marker.append(document.createElement("span"));
        this.markers.append(marker);
      }
      marker.dataset.combatTarget = target.id;
      marker.className = selected ? "combat-target selected" : "combat-target";
      marker.classList.toggle("tracked", simulation.lock === target.id && missiles > 0);
      marker.style.left = `${at.x}%`;
      marker.style.top = `${at.y}%`;
      marker.style.color = selected && locked ? (intercept ? "#ff9187" : LOCK_COLOUR) : (intercept && selected) || target.kind === "ground" ? "#ffcf70" : "#9eeaff";
      const label = marker.firstElementChild as HTMLSpanElement;
      const centre = at.x * width / 100, top = at.y * height / 100;
      const x = Math.max(LABEL_WIDTH / 2, Math.min(width - LABEL_WIDTH / 2, centre));
      const above = top > height - 50 || (selected && top > 65);
      const y = top + (above ? -1 : 1) * (selected ? 52 : 26);
      label.hidden = labels.some((p) => Math.abs(x - p.x) < LABEL_WIDTH && Math.abs(y - p.y) < 24);
      if (label.hidden) continue;
      labels.push({ x, y });
      label.style.left = `${x - centre}px`;
      label.style.top = `${y - top}px`;
      const name = intercept ? target.id : target.kind === "air" ? "DRONE" : (target.model ?? "GROUND").toUpperCase();
      const text = `${name} ${Math.round(range)}m · ${target.health}/${target.maxHealth ?? 3}`;
      if (label.textContent !== text) label.textContent = text;
    }
    while (this.markers.childElementCount > contacts.length) this.markers.lastElementChild?.remove();
    // Target box: closes in on the drone as the seeker settles, then turns red.
    const held = simulation.lock ? simulation.targets.find((target) => target.id === simulation.lock) : null;
    const boxAt = held && missiles ? place(held.position) : null;
    this.box.style.display = boxAt ? "block" : "none";
    if (boxAt) {
      const settle = Math.min(1, simulation.lockTime / simulation.seeker.lockTime);
      const size = locked ? 34 : 74 - 40 * settle;
      Object.assign(this.box.style, {
        left: `${boxAt.x}%`,
        top: `${boxAt.y}%`,
        width: `${size}px`,
        height: `${size}px`,
        borderColor: locked ? LOCK_COLOUR : "#ffd98a",
        transform: `translate(-50%,-50%) rotate(${locked ? 45 : 0}deg)`,
        opacity: locked || Math.floor(settle * 8) % 2 === 0 ? "1" : ".45",
      });
    }
    this.aim.style.display = "none";
    this.seeker.style.display = "none";
    const aimAt = aim && place(aim);
    if (aimAt) {
      this.aim.style.display = "block";
      this.aim.style.left = `${aimAt.x}%`;
      this.aim.style.top = `${aimAt.y}%`;
      const edgeAt = seekerEdge && place(seekerEdge);
      if (edgeAt && missiles) {
        const radius = Math.hypot(((edgeAt.x - aimAt.x) / 100) * width, ((edgeAt.y - aimAt.y) / 100) * height);
        Object.assign(this.seeker.style, {
          display: "block",
          left: `${aimAt.x}%`,
          top: `${aimAt.y}%`,
          width: `${radius * 2}px`,
          height: `${radius * 2}px`,
          borderColor: locked ? LOCK_COLOUR : simulation.lock ? "#ffd98a" : "#fff0c766",
        });
      }
    }
    const impactAt = rocketImpact && place(rocketImpact);
    this.pipper.style.display = impactAt ? "block" : "none";
    if (impactAt) {
      this.pipper.style.left = `${impactAt.x}%`;
      this.pipper.style.top = `${impactAt.y}%`;
    }
  }
  dispose() {
    this.root.remove();
  }
}

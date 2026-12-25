import { MathUtils as M } from "three";
import { duration } from "./cuts";
// Type is composited after the linear-light grade so flight highlights never clip the titles.
export async function titles(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
) {
  const emblem = new Image();
  emblem.src = "/brand.svg";
  await emblem.decode();
  const white = "#faf8ef",
    copper = "#ffaf58";
  const smooth = (x: number) => M.smoothstep(x, 0, 1);
  function ink(
    txt: string,
    x: number,
    y: number,
    px: number,
    space: number,
    col = white,
    weight = 600,
    font = "Avenir Next",
  ) {
    c.font = weight + " " + px + 'px "' + font + '", Helvetica, sans-serif';
    c.fillStyle = col;
    c.letterSpacing = space + "px";
    c.fillText(txt, x, y);
  }
  function shade(side: number, amount: number) {
    const g = c.createLinearGradient(0, 1080, 0, 1080 - side);
    g.addColorStop(0, "rgba(4,11,22," + amount + ")");
    g.addColorStop(1, "rgba(4,11,22,0)");
    c.fillStyle = g;
    c.fillRect(0, 1080 - side, 2560, side);
  }
  function brand(x: number, y: number) {
    c.drawImage(emblem, x, y - 43, 51, 49);
    ink("POCKET FLIGHT", x + 67, y - 4, 32, 5.5, white, 800);
  }
  function type(x: number, y: number, size: number) {
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    c.transform(1, 0, -0.153, 1, 0, 0);
    c.scale(1.11, 1);
    ink("TERN", 0, 0, 154, -7, white, 900, "Helvetica Neue");
    ink("27", 438, 0, 154, -8, copper, 900, "Helvetica Neue");
    c.restore();
  }
  return (t: number, i: number, l: number, len: number) => {
    c.save();
    c.scale(w / 2560, h / 1080);
    const enter = smooth(l / 0.48),
      fade = enter * smooth((len - l) / 0.4);
    c.globalAlpha = fade;
    if (i === 0) {
      const bg = c.createLinearGradient(0, 0, 1570, 0);
      bg.addColorStop(0, "#040b19bc");
      bg.addColorStop(1, "#040b1900");
      c.fillStyle = bg;
      c.fillRect(0, 0, 1570, 1080);
      brand(156, 886 + 10 * (1 - enter));
      ink("P R E S E N T S", 159, 942, 21, 3, copper, 600);
    }
    if (i === 1 || i === 18) {
      const end = i === 18;
      c.globalAlpha = end ? enter : fade;
      const x = 144;
      if (end) {
        const grd = c.createLinearGradient(0, 540, 1480, 540);
        grd.addColorStop(0, "#020b1acf");
        grd.addColorStop(1, "#020b1a00");
        c.fillStyle = grd;
        c.fillRect(0, 0, 1500, 1080);
        brand(x + 18, 381);
        type(x, 592 + 35 * (1 - enter), 1.42);
        ink("MULTIROLE  /  FIGHTER", x + 20, 663, 30, 6, white, 600);
      } else {
        shade(530, 0.8);
        type(x, 880 + (1 - enter) * 26, 1.03);
        ink(
          "SINGLE SEAT    /    MULTIROLE FIGHTER",
          x + 12,
          948,
          25,
          5.4,
          white,
          600,
        );
      }
    }
    const cards: Record<number, [string, string]> = {
      2: ["01    /    COCKPIT", "Panoramic canopy"],
      3: ["02    /    AVIONICS", "Digital flight deck"],
      4: ["03    /    PROPULSION", "Single afterburning engine"],
      5: ["04    /    DEPARTURE", "Retractable landing gear"],
      6: ["05    /    AIRFRAME", "Swept wings   ·   Twin fins"],
      7: ["06    /    UNDERWING", "Sable   +   Rime"],
      8: ["07    /    FLIGHT EXHIBITION", "32 target drones"],
    };
    if (cards[i]) {
      const [slug, label] = cards[i];
      shade(406, 0.74);
      const x = 144;
      const y = 948 + 14 * (1 - enter);
      c.fillStyle = copper;
      c.fillRect(x, y - 114, 80 * enter, 5);
      ink(slug, x + 101, y - 101, 23, 4.7, copper, 700);
      ink(label, x, y - 9, 58, -1.25, white, 600);
    }
    c.globalAlpha = 1 - smooth(t / 0.52) * smooth((duration - t - 0.12) / 0.99);
    c.fillStyle = "#02060c";
    c.fillRect(0, 0, 2560, 1080);
    c.restore();
  };
}

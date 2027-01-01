import { Color } from "three";
import rig from "./pilot-rig.json";
import { redlineCut as cut, sculptedTops, suits, trim } from "./pilot-suits";

// Convert the shared complexion and lipstick from sRGB to linear colour for Three.
export const portraitPalette = { skin: "#ce9172", lips: "#ac1823" };
const rgb = (hex: string) => new Color(hex).toArray().join(", ");

// Same rest coordinates as the lip and nose sculpt in scripts/pilot-face.ts.
// Reused by the Blender paint bake because the original hood has no face UVs.
export const portraitShader = /* glsl */ `
uniform vec2 pilotGaze;
const vec3 pilotSkin = vec3(${rgb(portraitPalette.skin)});
const vec3 lipstick = vec3(${rgb(portraitPalette.lips)});
float softSpot(vec2 offset) { return exp(-0.5*dot(offset,offset)); }
// Eye centre follows the rig's sight line. Work in millimetres on either side
// of the nose and soften contour edges as the pilot recedes from the camera.
vec3 pilotEyes(vec3 skin, float x, float h, float side) {
  float dx = x - 31.0, dy = h - ${(rig.eye[1] * 1000 - 1612).toFixed(2)};
  float aa = clamp(0.55*fwidth(dy),0.16,2.5);
  float u = dx/15.6, almond = max(0.0,1.0-u*u);
  float lid = dy-1.5*u;
  float top = lid-almond*mix(5.4-0.9*u,-3.6-0.7*u,pilotGaze.x);
  float bottom = lid+almond*(4.1+0.7*u-0.5*pilotGaze.x);
  // Warm shadow lies in the socket and deepens towards the outer corner.
  float socket = softSpot(vec2(dx/15.0,(lid-6.5)/5.5));
  float outer = softSpot(vec2((dx-10.0)/8.5,(lid-4.5)/4.2));
  skin *= mix(vec3(1.0),vec3(0.60,0.44,0.40),socket)*mix(vec3(1.0),vec3(0.42,0.32,0.32),outer);
  float span = 1.0-smoothstep(0.72,1.12,abs(u));
  skin *= 1.0-0.50*span*softSpot(vec2((top-4.1)/0.85,0.0));
  skin *= 1.0+0.20*softSpot(vec2(dx/7.0,(top-2.2)/1.1));
  skin *= mix(vec3(1.0),vec3(0.86,0.76,0.76),softSpot(vec2(dx/13.0,(bottom+4.0)/2.6)));
  // The white is shaded like a ball and warms into the tear duct.
  vec2 iris = vec2(dx+0.3-pilotGaze.y*side,dy-0.75);
  float r = length(iris);
  vec3 eye = vec3(0.60,0.52,0.47)*(1.0-0.62*u*u);
  eye = mix(eye,vec3(0.50,0.20,0.16),smoothstep(0.74,0.95,-u));
  float angle = atan(iris.y,iris.x+0.001);
  float detail = 1.0-smoothstep(0.25,1.0,aa);
  float fibres = (0.16*sin(31.0*angle+1.3*r)+0.11*cos(53.0*angle-2.0*r))*detail;
  // Light entering from above gathers in the lower half of the iris.
  float glow = 1.0-smoothstep(-5.0,4.0,iris.y+0.25*iris.x*side);
  vec3 brown = mix(vec3(0.050,0.018,0.007),vec3(0.235,0.098,0.030),glow)*(1.0+fibres);
  brown *= 1.0-0.80*smoothstep(4.5,6.2,r);
  brown = mix(vec3(0.004,0.003,0.003),brown,smoothstep(2.2-aa,2.6+aa,r));
  eye = mix(eye,brown,1.0-smoothstep(6.1-aa,6.4+aa,r));
  eye *= 1.0-0.68*smoothstep(-3.6,-0.2,top);
  float glint = 1.0-smoothstep(0.85-aa,1.05+aa,length((iris-vec2(-1.9*side,2.3))*vec2(1.0,0.82)));
  eye = mix(eye,vec3(1.0,0.97,0.93),0.94*glint);
  eye += vec3(0.16,0.13,0.11)*softSpot((iris-vec2(2.2*side,-2.6))/vec2(1.3,0.7));
  // A moist rim of lid separates the lower lashes from the eye.
  float rim = max(max(top,-bottom),abs(dx)-15.6);
  skin = mix(skin,vec3(0.56,0.25,0.19),0.60*span*softSpot(vec2((bottom+0.35)/0.55,0.0)));
  skin = mix(skin,eye,(1.0-smoothstep(-aa,aa,rim))*(1.0-smoothstep(0.83,1.0,pilotGaze.x)));
  // Fine lower lashes, denser towards the temple.
  float comb = mix(0.6,0.35+0.65*smoothstep(-0.4,0.9,sin(5.3*dx+1.1*bottom)),detail);
  float lower = softSpot(vec2((bottom+1.25)/0.75,0.0))*smoothstep(-9.0,9.0,dx)*(1.0-smoothstep(14.0,17.0,dx));
  skin *= 1.0-0.55*lower*comb;
  // Tapered liner lifts past the corner. Lashes fan outwards from its edge.
  float wing = max(dx-14.6,0.0);
  float weight = 0.45+0.85*smoothstep(-13.0,11.0,dx)-0.24*wing;
  float line = max(abs(top-0.58*wing-0.35)-weight,max(-14.6-dx,dx-20.6));
  float lash = 1.0-smoothstep(-aa,aa,line);
  float fan = smoothstep(0.1,0.9,sin(2.5*dx-(0.35+0.10*dx)*top));
  float reach = 1.0+2.1*smoothstep(-9.0,11.0,dx);
  float hairs = mix(0.38,fan,detail)*smoothstep(0.0,0.6,top)*(1.0-smoothstep(0.3*reach,reach,top-0.58*wing));
  lash = max(lash,0.85*hairs*smoothstep(-13.0,-4.0,dx)*(1.0-smoothstep(15.0,18.0,dx)));
  skin = mix(skin,vec3(0.010,0.005,0.005),lash);
  // Brow hairs start upright and sparse, then lie along the tapered tail.
  float t = clamp((dx+18.5)/41.0,0.0,1.0);
  float arch = dy-15.8-6.2*sin(2.05*t)+6.2*t*t*t;
  float thick = mix(2.7,0.5,smoothstep(0.25,1.0,t));
  float strand = sin(3.3*dx-mix(0.5,2.6,smoothstep(0.0,0.5,t))*arch+0.9*sin(1.3*dx))*detail;
  float body = 1.0-smoothstep(-1.1-aa,0.75+aa,abs(arch)-thick-0.22*strand);
  body *= smoothstep(-0.01,0.20,t)*(1.0-smoothstep(0.93,1.0,t));
  return mix(skin,vec3(0.036,0.017,0.011),body*(0.88+0.08*strand));
}
vec3 pilotPortrait(vec3 p, inout float rough) {
  float x = abs(p.x)*1000.0, h = p.y*1000.0-1612.0;
  float cheek = softSpot(vec2((x-42.0-0.35*(h-24.0))/17.0,(h-24.0)/12.0));
  float line = h - (2.3+19.0*p.x)*(x/24.0)*(x/24.0) - 0.48*softSpot(vec2(x/3.8,0.0));
  float bow = 6.9 + 1.7*softSpot(vec2((x-5.2)/3.3,0.0));
  float top = bow*(1.0-pow(min(x/23.0,1.0),1.55));
  float bottom = 9.3*(1.0-pow(min(x/22.5,1.0),1.6));
  float edge = max(max(line-top,-line-bottom),x-24.0);
  float aa = clamp(fwidth(edge)*0.65,0.42,2.0);
  float lips = 1.0-smoothstep(-aa,aa,edge);
  float opening = (1.0-smoothstep(0.1,0.85+aa,abs(line)))*(1.0-smoothstep(17.0,24.0,x));
  vec3 face = pilotSkin*mix(vec3(1.0),vec3(1.0,0.85,0.85),cheek);
  float nose = softSpot(vec2(x/14.0,(h-25.0)/10.0));
  float temple = softSpot(vec2((x-56.0)/13.0,(h-54.0)/37.0));
  face *= vec3(1.0,1.0-0.07*nose,1.0-0.06*nose)*(1.0-0.24*temple);
  face = pilotEyes(face,x,h,sign(p.x));
  float nostril = softSpot(vec2((x-6.4)/2.1,(h-19.0)/1.3));
  float alar = softSpot(vec2((x-13.2)/1.5,(h-22.5)/3.6));
  float corner = softSpot(vec2((x-22.5)/2.8,line/1.8));
  float lower = softSpot(vec2(x/10.0,(h+12.4)/2.4));
  face *= 1.0-0.83*nostril-0.2*alar-0.42*corner-0.24*lower;
  // Soft contact shadow where the jaw meets the neck.
  face *= 1.0-0.38*softSpot(vec2(x/50.0,(h+47.0-0.006*x*x)/8.0));
  float light = softSpot(vec2((p.x*1000.0-3.0)/8.0,(line+4.6)/1.5));
  float grain = sin(2.9*x-0.17*line+sin(x*1.52))*(1.0-smoothstep(0.45,1.15,aa));
  vec3 tint = lipstick*(0.77+0.32*(1.0-smoothstep(-1.0,1.0,line))+0.62*light+0.037*grain);
  tint = mix(tint,vec3(0.045,0.003,0.008),opening);
  // A dark fabric helmet liner frames the forehead and covers the temples.
  float band = h-109.0+0.0062*x*x;
  float lining = smoothstep(-0.7,0.7,band);
  vec3 padding = vec3(0.013,0.011,0.013)*(1.0+0.46*softSpot(vec2((band-2.3)/1.1,0.0)));
  face *= 1.0-0.38*smoothstep(-9.0,0.0,band);
  float front = smoothstep(0.021,0.046,-p.z);
  float weave = cos(3.0*p.x*1000.0+0.5*h);
  padding *= 1.0+0.12*weave*(1.0-smoothstep(0.55,1.4,fwidth(h)));
  rough = mix(0.63-0.065*nose,0.23+0.34*opening-0.05*light+0.02*grain,lips*front);
  vec3 colour = mix(pilotSkin,mix(face,tint,lips),front);
  return mix(colour,padding,lining);
}
`;

// The man's flame-resistant hood: rib-knit cloth in flat-stitched panels, so
// it reads as fabric beside the painted shell. It stays black.
export const hoodShader = /* glsl */ `
vec3 pilotHood(vec3 p, vec3 dye, inout float rough) {
  float x = abs(p.x)*1000.0, h = p.y*1000.0-1612.0;
  float round = atan(p.x,-0.76*p.z)*70.0;
  rough = 0.88;
  float knit = cos(round*2.6)*(1.0-smoothstep(0.5,1.5,fwidth(round)));
  dye *= 1.25 + 0.30*knit;
  // One seam runs from the ear under the cheek to the chin. The other binds the hem.
  float jaw = h + 26.0 - 0.0105*x*x, hem = h + 58.0;
  float near = min(abs(jaw),abs(hem)), aa = clamp(fwidth(h),0.15,2.0);
  dye *= 1.0-0.55*(1.0-smoothstep(0.7,0.7+aa,near));
  float row = 1.0-smoothstep(0.45,0.45+aa,abs(near-2.6));
  float stitch = mix(0.5,smoothstep(-0.1,0.3,cos(round*1.9)),1.0-smoothstep(0.6,1.6,aa));
  return dye + vec3(0.034,0.035,0.039)*row*stitch;
}
`;

// The original hood and placket overlap at the throat. Blend both to the
// same curved surface before skinning, without moving the head or collar.
export const necklineNormals = /* glsl */ `
if (pilotCut > 0 && position.y > 1.41 && position.y < 1.60 && abs(position.x) < 0.10) {
  bool throat = int(_part) == ${rig.parts.indexOf("torso")} ||
    (int(_part) == ${rig.parts.indexOf("tailoring")} && int(_kit.y) == ${trim.skin});
  if (throat && (pilotStyle & ${suits.redline | suits.offDuty | suits.nightflare | sculptedTops}) != 0) {
    float y = position.y;
    float blend = smoothstep(1.415,1.46,y)*(1.0-smoothstep(1.552,1.585,y));
    blend *= 1.0-smoothstep(0.053,0.086,abs(position.x));
    blend *= smoothstep(-0.014,0.012,-position.z);
    float slope = 0.62*(1.0-smoothstep(1.45,1.54,y))-0.85*smoothstep(1.539,1.56,y);
    vec3 roundNeck = normalize(vec3(position.x*mix(4.0,17.0,smoothstep(1.46,1.555,y)),slope,-1.0));
    objectNormal = normalize(mix(objectNormal,roundNeck,blend));
  }
}
`;

// All cutting lines are in bind-pose metres. They stay on the garment through
// morphing, skinning, cockpit compression and replay, including along UV seams.
export const suitMaterial = /* glsl */ `
${portraitShader}
${hoodShader}
uniform int pilotStyle;
uniform bool pilotRigged;
varying float vPilotTrim;
const int widow = ${suits.widow}, redline = ${suits.redline}, rose = ${suits.rose};
const int showTeam = ${suits.afterburner}, tank = ${suits.offDuty}, pressure = ${suits.altitude};
const int nightflare = ${suits.nightflare};
const int lifeline = ${suits.lifeline}, kestrel = ${suits.kestrel};
const int corsair = ${suits.corsair}, spectre = ${suits.spectre};
bool rolledSleeves() { return pilotStyle == rose || pilotStyle == lifeline; }
bool steelBuckle() { return pilotStyle == widow || pilotStyle == pressure || pilotStyle == spectre; }
bool exposedPanel = false;
const vec3 brass = vec3(0.83, 0.45, 0.12);
const vec3 graphite = vec3(0.013, 0.013, 0.017);
const vec3 steel = vec3(0.56, 0.56, 0.53);
const vec3 ceramic = vec3(0.84, 0.81, 0.74);
float thread(float d, float width) { return pilotWithin(abs(d), width); }
float ribs(float distance, float pitch) {
  float fade = 1.0 - smoothstep(0.25, 0.65, fwidth(distance) / pitch);
  return 1.0 + 0.16 * cos(distance * 6.283185 / pitch) * fade;
}
// Height of the sewing in metres. pilot-textiles.ts turns it into relief once the colours are set.
float sewnRelief = 0.0;
float roundSeam(float d, float width) { return exp(-d*d/(width*width)); }
/** A lapped seam: the cloth on the positive side lies over the other, held by a row of
 * stitches that draws it into small puckers. \`amount\` fades the line out along its length. */
float topstitch(float d, float along, float amount) {
  // Widen each edge to a pixel, so a seam keeps its shape far away instead of glinting.
  float blur = fwidth(d), step = max(0.0016,1.4*blur), groove = max(0.0013,1.2*blur);
  float near = 1.0-smoothstep(0.0006,0.0020,blur);
  float pucker = (0.5+0.5*sin(along*560.0+2.2*sin(along*131.0)))*roundSeam(d-0.004,0.0065);
  sewnRelief += amount*(0.0011*smoothstep(-step,step,d)*(1.0-smoothstep(0.006,0.020,d))
    - 0.0008*roundSeam(d+0.0008,groove) - near*(0.0004*roundSeam(d-0.0042,0.0012) + 0.00035*pucker));
  return 1.0 + amount*(-0.46*thread(d,0.0016) - 0.15*roundSeam(d,0.0065)
    + 0.22*near*thread(d-0.0042,0.0007)*thread(fract(along*200.0)-0.5,0.33));
}
float topstitch(float d, float along) { return topstitch(d,along,1.0); }
/** Padded channels between rows of stitching, \`pitch\` metres apart. */
float channels(float d, float pitch, float amount) {
  float valley = 0.5+0.5*cos(d*6.283185/pitch), fade = 1.0-smoothstep(0.12,0.40,fwidth(d)/pitch);
  sewnRelief -= 0.0014*amount*valley*valley*fade;
  return 1.0-0.48*amount*valley*valley*valley*fade;
}
// The sleeve is set in along this line. A felled seam covers the hard change of panel.
vec3 pilotArmhole(vec3 dye) {
  float seam = abs(vPilotRest.x) - 0.154 - max(1.46-vPilotRest.y, 0.0)*0.64;
  return dye * topstitch(seam,vPilotRest.y+vPilotRest.z);
}
/** The issue flight suit both pilots share: a shoulder yoke, shaped side panels, two slanted chest
 * pockets, waist tabs and a felled outseam. Drawn as sewing, so it takes any camouflage. */
float standardSeams(vec3 p, bool upper) {
  float x = abs(p.x), y = p.y, tone = 1.0;
  // 0 on the front of the body and 1 on the back, turning over the side.
  float back = smoothstep(-0.012,0.024,p.z);
  if (upper) {
    float armhole = x - 0.154 - max(1.46-y,0.0)*0.64;
    tone *= topstitch(armhole,y+p.z);
    if (armhole > 0.0) return tone;
    float yoke = y - mix(1.418,1.392,back) - mix(0.10,-0.16,back)*x;
    float side = x - 0.094 - 0.034*smoothstep(1.15,1.38,y) - 0.020*(1.0-smoothstep(1.06,1.15,y));
    float below = 1.0-smoothstep(-0.004,0.0,yoke);
    tone *= topstitch(yoke,x,max(back,smoothstep(0.014,0.020,x)));
    tone *= topstitch(side,y,below)*(1.0-0.17*smoothstep(-0.002,0.002,side)*below);
    // Each chest pocket slants down and out, under a narrow flap that hides most of its zip.
    vec2 q = vec2(x-0.066,y-1.335);
    float run = dot(q,vec2(0.514,-0.857)), off = dot(q,vec2(0.857,0.514));
    float flap = max(abs(off)-0.0068,abs(run)-0.047)+back, slit = max(abs(off-0.0018)-0.0010,abs(run)-0.042)+back;
    sewnRelief += 0.0013*(1.0-smoothstep(-0.0022,0.0008,flap)) - 0.0008*(1.0-smoothstep(-0.0010,0.0008,slit));
    return tone*(1.0-0.42*thread(flap,0.0009)-0.50*pilotWithin(slit,0.0));
  }
  // Felled seam down the outside of each leg, set where the leg turns side on.
  float outseam = p.z - 0.018 - 0.030*(1.0-smoothstep(0.38,0.62,y));
  tone *= topstitch(outseam,y,smoothstep(0.118,0.128,x-0.02*smoothstep(0.7,0.9,y))*(1.0-smoothstep(0.86,0.88,y)));
  // Waist tabs take the suit in at either hip.
  vec2 tab = abs(vec2(x-0.098,y-1.046))-vec2(0.034,0.0115)+1.0-back;
  float edge = length(max(tab+0.006,0.0))+min(max(tab.x,tab.y)+0.006,0.0)-0.006;
  sewnRelief += 0.0015*(1.0-smoothstep(-0.0025,0.0008,edge)) - 0.0006*roundSeam(edge+0.0038,0.0010);
  return tone*(1.0-0.46*thread(edge,0.0010)+0.16*thread(edge+0.0038,0.0006));
}
/** Valkyrie's own trousers. The brass piping is corded, the side panel runs on to the boot
 * and the knees are quilted. pilotBraid in pilot-outfit.ts paints the piping above the knee. */
vec3 valkyrieLegs(vec3 p, vec3 dye) {
  float x = abs(p.x), y = p.y, leg = x-0.095;
  float yoke = y-1.014-0.04*smoothstep(0.0,0.156,x);
  float edge = x-0.154+0.027*smoothstep(0.69,1.055,y);
  sewnRelief += 0.0016*roundSeam(yoke,0.0030)+0.0016*roundSeam(edge,0.0028)*smoothstep(0.675,0.808,y)*(1.0-smoothstep(0.0,0.004,yoke));
  float front = 1.0-smoothstep(-0.006,0.010,p.z);
  // The upper edge of the knee panel dips on the inside, the lower one follows it.
  vec2 q = abs(vec2(leg,y-0.532-0.20*leg))-vec2(0.041,0.076);
  float pad = length(max(q+0.022,0.0))+min(max(q.x,q.y)+0.022,0.0)-0.022;
  float inside = (1.0-smoothstep(-0.004,-0.001,pad))*front;
  dye *= 1.0-0.30*inside;
  dye *= channels(y-0.20*leg-6.0*leg*leg,0.0165,inside);
  sewnRelief += 0.0014*roundSeam(pad,0.0026)*front;
  dye = mix(dye,brass*0.92,thread(pad,0.0014)*front);
  // Below the knee a felled seam carries the side panel down into the boot.
  float side = p.z-0.030-0.028*(1.0-smoothstep(0.38,0.60,y)), outer = smoothstep(0.112,0.122,x)*(1.0-smoothstep(0.74,0.80,y));
  return dye*topstitch(side,y,outer);
}
// Matched to the binding, hardware and lining IDs on the sewn mesh.
vec3 pilotHardware(int id, vec3 p, inout float rough, inout float metal, inout vec3 glow) {
  rough = 0.63;
  metal = 0.0;
  if (id == ${trim.brass} || id == ${trim.steel}) {
    metal = 0.79; rough = 0.27;
    return id == ${trim.brass} ? brass : steel;
  }
  if (id == ${trim.light}) { glow = vec3(0.08, 1.05, 1.45); return pilotCamo[2]; }
  if (id == ${trim.ivory}) { rough = 0.29; metal = 0.18; return pilotStyle == spectre ? pilotCamo[1] : ceramic; }
  if (id == ${trim.skin}) {
    rough = 0.66;
    if (pilotStyle == spectre && p.y < 1.52 && abs(p.x) > 0.058*(1.52-p.y)/0.105) return graphite;
    return pilotSkin;
  }
  if (id == ${trim.nylon} || id == ${trim.facing}) {
    rough = id == ${trim.nylon} ? 0.54 : 0.65;
    return graphite * (id == ${trim.nylon} ? 1.25 : 0.82);
  }
  if (id == ${trim.rubber}) return graphite;
  if (id == ${trim.ribbing}) return (pilotStyle == lifeline ? pilotCamo[1] : graphite) * ribs(pilotStyle == lifeline ? p.x : p.y, 0.006);
  if (id == ${trim.scarf}) { rough = 0.49; return pilotStyle == kestrel ? pilotCamo[2] : vec3(0.51, 0.024, 0.013); }
  if (id == ${trim.fabric} && pilotStyle == corsair) return pilotCamo[3];
  if (id == ${trim.inlay}) return pilotCamo[1];
  if (id == ${trim.leather}) { rough = 0.44; return pilotStyle == rose ? vec3(0.22, 0.076, 0.018) : vec3(0.041, 0.023, 0.017); }
  if (id == ${trim.webbing}) return pilotTint[${rig.parts.indexOf("harness")}].rgb;
  return pilotCloth() * (0.9 + 0.2*pilotNoise(p*vec3(620.0,310.0,620.0))*(1.0-smoothstep(0.001,0.004,length(fwidth(p)))));
}
// The thigh rig shares the outfit's webbing colour. Two bound edges and a
// run of stitches follow each band all the way round the leg in rest space.
vec3 pilotHolster(vec3 p, inout float rough, inout float metal, inout vec3 glow) {
  int id = int(vPilotTrim+0.5);
  vec3 colour = pilotHardware(id,p,rough,metal,glow);
  float px = length(fwidth(p)), detail = 1.0-smoothstep(0.0005,0.0025,px);
  if (id == ${trim.polymer}) {
    rough = 0.38;
    return vec3(0.043,0.048,0.054)*(0.92+0.16*pilotNoise(p*950.0)*detail);
  }
  if (id == ${trim.gunmetal}) {
    rough = 0.32; metal = 0.72;
    return vec3(0.09,0.103,0.12);
  }
  if (id == ${trim.grip}) {
    rough = 0.76;
    float a = dot(p,vec3(-0.91,0.0,0.42));
    vec2 grooves = vec2(a+0.63*p.y,a-1.45*p.y);
    vec2 diamonds = abs(fract(grooves/0.0039)-0.5);
    float ridge = max(diamonds.x,diamonds.y);
    return vec3(0.024,0.026,0.029)*mix(1.0,1.65-2.0*ridge,detail);
  }
  if (id == ${trim.inlay}) return vec3(0.29,0.16,0.07);
  if (id != ${trim.webbing}) return colour;
  float edge = min(abs(p.y-0.612),abs(p.y-0.690));
  float along = atan(p.z-0.032,p.x+0.098);
  float rib = cos(260.0*along + 450.0*edge);
  float stitch = (1.0-smoothstep(0.00025,0.0008,abs(edge-0.008)))*smoothstep(-0.5,0.2,cos(115.0*along));
  colour = mix(vec3(0.023,0.021,0.02),colour,0.56);
  return colour*(1.0+0.22*rib*detail-0.32*smoothstep(0.009,0.0105,edge))+0.13*stitch*detail;
}
// Only the scalloped binding peeks out from behind the jacket. Its depth
// is measured from the same zip curve, including while the pilot moves.
vec3 redlineLace(float x, float y, float inset, inout float rough) {
  float along = y + 0.42*x;
  float width = ${cut.lace} * (1.0 - smoothstep(1.368,1.435,y));
  float scallop = 0.82 + 0.18*cos(349.066*along);
  float edge = inset - width*scallop;
  float lace = 1.0-pilotEdge(edge,0.0);
  float hollow = exp(-x*x*16000.0)*(1.0-smoothstep(1.33,1.415,y));
  vec3 skin = pilotSkin*(1.0-0.43*hollow);
  // Clear of the trim, skip the edges. Their width is unknown where this meets the throat.
  if (edge > 0.012) { rough = 0.66; return skin; }
  skin *= 1.0 - 0.4*thread(edge,0.003);
  float motif = length(vec2(fract(along/0.009)-0.5,(inset-0.004)*130.0));
  float embroidery = thread(motif-0.29,0.065);
  float detail = 1.0-smoothstep(0.001,0.004,fwidth(along));
  float cord = thread(edge+0.0012,0.0011);
  vec3 braid = vec3(0.005,0.004,0.007) + vec3(0.055,0.046,0.053)*(0.73*cord + mix(0.22,embroidery,detail));
  rough = mix(0.66,0.52-0.14*cord,lace);
  return mix(skin,braid,lace);
}
// Zip tape, teeth and a narrow line of stitching. Blend teeth together at a distance.
vec3 redlineZip(vec3 cloth, float d, float along, inout float metal, inout float rough) {
  float teeth = thread(d,0.0026);
  float relief = 1.0-smoothstep(0.001,0.004,fwidth(along));
  float tooth = mix(0.72,0.35+0.65*step(0.24,fract(along/0.0042)),relief);
  vec3 tape = mix(cloth*topstitch(d-0.011,along),graphite,thread(d,0.007));
  metal = max(metal,0.79*teeth);
  rough = mix(rough,0.28,teeth);
  return mix(tape,brass*tooth,teeth);
}
vec3 redlinePanels(vec3 p, vec3 dye, bool upper, bool arm, float sleeve, inout float rough, inout float metal) {
  float x = abs(p.x), y = p.y;
  vec3 leather = pilotCamo[1];
  float grain = pilotNoise(p*360.0)-0.5;
  float fade = 1.0-smoothstep(0.002,0.007,length(fwidth(p)));
  dye *= 0.88 + 0.27*grain*fade;
  leather *= 0.95 + 0.42*grain*fade;
  if (arm) {
    // Inner sleeve gusset, turned cuffs and twin rows of topstitching.
    float inner = (x-0.194)*0.795 + (y-1.48)*0.606 + 0.038 - 0.034*smoothstep(0.31,0.58,sleeve);
    float cuff = sleeve - 0.512;
    float panel = 1.0-smoothstep(-0.002,0.002,inner);
    rough = mix(0.56,0.35,panel);
    dye = mix(dye,leather,panel)*topstitch(inner,sleeve);
    return mix(dye,pilotCamo[3],smoothstep(-0.001,0.001,cuff))*topstitch(cuff,p.z)*topstitch(cuff-0.033,p.z);
  }
  if (upper) {
    // Blend the neck into the open jacket up to the helmet seal.
    if (y > 1.47 && x < 0.081 && p.z < 0.067) { rough = 0.66; return pilotSkin; }
    float openWidth = ${cut.width}*smoothstep(${cut.base},${cut.widest},y) - ${cut.fold}*smoothstep(${cut.widest},${cut.collar},y);
    float opening = x-openWidth;
    if (p.z < 0.012 && opening < 0.0) return redlineLace(x,y,-opening,rough);
    float seam = x - 0.079 - 0.060*smoothstep(1.155,1.32,y) + 0.026*smoothstep(1.375,1.495,y);
    // The front seam follows the sidewall around the ribs, even on an angled fold.
    seam += 0.38*(p.z+0.034)*(1.0-smoothstep(-0.015,0.025,p.z))*smoothstep(1.17,1.28,y);
    float shoulder = y-1.468+0.21*x;
    float edge = max(seam,shoulder);
    float panel = smoothstep(-0.002,0.002,edge);
    rough = mix(0.53,0.34,panel);
    dye = mix(dye,leather,panel)*topstitch(edge,y+x);
    float dart = x-0.054-0.047*smoothstep(1.165,1.36,y);
    dye *= topstitch(dart,y,1.0-smoothstep(1.35,1.43,y));
    // Stretch ribs let the leather bend at the side of the waist. A bound edge closes them above.
    float rib = panel*smoothstep(0.012,0.016,seam)*(1.0-smoothstep(1.243,1.247,y+0.3*x));
    dye *= channels(y+0.3*x,0.0125,rib);
    dye *= topstitch(y+0.3*x-1.250,p.z+x,panel);
    // Carry each seam's distance off smoothly where the other side of the body begins, so no edge shows there.
    dye *= topstitch(x+1.0-smoothstep(0.010,0.034,p.z),y);
    return redlineZip(dye,opening+smoothstep(-0.012,0.012,p.z),y+0.36*x,metal,rough);
  }
  // In the rest mesh both calves lean left and back from the knees.
  // Track their centres so the zip follows the front edge of each insert.
  float leg = x - 0.099;
  float knee = smoothstep(0.35,0.54,y);
  float thigh = smoothstep(0.55,0.76,y);
  vec2 axis = vec2(0.100 - 0.011*knee + 0.010*thigh, 0.062 - 0.020*knee - 0.015*thigh);
  vec2 calf = vec2(abs(p.x+0.0065),p.z) - axis;
  float hipSeam = leg-0.061+0.075*smoothstep(0.92,1.13,y);
  float seam = mix((calf.x-abs(calf.y))*0.7071,hipSeam,smoothstep(0.55,0.78,y));
  float panel = smoothstep(-0.002,0.002,seam);
  rough = mix(0.56,0.36,panel);
  dye = mix(dye,leather,panel)*topstitch(seam,y);
  dye *= topstitch(leg-0.006+0.05*smoothstep(0.8,1.12,y),y);
  dye = redlineZip(dye,x+max(0.987-y,0.0)+smoothstep(-0.012,0.012,p.z),y,metal,rough);
  float ankle = abs(seam)+smoothstep(-0.008,0.0,calf.y), calfMetal = metal, calfRough = rough;
  vec3 zipped = redlineZip(dye,ankle,y,calfMetal,calfRough);
  float slider = thread(ankle,0.005) * thread(y-0.491,0.009), closed = 1.0-smoothstep(0.499,0.501,y);
  dye = mix(dye,zipped,closed);
  metal = mix(mix(metal,calfMetal,closed),0.79,slider);
  rough = mix(mix(rough,calfRough,closed),0.28,slider);
  return mix(dye,brass,slider);
}
// The openings share the neckline and the tucked waist of the sculpted tunic.
// Use its smooth normals and skip the fabric weave wherever the cut reveals skin.
vec3 uncovered(vec3 p, float edge, inout float rough) {
  exposedPanel = true;
  rough = 0.61;
  float contact = 1.0-0.22*roundSeam(edge,0.004);
  float sternum = softSpot(vec2(p.x/0.009,(p.y-1.326)/0.047));
  float collar = softSpot(vec2((abs(p.x)-0.065)/0.045,(p.y-1.444-0.16*abs(p.x))/0.008));
  float navel = softSpot(vec2(p.x/0.0042,(p.y-1.144)/0.0033));
  return pilotSkin*contact*(1.0-(0.42*sternum+0.51*navel-0.10*collar)*smoothstep(0.035,0.054,-p.z));
}
// Lifeline's open bolero has a folded collar and cuffs over a contrasting
// stretch insert. Signal tape wraps around the yoke, sleeves and calves.
vec3 rescuePanels(vec3 p, vec3 dye, bool upper, bool arm, float sleeve, inout float rough, inout float metal) {
  float x = abs(p.x), y = p.y;
  float band = arm ? sleeve-0.115 : upper ? y-1.375-0.22*x : y-0.355;
  float edge = arm ? sleeve-0.181 : x-0.088-0.048*smoothstep(1.13,1.34,y);
  // Leave the shoulder cap open between the epaulet and the signal tape.
  float shoulder = length(vec2((x-0.192)*0.78,y-1.515))-0.045;
  if (upper && shoulder < 0.0) return uncovered(p,shoulder,rough);
  if (upper) dye = mix(dye,pilotCamo[1],thread(shoulder,0.009));
  if (upper && !arm) {
    float belt = 1.104 - 0.017*smoothstep(0.0,0.085,-p.z);
    if (y < belt) return pilotCamo[1];
    if (y < 1.196 && !pilotRigged) return uncovered(p,min(1.196-y,y-belt),rough);
    // The jacket parts above the ring. The black stretch layer underneath
    // curves up from the centre to meet the outside of each lapel.
    float open = x-${cut.width}*smoothstep(${cut.base},${cut.widest},y)+${cut.fold}*smoothstep(${cut.widest},${cut.collar},y);
    if (p.z < 0.012 && y > 1.215) {
      float inset = y-1.263-0.113*smoothstep(0.004,0.078,x);
      if (open < 0.0 || (x < 0.078 && y > 1.47)) {
        if (inset > 0.0) return uncovered(p,min(inset,abs(open)),rough);
        rough = 0.34;
        vec3 insert = mix(graphite,pilotCamo[1],0.52)*topstitch(inset+0.015,x);
        return mix(insert,pilotCamo[3],thread(inset+0.006,0.0025));
      }
      dye = redlineZip(dye,open,y+0.36*x,metal,rough);
    }
  }
  if (!upper) {
    // Reinforced flight trousers with bright retrieval bands below the knees.
    // The outer hip opens between two rows of eyelets. Flat cross-lacing
    // bridges the slit and ends above the kneeboard straps.
    float height = (y-0.900)/0.145;
    float width = 0.049*(1.0-height*height);
    float slit = abs(p.z-0.022)-width;
    if (x > 0.123 && slit < 0.014) {
      const float pitch = 0.054;
      float row = abs(mod(y-0.900+0.5*pitch,pitch)-0.5*pitch);
      float lace = abs(row-0.5*pitch*(1.0-abs(p.z-0.022)/max(0.012,width+0.007)));
      float eyelet = length(vec2(slit-0.007,row));
      if (slit < 0.0 && lace > 0.0035) return uncovered(p,min(-slit,lace-0.0035),rough);
      rough = 0.39;
      metal = thread(eyelet-0.005,0.0016);
      return mix(mix(graphite,pilotCamo[3],metal),pilotCamo[0],thread(lace,0.0035));
    }
    float panel = x-0.155+0.047*smoothstep(0.73,1.092,y);
    float binding = min(y-0.638,panel);
    dye = mix(pilotCamo[1],graphite,pilotWithin(-binding,0.0));
    dye = mix(dye,pilotCamo[0],thread(panel,0.006)*smoothstep(0.63,0.67,y))*topstitch(binding,y);
    float knee = y-0.538-0.23*(x-0.094);
    float pad = max(abs(knee)-0.085,p.z-0.044);
    dye = mix(dye,graphite,pilotWithin(pad,0.0))*channels(knee,0.018,pilotWithin(pad,0.0));
    dye = mix(dye,pilotCamo[0],thread(band,0.034));
    dye *= standardSeams(p,false);
  }
  vec3 cloth = upper ? mix(dye,pilotCamo[1],pilotWithin(-edge,0.0))*topstitch(edge,y+p.z) : dye;
  float tape = thread(band,0.015);
  cloth = mix(cloth,pilotCamo[3],thread(band,0.023));
  cloth = mix(cloth,pilotCamo[2],tape)*topstitch(abs(band)-0.024,x+p.z);
  if (upper && !arm && p.z > 0.065) {
    // A rescue hoist emblem picked out in reflective thread across the back.
    vec2 q = vec2(x,y-1.308);
    float ring = thread(length(q)-0.035,0.006);
    float bars = thread(q.y-0.012-0.24*q.x,0.006)*thread(q.x-0.061,0.027);
    float needle = thread(q.x,0.004)*thread(q.y-0.016,0.035);
    float hook = thread(length(q-vec2(0.0,-0.009))-0.012,0.003)*pilotWithin(q.y,-0.009);
    cloth = mix(cloth,pilotCamo[1],max(max(ring,bars),max(hook,needle)));
  }
  rough = mix(upper ? 0.59 : 0.40,0.32,tape);
  metal = max(metal,0.38*tape);
  return cloth;
}
// Embroidered flight wings on a rectangular cloth tab. Three stepped
// feathers run out from the central roundel on either side.
vec3 flightWings(vec3 cloth, vec2 q, vec3 threadColour) {
  float x = abs(q.x), y = q.y;
  float edge = max(x-0.047,abs(y)-0.019);
  float feathers = max(abs(y-0.002-0.19*x)-0.008, x-0.038-0.56*y);
  float bars = thread(y-0.19*x,0.0009) + thread(y+0.005-0.19*x,0.0009);
  float wings = pilotWithin(feathers,0.0)*pilotEdge(x*100.0,1.0)*(1.0-bars);
  float roundel = max(thread(length(q)-0.009,0.0018),thread(length(q),0.004));
  cloth = mix(cloth,graphite,pilotWithin(edge,0.0))*topstitch(edge,q.x);
  return mix(cloth,threadColour,max(wings,roundel));
}
// A field boot continues above the knee. The welt and its retaining strap
// wrap around the leg even where the thigh holster is removed.
vec3 tallBoot(vec3 p, float top, vec3 leather, vec3 welt, inout float rough) {
  float edge = p.y-top;
  float knee = p.y-0.54-0.15*(abs(p.x)-0.09);
  float pad = max(abs(knee)-0.081,p.z-0.025);
  float cuff = max(edge,-edge-0.046);
  rough = mix(0.38,0.56,pilotWithin(min(cuff,pad),0.0));
  vec3 fabric = mix(leather,welt,pilotWithin(cuff,0.0));
  fabric = mix(fabric,graphite,pilotWithin(pad,0.0))*channels(knee,0.021,pilotWithin(pad,0.0));
  return fabric*topstitch(pad,p.x)*topstitch(cuff+0.007,p.z);
}
// Kestrel's halter ties behind the neck. Crossed webbing spans the open
// back, with just enough canvas in front for the two bellows pockets.
vec3 kestrelPanels(vec3 p, vec3 dye, bool upper, bool arm, float sleeve, inout float rough, inout float metal) {
  float x = abs(p.x), y = p.y;
  if (!upper) {
    float boot = 0.704+0.025*smoothstep(-0.05,0.05,-p.z);
    float hem = y-0.814-0.078*smoothstep(0.081,0.20,x)-0.020*(1.0-smoothstep(0.0,0.074,x));
    if (y < boot) return tallBoot(p,boot,pilotCamo[3],pilotCamo[1],rough);
    if (hem < 0.0) return uncovered(p,min(-hem,y-boot),rough);
    float fly = max(x-0.010,0.870-y);
    float slash = y-0.918-0.65*(0.177-x);
    float pocket = thread(slash,0.007)*smoothstep(0.061,0.078,x);
    float edge = min(hem-0.024,fly);
    dye = mix(pilotCamo[1],dye,smoothstep(0.023,0.026,hem));
    if (p.z < 0.0) dye = mix(dye,pilotCamo[3],max(pocket,thread(edge,0.003)));
    return dye*standardSeams(p,false)*topstitch(edge,x+y);
  }
  if (arm) {
    if (sleeve < 0.38) return uncovered(p,sleeve-0.38,rough);
    rough = 0.35;
    return mix(pilotCamo[3],graphite,thread(sleeve-0.391,0.011))*topstitch(sleeve-0.406,p.z);
  }
  // Let the binding reach the scarf without running up the exposed neck.
  if (y > 1.505 && x < 0.072) return uncovered(p,1.0,rough);
  float hole = x-0.165+0.087*smoothstep(1.308,1.504,y);
  float neck = x-0.079*smoothstep(1.227,1.388,y)+0.036*smoothstep(1.388,1.494,y);
  float side = p.z+0.026+0.038*smoothstep(1.12,1.23,y)-0.075*smoothstep(1.23,1.338,y);
  float back = min(y-1.116-0.23*x,side);
  if (back > 0.0 && p.z > 0.018) {
    float web = abs(x-abs(y-1.326)*0.61)-0.013;
    if (web < 0.0) return pilotCamo[3]*topstitch(web+0.004,y);
  }
  float opening = max(back,max(hole,p.z < 0.0 ? -neck : -1.0));
  if (opening > 0.0) return uncovered(p,opening,rough);
  float panel = x-0.094-0.038*smoothstep(1.2,1.39,y);
  dye = mix(dye,pilotCamo[0],0.45)*topstitch(panel,y);
  dye = mix(dye,pilotCamo[1],max(thread(max(hole,back),0.014),pilotWithin(-panel,0.0)));
  return p.z < 0.0 ? redlineZip(dye,neck,y+0.5*x,metal,rough) : dye;
}
// Corsair: one long sleeve with naval rank bands. The shoulder webbing
// crosses the collarbone and the two short straps clip into the belt.
vec3 corsairPanels(vec3 p, vec3 dye, bool upper, bool arm, float sleeve, inout float rough) {
  float x = abs(p.x), y = p.y;
  if (arm) {
    if (p.x < 0.0) return uncovered(p,1.0,rough);
    float cuff = sleeve-0.461;
    dye = mix(dye,pilotCamo[1],pilotWithin(-cuff,0.066));
    float rank = max(thread(abs(cuff)-0.026,0.006),thread(cuff,0.003));
    return mix(dye,pilotCamo[3],rank)*topstitch(cuff+0.067,p.z);
  }
  if (upper) {
    // Sweep the low V up over one shoulder. The back drops beneath the
    // shoulder blades and the two suspenders meet the points of the hem.
    float lapel = 1.379+0.26*p.x+0.082*smoothstep(0.084,0.161,p.x);
    float plunge = 0.102*(1.0-smoothstep(0.0,0.074,abs(p.x+0.012)));
    float neck = y-mix(lapel-plunge,1.292+0.92*x,smoothstep(0.018,0.115,p.z));
    float crop = 1.241-0.023*smoothstep(0.015,0.080,x)-y;
    if (neck > 0.0) return uncovered(p,neck,rough);
    if (y < 1.105-0.018*smoothstep(0.0,0.085,-p.z)) return pilotCamo[0];
    if (!pilotRigged && crop > 0.0) return uncovered(p,crop,rough);
    float side = x-0.089-0.044*smoothstep(1.13,1.4,y);
    float edge = max(max(neck+0.027,crop+0.018),side);
    rough = 0.39;
    dye = mix(dye,pilotCamo[1],pilotWithin(-edge,0.0))*topstitch(edge,y+p.z);
    dye = mix(dye,pilotCamo[2],thread(neck+0.013,0.007));
    dye = mix(dye,pilotCamo[3],thread(neck+0.005,0.002));
    if (p.z < -0.02) dye = flightWings(dye,vec2(p.x-0.084,y-1.311-0.15*p.x),pilotCamo[3]);
    return dye;
  }
  float edge = x-0.151+0.054*smoothstep(0.68,1.09,y);
  float reinforcement = abs(y-0.534)-0.084;
  rough = 0.38;
  dye = mix(dye,pilotCamo[1],max(pilotWithin(reinforcement,0.0)*0.47,pilotWithin(-edge,0.0)));
  dye = mix(dye,pilotCamo[3],thread(edge+0.005,0.002));
  dye = mix(dye,pilotCamo[2],thread(edge-0.011,0.009));
  return dye*standardSeams(p,false)*topstitch(edge,y)*topstitch(reinforcement,x);
}
// Spectre: a cutaway bodysuit under the parachute harness. The thigh
// straps connect the high hip panels to the armored over-knee boots.
vec3 spectrePanels(vec3 p, vec3 dye, bool upper, bool arm, float sleeve, inout float rough) {
  float x = abs(p.x), y = p.y;
  if (arm) {
    if (sleeve < 0.085) return dye;
    if (sleeve < 0.30) return uncovered(p,sleeve-0.30,rough);
    float guard = max(abs(p.z-0.025)-0.034,0.335-sleeve);
    return mix(pilotCamo[1],dye,pilotWithin(guard,0.0))*topstitch(guard,sleeve);
  }
  if (upper) {
    float neck = x-0.084*(1.0-abs(y-1.377)/0.146);
    float vent = max(0.037+0.135*smoothstep(1.164,1.302,y)-x,1.117-y);
    float cut = p.z < 0.0 ? min(vent,neck) : vent;
    if (cut < 0.0) return uncovered(p,cut,rough);
    dye = mix(dye,graphite,pilotWithin(cut,0.014));
    return dye*topstitch(cut-0.011,y)*topstitch(y-1.432+0.12*x,x);
  }
  float boot = 0.762+0.044*smoothstep(-0.04,0.075,-p.z);
  if (y < boot) return tallBoot(p,boot,mix(graphite,dye,0.22),pilotCamo[1],rough);
  float hip = y-0.839-0.181*smoothstep(0.025,0.187,x)+0.078*smoothstep(0.018,0.123,p.z);
  float strap = abs(x-0.131+0.24*(y-0.81))-0.014;
  if (hip < 0.0 && strap > 0.0) return uncovered(p,min(min(-hip,strap),y-boot),rough);
  float seam = min(hip-0.021,strap);
  rough = 0.42;
  return mix(dye,graphite,pilotWithin(seam,0.0))*topstitch(seam+0.005,y+x);
}
// Local coordinates on the clipped sheet, in metres. The grid and shoreline
// stay on the paper as it pivots with the pilot’s right leg.
vec3 missionChart(vec3 p, vec3 paper) {
  vec2 q = vec2(p.x-0.10291,(p.y-0.647)*1.013);
  float shore = q.x-0.32*q.y+0.026*(pilotNoise(vec3(q*94.0,1.0))-0.5);
  vec3 chart = mix(vec3(0.24,0.42,0.51),vec3(0.61,0.62,0.42),pilotWithin(shore,0.0));
  vec2 grid = abs(fract(q/0.016)-0.5);
  chart *= 1.0-0.25*thread(min(grid.x,grid.y),0.042);
  float leg = q.x-0.016+0.70*abs(q.y-0.008);
  float track = thread(leg,0.0017)*thread(q.y,0.037);
  float fix = thread(length(q-vec2(0.016,0.008))-0.006,0.0016);
  chart = mix(chart,vec3(0.61,0.055,0.012),max(track,fix));
  if (q.y > 0.035) chart = mix(graphite,paper,thread(q.y-0.043,0.0018)*thread(q.x+0.018,0.022));
  float edge = max(abs(q.x)-0.051,abs(q.y)-0.050);
  return mix(paper,chart,pilotWithin(edge,0.0));
}
vec3 pilotSuit(int part, vec3 dye, inout float rough, inout float metal, inout vec3 glow) {
  vec3 p = vPilotRest;
  float x = abs(p.x), y = p.y;
  if (part == ${rig.parts.indexOf("paper")} && (pilotStyle & ${sculptedTops}) != 0) return missionChart(p,dye);
  if (part == ${rig.parts.indexOf("tailoring")}) return pilotHardware(int(vPilotTrim + 0.5), p, rough, metal, glow);
  bool upper = part == ${rig.parts.indexOf("torso")};
  bool legs = part == ${rig.parts.indexOf("legs")};
  bool front = p.z < 0.012;
  if (part == ${rig.parts.indexOf("boots")}) {
    rough = rolledSleeves() ? 0.76 : 0.42;
    float sole = 1.0 - smoothstep(0.031, 0.039, y);
    if (pilotStyle == showTeam || pilotStyle == pressure) {
      float stripe = abs(x - 0.103) - 0.039;
      dye = mix(dye, pilotStyle == showTeam ? pilotCamo[0] : graphite, thread(stripe, 0.012));
      if (pilotStyle == showTeam) dye = mix(dye, brass, thread(y - 0.178, 0.006));
    }
    if (pilotStyle != pressure && p.z < 0.025 && y > 0.066 && y < 0.21) {
      float row = fract((y-0.066)/0.023);
      float tongue = abs(x - 0.1);
      float lace = thread(tongue - 0.042*abs(row-0.5),0.002) * thread(tongue,0.022);
      float eyelet = length(vec2(tongue-0.021, min(row,1.0-row)*0.023));
      dye = mix(dye, pilotStyle == showTeam ? pilotCamo[0] : vec3(0.22,0.14,0.08),lace);
      dye = mix(dye, steelBuckle() ? steel : brass, thread(eyelet-0.003,0.0011));
    }
    return mix(dye, graphite, sole);
  }
  if (part == ${rig.parts.indexOf("gloves")}) {
    rough = 0.43;
    float wrist = dot(vec3(x,y,p.z) - vec3(0.5401,0.984,-0.0136), vec3(0.6126,-0.7658,-0.1956));
    if (pilotStyle == tank && wrist > 0.085) return graphite;
    return mix(dye, steelBuckle() ? graphite : brass, thread(wrist+0.012,0.0025));
  }
  if (!upper && !legs) return dye;
  float shoulder = 0.154 + max(1.46-y, 0.0)*0.64;
  if ((pilotStyle & ${sculptedTops}) != 0) shoulder = 0.157 + max(1.414-y,0.0)*0.39;
  bool arm = upper && x > shoulder;
  float sleeve = dot(vec3(x,y,p.z)-vec3(0.1937,1.4804,0.0191),vec3(0.606,-0.795,0.041));
  float leg = x - 0.099;
  float seam = upper ? x - 0.081 - 0.036*smoothstep(1.14,1.34,y) : leg - 0.021 - 0.027*smoothstep(0.52,0.81,y);
  vec3 ink = pilotCamo[1], accent = pilotCamo[2];
  rough = 0.64;
  if (pilotStyle == redline) return redlinePanels(p,dye,upper,arm,sleeve,rough,metal);
  if (pilotStyle == nightflare) {
    // The top is a separate layer sewn to the figure. Keep the armholes and back clear.
    if (upper) {
      if (pilotRigged) {
        vec3 shell = graphite * 1.25;
        return front ? redlineZip(shell,x,y,metal,rough) : shell;
      }
      // The waist of the trousers shares the tunic's tucked hem below the belt.
      if (y < 1.096 - 0.018*smoothstep(0.0,0.085,-p.z)) { rough = 0.55; return accent; }
      rough = 0.58;
      if (p.z < -0.04 && x < 0.105) {
        // Subtle occlusion along the breastbone and navel in the exposed
        // area of the old tunic. Use rest coordinates for the atlas bake.
        float centre = softSpot(vec2(x/0.012,(y-1.31)/0.041));
        vec2 navel = vec2(x/0.004,(y-1.143)/0.0031);
        float hollow = softSpot(navel) + 0.22*softSpot(navel*0.5);
        float lip = softSpot(navel+vec2(0.0,1.45));
        return pilotSkin * (1.0 - 0.17*centre - 0.49*hollow + 0.13*lip);
      }
      return pilotSkin;
    }
    // A sweeping wine insert narrows above the knee. The fine braid follows
    // its leading edge up to the belt instead of cutting across the thigh.
    float hip = smoothstep(0.75,1.13,y);
    float panelEdge = seam - 0.007 + 0.056*hip;
    float panel = smoothstep(-0.002,0.002,panelEdge);
    float braid = thread(panelEdge - 0.006,0.0018)*smoothstep(0.32,0.64,y);
    rough = mix(0.55,0.44,panel) - 0.11*braid;
    metal = 0.58*braid;
    dye = mix(accent,pilotCamo[3],panel)*topstitch(panelEdge,y);
    return mix(dye,brass,braid);
  }
  if (pilotStyle == tank && upper) {
    // Ease the front scoop into the higher back across the shoulder.
    float neck = y - mix(1.405,1.443,smoothstep(-0.017,0.052,p.z)) - 15.0*x*x;
    float armhole = x - 0.175 + 0.061*smoothstep(1.31,1.493,y);
    float edge = max(neck,armhole);
    if (edge > 0.0 || arm) { rough = 0.51; return pilotSkin; }
    // Carry the fine vertical knit round the side without projecting the front ribs edge-on.
    float knit = mix(ribs(p.x,0.0025),ribs(p.z,0.0025),smoothstep(0.4,0.8,abs(vPilotFacing.x)));
    return ink * mix(1.0,knit,0.5) * topstitch(edge+0.01,y);
  }
  if (arm && (pilotStyle & ${sculptedTops}) != 0 && sleeve > 0.521) {
    rough = 0.43;
    return mix(graphite,pilotTint[${rig.parts.indexOf("gloves")}].rgb,0.65)*topstitch(sleeve-0.528,p.z);
  }
  if (rolledSleeves() && arm && sleeve > 0.242) { rough = 0.51; return pilotSkin; }
  if (pilotStyle == kestrel) return kestrelPanels(p,dye,upper,arm,sleeve,rough,metal);
  if (pilotStyle == lifeline) return rescuePanels(p,dye,upper,arm,sleeve,rough,metal);
  if (pilotStyle == corsair) return corsairPanels(p,dye,upper,arm,sleeve,rough);
  if (pilotStyle == spectre) return spectrePanels(p,dye,upper,arm,sleeve,rough);
  if (arm) {
    seam = p.z - 0.009 - 0.018*cos(sleeve*7.1);
    if (pilotStyle == showTeam) {
      dye = mix(dye, ink,thread(seam,0.023));
      dye = mix(dye,accent,thread(abs(seam)-0.019,0.006));
    }
    if (pilotStyle == pressure) {
      float joint = max(thread(sleeve-0.342,0.043),thread(sleeve-0.566,0.019));
      dye = mix(dye,ink*ribs(sleeve,0.007),joint);
      dye *= topstitch(abs(sleeve-0.342)-0.055,p.z);
      rough = mix(0.25,0.62,joint);
    }
    return dye * topstitch(abs(seam)-0.03,y);
  }
  if (pilotStyle == widow) {
    float panel = smoothstep(-0.002,0.002,seam);
    float curved = y - 1.214 - 3.9*(x-0.076)*(x-0.076);
    if (upper) panel = max(panel,0.6*thread(curved,0.011));
    rough = mix(0.57,0.32,panel);
    dye = mix(dye*ribs(x,0.003), ink,panel);
  } else if (pilotStyle == showTeam) {
    // Twin wings sweep in from the shoulders and return along the legs.
    float arc = upper ? 0.012 + 0.155*smoothstep(1.245,1.49,y)
                      : 0.097 + 0.029*cos(11.0*(y-0.32)) + 0.039*smoothstep(0.52,0.89,y) - 0.043*smoothstep(0.91,1.135,y);
    float d = x - arc;
    float span = upper ? smoothstep(1.19,1.31,y) : smoothstep(0.23,0.67,y);
    float width = (upper ? 0.031 : 0.034)*span;
    dye = mix(dye, ink, thread(d,width));
    float gold = thread(d+0.014*span,0.016*span)*smoothstep(0.0,0.08,span);
    dye = mix(dye, accent, gold);
    rough = 0.5 - 0.16 * gold; metal = 0.36 * gold;
    seam = abs(d)-width;
  } else if (pilotStyle == pressure) {
    float line = upper ? x-0.098-0.039*cos((y-1.34)*22.0)
                       : abs(leg)-0.055-0.013*sin((y-0.7)*16.0);
    float panel = smoothstep(-0.002,0.003,line);
    if (legs) panel = max(panel,thread(y-0.54,0.065));
    dye = mix(dye,ink*ribs(y,0.008),panel);
    float light = thread(line+0.006,0.0028)*(upper ? 1.0-smoothstep(1.357,1.43,y) : smoothstep(0.52,0.695,y));
    glow = vec3(0.07,1.1,1.45)*light;
    dye = mix(dye,accent,light);
    float join = upper ? y-1.231-4.0*(x-0.085)*(x-0.085) : abs(y-0.55)-0.102;
    dye *= topstitch(join,x);
    seam = line; rough = mix(0.24,0.58,panel); metal = 0.17*(1.0-panel);
  }
  dye *= topstitch(seam,y);
  if (upper) {
    float zip = x + smoothstep(-0.012,0.012,p.z);
    float teeth = thread(zip,0.003);
    dye = mix(dye,graphite,thread(zip,0.008));
    dye = mix(dye,(steelBuckle() ? steel : brass)*ribs(y,0.004),teeth);
    metal = max(metal,0.65*teeth);
  }
  return dye;
}
`;

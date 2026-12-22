import * as T from "three";
export function grade(g: T.WebGLRenderer, w: number, h: number, samples = 4) {
  const create = (div: number) =>
    new T.WebGLRenderTarget(Math.round(w / div), Math.round(h / div), {
      type: T.HalfFloatType,
      depthBuffer: div === 1,
      samples: div === 1 ? samples : 0,
    });
  const base = create(1),
    small = create(4),
    wide = create(9);
  const pass = new T.Scene(),
    eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    src: { value: base.texture },
    glow: { value: small.texture },
    wide: { value: wide.texture },
    t: { value: 0 },
    exposure: { value: 1 },
    radius: { value: new T.Vector2() },
  };
  const shader = (frag: string) =>
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader:
        "varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader: `
   varying vec2 v;uniform sampler2D src,glow,wide;uniform float t,exposure;uniform vec2 radius;
   ${frag}`,
    });
  const down = shader(`void main(){
 vec3 c=vec3(0.);
 for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){vec3 z=texture2D(src,v+vec2(x,y)*radius).rgb;
 c+=max(z-vec3(.77),0.);}
 gl_FragColor=vec4(c/25.,1.);
 }`);
  const bloom = shader(`void main(){
 vec3 c=vec3(0.);
 for(int x=-3;x<=3;x++)for(int y=-3;y<=3;y++){vec2 d=vec2(x,y);c+=texture2D(glow,v+d*radius).rgb*exp(-.18*dot(d,d));}
 gl_FragColor=vec4(c/16.,1.);
 }`);
  const finish =
    shader(`vec3 aces(vec3 v){return clamp(v*(2.51*v+.03)/(v*(2.43*v+.59)+.14),0.,1.);}
 void main(){
 vec2 p=v*2.-1.;vec3 c=texture2D(src,v).rgb;
 vec3 b=texture2D(wide,v).rgb;
 for(int i=1;i<=6;i++)b+=.045*(texture2D(wide,v+vec2(float(i)*.011,0.)).rgb+texture2D(wide,v-vec2(float(i)*.011,0.)).rgb);
 c+=.203*b+.044*texture2D(glow,v).rgb;
 c*=exposure*(1.-.135*dot(p,p));
 c=aces(max(vec3(0.),c*vec3(1.04,1.,.96)-vec3(.008,.006,.004)));
 c=mix(vec3(dot(c,vec3(.21,.72,.07))),c,1.105);
 c=pow(max(c,vec3(0.)),vec3(.469))*.981+vec3(.009,.015,.024);
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy+t,vec2(.06711056,.00583715))));
 gl_FragColor=vec4(c+.017*(grain-.5),1.);
 }`);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), down);
  pass.add(quad);
  const draw = (s: T.Scene, c: T.Camera, t: number, exp: number) => {
    g.setRenderTarget(base);
    g.render(s, c);
    g.shadowMap.autoUpdate = false;
    uniforms.t.value = t;
    uniforms.exposure.value = exp;
    uniforms.radius.value.set(1.8 / w, 1.8 / h);
    quad.material = down;
    g.setRenderTarget(small);
    g.render(pass, eye);
    uniforms.radius.value.set(8.2 / w, 8.2 / h);
    quad.material = bloom;
    g.setRenderTarget(wide);
    g.render(pass, eye);
    quad.material = finish;
    g.setRenderTarget(null);
    g.render(pass, eye);
    g.shadowMap.autoUpdate = true;
  };
  return Object.assign(draw, {
    dispose() {
      for (const target of [base, small, wide]) target.dispose();
      for (const material of [down, bloom, finish]) material.dispose();
      quad.geometry.dispose();
    },
  });
}

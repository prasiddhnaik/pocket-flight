import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
export function water(live = false) {
  const mesh = new Reflector(new T.PlaneGeometry(4600, 4600), {
    textureWidth: live ? 512 : 1056,
    textureHeight: live ? 256 : 448,
    multisample: 0,
    clipBias: 0.001,
  });
  mesh.rotation.x = -Math.PI / 2;
  const mat = mesh.material as T.ShaderMaterial;
  const uniforms = mat.uniforms;
  uniforms.scroll = { value: 0 };
  uniforms.spray = { value: 0 };
  uniforms.x = { value: 0 };
  uniforms.dusk = { value: 0 };
  mat.vertexShader = `uniform mat4 textureMatrix;varying vec4 uvp;varying vec3 p;
 void main(){uvp=textureMatrix*vec4(position,1.);p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
  mat.fragmentShader = `uniform sampler2D tDiffuse;uniform float scroll,spray,x,dusk;varying vec4 uvp;varying vec3 p;
 float hash(vec2 p){vec3 v=fract(vec3(p.xyx)*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
 float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 float waves(vec2 p){return n(p)*.5+n(p*2.38)*.28+n(p*5.2)*.15+n(p*9.2)*.07;}
 void main(){
 vec2 local=p.xz+vec2(x,scroll);
 vec3 eye=normalize(cameraPosition-p);
 float d=length(cameraPosition-p);
 vec2 q=local*vec2(.69,1.4);
 vec2 wave=vec2(waves(q),waves(q*1.76+18.))-.5;
 vec2 uv=uvp.xy/uvp.w+wave*vec2(.036,.105)/(1.+d*.024);
 vec3 reflection=texture2D(tDiffuse,clamp(uv,.001,.999)).rgb;
 float fresnel=pow(1.-max(0.,eye.y),3.);
 float shallow=waves(local*.037);
 vec3 c=mix(vec3(.006,.046,.077),vec3(.008,.28,.3),shallow);
 c*=mix(vec3(1.),vec3(.5,.34,.4),dusk);
 c=mix(c,reflection,clamp(.22+fresnel*.52+.11*wave.x,0.,.91));
 vec3 reflected=reflect(-eye,normalize(vec3(wave.x*.46,1.,wave.y*.49)));
 float glitter=pow(max(0.,dot(reflected,normalize(vec3(-.4,.35,.8)))),267.);
 c+=vec3(2.6,2.1,1.7)*glitter;
 c*=.9+wave.y*.44+wave.x*.36;
 vec2 shadow=(p.xz-vec2(2.,1.))*vec2(.22,.20);
 c*=1.-spray*exp(-dot(shadow,shadow))*.58;
 float fan=max(0.,-p.z);
 float line=abs(p.x)-.255*fan+wave.y*2.8;
 float foam=smoothstep(2.,11.,fan)*(1.-smoothstep(18.,87.,fan))*exp(-abs(line)/(.42+fan*.074))*spray;
 c+=vec3(.82,1.,1.12)*foam*(.55+wave.x+wave.y);
 gl_FragColor=vec4(mix(c,mix(vec3(.65,.78,.89),vec3(.62,.42,.35),dusk),1.-exp(-d*.00145)),1.);
 }`;
  return {
    mesh,
    update: (height: number, distance: number, x: number, power: number) => {
      mesh.position.y = -height;
      uniforms.scroll.value = distance;
      uniforms.x.value = x;
      uniforms.spray.value = power;
    },
  };
}

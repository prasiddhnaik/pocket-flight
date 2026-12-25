import * as T from "three";
export const hash = (n: number) =>
  T.MathUtils.euclideanModulo(Math.sin(36.525 * n + 86.4) * 79421.85, 1);
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const noise = `
float hash(vec2 p){vec3 v=fract(vec3(p.xyx)*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.52, h=0.;for(int i=0;i<6;i++){h+=a*n(p);p=mat2(1.6,-1.25,1.25,1.6)*p+9.;a*=.5;}return h;}`;
export function coast(scene: T.Scene) {
  const u = {
    sky: { value: null as T.Texture | null },
    time: { value: 0 },
    altitude: { value: 0 },
    sun: { value: V() },
    dawn: { value: 0 },
    travel: { value: 0 },
    yaw: { value: 0 },
    light: { value: 1 },
    eclipse: { value: 0 },
    mistVeil: { value: 0 },
  };
  const sky = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      depthWrite: false,
      depthTest: false,
      vertexShader: `varying vec3 ray;
    void main(){ray=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.)*mat3(viewMatrix); gl_Position=vec4(position.xy,1.,1.);}`,
      fragmentShader: `uniform sampler2D sky;uniform float time,altitude,dawn,travel,yaw,light,eclipse,mistVeil;uniform vec3 sun;varying vec3 ray;
  ${noise}
  vec3 panorama(vec3 d){
    vec2 uv=vec2(.5+(atan(d.z,d.x)+yaw)*.15915494,.5+asin(clamp(d.y,-1.,1.))*.31830989);
    vec3 c=texture2D(sky,uv).rgb*light;
    return min(c,vec3(9.))*mix(vec3(.76,.94,1.),vec3(1.06,.89,.78),dawn);
  }
  void main(){
    vec3 d=normalize(ray);
    float dotS=max(dot(d,sun),0.);
    vec3 mist=mix(vec3(.74,.91,1.04),vec3(1.05,.65,.39),dawn);
    vec3 color=panorama(vec3(d.x,max(d.y,.015),d.z));
    float horizon=d.y+.011+altitude*.000021;vec3 horizonLight=color;
    if(horizon<0.){
      float dist=(altitude+cameraPosition.y)/max(.001,-horizon);
      vec2 p=d.xz*dist+cameraPosition.xz+vec2(0.,travel);
      vec2 q=p*vec2(.019,.049);
      float footprint=max(length(dFdx(q)),length(dFdy(q)));
      float wav=fbm(q*.65+vec2(time*.22,0.));
      float w2=fbm(q*1.84+vec2(time*.48,wav*3.));
      vec3 reflected=reflect(d,normalize(vec3((wav-.49)*.31,1.,(w2-.49)*.43)));
      float sparkle=pow(max(0.,dot(reflected,sun)),230.);
      float broad=fbm(p*.0018);
      vec3 sea=mix(vec3(.011,.052,.079),vec3(.022,.146,.185),broad)*mix(1.,.35,dawn);
      float fresnel=pow(1.-abs(d.y),4.);
      sea+=mix(vec3(.09,.17,.22),vec3(.25,.137,.092),dawn)*(wav+w2)*(.17+fresnel*.82);
      sea+=vec3(1.,.76,.42)*(sparkle*3.4+pow(dotS,25.)*.48)*(.25+.75/(1.+footprint));
      color=mix(sea,mist*.69,1.-exp(-.000068*dist));color=mix(color,mix(horizonLight,mist,.34),1.-smoothstep(.0,.031,-horizon));
    }else color=mix(color,mist,.34*exp(-max(0.,horizon)*18.));
    if(altitude<65.&&time<18.&&d.y<.16){
      for(int i=0;i<4;i++){
        float f=3.-float(i);
        float depth=1300.+f*1050.;
        vec2 arc=normalize(d.xz);
        vec2 p=arc*(3.25+f*.5)+vec2(cameraPosition.x,cameraPosition.z+travel)*(3.4/depth)+12.73*f;
        float h=fbm(p)*.135-.051+f*.011;
        float y=d.y+(altitude+cameraPosition.y)/depth;
        float mask=smoothstep(-.001,.001,h-y)*smoothstep(-.008,0.,y);
        float slope=fbm(p*7.+vec2(2.*y,1.)*7.);
        vec3 ridge=mix(vec3(.022,.039,.059),vec3(.089,.103,.129),slope);
        ridge=mix(ridge,vec3(.58,.445,.391),.085+.125*f);
        ridge+=mist*.066*exp(-max(0.,y)*95.);
        color=mix(color,ridge,mask);
      }
    }
    if(altitude>65.&&d.y<-.012){
      for(int i=0;i<2;i++){
        float dist=(altitude+cameraPosition.y-255.-float(i)*127.)/(-d.y);
        vec2 p=(d.xz*dist+cameraPosition.xz+vec2(time*3.,travel))*.00225+float(i)*4.;
        float depth=fbm(p+fbm(p*3.)*.19);
        float f=smoothstep(.49,.78,depth)*smoothstep(.04,.21,-d.y);
        vec3 shade=mix(vec3(.31,.432,.55),vec3(1.26,1.28,1.37),smoothstep(.45,.7,depth));
        float edge=fbm(p+sun.xz*.097+fbm(p*3.)*.19);
        shade*=clamp(1.+(depth-edge)*4.6,.54,1.5);
        color=mix(color,shade*mix(vec3(1.),vec3(1.,.64,.55),dawn),f);
      }
    }
    color+=vec3(1.,.64,.31)*(.19*pow(dotS,14.)+.39*pow(dotS,140.)+14.*smoothstep(.99992,.99999,dotS));
    if(eclipse>0.){
      vec3 axis=normalize(vec3(.125,.228,1.));
      float dist=length(d-axis);
      vec2 diff=d.xy-axis.xy;
      float angle=atan(diff.y,diff.x);
      float filaments=fbm(vec2(cos(angle),sin(angle))*12.+.08*time);
      vec3 night=mix(vec3(.018,.044,.094),vec3(.162,.218,.298),exp(-max(d.y,0.)*12.));
      float gold=exp(-abs(d.y-.009)*20.);
      color=mix(color,night+color*.158+vec3(.79,.16,.022)*gold,.94*eclipse);
      float ring=abs(dist-.063);
      float f=pow(max(0.,1.-dist*.95),6.);
      vec3 corona=vec3(1.42,.94,.57)*exp(-ring*(55.-filaments*31.))*(.34+filaments*.53);
      corona+=vec3(1.21,1.27,1.45)*exp(-ring*116.)*(.79+.48*filaments);
      corona+=vec3(7.,4.9,3.22)*exp(-ring*775.);
      float diamond=length(diff-vec2(.051,.035));
      corona+=vec3(1.7,1.16,.62)*exp(-diamond*79.)*(1.+10.*(1.-eclipse));
      color+=eclipse*(corona+vec3(.21,.17,.11)*f);
      color=mix(color,vec3(.003,.006,.014),eclipse*(1.-smoothstep(.060,.062,dist)));
    }
    color=mix(color,vec3(.92,1.07,1.24),mistVeil);
    gl_FragColor=vec4(color,1.);
  }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -99;
  scene.add(sky);
  const field = new T.Group();
  scene.add(field);
  const asphalt = new T.Mesh(
    new T.PlaneGeometry(1400, 3000),
    new T.ShadowMaterial({ opacity: 0.61 }),
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.receiveShadow = true;
  field.add(asphalt);
  const strip = new T.Mesh(
    asphalt.geometry,
    new T.ShaderMaterial({
      uniforms: u,
      vertexShader: `varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
      fragmentShader: `varying vec3 wp;uniform vec3 sun;uniform float travel; ${noise}
 void main(){vec2 p=wp.xz+vec2(0.,travel);
 float x=abs(p.x),z=mod(p.y,32.);
 vec3 eye=normalize(cameraPosition-wp);float spec=pow(max(dot(reflect(-eye,vec3(0.,1.,0.)),sun),0.),42.);
 float stains=fbm(p*.31);float salt=hash(floor(p*46.));
 float grain=mix(salt,.5,smoothstep(.012,.05,length(fwidth(p))));
 float chalk=(1.-smoothstep(.17,.21,abs(x-18.)))+step(x,.19)*step(z,14.)+step(abs(x-9.),1.8)*step(mod(p.y+48.,160.),21.);
 float seams=1.-.16*step(min(mod(p.x+.5,6.),mod(p.y,7.)),.028);
 float streaks=fbm(p*vec2(2.,.025));
 vec3 c=(vec3(.065,.073,.086)*(.78+stains*.65+grain*.32)+vec3(.52,.52,.48)*chalk*(.33+stains))*seams;
 c*=.62+.68*streaks;
 c+=vec3(1.,.62,.27)*spec*(.24+grain*.31);
 if(x>24.)c=vec3(.034,.047,.028)*(.4+stains);
 c=mix(c,vec3(.235,.159,.129),1.-exp(-.0015*length(cameraPosition-wp)));gl_FragColor=vec4(c,1.);}`,
    }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = -0.008;
  field.add(strip);
  const lamps = new T.InstancedMesh(
    new T.SphereGeometry(0.082, 6, 4),
    new T.MeshBasicMaterial({ color: new T.Color(3.5, 2.3, 0.92) }),
    240,
  );
  field.add(lamps);
  const huts = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ color: 0x282d37 }),
    48,
  );
  field.add(huts);
  return (
    h: number,
    t: number,
    travel: number,
    dawn: boolean,
    texture: T.Texture,
    light: number,
    yaw: number,
    sun: T.Vector3,
    marine = false,
    eclipse = 0,
    mist = 0,
  ) => {
    Object.assign(u.sky, { value: texture });
    u.time.value = t;
    u.travel.value = travel;
    u.altitude.value = h;
    u.dawn.value = +dawn;
    u.light.value = light;
    u.yaw.value = yaw;
    u.sun.value.copy(sun);
    u.eclipse.value = eclipse;
    u.mistVeil.value = mist;
    field.visible = h < 60 && !marine;
    field.position.y = -h;
    if (!field.visible) return;
    for (let i = 0; i < 240; i++)
      lamps.setMatrixAt(
        i,
        new T.Matrix4().makeTranslation(
          i % 2 ? 19 : -19,
          0.1,
          Math.floor(i / 2) * 12 - 720 - (travel % 12),
        ),
      );
    lamps.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 48; i++) {
      const a = 2 + hash(i + 65) * 7;
      huts.setMatrixAt(
        i,
        new T.Matrix4()
          .makeScale(12 + hash(83 + i) * 20, a * 0.46, 14 + hash(i) * 20)
          .setPosition(
            (i % 2 ? 1 : -1) * (180 + hash(i * 3) * 122),
            a * 0.21,
            Math.floor(i / 2) * 62 - 720 - travel,
          ),
      );
    }
    huts.instanceMatrix.needsUpdate = true;
  };
}

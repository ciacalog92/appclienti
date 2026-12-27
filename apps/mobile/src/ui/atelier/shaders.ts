// Proiezione in prospettiva e parti rigide. Misure in millimetri.
export const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 tint;
layout(location=3) in float kind;
layout(location=4) in float layer;
uniform vec2 viewport;
uniform vec2 turn;
uniform float progress;
out vec3 localPos, worldPos, worldNormal, color;
flat out int surface;
mat3 rx(float a){float c=cos(a), s=sin(a);return mat3(1,0,0, 0,c,s, 0,-s,c);}
mat3 ry(float a){float c=cos(a), s=sin(a);return mat3(c,0,-s, 0,1,0, s,0,c);}
mat3 rz(float a){float c=cos(a), s=sin(a);return mat3(c,s,0, -s,c,0, 0,0,1);}
void main(){
  float t=clamp(progress,0.,1.);
  float e=t*t*(3.-2.*t);
  float separation=smoothstep(.04,1.,t);
  float z=layer*separation;
  if (layer==11. || layer==22.) z-=(1.-e)*4.4;
  vec3 p=position+vec3(0.,0.,z);
  // Con la scocca sollevata si ruota intorno alla normale delle piastre.
  mat3 model=rz(mix(-.045,-.234,e))*rx(mix(-.32,-1.12,e)+turn.y)*
    rz(mix(-.42,-1.05,e)+turn.x*e)*ry(mix(-.5+turn.x,0.,e));
  worldPos=model*p;
  worldNormal=model*normal;
  localPos=position;
  color=tint;
  surface=int(kind);
  float perspective=1.-worldPos.z/530.;
  float size=min(viewport.x*.61, viewport.y*.916)*mix(1.0,.87,e)/162.;
  vec2 center=vec2(viewport.x*mix(.186,.166,e),viewport.y*.014);
  gl_Position=vec4((center*perspective+worldPos.xy*size)*2./viewport, -worldPos.z/225., perspective);
}`;

export const fragment = `#version 300 es
precision highp float;
in vec3 localPos, worldPos, worldNormal, color;
flat in int surface;
uniform sampler2D decal;
uniform float progress;
out vec4 frag;
float sq(float x){return x*x;}
float band(float x, float c, float w){return exp(-sq((x-c)/w));}
float circle(vec2 pt, float r){return 1.-smoothstep(r-.03,r+.028,length(pt));}
float grain(vec2 x){return fract(52.982*fract(dot(x,vec2(.06711056,.00583715))));}
// Pannelli di luce dello studio, con una luce fredda di taglio sulla destra.
vec3 studio(vec3 d){
  float t=d.x-.28*d.y;
  vec3 v=mix(vec3(.085,.075,.09),vec3(.58,.61,.66),smoothstep(-.86,.94,d.y));
  v+=vec3(1.,.91,.73)*(1.56*band(t,-.85,.113)+1.85*band(t,.49,.08));
  v+=vec3(.9,.94,1.)*(1.15*band(d.y,.7,.14)+.73*band(d.y,-.32,.05));
  v+=vec3(.6,.81,1.)*band(d.x,.91,.2);
  v*=1.-.73*band(t,-.18,.19);
  return v;
}
vec3 glass(vec2 p, vec3 r){
  float d=length(p);
  vec2 t=r.xy*.095;
  float k=atan(p.y,p.x);
  vec3 v=vec3(.026,.028,.041)+vec3(.033,.035,.07)*smoothstep(.10,.7,d);
  v+= vec3(.09,.11,.14)*band(d,.91,.021)+vec3(.09)*band(d,.78,.015);
  v+=vec3(.12,.16,.28)*band(d,.48,.034)*(.48+.48*cos(k*2.+r.y));
  v+=vec3(.07,.1,.18)*band(d,.38,.065);
  v*=1.-circle(p,.28)*.78;
  v+=vec3(.42,.60,1.)*band(length(p-vec2(-.15,.18)-t),.0,.136);
  v+=vec3(.57,.34,.94)*band(length(p-vec2(.12,-.16)+t),.0,.087);
  v+=vec3(.76,.89,1.)*circle(p-vec2(-.22,.19)+t,.053);
  v+=vec3(.45,.55,.72)*band(d,.64,.035)*pow(max(0.,cos(k-2.21)),12.);
  v+=vec3(.20,.20,.25)*band(p.y-p.x*.37,.63+r.x*.18,.22);
  return v;
}
// Sfondo OLED procedurale con fasce di luce color ambra.
vec3 oled(vec2 p){
  p=vec2(p.x/38.,p.y/77.);
  vec3 v=vec3(.029,.032,.049);
  for(int n=0;n<6;n++){
    float a=float(n);
    vec2 q=vec2(p.x*(-.72)+p.y*.58,p.y*.96+p.x*.15);
    float d=length(vec2(q.x+.34-.136*a, q.y+.72-.28*a)*vec2(.76,.99))-.91+.053*a;
    vec3 silk=mix(vec3(.36,.115,.011),vec3(1.,.82,.48),.5+.5*sin(p.x*3.+a+p.y*5.));
    v=mix(v,vec3(.033,.021,.027)+silk*(.045+exp(-abs(d)*9.)*.95),smoothstep(-.009,.008,d));
    v+=vec3(.99,.78,.46)*band(d,0.,.011);
  }
  return v;
}
void main(){
  vec3 n=normalize(worldNormal);
  vec3 view=normalize(vec3(0.,0.,530.)-worldPos);
  vec3 r=reflect(-view,n);
  float f=pow(clamp(1.-dot(n,view),0.,1.),3.);
  vec3 env=studio(normalize(r+worldPos*.0049));
  float light=dot(n,normalize(vec3(-.72,.47,.86)))*.32+.54+worldPos.y*.0017;
  vec3 v=color*light;
  vec2 xy=localPos.xy;
  float noise=grain(gl_FragCoord.xy)-.5;
  if(surface==1 || surface==2){
    float chrome=surface==2?.85:.58;
    v=color*mix(vec3(light),env,chrome)+env*f*.19;
    v+=(surface==1?.043:.009)*noise;
  } else if(surface==3) {
    vec2 uv=xy/vec2(76.,155.)+.5;
    float ink=texture(decal,uv).r;
    float glow=band(r.x*.5+worldPos.x*.009+worldPos.y*.006,-.28,.39);
    v=color*(light*.74+.14+.21*glow)+env*.055+noise*.055;
    vec2 q=abs(xy-vec2(-12.2,49.5))-vec2(11.9,13.8);
    float d=length(max(q,vec2(0.)))-10.85;
    v*=1.-.36*exp(-abs(d)*.46);
    v=mix(v,vec3(.22,.16,.12)*min(env,vec3(1.0))+vec3(.07,.047,.03),ink);
    v+=env*f*.23;
  } else if(surface==4){
    vec2 z=xy-vec2(-21.7,61.);
    vec2 y=xy-vec2(-21.7,37.7);
    vec2 x=xy-vec2(-2.15,49.35);
    vec2 dist=length(z)<length(y)?z:y;
    dist=length(dist)<length(x)?dist:x;
    v=glass(dist/(localPos.z>8.?9.56:6.86),r);
  } else if(surface==5){
    v=oled(xy)+env*.056+env*f*.42;
  } else if(surface==6){
    float trace=step(.85,fract((xy.x+floor(xy.y*.7)*.53)*.56));
    v+=trace*vec3(.22,.136,.065)*(.27+.6*fract(xy.y/12.));
  } else if(surface==7){
    v+=.025*noise+.04*env;
    if(abs(xy.x+9.) < 11. && abs(xy.y+41.) < 5.) v+=.17*step(.69,fract(xy.y*.65));
  } else if(surface==8){
    float d=length(xy-vec2(-1.,66.5));
    v=color*(.78+.17*step(.5,fract(d))+.16*band(d,0.,2.));
  } else {v+=env*.035;}
  frag=vec4(v,1.);
}`;

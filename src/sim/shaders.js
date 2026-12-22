export const NOISE = `float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n3(p);p=p*2.03+7.1;a*=.5;}return s;}`;
export const VS = `varying vec3 o,n,w;void main(){o=normalize(position);n=normalize(mat3(modelMatrix)*normal);vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}`;
export const FS =
  NOISE +
  `varying vec3 o,n,w;uniform sampler2D E,A;uniform vec3 sun,air,haze;uniform float t,sea,co2,frost,hz,lit,fill,green,city,rad,glow,cl,cap,capA,airy,kind,bite;uniform mat3 M;
void main(){vec3 N=normalize(n),V=normalize(cameraPosition-w),L=normalize(sun-w);
 vec2 u=vec2(atan(o.z,-o.x)/6.2831853+.5,asin(clamp(o.y,-1.,1.))/3.14159265+.5);
 vec2 d=vec2(1./1024.,1./512.);float lat=abs(o.y);
 float du=fract(u.x+.5)-.5;vec2 uu=vec2(abs(du)<.002?u.x:u.x,u.y);
 float e=texture2D(E,uu,-1.).r,det=fb(o*28.)-.48;float el=e+det*.05;
 float ex=texture2D(E,uu+vec2(d.x*1.5,0.),-1.).r-texture2D(E,uu-vec2(d.x*1.5,0.),-1.).r,ey=texture2D(E,uu+vec2(0.,d.y*1.5),-1.).r-texture2D(E,uu-vec2(0.,d.y*1.5),-1.).r;
 vec3 ea=normalize(cross(vec3(0.,1.,0.),o)+1e-5),no=cross(o,ea);
 float liq=max(sea,co2);float wet=liq>.002?1.-smoothstep(liq-.006,liq+.006,el):0.;
 float solid=wet*step(sea,co2)*frost;
 vec3 B=normalize(N-M*(ea*ex+no*ey)*(kind>2.5?1.5*(1.-wet):kind>1.5?1.1:kind<.5?.55:1.7)*(1.-wet*.95)*(1.-smoothstep(.9,1.,lat)));
 vec3 a=texture2D(A,uu,-1.).rgb;if(kind>2.5){wet=smoothstep(.015,.07,a.b-a.r);liq=.3;}
 if(kind<.5)a=vec3(dot(a,vec3(.33)))*vec3(1.02,.96,.9)*.95+.04;
 else if(kind<1.5)a=mix(vec3(dot(a,vec3(.4,.4,.2))),a,.5)*vec3(1.05,.86,.72)*1.15;
 else if(kind<2.5)a=mix(vec3(dot(a,vec3(.33))),a,.82)*1.12;
 if(kind>2.5)a=pow(a,vec3(.8))*1.15;else a*=.86+det*.9;
 float pol=lat+det*.12+(fb(o*3.5)-.5)*.34;
 float veg=green*smoothstep(.02,.16,fb(o*5.+3.)-.36+(liq+.22-e)*.5)*(1.-smoothstep(.70,.86,pol));
 a=mix(a,mix(vec3(.13,.25,.09),vec3(.31,.36,.15),smoothstep(.4,.65,fb(o*18.))),veg*.86);
 float dep=clamp((liq-el)/max(liq,.05)*1.6,0.,1.);
 vec3 wa=mix(vec3(.10,.38,.43),vec3(.015,.09,.20),sqrt(dep));vec3 ca=mix(vec3(.30,.45,.58),vec3(.10,.18,.30),sqrt(dep));
 if(kind<2.5)a=mix(a,mix(wa,ca,step(sea,co2)),wet);
 float sn=max(solid,frost*.72*smoothstep(.25,.75,fb(o*9.)+.15));a=mix(a,vec3(.80,.86,.90)*(.86+det*.5),clamp(sn,0.,1.));
 float ic=kind>2.5?0.:smoothstep(cap-.02,cap+.025,pol);a=mix(a,vec3(.93,.95,.97),ic*capA);
 float nl=dot(B,L),day=smoothstep(-.08,.30,nl)*max(nl,0.)+smoothstep(-.12,.12,nl)*.05;
 vec3 K=a*(day*1.55*lit+.012);
 float fl=max(dot(B,normalize(V+vec3(-.45,.55,.1))),0.);K+=a*vec3(.62,.74,1.)*fl*fill;
 vec3 H=normalize(L+V);float sp=pow(max(dot(N,H),0.),70.)*wet*(1.-solid);K+=vec3(1.,.9,.75)*sp*.8*lit;
 K+=vec3(.55,.09,.02)*glow*smoothstep(.72,.1,e)*(.35+fb(o*12.));
 float nt=1.-smoothstep(-.12,.08,dot(N,L));float cy=smoothstep(.70,.80,n3(o*90.))*smoothstep(.45,.6,fb(o*6.+9.))*(1.-wet);K+=vec3(1.,.78,.45)*cy*nt*city*1.05;
 // industry spreading over Mercury
 if(bite>0.){vec2 q=vec2(atan(o.z,o.x)/6.2832*floor(150.*sqrt(max(1.-o.y*o.y,.01))+1.),asin(o.y)*24.);vec2 id=floor(q),f=abs(fract(q)-.5);float rn=fract(sin(dot(id,vec2(12.9,78.2)))*43758.5);float on=step(1.-bite*1.08,rn*.35+(1.+o.y)*.325);float pn=smoothstep(.46,.40,max(f.x,f.y));vec3 pc=mix(vec3(.10,.15,.27),vec3(.55,.57,.60),step(.72,rn));K=mix(K,mix(vec3(1.,.66,.30)*(.25+.75*step(.8,fract(rn*7.))),pc*(day*2.2+.05)+vec3(1.,.8,.55)*pow(max(dot(N,H),0.),40.)*.7,pn),on*.94);}
 // floating radiators
 if(rad>0.){vec2 q=vec2(atan(o.z,o.x)*floor(26.*sqrt(max(1.-o.y*o.y,.02))+1.)/1.0,asin(o.y)*26.);vec2 id=floor(q),f=fract(q)-.5;float on=step(fract(sin(dot(id,vec2(12.9,78.2)))*43758.5),rad*1.35);float tile=smoothstep(.36,.28,max(abs(f.x),abs(f.y)))*on;K=mix(K,vec3(.95,.33,.12)*(.62+.2*sin(t*.7+id.x)),tile*.78*smoothstep(.98,.9,lat));}
 // living clouds and old Venus haze
 vec3 c=o;float sw=t*.010;c.xz=mat2(cos(sw),-sin(sw),sin(sw),cos(sw))*c.xz;
 float k=smoothstep(.52,.74,fb(c*vec3(3.2,5.,3.2)+fb(c*6.+t*.01)*1.1))*cl;
 K=mix(K,vec3(1.)*(day*1.45*lit+.012)+vec3(.62,.74,1.)*fl*fill,k*.88);
 float b=fb(vec3(c.x*2.,c.y*7.+fb(c*3.)*1.6,c.z*2.));vec3 hc=haze*(.78+b*.42);
 K=mix(K,hc*(smoothstep(-.15,1.,dot(N,L))*1.35*lit+.01)+hc*fl*fill*.9,hz);
 float fr=pow(1.-max(dot(N,V),0.),3.);K+=air*fr*airy*(smoothstep(-.25,.7,dot(N,L))*1.2*lit+fill*.7);
 gl_FragColor=vec4(pow(K,vec3(.82)),1.);}`;
export const HF = `varying vec3 o,n,w;uniform vec3 sun,air;uniform float airy,lit,fill,rr;void main(){vec3 V=normalize(cameraPosition-w),L=normalize(sun-w),N=normalize(n);float g=pow(clamp(-dot(N,V)*2.6,0.,1.),2.6);gl_FragColor=vec4(air,1.)*g*airy*(smoothstep(-.5,.6,dot(N,L))*lit+fill*.45);}`;

// Calculs d'image du moteur commun (WebGL2). Tout est en lumière physique ; la conversion vers l'écran se fait à la fin.
// Options d'un programme : liste de #define, voir Moteur.programmes().
const TETE = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;precision highp sampler2DShadow;precision highp samplerCube;\n';
export const src = (code, defs = []) => TETE + defs.map(d => '#define ' + d + '\n').join('') + code;

export const COMMUN = `
uniform vec3 uCam,uSol,uSolC,uCielM;uniform float uPli,uFond;uniform vec4 uBrume;uniform vec3 uBrA,uBrS;uniform float uTemps;
#define PI 3.14159265
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
// les rebonds de lumière les plus faibles, que le calcul coupe : le fond des ombres reste lisible
vec3 ombreClaire(vec3 a){return a*(1.+1.5*exp(-lum(a)*16.))+.0025*vec3(.9,.95,1.1);}
// bruit régulier à l'écran : casse les paliers sans grésiller
vec3 plie(vec3 c){return c/(1.+uPli*max(c.r,max(c.g,c.b)));}
float grain(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 teinteBrume(vec3 V){float s=max(dot(V,uSol),0.);return uBrA+uBrS*(.35*pow(s,4.)+.65*pow(s,24.));}
vec3 brume(vec3 c,vec3 V,float d){d=max(d-9.,0.);
  float h=uCam.y-uBrume.z,k=uBrume.y*V.y,t=abs(k*d)>1e-3?(1.-exp(-k*d))/k:d;      // brume plus dense près du sol
  float f=1.-exp(-uBrume.x*exp(-uBrume.y*max(h,0.))*max(t,0.));return mix(c,teinteBrume(V),min(f,uBrume.w));}
float ggx(float nh,float a){float k=nh*nh*(a*a-1.)+1.;return a*a/(PI*k*k);}
vec3 eclat(vec3 N,vec3 V,vec3 L,float ro,vec3 F0){vec3 H=normalize(L-V);float a=max(ro*ro,.006),nh=max(dot(N,H),0.),lh=max(dot(L,H),.05);
  float f=pow(1.-lh,5.);return (F0+max(vec3(1.-ro)-F0,vec3(0.))*f)*ggx(nh,a)*.25/(max(lh*lh,.1)*(ro+.5))*PI;}
// part de reflet du ciel selon l'angle et la rugosité (ajustement de Karis)
vec3 refletAmb(vec3 F0,float ro,float nv){vec4 c0=vec4(-1.,-.0275,-.572,.022),c1=vec4(1.,.0425,1.04,-.04),r=ro*c0+c1;float a=min(r.x*r.x,exp2(-9.28*nv))*r.x+r.y;vec2 k=vec2(-1.04,1.04)*a+r.zw;return F0*k.x+k.y;}
`;
// Reflet des flaques : on suit le rayon dans l'image précédente. REFLETS : nombre de pas ; a : part du reflet trouvée ; si a = 0, r = 1 quand le rayon est sorti de l'image avant de toucher quoi que ce soit.
// Chaque pas est ALLONGE fois plus long que le précédent (14 et 1.38 : 7 m ; 17 et 1.45 : 40 m).
// g : distance (m) à laisser passer avant de chercher, pour qu'un sol bombé ne se reflète pas lui-même.
export const MIROIR = `
#ifndef REFLETS
#define REFLETS 14
#define ALLONGE 1.38
#endif
uniform sampler2D uAvant,uProfA;uniform mat4 uVPA;uniform vec4 uProj;
float lineaire(float z){return uProj.x/(z*2.-1.+uProj.y);}
vec4 miroir(vec3 P,vec3 R,float g){float t=.10+g,ta=0.;vec4 r=vec4(0.);for(int i=0;i<REFLETS;i++){vec4 q=uVPA*vec4(P+R*t,1.);if(q.w<.05){r.r=1.;break;}vec2 u=q.xy/q.w*.5+.5;if(u.x<0.||u.y<0.||u.x>1.||u.y>1.){r.r=1.;break;}float z=-lineaire(textureLod(uProfA,u,0.).r);if(q.w>z+.02&&q.w<z+.35+t*.45){float a0=ta,b0=t;for(int j=0;j<4;j++){float m=(a0+b0)*.5;q=uVPA*vec4(P+R*m,1.);u=q.xy/q.w*.5+.5;z=-lineaire(textureLod(uProfA,u,0.).r);if(q.w>z+.02)b0=m;else a0=m;}vec2 b=min(u,1.-u);r=vec4(textureLod(uAvant,u,0.).rgb,smoothstep(0.,.08,b.x)*smoothstep(0.,.08,b.y));break;}ta=t;t*=ALLONGE;}return r;}
`;
// Creusement des matières (joints, briques, pavés) : on avance dans l'épaisseur jusqu'à toucher la surface. R : distance où il s'arrête ; am : profondeur en tours d'image ;
// Vt : regard dans le repère de la surface ; h : hauteur touchée. Renvoie l'endroit de l'image où la surface est vraiment vue.
export const CREUX = `
vec2 creuse(sampler2DArray T,float l,vec2 u,vec2 gx,vec2 gy,vec3 Vt,float am,float d,float R,out float haut){haut=1.;if(am<=1e-4||Vt.z>=-.02)return u;
  int NP=int(mix(float(PAS),4.,clamp(-Vt.z*1.15-.1,0.,1.)*.75+.25*smoothstep(2.,R,d)));vec2 pas=vec2(Vt.x,-Vt.y)/max(-Vt.z,.22)*am/float(NP);float h=1.,hp=1.,t=1.,tp=1.,n=float(textureSize(T,0).x);
  float lo=.5*log2(max(dot(gx,gx),dot(gy,gy))*n*n)-.5;for(int i=0;i<NP;i++){t=textureLod(T,vec3(u,l),lo).a;if(t>=h)break;tp=t;hp=h;u+=pas;h-=1./float(NP);}
  float a=t-h,b=hp-tp,k=clamp(a/max(a+b,1e-4),0.,1.);u-=pas*k*step(1e-5,a);haut=t;return u;}
`;
// Ombres du soleil. uOmS : décor fixe, dessiné une seule fois en très grande finesse. uOmD : personnages, à chaque image.
export const OMBRES = `
uniform sampler2DShadow uOmS;uniform sampler2D uOmH;
#ifdef DOUCE
uniform sampler2D uOmB;
#endif
uniform mat4 uOmM;uniform vec4 uOmK; // K : 1/taille, mètres couverts, profondeur couverte, largeur du soleil
#ifndef BIAIS_FIXE
#define BIAIS_FIXE .0003
#endif
#ifndef DECALE
#define DECALE 1. // à augmenter quand un point de la carte couvre plus de quelques centimètres
#endif
#ifdef CORPS_OMBRE
#ifndef NB_CORPS
#define NB_CORPS 1
#endif
#ifndef BIAIS_CORPS
#define BIAIS_CORPS .002
#endif
uniform sampler2DShadow uOmD;uniform mat4 uOmN[NB_CORPS];uniform float uOmDOn; // NB_CORPS cartes côte à côte, une par personnage ; uOmDOn : combien servent
#endif
const vec2 DISQ[8]=vec2[8](vec2(.354,0.),vec2(-.452,.414),vec2(.069,-.787),vec2(.569,.742),vec2(-.984,-.174),vec2(.888,-.522),vec2(-.314,.997),vec2(-.402,-.861));
// loin : ensoleillement au-delà de la carte (1, ou celui qui a été calculé d'avance)
float ombreL(vec3 P,vec3 N,vec2 ec,float loin){
  float nl=dot(N,uSol);vec3 Q=P+N*(.012+.035*(1.-clamp(nl,0.,1.)))*DECALE;vec3 s=(uOmM*vec4(Q,1.)).xyz*.5+.5;float r=loin;
  vec2 b=abs(s.xy-.5);
  if(max(b.x,b.y)<.498&&s.z<1.){
    // carte grossière (plus proche et plus loin aux alentours) : la plupart des points sont franchement au soleil ou à l'ombre
    vec2 h=texelFetch(uOmH,ivec2(s.xy*vec2(textureSize(uOmH,0))),0).rg;if(s.z<h.r)r=1.;else if(s.z>h.g+.0015)r=0.;else{
#ifdef DOUCE
    // l'ombre s'adoucit en s'éloignant de ce qui la porte
    float a=grain(ec)*6.2831853;mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));float zb=0.,nb=0.,se=.0006+min(.09*sqrt(max(1.-nl*nl,0.))/max(nl,.1),.6)/uOmK.z;ivec2 T=textureSize(uOmB,0); // se : une surface en pente ne se prend pas pour un obstacle
    for(int i=0;i<6;i++){vec2 u=s.xy+DISQ[i]*(.09/uOmK.y);float z=texelFetch(uOmB,clamp(ivec2(u*vec2(T)),ivec2(0),T-1),0).r;if(z<s.z-se){zb+=z;nb++;}}
    if(nb<.5)r=texture(uOmS,vec3(s.xy,s.z-BIAIS_FIXE*.4)); // rien au-dessus : une seule lecture suffit (ombres de contact)
    else{float pen=clamp((s.z-zb/nb)*uOmK.z*uOmK.w,.010,.085);vec2 e=vec2(max(pen/uOmK.y,uOmK.x*1.1));r=0.;
    for(int i=0;i<8;i++)r+=texture(uOmS,vec3(s.xy+R*DISQ[i]*e,s.z-BIAIS_FIXE*.4-.0004*pen));r*=.125;}
#elif defined(UNE)
    r=texture(uOmS,vec3(s.xy,s.z-BIAIS_FIXE));
#elif defined(ROND)
    {float a=grain(ec)*6.2831853;vec2 e=vec2(cos(a),sin(a))*uOmK.x*1.7;mat2 R=mat2(e.x,e.y,-e.y,e.x);r=0.;for(int i=0;i<8;i++)r+=texture(uOmS,vec3(s.xy+R*DISQ[i],s.z-BIAIS_FIXE));r*=.125;}
#else
    float e=uOmK.x*.9;r=.25*(texture(uOmS,vec3(s.xy+vec2(e,e*.4),s.z-BIAIS_FIXE))+texture(uOmS,vec3(s.xy+vec2(-e*.4,e),s.z-BIAIS_FIXE))+texture(uOmS,vec3(s.xy+vec2(-e,-e*.4),s.z-BIAIS_FIXE))+texture(uOmS,vec3(s.xy+vec2(e*.4,-e),s.z-BIAIS_FIXE)));
#endif
    }r=mix(r,loin,smoothstep(.46,.498,max(b.x,b.y)));}
#ifdef CORPS_OMBRE
  for(int i=0;i<NB_CORPS;i++){if(float(i)+.5>uOmDOn)break;vec3 q=(uOmN[i]*vec4(Q,1.)).xyz*.5+.5;if(all(greaterThan(q,vec3(.002)))&&all(lessThan(q,vec3(.998)))){vec2 e=vec2(1.2,.5)/float(textureSize(uOmD,0).y),k=vec2(1./float(NB_CORPS),1.);q.x=(q.x+float(i))*k.x;q.z-=BIAIS_CORPS;
#ifdef CORPS_UNE
    r=min(r,texture(uOmD,q));}}
#else
    r=min(r,.25*(texture(uOmD,q+vec3(e*k,0.))+texture(uOmD,q+vec3(vec2(-e.y,e.x)*k,0.))+texture(uOmD,q+vec3(-e*k,0.))+texture(uOmD,q+vec3(vec2(e.y,-e.x)*k,0.))));}}
#endif
#endif
  return r;}
float ombre(vec3 P,vec3 N,vec2 ec){return ombreL(P,N,ec,1.);}
`;
export const REPERE = `
vec3 tourne(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
`;
// ───────── décor : pierre, bois, sol (carte de lumière) et objets solides répétés (INST : lumière par exemplaire) ─────────
export const PIERRE_V = COMMUN + REPERE + `
uniform mat4 uVP;
#ifdef INST
layout(location=0)in vec3 aP;layout(location=1)in vec4 aN;layout(location=2)in vec4 aT;layout(location=3)in vec2 aUV;layout(location=4)in vec4 aE;
layout(location=8)in vec4 iP;layout(location=9)in vec4 iQ;layout(location=10)in vec4 iT;layout(location=11)in vec4 iH;layout(location=12)in vec4 iB;
out vec3 vAH,vAB;
#else
layout(location=0)in uvec4 aP;layout(location=1)in vec4 aN;layout(location=2)in vec4 aT;layout(location=3)in vec2 aUV;layout(location=4)in vec2 aLM;layout(location=5)in vec4 aC;layout(location=6)in vec4 aE;
uniform vec3 uMin,uEtend;
#endif
out vec3 vP,vN;out vec4 vT;out vec2 vUV,vLM;out vec4 vC;out vec2 vE;flat out ivec2 vL;
void main(){
#ifdef INST
  vec4 q=normalize(iQ);vP=tourne(q,aP*iP.w)+iP.xyz;vN=tourne(q,aN.xyz);vT=vec4(tourne(q,aT.xyz),aN.w);vUV=aUV;vLM=vec2(0.);vC=vec4(iT.rgb*2.*aE.y,0.);vE=vec2(.35,0.);int l=int(aE.x*255.+.5);vL=ivec2(l);vAH=iH.rgb*iH.rgb*2.;vAB=iB.rgb*iB.rgb*2.;
#else
  vP=uMin+vec3(aP.xyz)*uEtend;vN=aN.xyz;vT=vec4(aT.xyz,aN.w);vUV=aUV;vLM=aLM;vC=vec4(aC.rgb*2.,aC.a);vE=aE.xy;vL=ivec2(int(aP.w)&255,int(aP.w)>>8);
#endif
  gl_Position=uVP*vec4(vP,1.);}`;
export const PIERRE_F = COMMUN + OMBRES + `
#ifdef RELIEF
` + CREUX + `
#endif
in vec3 vP,vN;in vec4 vT;in vec2 vUV,vLM;in vec4 vC;in vec2 vE;flat in ivec2 vL;
#ifdef INST
in vec3 vAH,vAB;
#endif
uniform sampler2DArray uAlb,uNor;uniform sampler2D uLum,uLumD,uBruit;uniform samplerCube uEnv;uniform float uMaxL,uCoupe,uEnvM;uniform float uEch[16],uCreux[16],uFo[16];uniform vec4 uLampe,uLampeC;
#ifdef FLAQUE
` + MIROIR + `#endif
out vec4 sortie;
const vec3 B0=vec3(.8164966,0.,.5773503),B1=vec3(-.4082483,.7071068,.5773503),B2=vec3(-.4082483,-.7071068,.5773503);
void main(){
#ifdef MIROIR
  if(vP.y<uCoupe)discard;
#endif
  vec3 D=vP-uCam;float d=length(D);vec3 V=D/d,Ng=normalize(vN),T=normalize(vT.xyz-Ng*dot(Ng,vT.xyz)),B=cross(Ng,T)*vT.w;
  if(dot(Ng,V)>0.&&!gl_FrontFacing){Ng=-Ng;}
  vec2 uv=vUV,dx=dFdx(uv),dy=dFdy(uv);float w=vC.a,L1=float(vL.x),L2=float(vL.y),k2=uEch[vL.x]/uEch[vL.y];float haut=1.;
#ifdef RELIEF
  {int l=w>.5?vL.y:vL.x;float ke=w>.5?k2:1.,am=uCreux[l]/uEch[l]*smoothstep(float(RELIEF),float(RELIEF)*.45,d);uv=creuse(uNor,float(l),uv*ke,dx*ke,dy*ke,vec3(dot(V,T),dot(V,B),dot(V,Ng)),am,d,float(RELIEF),haut)/ke;}
#endif
  vec4 c=texture(uAlb,vec3(uv,L1)),n=texture(uNor,vec3(uv,L1));float lo0=.5*log2(max(dot(dx,dx),dot(dy,dy))*1048576.)-.4;
  vec4 br=texture(uBruit,vP.xz*.21+vP.y*.13);
  n.xy=(n.xy-.5)*uFo[vL.x]+.5;
#ifndef INST
  if(w>.004&&vL.x!=vL.y){vec2 u=uv*k2;vec4 c2=textureGrad(uAlb,vec3(u,L2),dx*k2,dy*k2),n2=textureGrad(uNor,vec3(u,L2),dx*k2,dy*k2);
    float a=smoothstep(.36,.64,w+(n2.a-n.a+(br.r-.5)*.5)*2.2*w*(1.-w));c=mix(c,c2,a);n=mix(n,n2,a);}
#endif
  vec3 alb=c.rgb*vC.rgb;float ro=n.b,h=n.a;
  // mousse : dans les creux, là où l'humidité reste
  float mo=vE.x;
#ifndef MIROIR
  if(mo>.02){vec4 b2=texture(uBruit,vUV*uEch[vL.x]*.9);float a=smoothstep(.42,.80,mo*1.15+(.55-h)*.35+(b2.g-.5)*.55+(br.b-.5)*.35);if(a>.01){float km=uEch[vL.x]/uEch[6];vec2 u=uv*km;float lm=lo0+log2(km);vec3 m=textureLod(uAlb,vec3(u,6.),lm).rgb;vec4 mn=textureLod(uNor,vec3(u*2.,6.),lm+1.);alb=mix(alb,m*(.75+.5*b2.r),a);n.xy=mix(n.xy,mn.xy,a);ro=mix(ro,.95,a);}}
  // grain fin de près : la matière reste nette même le nez dessus
  float pr=smoothstep(5.,1.2,d);if(pr>.01){vec2 u=uv*uEch[vL.x]*3.1;vec4 f=textureLod(uNor,vec3(u,7.),lo0+log2(uEch[vL.x]*3.1));n.xy+=(f.xy-.5)*.24*pr;alb*=1.+(f.a-.5)*.22*pr;}
#else
  alb=mix(alb,vec3(.045,.06,.02),mo*.5);
#endif
  alb*=.86+.28*br.g;
  // humidité et flaques
  float eau=vE.y,fl=0.;vec2 t2=n.xy*2.-1.;
#ifndef INST
  if(eau>.02){float mz=smoothstep(.15,.75,eau+(br.r-.5)*.4);alb*=1.-.42*mz;ro=mix(ro,ro*.62,mz);if(Ng.y>.9){fl=smoothstep(.60,.72,eau*.95+(br.b-.5)*.45+(.5-h)*.55);ro=mix(ro,.035,fl);t2*=1.-.97*fl;alb*=1.-.35*fl;}}
#endif
  vec3 nt=vec3(t2,sqrt(max(.04,1.-dot(t2,t2))));vec3 N=normalize(T*nt.x+B*nt.y+Ng*nt.z);
#ifdef INST
  vec3 am=mix(vAB,vAH,N.y*.5+.5);
#else
  vec3 lc=texture(uLum,vLM).rgb,ld=texture(uLumD,vLM).rgb,w3=max(vec3(dot(nt,B0),dot(nt,B1),dot(nt,B2)),0.);w3*=w3;vec3 am=lc*lc*uMaxL*3.*dot(ld,w3)/max(w3.x+w3.y+w3.z,.01);
#endif
  am*=(.72+.28*smoothstep(0.,.55,h))*uFond;am=ombreClaire(am);                                   // les creux reçoivent moins de ciel
  float nl=max(dot(N,uSol),0.),ns=dot(Ng,uSol),so=0.;if(ns>0.)so=ombre(vP,Ng,gl_FragCoord.xy)*smoothstep(0.,.06,ns);
  vec3 F0=vec3(.04),S=uSolC*so;vec3 r=alb*(am+S*nl);
  float nv=max(dot(N,-V),.02);vec3 R=reflect(V,N);R.y=max(R.y,-.2);
  float oc=clamp(lum(am)/lum(uCielM)*1.25,.02,1.);vec3 ev=textureLod(uEnv,R,ro*uEnvM).rgb*oc;
#ifdef FLAQUE
  if(fl>.3&&d<30.){vec3 Rf=normalize(R+vec3(br.r-.5,0.,br.b-.5)*.012);vec4 m=miroir(vP,Rf,0.);ev=mix(ev,m.rgb,m.a);}
#endif
  r+=ev*refletAmb(F0,ro,nv);
  if(so>0.)r+=min(eclat(N,V,uSol,max(ro,.05),F0)*S*nl,vec3(30.));
  if(uLampe.w>0.){vec3 l=uLampe.xyz-vP;float q=dot(l,l),at=uLampe.w/(1.+q)*smoothstep(uLampeC.w*uLampeC.w,0.,q);r+=alb*uLampeC.rgb*at*(.15+.85*max(dot(N,l*inversesqrt(q)),0.));}
  sortie=vec4(plie(brume(r,V,d)),1.);}`;
// ───────── feuillage : cartes découpées, vent, lumière qui traverse ─────────
const VENT = `
vec3 vent(vec3 P,float s,float g){float a=uTemps*1.05+P.x*.16+P.z*.12,r=.6+.4*sin(uTemps*.31+P.x*.05);return vec3(sin(a)+.45*sin(a*2.3+g*6.),-.25*abs(sin(a*1.1)),.6*sin(a*.83+1.3)+.4*sin(a*2.9+g*9.))*s*r+vec3(sin(uTemps*4.3+g*40.+P.y*3.),cos(uTemps*3.7+g*23.+P.x*3.),sin(uTemps*5.1+g*17.+P.z*3.))*.18*s;}
`;
export const FEUILLE_V = COMMUN + REPERE + VENT + `
layout(location=0)in vec3 aP;layout(location=1)in vec4 aN;layout(location=2)in vec4 aT;layout(location=3)in vec2 aUV;layout(location=4)in vec4 aE;
layout(location=8)in vec4 iP;layout(location=9)in vec4 iQ;layout(location=10)in vec4 iT;layout(location=11)in vec4 iH;layout(location=12)in vec4 iB;
uniform mat4 uVP,uOmM;uniform highp sampler2D uOmB;uniform float uSouple;uniform vec4 uTouche;out float vS;out vec3 vP,vN,vC,vAH,vAB;out vec3 vUV;out float vO;
void main(){vec4 q=normalize(iQ);vec3 p=tourne(q,aP*iP.w);vP=p+iP.xyz;vP+=vent(vP,aE.z*uSouple*min(iP.w,1.),iT.a);
  if(uTouche.w>0.&&iP.y<uTouche.y+.6){vec2 e=vP.xz-uTouche.xz;float l=length(e);vP.xz+=e/max(l,.05)*aE.z*.28*smoothstep(uTouche.w,0.,l);}   // l'herbe s'écarte au passage
  vN=tourne(q,aN.xyz);vC=iT.rgb*2.;vAH=iH.rgb*iH.rgb*2.;vAB=iB.rgb*iB.rgb*2.;vUV=vec3(aUV,aE.x*255.);vO=aE.y;gl_Position=uVP*vec4(vP,1.);
  // ombre du soleil prise aux sommets : sur de si petites surfaces, l'oeil ne voit pas la différence
  vec3 s=(uOmM*vec4(vP+uSol*.03,1.)).xyz*.5+.5;ivec2 T=textureSize(uOmB,0),c=ivec2(s.xy*vec2(T));vS=1.;if(s.x>0.&&s.y>0.&&s.x<1.&&s.y<1.)vS=.5*(step(s.z-.0004,texelFetch(uOmB,c,0).r)+step(s.z-.0004,texelFetch(uOmB,clamp(c+ivec2(5,-4),ivec2(0),T-1),0).r));}`;
export const FEUILLE_F = COMMUN + (`
in float vS;in vec3 vP,vN,vC,vAH,vAB;in vec3 vUV;in float vO;uniform sampler2DArray uFeu;uniform sampler2D uBruit;uniform float uCoupe;out vec4 sortie;
void main(){
#ifdef MIROIR
  if(vP.y<uCoupe)discard;
#endif
  vec4 t=texture(uFeu,vUV);vec2 g=fwidth(vUV.xy)*float(textureSize(uFeu,0).x);float a=t.a*(1.+max(0.,log2(max(g.x,g.y)))*.22);
#ifdef LISSE
  a=clamp((a-.5)/max(fwidth(a),.02)+.5,0.,1.);if(a<.02)discard;
#else
  if(a<.5)discard;a=1.;
#endif
  vec3 D=vP-uCam;float d=length(D);vec3 V=D/d,N=normalize(vN);if(!gl_FrontFacing&&dot(N,V)>.0)N=normalize(N-1.6*V*dot(N,V));
  vec3 alb=t.rgb*vC;float so=vS,nl=dot(N,uSol);
  vec3 am=mix(vAB,vAH,clamp(N.y*.5+.55,0.,1.))*vO*uFond;am=ombreClaire(am);vec3 S=uSolC*so*mix(.55,1.,vO);
  float av=pow(max(dot(V,uSol),0.),3.);vec3 tr=alb*vec3(1.15,1.12,.45);                      // à contre-jour, la feuille s'allume
  float vr=texture(uBruit,vP.xz*.09+vP.y*.07).g;alb*=.62+.62*vr;tr*=.62+.62*vr;
  vec3 r=alb*(am+S*max(nl*.85+.15,0.)*.72)+tr*(S*(.13*max(-nl*.7+.4,0.)+.46*av)+am*.12);
  vec3 H=normalize(uSol-V);r+=S*.05*pow(max(dot(N,H),0.),22.)*vO;
  sortie=vec4(plie(brume(r,V,d)),a);}`);
// ───────── personnages : peau, tissu, cheveux ; même format que Dernier Refuge ─────────
export const CORPS_V = COMMUN + `
layout(location=0)in vec4 aP;layout(location=1)in vec4 aN;layout(location=2)in vec4 aT;layout(location=3)in vec2 aUV;layout(location=4)in uvec4 aJ;layout(location=5)in vec4 aW;
uniform mat4 uVP;uniform vec3 uMin,uEtend;uniform vec4 uOs[72];uniform vec4 uPose;out vec3 vP,vN,vR;out vec4 vT;out vec2 vUV;flat out int vMa;
void main(){vMa=int(aP.w*5.+.5);vec3 p=uMin+aP.xyz*uEtend;vR=p;vec4 a=vec4(0),b=a,c=a;for(int i=0;i<4;i++){int j=int(aJ[i])*3;float w=aW[i];a+=uOs[j]*w;b+=uOs[j+1]*w;c+=uOs[j+2]*w;}
  vec4 h=vec4(p,1.);vec3 q=vec3(dot(a,h),dot(b,h),dot(c,h)),n=vec3(dot(a.xyz,aN.xyz),dot(b.xyz,aN.xyz),dot(c.xyz,aN.xyz)),t=vec3(dot(a.xyz,aT.xyz),dot(b.xyz,aT.xyz),dot(c.xyz,aT.xyz));
  float s=sin(uPose.w),k=cos(uPose.w);mat3 R=mat3(k,0,-s,0,1,0,s,0,k);vP=R*q+uPose.xyz;vN=R*n;vT=vec4(R*t,aT.w);vUV=aUV;gl_Position=uVP*vec4(vP,1.);}`;
export const CORPS_F = COMMUN + OMBRES + `
in vec3 vP,vN,vR;in vec4 vT;in vec2 vUV;flat in int vMa;uniform sampler2D uT,uN,uBruit;uniform samplerCube uEnv;uniform vec3 uCube[6];uniform float uEnvM;out vec4 sortie;
void main(){vec4 t=texture(uT,vUV);bool pe=vMa==0,ch=vMa==3;if(t.a<(ch?.38:.45))discard;vec3 alb=t.rgb,nr=texture(uN,vUV).rgb;float ro=nr.z;
  vec3 Ng=normalize(vN),T=normalize(vT.xyz-Ng*dot(Ng,vT.xyz)),D=vP-uCam;float d=length(D);vec3 V=D/d;vec2 n2=nr.xy*2.-1.;vec3 N=normalize(T*n2.x+cross(Ng,T)*sign(vT.w)*n2.y+Ng*sqrt(max(.05,1.-dot(n2,n2))));
  vec3 q=N*N,am=(N.x>0.?uCube[0]:uCube[1])*q.x+(N.y>0.?uCube[2]:uCube[3])*q.y+(N.z>0.?uCube[4]:uCube[5])*q.z;am=ombreClaire(am*uFond);
  float nl=dot(N,uSol),n0=max(nl,0.),w=max((nl+.28)/1.28,0.),gs=smoothstep(-.12,.22,dot(Ng,uSol)),so=ombre(vP,Ng,gl_FragCoord.xy);
  vec3 df=pe?vec3(w*w,mix(n0,w*w,.42),mix(n0,w*w,.22)):vec3(n0);vec3 S=uSolC*so,r=alb*(am+S*df*(pe?mix(gs,1.,.35):gs));
  float nv=max(dot(N,-V),.02),oc=clamp(lum(am)/lum(uCielM)*1.2,.05,1.);vec3 F0=vec3(pe?.028:.035);
  if(ch){vec3 Th=normalize(vec3(0.,1.,0.)-N*N.y),H=normalize(uSol-V);float th=dot(Th,H),sp=pow(max(0.,1.-th*th),30.);r+=S*gs*(.3+alb*4.)*.10*sp;}
  else{float te=vMa==1?.45:1.;r+=textureLod(uEnv,reflect(V,N),max(ro,.25)*uEnvM).rgb*oc*refletAmb(F0,ro,nv)*te;if(n0>0.)r+=min(eclat(N,V,uSol,max(ro,.22),F0),6.)*S*n0*gs*te;}
  sortie=vec4(plie(brume(r,V,d)),1.);}`;
// ───────── ombres seules ─────────
export const NOIR_F = `void main(){}`;
// l'intérieur des pierres : si une fente laisse voir au travers, on y trouve de l'ombre et jamais le ciel
export const DEDANS_F = COMMUN + `in vec3 vP;flat in ivec2 vL;uniform int uMince;out vec4 sortie;void main(){if(vL.x==uMince)discard;vec3 D=vP-uCam;float d=length(D);sortie=vec4(plie(brume(vec3(.0075,.0062,.005),D/d,d)),1.);}`;
export const NOIRF_F = `in vec3 vUV;uniform sampler2DArray uFeu;void main(){if(texture(uFeu,vUV).a<.45)discard;}`;
export const NOIRC_F = `in vec2 vUV;uniform sampler2D uT;void main(){if(texture(uT,vUV).a<.45)discard;}`;
export const HAUT1_F = `uniform sampler2D uT;out vec4 sortie;void main(){ivec2 p=ivec2(gl_FragCoord.xy)*PAR;vec2 m=vec2(9.,0.);for(int j=0;j<PAR;j++)for(int i=0;i<PAR;i++){float z=texelFetch(uT,p+ivec2(i,j),0).r;m=vec2(min(m.x,z),max(m.y,z));}sortie=vec4(m,0.,1.);}`;
export const HAUT2_F = `uniform sampler2D uT;out vec4 sortie;void main(){ivec2 p=ivec2(gl_FragCoord.xy),T=textureSize(uT,0)-1;vec2 m=vec2(9.,0.);for(int j=-RAY;j<=RAY;j++)for(int i=-RAY;i<=RAY;i++){vec2 z=texelFetch(uT,clamp(p+ivec2(i,j),ivec2(0),T),0).rg;m=vec2(min(m.x,z.x),max(m.y,z.y));}sortie=vec4(m,0.,1.);}`;
// ───────── ciel photographié et soleil ─────────
export const CIEL_V = `uniform mat4 uInv;out vec3 vD;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vec4 a=uInv*vec4(p,1.,1.),b=uInv*vec4(p,-1.,1.);vD=a.xyz/a.w-b.xyz/b.w;gl_Position=vec4(p,.99999,1.);}`;
export const CIEL_F = COMMUN + `in vec3 vD;uniform sampler2D uCiel;uniform float uCielK;uniform vec3 uCielT;out vec4 sortie;
void main(){vec3 V=normalize(vD);float az=atan(-V.z,V.x)/6.2831853+.5,y=max(V.y,0.);vec3 c=textureLod(uCiel,vec2(az,1.-(asin(y)/1.5707963*(511./512.)+.5/512.)),0.).rgb;c=c*c*uCielK*uCielT;
  float s=max(dot(V,uSol),0.);c+=uSolC*(smoothstep(.99985,.99996,s)*60.+pow(s,1800.)*1.6+pow(s,120.)*.10);
  float f=exp(-y*7.);c=mix(c,teinteBrume(V),f*uBrume.w*.75);if(V.y<0.)c=mix(c,vec3(.05,.06,.03),smoothstep(0.,-.2,V.y));sortie=vec4(plie(min(c,vec3(60.))),1.);}`;
// ───────── eau : reflet vrai (décor redessiné à l'envers), fond visible, rides ─────────
export const EAU_V = `layout(location=0)in vec3 aP;uniform mat4 uVP;out vec3 vP;out vec4 vS;void main(){vP=aP;gl_Position=vS=uVP*vec4(aP,1.);}`;
export const EAU_F = COMMUN + OMBRES + `in vec3 vP;in vec4 vS;uniform sampler2D uRef,uBruit;uniform samplerCube uEnv;uniform vec4 uGoutte[8];uniform int uNG;uniform vec3 uEauC;uniform float uRefOn;out vec4 sortie;
vec2 ride(vec2 p){float e=.012;vec2 a=p*.31+uTemps*vec2(.011,.017),b=p*.83-uTemps*vec2(.021,.012);float h0=texture(uBruit,a).g+.5*texture(uBruit,b).r,hx=texture(uBruit,a+vec2(e,0.)).g+.5*texture(uBruit,b+vec2(e,0.)).r,hy=texture(uBruit,a+vec2(0.,e)).g+.5*texture(uBruit,b+vec2(0.,e)).r;return vec2(h0-hx,h0-hy);}
void main(){vec3 D=vP-uCam;float d=length(D);vec3 V=D/d;vec2 n=ride(vP.xz)*.42*(1./(1.+d*.05));
  for(int i=0;i<uNG;i++){vec2 e=vP.xz-uGoutte[i].xy;float r=length(e);n+=e/max(r,.02)*(sin(r*46.-uTemps*13.+float(i)*2.)*exp(-r*2.6)*.10+sin(r*21.-uTemps*7.)*exp(-r*1.3)*.035)*uGoutte[i].z;}
  vec3 N=normalize(vec3(n.x,1.,n.y));float nv=max(dot(N,-V),0.),F=.02+.98*pow(1.-nv,5.);vec2 u=vS.xy/vS.w*.5+.5;
  vec3 R=reflect(V,N);R.y=abs(R.y);vec3 rf=uRefOn>.5?texture(uRef,u+n*.55).rgb:textureLod(uEnv,R,1.).rgb*.6;
  float so=ombre(vP,vec3(0.,1.,0.),gl_FragCoord.xy);vec3 g=min(eclat(N,V,uSol,.06,vec3(.02))*uSolC*so*uSol.y,vec3(40.));
  float ab=1.-exp(-2.5/max(-V.y,.12));vec3 c=rf*F+g+(uEauC*(uCielM+uSolC*so*.35))*ab*(1.-F);sortie=vec4(plie(c),F+(1.-F)*ab);}`;
// ───────── filets d'eau : [départ xyz, hauteur de chute] et [élan x, élan z, largeur] ─────────
export const FILET_V = `uniform mat4 uVP;uniform vec4 uFil[16];uniform vec3 uCam;uniform float uTemps;out vec2 vUV;out vec3 vP;flat out float vG;void main(){vec4 a=uFil[gl_InstanceID*2],b=uFil[gl_InstanceID*2+1];float t=float(gl_VertexID>>1)/9.,c=float(gl_VertexID&1)*2.-1.,k=t*sqrt(2.*a.w/9.81),g=float(gl_InstanceID);vec3 p=a.xyz+vec3(b.x*k,-4.905*k*k,b.y*k);p.xz+=vec2(sin(uTemps*9.+t*14.+g),cos(uTemps*7.+t*11.+g*2.))*.004*t;vec3 v=normalize(vec3(b.x,-9.81*k-.05,b.y)),d=normalize(cross(v,p-uCam));p+=d*c*b.z*(1.-.35*t+.25*t*t);vUV=vec2(c,t*a.w);vP=p;vG=g;gl_Position=uVP*vec4(p,1.);}`;
export const FILET_F = COMMUN + OMBRES + `in vec2 vUV;in vec3 vP;flat in float vG;uniform sampler2D uBruit;uniform samplerCube uEnv;out vec4 sortie;void main(){float b=texture(uBruit,vec2(vUV.x*.05+vG*.31,vUV.y*.55-uTemps*1.15)).a,e=1.-vUV.x*vUV.x,s=ombre(vP,uSol,gl_FragCoord.xy);vec3 V=normalize(vP-uCam);float a=smoothstep(.12,.75,e*(.55+.9*b));vec3 c=textureLod(uEnv,reflect(V,normalize(vec3(vUV.x,.3,1.))),1.5).rgb*.5+uCielM*.12+uSolC*s*(.10+.9*pow(b,3.)*pow(e,2.)+.35*pow(max(dot(V,uSol),0.),6.));sortie=vec4(plie(c)*a*.62,a*.42);}`;
// ───────── poussières dans l'air : elles ne brillent qu'au soleil ─────────
export const POUSSIERE_V = COMMUN + `uniform mat4 uVP,uOmM;uniform sampler2D uOmB;uniform vec3 uDr,uHa;out vec2 vUV;out float vA;
vec3 h3(float n){return fract(sin(vec3(n*12.9898,n*78.233,n*39.425))*43758.5453);}
void main(){float i=float(gl_InstanceID);vec3 r=h3(i+1.),B=vec3(13.,6.,13.),p=r*B+vec3(sin(uTemps*.21+i),uTemps*.02*(r.x-.6)*4.+.3*sin(uTemps*.13+i*2.),cos(uTemps*.17+i*1.7))*.5+vec3(uTemps*.06,0.,uTemps*.03);p=mod(p-uCam,B)-B*.5+uCam;
  vec3 s=(uOmM*vec4(p,1.)).xyz*.5+.5;ivec2 T=textureSize(uOmB,0);float z=texelFetch(uOmB,clamp(ivec2(s.xy*vec2(T)),ivec2(0),T-1),0).r,l=distance(p,uCam);vA=step(s.z,z+.0005)*smoothstep(6.4,3.5,l)*smoothstep(.25,.8,l)*(.4+.6*r.z)*(.6+.4*sin(uTemps*2.+i));
  vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vUV=q;p+=(uDr*q.x+uHa*q.y)*(.0035+.004*r.y);gl_Position=vA>.01?uVP*vec4(p,1.):vec4(2.,2.,2.,1.);}`;
export const POUSSIERE_F = COMMUN + `in vec2 vUV;in float vA;out vec4 sortie;void main(){float a=exp(-dot(vUV,vUV)*3.)*vA;sortie=vec4(uSolC*a*.30,0.);}`;
// ───────── feuilles mortes qui tombent en tournoyant (uChute : centre xz, hauteur, étendue) ─────────
export const CHUTE_V = COMMUN + `uniform mat4 uVP,uOmM;uniform highp sampler2D uOmB;uniform vec4 uChute;out vec2 vUV;out vec3 vP,vN;out float vS;flat out vec3 vC;
vec3 h3(float n){return fract(sin(vec3(n*12.9898,n*78.233,n*39.425))*43758.5453);}
void main(){float i=float(gl_InstanceID);vec3 r=h3(i+3.),r2=h3(i+57.);float T=uChute.z/(.55+.35*r.y),c=uTemps/T+r.z*9.,k=fract(c),n=floor(c);vec3 g=h3(i+n*7.+13.);float t=k*T;
  vec3 p=vec3(uChute.x+(g.x-.5)*2.*uChute.w,uChute.z*(1.-k),uChute.y+(g.z-.5)*2.*uChute.w)+vec3(sin(t*1.7+r.x*6.)*.45+t*.10,0.,cos(t*1.3+r.y*6.)*.45);
  float a=t*(1.6+r2.x*2.)+r2.y*6.,b=sin(t*2.1+r2.z*6.)*1.1;vec3 u=vec3(cos(a),0.,sin(a)),v=vec3(-sin(a)*cos(b),sin(b),cos(a)*cos(b));vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);vUV=q;p+=(u*(q.x-.5)+v*(q.y-.5))*(.055+.035*r2.x)*smoothstep(0.,.04,k)*smoothstep(1.,.985,k);vP=p;vN=cross(v,u);vC=mix(vec3(.55,.34,.10),vec3(.42,.46,.12),r2.y);
  vec3 s=(uOmM*vec4(p,1.)).xyz*.5+.5;ivec2 Z=textureSize(uOmB,0);vS=step(s.z-.0004,texelFetch(uOmB,clamp(ivec2(s.xy*vec2(Z)),ivec2(0),Z-1),0).r);gl_Position=uVP*vec4(p,1.);}`;
export const CHUTE_F = COMMUN + `in vec2 vUV;in vec3 vP,vN;in float vS;flat in vec3 vC;uniform sampler2DArray uFeu;out vec4 sortie;void main(){vec4 t=texture(uFeu,vec3(vUV,2.));if(t.a<.45)discard;vec3 D=vP-uCam;float d=length(D);float nl=abs(dot(normalize(vN),uSol));vec3 a=vC*(.35+1.4*lum(t.rgb));sortie=vec4(plie(brume(a*(uCielM*.40*uFond+uSolC*vS*(.25+.75*nl)),D/d,d)),1.);}`;
// ───────── traitement de l'image ─────────
export const PLEIN_V = `out vec2 vUV;void main(){vUV=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);gl_Position=vec4(vUV*2.-1.,0.,1.);}`;
// rayons de soleil : lumière diffusée par l'air entre l'oeil et le décor, coupée par les ombres
export const RAYONS_F = COMMUN + `in vec2 vUV;uniform sampler2D uProf,uOmB,uBruit;uniform mat4 uInv,uOmM;uniform vec4 uProj,uAir;out vec4 sortie;
void main(){float z=texture(uProf,vUV).r;vec4 a=uInv*vec4(vUV*2.-1.,1.,1.),b=uInv*vec4(vUV*2.-1.,-1.,1.);vec3 V=normalize(a.xyz/a.w-b.xyz/b.w);vec4 q=uInv*vec4(vUV*2.-1.,z*2.-1.,1.);float D=min(distance(q.xyz/q.w,uCam),uAir.y),p=D/float(PAS),t=p*grain(gl_FragCoord.xy),s=0.;ivec2 T=textureSize(uOmB,0);
  for(int i=0;i<PAS;i++){vec3 P=uCam+V*t;vec3 o=(uOmM*vec4(P,1.)).xyz*.5+.5;float l=1.;if(o.x>0.&&o.y>0.&&o.x<1.&&o.y<1.)l=step(o.z,texelFetch(uOmB,ivec2(o.xy*vec2(T)),0).r+.0004);float n=textureLod(uBruit,P.xz*.045+vec2(P.y*.05,uTemps*.006),0.).g;s+=l*exp(-uAir.z*max(P.y,0.))*(.55+.9*n);t+=p;}
  float g=uAir.w,c=dot(V,uSol),ph=(1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.25;sortie=vec4(uSolC*uAir.x*s*p*ph,-uProj.x/(z*2.-1.+uProj.y));}`;
export const LISSER_F = `in vec2 vUV;uniform sampler2D uT;uniform vec2 uPas;out vec4 sortie;void main(){vec4 c=texture(uT,vUV);float w=1.;vec3 s=c.rgb;for(int i=1;i<=3;i++)for(int j=-1;j<=1;j+=2){vec4 t=texture(uT,vUV+uPas*float(i*j));float k=exp(-abs(t.a-c.a)/(.04+.03*c.a))*(1.-float(i)*.2);s+=t.rgb*k;w+=k;}sortie=vec4(s/w,c.a);}`;
export const REDUIT_F = `in vec2 vUV;uniform float uPli;vec3 dep(vec3 c){return min(c/max(1.-uPli*max(c.r,max(c.g,c.b)),.02),vec3(24.));}uniform sampler2D uT;uniform vec2 uPx;out vec4 sortie;void main(){vec3 a=texture(uT,vUV+uPx*vec2(-1.,-1.)).rgb,b=texture(uT,vUV+uPx*vec2(1.,-1.)).rgb,c=texture(uT,vUV+uPx*vec2(-1.,1.)).rgb,d=texture(uT,vUV+uPx).rgb,e=texture(uT,vUV).rgb;
#ifdef PREMIER
  a=dep(a);b=dep(b);c=dep(c);d=dep(d);e=dep(e);float wa=1./(1.+max(a.r,max(a.g,a.b))),wb=1./(1.+max(b.r,max(b.g,b.b))),wc=1./(1.+max(c.r,max(c.g,c.b))),wd=1./(1.+max(d.r,max(d.g,d.b))),we=1./(1.+max(e.r,max(e.g,e.b)));sortie=vec4((a*wa+b*wb+c*wc+d*wd+e*we)/(wa+wb+wc+wd+we),1.);
#else
  sortie=vec4(e*.5+(a+b+c+d)*.125,1.);
#endif
}`;
export const MONTE_F = `in vec2 vUV;uniform sampler2D uT;uniform vec2 uPx;uniform float uK;out vec4 sortie;void main(){vec3 s=(texture(uT,vUV+uPx*vec2(-1.,-1.)).rgb+texture(uT,vUV+uPx*vec2(1.,-1.)).rgb+texture(uT,vUV+uPx*vec2(-1.,1.)).rgb+texture(uT,vUV+uPx).rgb)*.0625*1.+(texture(uT,vUV+vec2(uPx.x,0.)).rgb+texture(uT,vUV-vec2(uPx.x,0.)).rgb+texture(uT,vUV+vec2(0.,uPx.y)).rgb+texture(uT,vUV-vec2(0.,uPx.y)).rgb)*.125+texture(uT,vUV).rgb*.25;sortie=vec4(s*uK,1.);}`;
// l'oeil s'habitue à la lumière du lieu
export const OEIL_F = `uniform sampler2D uT,uAv;uniform float uDt;uniform vec4 uOeil;out vec4 sortie;void main(){float s=0.,w=0.;for(int j=0;j<6;j++)for(int i=0;i<10;i++){vec2 u=(vec2(i,j)+.5)/vec2(10.,6.);vec2 e=u-vec2(.5,.45);float k=exp(-dot(e,e)*3.5);s+=log(max(dot(textureLod(uT,u,0.).rgb,vec3(.2126,.7152,.0722)),.002))*k;w+=k;}float l=exp(s/w),v=clamp(uOeil.x*pow(uOeil.w/max(l,.001),.72)/uOeil.w,uOeil.y,uOeil.z),a=texelFetch(uAv,ivec2(0),0).r;if(!(a>0.&&a<100.)||uDt<0.)a=v;sortie=vec4(a+(v-a)*(1.-exp(-abs(uDt)*(v<a?2.6:1.3))),0.,0.,1.);}`;
// passage à l'écran façon pellicule (AgX) : les hautes lumières pâlissent au lieu de brûler. À part, pour les petites images (rétroviseur, carte).
export const PELLICULE = `uniform vec4 uTon;uniform vec3 uTeinteO,uTeinteC;
vec3 agx(vec3 v){const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);v=A*max(v,vec3(1e-6));v=clamp(log2(v),-12.47393,4.026069);v=(v+12.47393)/16.5;vec3 x=v*v,y=x*x;return 15.5*y*x-40.14*y*v+31.96*y-6.868*x*v+.4298*x+.1191*v-.00232;}
vec3 fin(vec3 v){const mat3 I=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);return I*v;}
vec3 ecran(vec3 c){vec3 v=agx(c);float l=dot(v,vec3(.2126,.7152,.0722));v=pow(max(v*mix(uTeinteO,uTeinteC,smoothstep(.15,.75,l)),0.),vec3(uTon.y));l=dot(v,vec3(.2126,.7152,.0722));v=l+(v-l)*uTon.z;return fin(v);}`;
// Options : MAL (vision blessée), VITESSE (flou qui file vers les bords ; avec NETS, deux ronds restent nets), GOUTTES (eau sur la visière), CASQUE (bord sombre d'un casque), BORD (voile de couleur au bord de l'image : givre, danger), SOLEIL (éblouissement : voile chaud, étoile, reflets dans l'objectif ; avec SOLEIL_VU, il s'éteint tout seul quand quelque chose passe devant le soleil), TACHES (sang ou boue sur l'objectif)
export const FINAL_F = PELLICULE + `in vec2 vUV;uniform sampler2D uT,uB,uO;uniform vec2 uPx;uniform float uTemps,uNet,uHalo;uniform vec4 uProj;uniform float uPli;out vec4 sortie;
vec3 lire(vec2 u){vec3 c=texture(uT,u).rgb;return c/max(1.-uPli*max(c.r,max(c.g,c.b)),.016);}
#ifdef RAYONS
uniform sampler2D uV,uProf;
// les rayons sont calculés en petit : on les agrandit sans déborder des contours
vec3 rayons(vec2 u){float z=-uProj.x/(texture(uProf,u).r*2.-1.+uProj.y);ivec2 T=textureSize(uV,0);vec2 p=u*vec2(T)-.5,f=fract(p);ivec2 i=ivec2(floor(p));vec3 s=vec3(0.);float w=0.;for(int k=0;k<4;k++){ivec2 o=ivec2(k&1,k>>1);vec4 t=texelFetch(uV,clamp(i+o,ivec2(0),T-1),0);float a=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y)+.01;a/=.02+abs(t.a-z)/z;s+=t.rgb*a;w+=a;}return s/w;}
#endif
float lu(vec3 c){return dot(c,vec3(.3,.59,.11));}
#ifdef MAL
uniform float uMal;
#endif
#ifdef VITESSE
uniform float uVite;uniform vec2 uVers; // force, point de l'image vers lequel on file
#ifdef NETS
uniform vec3 uNets[2]; // ronds qui restent nets (centre, rayon en hauteurs d'image ; rayon 0 : aucun) : les personnages
float net(){float k=1.;for(int i=0;i<2;i++)if(uNets[i].z>0.)k*=smoothstep(1.,2.4,length((vUV-uNets[i].xy)*vec2(uPx.y/uPx.x,1.))/uNets[i].z);return k;}
#endif
#endif
#ifdef BORD
uniform vec4 uBord;
#endif
#ifdef GOUTTES
uniform float uEau;
// gouttes d'eau sur la visière : chacune agrandit et retourne ce qu'on voit derrière
vec2 goutte(vec2 q,float n){vec2 g=vec2(n,n*uPx.x/uPx.y);vec2 i=floor(q*g),k=fract(q*g)-.5;float a=fract(sin(dot(i+n,vec2(127.1,311.7)))*43758.5),b=fract(a*57.3),s=.10+.30*b;k+=(vec2(a,b)-.5)*.45;float z=length(k*vec2(1.,.8));return a<uEau*1.05?k*(1.-smoothstep(s*.55,s,z))*-1.7/g:vec2(0.);}
#endif
#ifdef CASQUE
uniform float uCasque;
#endif
#ifdef TACHES
uniform sampler2D uTaches;uniform vec2 uTache; // image de bruit qui se répète ; force, tirage
#endif
#ifdef SOLEIL
#if defined(SOLEIL_VU)&&!defined(RAYONS)
uniform sampler2D uProf;
#endif
uniform vec3 uSoleil; // place du soleil dans l'image, force (0 : caché)
vec3 eblouit(){float as=uPx.y/uPx.x,k=uSoleil.z;
#ifdef SOLEIL_VU
  {float v=0.;for(int i=0;i<5;i++){vec2 u=uSoleil.xy+vec2(i==1?.012:i==2?-.012:0.,i==3?.012:i==4?-.012:0.)*vec2(1./as,1.);v+=step(1.,textureLod(uProf,clamp(u,.001,.999),0.).r);}k*=v*.2;if(k<.003)return vec3(0.);}
#endif
  vec2 q=(vUV-uSoleil.xy)*vec2(as,1.);float r=length(q),an=atan(q.y,q.x);vec3 g=vec3(1.,.72,.42)*(.24*exp(-r*3.2)+2.2*exp(-r*r*38.))+vec3(1.,.80,.52)*1.5*pow(abs(cos(an*3.+.5)),46.)*exp(-r*5.)+vec3(1.,.70,.42)*.5*exp(-abs(q.y)*70.)*exp(-abs(q.x)*2.2);
  vec2 ax=vec2(.5)-uSoleil.xy;vec3 h=vec3(0.);for(int i=0;i<5;i++){float t=i==0?.55:i==1?1.25:i==2?1.62:i==3?1.95:2.35,R=i==0?.030:i==1?.055:i==2?.022:i==3?.095:.045,e=length((vUV-uSoleil.xy-ax*t)*vec2(as,1.));h+=(i==1?vec3(.30,.75,.45):i==3?vec3(.35,.45,.95):vec3(.95,.55,.25))*(smoothstep(R,R*.86,e)*.5+smoothstep(R*.13,.0,abs(e-R*.93))*.35);}return (g+h*.10)*k;}
#endif
void main(){vec2 U=vUV;
#ifdef GOUTTES
  if(uEau>.02){U+=goutte(U,9.)+goutte(U+.37,17.);U=clamp(U,.002,.998);}
#endif
  float ex=texelFetch(uO,ivec2(0),0).r*uTon.x;vec2 c0=U-.5;vec3 bl=texture(uB,U).rgb,c=texture(uT,U).rgb;
#ifdef CONTOURS
  // sans points multiples par pixel : on fond les bords en escalier dans leur propre direction
  {vec3 a=texture(uT,U+uPx*vec2(-1.,-1.)).rgb,b=texture(uT,U+uPx*vec2(1.,-1.)).rgb,d=texture(uT,U+uPx*vec2(-1.,1.)).rgb,e=texture(uT,U+uPx).rgb;float la=lu(a),lb=lu(b),ld=lu(d),le=lu(e),l=lu(c),mi=min(l,min(min(la,lb),min(ld,le))),ma=max(l,max(max(la,lb),max(ld,le)));
   if(ma-mi>max(.03,ma*.12)){vec2 g=vec2(-((la+lb)-(ld+le)),(la+ld)-(lb+le));float m=1./(min(abs(g.x),abs(g.y))+max((la+lb+ld+le)*.03125,.008));g=clamp(g*m,-6.,6.)*uPx;vec3 p=.5*(texture(uT,U+g*(1./3.-.5)).rgb+texture(uT,U+g*(2./3.-.5)).rgb),q=p*.5+.25*(texture(uT,U-g*.5).rgb+texture(uT,U+g*.5).rgb);float k=lu(q);c=k<mi||k>ma?p:q;}}
#endif
#ifdef NET
  vec3 n=texture(uT,U+vec2(0.,uPx.y)).rgb,s=texture(uT,U-vec2(0.,uPx.y)).rgb,e=texture(uT,U+vec2(uPx.x,0.)).rgb,o=texture(uT,U-vec2(uPx.x,0.)).rgb,mi=min(min(n,s),min(e,o)),ma=max(max(n,s),max(e,o));c=clamp(c+(c-(n+s+e+o)*.25)*uNet*2.6,min(mi,c)*.92,max(ma,c)*1.05);
#endif
#ifdef VITESSE
  {vec2 dv=U-uVers;float f=uVite*smoothstep(.04,.40,dot(dv,dv));
#ifdef NETS
  f*=net();
#endif
  if(f>.002){float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+fract(uTemps*7.)*61.,vec2(.06711056,.00583715))));vec3 q=c;for(int i=1;i<8;i++)q+=texture(uT,U-dv*f*((float(i)-j)/8.)).rgb;c=q/8.;}}
#endif
  c=c/max(1.-uPli*max(c.r,max(c.g,c.b)),.016);c=mix(c,bl,uHalo);
#ifdef RAYONS
  c+=rayons(U);
#endif
#ifdef SOLEIL
  c=ecran(c*ex+(uSoleil.z>.003?eblouit():vec3(0.)));
#else
  c=ecran(c*ex);
#endif
  c*=1.-dot(c0,c0)*uTon.w;
#ifdef MAL
  {float vi=dot(c0,c0);c=mix(c,vec3(lu(c))*vec3(.75,.10,.07)+vec3(.10,0.,0.),uMal*smoothstep(.06,.42,vi+.10*uMal));}
#endif
#ifdef BORD
  c=mix(c,uBord.rgb,uBord.a*smoothstep(.02,.50,dot(c0,c0)));
#endif
#ifdef TACHES
  if(uTache.x>.01){vec2 a=vUV*vec2(2.1,1.05)+uTache.y*.37;vec4 n=texture(uTaches,a),m=texture(uTaches,a*3.3+.4);float q=n.g*.56+m.r*.40+smoothstep(.06,.42,dot(c0,c0))*.22,k=smoothstep(.735,.775,q-(1.-uTache.x)*.30);c=mix(c,(c*vec3(.50,.045,.035)+vec3(.050,.002,.001))*(1.-.45*smoothstep(.76,.86,q)),k*.86);}
#endif
#ifdef CASQUE
  c*=1.-uCasque*.85*smoothstep(.60,.72,length((vUV-.5)*vec2(1.,.92)));
#endif
  c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy+fract(uTemps*7.)*61.,vec2(.06711056,.00583715))))-.5)*.016;sortie=vec4(c,1.);}`;
export const FUSION_F = `in vec2 vUV;uniform sampler2D uA,uB;uniform int uMode;out vec4 sortie;void main(){vec2 u=vUV;if(uMode==0){sortie=vec4(texture(uA,u).rgb,texture(uB,u).r);}
  else{vec2 q=u*.5;sortie=vec4(textureLod(uA,q,0.).r,textureLod(uA,q+vec2(.5,0.),0.).r,textureLod(uA,q+vec2(0.,.5),0.).r,textureLod(uA,q+vec2(.5,.5),0.).r);}}`;

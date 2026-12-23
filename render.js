/* Pitchmind drawing. A WebGL2 shader paints ground and tar; a 2D canvas on top draws organs, shears and marks. */
(function () {
'use strict';
const { W, H, N, ROCK, BRINE, VENT, LODE } = Sim;

// index = mind id. You are the sheen of oil on water; every other mind gets its own.
const COLORS = ['#000000', '#5fe3cf', '#ff4a64', '#ffc21f', '#b98bff', '#8fd14a', '#ff8a3d', '#f4f1ff', '#ff7ad1'];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D uField, uTerr;
uniform vec2 uCam, uRes; uniform float uScale, uTime, uDepth; uniform vec3 uCol[9];
out vec4 outc;
const ivec2 MAP = ivec2(${W},${H});
const float TH = .34;

float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
vec2 hash2(vec2 p){ return vec2(hash(p), hash(p+17.17)); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return .55*noise(p)+.3*noise(p*2.1+7.)+.15*noise(p*4.3+19.); }

bool off(ivec2 c){ return any(lessThan(c,ivec2(0))) || any(greaterThanEqual(c,MAP)); }
vec4 F(ivec2 c){ return off(c) ? vec4(0) : texelFetch(uField,c,0); }
vec4 R(ivec2 c){ return off(c) ? vec4(1./255.,0,0,0) : texelFetch(uTerr,c,0); }
vec3 wts(float f){ return vec3(.5*(.5-f)*(.5-f), .75-f*f, .5*(.5+f)*(.5+f)); }
float cov(float m){ return smoothstep(0.,.018,m)*(.56+.44*sqrt(min(m*1.5,1.))); }

float tar(vec2 p){
  ivec2 b=ivec2(floor(p)); vec2 f=p-vec2(b)-.5; vec3 wx=wts(f.x), wy=wts(f.y); float d=0.;
  for(int y=0;y<3;y++) for(int x=0;x<3;x++) d += wx[x]*wy[y]*cov(F(b+ivec2(x-1,y-1)).r);
  return d;
}
float surf(vec2 p){ float d=tar(p); return smoothstep(TH-.02,TH+.3,d)*.9 + d*.5; }

vec3 ground(vec2 p){
  ivec2 b=ivec2(floor(p)); vec2 f=p-vec2(b)-.5;
  vec2 q=p+.55*vec2(noise(p*1.1)-.5,noise(p*1.1+31.)-.5);
  ivec2 bq=ivec2(floor(q)); vec2 fq=q-vec2(bq)-.5; vec3 wx=wts(fq.x), wy=wts(fq.y);
  float rock=0., brine=0., hot=0.;
  for(int y=0;y<3;y++) for(int x=0;x<3;x++){
    vec4 c=R(bq+ivec2(x-1,y-1)); float w=wx[x]*wy[y]; int t=int(c.r*255.+.5);
    rock+=w*float(t==1); brine+=w*float(t==2); hot+=w*c.a;
  }
  // salt pan: pale, with polygon cracks
  float n=fbm(p*.16), g=noise(p*9.);
  vec3 col=mix(vec3(.66,.73,.685), vec3(.80,.835,.785), n) + (g-.5)*.025;
  float a=9., bb=9.; vec2 v=p*.62, vi=floor(v);
  for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 o=vi+vec2(x,y); float dd=length(o+.15+.7*hash2(o)-v); if(dd<a){bb=a;a=dd;} else if(dd<bb) bb=dd; }
  col*=1.-.11*(1.-smoothstep(.0,.07,bb-a));
  // brine
  if(brine>.05){
    float e=smoothstep(.40,.47,brine);
    vec3 wcol=mix(vec3(.38,.60,.63),vec3(.27,.47,.53),smoothstep(.45,1.,brine)) + .05*sin(p.x*3.+p.y*1.5+noise(p*1.4+uTime*.25)*7.);
    col=mix(col,vec3(.90,.93,.89),smoothstep(.27,.40,brine)*.75); col=mix(col,wcol,e);
  }
  vec4 me;
  // flora, ore and vents, drawn per cell so they shrink as they are eaten
  for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){
    ivec2 c=b+ivec2(x,y); vec4 t=R(c); vec2 cc=vec2(c);
    if(t.g>.02) for(int k=0;k<3;k++){
      vec2 h=hash2(cc+float(k)*9.7); vec2 o=cc+.12+.76*h-p; o.x+=.03*sin(uTime*.9+h.x*20.);
      float r=(.13+.2*h.y)*(.35+.65*sqrt(t.g)); float l=length(o);
      col=mix(col,col*.72,.6*smoothstep(r*1.25,r*.8,length(o-vec2(-.05,-.08))));
      vec3 fl=mix(vec3(.82,.30,.27),vec3(1.,.60,.48),h.x); fl=mix(fl,vec3(1.,.83,.72),smoothstep(r*.45,0.,length(o+vec2(.04,.05))));
      col=mix(col,fl,smoothstep(r,r-.06,l));
    }
    if(t.b>.01) for(int k=0;k<2;k++){
      vec2 h=hash2(cc+3.3+float(k)*5.1), o=p-(cc+.2+.6*h); float an=(h.x-.5)*1.2; o=mat2(cos(an),-sin(an),sin(an),cos(an))*o;
      float r=(.2+.16*h.y)*(.5+.5*t.b), l=abs(o.x)*1.5+abs(o.y);
      vec3 oc=o.x<0. ? vec3(.33,.50,1.) : vec3(.12,.22,.68); if(o.y<-r*.35) oc+=.2;
      col=mix(col,col*.62,.7*smoothstep(r*1.3,r*.9,abs(o.x-.06)*1.5+abs(o.y-.08)));
      col=mix(col,oc,smoothstep(r,r-.05,l));
    }
    if(int(t.r*255.+.5)==4){ // lode: one big crystal per cell, lit from inside
      vec2 h=hash2(cc+1.7), o=p-cc-.5-(h-.5)*.3; float an=(h.x-.5)*.9; o=mat2(cos(an),-sin(an),sin(an),cos(an))*o;
      float l=abs(o.x)*1.7+abs(o.y), pu=.5+.5*sin(uTime*1.3+h.y*6.);
      col=mix(col,vec3(.16,.20,.42),smoothstep(.95,.35,length(p-cc-.5))*.8);
      vec3 oc=o.x<0. ? vec3(.62,.80,1.) : vec3(.20,.40,.98); if(o.y<-.22) oc=vec3(.92,.97,1.);
      col=mix(col,oc+.12*pu,smoothstep(.66,.60,l));
    }
    if(int(t.r*255.+.5)==3){
      vec2 o=p-cc-.5; float l=length(o), pu=.5+.5*sin(uTime*2.+hash(cc)*6.);
      col=mix(col,vec3(.50,.40,.30),smoothstep(.62,.3,l)*.85);
      col=mix(col,mix(vec3(1.,.55,.10),vec3(1.,.90,.45),pu),smoothstep(.27+.05*pu,.12,l));
    }
  }
  // rock: contour lines, like a survey sheet
  float rk=rock+.28*(fbm(q*.9)-.5);
  if(rk>.32){
    float hgt=rk*1.1+fbm(q*.35)*1.6, ln=abs(fract(hgt*4.5)-.5);
    vec3 rc=mix(vec3(.37,.33,.41),vec3(.55,.49,.56),fbm(q*.35)*1.1);
    float lw=fwidth(hgt*4.5); rc=mix(rc*.72,rc,smoothstep(.02,.02+lw*1.4+.03,ln));
    col*=1.-.28*smoothstep(.32,.45,rk);
    col=mix(col,rc,smoothstep(.45,.485,rk)); col+=.10*smoothstep(.05,.0,abs(rk-.51));
  }
  if(hot>.02){ float k=smoothstep(.12,.45,hot+.25*(noise(p*3.)-.5)); col=mix(col,mix(vec3(.24,.05,.05),vec3(1.,.55,.12),smoothstep(.25,.9,hot+.3*noise(p*4.+uTime))),k); }
  vec2 om=max(-p,p-vec2(MAP)); float out_=max(om.x,om.y); if(out_>0.) col=mix(col*.42,vec3(.09,.08,.11),smoothstep(0.,7.,out_)); // past the edge of the map
  return col;
}

vec3 sky(vec3 r){ // what the tar reflects: a pale sky with a long bright cloud bank
  float t=r.y*.5+.5; vec3 c=mix(vec3(.05,.05,.08),vec3(.45,.54,.56),smoothstep(.45,1.,t));
  c+=vec3(.95,.97,.9)*smoothstep(.05,.0,abs(r.y-.44-.12*r.x))*.7; return c;
}

void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); vec2 p=uCam+(px-.5*uRes)/uScale;
  vec2 q=p+.30*vec2(noise(p*1.5+uTime*.10)-.5,noise(p*1.5+40.-uTime*.09)-.5);
  // which mind owns this pixel
  ivec2 b=ivec2(floor(q)); vec2 f=q-vec2(b)-.5; vec3 wx=wts(f.x), wy=wts(f.y);
  float by[9]; for(int i=0;i<9;i++) by[i]=0.; float d=0., drift=0., depth=0.;
  for(int y=0;y<3;y++) for(int x=0;x<3;x++){
    vec4 c=F(b+ivec2(x-1,y-1)); float w=wx[x]*wy[y], v=w*cov(c.r); int o=int(c.g*255.+.5);
    if(o>0&&o<9) by[o]+=v; d+=v; drift+=w*c.b; depth+=w*c.r;
  }
  int own=0; float hi=0., lo=0.; for(int i=1;i<9;i++){ if(by[i]>hi){lo=hi;hi=by[i];own=i;} else if(by[i]>lo) lo=by[i]; }
  float edge=smoothstep(TH-.015,TH+.015,d);
  // depth in mass units; bands sit at 2, 4, 6, 8 and 10
  float mm=depth*14., fw=fwidth(mm)+1e-4, band=floor(mm*.5), near2=abs(mm-2.*floor(mm*.5+.5));
  float iso=(1.-smoothstep(fw*.6,fw*1.7,near2))*step(1.,mm)*(1.-smoothstep(.25,.9,fw));
  float thin=1.-smoothstep(.5,2.6,mm);
  vec3 col=vec3(0);
  if(edge<1.||thin>0.){
    col=ground(p);
    float sh=tar(q+vec2(-.28,-.42)); col*=1.-.42*smoothstep(TH-.1,TH+.25,sh);
  }
  if(edge>0.){
    float e=.22, s0=surf(q);
    vec2 gr=vec2(surf(q+vec2(e,0))-s0,surf(q+vec2(0,e))-s0)/e;
    vec2 fl=q*.55+vec2(uTime*.05,-uTime*.035);
    float n0=fbm(fl), nx=fbm(fl+vec2(.12,0)), ny=fbm(fl+vec2(0,.12));
    gr+=vec2(nx-n0,ny-n0)*3.2;
    vec3 n=normalize(vec3(-gr*1.25,1.)), r=reflect(vec3(0,0,-1),n);
    vec3 oc=uCol[own]; float fr=.10+.90*pow(1.-n.z,1.6);
    vec3 film=.5+.5*cos(6.283*(n0*1.7+s0*.7+uTime*.015+vec3(0.,.33,.67)));
    vec3 sheen=own==1 ? mix(oc,film,.42) : mix(oc,film,.10);
    vec3 tc=vec3(.030,.026,.042)+oc*(own==1?.030:.085);
    tc+=sky(r)*(.22+fr*.75)*mix(vec3(1.),sheen,.55);
    tc+=sheen*fr*.42;
    tc+=vec3(1.,.99,.95)*pow(max(dot(n,normalize(vec3(-.45,-.62,.72))),0.),90.)*.95;
    tc*=.82+.5*min(depth*1.6,.6);
    // shallow tar is a brown film you can see the ground through; every band deeper is ringed and darker
    tc=mix(tc,col*vec3(.40,.30,.24)+tc*.35,thin*.72);
    tc*=1.08-.07*min(band,5.); tc=mix(tc,oc,iso*(.30+.09*min(band,5.)));
    if(uDepth>0.){ float k=clamp(band/5.,0.,1.); vec3 dv=mix(mix(oc,vec3(1.,.98,.93),.62),mix(oc*.42,vec3(.05,.03,.09),.45),pow(k,.8)); dv=mix(dv,vec3(1.),iso*.55); tc=mix(tc,dv+(tc-.1)*.10,uDepth*.94); }
    float rim=smoothstep(TH+.10,TH+.02,d); tc=mix(tc,oc,rim*.75);
    if(lo>.02){ float se=smoothstep(.16,.0,(hi-lo)/max(d,.01)); tc=mix(tc,vec3(1.,.93,.80),se*(.65+.35*sin(uTime*9.+n0*20.))); }
    if(drift>.01){ float gy=dot(tc,vec3(.33)); float st=smoothstep(.35,.65,fract((p.x+p.y)*.7-uTime*.5));
      tc=mix(tc,vec3(gy)*.9+vec3(.16,.13,.15)*st+vec3(.20,.03,.05)*(.5+.5*sin(uTime*5.)),min(1.,drift*1.6)); }
    col=mix(col,tc,edge);
  }
  outc=vec4(col,1.);
}`;

class View {
  constructor(base, over) {
    this.base = base; this.over = over; this.c = over.getContext('2d');
    this.cam = { x: W / 2, y: H / 2, z: 12 }; this.q = 1; this.slow = 0;
    this.rm = new Float32Array(N); this.ro = new Uint8Array(N);
    this.fieldPx = new Uint8Array(N * 4); this.terrPx = new Uint8Array(N * 4);
    const gl = /[?&]flat\b/.test(location.search) ? null : base.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (gl) try { this.initGL(gl); } catch (e) { console.warn('Drawing flat instead:', e.message); this.base = null; }
    if (!this.gl) { if (!gl) this.flat = base.getContext('2d'); else { const c = document.createElement('canvas'); c.id = base.id; base.replaceWith(c); this.flat = c.getContext('2d'); this.base = c; } }
    this.resize();
  }
  initGL(gl) {
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    const P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P) || 'link');
    gl.useProgram(P);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(P, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.tex = [0, 1].map(n => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; });
    const u = {};
    for (const n of ['uField', 'uTerr', 'uCam', 'uRes', 'uScale', 'uTime', 'uDepth', 'uCol']) u[n] = gl.getUniformLocation(P, n);
    this.u = u; gl.uniform1i(u.uField, 0); gl.uniform1i(u.uTerr, 1); gl.uniform3fv(u.uCol, COLORS.flatMap(rgb)); this.gl = gl;
  }
  resize() {
    const w = this.over.clientWidth || innerWidth, h = this.over.clientHeight || innerHeight;
    this.w = w; this.h = h; this.dpr = Math.min(2, devicePixelRatio || 1);
    this.over.width = w * this.dpr; this.over.height = h * this.dpr;
    this.gs = Math.min(this.dpr, Math.sqrt(2.4e6 / (w * h || 1))) * this.q;
    this.base.width = Math.max(1, w * this.gs | 0); this.base.height = Math.max(1, h * this.gs | 0);
  }
  minZoom() { return Math.max(4, Math.min(this.w / W, this.h / H)); }
  // pad = pixels covered by panels on each side; the map's edge can be scrolled clear of them
  clamp() {
    const c = this.cam, d = this.pad || { l: 0, r: 0, t: 0, b: 0 }; c.z = Math.min(46, Math.max(this.minZoom(), c.z));
    const fit = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
    c.x = fit(c.x, (this.w / 2 - d.l) / c.z, W - (this.w / 2 - d.r) / c.z); c.y = fit(c.y, (this.h / 2 - d.t) / c.z, H - (this.h / 2 - d.b) / c.z);
  }
  toMap(px, py) { return { x: this.cam.x + (px - this.w / 2) / this.cam.z, y: this.cam.y + (py - this.h / 2) / this.cam.z }; }
  toPx(x, y) { return { x: (x - this.cam.x) * this.cam.z + this.w / 2, y: (y - this.cam.y) * this.cam.z + this.h / 2 }; }
  zoomAt(px, py, k) { const a = this.toMap(px, py); this.cam.z *= k; this.clamp(); const b = this.toMap(px, py); this.cam.x += a.x - b.x; this.cam.y += a.y - b.y; this.clamp(); }

  draw(S, ui, now, ms) {
    // drop the shader's resolution on slow machines rather than the frame rate
    if (this.gl && ms && ms < 250 && !document.hidden) { this.slow = this.slow * 0.95 + Math.min(ms, 200) * 0.05; if (this.slow > 38 && this.q > 0.5 && now - (this.qT || 0) > 1500) { this.q *= 0.8; this.qT = now; this.resize(); } }
    const { rm, ro, fieldPx: f, terrPx: t } = this, k = 1 - Math.pow(0.86, (ms || 16) / 16);
    for (let i = 0; i < N; i++) {
      if (S.o[i]) ro[i] = S.o[i];
      rm[i] += (S.m[i] - rm[i]) * k; if (rm[i] < 0.01) rm[i] = 0;
      const p = i * 4; f[p] = Math.min(255, rm[i] / 14 * 255 + (rm[i] > 0.1 ? 1 : 0)); f[p + 1] = ro[i]; f[p + 2] = S.d[i] > 0 ? 255 : 0;
      t[p] = S.ter[i]; t[p + 1] = Math.min(255, S.org[i] / 12 * 255); t[p + 2] = Math.min(255, S.ore[i] / Sim.T.ORE * 255); t[p + 3] = Math.min(255, Math.max(0, S.hot[i]) * 110);
    }
    if (this.gl) {
      const gl = this.gl, u = this.u;
      gl.viewport(0, 0, this.base.width, this.base.height);
      [f, t].forEach((d, n) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, this.tex[n]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); });
      gl.uniform2f(u.uCam, this.cam.x, this.cam.y); gl.uniform2f(u.uRes, this.base.width, this.base.height);
      gl.uniform1f(u.uScale, this.cam.z * this.base.width / this.w); gl.uniform1f(u.uTime, now / 1000 % 3600);
      this.dv = (this.dv || 0) + ((ui.depth ? 1 : 0) - (this.dv || 0)) * k; gl.uniform1f(u.uDepth, this.dv < 0.01 ? 0 : this.dv);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else this.drawFlat(S, ui.depth);
    this.drawOver(S, ui, now / 1000);
  }

  drawFlat(S, depth) { // for browsers without WebGL2
    const c = this.flat, s = this.base.width / this.w, z = this.cam.z * s;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#b9c7bd'; c.fillRect(0, 0, this.base.width, this.base.height);
    c.setTransform(z, 0, 0, z, this.base.width / 2 - this.cam.x * z, this.base.height / 2 - this.cam.y * z);
    const dot = (i, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(i % W + 0.5, (i / W | 0) + 0.5, r, 0, 7); c.fill(); };
    for (let i = 0; i < N; i++) {
      if (S.ter[i] === ROCK || S.ter[i] === BRINE) { c.fillStyle = S.ter[i] === ROCK ? '#6d6272' : '#5d989d'; c.fillRect(i % W - 0.02, (i / W | 0) - 0.02, 1.04, 1.04); }
      if (S.hot[i] > 0) dot(i, 0.6, '#ff7a1f');
      if (S.org[i] > 0.2) dot(i, 0.2 + S.org[i] * 0.02, '#ee7a66'); if (S.ore[i] > 0.2) dot(i, 0.36, '#3a62e0'); if (S.ter[i] === LODE) dot(i, 0.5, '#9cc4ff'); if (S.ter[i] === VENT) dot(i, 0.36, '#ffb52e');
    }
    for (let i = 0; i < N; i++) if (this.rm[i] > 0.1) dot(i, 0.78, COLORS[this.ro[i]]);
    for (let i = 0; i < N; i++) if (this.rm[i] > 0.1) dot(i, 0.66, S.d[i] > 0 ? '#4b454f' : ['#5a4a42', '#3a302f', '#241e24', '#17131c', '#0c0a11', '#050408'][depth ? 5 - Math.min(5, this.rm[i] / 2 | 0) : Math.min(5, this.rm[i] / 2 | 0)]);
  }

  drawOver(S, ui, t) {
    const c = this.c, z = this.cam.z;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.w, this.h);
    c.lineCap = c.lineJoin = 'round';
    const P = (x, y) => this.toPx(x, y), seen = (p, m = 60) => p.x > -m && p.y > -m && p.x < this.w + m && p.y < this.h + m;

    // glints of ore and heat still under the tar
    const a = this.toMap(0, 0), b = this.toMap(this.w, this.h);
    for (let y = Math.max(0, a.y | 0); y <= Math.min(H - 1, b.y | 0); y++) for (let x = Math.max(0, a.x | 0); x <= Math.min(W - 1, b.x | 0); x++) {
      const i = y * W + x; if (!S.o[i] || !(S.ore[i] > 0.5 || S.ter[i] >= VENT || S.org[i] > 0.8)) continue;
      const p = P(x + 0.5, y + 0.5); c.globalAlpha = 0.5 + 0.35 * Math.sin(t * 2 + i); c.fillStyle = S.ore[i] > 0.5 ? '#7fa0ff' : S.ter[i] === VENT ? '#ffc85a' : S.ter[i] === LODE ? '#e2efff' : '#ff9d88';
      c.beginPath(); c.arc(p.x, p.y, z * (S.ter[i] === LODE ? 0.2 : 0.11), 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    // depth numbers, one in every third cell, while the depth view is on
    if (ui.depth && z >= 11) for (let y = Math.max(1, a.y | 0); y <= Math.min(H - 1, b.y | 0); y++) for (let x = Math.max(1, a.x | 0); x <= Math.min(W - 1, b.x | 0); x++) {
      const i = y * W + x; if (x % 3 !== 1 || y % 3 !== 1 || !S.o[i] || S.b[i] >= 0) continue; const p = P(x + 0.5, y + 0.5), n = Math.round(this.rm[i]);
      text(c, n, p.x, p.y, Math.min(17, Math.max(11, z * 0.75)), n < 4 ? '#0e0c13' : '#fff');
    }

    for (const h of S.husks) { const p = P(h.x + 0.5, h.y + 0.5); if (!seen(p)) continue; c.save(); c.translate(p.x, p.y); c.globalAlpha = h.by ? 0.35 : 1; glyph(c, 'husk', Math.max(9, z * 1.7), t, h.by ? '#a9a3ab' : '#b98bff'); c.restore(); }

    for (const n of S.nests) { const p = P(n.x + 0.5, n.y + 0.5); if (!seen(p)) continue; // burrow
      c.fillStyle = '#3d3340'; c.beginPath(); c.ellipse(p.x, p.y, z * 1.1, z * 0.85, 0, 0, 7); c.fill();
      c.strokeStyle = '#f3ead6'; c.lineWidth = Math.max(1, z * 0.12); for (let k = 0; k < 9; k++) { const g = k / 9 * 6.283; c.beginPath(); c.moveTo(p.x + Math.cos(g) * z * 0.95, p.y + Math.sin(g) * z * 0.75); c.lineTo(p.x + Math.cos(g) * z * 1.4, p.y + Math.sin(g) * z * 1.12); c.stroke(); } }

    for (const [i, j, k] of S.roots) { const p = P(i % W + 0.5, (i / W | 0) + 0.5), q = P(j % W + 0.5, (j / W | 0) + 0.5); c.strokeStyle = COLORS[k]; c.lineWidth = 2; c.setLineDash([2, 5]); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke(); c.setLineDash([]); }

    // weak links: beads along a thread
    if (ui.weak) for (const w of ui.weak) { const p = P(w.i % W + 0.5, (w.i / W | 0) + 0.5); if (!seen(p)) continue;
      const r = z * (0.2 + 0.06 * Math.sin(t * 4 + w.i)); c.strokeStyle = 'rgba(255,244,222,.9)'; c.lineWidth = Math.max(1, z * 0.09); c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.stroke(); }

    for (const b of S.buildings) { const p = P(b.x + 0.5, b.y + 0.5); if (!seen(p)) continue;
      c.save(); c.translate(p.x, p.y); const r = Math.max(7, z * (b.type === 'nucleus' ? 1.5 : 0.95));
      if (b.prog < 1) { c.globalAlpha = 0.35 + 0.4 * b.prog; }
      if (b.stoke && b.prog >= 1) { // burning, or gone cold for want of heat
        if (b.lit) { const R = r * (1.75 + 0.12 * Math.sin(t * 9 + b.id)), g = c.createRadialGradient(0, 0, r * 0.4, 0, 0, R); g.addColorStop(0, 'rgba(255,150,30,.75)'); g.addColorStop(1, 'rgba(255,90,20,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill(); }
        c.strokeStyle = b.lit ? '#ffc21f' : '#a9a3ab'; c.lineWidth = 2; if (!b.lit) c.setLineDash([3, 4]); c.beginPath(); c.arc(0, 0, r * 1.25, 0, 7); c.stroke(); c.setLineDash([]);
      }
      if (ui.sel === b.id) { c.strokeStyle = '#f3ead6'; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, r * 1.55, 0, 7); c.stroke(); }
      glyph(c, b.type, r, t + b.id, S.d[b.i] > 0 ? '#a89fa6' : COLORS[b.owner]); c.globalAlpha = 1;
      if (b.prog < 1) { c.strokeStyle = '#f3ead6'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, r * 1.35, -1.57, -1.57 + 6.283 * b.prog); c.stroke(); }
      if (b.type === 'nucleus' && b.hp < 59) { c.strokeStyle = '#ff4a64'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r * 1.45, -1.57, -1.57 + 6.283 * b.hp / 60); c.stroke(); }
      c.restore(); }

    for (const f of S.fauna) { const p = P(f.x, f.y); if (seen(p)) shear(c, p.x, p.y, Math.max(5, z * 0.75), f, t); }

    for (const s of S.shots) { const p = P(s.x0, s.y0), q = P(s.x1, s.y1), k = 1 - s.t / 0.3; c.strokeStyle = COLORS[s.k]; c.globalAlpha = 1 - k * 0.7; c.lineWidth = Math.max(2, z * 0.18);
      c.beginPath(); c.moveTo(p.x + (q.x - p.x) * k * 0.7, p.y + (q.y - p.y) * k * 0.7); c.lineTo(p.x + (q.x - p.x) * Math.min(1, k * 0.7 + 0.35), p.y + (q.y - p.y) * Math.min(1, k * 0.7 + 0.35)); c.stroke(); c.globalAlpha = 1; }

    for (const q of S.quakes) { // where the ground is about to open
      const n = q.cells.length, p = P(q.cells[0] % W + 0.5, (q.cells[0] / W | 0) + 0.5), e = P(q.cells[n - 1] % W + 0.5, (q.cells[n - 1] / W | 0) + 0.5), on = 0.5 + 0.5 * Math.sin(t * (6 + (7 - q.in) * 2));
      c.lineWidth = z * 1.3; c.strokeStyle = `rgba(255,96,40,${0.18 + 0.25 * on})`; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(e.x, e.y); c.stroke();
      c.lineWidth = 2.5; c.strokeStyle = '#ff6a2b'; c.setLineDash([9, 7]); c.lineDashOffset = -t * 30; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(e.x, e.y); c.stroke(); c.setLineDash([]);
      label(c, P(q.x + 0.5, q.y + 0.5), `Fissure in ${Math.ceil(q.in)}`, '#ff6a2b', '#1a0d08'); }

    if (ui.pulls !== false) {
      const M = S.minds[1], next = ui.next ? ui.next.n : -1;
      // the way tar is taking to each pull
      c.strokeStyle = COLORS[1];
      for (const pl of M.pulls) { const r = ui.routes && ui.routes.get(pl.n); if (!r || r.length < 3 || r.x !== pl.x || r.y !== pl.y) continue;
        const pts = r.filter((_, i) => i % 3 === 0 || i === r.length - 1).map(i => P(i % W + 0.5, (i / W | 0) + 0.5)), path = () => { c.beginPath(); c.moveTo(pts[0].x, pts[0].y); for (let k = 1; k < pts.length - 1; k++) c.quadraticCurveTo(pts[k].x, pts[k].y, (pts[k].x + pts[k + 1].x) / 2, (pts[k].y + pts[k + 1].y) / 2); c.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y); c.stroke(); };
        const full = pl.fill > 0.85; c.globalAlpha = 0.4; c.strokeStyle = '#0d0b12'; c.lineWidth = 5; path();
        c.globalAlpha = full ? 0.35 : 0.95; c.strokeStyle = COLORS[1]; c.lineWidth = 2.5; c.setLineDash([3, 11]); c.lineDashOffset = -t * (full ? 0 : 42); path(); c.setLineDash([]); }
      c.globalAlpha = 1;
      if (ui.next) { const q = M.pulls[ui.next.n]; if (q) { const p = P(q.x + 0.5, q.y + 0.5), e = P(ui.next.x, ui.next.y); c.strokeStyle = '#0d0b12'; c.lineWidth = 4; c.setLineDash([6, 6]); c.globalAlpha = 0.65; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(e.x, e.y); c.stroke(); c.globalAlpha = 1; c.setLineDash([]); label(c, { x: e.x, y: e.y + 26 }, `Moves pull ${q.n}`, '#f3ead6', '#0d0b12'); } }
      M.pulls.forEach((pl, n) => { const drag = ui.moving && ui.moving.n === n, p = drag ? P(ui.moving.x, ui.moving.y) : P(pl.x + 0.5, pl.y + 0.5), full = pl.fill > 0.85, i = pl.y * W + pl.x, foe = S.o[i] > 1;
        if (!full) { c.strokeStyle = COLORS[1]; const g = 1 - t * 0.7 % 1; c.globalAlpha = 1 - g; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, 16 + g * Math.max(14, z * 1.6), 0, 7); c.stroke(); c.globalAlpha = 1; }
        c.fillStyle = '#0d0b12'; c.beginPath(); c.arc(p.x, p.y, 16, 0, 7); c.fill();
        c.lineWidth = 4; c.strokeStyle = '#3b3644'; c.beginPath(); c.arc(p.x, p.y, 13, 0, 7); c.stroke(); // how full its pool is
        c.strokeStyle = foe ? '#ff4a64' : COLORS[1]; c.beginPath(); c.arc(p.x, p.y, 13, -1.57, -1.57 + 6.283 * Math.min(1, pl.fill / 0.85)); c.stroke();
        text(c, pl.n, p.x, p.y + 1, 14, '#fff');
        if (n === next || (ui.hoverPull === n && !drag)) { c.strokeStyle = '#f3ead6'; c.lineWidth = 2; c.setLineDash([4, 4]); c.beginPath(); c.arc(p.x, p.y, 21, 0, 7); c.stroke(); c.setLineDash([]); }
      });
    }

    for (const q of S.pieces) { if (q.owner !== 1) continue; const p = P(q.x, q.y); // time left before it is someone else
      c.lineWidth = 9; c.strokeStyle = '#0d0b12'; c.beginPath(); c.arc(p.x, p.y, 24, 0, 7); c.stroke();
      c.lineWidth = 5; c.strokeStyle = q.left < 5 ? '#ff4a64' : '#ffc21f'; c.beginPath(); c.arc(p.x, p.y, 24, -1.57, -1.57 + 6.283 * Math.max(0, q.left / q.grace)); c.stroke();
      c.fillStyle = '#0d0b12'; c.beginPath(); c.arc(p.x, p.y, 19, 0, 7); c.fill(); text(c, Math.max(0, Math.ceil(q.left)), p.x, p.y + 1, 18, '#fff'); }

    // names over rival nuclei
    for (const M of S.minds) if (M && M.alive && M.id > 1) { const n = Sim.getB(S, M.nuc); if (!n) continue; const p = P(n.x + 0.5, n.y + 0.5); if (seen(p)) label(c, { x: p.x, y: p.y - Math.max(20, z * 2.3) }, M.name, COLORS[M.id], '#0d0b12'); }

    if (ui.ghost) { const g = ui.ghost, p = P(g.x + 0.5, g.y + 0.5); c.strokeStyle = g.ok ? '#f3ead6' : '#ff4a64'; c.lineWidth = 2;
      c.setLineDash([5, 5]); c.beginPath(); c.arc(p.x, p.y, g.r * z, 0, 7); c.stroke(); c.setLineDash([]);
      c.fillStyle = 'rgba(13,11,18,.75)'; c.beginPath(); c.arc(p.x, p.y, Math.max(11, z * 1.3), 0, 7); c.fill();
      c.save(); c.translate(p.x, p.y); c.globalAlpha = g.ok ? 1 : 0.5; glyph(c, g.type, Math.max(8, z * 0.95), t, g.ok ? COLORS[1] : '#ff4a64'); c.restore(); }
    if (ui.cut) { const p = P(ui.cut.x0, ui.cut.y0), q = P(ui.cut.x1, ui.cut.y1); c.strokeStyle = '#1a0d08'; c.lineWidth = 7; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke(); c.strokeStyle = '#ff4a64'; c.lineWidth = 3; c.stroke();
      label(c, { x: q.x, y: q.y - 22 }, ui.cut.n ? `Severs ${ui.cut.n} cells: ${ui.cut.temper ? 'will wake ' + ui.cut.temper : ui.cut.n < 4 ? 'too small to wake' : 'temper unknown'}` : 'Severs nothing yet', '#ff4a64', '#1a0508'); }
    for (const f of ui.fx) { const p = P(f.x, f.y), k = (t - f.t) / f.d; if (k > 1 || k < 0) continue; c.globalAlpha = 1 - k; c.strokeStyle = f.c; c.lineWidth = 4 * (1 - k) + 1; c.beginPath(); c.arc(p.x, p.y, f.r * z * (0.2 + k), 0, 7); c.stroke(); c.globalAlpha = 1; }
  }
}

function text(c, s, x, y, size, col) { c.font = `700 ${size}px "Familjen Grotesk", system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(s, x, y); }
function label(c, p, s, bg, fg) {
  c.font = '700 13px "Familjen Grotesk", system-ui, sans-serif'; const w = c.measureText(s).width + 14;
  c.fillStyle = bg; c.beginPath(); c.roundRect(p.x - w / 2, p.y - 10, w, 20, 10); c.fill(); text(c, s, p.x, p.y + 1, 13, fg);
}

// Organs. Shared by the map and the dock buttons.
function glyph(c, type, r, t, col) {
  const bone = '#f3ead6'; c.lineWidth = Math.max(1.4, r * 0.16); c.strokeStyle = col; c.fillStyle = bone;
  const ring = (R, f) => { c.beginPath(); c.arc(0, 0, R, 0, 7); f ? c.fill() : c.stroke(); };
  if (type === 'nucleus') {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha *= 0.55; c.fillStyle = g; ring(r * (1 + 0.08 * Math.sin(t * 2)), true); c.globalAlpha /= 0.55;
    c.fillStyle = bone; for (let k = 0; k < 7; k++) { const a = k * 0.898 + t * (0.25 + k * 0.03), d = k ? r * (0.38 + 0.2 * Math.sin(t * 0.7 + k * 2)) : 0; c.beginPath(); c.arc(Math.cos(a) * d, Math.sin(a) * d, r * (k ? 0.12 : 0.22), 0, 7); c.fill(); }
    ring(r * 0.86);
  } else if (type === 'digester') {
    ring(r * 0.8); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283 + t * 0.5; c.beginPath(); c.moveTo(Math.cos(a - 0.25) * r * 0.74, Math.sin(a - 0.25) * r * 0.74); c.lineTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3); c.lineTo(Math.cos(a + 0.25) * r * 0.74, Math.sin(a + 0.25) * r * 0.74); c.fill(); }
  } else if (type === 'heart') {
    const b = 1 + 0.13 * Math.pow(Math.max(0, Math.sin(t * 4)), 3); c.scale(b, b); c.beginPath(); c.moveTo(0, r * 0.8); c.bezierCurveTo(-r * 1.3, -r * 0.1, -r * 0.6, -r * 1.05, 0, -r * 0.35); c.bezierCurveTo(r * 0.6, -r * 1.05, r * 1.3, -r * 0.1, 0, r * 0.8); c.fill(); c.stroke();
  } else if (type === 'spire') {
    for (const [a, l] of [[-1.57, 1], [-0.45, 0.72], [-2.69, 0.72]]) { c.beginPath(); c.moveTo(Math.cos(a) * r * l, Math.sin(a) * r * l); c.lineTo(Math.cos(a + 2.2) * r * 0.42, Math.sin(a + 2.2) * r * 0.42); c.lineTo(Math.cos(a - 2.2) * r * 0.42, Math.sin(a - 2.2) * r * 0.42); c.closePath(); c.fill(); }
    c.fillStyle = col; ring(r * 0.24, true);
  } else if (type === 'carapace') {
    for (let k = 0; k < 7; k++) { const a = k * 1.047, d = k ? r * 0.62 : 0; c.beginPath(); for (let v = 0; v < 6; v++) { const g = v * 1.047 + 0.52; c.lineTo(Math.cos(a) * d + Math.cos(g) * r * 0.31, Math.sin(a) * d + Math.sin(g) * r * 0.31); } c.closePath(); k ? c.fill() : c.stroke(); }
  } else if (type === 'ganglion') {
    for (let k = 0; k < 5; k++) { const a = k * 1.257 - 1.57 + 0.12 * Math.sin(t + k), x = Math.cos(a) * r * 0.82, y = Math.sin(a) * r * 0.82; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(y * 0.4, -x * 0.4, x, y); c.stroke(); c.beginPath(); c.arc(x, y, r * 0.17, 0, 7); c.fill(); }
    ring(r * 0.3, true);
  } else if (type === 'pull') {
    ring(r * 0.85); c.globalAlpha *= 0.6; ring(r * 0.52); c.globalAlpha /= 0.6; ring(r * 0.2, true);
  } else if (type === 'cut') {
    c.lineWidth = r * 0.34; c.strokeStyle = bone; c.beginPath(); c.moveTo(-r * 0.9, r * 0.3); c.lineTo(-r * 0.22, r * 0.08); c.moveTo(r * 0.22, -r * 0.08); c.lineTo(r * 0.9, -r * 0.3); c.stroke();
    c.lineWidth = r * 0.15; c.strokeStyle = '#ff4a64'; c.beginPath(); c.moveTo(-r * 0.3, -r * 0.8); c.lineTo(r * 0.3, r * 0.8); c.stroke();
  } else if (type === 'husk') { // the ribs of a mind that died here
    c.fillStyle = 'rgba(24,18,32,.85)'; c.beginPath(); c.ellipse(0, 0, r, r * 0.72, 0, 0, 7); c.fill();
    c.strokeStyle = bone; c.lineWidth = Math.max(1.5, r * 0.13); for (let k = -2; k < 3; k++) { const x = k * r * 0.36, h = r * (0.86 - Math.abs(k) * 0.14); c.beginPath(); c.moveTo(x, -h); c.quadraticCurveTo(x + r * 0.34, 0, x, h); c.stroke(); }
    c.fillStyle = col; c.globalAlpha *= 0.6 + 0.4 * Math.sin(t * 2); ring(r * 0.2, true);
  } else if (type === 'kin') { // one body, and the piece that left it
    c.beginPath(); c.arc(-r * 0.28, r * 0.2, r * 0.56, 0, 7); c.stroke(); c.beginPath(); c.arc(-r * 0.28, r * 0.2, r * 0.18, 0, 7); c.fill();
    c.strokeStyle = '#ffc21f'; c.beginPath(); c.arc(r * 0.62, -r * 0.52, r * 0.3, 0, 7); c.stroke(); c.beginPath(); c.arc(r * 0.62, -r * 0.52, r * 0.1, 0, 7); c.fill();
  } else if (type === 'adapt') {
    c.beginPath(); for (let k = 0; k <= 20; k++) { const y = -r * 0.9 + k / 20 * r * 1.8; c.lineTo(Math.sin(k * 0.45) * r * 0.5, y); } c.stroke();
    c.strokeStyle = bone; c.beginPath(); for (let k = 0; k <= 20; k++) { const y = -r * 0.9 + k / 20 * r * 1.8; c.lineTo(-Math.sin(k * 0.45) * r * 0.5, y); } c.stroke();
  }
}
function shear(c, x, y, r, f, t) {
  c.save(); c.translate(x, y); c.rotate(f.a); const g = f.bite ? 0.35 + 0.35 * Math.sin(t * 16) : 0.25;
  c.strokeStyle = '#5a2f1c'; c.lineWidth = Math.max(1, r * 0.16); for (const s of [-1, 1]) for (let k = -1; k < 2; k++) { c.beginPath(); c.moveTo(k * r * 0.35, 0); c.lineTo(k * r * 0.5 + Math.sin(t * 10 + k * 2 + s) * r * 0.15, s * r * 1.05); c.stroke(); }
  c.fillStyle = '#f7efe0'; c.beginPath(); c.ellipse(-r * 0.1, 0, r * 0.8, r * 0.58, 0, 0, 7); c.fill(); c.stroke();
  c.fillStyle = '#d1521f'; for (const s of [-1, 1]) { c.save(); c.translate(r * 0.55, s * r * 0.15); c.rotate(s * g); c.beginPath(); c.moveTo(0, -s * r * 0.05); c.quadraticCurveTo(r * 0.7, s * r * 0.5, r * 1.15, 0); c.lineTo(0, s * r * 0.3); c.fill(); c.restore(); }
  c.restore();
}

window.Draw = { View, glyph, COLORS };
})();

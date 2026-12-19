import * as T from 'three';

const vertexShader=`
varying vec3 p;
varying vec2 st;
varying vec3 world;
varying float rim;
void main(){
  vec4 eye=modelViewMatrix*vec4(position,1.);
  p=position;
  world=(modelMatrix*vec4(position,1.)).xyz;
  st=uv*2.-1.;
  rim=1.-abs(dot(normalize(normalMatrix*normal),normalize(eye.xyz)));
  gl_Position=projectionMatrix*eye;
}`;

const common=`
varying vec3 p;
varying vec2 st;
varying vec3 world;
varying float rim;
uniform vec3 tint;
uniform float clockTime;
uniform float fade;
uniform float phase;
float hash(vec2 q){
  vec3 a=fract(q.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise2(vec2 q){
  vec2 v=floor(q),f=fract(q);f=f*f*(3.-2.*f);
  return mix(mix(hash(v),hash(v+vec2(1,0)),f.x),mix(hash(v+vec2(0,1)),hash(v+1.),f.x),f.y);
}
float band(float d,float r,float w){return 1.-smoothstep(w,w+.012,abs(d-r));}
`;

function material(color,body,opaque=false){
  return new T.ShaderMaterial({vertexShader,fragmentShader:common+'\nvoid main(){\n'+body+'\n#include <colorspace_fragment>\n}',
    uniforms:{tint:{value:new T.Color(color)},clockTime:{value:0},phase:{value:0},fade:{value:1}},
    side:T.DoubleSide,transparent:!opaque,depthWrite:opaque,toneMapped:false});
}

// 烟幕的整个有效期都写入深度。消散前收紧流纹，不提前暴露背后的目标。
export function cloud(color){
  return material(color,`
    vec3 n=normalize(p);
    float t=clockTime*.34;
    vec2 q=vec2(n.x*2.+n.z*.85,n.y*2.-n.z*.53);
    float a=noise2(q*1.8+vec2(t,-t));
    float b=noise2(q*3.+a-t);
    float v=sin(n.y*17.+4.*a+4.*b+t*3.+n.z*2.);
    float vein=smoothstep(.8,.99,v);
    vec3 col=mix(tint*.17,tint*1.3,.45*a+.41*b+.15*n.y+.14);
    col+=tint*.17*vein+vec3(.045,.063,.107)*b+vec3(.32)*pow(rim,3.);
    gl_FragColor=vec4(mix(col*.63+tint*vein*.64,col,fade),1.);
  `,true);
}

export function curtain(color){
  return material(color,`
    float t=clockTime*.56;
    vec2 q=vec2((world.x+world.z*.83)*.58,world.y*.48);
    float eddy=noise2(q+vec2(t,-t));
    float waves=noise2(q*vec2(2.8,1.3)+vec2(eddy-t,-2.*t));
    float crest=.82+.14*eddy+.035*sin(q.x*4.+t*3.);
    if(st.y>crest)discard;
    float edge=smoothstep(crest-.12,crest,st.y);
    float filaments=pow(abs(sin(9.*waves+st.y*5.+t)),14.);
    vec3 rgb=tint*(.24+waves*.68+.23*filaments)+vec3(.04,.08,.12)*eddy;
    gl_FragColor=vec4(mix(rgb,vec3(.65,.96,1.),edge*.75),1.);
  `,true);
}

export function field(color,type){
  const ice=type==='slow',warn=type==='target',toxic=type==='toxic';
  const body=warn?`
    float ticks=step(.64,cos(theta*28.));
    float arc=step(-.34,cos(theta*4.-clockTime*3.));
    float bands=band(r,.98,.01)+band(r,.84,.015)*arc+ticks*band(r,.93,.044);
    float countdown=band(r,1.-phase,.017);
    gl_FragColor=vec4(tint*1.34+vec3(.27)*countdown,fade*min(1.,.06+bands+countdown*.8));
  `:ice?`
    vec2 cell=fract(st*7.+.5)-.5;
    float cracks=smoothstep(.36,.48,abs(cell.x)+abs(cell.y)*.49);
    float cut=step(.91,cos(theta*6.+r*4.));
    gl_FragColor=vec4(tint*(.43+cracks*.42+cut*.31)+vec3(edge*.65),fade*(.41+cracks*.28+edge*.31));
  `:`
    vec2 flow=st*4.+vec2(.2,-.6)*clockTime;
    float a=noise2(flow+noise2(st*7.-clockTime*.62));
    float b=sin(a*15.+r*9.-clockTime*2.);
    float heat=smoothstep(.2,1.,b);
    vec3 col=mix(tint*.24,tint*1.4,a)+heat*HOT_COLOR;
    gl_FragColor=vec4(col+vec3(edge*.48),fade*(.56+.29*heat+.15*edge));
  `.replace('HOT_COLOR',toxic?'vec3(.31,.6,.02)':'vec3(.92,.39,.04)');
  return material(color,`
    float r=length(st);
    float edge=band(r,.973,.018);
    float theta=atan(st.y,st.x);
  `+body);
}

export function column(color){
  return material(color,`
    float strands=pow(abs(sin(st.x*78.54+st.y*2.+clockTime*2.)),12.);
    float ray=pow(abs(sin(st.y*14.+clockTime*7.)),14.);
    gl_FragColor=vec4(tint+vec3(.5*ray),(.11+.47*strands+.28*ray)*fade);
  `);
}

export function shards(color,radius,kind){
  const count=kind==='heal'?18:60;
  const points=new Float32Array(count*3);
  for(let i=0;i<count;i++){
    points[i*3]=i*2.39996;
    points[i*3+1]=Math.sqrt((i+.5)/count);
    points[i*3+2]=((i*23)%61)/61;
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(points,3));
  const mode=['pull','lift','burst','heal'].indexOf(kind)+1;
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending,
    uniforms:{tint:{value:new T.Color(color)},radius:{value:radius},mode:{value:mode},
      clockTime:{value:0},phase:{value:0},fade:{value:1}},
    vertexShader:`
      uniform float radius,clockTime,phase;
      uniform int mode;
      varying float brightness;
      void main(){
        float k=fract(position.z+clockTime*.72);
        float a=position.x+clockTime*.36;
        float r=radius*position.y;
        float y=k*(.35+position.y*.61);
        brightness=.92-k*.62;
        if(mode==1){r*=1.-k;a+=k*4.;y=.25+k*.64;}
        if(mode==2){y=k*3.1;r*=.64+.31*k;}
        if(mode==3){r*=1.-pow(1.-phase,3.);y=phase*(position.z*3.-.72)-phase*phase;brightness=1.-phase;}
        if(mode==4){y=k*1.83;}
        vec3 q=vec3(cos(a)*r,y,sin(a)*r);
        vec4 eye=modelViewMatrix*vec4(q,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp((mode==4?66.:41.)/max(.2,-eye.z),1.8,14.);
      }`,
    fragmentShader:`
      varying float brightness;
      uniform int mode;
      uniform vec3 tint;
      uniform float fade;
      void main(){
        vec2 q=abs(gl_PointCoord-.5);
        float light=mode==4 ? 1.-step(.12,min(q.x,q.y)) : 1.-smoothstep(.14,.51,q.x+q.y);
        gl_FragColor=vec4(tint*1.55,fade*brightness*light);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new T.Points(geometry,mat);
  mesh.frustumCulled=false;
  return mesh;
}

export function animate(mesh,age,duration){
  const u=mesh.material.uniforms;
  u.clockTime.value=age;
  u.phase.value=Math.min(1,age/duration);
  u.fade.value=T.MathUtils.clamp((duration-age)/Math.min(.55,duration*.28),0,1);
}

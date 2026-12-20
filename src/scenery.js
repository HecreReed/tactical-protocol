import {buildZX} from './zxScenery.js';
import { landmarks } from './landmarks.js';
import { buildChongqing } from './skyline.js';
import * as T from 'three';

// 同一主题共用结构件，按地图选择墙面、梁柱、屋顶、强调色和铺装。
const palettes={
  zx:['mall',0x677493,0x30375a,0x24264b,0xff8851,'tile'],
  chongqing:['city',0x677493,0x30375a,0x24264b,0xff8851,'asphalt'],
  meridian: ['city',0xbed0d5,0x274258,0x305271,0x37eac9,'stone'],
  orchid:   ['court',0xf0ddba,0xa74034,0x234757,0xffbd4a,'tile'],
  iceberg:  ['ridge',0xd3e4ef,0x355577,0x506582,0x29c2f7,'snow'],
  ballast:  ['port',0xc6cdca,0x314960,0x27627e,0xff812c,'deck'],
  cloudline:['skyport',0xe4e8ed,0x29405f,0x497697,0xffb950,'deck'],
  solstice: ['sundial',0xe7bc9b,0x713e59,0x4c385b,0xff8841,'terrace'],
};

export function surfaceTheme(id){ return palettes[id][5]; }

function texture(w,h,paint){
  const c=document.createElement('canvas');
  c.width=w; c.height=h;
  paint(c.getContext('2d'),w,h);
  const tex=new T.CanvasTexture(c);
  tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=4;
  return tex;
}

function sky(scene,md,rnd){
  const tex=texture(2048,1024,(g,w,h)=>{
    const grad=g.createLinearGradient(0,0,0,h*.53);
    const blue=new T.Color(md.sky.top).lerp(new T.Color(0x418acc),md.id==='chongqing'?.08:.28);
    grad.addColorStop(0,md.sky.top);
    grad.addColorStop(.66,'#'+blue.getHexString());
    grad.addColorStop(.91,md.sky.mid);
    grad.addColorStop(1,md.sky.bot);
    g.fillStyle=grad;g.fillRect(0,0,w,h);
    if(md.id==='chongqing')return;
    for(let i=0;i<58;i++){
      const x=rnd()*w,y=260+rnd()*227,r=20+rnd()*95;
      const cloud=g.createLinearGradient(0,y-r*.42,0,y+2);
      cloud.addColorStop(0,'rgba(255,250,236,.64)');
      cloud.addColorStop(1,'rgba(255,244,232,.04)');
      g.fillStyle=cloud;
      g.beginPath();
      for(let k=0;k<10;k++){
        const dx=(k-4.5)/5, height=(1-dx*dx)*(.14+.29*rnd())*r;
        g.moveTo(x+dx*r+r*.26,y);
        g.ellipse(x+dx*r,y,r*.26,height,0,Math.PI,Math.PI*2);
      }
      g.fill();
    }
  });
  scene.background=new T.Color(md.sky.mid);
  scene.fog=new T.Fog(new T.Color(md.sky.mid).lerp(new T.Color(md.sky.bot),.42),22,md.sky.fogFar*.63);
  const dome=new T.Mesh(new T.SphereGeometry(275,48,24),new T.MeshBasicMaterial({
    map:tex,side:T.BackSide,depthWrite:false,fog:false,toneMapped:false,
  }));
  dome.renderOrder=-10;
  scene.add(dome);
  const halo=texture(256,256,g=>{
    const grad=g.createRadialGradient(128,128,0,128,128,128);
    grad.addColorStop(0,'#fff8d9');grad.addColorStop(.24,'#fff8d9');
    grad.addColorStop(.26,'#ffe1aa66');grad.addColorStop(1,'#ffdeb000');
    g.fillStyle=grad;g.fillRect(0,0,256,256);
  });
  const sun=new T.Sprite(new T.SpriteMaterial({map:halo,depthWrite:false,fog:false,toneMapped:false}));
  sun.position.fromArray(md.sky.sunPos).normalize().multiplyScalar(210);
  sun.scale.setScalar(72);scene.add(sun);
}

// 从碰撞网格提取连续的外露边，内侧接缝不生成门窗。
export function facades(walls,size){
  const mask=new Uint8Array(size*size), half=size/2;
  for(const b of walls) for(let z=b.min.z;z<b.max.z;z++){
    const i=(z+half)*size+half;
    mask.fill(1,i+b.min.x,i+b.max.x);
  }
  const runs=[];
  for(const vertical of [false,true]) for(const sign of [1,-1]){
    const index=(u,v)=> vertical ? u*size+v : v*size+u;
    for(let v=1;v<size-1;v++){
      let start=-1;
      for(let u=0;u<=size;u++){
        const face=u<size && mask[index(u,v)] && !mask[index(u,v+sign)];
        if(face && start<0) start=u;
        if(!face && start>=0){
          const a=(u+start)/2-half, b=v+(sign>0?1:0)-half;
          runs.push({x:vertical?b:a,z:vertical?a:b,width:u-start,
            yaw:vertical?sign*Math.PI/2:sign>0?0:Math.PI});
          start=-1;
        }
      }
    }
  }
  return runs;
}

function panelTexture(court,port){
  return texture(512,256,(g,w,h)=>{
    g.fillStyle=court?'#673528':'#203442';g.fillRect(0,0,w,h);
    const glass=g.createLinearGradient(0,0,0,h);
    glass.addColorStop(0,court?'#d59558':'#5f96a9');
    glass.addColorStop(1,court?'#fff0bd':'#23394b');
    for(let i=0;i<4;i++){
      const x=i*122+16;
      g.fillStyle=glass;g.fillRect(x,14,111,224);
      g.fillStyle=court?'#713629':'#273846';
      if(court){
        for(let u=1;u<4;u++)g.fillRect(x+u*27,14,4,224);
        for(const y of [41,68,183,210])g.fillRect(x,y,111,4);
        g.strokeStyle='#713629';g.lineWidth=5;g.strokeRect(x+9,79,93,94);
      }else if(port){
        for(let y=20;y<235;y+=14)g.fillRect(x,y,111,9);
      }else{
        g.fillRect(x,154,111,6);g.fillRect(x,192,111,4);
        g.fillStyle='#dfffff66';g.fillRect(x+9,24,88,5);
      }
    }
  });
}

export function buildScenery(scene,md,walls,size,steps,maps){
  const [style,plaster,wood,roof,accent]=palettes[md.id];
  const cloud=style==='skyport', sundial=style==='sundial';
  const court=style==='court', ridge=style==='ridge', port=style==='port';
  let seed=[...md.id].reduce((n,c)=>n*31+c.charCodeAt(0),1)>>>0;
  const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  sky(scene,md,rnd);
  if(md.id==='zx')return buildZX(scene,md,steps,rnd);
  const cube=new T.BoxGeometry(), batches=new Map();
  const solid=new T.MeshStandardMaterial({roughness:.85});
  const lit=new T.MeshBasicMaterial({toneMapped:false});
  const pane=new T.MeshBasicMaterial({map:panelTexture(court,port),toneMapped:false});
  const stone=new T.MeshStandardMaterial({map:maps.wall,roughness:.9});
  const crate=new T.MeshStandardMaterial({map:maps.crate,roughness:.88});
  const metal=new T.MeshStandardMaterial({map:maps.metal,roughness:.74});
  const rock=new T.DodecahedronGeometry(1), cone=new T.CylinderGeometry(.08,1,1,8);
  const pipe=new T.CylinderGeometry(.5,.5,1,6,1,true);
  const shade=0x364455, glow=0xffdf99;
  const dummy=new T.Object3D();
  // 小构件分区实例化，视锥外整批剔除。阴影只绘制主要体块。
  function part(x,y,z,w,h,d,col,ry=0,rz=0,mat=solid,geo=cube,shadow=false){
    const cell=mat===solid&&!shadow ? Math.floor(x/44)+':'+Math.floor(z/44) : '';
    const id=mat.id+'/'+geo.id+'/'+shadow+'/'+cell;
    if(!batches.has(id))batches.set(id,{geo,mat,shadow,items:[]});
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);
    dummy.rotation.set(0,ry,rz,'YXZ');dummy.updateMatrix();
    batches.get(id).items.push([dummy.matrix.clone(),new T.Color(col)]);
  }
  function box(x,y,z,w,h,d,c,mat=solid){
    part(x,y,z,w,h,d,c,0,0,mat,cube,true);
  }
  const floor=new T.Mesh(new T.PlaneGeometry(size,size),new T.MeshStandardMaterial({map:maps.floor,roughness:.96}));
  floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
  for(const {min:a,max:b} of walls)box((a.x+b.x)/2,2,(a.z+b.z)/2,b.x-a.x,4,b.z-a.z,plaster);
  const signs={};
  const finish=texture(512,256,(g,w,h)=>{
    const wash=g.createLinearGradient(0,0,0,h);
    for(const [p,c] of [[0,'#817565'],[.22,'#faf6f0'],[.65,'#fffefa'],[1,'#998e83']]) wash.addColorStop(p,c);
    g.fillStyle=wash;g.fillRect(0,0,w,h);
    for(let i=0;i<3500;i++){
      g.fillStyle=rnd()>.6?'#ffffff1a':'#4f453710';
      g.fillRect(rnd()*w,rnd()*h,1+rnd()*3,1+rnd()*4);
    }
    if(court||ridge){
      g.fillStyle='#29334424';
      for(let i=0;i<6;i++){
        g.fillRect(0,247-i*12,w,1.2);
        for(let j=0;j<12;j++)g.fillRect(j*48+(i%2)*24,247-i*12,1,12);
      }
    }else{
      g.fillStyle='#263a4533';
      for(let x=0;x<w;x+=128)g.fillRect(x,0,2,h);
      for(let y=8;y<h;y+=80)g.fillRect(0,y,w,2);
    }
  });
  const finishMat=new T.MeshStandardMaterial({map:finish,roughness:.97});
  const posted=new Set();
  const cloth=new T.MeshStandardMaterial({map:texture(128,384,g=>{
    g.fillStyle=court?'#cb3726':port?'#ed983b':'#2b7082';g.fillRect(0,0,128,384);
    g.strokeStyle='#ffdf91';g.lineWidth=4;g.strokeRect(8,4,112,374);
    g.textAlign='center';g.fillStyle='#fff5d3';g.font='bold 72px sans-serif';
    [...md.name].forEach((letter,i)=>g.fillText(letter,64,174+i*88));
    g.translate(64,57);g.rotate(Math.PI/4);g.strokeRect(-18,-18,36,36);
    g.fillRect(-9,-9,18,18);
  })});
  // 空中吊索由短直段拟合悬链线，最低点在出生区净空以上。
  function garland(z){
    const n=24, y=i=>5.3+1.8*((i-n/2)/(n/2))**2;
    for(let i=0;i<n;i++){
      const x=(i-n/2)*1.25, dy=y(i+1)-y(i);
      part(x+.625,y(i)+dy/2,z,Math.hypot(1.25,dy)+.02,.041,.04,shade,0,Math.atan2(dy,1.25));
      if(i%2===0||i===1||i===n-1)continue;
      part(x,y(i)-.16,z,.04,.32,.04,wood);
      part(x,y(i)-.57,z,.53,.67,.53,i%4===1?0xff613b:glow,0,0,lit,pipe);
      for(const dy of [-.22,-.9])part(x,y(i)+dy,z,.44,.06,.44,wood);
      part(x,y(i)-1.05,z,.065,.28,.065,accent);
    }
    for(const x of [-15,15])part(x,5.6,z,.16,3.2,.16,wood);
  }
  if(court)for(const sign of [-1,1])garland(sign*(sign>0?48.4:50.6));
  function plaque(label){
    return signs[label] ||= new T.MeshBasicMaterial({toneMapped:false,map:texture(384,192,g=>{
      g.fillStyle='#1b313b';g.fillRect(0,0,384,192);
      g.fillStyle='#ffca76';g.fillRect(0,0,10,192);
      g.fillStyle='#f5ecd6';g.font='bold 108px Arial';g.textAlign='center';
      g.fillText(label,192,133,345);
    })});
  }
  function elevation(x,z,len,yaw,H,outer){
    const cs=Math.cos(yaw),sn=Math.sin(yaw);
    const add=(u,y,v,w,h,d,col,mat=solid,rz=0,geo=cube)=>
      part(x+cs*u+sn*v,y,z-sn*u+cs*v,w,h,d,col,yaw,rz,mat,geo);
    add(0,.26,.01,len,.52,.09,shade);
    add(0,.56,.03,len,.065,.12,court?wood:accent);
    add(0,H-.24,.03,len,.36,.16,wood);
    add(0,H-.05,.06,len+.05,.1,.26,roof);
    if(len<1.45 || H<2.9)return;
    const n=Math.ceil(len/7.6), w=len/n;
    for(let i=0;i<n;i++){
      const u=(i+.5)*w-len/2;
      const ax=x+cs*u,az=z-sn*u;
      const paint=rnd();
      add(u,H/2,.005,w,H,.02,plaster,finishMat);
      add(u-w/2+.11,H/2,.04,.22,H,.15,wood);
      add(u-w/2+.11,.34,.06,.34,.68,.2,shade);
      if(w<2.3) continue;
      const nearSite=Object.entries(md.sites).find(([,s])=>Math.hypot(ax-s.plant[0],az-s.plant[1])<17);
      const direction=Math.sign(ax)+'/'+Math.sign(az);
      const isRoute=outer && Math.abs(az)>48 && Math.abs(ax)<10 && Math.abs(cs)>.9 &&
        Math.sign(az)===Math.sign(cs) && !posted.has(direction);
      if(isRoute)posted.add(direction);
      if((isRoute || (nearSite && paint<.34)) && w>=3.1){
        const names=Object.keys(md.sites).sort((a,b)=>md.sites[a].plant[0]-md.sites[b].plant[0]);
        if(cs<0)names.reverse();
        const left=names.slice(0,Math.ceil(names.length/2)).join('·'),right=names.slice(Math.ceil(names.length/2)).join('·');
        const text=isRoute?(ax*cs<0?'‹  '+left:right+'  ›'):nearSite[0];
        add(u,2.1,.077,2.55,1.28,.055,0xffffff,plaque(text));
        add(u,2.84,.09,2.8,.12,.28,wood);
      } else if(paint>.38 || !outer){
        const y=H-.98;
        add(u,y,.03,w*.69+.2,1.1,.1,wood);
        add(u,y,.094,w*.69,.91,.05,0xffffff,pane);
        add(u,y-.6,.1,w*.69+.4,.11,.26,wood);
      } else {
        add(u,H-.58,.08,w*.73,.08,.13,court?accent:0x8dd9ed);
      }
      if((paint<.17 || (outer && Math.abs(az)>47 && Math.abs(ax)<14)) && w>3.9){
        const edge=u+(cs*ax<0 ? 1:-1)*(w*.5-.62);
        add(edge,2.24,.18,.74,2.22,.045,0xffffff,cloth);
        add(edge,3.42,.16,1,.1,.19,wood);
      }
      if(cloud){
        add(u,H-.57,.14,w-.44,.12,.14,0xffb949);
        add(u,H+.11,-.25,w+.02,.24,1.08,0xf3f1e1);
        add(u,H+.02,.32,w,.09,.1,0xadfbff,lit);
        if(paint>.62){
          for(const s of [-1,1])add(u+s*(w/2-.29),1.6,.12,.13,2.1,.1,0x54879d,solid,-s*.16);
        }
      }else if(sundial){
        add(u,H+.22,-.15,w,.64,.7,wood);
        for(let i=-w/2+.46;i<w/2;i+=1.05)add(u+i,H+.69,-.15,.55,.53,.68,plaster);
        add(u,H-.18,.13,w,.12,.27,accent);
        for(const side of [-1,1])add(u+side*(w/2-.25),H-.85,.04,.28,1.7,.2,plaster);
      }else if(court){
        add(u,H+.08,-.36,w+.025,.24,1.64,roof);
        add(u,H+.25,-.69,w+.025,.17,1.15,roof);
        add(u,H+.39,-.91,w+.025,.15,.56,roof);
        add(u,H-.12,.32,w,.075,.16,accent);
        if(paint<.32 && w>=4.1){
          for(const a of [-1,1]){
            add(u+a*(w/2-.24),H+.27,.43,.78,.14,.27,roof,solid,a*.35);
            add(u+a*(w/2-.24),H-.36,.147,.62,.14,.26,wood,solid,a*-.68);
          }
        }
        if(paint>.36 && paint<.64){
          const a=u-w/2+.56;
          add(a,H-.29,.34,.07,.6,.07,wood);
          add(a,H-.87,.34,.39,.62,.39,0xff773a,lit,0,pipe);
          for(const v of [-.32,.32]) add(a,H-.87+v,.34,.41,.048,.41,Math.abs(v)>.3?wood:glow,solid,0,pipe);
          add(a,H-1.34,.34,.048,.28,.048,accent);
        }
      }else{
        add(u-w/2+.12,H-.62,.14,.36,.54,.1,accent);
        if(paint>.55) add(u,H-.42,.12,1.48,.055,.12,0xc6faff,lit);
        if(port && outer && paint>.57 && w>4){
          for(const v of [-1,1]){
            const xx=u+v*(w*.5-.43);
            add(xx,1.74,.07,.135,3.42,.135,roof,solid,0,pipe);
            for(const y of [.7,2.24,3.12])add(xx,y,.075,.19,.1,.19,accent);
          }
        }
        if(port && outer){
          add(u,H+.19,-.28,w,.3,.52,wood);
          if(paint<.38) add(u,H+.49,-.28,w,.18,.18,accent);
        }
      }
      if(!cloud && outer && w>4 && paint>.66){
        const dx=ax-sn*1.74,dz=az-cs*1.74;
        if([[-1,-1],[1,1],[-1,1],[1,-1]].some(([a,b])=>md.open.some(([x1,z1,x2,z2])=>dx+a*1.4>=x1&&dx+a*1.4<=x2&&dz+b*1.4>=z1&&dz+b*1.4<=z2)))continue;
        const h=2.5+rnd()*1.7;
        add(u,H+h/2,-1.85,w-.18,h,2.74,plaster);
        add(u,H+h*.51,-1.84,w-.09,1.22,2.87,0xffffff,pane);
        add(u,H+h*.51+.67,-1.84,w,.12,2.95,wood);
        add(u,H+h,-1.71,w+.28,.34,3.64,roof);
        if(court){
          add(u,H+h+.35,-1.71,w-.42,.42,2.35,roof);
          add(u,H+h+.67,-1.71,w-1,.32,1.15,roof);
        }else add(u,H+h+.36,-1.68,1.62,.59,1.55,wood);
      }
    }
  }
  for(const f of facades(walls,size))elevation(f.x,f.z,f.width,f.yaw,4,true);
  for(const [l,t,r,b,h] of md.innerWalls){
    box((l+r)/2,h/2,(t+b)/2,r-l,h,b-t,plaster);
    for(const sign of [-1,1]){
      if(r-l>b-t)elevation((l+r)/2,sign>0?b:t,r-l,sign>0?0:Math.PI,h,false);
      else elevation(sign>0?r:l,(t+b)/2,b-t,sign*Math.PI/2,h,false);
    }
  }
  for(const [l,t,r,b,y] of md.roofs){
    const x=(l+r)/2,z=(t+b)/2,w=r-l,d=b-t;
    box(x,y+.16,z,w,.32,d,wood);
    for(let k=0;k<4;k++)box(x,y+.48+.42*k,z,w*(1-k*.13),.43,d*(1-k*.19),k===0?roof:court?roof:plaster);
    for(let i=0;i<d;i+=3.4){
      part(x,y-.04,t+i,w,.11,.24,wood);
      part(x,y-.112,t+i,2.3,.04,.16,glow,0,0,lit);
    }
  }
  for(const [l,t,r,b,y] of md.platforms){
    box((l+r)/2,y/2,(t+b)/2,r-l,y,b-t,0xe0e6ed,stone);
    for(const side of [t,b])for(let x=l+.18;x<r;x+=2.8)
      part(x,y/2,side,.16,y,.16,wood);
  }
  for(const [l,t,r,b,y] of md.bridges){
    const x=(l+r)/2,z=(t+b)/2,w=r-l,d=b-t;
    box(x,y-.175,z,w,.35,d,wood);
    if(!cloud)continue;
    part(x,y-.36,z,w,.02,d,0x465b72,0,0,lit);
    const alongX=w>d,length=Math.max(w,d),span=Math.min(w,d);
    const bays=Math.ceil(length/3.5),step=length/bays;
    for(let i=0;i<bays;i++){
      const a=(i+.5)*step-length/2;
      part(x+(alongX?a:0),y-.38,z+(alongX?0:a),alongX?step-.09:span-.16,.02,alongX?span-.16:step-.09,0x27394d,0,0,lit);
      for(const sign of [-1,1]){
        const cross=sign*span*.31;
        part(x+(alongX?a:cross),y-.406,z+(alongX?cross:a),alongX?step*.78:.115,.042,alongX?.115:step*.78,0x94edff,0,0,lit);
      }
    }
  }
  for(const [l,t,r,b,y] of [...md.platforms,...md.bridges]){
    const x=(l+r)/2,z=(t+b)/2,w=r-l,d=b-t;
    part(x,y-.016,z,w+.04,.042,d+.04,roof);
    for(const side of [t,b])part(x,y-.055,side,w,.13,.08,accent);
    for(const side of [l,r])part(side,y-.055,z,.08,.13,d,accent);
    if(y>=2.3)for(let i=l+.45;i<r;i+=1.58)part(i,y+.009,z,.031,.012,d-.22,shade);
  }
  for(const s of md.stairs)for(const {min:a,max:b} of steps(s)){
    const w=b.x-a.x,d=b.z-a.z,x=a.x+w/2,z=a.z+d/2;
    box(x,b.y/2,z,w,b.y,d,roof);
    const dx=s.dir.endsWith('x'),sign=s.dir[0]==='+'?-1:1;
    part(x+(dx?sign*w/2:0),b.y-.027,z+(dx?0:sign*d/2),dx?.08:w,.06,dx?d:.08,accent);
  }
  for(const [x,z,s,h,type,y=0] of md.crates){
    box(x,y+h/2,z,s,h,s,0xffffff,type?metal:crate);
    for(const a of [-1,1])for(const b of [-1,1]){
      part(x+a*(s/2-.05),y+h/2,z+b*(s/2-.05),.14,h+.024,.14,shade);
      part(x+a*(s/2-.05),y+h-.18,z+b*(s/2-.05),.16,.15,.16,accent);
    }
    for(const yy of [y+.06,y+h-.06])part(x,yy,z,s+.035,.105,s+.035,wood);
  }
  for(const [k,site] of Object.entries(md.sites)){
    const [l,t,r,b]=site.rect, x=(l+r)/2,z=(t+b)/2;
    const color=0xffcf73;
    const level=md.platforms.find(([x1,z1,x2,z2])=>x1<=l && x2>=r && z1<=t && z2>=b)?.[4]||0;
    for(const side of [l,r])part(side,level+.024,z,.14,.023,b-t,color,0,0,lit);
    for(const side of [t,b])part(x,level+.024,side,r-l,.023,.14,color,0,0,lit);
    for(const side of [t,b])for(let i=l+.5;i<r-.4;i+=1.6)
      part(i,level+.025,side+(side===t?.36:-.36),.7,.025,.13,color);
    const decal=new T.Mesh(new T.PlaneGeometry(5,5),new T.MeshBasicMaterial({map:maps.letter(k),transparent:true,depthWrite:false,toneMapped:false}));
    decal.rotation.x=-Math.PI/2;decal.position.set(site.plant[0],(site.plant[2]||0)+.032,site.plant[1]);scene.add(decal);
    if(md.id==='meridian'){
      const color={A:0xff765f,B:0x42f1dd,C:0xffbe55,D:0xc49aff}[k];
      const beacon=new T.TorusGeometry(3,.13,6,48);
      part(x,10,z,1,1,1,color,0,0,lit,beacon);
      part(x,10,z,3.3,1.8,.1,0xffffff,0,0,plaque(k));
      for(const sign of [-1,1])part(x+sign*3,10,z,.085,4,.085,color,0,0,lit);
    }
  }

  // 远景按区域塑造天际线，地标在可走区外。
  function landmark(x,z,h){
    if(sundial){
      part(x,h/2,z,10,h,10,plaster);
      part(x,h,z,11,.84,11,wood);
      part(x,h+3,z,7,6,7,roof);
      part(x,h+6,z,7.8,.36,7.8,accent);
      part(x,h+7,z,5,5,5,0x439695,0,0,solid,rock);
      part(x,h+11,z,.16,6,.16,accent);
    }else if(court){
      const stories=Math.max(2,Math.floor(h/4));
      for(let j=0;j<stories;j++){
        const y=4*j,w=11-j*.77;
        part(x,y+1.6,z,w,3.38,w,j%2?wood:plaster);
        part(x,y+2.09,z,w+.09,1.49,w+.09,0xffffff,0,0,pane);
        for(let k=0;k<4;k++)part(x,y+3.05+k*.33,z,w+4-k*1.6,.36,w+4-k*1.6,roof);
        part(x,y+2.91,z,w+4.06,.12,w+4.06,accent);
        for(const a of [-1,1])for(const b of [-1,1]){
          part(x+a*(w/2+1.94),y+3.51,z+b*(w/2+1.94),1.92,.31,.34,roof,0,a*.44);
        }
      }
      part(x,stories*4+2,z,.64,4,.64,accent,0,0,solid,cone);
    }else if(port){
      for(const a of [-1,1]){
        part(x+a*6,h/2,z,1.2,h,2.1,accent,0,a*.16);
        part(x+a*7,h*.96,z-.4,1.3,h*.84,1,wood,0,-a*.7);
      }
      part(x,h,z,39,1.5,2.4,accent);
      part(x-8,h+1.75,z,5.6,2.1,2.9,wood);
      part(x+3,h-1.9,z,3.1,2.4,2.8,0x306476);
      for(const side of [-1,1])part(x+13+side*1.5,h-4.6,z,.07,9,.07,wood);
      part(x+13,h-9,z,5.4,2.4,2.4,0xc04e33);
    }else if(ridge){
      part(x,h*.24,z,11,h*.7,10,0x657580,0,0,solid,rock);
      for(let i=0;i<4;i++)part(x-5+i*3,h*.8+rnd()*2,z,5,6,5,md.id==='iceberg'?0xeefaff:0x62776d,0,0,solid,rock);
      part(x,h+3,z,.42,12,.42,wood);
      part(x,h+7,z,4,.35,.4,wood);
      part(x,h+5.8,z,3,.3,.4,wood);
      part(x,h+9,z,.5,.5,.5,0xff735c,0,0,lit);
    }else{
      part(x,h/2,z,12,h,12,roof);
      for(let y=3;y<h-1;y+=3.3)part(x,y,z,12.25,2,12.25,0xffffff,0,0,pane);
      part(x,h-.4,z,12.3,.32,12.3,accent,0,0,lit);
      part(x,h+2,z,7,4,8,wood);
      part(x,h+6,z,.29,7,.29,shade);
    }
  }
  landmarks(md.id,{part,lit,solid,plaque,rnd});
  const night=md.id==='chongqing';
  if(night)scene.userData.transit=buildChongqing(scene,part,lit,texture,rnd);
  if(md.id==='meridian'){
    const hoop=new T.TorusGeometry(16,.22,8,72);
    for(const [y,r] of [[21,1],[21,.88],[21,.82]])part(0,y,-3,r,r,r,accent,0,0,lit,hoop);
    for(const sign of [-1,1]){
      part(sign*16,15,-3,.32,14,.32,wood);
      part(sign*15,14,-3,.16,9,.16,accent,0,0,lit);
    }
  }
  if(!night&&!cloud)for(let i=0;i<50;i++){
    const a=i*Math.PI*2/50;
    const r=135+rnd()*39,h=12+rnd()*(ridge?33:20);
    part(Math.cos(a)*r,0,Math.sin(a)*r,24+rnd()*21,h,34,0x698196,a,.16,solid,rock);
  }
  if(!night&&!cloud)for(const sign of [-1,1]){
    for(const x of [-56,9,54])landmark(x*sign,sign*88,(20+12*rnd())*(style==='city'?1.8:port?1.46:1));
    for(const z of [-43,28])landmark(sign*88,z,18+9*rnd());
  }
  if(!night&&!cloud)for(let i=0;i<64;i++){
    const x=(rnd()-.5)*123,z=(rnd()-.5)*118;
    const padding=style==='city'?6.8:1.4;
    if(md.open.some(([l,t,r,b])=>x>=l-padding&&x<=r+padding&&z>=t-padding&&z<=b+padding))continue;
    const h=4+rnd()*6;
    if(court||ridge){
      part(x,4+h*.23,z,.49,h*.53,.55,0x60483e,0,0,solid,pipe);
      if(ridge){
        for(let k=0;k<3;k++)part(x,4+h*(.42+k*.21),z,2.28-k*.36,h*.56,2.28-k*.36,k===2&&md.id==='iceberg'?0xf0fafa:0x39695e,0,0,solid,cone);
      }else{
        const pink=rnd()<.38;
        for(let k=0;k<7;k++)part(x+Math.cos(k)*1.6,4+h*.48+rnd()*1.6,z+Math.sin(k)*1.6,2.6,1.6,2.4,
          pink?(k%2?0xe97781:0xf4ada1):(k%2?0x417656:0x6a904d),k,.23,solid,rock);
      }
    }else if(port){
      part(x,4+h*.5,z,1.95,h,1.95,roof,0,0,solid,pipe);
      for(const k of [.85,.94])part(x,4+h*k,z,2.05,.31,2.05,accent,0,0,solid,pipe);
    }else landmark(x,z,h+4);
  }
  for(const {geo,mat,shadow,items} of batches.values()){
    const mesh=new T.InstancedMesh(geo,mat,items.length);
    items.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
    mesh.castShadow=shadow;mesh.receiveShadow=true;
    mesh.userData.detail=geo===pipe || geo===rock || geo===cone || mat===finishMat;
    mesh.matrixAutoUpdate=false;scene.add(mesh);
  }
}

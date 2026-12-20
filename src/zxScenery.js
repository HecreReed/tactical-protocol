import * as T from 'three';

const navy=0x121431,steel=0x414973,ice=0xdfedff,pink=0xff377f,cyan=0x4cfff5;
const hex=c=>'#'+c.toString(16).padStart(6,'0');

function paint(w,h,fn){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  fn(c.getContext('2d'),w,h);
  const t=new T.CanvasTexture(c);
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
  return t;
}

function type(g,text,x,y,size,color,width){
  g.fillStyle=color;
  g.font='900 '+size+'px "PingFang SC", "Microsoft YaHei", Arial, sans-serif';
  g.textAlign='center';g.textBaseline='middle';
  g.fillText(text,x,y,width);
}

function sign(text,fg=ice,bg=navy,ratio=6){
  return paint(128*ratio,128,(g,w,h)=>{
    g.fillStyle=hex(bg);g.fillRect(0,0,w,h);
    type(g,text,w/2,68,91,hex(fg),w*.94);
  });
}

function poster(variant){
  const wide=variant===0;
  return paint(wide?1536:512,wide?768:896,(g,w,h)=>{
    const bg=['#4925be','#ff3269','#06bfcb'][variant],bright=['#32ffe9','#ffe45b','#fff4bf'][variant];
    g.fillStyle=bg;g.fillRect(0,0,w,h);
    const x=wide?w*.7:w*.5,y=wide?h*.52:h*.41;
    g.save();g.translate(x,y);
    for(let i=0;i<32;i++){
      g.rotate(Math.PI/16);
      g.fillStyle=i%3?'#ffffff19':'#1f085538';
      g.beginPath();g.moveTo(0,0);g.lineTo(w*2,0);g.lineTo(w*2,w*.16);g.fill();
    }
    const disc=(x,y,r,c)=>{g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();};
    const rect=(x,y,w,h,r,c)=>{g.fillStyle=c;g.beginPath();g.roundRect(x,y,w,h,r);g.fill();};
    g.scale(wide?1.17:.77,wide?1.17:.77);
    disc(0,0,268,bright);disc(0,0,240,bg);
    g.rotate(variant===2?.18:-.17);
    const ink='#120e37';
    for(const d of [-1,1]){
      g.save();g.scale(d,1);g.translate(125,-99);g.rotate(.26);
      rect(-42,-132,86,185,38,ink);rect(-29,-120,60,135,28,'#ffffff');
      rect(-15,-104,32,97,16,'#ff4990');g.restore();
      rect(d*194-46,-33,92,111,26,ink);
      rect(d*194-34,-22,68,85,24,bright);
    }
    rect(-202,-147,404,304,103,ink);rect(-188,-133,376,276,90,'#dde6ff');
    rect(-187,-130,373,225,89,'#ffffff');rect(-163,-88,326,190,72,ink);
    for(const s of [-1,1]){
      g.save();g.translate(s*78,1);
      if((s<0&&variant===1)||variant===2){
        g.rotate(.785);rect(-12,-47,24,94,10,bright);rect(-47,-12,94,24,10,bright);
      }else rect(-20,-47,40,94,20,bright);
      g.restore();
    }
    rect(-32,53,64,10,5,'#ff578b');rect(-43,-117,86,13,6,'#7865ff');
    for(let i=0;i<3;i++){
      g.rotate(2.094);type(g,'✦',0,-263,92,'#ffffff',100);
    }
    g.restore();
    if(wide){
      g.save();g.transform(1,-.09,-.13,1,80,65);
      type(g,'ZX',304,297,443,'#120e37',660);type(g,'ZX',296,281,443,'#ffffff',660);
      type(g,'创 趣 无 界',314,520,107,bright,600);g.restore();
      type(g,'SHANGHAI    ✦    NANJING RD.   /   340',360,677,32,'#ffffff',666);
    }else{
      type(g,variant===1?'POP!':'PLAY',w*.5,h*.8,146,'#180e3b',w*.92);
      type(g,variant===1?'限 时 首 发':'周 末 开 麦',w*.5,h*.93,49,'#ffffff',w*.88);
    }
    for(let i=0;i<h;i+=5){g.fillStyle='#0e194121';g.fillRect(0,i,w,1);}
  });
}

export function buildZX(scene,md,steps,rnd){
  const batches=new Map(),plane=new T.PlaneGeometry(),cube=new T.BoxGeometry();
  const solid=new T.MeshStandardMaterial({roughness:.64});
  const light=new T.MeshBasicMaterial({toneMapped:false});
  function box(x,y,z,w,h,d,color,lit=false,rx=0){
    const mat=lit?light:solid;
    if(!batches.has(mat))batches.set(mat,[]);
    const m=new T.Matrix4().makeRotationX(rx).scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
    batches.get(mat).push([m,color]);
  }
  const screens=new Map();
  function screen(map,x,y,z,w,h,yaw=0,pitch=0){
    if(!screens.has(map))screens.set(map,new T.MeshBasicMaterial({map,toneMapped:false}));
    const panel=new T.Mesh(plane,screens.get(map));
    panel.position.set(x,y,z);panel.scale.set(w,h,1);panel.rotation.set(pitch,yaw,0,'YXZ');
    scene.add(panel);
  }
  const posters=[0,1,2].map(poster);
  const tile=paint(256,256,(g,w,h)=>{
    g.fillStyle='#878baa';g.fillRect(0,0,w,h);g.fillStyle='#666e95';
    g.fillRect(0,0,2,h);g.fillRect(0,0,w,2);
    for(let i=0;i<450;i++){
      g.fillStyle=i%2?'#ffffff19':'#1719321f';g.fillRect(rnd()*w,rnd()*h,2,2);
    }
  });
  // 以世界坐标铺砖，各块楼板的砖缝对齐。
  tile.wrapS=tile.wrapT=T.RepeatWrapping;
  const paving=new T.MeshStandardMaterial({map:tile,roughness:.43});
  const deck=(l,t,r,b,y,color)=>{
    const geo=new T.PlaneGeometry(r-l,b-t),uv=geo.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(l+uv.getX(i)*(r-l))/2,(t-uv.getY(i)*(b-t))/2);
    const m=new T.Mesh(geo,paving);m.rotation.x=-Math.PI/2;m.position.set((l+r)/2,y+.002,(b+t)/2);scene.add(m);
    box(m.position.x,y-.18,m.position.z,r-l,.35,b-t,steel);
    box(m.position.x,y-.346,m.position.z,r-l,.02,b-t,color,true);
  };
  deck(-24,-22,24,20,0,steel);
  for(const r of md.bridges)if(r[4]!==4.25)deck(...r,0x303658);
  deck(-26,20,26,46,4,steel);
  box(0,4.125,-2.5,10,.25,7,navy);
  box(0,4.13,1.01,10,.08,.03,cyan,true);
  for(const [l,t,r,b,h,y=0] of md.innerWalls){
    const x=(l+r)/2,z=(t+b)/2;
    box(x,y+h/2,z,r-l,h,b-t,h<1?navy:0x292b51);
    if(h<1)box(x,y+h-.09,z,r-l+.045,.07,b-t+.045,md.levels[y/4].color,true);
  }
  // 南京东路沿街屏幕、折线灯带和雨棚。
  const name=sign('百 联  ZX  创 趣 场',0xffffff,0x171435,10);
  const ticker=sign('   ✦   欢 迎 来 到 上 海     /     ZX   LIVE     +     今 日 应 援    19:00    ✦    在 南 京 东 路 见 ！',0xffed99,0x161335,28);
  ticker.wrapS=T.RepeatWrapping;
  box(0,17.9,20.32,47.8,20.7,.7,navy);
  for(let i=-23;i<=23;i++)box(i,18,20.75,.15,20,.32,steel);
  screen(name,0,26.7,21.2,25,2.92);
  screen(posters[0],0,18,21.18,28,13.6);
  for(const side of [-1,1]){
    const x=side*19.1;
    box(x,17.8,21,8.95,19,1,steel);
    screen(posters[side<0?1:2],x,18.1,21.55,8.6,16.9);
    for(const dx of [-4.5,4.5])box(x+dx,17.7,21.55,.14,19,.12,side<0?pink:cyan,true);
    box(side*9,5.7,20.05,7.8,3.4,.15,steel);
    screen(posters[0],side*9,5.7,20.14,6.9,3.2);
    for(const i of [5,13,19,23])box(i*side,5.7,20.1,.16,3.4,.22,ice,true);
    for(const i of [1,2,3])box(side*22.7,27+i*.35,21,1.7,.13,.15,cyan,true);
  }
  screen(ticker,0,10.16,21.65,28,1.34);
  box(0,7.8,21.12,48,.84,3.3,navy);
  for(const z of [20.5,21.35,22.68])box(0,7.37,z,48,.07,.09,ice,true);
  box(0,8.17,22.78,48,.095,.1,pink,true);
  screen(name,0,8.12,22.85,11.4,1.37);
  const street=sign('南京东路   EAST NANJING RD.',ice,0x1750ae,10);
  for(const side of [-1,1]){
    screen(street,side*21.45,6.4,20.05,4.4,.56);
    for(let i=0;i<5;i++){
      const h=18+rnd()*19,z=22+i*6;
      box(side*28,h/2+4,z,4,h,5.95,i%2?0x80768b:0x94809a);
      for(let row=0;row<h-3;row+=3.6){
        box(side*25.94,row+7,z,.26,.32,6,0x918791);
        for(const off of [-1.8,0,1.8])box(side*25.98,row+5.5,z+off,.1,2.24,1.28,rnd()<.36?0xffcc88:0x323353,true);
      }
      box(side*25.36,10,z,.6,.25,6,0xffca8c,true);
    }
    for(const dx of [5,13,19])box(side*dx,4.014,32,.1,.02,23,side>0?cyan:pink,true);
  }
  for(let i=-6;i<=6;i++){
    const h=18+rnd()*24;
    box(i*4,h/2+3,49,3.95,h,6,0x555875);
    for(let j=10;j<h;j+=3.2)box(i*4,j,45.97,2.9,1.6,.13,rnd()>.5?0xffcf90:navy,true);
  }
  // 各层橱窗与扶梯出入口。
  const directory=paint(512,768,(g,w,h)=>{
    g.fillStyle=hex(navy);g.fillRect(0,0,w,h);
    type(g,'ZX   /   楼层索引',256,65,50,'#ffffff',465);
    for(const [i,{label,name,color}] of md.levels.entries()){
      const y=690-i*88;
      g.fillStyle=hex(color);g.fillRect(20,y-30,8,60);
      type(g,label,83,y,43,hex(color),87);
      const site=Object.entries(md.sites).find(([,v])=>Math.round(v.plant[2]/4)===i);
      type(g,name,252,y,39,'#ffffff',223);
      if(site)type(g,site[0],443,y,42,'#ffda67',87);
    }
  });
  const shop=paint(512,256,(g,w,h)=>{
    g.fillStyle='#182344';g.fillRect(0,0,w,h);
    for(let r=0;r<3;r++){
      for(let i=0;i<14;i++){
        const x=i*36+6,y=r*82+8;
        g.fillStyle=['#ff6c93','#ffee99','#6bdbff','#9977ff','#fff7ef'][Math.floor(rnd()*5)];
        g.fillRect(x,y,31,68);g.fillStyle='#19294d';g.fillRect(x+3,y+5,25,40);
        g.fillStyle='#e5efff';g.fillRect(x+9,y+13,13,13);g.fillRect(x+6,y+28,19,12);
        g.fillRect(x+4,y+53,23,5);
      }
      g.fillStyle='#9feaff';g.fillRect(0,r*82+78,512,2);
    }
  });
  const vendors=paint(512,256,(g,w,h)=>{
    g.fillStyle='#edf7ff';g.fillRect(0,0,w,h);
    for(let i=0;i<4;i++){
      const x=128*i;
      g.fillStyle='#394475';g.fillRect(x+4,4,120,248);
      g.fillStyle=i%2?'#f64e82':'#54ddff';g.fillRect(x+8,8,112,129);
      for(let j=0;j<15;j++){
        g.fillStyle=['#fcde67','#f767ca','#9b8bff','#e9f4ff'][j%4];
        g.beginPath();g.arc(x+24+(j%5)*20,120-Math.floor(j/5)*23-rnd()*9,13,0,Math.PI*2);g.fill();
      }
      type(g,'◉',x+64,166,46,'#ffffff',80);g.fillStyle=hex(navy);g.fillRect(x+25,199,78,37);
    }
  });
  const arcade=paint(512,256,(g,w,h)=>{
    g.fillStyle='#100e2f';g.fillRect(0,0,w,h);
    for(let i=0;i<4;i++){
      const accent=i%2?'#ff5191':'#69f2ff',x=128*i;
      g.strokeStyle=accent;g.lineWidth=4;g.strokeRect(x+7,6,114,241);
      type(g,'BEAT 0'+(i+1),x+64,26,19,'white',95);
      g.fillStyle='#352f7e';g.fillRect(x+14,44,100,105);
      for(let j=0;j<5;j++){
        const a=x+19+j*19;
        g.fillStyle=accent;g.fillRect(a,50+rnd()*70,15,6);
        g.fillStyle='white';g.fillRect(a,133,15,4);
      }
      type(g,'◉   ◉',x+64,177,26,accent,85);
      type(g,'＋  PLAY  ＋',x+64,219,14,'white',87);
    }
  });
  const skyline=paint(1024,256,(g,w,h)=>{
    const grad=g.createLinearGradient(0,0,0,h);
    grad.addColorStop(0,'#241656');grad.addColorStop(.7,'#cb52b2');grad.addColorStop(1,'#ffba88');
    g.fillStyle=grad;g.fillRect(0,0,w,h);
    for(let i=0;i<140;i++){
      g.fillStyle='#fff9d6';g.fillRect(rnd()*w,rnd()*155,2,2);
    }
    g.fillStyle='#ffd7a6';g.beginPath();g.arc(637,120,70,0,7);g.fill();
    for(let x=0;x<w;x+=23){
      const y=113+rnd()*103;
      g.fillStyle='#251e51';g.fillRect(x,y,22,h-y);
      for(let j=y+6;j<h;j+=9){
        g.fillStyle=rnd()<.5?'#ae78ff':'#ffc2bf';g.fillRect(x+4,j,10,2);
      }
    }
    g.fillStyle='#142449';g.fillRect(370,4,5,240);g.fillRect(365,68,15,170);
    for(const [y,r] of [[42,9],[95,23],[164,35]]){
      g.fillStyle='#ff619c';g.beginPath();g.arc(373,y,r,0,7);g.fill();
    }
    type(g,'SHANGHAI   /   NIGHT WALK',794,50,24,'white',375);
  });
  const stage=paint(1024,256,(g,w,h)=>{
    g.fillStyle='#120d32';g.fillRect(0,0,w,h);
    for(let i=0;i<80;i++){
      const n=2+Math.floor(9*(.5+.5*Math.sin(i*.48))*rnd());
      for(let j=0;j<n;j++){
        g.fillStyle=['#ff4c99','#ffaf56','#98f8ff'][Math.floor(j/4)];
        g.fillRect(i*13,240-j*16,10,12);
      }
    }
    type(g,'✦     Z X    L I V E     ✦',w/2,61,64,'white',780);
  });
  const workshop=paint(512,256,(g,w,h)=>{
    g.fillStyle='#182d5b';g.fillRect(0,0,w,h);
    g.fillStyle='#6388c038';
    for(let i=0;i<w;i+=16){g.fillRect(i,0,1,h);g.fillRect(0,i,w,1);}
    for(let i=0;i<3;i++){
      g.save();g.translate(84+i*171,127);
      g.strokeStyle=['#b4eeff','#ffde8c','#f8b5fc'][i];g.lineWidth=3;
      g.strokeRect(-25,-80,50,40);g.strokeRect(-34,-34,68,58);
      g.strokeRect(-17,-67,34,10);
      for(const d of [-1,1]){
        g.strokeRect(24*d-13,31,26,51);g.strokeRect(52*d-12,-37,24,70);
      }
      type(g,'ZX   /   TYPE 0'+(i+1),0,106,14,'white',139);g.restore();
    }
  });
  const exhibits=[vendors,shop,arcade,workshop,shop,skyline,stage];
  for(const [i,{y,label,name,color}] of md.levels.entries()){
    const id=sign(label+'  /  '+name,navy,color,7);
    for(const side of [-1,1]){
      const f=side===1?-Math.PI/2:Math.PI/2;
      screen(id,side*23.54,y+2,0,9,1.46,f);
      for(const z of [-16,16]){
        screen(exhibits[i],side*23.53,y+1.43,z,6.4,2.63,f);
        screen(id,side*23.54,y+3.14,z,6.4,.7,f);
      }
      for(const x of [side*17,side*6]){
        screen(exhibits[i],x,y+1.48,-21.46,10.1,2.75);
        for(const dx of [-5.13,5.13]){
          box(x+dx,y+1.65,-21.52,.21,3.3,.32,steel);
          box(x+dx,y+1.65,-21.33,.075,3.18,.035,color,true);
        }
        box(x,y+3.17,-21.48,10.15,.44,.22,color,true);
        if(i!==1)screen(posters[x<0?1:2],x,y+1.76,19.56,2.04,3.4,Math.PI);
      }
      box(side*11.6,y+3.49,0,.14,.06,38,ice,true);
      box(side*20.4,y+3.49,0,.1,.07,36,color,true);
      for(const z of [-18.7,-9.5,9.5,17.8]){
        box(side*10.5,y+3.5,z,20,.07,.11,ice,true);
        box(side*10.5,y+3.46,z+.22,20,.08,.047,color,true);
      }
      if(i>1){
        box(0,y-.16,side*7.98,16,.1,.06,color,true);
        box(side*7.98,y-.16,0,.06,.1,16,color,true);
        screen(id,side*5,y+.49,-7.97,5.48,.76);
        screen(id,-side*5,y+.49,7.97,5.48,.76,Math.PI);
      }
    }
    screen(id,0,y+1.74,-21.32,8,1.69);
    if(i===6){
      for(let j=0;j<14;j++){
        box(10.5,24.016,-20+j*.44,9,.018,.07,j%2?pink:cyan,true);
      }
    }
    for(const d of [-1,1]){
      for(const offset of [0,.28]){
        box(d*(10+offset),y+.017,0,.05,.018,16,color,true);
        box(0,y+.017,d*(8.7+offset),20,.018,.045,color,true);
      }
    }
  }
  for(const {name,from:[x,z,y],to:[r,b]} of md.sightlines){
    const across=x!==r, tint=md.levels[y/4].color;
    const plate=sign(name+'   /   '+(r-x+b-z)+' M',navy,tint,7);
    for(const d of [-1,1]){
      const cx=(x+r)/2,cz=(z+b)/2;
      if(across)box(cx,y+.016,z+d*1.32,r-x,.016,.055,tint,true);
      else box(x+d*1.32,y+.016,cz,.055,.016,b-z,tint,true);
      screen(plate,cx+d*(r-x)*.46,y+3.13,cz+d*(b-z)*.46,3.94,.57,across?-d*Math.PI/2:d>0?Math.PI:0);
      for(let i=-14;i<=14;i+=2){
        box(cx+(across?i:d*1.14),y+.016,cz+(across?d*1.14:i),across?.6:.12,.017,across?.12:.6,ice,true);
      }
    }
  }
  for(const x of [-9,9])screen(directory,x,5.74,19.55,2.1,3.16,Math.PI);
  for(const s of md.stairs){
    const x=(s.x1+s.x2)/2,d=s.dir==='+z'?1:-1;
    const tint=md.levels[1+s.base/4].color;
    for(const {min:a,max:b} of steps(s)){
      box(x,(a.y+b.y)/2,(a.z+b.z)/2,4,b.y-a.y,b.z-a.z,0x354368);
      box(x,b.y+.007,(a.z+b.z)/2-d*(b.z-a.z)*.44,3.76,.016,.064,0xffd46c,true);
    }
    for(const side of [-1,1]){
      const slope=-d*Math.atan(1/3);
      box(x+side*1.96,s.base+2.47,0,.1,.8,12.58,steel,false,slope);
      box(x+side*1.96,s.base+2.93,0,.14,.08,12.64,tint,true,slope);
    }
    const arrow=sign('▲  '+md.levels[1+s.base/4].label,navy,tint,3);
    screen(arrow,x,s.base+.035,-d*7.32,2.55,.97,d>0?Math.PI:0,-Math.PI/2);
  }
  for(const [x,z,size,h,tone,y] of md.crates){
    const c=md.levels[Math.round(y/4)].color;
    box(x,y+h/2,z,size,h,size,tone?navy:steel);
    box(x,y+h-.07,z,size+.02,.09,size+.02,c,true);
    for(const side of [-1,1]){
      screen(exhibits[Math.round(y/4)],x,y+h*.49,z+side*(size/2+.01),size*.94,h*.8,side===1?0:Math.PI);
      box(x+side*size*.47,y+h*.5,z,.07,h*.84,size+.04,c,true);
      box(x+side*(size/2+.01),y+h*.42,z,.04,.09,size*.82,c,true);
      if(y===8 || y===0){
        for(let j=0;j<4;j++){
          box(x+(j-1.5)*size*.238,y+h*.36,z+side*(size/2+.05),size*.205,.08,.16,steel);
          box(x+(j-1.5)*size*.238,y+h*.36+.05,z+side*(size/2+.09),.08,.045,.06,c,true);
        }
      }
    }
  }
  for(const [key,{rect:[l,t,r,b],plant:[x,z,y]}] of Object.entries(md.sites)){
    const gold=0xffce59;
    for(const xx of [l,r])box(xx,y+.025,(t+b)/2,.12,.025,b-t,gold,true);
    for(const zz of [t,b])box((l+r)/2,y+.025,zz,r-l,.025,.12,gold,true);
    const badge=sign(key,navy,gold,1);
    screen(badge,x,y+.035,z,2.8,2.8,0,-Math.PI/2);
    screen(badge,x,y+1.6,-21.33,2.5,2.5);
  }
  // 六楼天幕和悬空机偶。
  box(0,28.7,-1,48,.4,42,navy);
  for(let i=-7;i<=7;i++){
    box(i,28.41,0,.94,.1,15,i%3?0x6361bd:0xa1d8ff,true);
    box(0,28.29,i,15,.1,.09,ice,true);
  }
  for(const d of [-1,1]){
    for(const k of [-5,5]){
      box(0,11.74,k*.38,16,.12,.12,cyan,true);
      box(k*.38,19.74,0,.12,.12,16,pink,true);
      box(d*5,27.97,k,.15,1,.15,steel);
    }
  }
  for(let i=0;i<3;i++){
    const halo=new T.Mesh(new T.TorusGeometry(4.4+i*.86,.069,6,64),new T.MeshBasicMaterial({color:i===1?pink:cyan,toneMapped:false}));
    halo.rotation.x=Math.PI/2;halo.position.y=26.4+i*.45;scene.add(halo);
  }
  const mascot=new T.Group();scene.add(mascot);
  const sphere=new T.SphereGeometry(1,24,16);
  function pod(x,y,z,w,h,d,color){
    const shell=color===ice||color===pink;
    const material=shell?new T.MeshStandardMaterial({color,roughness:.42,emissive:color,emissiveIntensity:.28}):
      new T.MeshBasicMaterial({color,toneMapped:false});
    const mesh=new T.Mesh(sphere,material);
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mascot.add(mesh);return mesh;
  }
  pod(0,0,0,2.15,1.53,1.54,ice);
  for(const side of [-1,1]){
    pod(side*1.04,1.49,0,.53,1.18,.42,ice).rotation.z=-side*.26;
    pod(side*1.04,1.49,.19,.35,.97,.32,pink).rotation.z=-side*.26;
    pod(side*2,0,0,.51,.73,.7,pink);
    pod(side*2.32,0,0,.25,.49,.49,navy);
    pod(side*2.54,0,0,.07,.28,.28,cyan);
    pod(0,0,side*.88,1.86,1.08,.82,navy);
    for(const s of [-1,1])pod(s*.77,.06,side*1.61,.185,.48,.13,cyan);
    pod(0,-.46,side*1.63,.32,.068,.1,pink);
  }
  scene.userData.transit=t=>{
    ticker.offset.x=(t*.048)%1;
    mascot.position.y=16.04+.16*Math.sin(t*1.3);
    mascot.rotation.y=.29*Math.sin(t*.74);
  };
  scene.userData.transit(0);
  for(const [material,items] of batches){
    const mesh=new T.InstancedMesh(cube,material,items.length);
    items.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,new T.Color(c));});
    scene.add(mesh);
  }
}

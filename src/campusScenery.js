import * as T from 'three';

export function buildCampus(scene,md,{part,box,solid,lit,texture,rnd,rock}){
  const {stations,loop,ponds,pavilions,trams,islands}=md.campus;
  const cream=0xffedc7,brick=0xb45e42,teal=0x226b68,slate=0x35475a,red=0xd73322,gold=0xffc65b;
  const cyl=new T.CylinderGeometry(.5,.5,1,16),globe=new T.SphereGeometry(.5,20,12);
  const post=(x,y,z,d,h,col)=>part(x,y,z,d,h,d,col,0,0,solid,cyl);
  const panel=(x,y,z,w,h,map,yaw=0)=>{
    const face=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,toneMapped:false}));
    face.position.set(x,y,z);face.rotation.y=yaw;scene.add(face);
  };
  function label(title,sub,bg='#174945'){
    return texture(512,160,(g,w,h)=>{
      g.fillStyle=bg;g.fillRect(0,0,w,h);g.strokeStyle='#efd198';g.lineWidth=4;g.strokeRect(7,7,w-14,h-14);
      g.textAlign='center';g.fillStyle='#fffaf0';g.font='900 70px sans-serif';g.fillText(title,w/2,84,454);
      g.font='bold 24px Arial';g.fillStyle='#ffda8d';g.fillText(sub,w/2,130,468);
    });
  }
  // 立面按开间铺砖，圆拱窗在同一批次内复用。
  function bay(wall,arch){
    const tex=texture(256,320,(g,w,h)=>{
      g.fillStyle=wall;g.fillRect(0,0,w,h);
      for(let i=0;i<32;i++)for(let j=-1;j<9;j++){
        g.fillStyle=rnd()<.5?'#ffffff14':'#381b0812';g.fillRect(j*32+i%2*16,i*10,30,9);
      }
      g.beginPath();g.moveTo(44,266);g.lineTo(44,130);
      if(arch)g.arc(128,130,84,Math.PI,Math.PI*2);
      else{g.lineTo(44,51);g.lineTo(212,51);g.lineTo(212,130);}
      g.lineTo(212,266);g.closePath();
      g.lineWidth=26;g.strokeStyle='#f5dfb8';g.stroke();
      const sky=g.createLinearGradient(0,45,0,264);
      sky.addColorStop(0,'#91bac6');sky.addColorStop(.53,'#3d676f');sky.addColorStop(1,'#173043');
      g.fillStyle=sky;g.fill();g.lineWidth=8;g.strokeStyle='#594232';g.stroke();
      g.fillStyle='#a7d4de66';g.fillRect(51,142,153,8);
      g.fillStyle='#f6e4c1';g.fillRect(125,55,6,207);g.fillRect(45,128,164,6);g.fillRect(45,209,164,5);
      g.fillRect(24,269,208,14);g.fillRect(0,304,256,10);
      g.fillStyle='#46352466';g.fillRect(27,283,202,6);
    });
    return new T.MeshStandardMaterial({map:tex,roughness:.65});
  }
  const bays=[bay('#c56a49',true),bay('#f0d9ab',true),bay('#fff4db',false)];
  const tile=0x9d3c2d;
  function building(l,t,r,b,h,kind){
    const x=(l+r)/2,z=(t+b)/2,w=r-l,d=b-t,c=kind===0?brick:cream,roof=kind===2?slate:tile;
    box(x,h/2,z,w,h,d,c);
    const floors=Math.max(1,Math.round(h/3.9)),height=h/floors;
    for(const sign of [-1,1]){
      for(const side of [false,true]){
        const len=side?d:w,count=Math.max(1,Math.round(len/3.1));
        for(let i=0;i<count;i++)for(let j=0;j<floors;j++){
          const u=(i+.5)*len/count-len/2;
          part(x+(side?sign*(w/2+.025):u),height*(j+.5),z+(side?u:sign*(d/2+.025)),
            len/count,height,.04,0xffffff,side?Math.PI/2:0,0,bays[kind]);
        }
      }
      for(const a of [-1,1])part(x+sign*(w/2-.16),h/2,z+a*(d/2-.16),.47,h,.47,cream);
    }
    part(x,.21,z,w+.16,.42,d+.16,0x8c8071);
    part(x,h-.12,z,w+.64,.26,d+.64,cream);
    for(let k=0;k<7;k++)part(x,h+.1+k*.23,z,w+1-k*.52,.25,(d+.94)*(1-k/7),roof);
    part(x,h+1.64,z,w-2,.21,.35,kind===2?slate:brick);
    if(kind!==2)part(x+w*.29,h+1.43,z+.7,.63,1.4,.76,brick);
  }
  for(const [i,p] of pavilions.entries())building(...p,p[0]>=38?2:i%2);
  for(const [l,t,r,b,h] of md.campus.walls){
    const x=(l+r)/2,z=(t+b)/2;
    box(x,h/2,z,r-l,h,b-t,h<3?0x789065:cream);
    part(x,h-.11,z,r-l+.15,.22,b-t+.15,h<3?0x436237:slate);
    part(x,.19,z,r-l+.08,.38,b-t+.08,0x716554);
    for(const s of [-1,1])part(x+s*(r-l-.18)/2,h/2,z,.25,h,.23,0x80513e);
  }
  // 以连续裙楼封边，塔钟和穹顶分别标识西院、东岸。
  for(const s of [-1,1]){
    for(let i=-4;i<=4;i++){
      const x=i*14.2;
      building(x-7,-s*49-6,x+7,-s*49+6,7+Math.floor(rnd()*3)*3,x>37?2:i%2?0:1);
    }
    for(let i=-3;i<=3;i++)building(68*s-6,i*12-6,68*s+6,i*12+5.9,7+rnd()*5,s>0?2:0);
    for(const axis of [false,true]){
      const x=axis?s*61:0,z=axis?0:s*42;
      part(x,2,z,axis?.2:122,4,axis?84:.2,0xb29977);
      part(x,3.9,z,axis?.55:122,.28,axis?84:.55,cream);
      for(let i=-40;i<=40;i+=4)part(x+(axis?0:i),2,z+(axis?i:0),.39,4,.39,cream);
    }
  }
  const clock=texture(256,256,(g,w,h)=>{
    g.fillStyle='#244748';g.fillRect(0,0,w,h);g.translate(128,128);g.fillStyle='#fff2ce';
    g.beginPath();g.arc(0,0,114,0,7);g.fill();g.fillStyle='#433531';
    for(let i=0;i<12;i++){g.rotate(Math.PI/6);g.fillRect(-4,-106,8,18);}
    g.rotate(.93);g.fillRect(-4,-82,8,92);g.rotate(-2);g.fillRect(-6,-58,12,64);
  });
  box(-44,14,-30,5,14,5,brick);
  for(const y of [10,16,21])part(-44,y,-30,5.65,.38,5.65,cream);
  for(let j=0;j<4;j++){
    const a=j*Math.PI/2;
    panel(-44+2.52*Math.sin(a),18.5,-30+2.52*Math.cos(a),3.6,3.6,clock,a);
  }
  part(-44,24,-30,8,6.2,8,teal,Math.PI/4,0,solid,new T.ConeGeometry(.5,1,4));
  post(-44,27,-30,.19,3,gold);
  post(28,13,-31,8,4,cream);
  post(28,14.82,-31,8.45,.4,gold);
  part(28,15,-31,8.2,8.4,8.2,teal,0,0,solid,globe);
  post(28,19.5,-31,.52,1.6,gold);

  // 水面仅没过脚踝，桥下可穿行。
  const water=texture(1024,768,(g,w,h)=>{
    const wash=g.createLinearGradient(0,0,0,h);
    wash.addColorStop(0,'#267178');wash.addColorStop(.5,'#55b1b3');wash.addColorStop(1,'#238693');
    g.fillStyle=wash;g.fillRect(0,0,w,h);
    for(let i=0;i<5900;i++){
      g.fillStyle=i%3?'#baf9ed54':'#14496547';
      g.fillRect(rnd()*w,rnd()*h,2+rnd()*40,.6+rnd()*3);
    }
  });
  const lake=new T.MeshStandardMaterial({map:water,roughness:.31});
  for(const [l,t,r,b] of ponds){
    part((l+r)/2,.047,(t+b)/2,r-l,.086,b-t,0xffffff,0,0,lake);
    for(const x of [l,r])part(x,.055,(t+b)/2,.22,.11,b-t,0xe4cb9e);
    for(const z of [t,b])part((l+r)/2,.055,z,r-l,.11,.22,0xe4cb9e);
    for(let i=0;i<48;i++){
      const x=l+.5+rnd()*(r-l-1),z=t+.5+rnd()*(b-t-1);
      part(x,.099,z,.2+rnd()*1.6,.009,.035,0xadf3e6,rnd()*.2,0,lit);
    }
  }
  function tree(x,y,z,h,pink){
    post(x,y+h*.39,z,.36,h*.78,0x614132);
    const colors=pink?[0xf78e92,0xffb6b8,0xffcebf]:[0x50793b,0x749939,0x9fbc54];
    for(let j=0;j<8;j++){
      const a=j*2.41,r=j<6?1.52:.38;
      part(x+Math.cos(a)*r,y+h+rnd()*.6-r*.6,z+Math.sin(a)*r,1.98,1.42,1.63,colors[j%3],a,.28,solid,rock);
    }
  }
  for(const [i,[l,t,r,b]] of islands.entries()){
    const x=(l+r)/2,z=(t+b)/2;
    box(x,.54,z,r-l,1.08,b-t,0xb49f7f);
    part(x,1.24,z,r-l+.1,.42,b-t+.1,0x4a753b);
    tree(x,1.45,z,4+rnd()*1.8,i===1||i===3||i===5);
    for(const side of [-1,1]){
      part(x,.95,z+side*(b-t)/2,r-l+.06,.18,.14,cream);
      part(x+side*(r-l)/2,.95,z,.14,.18,b-t,cream);
    }
    for(let n=0;n<16;n++)part(l+rnd()*(r-l),1.51,t+rnd()*(b-t),.36,.25,.32,n%4?0x8fba52:0xffda86,n,0,solid,rock);
  }
  for(const s of [-1,1]){
    for(let x=-57;x<=57;x+=8)tree(x,4,43*s,3+rnd()*4,x<-25&&s>0);
    for(let z=-38;z<40;z+=9)tree(62*s,4,z,3+rnd()*4,s<0);
  }
  // 彩虹桥的侧拱沿桥面外缘排布，保留桥下净空。
  for(const z of [-2.06,2.06]){
    for(let j=0;j<23;j++){
      const x=-37.5+j;
      part(x,2.85,z,1,.35,.16,[red,0xef932d,gold,0x399c83,0x5395c0,0x7763a7][Math.floor(j/4)]);
    }
    for(let i=0;i<24;i++){
      const x=i-11.5;
      part(x-26.5,3.22+3.5*(1-(x/12)**2),z,1.22,.23,.23,red,0,Math.atan(-7*x/144));
      if(i%2===0)part(x-26.5,3.1+1.75*(1-(x/12)**2),z,.05,3.5*(1-(x/12)**2),.05,cream);
    }
  }
  // 道床、线路和站牌共用一组坐标。
  for(const [i,[x,z]] of loop.entries()){
    const [xx,zz]=loop[(i+1)%loop.length],dx=xx-x,dz=zz-z,n=Math.hypot(dx,dz),yaw=-Math.atan2(dz,dx);
    part(x+dx/2,.006,z+dz/2,n,.012,2.72,0x938378,yaw);
    for(const side of [-.79,.79])part(x+dx/2-dz/n*side,.031,z+dz/2+dx/n*side,n+.72,.04,.095,slate,yaw);
    for(let k=.3;k<n;k+=.72)part(x+dx*k/n,.016,z+dz*k/n,.16,.012,2.28,0x635346,yaw);
  }
  for(const [name,x,z] of stations){
    const side=Math.abs(x)>50,yaw=side?Math.PI/2:0;
    const map=label(name,'LIANQIU  •  LAKE LINE');
    part(x,4.42,z,5.4,.25,3.93,teal,yaw);
    part(x,4.24,z,5.23,.13,3.85,gold,yaw);
    for(const s of [-1,1]){
      const dx=side?s*1.75:0,dz=side?0:s*1.75;
      panel(x+dx,3.65,z+dz,3.45,1.08,map,yaw+(s<0?Math.PI:0));
      for(const d of [-2.41,2.41])post(x+dx+(side?0:d),2.16,z+dz+(side?d:0),.13,4.32,teal);
    }
  }
  const route=label('练 秋 湖','LAKE  LOOP     08','#243941');
  for(const [x,z] of trams){
    box(x,1.66,z,10,2.86,2.7,red);
    part(x,.28,z,10.26,.26,2.78,slate);
    for(const a of [-1,1]){
      part(x+a*2.61,3.4,z,1.91,.28,1.44,slate);
      for(let i=0;i<7;i++)part(x+a*2.61-.78+i*.26,3.55,z,.12,.05,1.4,cream);
      part(x+a*.66,3.95,z,1.94,.075,.81,slate,0,-a*.75);
    }
    part(x,4.6,z,.58,.07,2,slate);
    part(x,2.16,z,10.04,1.34,2.75,cream);
    part(x,3.06,z,10.12,.36,2.84,0x883126);
    part(x,3.25,z,9.56,.13,2.39,cream);
    for(const s of [-1,1]){
      part(x,1.15,z+s*1.36,10,.082,.045,gold);
      for(let j=-4;j<=4;j++){
        part(x+j*1.075,2.14,z+s*1.385,.92,1.02,.04,slate);
        part(x+j*1.075,2.38,z+s*1.409,.87,.45,.025,0x548797);
      }
      for(const d of [-1,1]){
        const door=x+d*3.22;
        part(door,1.03,z+s*1.4,.95,1.06,.064,0xa1241d);
        part(door,1.56,z+s*1.435,.06,2.17,.046,cream);
        part(door,.43,z+s*1.46,1.06,.1,.14,slate);
        part(x+s*5.06,1.03,z+d*1.08,.12,1.27,.07,gold);
      }
      part(x+s*5.06,2.1,z,.07,1.02,2.26,slate);
      part(x+s*5.09,1,z,.11,.29,.69,slate);
      part(x+s*5.14,.49,z,.26,.13,2.44,cream);
      panel(x+s*5.13,2.91,z,1.62,.5,route,s*Math.PI/2);
      part(x+s*5.11,2.1,z,.04,1.02,.08,cream);
      for(const d of [-1,1]){
        part(x+s*5.05,1,z+d*.83,.15,.31,.31,0xffd77e,0,0,lit,globe);
        part(x+s*3.2,.35,z+d*1.26,.82,.76,.22,slate,0,Math.PI/2,solid,globe);
      }
    }
  }
  panel(.5,2.24,28.02,4.68,1.46,label('华为练秋湖','LIANQIU LAKE   /   SHANGHAI'));
  panel(-40,2.26,-11.96,3.12,1.04,label('A  红豆庭院','RED BEAN COURT','#88392b'));
  panel(44,2.18,-4.97,3.41,1.12,label('B  水镇','WATER TOWN','#88392b'));
}

import * as T from 'three';

export function buildCampus(scene,md,{part,box,solid,lit,texture,rnd,rock}){
  const {east,south,stations,loop,ponds,pavilions,trams,islands,props,halls}=md.campus;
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
  function building(l,t,r,b,h,kind,base=0){
    const x=(l+r)/2,z=(t+b)/2,w=r-l,d=b-t,c=kind===0?brick:cream,roof=kind===2?slate:tile;
    box(x,(base+h)/2,z,w,h-base,d,c);
    const floors=Math.max(1,Math.round((h-base)/3.9)),height=(h-base)/floors;
    for(const sign of [-1,1]){
      for(const side of [false,true]){
        const len=side?d:w,count=Math.max(1,Math.round(len/3.1));
        for(let i=0;i<count;i++)for(let j=0;j<floors;j++){
          const u=(i+.5)*len/count-len/2;
          part(x+(side?sign*(w/2+.025):u),base+height*(j+.5),z+(side?u:sign*(d/2+.025)),
            len/count,height,.04,0xffffff,side?Math.PI/2:0,0,bays[kind]);
        }
      }
      for(const a of [-1,1])part(x+sign*(w/2-.16),(base+h)/2,z+a*(d/2-.16),.47,h-base,.47,cream);
    }
    part(x,base+.21,z,w+.16,.42,d+.16,0x8c8071);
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
    for(let i=-5;i<=5;i++){
      const x=i*15;
      building(x-7.45,-s*(south+7)-6,x+7.45,-s*(south+7)+6,7+Math.floor(rnd()*3)*3,x>50?2:i%2?0:1);
    }
    for(let i=-5;i<=5;i++)building((east+7)*s-6,i*12-6,(east+7)*s+6,i*12+5.9,7+rnd()*5,s>0?2:0);
    for(const axis of [false,true]){
      const x=axis?s*east:0,z=axis?0:s*south,extent=axis?south:east;
      part(x,2,z,axis?.2:2*east,4,axis?2*south:.2,0xb29977);
      part(x,3.9,z,axis?.55:2*east,.28,axis?2*south:.55,cream);
      for(let i=-extent;i<=extent;i+=4)part(x+(axis?0:i),2,z+(axis?i:0),.39,4,.39,cream);
    }
  }
  const clock=texture(256,256,(g,w,h)=>{
    g.fillStyle='#244748';g.fillRect(0,0,w,h);g.translate(128,128);g.fillStyle='#fff2ce';
    g.beginPath();g.arc(0,0,114,0,7);g.fill();g.fillStyle='#433531';
    for(let i=0;i<12;i++){g.rotate(Math.PI/6);g.fillRect(-4,-106,8,18);}
    g.rotate(.93);g.fillRect(-4,-82,8,92);g.rotate(-2);g.fillRect(-6,-58,12,64);
  });
  box(-60,14,-40,5,14,5,brick);
  for(const y of [10,16,21])part(-60,y,-40,5.65,.38,5.65,cream);
  for(let j=0;j<4;j++){
    const a=j*Math.PI/2;
    panel(-60+2.52*Math.sin(a),18.5,-40+2.52*Math.cos(a),3.6,3.6,clock,a);
  }
  part(-60,24,-40,8,6.2,8,teal,Math.PI/4,0,solid,new T.ConeGeometry(.5,1,4));
  post(-60,27,-40,.19,3,gold);
  post(44,13,-41,8,4,cream);
  post(44,14.82,-41,8.45,.4,gold);
  part(44,15,-41,8.2,8.4,8.2,teal,0,0,solid,globe);
  post(44,19.5,-41,.52,1.6,gold);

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
  // 东岸展馆的地面标线沿直道延伸。
  const copper=0xb76f39,ink=0x164347,stone=0xd9cdb9;
  const brass=new T.MeshStandardMaterial({metalness:.28,roughness:.29});
  const fineRing=new T.TorusGeometry(1,.058,8,64);
  const inlay=new T.TorusGeometry(1,.012,6,64).rotateX(Math.PI/2);
  const marker=label('双 湖 广 场','TWIN LAKES   /   PLAZA');
  const wayfinding=[-1,1].map(side=>texture(512,256,(g,w,h)=>{
    g.fillStyle='#133d43';g.fillRect(0,0,w,h);
    g.fillStyle='#eece8a';g.fillRect(0,0,w,9);g.fillRect(0,246,w,10);
    g.textAlign='center';g.font='bold 34px sans-serif';g.fillText('双湖广场   /   PLAZA',256,54);
    g.font='bold 48px sans-serif';g.fillStyle='#fff6dc';
    g.fillText(side>0?'←  A    红豆庭院':'红豆庭院    A  →',256,125);
    g.fillText(side>0?'水镇    B  →':'←  B    水镇',256,206);
    g.fillStyle='#76ada2';g.fillRect(36,151,440,2);
  }));
  // 书局、车站和水巷共用环线海报，长墙上用色块区分东西两岸。
  const posters=['#ad4832','#28465f','#11675f'].map((color,i)=>new T.MeshBasicMaterial({
    toneMapped:false,map:texture(512,256,(g,w,h)=>{
      g.fillStyle=color;g.fillRect(0,0,w,h);
      g.fillStyle='#ffdc8b';g.beginPath();g.arc(382,101,63,0,7);g.fill();
      g.fillStyle='#fff2d7';g.font='bold 56px sans-serif';
      g.fillText(['西 岸','双 湖','东 岸'][i],30,81);
      g.font='bold 19px Arial';g.fillText(['A   /   RAINBOW BRIDGE','LAKE   /   TRAM LOOP','B   /   WATER TOWN'][i],32,117);
      g.fillStyle='#183844';g.fillRect(0,205,w,51);
      for(let n=0;n<6;n++){
        const x=227+n*52,y=156-(n%3)*22;
        g.fillRect(x,y,49,205-y);
        g.fillStyle='#ffe9b6';
        for(let j=0;j<3;j++)g.fillRect(x+j*13+7,y+10,8,14);
        g.fillStyle='#183844';
      }
      g.strokeStyle='#ffdaa4';g.lineWidth=7;g.beginPath();
      g.moveTo(0,206);g.quadraticCurveTo(150,103,300,206);g.lineTo(w,206);g.stroke();
      for(let n=0;n<14;n++)g.fillRect(n*21+5,206-Math.sin(n*.225)*47,6,49);
      g.fillStyle='#7abeb5';
      for(let j=0;j<3;j++)for(let k=0;k<10;k++)g.fillRect(k*59-j*12,217+j*14,28,3);
    })
  }));
  const cafe=new T.MeshBasicMaterial({toneMapped:false,map:texture(512,256,(g,w,h)=>{
    g.fillStyle='#234944';g.fillRect(0,0,w,h);
    g.strokeStyle='#f1cc84';g.lineWidth=5;g.strokeRect(10,10,w-20,h-20);
    g.beginPath();g.arc(155,137,22,0,7);g.stroke();
    g.fillStyle='#fff1c5';g.fillRect(46,195,133,7);
    g.beginPath();g.arc(110,132,53,0,Math.PI);g.fill();g.fillRect(57,106,106,28);
    for(const x of [89,110,131]){
      g.beginPath();g.moveTo(x,86);g.bezierCurveTo(x+16,70,x-16,61,x,46);g.stroke();
    }
    g.font='bold 39px sans-serif';g.fillText('湖 畔 咖 啡',211,81);
    g.font='23px sans-serif';
    for(const [i,line] of ['浓缩    ESPRESSO','拿铁    LATTE','冰滴    COLD BREW'].entries())g.fillText(line,214,126+i*38);
  })});
  // 门楣和隔墙从碰撞轮廓生成，门内往两侧看能分清 A、B 方向。
  for(const {name,kind,height,rect,ceiling,shell,partitions,doors} of halls){
    const [l,t,r,b]=rect,x=(l+r)/2,z=(t+b)/2,w=r-l,d=b-t;
    const trim=[0x8c3b26,0x284454,teal][kind],plaster=[0xe6b792,0xf6dfb6,0xe3e5d5][kind];
    const sign=label(name,['WEST  /  RED BRICK','CENTRAL  /  PLAZA','EAST  /  LAKESIDE'][kind],
      ['#823321','#243957','#11655e'][kind]);
    const gallery=name==='东岸展馆',coffee=name==='湖畔咖啡',bookshop=name==='西岸书局';
    building(...rect,height,kind,ceiling);
    const floor=Math.abs(x)>40?.12:.032;
    part(x,floor/2,z,w,floor,d,kind===0?0xb8835c:0xcfc8b7);
    for(let i=1;i<w;i++)part(l+i,floor,z,.02,.004,d,0x8c8171);
    for(let i=1;i<d;i++)part(x,floor,t+i,w,.004,.02,0x8c8171);
    if(gallery){
      for(const u of [7.96,10.54])part(u,floor+.004,z,.12,.008,d,teal);
      for(let v=t+2;v<b;v+=2)part(8.27,floor+.004,v,.17,.008,.82,gold);
    }
    part(x,ceiling-.015,z,w,.03,d,0xe5d2af);
    for(let v=t+2;v<b-.8;v+=3.5){
      part(x,ceiling-.08,v,w,.12,.24,trim);
      for(let u=l+2;u<r-1;u+=4)
        part(u,ceiling-.15,v,2,.04,.16,0xffedc5,0,0,lit);
    }
    for(const [a,c,e,f] of [...shell,...partitions]){
      const u=(a+e)/2,v=(c+f)/2,dx=e-a,dz=f-c;
      box(u,ceiling/2,v,dx,ceiling,dz,plaster);
      part(u,.54,v,dx+.04,1.08,dz+.04,trim);
      part(u,1.08,v,dx+.065,.055,dz+.065,0xe9ae61);
      part(u,.16,v,dx+.08,.32,dz+.08,slate);
      part(u,3.31,v,dx+.07,.2,dz+.07,trim);
      const along=dz>dx,len=Math.max(dx,dz),yaw=along?Math.PI/2:0;
      if(len<3.6)continue;
      for(const side of [-1,1]){
        const cx=along?u+side*(dx/2+.04):u,cz=along?v:v+side*(dz/2+.04);
        const outside=along?cx<l||cx>r:cz<t||cz>b;
        if(!outside && bookshop)continue;
        if(outside||gallery||(coffee&&along)){
          const size=Math.min(len-1.2,3.2);
          part(cx,2.13,cz,size+.14,size/2+.14,.072,trim,yaw);
          part(cx,2.13,cz,size,size/2,.084,0xffffff,yaw,0,coffee&&along?cafe:posters[kind]);
        }
        if(outside){
          for(const off of [-1,1]){
            const offset=off*(len/2-.36);
            const sx=along?cx:cx+offset,sz=along?cz+offset:cz;
            part(sx,1.86,sz,.19,3.7,.14,trim,yaw);
            part(sx,2.6,sz,.25,.58,.26,0xffdf94,yaw,0,lit);
            for(const y of [2.3,2.9])part(sx,y,sz,.32,.07,.29,trim,yaw);
          }
        }
      }
    }
    for(const [side,[i,j]] of Object.entries(doors)){
      const axis=side==='e'||side==='w',u=(i+j)/2,len=j-i;
      const nx=side==='e'?1:side==='w'?-1:0,nz=side==='n'?1:side==='s'?-1:0;
      const px=axis?x+nx*w/2:u,pz=axis?u:z+nz*d/2;
      const yaw=Math.atan2(nx,nz);
      for(const off of [-1,1]){
        const dx=px+(axis?0:off)*(len/2+.11),dz=pz+(axis?off:0)*(len/2+.11);
        part(dx-nx*.27,1.85,dz-nz*.27,.22,3.7,.76,trim,yaw);
        for(const h of [.36,3.18])part(dx-nx*.27,h,dz-nz*.27,.23,.12,.78,gold,yaw);
      }
      part(px+nx*.18,3.83,pz+nz*.18,len+.86,.18,1.04,trim,yaw);
      part(px+nx*.18,3.73,pz+nz*.18,len+.88,.045,1.05,gold,yaw);
      panel(px+nx*.16,4.16,pz+nz*.16,2.92,.87,sign,yaw);
      part(px-nx*.27,floor+.01,pz-nz*.27,len,.02,.48,trim,yaw);
      if(!axis){
        part(px,3.21,pz-nz*.56,1.72,.89,.07,trim);
        panel(px,3.21,pz-nz*.6,1.65,.82,wayfinding[nz<0?1:0],yaw+Math.PI);
      }
    }
    for(const [a,c,e,f] of partitions){
      const u=(a+e)/2,v=(c+f)/2;
      const along=f-c>e-a,len=along?f-c:e-a,yaw=along?Math.PI/2:0;
      if(bookshop){
        for(const s of [-1,1]){
          const dx=along?u+s*((e-a)/2+.04):u,dz=along?v:v+s*((f-c)/2+.04);
          part(dx,1.87,dz,len,2.55,.08,0x573925,yaw);
          for(let row=0;row<5;row++){
            const count=Math.floor(len/.19);
            for(let k=0;k<count;k++){
              const offset=len*((k+.5)/count-.5),h=.26+rnd()*.19;
              part(dx+(along?0:offset),.68+row*.49+h/2,dz+(along?offset:0),len/count-.025,h,.15,
                [cream,brick,teal,slate,gold][(row+k)%5],yaw);
            }
          }
        }
      }else if(len<3.6||!(gallery||coffee)){
        for(const s of [-1,1]){
          const dx=along?u+s*((e-a)/2+.02):u,dz=along?v:v+s*((f-c)/2+.02);
          part(dx,2.1,dz,len-.3,1.66,.04,trim,yaw);
          part(dx,2.1,dz,len-.44,1.52,.06,0x648889,yaw);
          for(let k=-1;k<=1;k++){
            const off=k*(len-.44)/3;
            part(dx+(along?0:off),2.1,dz+(along?off:0),.06,1.52,.09,cream,yaw);
          }
        }
      }
    }
  }
  for(const radius of [4.95,5.22,5.66])part(0,.018,0,radius,.48,radius,radius===5.22?teal:copper,0,0,solid,inlay);
  for(const x of [7.96,10.54])part(x,.012,9.5,.12,.015,29,teal);
  for(let z=-4;z<=23;z+=2)part(8.27,.014,z,.17,.017,.82,0xe2ae5d);
  const tickets=label('环 湖 线','LOOP    /    TICKETS');
  for(const [kind,l,t,r,b,h] of props){
    const x=(l+r)/2,z=(t+b)/2,w=r-l,d=b-t;
    if(kind==='pool'){
      box(x,h/2,z,w,h,d,stone);
      part(x,.14,z,w+.06,.26,d+.06,slate);
      part(x,.64,z,w+.04,.35,d+.04,teal);
      part(x,.85,z,w+.14,.07,d+.14,copper);
      part(x,h+.02,z,w-.58,.036,d-.58,0xbbefff,0,0,lake);
      // 各喷口分相位出水，弹道仅与石台碰撞。
      const drops=new T.BufferAttribute(new Float32Array(16*18*3),3).setUsage(T.DynamicDrawUsage);
      const jets=new T.Points(new T.BufferGeometry().setAttribute('position',drops),
        new T.PointsMaterial({size:.085,color:0xc7fbff,toneMapped:false}));
      jets.position.set(x,h+.035,z);jets.userData.detail=true;
      jets.geometry.boundingSphere=new T.Sphere(new T.Vector3(),3.7);
      scene.add(jets);
      scene.userData.transit=time=>{
        for(let i=0;i<16;i++){
          const a=i*Math.PI/8,dx=Math.cos(a),dz=Math.sin(a),height=i%2?.64:.96;
          const phase=time/Math.sqrt(8*height/9.81)+i*.37;
          for(let j=0;j<18;j++){
            const u=(phase+j/18)%1,radius=1.73+u*1.65;
            drops.setXYZ(i*18+j,radius*dx,4*height*u*(1-u),radius*dz);
          }
        }
        drops.needsUpdate=true;
      };
      scene.userData.transit(0);
    }else if(kind==='spire'){
      box(x,h/2,z,w,h,d,ink);
      for(const y of [1.22,1.45,3.45,3.72])part(x,y,z,w+.15,.105,d+.15,gold,0,0,brass);
      for(const s of [-1,1]){
        panel(x,2.45,z+s*(d/2+.015),w-.2,.81,marker,s>0?0:Math.PI);
        panel(x+s*(w/2+.015),2.45,z,d-.2,.81,marker,s*Math.PI/2);
      }
      part(x,5.17,z,2.17,2.17,2.17,gold,0,0,brass,globe);
      for(let j=0;j<3;j++)part(x,5.25,z,1.59,2.37,1.2,gold,j*Math.PI/3,.73,brass,fineRing);
    }else if(kind==='flowers'){
      box(x,h*.41,z,w,h*.82,d,stone);
      part(x,.13,z,w+.07,.24,d+.07,slate);
      part(x,h*.77,z,w+.15,.11,d+.15,cream);
      part(x,h*.91,z,w-.09,h*.18,d-.09,0x40673a);
      for(let i=0;i<36;i++){
        const a=l+.22+rnd()*(w-.44),c=t+.22+rnd()*(d-.44);
        part(a,h,c,.3,.17,.29,0x609046,i,0,solid,rock);
        part(a,h+.13,c,.14,.11,.13,[0xffb95e,0xff937c,0xffead7][i%3],i,0,solid,rock);
      }
    }else if(kind==='guide'){
      box(x,h/2,z,w,h,d,ink);
      for(const s of [-1,1]){
        panel(x,h*.54,z+s*(d/2+.015),w*.93,h*.83,wayfinding[s>0?1:0],s>0?0:Math.PI);
        part(x+s*(w/2-.05),h/2,z,.13,h,d+.05,copper);
      }
      part(x,h-.03,z,w+.27,.13,d+.22,cream);
    }else if(kind==='bench'){
      const along=w>d;
      box(x,.42,z,w,.84,d,0x686057);
      for(let j=-2;j<=2;j++)part(x+(along?0:j*.254),.94,z+(along?j*.254:0),along?w:.23,.2,along?.23:d,0xc98a53);
      for(const s of [-1,1])part(x+(along?s*1.66:0),.53,z+(along?0:s*1.66),along?.15:w+.03,1.04,along?d+.03:.15,teal);
    }else{
      box(x,h/2,z,w,h,d,teal);
      part(x,h-.14,z,w+.39,.23,d+.39,ink);
      part(x,.18,z,w+.09,.32,d+.09,slate);
      for(const s of [-1,1]){
        const edge=z+s*(d/2+.02);
        part(x,1.5,edge,w-.45,1.27,.06,0x1f333c);
        part(x,.95,edge,w-.27,.16,.3,cream);
        for(let i=0;i<14;i++){
          const u=l+w*(i+.5)/14;
          part(u,h-.34,edge,w/14-.01,.36,.32,i%2?cream:teal);
          part(u,1.74,edge+s*.04,.23,.38,.06,i%3?0x32575d:0xa46938);
        }
        panel(x,h-.71,edge+s*.1,2.9,.8,tickets,s>0?0:Math.PI);
        panel(x+s*(w/2+.02),h*.55,z,d*.93,d*.3,tickets,s*Math.PI/2);
      }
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
    for(let x=4-east;x<east;x+=8)tree(x,4,(south+1)*s,3+rnd()*4,x<-25&&s>0);
    for(let z=4-south;z<south;z+=9)tree((east+1)*s,4,z,3+rnd()*4,s<0);
  }
  // 彩虹桥的侧拱沿桥面外缘排布，保留桥下净空。
  const [left,back,right,front]=md.bridges[0];
  for(const z of [back-.06,front+.06]){
    for(let j=0;j<23;j++){
      const x=left+.5+j;
      part(x,2.85,z,1,.35,.16,[red,0xef932d,gold,0x399c83,0x5395c0,0x7763a7][Math.floor(j/4)]);
    }
    for(let i=0;i<24;i++){
      const x=i-11.5;
      part(x+(left+right)/2,3.22+3.5*(1-(x/12)**2),z,1.22,.23,.23,red,0,Math.atan(-7*x/144));
      if(i%2===0)part(x+(left+right)/2,3.1+1.75*(1-(x/12)**2),z,.05,3.5*(1-(x/12)**2),.05,cream);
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
    const side=Math.abs(x)===70,yaw=side?Math.PI/2:0;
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
  panel(.5,2.24,43.02,4.68,1.46,label('华为练秋湖','LIANQIU LAKE   /   SHANGHAI'));
  panel(-56,2.26,-21.96,3.12,1.04,label('A  红豆庭院','RED BEAN COURT','#88392b'));
  panel(60,2.18,-14.97,3.41,1.12,label('B  水镇','WATER TOWN','#88392b'));
}

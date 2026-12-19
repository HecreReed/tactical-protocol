import * as T from 'three';

// 大型地标由场景的实例批次绘制。近处构件附着在墙体、屋顶和桥底。
export function landmarks(id,{part,lit,solid,plaque,rnd}){
  const disk=new T.CylinderGeometry(.5,.5,1,24);
  const globe=new T.SphereGeometry(.5,18,10);
  const hoop=new T.TorusGeometry(1,.05,8,40);
  const ring=new T.TorusGeometry(1,.04,8,48).rotateX(Math.PI/2);
  const white=0xf1ecdc,navy=0x253a5b,brass=0xffb04b,ice=0x83fbff;
  const cyl=(x,y,z,w,h,c,m=solid)=>part(x,y,z,w,h,w,c,0,0,m,disk);
  if(id==='solstice'){
    const rose=0xa35b53,tile=0x417476;
    for(const [y,w,h,c] of [[7,10,2,rose],[9,11,.5,brass],[13,8,8,white],[17,9,.4,tile],
      [17.7,9,.3,brass],[20,5.8,4.4,rose],[22,7,.4,tile],[22.4,6,.4,brass]]){
      part(0,y,13,w,h,w,c);
    }
    part(0,22.4,13,6,6,6,tile,0,0,solid,globe);
    cyl(0,26,13,.28,4,brass);
    part(0,27,13,1.5,1.5,1.5,brass,0,0,lit,hoop);
    const face=disk.clone().rotateX(Math.PI/2);
    for(let k=0;k<4;k++){
      const a=k*Math.PI/2;
      const clock=(u,v,d,w,h,l,c,r=0,m=solid,g)=>part(Math.sin(a)*d+Math.cos(a)*u,13+v,
        13+Math.cos(a)*d-Math.sin(a)*u,w,h,l,c,a,r,m,g);
      clock(0,0,4.05,6.3,6.3,.18,navy,0,solid,face);
      clock(0,0,4.17,3,3,3,brass,0,lit,hoop);
      for(let j=0;j<12;j++){
        const b=j*Math.PI/6;
        clock(-2.48*Math.sin(b),2.48*Math.cos(b),4.2,.12,.51,.11,white,b,lit);
      }
      clock(.88,.5,4.29,.16,2.32,.11,brass,-Math.PI/3,lit);
      clock(-.48,.57,4.3,.23,1.76,.11,white,.7,lit);
      for(const s of [-1,1]){
        clock(s*3.7,0,4,.28,7.8,.43,tile);
        clock(s*2.35,6.8,2.88,.45,4,.4,brass);
      }
    }
  }
  if(id==='iceberg'){
    const dome=new T.IcosahedronGeometry(.5,2);
    for(const [x,z,r,y] of [[-42,-38,16,7.6],[24,-55,13,5],[-11,29,9,4]]){
      cyl(x,y+1,z,r,2.1,navy);
      cyl(x,y+2,z,r+.2,.24,ice,lit);
      part(x,y+2.25,z,r,r,r,0xc8e7f4,0,0,solid,dome);
      part(x,y+2.26,z,r+.05,r+.05,r+.05,navy,0,0,new T.MeshBasicMaterial({wireframe:true}),dome);
      for(const s of [-1,1]){
        cyl(x+s*r*.56,y+3,z,.18,9,navy);
        cyl(x+s*r*.56,y+7.6,z,.24,.45,0xff503a,lit);
      }
    }
  }
  if(id==='ballast'){
    for(const x of [-44,-26]){
      for(const z of [-32,-20]){
        part(x,11,z,.84,7,.84,brass);
        part(x,10.2,z,.9,.44,.9,navy);
      }
      part(x,14.5,-26,1,1,16,brass);
    }
    for(const z of [-29,-25])part(-35,15,z,24,1.2,.84,brass);
    for(const x of [-39,-33])part(x,12.8,-27,.09,4,.09,navy);
    part(-36,10.6,-27,7,2.6,2.9,0xbc5135);
    for(let i=0;i<12;i++)part(-39.25+i*.58,10.6,-25.52,.12,2.6,.12,0xe48852);
  }
  if(id==='orchid'){
    for(const [x,z] of [[-30,17],[16,-16],[16,26]]){
      cyl(x,7,z,1.15,6,0x593436);
      for(let i=0;i<16;i++){
        const a=i*2.4,r=1+3*rnd();
        part(x+Math.sin(a)*r,10+rnd()*2,z+Math.cos(a)*r,4,3,4,
          [0xfba7af,0xe5708e,0xffd0be][i%3],a,.14,solid,globe);
      }
    }
  }
  if(id==='cloudline')skyport({part,lit,solid,plaque,rnd,cyl,globe,hoop,ring,navy,brass,ice,white});
}

function skyport({part,lit,solid,plaque,rnd,cyl,globe,hoop,ring,navy,brass,ice,white}){
  const azure=0x307cb0;
  // 云海、浮岛与引擎环。
  for(let i=0;i<46;i++){
    const a=i*2.4,r=85+rnd()*41,x=Math.sin(a)*r,z=Math.cos(a)*r;
    for(let j=0;j<3;j++)
      part(x+j*7,-3+rnd()*10,z,41,16+rnd()*19,28,j===1?0xf1f7ff:0xc2e7ff,a,0,lit,globe);
  }
  const keel=new T.CylinderGeometry(.5,.12,1,20);
  for(const [x,y,z,s] of [[-38,19,-63,1.2],[48,16,-64,.9],[73,22,27,1],[-78,13,7,1.3],[9,16,77,.8],[-4,23,-103,1.6]]){
    const tier=(dy,w,h,c,m)=>cyl(x,y+dy*s,z,w*s,h*s,c,m);
    part(x,y-4*s,z,15*s,9*s,15*s,navy,0,0,solid,keel);
    for(const [dy,w,h,c] of [[0,18,1,white],[1,16,1,azure],[3,13,4,white],[6,9,3,navy],
      [8,10,.8,brass],[12,6,9,white],[17,4,1.5,azure],[20,.34,7,brass]])tier(dy,w,h,c);
    for(let k=0;k<3;k++)tier(10+k*2,6.1,.95,azure);
    for(const [dy,r] of [[-6,5],[-3,7],[2,10]])part(x,y+dy*s,z,r*s,r*s,r*s,ice,0,0,lit,ring);
  }
  // 远处飞艇的气囊、铆带、吊舱和尾翼。
  const strap=hoop.clone().rotateY(Math.PI/2);
  for(const [x,y,z,s] of [[9,18,-20,1],[-45,20,37,.75],[-37,22,-19,.56]]){
    const hull=(dx,dy,dz,w,h,d,c,g,m=solid,roll=0)=>
      part(x+dx*s,y+dy*s,z+dz*s,w*s,h*s,d*s,c,0,roll,m,g);
    hull(0,0,0,25,7.6,7.6,white,globe);
    hull(0,-.36,0,25.2,2.1,7.66,azure,globe);
    for(const dx of [-8,-4,4,8]){
      const r=3.8*Math.sqrt(1-(dx/12.5)**2);
      hull(dx,0,0,r,r,r,brass,strap);
    }
    for(const a of [-1,1]){
      hull(-11,a*2.7,0,4,1,.28,azure,undefined,solid,-a*.85);
      hull(-2,-3.8,a*1.4,8,.18,.25,navy);
      hull(a*3,-4,0,.25,3,.25,navy);
    }
    hull(0,-5,0,8,1.6,2.4,navy);
    hull(0,-5.8,0,6,.33,1.8,brass);
    for(let j=-3;j<=3;j++)hull(j,-5,0,.68,.65,2.45,ice,undefined,lit);
    hull(12.5,0,0,.65,.65,.65,brass,globe,lit);
  }
  // 地道边灯连续通过交叉口。方向牌固定在桥面外沿，避免遮挡瞄准线。
  for(const axis of [0,1]){
    const along=(u,y,v,w,h,d,c,m=solid)=>part(axis?v:u,y,axis?u:2+v,
      axis?d:w,h,axis?w:d,c,0,0,m);
    const from=axis?-9:-24, to=axis?13:24;
    for(const sign of [-1,1]){
      for(let i=from+1;i<to;i+=2)along(i,.015,sign*2.4,1.26,.02,.075,ice,lit);
      for(let i=from+1;i<to;i+=4){
        if(Math.abs(i-(axis?2:0))<3)continue;
        if(sign===1)along(i,2.56,0,.16,.18,5.98,navy);
        along(i,2.45,sign*1.54,.13,.064,1.71,ice,lit);
        along(i,1.29,sign*2.904,.22,2.58,.19,navy);
        along(i,.61,sign*2.794,.24,.89,.047,brass,lit);
      }
    }
  }
  for(const [x,z,t,rot] of [[-24,2,'C',-Math.PI/2],[24,2,'A',Math.PI/2],[0,13,'C ‹   › A',0],[0,-9,'B',Math.PI]]){
    part(x+.14*Math.sin(rot),2.83,z+.14*Math.cos(rot),3.8,.58,.16,0xffffff,rot,0,plaque(t));
  }
  for(const [x,z,label] of [[-11,13,'B  ↑'],[11,13,'B  ↑'],[0,-17,'B']]){
    const y=6.6;
    for(const s of [-1,1]){
      part(x+s*2.45,y-.22,z,.4,.6,.38,brass);
      part(x+s*2.45,y+.68,z,.12,1.45,.14,white);
    }
    part(x,y-.57,z,5.5,.16,.29,navy);
    part(x,y+.28,z,4,1.56,.38,0xffffff,0,0,plaque(label));
    part(x,y+1.13,z,4.42,.094,.42,ice,0,0,lit);
    for(const s of [-1,1])part(x+s*2.45,3.035,z-.64,.9,.061,1.55,ice,0,0,lit);
  }
  for(let i=-16;i<10;i+=2.2)for(const s of [-1,1])
    part(s*2.45,3.028,i,.13,.036,1.28,white);
  for(const [x,z,h] of [[-22,-22,8],[22,-22,7],[24,33,7],[-23,36,7]]){
    cyl(x,h*.5+1,z,3.6,h+2,navy);
    cyl(x,h+2,z,4,4,azure);
    for(const y of [1,3.4])part(x,h+y,z,2.9,2.9,2.9,ice,0,0,lit,ring);
    cyl(x,h+4.4,z,5,.6,white);
    cyl(x,h+7,z,2,5,navy);
    cyl(x,h+9.5,z,2.1,.22,brass,lit);
  }
}

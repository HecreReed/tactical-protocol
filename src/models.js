import * as T from 'three';
import { V3 } from './utils.js';

const cube=new T.BoxGeometry();
const shell=new T.SphereGeometry(.5,10,7);
const tube=new T.CylinderGeometry(.5,.5,1,12);
const bevel=new T.CylinderGeometry(.5,.5,1,8).rotateY(Math.PI/8).rotateX(Math.PI/2);
const taper=new T.CylinderGeometry(.43,.5,1,8);
const ink=0x151e2c,cloth=0x253347,plate=0x3d5266,edge=0xa5bac6,black=0x080f19;

// 同一关节的硬表面零件烘焙为一张带顶点色的网格。
function assembly(){
  const points=[],colors=[],normals=[],indices=[];
  const transform=new T.Matrix4(),quat=new T.Quaternion(),col=new T.Color();
  function add(c,x,y,z,w,h,d,geo=cube,rx=0,ry=0,rz=0){
    const g=geo.clone();
    if(rx.isQuaternion)quat.copy(rx);else quat.setFromEuler(new T.Euler(rx,ry,rz));
    g.applyMatrix4(transform.compose(V3(x,y,z),quat,V3(w,h,d)));
    const start=points.length/3;
    col.set(c);
    for(let i=0;i<g.attributes.position.count;i++)colors.push(col.r,col.g,col.b);
    points.push(...g.attributes.position.array);normals.push(...g.attributes.normal.array);
    for(const n of g.index.array)indices.push(n+start);
  }
  function link(c,a,b,w,d=w){
    const v=b.clone().sub(a),m=a.clone().lerp(b,.5);
    add(c,m.x,m.y,m.z,w,v.length()+.018,d,taper,new T.Quaternion().setFromUnitVectors(V3(0,1,0),v.normalize()));
  }
  function finish(){
    const geometry=new T.BufferGeometry();
    for(const [name,array] of [['position',points],['color',colors],['normal',normals]]){
      geometry.setAttribute(name,new T.Float32BufferAttribute(array,3));
    }
    geometry.setIndex(indices);
    const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.57,metalness:.17,flatShading:true}));
    mesh.castShadow=true;
    return mesh;
  }
  return {add,link,finish};
}

export function operator(profile,team){
  const g=new T.Group(),b=assembly(),c=profile.color;
  const stripe=team==='ally'?0x31ffdc:0xff354e;
  const shield=profile.role==='Sentinel',scout=profile.role==='Initiator';
  const light=profile.role==='Duelist',hood=profile.role==='Controller';
  b.add(cloth,0,1.2,0,.49,.59,.33,taper);
  b.add(c,0,1.35,0,shield?.61:.55,.3,.37,taper);
  b.add(ink,0,.92,0,.46,.19,.32,bevel);
  b.add(black,0,1,0,.51,.087,.35,bevel);
  b.add(edge,0,.99,-.183,.102,.061,.024);
  b.add(ink,0,1.29,-.142,.4,.37,.124,bevel);
  b.add(plate,0,1.345,-.207,.36,.2,.03,bevel);
  b.add(stripe,0,1.377,-.225,.22,.035,.02);
  b.add(ink,0,1.25,.197,.39,.46,.22,bevel);
  b.add(plate,0,1.23,.296,.32,.36,.074,bevel);
  b.add(c,0,1.28,.341,.24,.21,.031,bevel);
  b.add(stripe,0,1.39,.346,.26,.047,.02);
  if(scout)b.add(edge,-.15,1.52,.213,.015,.36,.015,tube);
  if(hood)b.add(c,0,1.49,.04,.59,.22,.46,taper);
  if(light)b.add(c,-.19,.88,.16,.14,.42,.042,cube,-.26,0,-.16);
  b.add(black,0,1.54,0,.21,.2,.2,tube);
  if(profile.name==='Vector'){
    // 琥珀眉心、双层 V 形护甲和悬浮背鳍与矢量头像对应。
    const gold=0xffbe61,aqua=0x8bffeb;
    b.add(ink,0,1.675,0,.347,.385,.365,bevel);
    b.add(c,0,1.776,.008,.352,.19,.368,taper);
    b.add(black,0,1.686,-.156,.325,.164,.114,bevel);
    b.add(gold,0,1.791,-.179,.055,.055,.027,cube,0,0,.785);
    for(const side of [-1,1]){
      const x=side*.075;
      b.add(aqua,x,1.699,-.215,.161,.024,.016,bevel,0,0,side*.28);
      b.add(c,x,1.598,-.171,.18,.062,.072,bevel,.09,0,side*.67);
      b.add(c,side*.119,1.305,-.242,.281,.091,.049,bevel,.1,0,side*.49);
      b.add(gold,side*.053,1.226,-.27,.127,.032,.028,bevel,0,0,side*.61);
      b.add(stripe,side*.126,1.299,.375,.307,.057,.02,bevel,0,0,side*.47);
      b.add(c,side*.274,1.526,.201,.09,.309,.092,taper,-.34,0,-side*.54);
      b.add(gold,side*.329,1.62,.167,.095,.03,.096,taper,-.34,0,-side*.54);
    }
  }else{
    b.add(hood?c:ink,0,1.673,0,.342,.389,.364,shell);
    b.add(light?c:plate,0,1.771,.008,.36,.21,.382,shell);
    b.add(ink,0,1.747,-.15,.326,.046,.187,bevel,-.12);
    b.add(black,0,1.665,-.136,.312,.139,.116,bevel);
    b.add(stripe,0,1.682,-.194,.256,.041,.019,bevel);
    b.add(plate,0,1.582,-.14,.174,.13,.114,bevel,.27);
    for(let i=0;i<3;i++)b.add(black,0,1.56+i*.023,-.202,.077,.009,.017);
  }
  const legs=[];
  for(const side of [-1,1]){
    b.add(black,side*.161,1.663,0,.071,.166,.146,bevel);
    b.add(c,side*.187,1.67,0,.032,.1,.091,bevel);
    b.add(stripe,side*.115,1.29,.366,.05,.142,.012,cube,0,0,-side*.55);
    b.add(ink,side*.218,1.04,-.153,.095,.15,.105,bevel);
    b.add(plate,side*.118,1.145,-.208,.108,.151,.062,bevel);
    b.add(c,side*.118,1.2,-.246,.098,.033,.017);
    const thigh=assembly(),shin=assembly();
    thigh.add(cloth,0,-.194,0,.221,.419,.258,taper);
    thigh.add(ink,0,-.221,0,.23,.064,.271,tube);
    thigh.add(plate,side*.102,-.186,0,.06,.213,.19,bevel);
    thigh.add(c,side*.109,-.127,0,.06,.029,.178);
    shin.add(ink,0,-.185,0,.166,.39,.186,taper);
    shin.add(plate,0,-.216,-.057,.152,.245,.113,bevel);
    shin.add(plate,0,0,-.085,.19,.171,.139,bevel);
    shin.add(c,0,.014,-.152,.116,.039,.026);
    shin.add(ink,0,-.377,-.048,.192,.135,.315,bevel);
    shin.add(black,0,-.43,-.047,.194,.042,.316);
    const hip=thigh.finish(),knee=shin.finish();
    hip.position.set(side*.123,.87,0);knee.position.y=-.414;hip.add(knee);g.add(hip);legs.push({hip,knee,side});
  }
  const torso=b.finish(),arms=new T.Group();
  arms.position.set(0,1.38,0);torso.add(arms);g.add(torso);
  g.userData={torso,arms,legs,pose:0,weapon:null};
  return g;
}

const lengths={classic:.235,shorty:.33,bandit:.29,ghost:.28,frenzy:.22,sheriff:.338,
  stinger:.39,spectre:.432,bucky:.54,judge:.475,bulldog:.448,guardian:.61,
  phantom:.52,vandal:.55,warden:.615,outlaw:.625,operator:.735,marshal:.675,ares:.56,odin:.596};

// 第三人称武器与手臂共用俯仰轴，每次切枪时更新握姿。
export function equipOperator(rig,weapon,profile,team){
  const {arms}=rig;
  if(rig.weapon===weapon.id)return;
  rig.weapon=weapon.id;
  for(const child of arms.children){child.geometry.dispose();child.material.dispose();}
  arms.clear();
  const b=assembly(),L=lengths[weapon.id]||.36;
  const pistol=weapon.def.cat==='pistol',knife=weapon.def.cat==='melee';
  const x=.106,z=-.337;
  for(const s of [-1,1]){
    const elbow=V3(s*.319,-.214,-.179),hand=V3(x+(s<0?-.04:.018),-.077,z-(s<0?(pistol?.069:.275):0));
    if(knife&&s<0)hand.set(-.23,-.18,-.42);
    b.link(cloth,V3(s*.253,.035,0),elbow,.17);
    b.add(profile.color,s*.283,.016,-.036,.213,.205,.26,bevel,.23);
    b.add(team==='ally'?0x32f2d0:0xff384f,s*.283,.015,-.045,.224,.061,.276,bevel,.23);
    b.link(plate,elbow,hand,.134);
    b.add(ink,hand.x,hand.y,hand.z,.116,.123,.15,shell);
  }
  b.add(ink,x,-.032,z,.055,.15,.076,bevel,.18);
  if(knife)b.add(edge,x,.049,z-.108,.025,.042,.234,bevel);
  else{
    b.add(ink,x,.009,z-L*.37,.092,.119,L*.86,bevel);
    b.add(plate,x,.052,z-L*.4,.082,.062,L*.92,bevel);
    b.add(black,x,.026,z-L*.92,.042,.042,L*.54,bevel);
    if(!pistol){
      b.add(ink,x,0,z+.105,.081,.11,.28,bevel);
      b.add(black,x,-.114,z-.095,.062,.157,.081,bevel,-.16);
    }
    if(weapon.def.ads?.scope)b.add(black,x,.115,z-.11,.073,.075,.28,bevel);
  }
  arms.add(b.finish());
}

export function poseOperator(rig,ent,time,dt){
  const {torso,arms,legs}=rig,step=Math.min(1,Math.hypot(ent.vel.x,ent.vel.z)/5);
  rig.pose+=((ent.crouch?1:0)-rig.pose)*Math.min(1,dt*18);
  const q=rig.pose,phase=time*10+ent.id;
  const drop=q*.365+step*Math.abs(Math.sin(phase))*.045;
  torso.position.y=-drop;
  torso.position.z=q*.055;
  torso.rotation.z=Math.sin(phase)*step*.024;
  arms.rotation.x=T.MathUtils.clamp(ent.pitch,-.67,.76)+Math.max(0,.11-(time-ent.lastShotAt))*.64;
  for(const {hip,knee,side} of legs){
    const stride=Math.sin(phase)*step*side;
    const bend=.11+q*.87+Math.max(0,Math.cos(phase)*side)*step*.4;
    hip.position.y=.87-drop;
    hip.rotation.x=bend+stride*(.49-.26*q);
    hip.rotation.z=side*(.056+q*.16);
    knee.rotation.x=-bend*1.94;
  }
}

// 手持装备和飞行物共用零件，纵轴朝上，前端朝 -Z。
const loop=new T.TorusGeometry(.45,.05,6,28);
export function gadget(kind,color,held=false){
  const b=assembly(),lit=assembly(),g=new T.Group();
  const stripe=(x,y,z,w,h,d,geo,rx,ry,rz)=>lit.add(color,x,y,z,w,h,d,geo,rx,ry,rz);
  const both=fn=>{for(const side of [-1,1])fn(side);};
  g.name=kind;
  if(['recon','shock','suppress','relay'].includes(kind)){
    const blade=kind==='suppress',length=blade?.28:.64;
    b.add(ink,0,0,0,.028,.028,length,bevel);
    stripe(0,.01,0,.012,.012,length*.98);
    for(const z of [-.8,-.4,0,.4,.8])b.add(edge,0,0,z*length*.46,.038,.038,.014,bevel);
    both(s=>{
      b.link(plate,V3(0,0,-length*.67),V3(s*(blade?.088:.045),0,-length*.28),.038,.019);
      lit.link(color,V3(0,.006,-length*.66),V3(s*(blade?.09:.046),.006,-length*.28),.012);
      b.add(color,0,s*.022,length*.39,.009,.046,.13,cube,s*-.28);
    });
    if(held&&!blade){
      b.add(ink,0,0,0,.054,.19,.072,bevel);
      both(s=>{
        const elbow=V3(0,s*.21,-.045),tip=V3(0,s*.37,.055);
        b.link(plate,V3(0,s*.055,0),elbow,.061,.036);
        b.link(edge,elbow,tip,.036,.026);
        lit.link(color,V3(.015,s*.08,.014),V3(.015,s*.2,-.024),.012);
        b.add(black,0,s*.36,.053,.028,.085,.085,tube,0,0,Math.PI/2);
        stripe(.016,s*.36,.053,.064,.064,.064,loop,0,Math.PI/2);
        b.link(edge,tip,V3(0,0,.286),.004);
      });
      stripe(-.022,.044,-.08,.069,.069,.069,loop);
      g.rotation.z=-.36;
    }
  }else if(['camera','sova','tejo','dizzy','glider','wingman','seeker'].includes(kind)){
    b.add(plate,0,0,0,.26,.19,.36,bevel);
    b.add(ink,0,0,-.175,.19,.17,.14,bevel);
    stripe(0,0,-.247,.145,.145,.145,loop);
    stripe(0,0,-.248,.065,.065,.02,bevel);
    both(s=>{
      if(kind==='camera'){
        b.add(ink,s*.13,0,.03,.06,.18,.24,bevel);
      }else if(['dizzy','glider','wingman','seeker'].includes(kind)){
        for(let j=0;j<3;j++){
          const tip=V3(s*(.54-j*.1),.08-j*.043,.18+j*.086);
          const base=V3(.075*s,.045,-.11+j*.086);
          b.link(j===1?plate:color,base,tip,.054,.13);
          lit.link(color,base,tip,.022);
        }
      }else{
        for(const z of [-.15,.15]){
          b.link(plate,V3(0,0,0),V3(s*.25,.04,z),.04);
          b.add(black,s*.25,.05,z,.28,.065,.28,tube);
          stripe(s*.25,.083,z,.223,.223,.223,loop,Math.PI/2);
          b.add(edge,s*.25,.09,z,.186,.017,.025);
        }
      }
    });
  }else if(kind==='yoruGatecrash'||kind==='yoruFakeout'){
    b.add(ink,0,.024,0,.32,.04,.32,tube);
    stripe(0,.045,0,.315,.315,.315,loop,Math.PI/2);
    if(kind==='yoruGatecrash'){
      b.add(plate,0,.152,0,.126,.18,.126,bevel);
      stripe(0,.164,0,.27,.27,.27,loop);
      stripe(0,.164,0,.22,.22,.22,loop,0,Math.PI/2);
      stripe(0,.17,-.077,.048,.15,.028,bevel);
    }else{
      both(s=>{
        b.add(plate,s*.056,.119,0,.09,.19,.075,bevel,0,0,-s*.26);
        stripe(s*.061,.143,-.044,.092,.024,.015,bevel,0,0,s*.35);
      });
      stripe(0,.095,-.04,.034,.056,.037,bevel);
    }
  }else if(['boombot','trailblazer','prowler','thrash'].includes(kind)){
    b.add(plate,0,0,0,.36,.34,.65,bevel);
    b.add(ink,0,.08,-.245,.43,.31,.23,bevel);
    stripe(0,.094,-.368,.316,.059,.018);
    both(s=>{
      if(kind==='boombot'){
        b.add(black,.245*s,-.048,.01,.41,.142,.41,tube,0,0,Math.PI/2);
        stripe(.32*s,-.048,.01,.286,.286,.286,loop,0,Math.PI/2);
      }else{
        for(const z of [-.18,.19])b.link(color,V3(s*.116,.04,z),V3(s*.235,-.265,z+.12),.088);
        b.link(plate,V3(.12*s,.126,-.22),V3(.24*s,.31,-.05),.073);
      }
    });
  }else if(['wall','deadlockBarrier','toxicWall','firewall','harborHighTide','astraDivide','isoContingency'].includes(kind)){
    b.add(ink,0,-.027,0,.186,.064,.131,bevel);
    for(let i=-2;i<=2;i++){
      b.add(plate,i*.033,.01,0,.029,.02,.112);
      stripe(i*.033,.062,0,.028,.065+.014*Math.cos(i),.013,bevel);
    }
    stripe(0,.012,.049,.16,.006,.01);
  }else if(['flash','vectorFlash','yoruFlash','meddle','arc-rose','leer','saturate','smoke','slow','gravnet'].includes(kind)){
    b.add(ink,0,0,0,.155,.155,.072,bevel);
    stripe(0,0,0,.144,.144,.144,loop);
    stripe(0,0,0,.056,.056,.095,bevel);
    const n=kind==='smoke'?6:kind==='flash'?4:3;
    for(let i=0;i<n;i++){
      const a=i*Math.PI*2/n,c=Math.cos(a),s=Math.sin(a);
      b.add(plate,.095*c,.095*s,0,.083,.05,.076,cube,0,0,a+.36);
      stripe(.105*c,.105*s,0,.065,.014,.087,cube,0,0,a+.36);
    }
  }else if(['frag','molly','bignade','nade','clusterlet','hot','acid','gekkoMosh','rocket','tejoDelivery','nanoproj','razorvine','vetoTrap'].includes(kind)){
    const h=kind==='rocket'?.56:kind==='bignade'?.26:.21;
    b.add(plate,0,0,0,.16,h,.16,taper);
    b.add(ink,0,h*.51,0,.117,.073,.117,tube);
    for(const y of [-.43,-.28,.22,.42])stripe(0,h*y,0,.169,.016,.169,tube);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      b.add(ink,.079*Math.sin(a),-.005,.079*Math.cos(a),.041,h*.38,.022,cube,0,a);
    }
    b.add(edge,0,h*.72,0,.119,.024,.025,cube,0,0,-.2);
    if(kind==='rocket')g.rotation.x=-Math.PI/2;
  }else{
    b.add(ink,0,0,0,.17,.13,.091,bevel);
    b.add(plate,0,.005,.043,.146,.1,.016);
    b.add(black,0,.006,.053,.114,.078,.005);
    stripe(0,.01,.059,.055,.055,.055,loop);
    both(s=>{
      b.add(plate,s*.084,.012,0,.034,.13,.075,bevel);
      stripe(s*.082,.02,.042,.01,.07,.015);
      b.add(edge,s*.065,.079,0,.013,.063,.013,tube);
    });
    for(let i=-2;i<=2;i++)stripe(i*.02,-.031,.055,.013,.004,.009);
  }
  const glow=lit.finish();
  glow.material.emissive.setHex(color);glow.material.emissiveIntensity=.65;
  g.add(b.finish(),glow);
  if(held && !['recon','shock','relay'].includes(kind)){
    const size=new T.Box3().setFromObject(g).getSize(V3());
    g.scale.setScalar(.177/Math.max(size.x,size.y,size.z));
    g.rotation.set(-.32,-.37,-.16);
  }
  return g;
}

export function viewEquipment(g,w,dark,accent,mode,agentColor,kind='controller'){
  const b=assembly(),L=lengths[w.id]||.48;
  const id=w.id,pistol=w.def.cat==='pistol',heavy=w.def.cat==='heavy',short=id==='shorty';
  const drum=heavy||id==='judge',scope=w.def.ads?.scope;
  const tint=dark.color.getHex(),gold=0xeeb658;
  function inset(x,y,z,width,height,depth,mat,angle=0){
    const mesh=new T.Mesh(bevel.clone().scale(width,height,depth),mat);
    mesh.position.set(x,y,z);mesh.rotation.x=angle;g.add(mesh);
  }
  function glove(x,y,z,s){
    const wrist=V3(x+s*.044,y-.066,z+.061),hand=V3(x,y,z);
    b.link(cloth,wrist,V3(x+s*.175,y-.159,z+.296),.128);
    b.link(plate,wrist,V3(x+s*.069,y-.093,z+.126),.135);
    b.link(ink,wrist,hand,.106);
    b.add(ink,x,y,z,.104,.127,.126,shell);
    for(let i=0;i<4;i++){
      b.add(cloth,x-s*.031,y+.036-i*.021,z-.035,.062,.025,.051,bevel,.05);
      b.add(plate,x+s*.031,y+.043-i*.021,z-.037,.033,.024,.03,bevel);
    }
    b.add(plate,x+s*.018,y+.049,z+.009,.069,.039,.053,bevel,.38);
    b.add(agentColor,x+s*.018,y+.066,z+.012,.043,.009,.024,bevel,.38);
    b.link(cloth,V3(x-s*.042,y+.023,z+.035),V3(x-s*.056,y+.048,z-.038),.035);
  }
  if(mode==='cast'){
    glove(0,-.078,-.118,1);
    const device=gadget(kind,agentColor,true);
    device.position.set(0,.015,-.17);
    g.add(device);
  }else if(mode==='blade'){
    glove(.008,-.024,-.03,1);
    inset(0,0,-.027,.037,.046,.171,dark);
    inset(0,0,-.118,.056,.087,.018,accent);
    b.add(edge,0,.003,-.214,.017,.059,.195,bevel);
    b.add(edge,0,.01,-.313,.039,.05,.085,taper,-Math.PI/2);
    inset(0,.009,-.193,.019,.012,.145,accent);
    for(let i=0;i<6;i++)b.add(black,0,-.02,-.134-i*.011,.02,.009,.005);
  }else if(mode==='launcher'){
    glove(.008,-.105,-.082,1);glove(-.041,-.091,-.36,-1);
    inset(0,0,-.272,.14,.14,.61,dark);
    for(const z of [-.562,-.502,-.21,-.03])inset(0,0,z,.157,.157,.034,accent);
    b.add(plate,0,.069,-.21,.05,.06,.185,bevel);
  }else{
    const wide=drum?.077:short?.069:pistol?.048:.062;
    const top=pistol?.037:.045;
    const wheel=id==='sheriff'||id==='bandit';
    const suppressed=['ghost','spectre','phantom'].includes(id);
    inset(0,0,-L*.35,wide,.084,L*.72,dark);
    b.add(plate,0,top-.01,-L*.425,wide+.001,.032,L*.82,bevel);
    b.add(ink,0,-.067,-.052,.044,.12,.065,bevel,.24);
    b.add(black,0,-.057,-.106,.018,.008,.077);
    b.add(ink,0,-.042,-.14,.012,.04,.012,bevel,-.23);
    glove(.006,-.091,-.053,1);
    const support=pistol&&!short?-.08:-L*.78;
    glove(-.028,pistol&&!short?-.108:-.066,support,-1);
    for(const sign of [-1,1]){
      const x=sign*wide*.5;
      inset(x,.014,-L*.37,.006,.018,L*.39,accent);
      b.add(black,x,-.005,-L*.37,.008,.013,L*.42);
      for(let i=0;i<6;i++)b.add(plate,x,-.001,-.016-i*.011,.008,.058,.005,bevel,-.32);
      for(const k of [.27,.55]){
        b.add(black,x,-.019,-L*k,.013,.014,.012,tube,0,0,Math.PI/2);
        b.add(edge,x*1.16,-.019,-L*k,.004,.006,.005,bevel);
      }
    }
    if(pistol){
      b.add(plate,0,.006,.003,.036,.047,.01,bevel);
      b.add(ink,0,.012,.01,.026,.03,.009,bevel);
      b.add(edge,0,.012,.016,.016,.006,.005);
    }
    if(wheel){
      b.add(plate,0,.005,-.112,.081,.083,.093,bevel);
      for(let i=0;i<6;i++)b.add(gold,.028*Math.cos(i*1.047),.005+.028*Math.sin(i*1.047),-.065,.013,.013,.013,bevel);
    }
    if(!pistol||short){
      inset(0,0,-L*.813,wide+.009,.074,L*.355,dark);
      for(let j=0;j<6;j++){
        b.add(black,0,.011,-L*(.684+j*.047),wide+.012,.015,L*.031,bevel,.32);
        b.add(plate,0,-.021,-L*(.684+j*.047),wide+.012,.009,L*.029,bevel,.32);
      }
    }
    if(!pistol){
      inset(0,-.007,.054,.046,.066,.128,dark);
      b.add(ink,0,-.014,.128,.058,.089,.022,bevel);
      if(drum){
        b.add(ink,0,-.088,-L*.445,.143,.102,.143,tube,0,0,Math.PI/2);
        for(let i=0;i<7;i++)b.add(gold,-.046,-.028,-L*.21-i*.018,.012,.046,.012,tube);
      }else{
        b.add(plate,0,-.094,-L*.436,.052,.137,.086,bevel,-.21);
        inset(0,-.16,-L*.423,.058,.025,.09,accent,-.21);
      }
      for(let j=0;j<13;j++)b.add(ink,0,.052,-.044-j*.024,.038,.012,.014,bevel);
    }
    if(scope){
      b.add(ink,0,.066,-.164,.032,.04,.165);
      inset(0,.095,-.16,.061,.061,.247,dark);
      for(const z of [-.287,-.165,-.052])inset(0,.095,z,.077,.077,.031,accent);
      b.add(black,0,.095,-.03,.069,.069,.015,bevel);
      b.add(0x278eab,0,.095,-.021,.054,.054,.009,bevel);
      b.add(ink,0,.134,-.165,.044,.03,.044,tube);
    }else{
      b.add(black,0,top+.013,-.036,.049,.021,.028,bevel);
      for(const sign of [-1,1]){
        b.add(ink,.017*sign,top+.026,-.037,.012,.02,.025,bevel);
        b.add(0x63ffe4,.017*sign,top+.029,-.024,.006,.006,.004,bevel);
      }
      b.add(black,0,top+.004,-L*.91,.014,.049,.014,bevel);
      b.add(gold,0,top+.028,-L*.91,.009,.014,.009);
    }
    const twin=w.def.twin||short;
    for(const x of twin?[-.017,.017]:[0]){
      b.add(ink,x,.012,-L*.926,.032,.032,L*.34,bevel);
      const m=suppressed?.163:.05;
      inset(x,.012,-L*1.04-m/2,twin?.033:.046,twin?.033:.046,m,dark);
      inset(x,.012,-L*1.04-m*.84,twin?.035:.048,twin?.035:.048,.011,accent);
    }
    b.add(tint,0,.01,-L*.8,wide*.86,.062,L*.32,bevel);
  }
  g.add(b.finish());
  g.traverse(mesh=>{
    if(!mesh.isMesh)return;
    mesh.castShadow=false;
    if(mesh.material.emissive?.getHex()===0)mesh.material.emissive.setHex(0x111827);
  });
}

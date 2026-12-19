import * as T from 'three';

// 单轨、吊脚楼和远处的楼群都在碰撞边界之外。
export function buildChongqing(scene,part,lit,texture,rnd){
  const night=(map)=>new T.MeshBasicMaterial({map,toneMapped:false});
  const glass=night(texture(256,1024,g=>{
    const grad=g.createLinearGradient(0,0,0,1024);
    grad.addColorStop(0,'#524677');grad.addColorStop(1,'#171c39');
    g.fillStyle=grad;g.fillRect(0,0,256,1024);
    for(let i=0;i<64;i++)for(let j=0;j<12;j++){
      g.fillStyle=rnd()<.45?['#ffce87','#9cbaeb','#f1907c','#87f6ee'][i*j%4]:'#273152';
      g.fillRect(j*21+5,i*16+2,15,8);
    }
  }));
  const neon=[0x66fffa,0xff6078,0xffc36e,0xc691ff];
  const bar=(x,y,z,w,h,d,c,mat=lit)=>part(x,y,z,w,h,d,c,0,0,mat);
  const tower=(x,z,h,w,i)=>{
    const color=neon[i%4];
    bar(x,h/2,z,w,h,w,0xffffff,glass);
    bar(x,h-1,z,w+.2,.35,w+.2,color);
    bar(x,h+1.55,z,w*.71,3.1,w*.71,0x282540);
    bar(x,h+5,z,.23,8,.23,color);
    for(const dir of [-1,1])bar(x+dir*w*.46,h*.66,z,.27,h*.65,w+.09,color);
    if(i%2)for(let y=6;y<h;y+=7)bar(x,y,z,w+.12,.26,w+.12,0x171932);
  };
  for(let i=0;i<56;i++){
    const theta=i*Math.PI/28,r=83+rnd()*22;
    tower(Math.cos(theta)*r,Math.sin(theta)*r,24+rnd()*72,8+rnd()*8,i);
  }
  for(const [x,z,h,w] of [[-14,22,38,10],[13,22,49,9],[46,22,31,10],[-54,22,30,9],
    [-16,-20,43,7],[10,-21,51,8],[-49,42,28,8],[48,42,29,7]])tower(x,z,h,w,Math.abs(x));
  // 向上退台的灯带、挑檐和茶馆。
  for(const [x,z] of [[23,37],[-22,37],[-42,-7],[43,-5],[4,-51],[-7,-53]]){
    for(let j=0;j<4;j++){
      const w=11-j*1.6,y=5.6+j*3.25;
      bar(x,y,z,w,3.4,w*.72,0x421f35);
      for(let k=0;k<3;k++)bar(x,y+1.22+.28*k,z,w+2-k*.9,.3,w*.72+2-k*.9,k?0x1d253c:0xff9654);
      for(let k=1;k<6;k++){
        const xx=x+(.16*k-.5)*w;
        bar(xx,y,z,w*.11,1.42,w*.72+.02,k%2?0xffad54:0xf16442);
        bar(xx,y,z,w*.11,.095,w*.72+.07,0x732b35);
      }
      for(const sign of [-1,1]){
        bar(x+sign*w*.48,y-.42,z,.17,2.94,w*.72+.32,0xcf3b32);
        part(x+sign*(w/2+1.2),y+1.54,z,1.44,.28,w*.7+1.96,0xffb94f,0,sign*.51,lit);
      }
    }
  }
  const signs=['山城','雾都','两江','渝中','云轨','茶馆'];
  signs.forEach((label,i)=>{
    const [x,y,z]=[[-9,17,24],[8,22,24],[-22,11,42],[19,10,42],[39,13,22],[-49,12,22]][i];
    const mat=night(texture(128,384,g=>{
      g.fillStyle='#1f112c';g.fillRect(0,0,128,384);
      g.fillStyle=g.strokeStyle=i%2?'#ffcb72':'#6ffcff';g.lineWidth=5;g.strokeRect(4,4,120,376);
      g.shadowBlur=12;g.shadowColor=g.fillStyle;g.font='bold 96px sans-serif';g.textAlign='center';
      [...label].forEach((c,j)=>g.fillText(c,64,157+j*142));
    }));
    bar(x,y,z,2.48,7.4,.62,0xffffff,mat);
  });
  // 环形天门和跨楼连廊。
  const gate=new T.TorusGeometry(12,.19,6,72);
  for(const [y,r,c] of [[31,1,0xffc677],[31,.9,0xff516c],[31,1.05,0xfc739a]]){
    part(0,y,-36,r,r,r,c,0,0,lit,gate);
  }
  for(const [z,y] of [[22,10],[-22,15]]){
    bar(0,y,z,170,1.45,2.85,0x303351);
    bar(0,y-.5,z,170,.12,2.94,z>0?0x61fffb:0xff8553);
    bar(0,y+.65,z,170,.2,3.21,0xaba7c0);
    for(const x of z>0?[-73,-54,-14,13,46,73]:[-73,-16,10,73])bar(x,y*.5,z,1.6,y,1.92,0x343248);
  }
  const cars=[];
  for(let j=0;j<4;j++){
    const x=j*9-13.5;
    cars.push([x,1.95,0,8.78,2.32,2.72,0xf2e9d8],[x,1.3,0,8.86,.36,2.8,0xff412e],
      [x,3.21,0,7.9,.34,2.53,0x656779],[x,2.31,0,8.84,1.08,2.8,0x19203f]);
    for(let k=-2;k<3;k++)cars.push([x+k*1.6,2.3,0,1.29,.8,2.84,k%2?0xffedba:0xffbe78]);
  }
  const train=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({toneMapped:false}),cars.length);
  cars.forEach(([x,y,z,w,h,d,c],i)=>{
    train.setMatrixAt(i,new T.Matrix4().makeScale(w,h,d).setPosition(x,y,z));
    train.setColorAt(i,new T.Color(c));
  });
  scene.add(train);
  return time=>{train.position.set((time*7+76)%186-93,10,22);};
}

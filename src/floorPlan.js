// 小地图与技能选点图共用世界坐标，楼层预览只绘制对应高度的物件。
export function floorPlan(g,map,level,preview=false){
  const {y}=level;
  const rect=([x,z,r,b])=>g.fillRect(x,z,r-x,b-z);
  const fill=(color,items)=>{g.fillStyle=color;items.forEach(rect);};
  g.save();
  g.textAlign='center';g.textBaseline='middle';
  fill('#415a73',map.bridges.filter(r=>r[4]===y));
  if(y===0)fill('#415a73',[map.open[0]]);
  if(y===4 && !preview)fill('#354860',[map.open[1]]);
  fill('#1b283e',map.innerWalls.filter(r=>(r[5]||0)<=y && (r[5]||0)+r[4]>y));
  for(const [x,z,size,,,base] of map.crates){
    if(Math.abs(y-base)<.5 && (!preview||z<20))g.fillRect(x-size/2,z-size/2,size,size);
  }
  for(const s of map.stairs){
    const up=y===s.base;
    if(!up && y!==s.base+s.h)continue;
    g.fillStyle=up?'#ffc369':'#ac91c9';
    g.fillRect(s.x1,s.z1,s.x2-s.x1,s.z2-s.z1);
    g.font='bold 3.9px sans-serif';g.fillStyle='#09192c';
    const x=(s.x1+s.x2)/2;
    g.fillText(up?'+':'–',x,-2.5);
    g.fillText((s.dir==='+z')===up?'↓':'↑',x,2.5);
  }
  for(const lift of map.lifts){
    if(y!==lift.from && y!==lift.to)continue;
    g.fillStyle='#76fff4';g.fillRect(lift.x-2,lift.z-2,4,4);
    g.font='bold 3.5px monospace';g.fillStyle='#09212d';g.fillText('F',lift.x,lift.z);
  }
  for(const [key,site] of Object.entries(map.sites)){
    const [x,z,h]=site.plant;
    if(Math.abs(y-h)>.5)continue;
    g.fillStyle='#ffc55361';rect(site.rect);
    g.font='900 6px Arial';g.fillStyle='#ffe19b';g.fillText(key,x,z+.1);
  }
  if(!preview){
    g.fillStyle='#baffed';g.font='bold 5px sans-serif';
    g.fillText(level.label+'  /  '+level.name,0,-41);
    g.font='bold 3.6px sans-serif';
    g.fillStyle='#ffda90';g.fillText('A 1F    B 3F    C 6F    D B1',0,-34);
    g.fillStyle='#afc5dc';g.font='3.3px sans-serif';
    g.fillText('＋上行    − 下行    F 直梯',0,-27);
  }
  g.restore();
}

export function previewFloors(g,map){
  g.save();
  for(const [i,site] of Object.values(map.sites).entries()){
    const level=map.levels[Math.round(site.plant[2]/4)];
    g.save();g.translate(i%2?34:-34,i>=2?39:-29);
    floorPlan(g,map,level,true);
    g.font='bold 5px sans-serif';g.textAlign='center';g.fillStyle='#acf0ff';
    g.fillText(level.label+' · '+level.name,0,-26);g.restore();
  }
  g.restore();
}

// 直接使用场景相机输出选图界面所用的实景。
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {MAPS} from '../src/mapData.js';
const shots={
  zx:[-4,7,45,0,14.1,20,74],
  chongqing:[0,10,52,0,13,-15],
  meridian:[-3,8,36,0,7,-2],
  lianqiu:[7.8,6.3,8.4,-2,3.45,-6,74],
  iceberg:[-30,7,40,-34,4,6],
  ballast:[-12,14,-4,-35,9,-30],
  solstice:[18,10,38,-3,7,10],
  cloudline:[-13,8,28,5,7,-4],
};
const dir=new URL('../assets/maps/',import.meta.url);
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1200,height:800}});
  page.on('pageerror',e=>{throw e;});
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:8080');
  await page.waitForSelector('.mapCard');
  for(const [i,map] of MAPS.entries()){
    if(process.env.SIM_MAP&&process.env.SIM_MAP!==map.id)continue;
    const data=await page.evaluate(async({i,shot})=>{
      const {G}=await import('tactical-protocol');
      if(G.match)G.hooks.resetMatch('map');
      document.querySelectorAll('.mapCard')[i].click();
      document.querySelector('.obsBtn').click();
      G.paused=true;
      for(const e of G.ents)e.mesh.visible=false;
      for(const b of G.dynColliders)if(b.mesh)b.mesh.visible=false;
      G.scene.userData.transit?.(1.1);
      G.camera.position.set(...shot.slice(0,3));
      G.camera.lookAt(...shot.slice(3,6));
      G.camera.fov=shot[6]||54;G.camera.updateProjectionMatrix();
      G.renderer.shadowMap.needsUpdate=true;
      G.renderer.render(G.scene,G.camera);
      return G.renderer.domElement.toDataURL('image/jpeg',.91).split(',')[1];
    },{i,shot:shots[map.id]});
    await writeFile(new URL(map.id+'.jpg',dir),Buffer.from(data,'base64'));
    console.log(map.id);
  }
}finally{await browser.close();}

import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {AGENT_LIST,AGENTS} from '../src/config.js';
import {WORLD} from '../src/mapData.js';

const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:960,height:640}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:8080');
  await page.click('#toAgents');
  for(const id of AGENT_LIST){
    const name=AGENTS[id].displayName;
    const result=await page.evaluate(async({name,world})=>{
      const {G,startRound}=await import('tactical-protocol');
      G.settings.quality='low';G.settings.shadows='off';
      G.hooks.requestLock=()=>{G.locked=true;};
      const key=code=>{
        window.dispatchEvent(new KeyboardEvent('keydown',{code,cancelable:true}));
        window.dispatchEvent(new KeyboardEvent('keyup',{code}));
      };
      const mouse=(event,button=0)=>window.dispatchEvent(new MouseEvent(event,{
        button,buttons:event==='mousedown'?(button===0?1:2):0,cancelable:true,
      }));
      const step=window.advanceTime;
      const failures=[];
      document.querySelectorAll('.agentCard').forEach(card=>{
        if(card.querySelector('h2').textContent===name)card.click();
      });
      const p=G.player;
      if(!p)throw Error('Missing card '+name);
      document.querySelector('#buyClose').click();
      for(const k of ['c','q','e','x']){
        startRound();
        // 固定靶场，防止随机阵容的压制和击杀干扰按键检查。
        for(const e of G.ents)if(e.ai)e.ai.nextThink=60;
        G.match.tPhase=G.now;step(20);
        const slot=p.ab[k],type=slot.def.type;
        const mate=G.ents.find(e=>e.team===p.team&&e!==p);
        const foe=G.ents.find(e=>e.team!==p.team);
        p.pos.set(0,0,59.4);p.yaw=0;
        p.ult=9;p.hp=45;slot.n=slot.def.max;p.pitch=-.22;
        mate.hp=45;mate.pos.copy(p.pos);mate.pos.x+=1;
        foe.pos.copy(p.pos);foe.pos.z-=5;
        if(p.agent==='reyna')p.resources.soulOrbs.push({until:G.now+3,pos:p.pos.clone()});
        if(type==='clovePickMeUp')p.abilityState.pickMeUpUntil=G.now+3;
        if(type==='cloveRevive'){p.hp=0;p.alive=false;p.abilityState.cloveReviveUntil=G.now+5;}
        if(type==='rez'||type==='cypherNeuralTheft'){
          const ent=type==='rez'?mate:foe;
          ent.alive=false;ent.hp=0;G.corpses.push({ent,pos:ent.pos.clone(),diedAt:G.now});
        }
        if(k==='c'){
          p.pitch=-1.45;
          mouse('mousedown');step(120,false);key('KeyC');step(80,false);
          if(slot.n!==slot.def.max||G.castMode||G.controlMode||G.menuOpen||G.smokeMode)
            failures.push({type,reason:'fire armed or spent C'});
          mouse('mouseup');p.pitch=-.22;
        }
        key('Key'+k.toUpperCase());
        if(type==='jettTailwind')key('KeyE');
        if(G.menuOpen){
          const map=document.querySelector('#smokeMapCanvas'),r=map.getBoundingClientRect();
          map.dispatchEvent(new MouseEvent('click',{clientX:r.left+r.width*(.5+p.pos.x/world),clientY:r.top+r.height*(.5+p.pos.z/world)}));
          if(type==='tejoSalvo' && G.menuOpen)key('Enter');
          if(G.menuOpen)key('Escape');
        }
        if(G.castMode||G.smokeMode){
          step(20);
          const button=type==='heal'?2:0;
          mouse('mousedown',button);
          if(type==='shock'||type==='recon')step(280,false);
          mouse('mouseup',button);
        }
        step(75);
        const valid=k==='x'?p.ult===0:
          type==='chamberHeadhunter'?p.slot==='hunter':
          type==='neonHighGear'?p.abilityState.neonSprinting:
          type==='skyeRegrowth'?mate.hp>45:slot.n===slot.def.max-1;
        if(!valid || G.menuOpen || G.castMode || G.smokeMode)failures.push({type,remaining:slot.n,mode:G.castMode?.def.type,alive:p.alive,phase:G.match.phase});
        if(G.controlMode){G.mouse.rmb=true;step(50);}
      }
      G.hooks.resetMatch('agent');
      return failures;
    },{name,world:WORLD});
    console.log(name,result.length?result:'ok');
    errors.push(...result);
  }
  assert.deepEqual(errors,[]);
  console.log(AGENT_LIST.length*4+' keyboard casts passed.');
}finally{await browser.close();}

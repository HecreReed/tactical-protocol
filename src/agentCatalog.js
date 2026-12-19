const abilityIntent = (type,key) => {
  if(key==='x') return 'ultimate';
  if(/heal|regrowth|pickmeup|harmonize/i.test(type)) return 'heal';
  if(/smoke|wall|cage|cover|cove|contingency|divide|fastlane|hightide/i.test(type)) return 'cover';
  if(/leap|dash|step|rendezvous|refract|gatecrash|crosscut|lightspeed|highgear|tailwind/i.test(type)) return 'escape';
  if(/recon|drone|haunt|spycam|neural|seek|dizzy|prowler|trailblazer/i.test(type)) return 'info';
  if(/turret|trap|sensor|barrier|interceptor|rose|shear|razor|nano|alarm|lockdown|trademark/i.test(type)) return 'setup';
  if(/weapon|headhunter|tourdeforce|knife|overdrive|doubletap/i.test(type)) return 'weapon';
  if(/flash|stun|pulse|leer|paranoia|seize|grav|undercut|meddle|choke|storm|nova|gravity/i.test(type)) return 'control';
  if(/nade|molly|shock|mosh|salvo|delivery|armageddon|saturate|acid|aftershock|frag/i.test(type)) return 'damage';
  return 'entry';
};

const slot = (id, key, name, type, hint, cost, max, start, cd=0, extra={}) => ({
  name, type, hint, impl:`${id}-${key}-${name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||type}`,
  cost, max, start, cd, intent:abilityIntent(type,key), icon:`./assets/agents/${id}/${key}.${id==='vector'?'svg':'png'}`, ...extra,
});

const namesZH={
  astra:'星礈',breach:'铁臂',brimstone:'炼狱',chamber:'尚勃勒',clove:'暮蝶',cypher:'零',
  deadlock:'钢锁',fade:'黑梦',gekko:'盖可',harbor:'海神',iso:'壹决',jett:'捷风',
  kayo:'K/O',killjoy:'奇乐',miks:'迷核',neon:'霓虹',omen:'幽影',phoenix:'不死鸟',
  raze:'雷兹',reyna:'芮娜',sage:'贤者',skye:'斯凯',sova:'猎枭',tejo:'钛狐',
  vector:'遐思',veto:'禁灭',viper:'蝰蛇',vyse:'维斯',waylay:'幻棱',yoru:'夜露',
};

const agent = (id, name, role, color, ultCost, desc, abilities) => ({
  name, displayName:namesZH[id], role, color, ultCost, desc, portrait:`./assets/agents/${id}/portrait.${id==='vector'?'svg':'webp'}`,
  ab: {
    c: slot(id, 'c', ...abilities.c),
    q: slot(id, 'q', ...abilities.q),
    e: slot(id, 'e', ...abilities.e),
    x: slot(id, 'x', ...abilities.x),
  },
});

export const AGENTS = {
  astra: agent('astra','Astra','Controller',0x7f66d9,7,'用星体控场',{
    c:['Gravity Well','astraGravity','聚拢并减速',150,1,1], q:['Nova Pulse','astraNova','延迟震荡',150,1,1],
    e:['Nebula / Dissipate','astraNebula','释放球形烟幕',0,2,2,25,{free:true}], x:['Astral Form / Cosmic Divide','astraDivide','立墙分割战场',0,1,0,0,{free:true}],
  }),
  breach: agent('breach','Breach','Initiator',0xd8a75a,9,'隔墙震荡开路',{
    c:['Aftershock','quake','定点延时爆破',200,1,1], q:['Flashpoint','wallFlash','闪盲前方敌人',250,2,1],
    e:['Fault Line','stunWave','向前震荡',0,1,1,40,{free:true}], x:['Rolling Thunder','bigStun','大范围震荡',0,1,0,0,{free:true}],
  }),
  brimstone: agent('brimstone','Brimstone','Controller',0xf5c56b,8,'远程掩护队友',{
    c:['Stim Beacon','stimBeacon','放置增益信标',200,1,1], q:['Incendiary','molly','投掷燃烧弹',250,1,1],
    e:['Sky Smoke','smokeSky','点地图布烟',0,3,3,19.25,{free:true}], x:['Orbital Strike','orbital','点图轨道轰炸',0,1,0,0,{free:true}],
  }),
  chamber: agent('chamber','Chamber','Sentinel',0xd8b45a,8,'架枪后传送',{
    c:['Trademark','chamberTrademark','部署感应器',200,1,1], q:['Headhunter','chamberHeadhunter','切换专用手枪',100,8,0],
    e:['Rendezvous','chamberRendezvous','放锚再按传送',0,1,1,30,{free:true}], x:['Tour De Force','chamberTourDeForce','装备五发狙击枪',0,1,0,0,{free:true}],
  }),
  clove: agent('clove','Clove','Controller',0xe48ac5,8,'阵亡后仍能布烟',{
    c:['Pick-me-up','clovePickMeUp','击杀后回复',200,1,1], q:['Meddle','cloveMeddle','暂时削减生命',250,1,1],
    e:['Ruse','cloveRuse','点图布烟',0,2,2,30,{free:true}], x:['Not Dead Yet','cloveRevive','5秒内复活',0,1,0,0,{free:true}],
  }),
  cypher: agent('cypher','Cypher','Sentinel',0xd8d0b8,6,'布置监控网',{
    c:['Trapwire','cypherTrapwire','部署绊线',200,2,1], q:['Cyber Cage','cypherCage','再按展开烟幕',100,2,1],
    e:['Spycam','cypherSpycam','操控摄像头',0,1,1,30,{free:true}], x:['Neural Theft','cypherNeuralTheft','利用尸体定位敌人',0,1,0,0,{free:true}],
  }),
  deadlock: agent('deadlock','Deadlock','Sentinel',0xe0b8c8,7,'封锁狭窄通道',{
    c:['GravNet','deadlockGravNet','迫使敌人蹲行',200,1,1], q:['Sonic Sensor','deadlockSensor','部署感应器',200,2,1],
    e:['Barrier Mesh','deadlockBarrier','右键旋转屏障',0,1,1,40,{free:true}], x:['Annihilation','deadlockAnnihilation','束缚并延迟击杀',0,1,0,0,{free:true}],
  }),
  fade: agent('fade','Fade','Initiator',0x6a5acd,8,'追踪并困住敌人',{
    c:['Prowler','fadeProwler','操控猎兽致盲',250,2,1], q:['Seize','fadeSeize','限制移动范围',200,1,1],
    e:['Haunt','fadeHaunt','显示区域内敌人',0,1,1,40,{free:true}], x:['Nightfall','fadeNightfall','震荡并标记敌人',0,1,0,0,{free:true}],
  }),
  gekko: agent('gekko','Gekko','Initiator',0x8bd450,7,'靠近按F回收伙伴',{
    c:['Mosh Pit','gekkoMosh','投掷伤害区',250,1,1], q:['Wingman','gekkoWingman','伙伴自动追敌',300,1,1],
    e:['Dizzy','gekkoDizzy','飞行致盲',0,1,1,10,{free:true}], x:['Thrash','gekkoThrash','近身压制敌人',0,1,0,0,{free:true}],
  }),
  harbor: agent('harbor','Harbor','Controller',0x3fa8a0,7,'水幕掩护推进',{
    c:['Storm Surge','harborStormSurge','减速并致盲',200,1,1], q:['High Tide','harborHighTide','水墙遮挡视线',300,1,1],
    e:['Cove','harborCove','再按激活护盾',0,1,1,40,{free:true}], x:['Reckoning','harborReckoning','震荡并致盲',0,1,0,0,{free:true}],
  }),
  iso: agent('iso','Iso','Duelist',0x6d5dfc,7,'隔离目标单挑',{
    c:['Contingency','isoContingency','移动挡弹屏障',250,1,1], q:['Undercut','isoUndercut','使前方敌人易伤',200,1,1],
    e:['Double Tap','isoDoubleTap','击杀获得护盾',0,1,1,20,{free:true}], x:['Kill Contract','isoKillContract','与瞄准目标决斗',0,1,0,0,{free:true}],
  }),
  jett: agent('jett','Jett','Duelist',0x8fd3ff,8,'空中按空格滑翔',{
    c:['Cloudburst','smokeProj','按住引导烟幕',200,2,1], q:['Updraft','updraft','垂直升空',150,2,1],
    e:['Tailwind','jettTailwind','再按冲刺',0,1,1,0,{free:true}], x:['Blade Storm','knifeUlt','装备五把飞刀',0,1,0,0,{free:true}],
  }),
  kayo: agent('kayo','KAY/O','Initiator',0x9fb4ff,8,'压制敌方技能',{
    c:['FRAG/ment','fragNade','多段破片雷',200,1,1], q:['FLASH/drive','flash','投掷闪光弹',250,2,1],
    e:['ZERO/point','suppressNade','延时压制刃',0,1,1,40,{free:true}], x:['NULL/cmd','kayoNullCmd','压制并可被扶起',0,1,0,0,{free:true}],
  }),
  killjoy: agent('killjoy','Killjoy','Sentinel',0xffd447,9,'用装置驻守',{
    c:['Nanoswarm','nanoSwarm','投掷伤害区',200,2,1], q:['ALARMBOT','alarmBot','部署感应器',200,1,1],
    e:['TURRET','turret','架设自动炮塔',0,1,1,0,{free:true}], x:['Lockdown','lockdown','延迟封锁区域',0,1,0,0,{free:true}],
  }),
  miks: agent('miks','Miks','Controller',0xe562a7,8,'声波支援队友',{
    c:['M-pulse','miksPulse','左键震荡右键治疗',200,1,1], q:['Harmonize','miksHarmonize','强化自己和队友',200,1,1],
    e:['Waveform','miksWaveform','点地图布烟',0,2,2,30,{free:true}], x:['Bassquake','miksBassquake','击退并震荡',0,1,0,0,{free:true}],
  }),
  neon: agent('neon','Neon','Duelist',0x58b8ff,8,'高速冲刺突破',{
    c:['Fast Lane','neonFastLane','展开双排掩护',300,1,1], q:['Relay Bolt','neonRelayBolt','弹射双震荡',200,2,1],
    e:['High Gear','neonHighGear','冲刺时蹲下滑铲',0,1,1,0,{free:true}], x:['Overdrive','neonOverdrive','发射电能束',0,1,0,0,{free:true}],
  }),
  omen: agent('omen','Omen','Controller',0x8a6fd8,7,'借烟幕传送',{
    c:['Shrouded Step','shadowStep','短距传送',100,2,1], q:['Paranoia','paranoia','致盲前方敌人',250,1,1],
    e:['Dark Cover','smokeSky','穿墙选择烟位',0,2,2,30,{free:true}], x:['From the Shadows','shadowUlt','点地图传送',0,1,0,0,{free:true}],
  }),
  phoenix: agent('phoenix','Phoenix','Duelist',0xff7a30,6,'站在自己的火里回血',{
    c:['Blaze','firewall','铺设火墙',150,1,1], q:['Hot Hands','hotHands','投出火球',200,1,0],
    e:['Curveball','flash','左右弧闪',250,2,1,0,{free:true}], x:['Run it Back','phoenixRunItBack','结束时返回起点',0,1,0,0,{free:true}],
  }),
  raze: agent('raze','Raze','Duelist',0xff9a3d,8,'用爆炸清场',{
    c:['Boom Bot','boomBot','释放追击机器人',300,1,1], q:['Blast Pack','razeBlastPack','再按引爆炸药',200,2,1],
    e:['Paint Shells','bignade','投掷集束雷',0,1,1,0,{free:true}], x:['Showstopper','rocketUlt','发射火箭弹',0,1,0,0,{free:true}],
  }),
  reyna: agent('reyna','Reyna','Duelist',0xc45ad0,6,'击杀获取魂球',{
    c:['Leer','reynaLeer','放置致盲之眼',250,2,1], q:['Devour','reynaDevour','消耗魂球治疗',200,2,1],
    e:['Dismiss','reynaDismiss','消耗魂球避伤',0,2,1,0,{free:true}], x:['Empress','reynaEmpress','提升战斗速度',0,1,0,0,{free:true}],
  }),
  sage: agent('sage','Sage','Sentinel',0xe8e6da,8,'救治队友',{
    c:['Barrier Orb','wall','右键旋转冰墙',400,1,1], q:['Slow Orb','slowProj','投出减速球',200,2,1],
    e:['Healing Orb','heal','左键队友右键自己',0,1,1,40,{free:true}], x:['Resurrection','rez','复活附近队友',0,1,0,0,{free:true}],
  }),
  skye: agent('skye','Skye','Initiator',0x9fe08a,8,'侦察和治疗',{
    c:['Regrowth','skyeRegrowth','消耗治疗池',200,1,1], q:['Trailblazer','skyeTrailblazer','操控侦察兽震荡',250,1,1],
    e:['Guiding Light','skyeGuidingLight','再按引爆闪光',0,2,2,40,{free:true}], x:['Seekers','skyeSeekers','追踪三名敌人',0,1,0,0,{free:true}],
  }),
  sova: agent('sova','Sova','Initiator',0x69c77e,8,'标记敌人远程打击',{
    c:['Owl Drone','sovaDrone','操控无人机',400,1,1], q:['Shock Bolt','shock','蓄力爆破箭',150,2,1],
    e:['Recon Bolt','recon','蓄力侦察箭',0,1,1,40,{free:true}], x:["Hunter's Fury",'hunterUlt','发射穿墙能量箭',0,1,0,0,{free:true}],
  }),
  tejo: agent('tejo','Tejo','Initiator',0xe7783f,8,'远程轰炸',{
    c:['Stealth Drone','tejoDrone','操控无人机侦察',300,1,1], q:['Special Delivery','tejoDelivery','右键反弹爆破',200,1,1],
    e:['Guided Salvo','tejoSalvo','点图单发或双发',0,1,1,40,{free:true}], x:['Armageddon','tejoArmageddon','沿直线连续轰炸',0,1,0,0,{free:true}],
  }),
  vector: agent('vector','Vector','Duelist',0x25e6bc,7,'隔空拾取武器和包',{
    c:['折光弹','vectorFlash','投掷弹跳闪光弹',200,2,1], q:['跃迁','vectorLeap','向前腾跃',150,1,1],
    e:['牵引场','vectorGravity','吸引附近敌人',0,1,1,32,{free:true}], x:['失重区','vectorLift','悬空区域内敌人',0,1,0,0,{free:true}],
  }),
  veto: agent('veto','Veto','Sentinel',0x55b77a,7,'拦截敌方投掷物',{
    c:['Crosscut','vetoCrosscut','再按返回锚点',200,1,1], q:['Chokehold','vetoChokehold','设置减速区',200,1,1],
    e:['Interceptor','vetoInterceptor','部署拦截器',0,1,1,40,{free:true}], x:['Evolution','vetoEvolution','恢复并抵抗减益',0,1,0,0,{free:true}],
  }),
  viper: agent('viper','Viper','Controller',0x59d97f,9,'消耗燃料维持毒幕',{
    c:['Snake Bite','acidPool','投出酸液',200,2,1], q:['Poison Cloud','toxicSmoke','开关毒云',200,1,1],
    e:['Toxic Screen','toxicWall','开关毒墙',0,1,1,0,{free:true}], x:["Viper's Pit",'toxicDome','展开大范围毒雾',0,1,0,0,{free:true}],
  }),
  vyse: agent('vyse','Vyse','Sentinel',0xb88de8,8,'限制敌方武器',{
    c:['Razorvine','vyseRazorvine','荆棘减速并伤敌',150,2,1], q:['Shear','vyseShear','部署陷阱',200,1,1],
    e:['Arc Rose','vyseArcRose','延时闪光',0,1,1,20,{free:true}], x:['Steel Garden','vyseSteelGarden','禁用敌方主武器',0,1,0,0,{free:true}],
  }),
  waylay: agent('waylay','Waylay','Duelist',0xf2d25c,8,'突进后返回',{
    c:['Saturate','waylaySaturate','减速并震荡',200,1,1], q:['Lightspeed','waylayLightspeed','沿移动方向突进',200,2,1],
    e:['Refract','waylayRefract','再按返回锚点',0,1,1,30,{free:true}], x:['Convergent Paths','waylayConvergent','加速并震荡前方',0,1,0,0,{free:true}],
  }),
  yoru: agent('yoru','Yoru','Duelist',0x4169e1,7,'用诱饵掩护转移',{
    c:['FAKEOUT','yoruFakeout','左键放出假人，右键预留',100,1,1], q:['BLINDSIDE','yoruBlindside','投掷弹跳闪光弹',250,2,1],
    e:['GATECRASH','yoruGatecrash','左键前送，右键留锚，再按传送',0,1,1,30,{free:true}], x:['DIMENSIONAL DRIFT','yoruDrift','加速免伤禁枪',0,1,0,0,{free:true}],
  }),
};

export const AGENT_LIST = Object.keys(AGENTS);

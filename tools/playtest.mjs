// Полный прогон игры настоящими кликами/касаниями.
// Запуск: node tools/playtest.mjs http://localhost:5173/ [m]   (m — экран телефона)
import { chromium } from 'playwright-core';
const url = process.argv[2], mobile = process.argv[3] === 'm';
const b = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext(mobile ? { viewport: { width: 400, height: 860 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1400, height: 860 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(url); await p.waitForTimeout(11000);
const G = (f) => p.evaluate(f);
const press = async (x, y) => { if (mobile) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); await p.waitForTimeout(700); };
const at = (sel) => G(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.offsetParent); if(!e) return null; const b=e.getBoundingClientRect(); return {x:b.x+b.width/2,y:b.y+b.height/2};})()`);
const click = async (sel) => { const r = await at(sel); if (!r) return false; await press(r.x, r.y); return true; };
// экранные координаты клетки (BUILD рядом с дорогой, видимая)
const cellXY = (type) => G(`(()=>{const g=window.__game, L=g.layout, V=new g.camera.position.constructor();
  const shop=document.querySelector('.shop')?.getBoundingClientRect().top ?? innerHeight;
  let best=null;
  for(let i=0;i<L.cells.length;i++){ if(L.cells[i]!==${type}) continue; if(${type}===1 && !g.units.canPlace(i)) continue; if(${type}===2 && !g.obstacles.canPlace(i)) continue;
    const c=i%36, r=(i/36)|0; const x=(c-17.5)*2, z=(r-19.5)*2; if(${type}===1 && L.roadSD(x,z).sd>4) continue;
    V.set(x,0,z).project(g.camera); const sx=(V.x+1)/2*innerWidth, sy=(1-V.y)/2*innerHeight;
    if(sx<40||sx>innerWidth-40||sy<150||sy>shop-60) continue;
    const d=Math.hypot(sx-innerWidth/2, sy-innerHeight*0.55); if(!best||d<best.d) best={i,sx,sy,d}; }
  return best;})()`);
const log = (k, v) => console.log(k.padEnd(28), typeof v === 'string' ? v : JSON.stringify(v));

await click('.menu [data-a=new]'); await p.waitForTimeout(2200);
log('1 menu -> game', await G('window.__game.state'));
// a) карточка магазина + клетка
await click('.card'); log('2 card -> place mode', await G('window.__game.interaction.mode?.key ?? null'));
let c = await cellXY(1); await press(c.sx, c.sy);
log('3 tap cell -> unit placed', await G('window.__game.units.list.map(u=>u.type)'));
await p.waitForTimeout(800);
// b) тап по траве -> круговое меню
c = await cellXY(1); await press(c.sx, c.sy);
log('4 tap grass -> radial open', await G("!document.querySelector('.radial').classList.contains('hidden')"));
const items = await G("document.querySelectorAll('.radial .radial-item').length");
await click('.radial .radial-item'); await p.waitForTimeout(800);
log('5 radial item -> placed', { items, units: await G('window.__game.units.list.length') });
// c) выбор героя -> улучшение -> продажа
await p.waitForTimeout(800);
const u = await G(`(()=>{const g=window.__game,u=g.units.list[0],V=new g.camera.position.constructor(u.x,1,u.z).project(g.camera); return {sx:(V.x+1)/2*innerWidth, sy:(1-V.y)/2*innerHeight}})()`);
await press(u.sx, u.sy);
log('6 tap unit -> panel', await G("!document.querySelector('.unit-panel').classList.contains('hidden')"));
await click('.unit-panel .btn-up');
log('7 upgrade button', await G('window.__game.units.list[0].level'));
const before = await G('window.__game.units.list.length');
await click('.unit-panel .btn-sell');
log('8 sell button', { before, after: await G('window.__game.units.list.length') });
// d) препятствие на дорогу через радиальное меню
c = await cellXY(2); if (c) { await press(c.sx, c.sy); await click('.radial .radial-item'); }
log('9 obstacle on road', await G('window.__game.obstacles.list.map(o=>o.type)'));
// e) замок
await G("document.querySelector('.card-castle').scrollIntoView({inline:'center'})"); await p.waitForTimeout(400); await click('.card-castle'); log('10 castle panel', await G("!document.querySelector('.castle-panel').classList.contains('hidden')"));
await click('.castle-panel .cu-buy'); log('11 castle upgrade', await G('window.__game.castleUpgrades.walls'));
await click('.castle-panel .panel-close');
// f) скорость, волна, пауза, настройки
await click('.hud-speed'); log('12 speed', await G('window.__game.timeScale'));
await click('.hud-call'); await p.waitForTimeout(500); log('13 call wave', await G('window.__game.waves.wave'));
await click('.hud-pause'); log('14 pause -> modal', await G("window.__game.paused && !document.querySelector('.modal').classList.contains('hidden')"));
await click('.modal [data-a=settings]');
await click('.modal [data-q=low]'); log('15 quality button', await G('window.__game.quality'));
const sl = await G(`(()=>{const e=document.querySelector('.modal [data-v=music]'); const b=e.getBoundingClientRect(); return {x:b.x+4, y:b.y+b.height/2}})()`);
await press(sl.x, sl.y); log('16 music slider', await G('window.__game.audio.vol.music'));
await click('.modal [data-a=back]'); await click('.modal [data-a=resume]');
log('17 resume', await G('!window.__game.paused'));
// g) поражение -> кнопки
await G('window.__game.damageBase(99999)'); await p.waitForTimeout(3500);
log('18 game over modal', await G("document.querySelector('.modal-box h2')?.textContent"));
await click('.modal [data-a=again]'); await p.waitForTimeout(1000);
log('19 play again', await G('window.__game.state + " wave " + window.__game.waves.wave'));
await click('.hud-pause'); await click('.modal [data-a=menu]'); await p.waitForTimeout(800);
log('20 back to main menu', await G('window.__game.state'));
log('errors', errs.length ? errs.slice(0, 5) : 'none');
await b.close();

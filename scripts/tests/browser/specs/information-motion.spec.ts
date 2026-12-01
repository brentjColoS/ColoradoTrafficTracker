import type {Locator} from '@playwright/test';
import {expect,test} from '../fixtures/dashboard';

async function sampleTrack(track:Locator,name:string,phase:number,beadSelector?:string) {
  return track.evaluate(async (rail,{name,phase,beadSelector})=>{
    const bead=beadSelector ? rail.querySelector(beadSelector) : rail;
    if(!bead)throw new Error('Missing animation marker');
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    const animation=bead.getAnimations({subtree:true}).find((a): a is CSSAnimation=>a instanceof CSSAnimation && a.animationName===name);
    if(!animation?.effect)throw new Error(`Missing ${name}`);
    animation.pause();
    await animation.ready;
    const {delay=0,duration}=animation.effect.getTiming();
    animation.currentTime=delay+Number(duration)*phase;
    const style=getComputedStyle(bead,beadSelector ? null : '::after');
    if(beadSelector){
      const bounds=bead.getBoundingClientRect(), trackBounds=rail.getBoundingClientRect();
      return {left:bounds.left-trackBounds.left,right:bounds.right-trackBounds.left,
        opacity:Number(style.opacity),width:trackBounds.width};
    }
    const width=parseFloat(style.width);
    const x=parseFloat(style.left);
    const dx=style.transform==='none'?0:new DOMMatrix(style.transform).m41;
    return {left:x+dx,right:x+dx+width,opacity:Number(style.opacity),width:rail.clientWidth};
  },{name,phase,beadSelector});
}

test('System travel markers stay on their rails across window resizes',async({page,dashboard})=>{
  await page.goto(dashboard.url+'/dashboard/system.html');
  const steps=page.locator('.system-plain-flow ol');
  const connector=page.locator('.runtime-connector').first();
  const verification=page.locator('#verificationConsole');
  const rail=verification.locator('.verification-track-line');
  for(const width of [1440,820,2560,1024]) {
    await page.setViewportSize({width,height:1080});
    const signal=await sampleTrack(steps,'system-signal',.82);
    expect(signal.opacity).toBeCloseTo(1);
    expect(signal.left).toBeGreaterThan(signal.width*.82);
    expect(signal.right).toBeLessThanOrEqual(signal.width*.93+1);
    const packet=await sampleTrack(connector,'runtime-packet',.4);
    expect(Math.abs(packet.right-packet.width)).toBeLessThan(1);
    await verification.scrollIntoViewIfNeeded();
    await expect(verification).toHaveClass(/is-active/);
    const runner=await sampleTrack(rail,'verification-runner',.62,'i');
    expect(Math.abs(runner.left-runner.width*2/3)).toBeLessThan(1);
  }
  await page.setViewportSize({width:390,height:844});
  expect(await steps.evaluate(el=>getComputedStyle(el,'::after').display)).toBe('none');
  expect(await connector.evaluate(el=>getComputedStyle(el,'::after').animationName)).toBe('runtime-packet-mobile');
});

test('API markers meet on the middle of the rail after resizing',async({page,dashboard})=>{
  await page.goto(dashboard.url+'/dashboard/api.html');
  const rail=page.locator('.access-handoff');
  for(const width of [1440,820,2560,1024]) {
    await page.setViewportSize({width,height:1080});
    const left=await sampleTrack(rail,'access-merge-left',.56,'span:first-child');
    const right=await sampleTrack(rail,'access-merge-right',.56,'span:last-child');
    for(const dot of [left,right])expect(Math.abs((dot.left+dot.right)/2-dot.width/2)).toBeLessThan(1);
  }
  await page.setViewportSize({width:390,height:844});
  await expect(rail.locator('span').first()).toBeHidden();
});

test('System headline and verification remain still with reduced motion unless overridden',async({page,dashboard})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(dashboard.url+'/dashboard/system.html');
  const hero=page.locator('.system-hero');
  const source=hero.locator('.system-hero-source');
  const highlight=hero.locator('.system-hero-highlight-line').first();
  const underlines=async (locator:Locator)=>locator.evaluate(el=>['::before','::after'].map(part=>getComputedStyle(el,part).animationName));
  await expect(hero).toHaveClass(/is-visible/);
  await expect.poll(()=>underlines(source)).toEqual(['none','none']);
  await expect.poll(()=>underlines(highlight)).toEqual(['none','none']);
  expect(await highlight.evaluate(el=>new DOMMatrix(getComputedStyle(el,'::before').transform).a)).toBe(1);
  const verification=page.locator('#verificationConsole');
  const stage=verification.locator('.verification-stage-icon').first();
  await verification.scrollIntoViewIfNeeded();
  await expect(verification).toHaveClass(/is-active/);
  await expect(stage).toHaveCSS('animation-name','none');
  await page.locator('[data-motion-toggle]').click();
  await expect(page.locator('html')).toHaveAttribute('data-motion','full');
  await expect(stage).toHaveCSS('animation-name','verification-stage-pulse');
  await hero.scrollIntoViewIfNeeded();
  await expect(hero).toHaveClass(/is-visible/);
  await expect.poll(()=>underlines(source)).toEqual(['system-source-thick-loop','system-source-thin-loop']);
  await expect.poll(()=>underlines(highlight)).toEqual(['system-highlight-thick-loop','system-highlight-thin-loop']);
});

test('API loading dot stays static with reduced motion unless overridden',async({page,dashboard})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  let finish!:()=>void;
  const pending=new Promise<void>(resolve=>{finish=resolve;});
  await page.route('**/traffic/latest?**',async route=>{
    await pending;
    await route.fulfill({json:{fixture:true}});
  });
  await page.goto(dashboard.url+'/dashboard/api.html');
  const state=page.locator('#apiResponseState');
  const dot=()=>state.evaluate(el=>{
    const style=getComputedStyle(el,'::before');
    return {display:style.display,animation:style.animationName};
  });
  try {
    await page.locator('#apiRun').click();
    await expect(state).toHaveText('Loading');
    await expect.poll(dot).toEqual({display:'block',animation:'none'});
    await page.locator('[data-motion-toggle]').click();
    await expect(page.locator('html')).toHaveAttribute('data-motion','full');
    await expect.poll(dot).toEqual({display:'block',animation:'api-status-pulse'});
  } finally {
    finish();
  }
  await expect(state).toContainText('200');
});

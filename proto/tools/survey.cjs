// node survey.cjs <layout> <outdir> [w] [h] : every page's height, controls and text, with a picture of each
const { chromium } = require('playwright'); const fs=require('fs');
const [,, layout, out, w='393', h='851', who='busy']=process.argv;
(async()=>{ fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch(); const c=await b.newContext({viewport:{width:+w,height:+h},hasTouch:+w<900}); const p=await c.newPage(); p.setDefaultTimeout(4000);
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>m.type()==='error'&&!/ERR_|Failed to load/.test(m.text())&&errs.push(m.text()));
await p.addInitScript(([l])=>localStorage.setItem('mt-proto.layout',l),[layout]);
await p.goto('http://localhost:4199/'); await p.waitForSelector('.topbar');
if(who==='new'){await p.click('text=Empty');await p.waitForTimeout(500)}
await p.waitForTimeout(900);
const res={};
const snap=async(n)=>{await p.waitForTimeout(450);
 const r=await p.evaluate(()=>({h:document.documentElement.scrollHeight,wide:document.documentElement.scrollWidth>innerWidth,controls:[...document.querySelectorAll('#root button,#root input,#root select,#root textarea,#root a')].map(e=>(e.getAttribute('aria-label')||e.innerText||e.placeholder||e.type||'').replace(/\s+/g,' ').trim()),text:document.querySelector('#root').innerText}));
 res[n]=r; await p.screenshot({path:`${out}/${n}.png`,fullPage:true});};
globalThis.p=p;
const G=await import(process.env.FLOW||'./flow_old.mjs'); await G.default(p,snap);
fs.writeFileSync(out+'/data.json',JSON.stringify(res,null,1));
for(const[k,v]of Object.entries(res))console.log(k.padEnd(14),String(v.h).padStart(6),(v.h/851).toFixed(1),'ctl',v.controls.length,v.wide?'SIDEWAYS':'');
console.log('errors',[...new Set(errs)]); await b.close()})();

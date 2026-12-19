const assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const smart=require('../smart_wisdom.js');
const data=require('../curated_quotes.json');
const root=path.resolve(__dirname,'..');
const normalize=s=>String(s||'').replace(/\s+/g,' ').trim();
async function main(){
 let passed=0,unsupported=0;
 for(const q of data){
   try{
     const p=smart.plan(q);
     assert.equal(p.slides.slice(1).map(s=>s.text).join(' '),normalize(q.screen));
     assert.equal(p.slides[0].text,normalize(q.hook));assert(p.total>=7&&p.total<=24);passed++;
   }catch(e){if(e.code==='ERR_ASSERTION')throw e;unsupported++}
 }
 assert(passed>=Math.floor(data.length*.95),'Most curated quotes must support smart format');
 assert.equal(new Set([0,1,2,3].map(smart.selectCTA)).size,4);assert.equal(smart.selectCTA(4),smart.selectCTA(0));
 const answer=await smart.withFallback(async()=>{throw Error('forced render failure')},async()=>42,console.log);assert.equal(answer,42);
 assert.equal(await smart.withFallback(async()=>7,async()=>{throw Error('legacy unexpectedly ran')}),7);
 console.log('Curated plans:',passed,'eligible;',unsupported,'legacy-only. Fallback test passed.');
 if(process.argv.includes('--unit-only'))return;
 const puppeteer=require('puppeteer-core');
 const CHROME_PATH=['/usr/bin/google-chrome-stable','/usr/bin/google-chrome','/usr/bin/chromium-browser','/usr/bin/chromium'].find(p=>fs.existsSync(p));
 const out=path.resolve(process.argv[2]||'/tmp/smart-ci');fs.mkdirSync(out,{recursive:true});
 const chosen=[];
 const patterns=[/ధైర్య|భయం/,/గౌరవ|బంధ|ఒంటరి/,/మనసు|ప్రశాంత|ఒత్తిడి/];
 for(const r of patterns){
   const found=data.find(q=>r.test(q.screen)&&q.hook&&q.screen.trim().split(/\s+/).length>=22&&!chosen.includes(q));
   if(found)chosen.push(found);
 }
 assert(chosen.length>=2,'Need at least two real curated examples');
 const usedBg=[];
 async function get(url,opts={},timeout=30000){return fetch(url,{...opts,signal:AbortSignal.timeout(timeout)})}
 for(let i=0;i<chosen.length;i++){
  const q=chosen[i],WORK_DIR=path.join(out,'sample-'+i);fs.mkdirSync(WORK_DIR,{recursive:true});
  const bg=await smart.pickFootage(q,{WORK_DIR,state:()=>({usedBg}),get,log:console.log});usedBg.push(bg.id);
  const mp4=await smart.renderSmart({bg:bg.path,bgIsVideo:true,q,top:q.topLabel,deps:{puppeteer,CHROME_PATH,WORK_DIR,ctaIndex:i===2?3:i,pickBgm:()=>path.join(root,'assets','bgm-motivation.mp3'),log:console.log}});
  fs.copyFileSync(mp4,path.join(out,'example-'+(i+1)+'.mp4'));
  fs.writeFileSync(path.join(out,'example-'+(i+1)+'.json'),JSON.stringify({title:q.title,hook:q.hook,screen:q.screen,pexelsId:bg.id,seconds:smart.plan(q).total},null,2));
 }
 console.log('All live smart previews verified. No upload.');
}
main().catch(e=>{console.error(e);process.exitCode=1});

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
     assert.equal(p.slides[0].text,normalize(q.hook));assert(p.total>=11.99&&p.total<=24);
     const history=[];
     for(let i=0;i<3;i++)history.push({visualQuery:smart.topicQueries(q,history)[0]});
     assert.equal(new Set(history.map(x=>x.visualQuery)).size,3);
     assert(p.slides.slice(1).every(x=>x.text.split(/\s+/).length/x.seconds<=2.551));passed++;
   }catch(e){if(e.code==='ERR_ASSERTION')throw e;unsupported++}
 }
 assert(passed===data.length,'Most curated quotes must support smart format');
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
 chosen.push(data.filter(q=>!chosen.includes(q)).sort((a,b)=>smart.plan(b).total-smart.plan(a).total)[0]);
 const usedBg=[];
 async function get(url,opts={},timeout=30000){return fetch(url,{...opts,signal:AbortSignal.timeout(timeout)})}
 for(let i=0;i<chosen.length;i++){
  const q=chosen[i],WORK_DIR=path.join(out,'sample-'+i);fs.mkdirSync(WORK_DIR,{recursive:true});
  const bg=await smart.pickFootage(q,{WORK_DIR,state:()=>({usedBg}),get,log:console.log});assert(!usedBg.includes(bg.id));usedBg.push(bg.id);
  const mp4=await smart.renderSmart({bg:bg.path,bgIsVideo:true,q,top:q.topLabel,deps:{puppeteer,CHROME_PATH,WORK_DIR,ctaIndex:i,pickBgm:()=>path.join(root,'assets','bgm-motivation.mp3'),log:console.log}});
  fs.copyFileSync(mp4,path.join(out,'example-'+(i+1)+'.mp4'));
  fs.writeFileSync(path.join(out,'example-'+(i+1)+'.json'),JSON.stringify({title:q.title,hook:q.hook,screen:q.screen,pexelsId:bg.id,seconds:smart.plan(q).total},null,2));
 }
 // Compile the actual legacy renderer without invoking the upload entrypoint.
 const source=fs.readFileSync(path.join(root,'wisdom_simple.js'),'utf8');
 const boundary=source.indexOf('async function main(){');
 assert(boundary>0);
 const legacy=new Function('require','__dirname',source.slice(0,boundary)+'\nreturn render;')(require,root);
 const q=chosen[0],clip=path.join(out,'sample-0','smart-bg.mp4');
 const fallback=await smart.withFallback(
   ()=>smart.renderSmart({bg:clip,bgIsVideo:true,q,top:q.topLabel,deps:{WORK_DIR:out,puppeteer,CHROME_PATH:null}}),
   ()=>legacy(clip,true,q,q.topLabel), console.log);
 const exec=require('node:child_process').execFileSync;
 const info=JSON.parse(exec('ffprobe',['-v','error','-show_streams','-show_format','-of','json',fallback]));
 assert(info.streams.some(x=>x.codec_type==='video'&&x.width===1080&&x.height===1920));
 assert(info.streams.some(x=>x.codec_type==='audio')&&Number(info.format.duration)>1);
 exec('ffmpeg',['-v','error','-xerror','-i',fallback,'-f','null','-']);
 console.log('Legacy MP4 decoded successfully',info.format.duration);
 console.log('All live smart previews verified. No upload.');
}
main().catch(e=>{console.error(e);process.exitCode=1});

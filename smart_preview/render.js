/** Isolated preview only. No YouTube API, no state writes, no scheduled action. */
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname,'..');
const samples = require('./samples.json');
const W=1080,H=1920,FPS=30;
const timelineSeconds = [2.0,3.7,3.7,3.7,1.0];
const total = timelineSeconds.reduce((a,b)=>a+b,0);
const fontCandidates = [
  path.join(root,'assets/fonts/Mandali-Regular.ttf'),
  '/usr/share/fonts/truetype/noto/NotoSansTelugu-Regular.ttf'
];
const headCandidates = [
  path.join(root,'assets/fonts/Ramabhadra-Regular.ttf'),
  '/usr/share/fonts/truetype/noto/NotoSansTelugu-Bold.ttf'
];
const bodyFont=fontCandidates.find(p=>fs.existsSync(p)),headFont=headCandidates.find(p=>fs.existsSync(p));
const bgm = path.join(root,'assets','bgm-motivation.mp3');
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function html(sample,index){
  const hook=index===0||index===4, beat=hook?{lines:sample.hook,highlight:1}:sample.beats[index-1];
  const rows=beat.lines.map((s,i)=>'<span class="'+(i===beat.highlight?'gold':'')+'">'+escape(s)+'</span>').join('');
  return `<!doctype html><html lang="te"><head><meta charset="utf-8"><style>
  @font-face{font-family:Body;src:url('${pathToFileURL(bodyFont)}')}
  @font-face{font-family:Headline;src:url('${pathToFileURL(headFont)}')}
  *{box-sizing:border-box}html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:transparent}
  .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(9,12,19,.48) 0%,rgba(9,12,19,.13) 21%,rgba(9,12,19,.52) 40%,rgba(9,12,19,.78) 70%,rgba(9,12,19,.48) 89%,rgba(9,12,19,.60) 100%)}
  .brand{position:absolute;left:92px;top:214px;color:#f1e5c8;font:600 30px Arial,sans-serif;letter-spacing:6px;display:flex;align-items:center;gap:14px;text-shadow:0 2px 10px #0009}
  .brand i{display:inline-block;width:36px;height:2px;background:#e9cc86}
  .content{position:absolute;left:86px;right:168px;top:668px;min-height:590px;display:flex;flex-direction:column;justify-content:center;align-items:flex-start}
  .theme{font:600 25px Arial,sans-serif;letter-spacing:4px;color:#e9cc86;margin-bottom:28px}
  .text{width:100%;font-family:${hook?'Headline':'Body'},sans-serif;font-size:${hook?106:91}px;font-weight:400;line-height:1.33;letter-spacing:0;color:#fff8eb;text-shadow:0 4px 20px #000a,0 2px 3px #0009}
  .text span{display:block;white-space:nowrap}.gold{color:#f4d285}
  .rule{width:78px;height:4px;border-radius:2px;background:#e9cc86;margin-top:32px}
  .progress{position:absolute;left:90px;right:180px;top:1450px;display:flex;gap:8px}
  .progress b{height:4px;flex:1;border-radius:2px;background:#fff4}.progress .on{background:#e9cc86}
  </style></head><body><div class="shade"></div><div class="brand"><i></i>TRUE SUTRA</div><div class="content"><div class="theme">${escape(sample.theme)}</div><div class="text">${rows}</div><div class="rule"></div></div><div class="progress">${[0,1,2,3].map(i=>'<b class="'+(i<=(index===4?0:index)?'on':'')+'"></b>').join('')}</div></body></html>`;
}
function ff(args){return execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args.map(String)],{stdio:'pipe',maxBuffer:4*1024*1024});}
function probe(file){return JSON.parse(execFileSync('ffprobe',['-v','error','-show_format','-show_streams','-of','json',file],{encoding:'utf8'}));}
async function get(url,opts={},timeout=25000){const signal=AbortSignal.timeout(timeout);return fetch(url,{...opts,signal});}
async function getFootage(sample,dir,used){
  const key=process.env.PEXELS_API_KEY;
  if(!key)throw Error('Existing PEXELS_API_KEY required for real motion footage. No substitute animation.');
  for(const query of sample.queries){
    const r=await get('https://api.pexels.com/videos/search?orientation=portrait&per_page=20&query='+encodeURIComponent(query),{headers:{Authorization:key}});
    if(!r.ok){console.log('Pexels HTTP',r.status);continue;}
    const j=await r.json();
    const candidates=(j.videos||[]).filter(v=>v.duration>=total&&v.height>v.width&&!used.has(v.id)).sort((a,b)=>b.duration-a.duration);
    for(const v of candidates.slice(0,6)){
      const f=(v.video_files||[]).filter(f=>f.file_type==='video/mp4'&&f.height>=1280&&f.height>f.width).sort((a,b)=>Math.abs(a.width-W)-Math.abs(b.width-W))[0];
      if(!f)continue;
      try{
        const rr=await get(f.link,{},60000);if(!rr.ok)continue;
        const buf=Buffer.from(await rr.arrayBuffer());if(buf.length<10000||buf.length>100*1024*1024)continue;
        const out=path.join(dir,'footage.mp4');fs.writeFileSync(out,buf);
        const meta=probe(out);if(Number(meta.format.duration)<total)continue;
        used.add(v.id);
        return {file:out,attribution:{pexelsId:v.id,creator:v.user?.name||null,page:v.url||null,query}};
      }catch(e){console.log('Footage candidate unavailable');}
    }
  }
  throw Error('No suitable portrait footage; no generic/random fallback in preview.');
}
async function render(sample,out,used){
  const puppeteer=require('puppeteer-core');
  const dir=path.join(out,sample.id);fs.mkdirSync(dir,{recursive:true});
  const {file,attribution}=await getFootage(sample,dir,used);
  fs.writeFileSync(path.join(dir,'source.json'),JSON.stringify(attribution,null,2));
  const chrome=process.env.CHROME_PATH||['/usr/bin/google-chrome-stable','/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(p=>fs.existsSync(p));
  if(!chrome||!bodyFont||!headFont||!fs.existsSync(bgm))throw Error('Missing Chrome, font or channel BGM');
  const browser=await puppeteer.launch({executablePath:chrome,headless:true,args:['--no-sandbox','--disable-setuid-sandbox','--allow-file-access-from-files']});
  const imgs=[];
  try{
    const page=await browser.newPage();await page.setViewport({width:W,height:H,deviceScaleFactor:1});
    for(let i=0;i<timelineSeconds.length;i++){
      const htmlPath=path.join(dir,'frame-'+i+'.html');fs.writeFileSync(htmlPath,html(sample,i));
      await page.goto(pathToFileURL(htmlPath).href,{waitUntil:'load'});await page.evaluate(async()=>{await document.fonts.load('90px Body','తెలుగు');await document.fonts.load('90px Headline','తెలుగు');await document.fonts.ready;});
      const fit=await page.evaluate(()=>{
        const text=document.querySelector('.text');const spans=[...text.querySelectorAll('span')];
        return document.fonts.check('90px Body')&&document.fonts.check('90px Headline')&&spans.every(s=>s.scrollWidth<=s.clientWidth+1)&&text.getBoundingClientRect().bottom<1400;
      });
      if(!fit)throw Error('Telugu text layout overflow in '+sample.id+' frame '+i);
      const p=path.join(dir,'frame-'+i+'.png');await page.screenshot({path:p,omitBackground:true});imgs.push(p);
    }
  }finally{await browser.close();}
  // Render at the native 9:16 size, with a different, readable text card per beat.
  const list=path.join(dir,'timeline.txt');
  fs.writeFileSync(list,imgs.map((p,i)=>"file '"+p+"'\nduration "+timelineSeconds[i]).join('\n')+"\nfile '"+imgs.at(-1)+"'\n");
  const video=path.join(out,sample.id+'.mp4');
  const vf='[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,eq=contrast=1.04:saturation=0.92[bg];[1:v]fps=30,format=rgba[over];[bg][over]overlay=0:0:format=auto,format=yuv420p[v]';
  ff(['-i',file,'-f','concat','-safe','0','-i',list,'-stream_loop','-1','-i',bgm,'-filter_complex_threads','1','-filter_complex',vf,'-map','[v]','-map','2:a:0','-t',total,'-af','volume=-10dB,afade=t=in:d=0.18,afade=t=out:st='+String(total-.25)+':d=0.25','-c:v','libx264','-preset','veryfast','-crf','20','-threads','4','-c:a','aac','-b:a','128k','-movflags','+faststart',video]);
  const result=probe(video);const v=result.streams.find(x=>x.codec_type==='video');
  if(v.width!==1080||v.height!==1920||!result.streams.some(x=>x.codec_type==='audio')||Math.abs(Number(result.format.duration)-total)>.3)throw Error('MP4 validation failed');
  ff(['-ss','0.5','-i',video,'-frames:v','1',path.join(out,sample.id+'-hook.jpg')]);
  ff(['-ss','4','-i',video,'-frames:v','1',path.join(out,sample.id+'-body.jpg')]);
  console.log('Verified',sample.id,Number(result.format.duration).toFixed(2)+'s', 'Pexels',attribution.pexelsId);
  return attribution;
}
async function main(){
  const out=path.resolve(process.argv[2]||path.join(root,'work','smart-preview'));fs.mkdirSync(out,{recursive:true});
  const used=new Set(),sources=[];
  for(const sample of samples)sources.push(await render(sample,out,used));
  fs.writeFileSync(path.join(out,'sources.json'),JSON.stringify(sources,null,2));
  console.log('Preview-only: no YouTube upload or state changes');
}
module.exports={html,samples,total};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});

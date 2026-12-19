'use strict';
// Smart quote renderer: same quote content, state, upload path and schedule.
// Callers keep the original renderer as a pre-upload fallback.
const fs=require('fs'),path=require('path');
const {execFileSync}=require('child_process');
const {pathToFileURL}=require('url');
const W=1080,H=1920,FPS=30;
function logSafe(log,s){if(typeof log==='function')log(s)}
function words(s){return String(s||'').trim().split(/\s+/).filter(Boolean)}
const normalize=s=>String(s||'').replace(/\s+/g,' ').trim();
function splitBeats(text){
  const tokens=words(text);if(tokens.length<2||tokens.length>42)throw Error('Unsupported quote word count');
  const groups=[];let p=0;
  while(p<tokens.length){
    let remaining=tokens.length-p;
    if(remaining<=10){groups.push(tokens.slice(p).join(' '));break;}
    let n=8;
    // Prefer a natural clause ending, while avoiding tiny trailing fragments.
    for(let k=10;k>=4;k--){if(p+k<tokens.length&&tokens.length-p-k>=4&&/[,.!?;…]$/.test(tokens[p+k-1])){n=k;break;}}
    if(n===8){for(let k=10;k>=4;k--){if(p+k<tokens.length&&tokens.length-p-k>=4&&/(?:ఉన్నప్పుడు|అయితే|కంటే|అని|చెప్పుకుంటే|చేస్తే|చెబితే|కావాలంటే|వల్ల|నుంచి|ఎప్పుడు|తర్వాత|లేకుండా|కాకుండా)$/.test(tokens[p+k-1])){n=k;break;}}}
    if(remaining-n<3)n=remaining;
    groups.push(tokens.slice(p,p+n).join(' '));p+=n;
  }
  if(normalize(groups.join(' '))!==normalize(text))throw Error('Text preservation error');
  return groups;
}
function plan(q){
  if(!q||q.story||!normalize(q.hook)||!normalize(q.screen))throw Error('Not a supported quote');
  const chunks=splitBeats(q.screen);
  const hookDuration=Math.max(2.35,Math.min(3.2,words(q.hook).length*.43));
  const slides=[{text:normalize(q.hook),hook:true,seconds:hookDuration}];
  chunks.forEach((t,i)=>slides.push({text:t,hook:false,seconds:Math.max(2.55,words(t).length/2.15)+(i===chunks.length-1?.75:0)}));
  const ctaSeconds=1.8;
  // Allow extra reading time on short quotes. Never truncate longer text.
  const raw=slides.slice(1).reduce((s,x)=>s+x.seconds,0);
  const target=Math.max(12-hookDuration-ctaSeconds,Math.min(raw,16-hookDuration-ctaSeconds));
  for(const slide of slides.slice(1)){
    slide.seconds=Math.max(2.2,words(slide.text).length/2.55,slide.seconds*target/raw);
  }
  const total=slides.reduce((s,x)=>s+x.seconds,0)+ctaSeconds;
  if(total<7||total>24)throw Error('Unsupported reading duration');
  return {slides,total,ctaSeconds};
}
const TOPIC_MAP=[
 [/నిద్ర|నిద్రలే|sleep/i,['morning bedroom sunlight','alarm clock morning','window curtains sunrise']],
 [/ఫోన్|స్క్రీన్|phone|social media/i,['person putting phone down','person using phone window','phone on desk']],
 [/చదువ|పరీక్ష|study|exam/i,['student reading library','person writing notebook','books study desk']],
 [/డబ్బు|ఖర్చు|ఆదాయం|money|budget/i,['person planning budget','wallet on table','person writing ledger']],
 [/మాట్లాడ|వినడం|సంభాషణ|listening/i,['friends in conversation','two people talking outdoors','person listening cafe']],
 [/బంధ|మిత్ర|స్నేహ|ప్రేమ|కుటుంబ|దగ్గర|relationship|friendship|family|trust/i,['two people walking sunset','two people sitting together park','friends walking beach']],
 [/వాయిదా|బద్ధక|procrastination/i,['person working at desk window','person writing notebook desk','quiet desk morning']],
 [/భయం|ధైర్య|courage|fear|determination|mountain trail|hiking/i,['hiker walking mountain trail sunrise','person walking uphill forest','mountain sunrise']],
 [/ఒంటరి|బాధ|దిగులు|lonely|loneliness|sad|rain|grief/i,['person walking alone beach sunset','person sitting window rain','ocean waves sunset']],
 [/మనసు|ప్రశాంత|ఒత్తిడి|calm|peace|stress|gentle/i,['gentle ocean waves golden hour','sunlight forest quiet path','calm lake sunrise']],

 [/గౌరవ|నిన్ను|నమ్మక|self.respect|self.belief|confidence/i,['person walking on beach sunset','person walking city golden hour','open road sunset']],
 [/సమయం|ఓపిక|సహన|patience|time|waiting/i,['clouds mountain sunset','slow flowing river','sunlight through trees']],
 [/కృషి|పని|విజయ|ప్రయత్న|effort|success|work|growth|focus/i,['person walking trail sunrise','working desk window sunlight','mountain dawn']],
 [/ఆశ|కొత్త|hope|new.beginning|sunrise/i,['golden sunrise mountain','sunrise road','morning sun forest']]
];
function topicQueries(q,history=[]){
  const strong=[q.title,q.hook].join(' '),body=q.screen||'',visual=[q.mood,q.image].join(' ');
  const hit=TOPIC_MAP.find(([re])=>re.test(strong))||TOPIC_MAP.find(([re])=>re.test(body))||TOPIC_MAP.find(([re])=>re.test(visual));
  const options=hit?hit[1]:['peaceful nature golden hour','ocean sunset','misty forest sunlight'];
  // Rotate related searches, preferring ones absent from recent successful uploads.
  const recent=history.slice(-40).map(row=>row?.visualQuery);
  return [...options].sort((a,b)=>recent.lastIndexOf(a)-recent.lastIndexOf(b));
}
function exec(program,args,opts={}){
 return execFileSync(program,args.map(String),{stdio:'pipe',maxBuffer:8*1024*1024,timeout:240000,...opts});
}
function probe(p){return JSON.parse(exec('ffprobe',['-v','error','-show_format','-show_streams','-of','json',p],{encoding:'utf8'}))}
function ff(args){return exec('ffmpeg',['-hide_banner','-loglevel','error','-y',...args])}
async function pickFootage(q,{WORK_DIR,state,get,log}){
  const key=process.env.PEXELS_API_KEY;if(!key)throw Error('Pexels unavailable');
  const {total}=plan(q),recent=new Set((state().usedBg||[]).map(String));
  for(const query of topicQueries(q,state().used||[])){
    try{
      const r=await get('https://api.pexels.com/videos/search?orientation=portrait&per_page=18&query='+encodeURIComponent(query),{headers:{Authorization:key}},18000);
      if(!r.ok)continue;
      const data=await r.json();
      const candidates=(data.videos||[]).filter(v=>v.duration>=total&&v.height>v.width&&!recent.has(String(v.id)));
      // Select an appropriately long clip, preferring the first relevant matches.
      for(const v of candidates.slice(0,3)){
        const f=(v.video_files||[]).filter(f=>f.file_type==='video/mp4'&&f.height>=1280&&f.height>f.width).sort((a,b)=>Math.abs(a.width-W)-Math.abs(b.width-W))[0];if(!f)continue;
        try{
          const response=await get(f.link,{},45000);if(!response.ok)continue;
          if(Number(response.headers.get('content-length')||0)>80*1024*1024)continue;
          const buf=Buffer.from(await response.arrayBuffer());if(buf.length<10000||buf.length>80*1024*1024)continue;
          const dest=path.join(WORK_DIR,'smart-bg.mp4');fs.writeFileSync(dest,buf);
          const m=probe(dest);if(Number(m.format.duration)<total)continue;
          logSafe(log,'SMART footage: '+query+' (Pexels '+v.id+')');
          return {path:dest,id:v.id,query};
        }catch(e){logSafe(log,'SMART footage candidate failed; continuing');}
      }
    }catch(e){logSafe(log,'SMART visual query unavailable; continuing');}
  }
  throw Error('No fresh matching portrait footage');
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function emphasis(text,marks){
  const clean=x=>String(x).replace(/[,.!?…"'():;]/g,'');
  const mark=new Set((Array.isArray(marks)?marks:[]).map(clean).filter(Boolean));
  return words(text).map(w=>mark.has(clean(w))?'<span class="gold">'+esc(w)+'</span>':esc(w)).join(' ');
}
const CTAS=['నచ్చితే లైక్ చేయండి','అవసరమైన వారికి షేర్ చేయండి','మీ అభిప్రాయం కామెంట్ చేయండి','రోజూ కొత్త మాట కోసం సబ్‌స్క్రైబ్ చేయండి'];
function selectCTA(index){return CTAS[((Number(index)||0)%CTAS.length+CTAS.length)%CTAS.length|0]}
function frameHtml({slide,q,top,index,count,font,headline,brightness,opacity,cta=''}){
 const body=slide.hook?esc(slide.text):emphasis(slide.text,q.highlightWords);
 const strength=brightness<60?.36:brightness>155?.66:.51;
 const size=slide.hook?112:98;
 return `<!doctype html><html lang="te"><head><meta charset="utf-8"><style>
 @font-face{font-family:Body;src:url('${pathToFileURL(font)}')}
 @font-face{font-family:Head;src:url('${pathToFileURL(headline)}')}
 *{box-sizing:border-box}html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:transparent}
 .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,11,18,.22) 0%,rgba(8,11,18,.08) 23%,rgba(8,11,18,${strength}) 43%,rgba(8,11,18,${strength}) 69%,rgba(8,11,18,.12) 88%,rgba(8,11,18,.18) 100%)}
 .brand{position:absolute;left:84px;top:190px;color:#fff0c9;font:600 30px Arial,sans-serif;letter-spacing:5px;display:flex;align-items:center;gap:12px;text-shadow:0 2px 12px #000c}
 .brand:before{content:'';width:32px;height:3px;background:#e7c77e}
 .content{position:absolute;left:80px;right:165px;top:640px;height:670px;display:flex;flex-direction:column;justify-content:center;align-items:flex-start}
 .theme{font:600 27px Arial,sans-serif;letter-spacing:2.3px;color:#ffe4a7;margin-bottom:30px;text-shadow:0 2px 8px #000c}
 .text{width:100%;font-family:${slide.hook?'Head':'Body'},sans-serif;font-size:${size}px;font-weight:700;line-height:1.34;white-space:normal;overflow-wrap:normal;color:${slide.hook?'#ffe4a7':'#fffaf2'};text-shadow:0 3px 8px #000d,0 1px 1px #000;opacity:${opacity}}
 .gold{color:#ffda85}.rule{height:4px;width:82px;background:#e9cc86;margin-top:36px;border-radius:3px}
 .cta{position:absolute;left:80px;right:165px;top:1340px;min-height:88px;padding:12px 20px;background:rgba(10,12,16,.82);border:1px solid #e9cc86;border-radius:15px;display:flex;align-items:center;justify-content:center;text-align:center;font-family:Body,sans-serif;font-weight:700;font-size:43px;line-height:1.3;color:#ffe4a7;white-space:normal;text-shadow:0 1px 3px #0009}
 .progress{position:absolute;left:85px;right:175px;top:1470px;display:flex;gap:8px}.progress b{height:5px;flex:1;border-radius:3px;background:#fff6}.progress .on{background:#f4d285}
 </style></head><body><div class="shade"></div><div class="brand">TRUE SUTRA</div><div class="content"><div class="theme">${esc(String(top||'LIFE LESSON').replace(/[^\p{L}\p{N} ]/gu,'').trim())}</div><div class="text">${body}</div><div class="rule"></div></div>${cta?'<div class="cta">'+esc(cta)+'</div>':''}<div class="progress">${Array.from({length:count},(_,i)=>'<b class="'+(i<=index?'on':'')+'"></b>').join('')}</div></body></html>`;
}
async function renderSmart({bg,bgIsVideo,q,top,deps}){
 const {puppeteer,CHROME_PATH,WORK_DIR,pickBgm,log}=deps;
 const {slides,total,ctaSeconds}=plan(q);
 const dir=path.join(WORK_DIR,'smart-frames');fs.mkdirSync(dir,{recursive:true});
 const font=['/usr/share/fonts/truetype/noto/NotoSansTelugu-SemiBold.ttf',path.join(__dirname,'assets/fonts/Mandali-Regular.ttf'),'/usr/share/fonts/truetype/noto/NotoSansTelugu-Bold.ttf'].find(p=>fs.existsSync(p));
 const headline=[path.join(__dirname,'assets/fonts/Ramabhadra-Regular.ttf'),font].find(p=>p&&fs.existsSync(p));
 if(!font||!headline||!CHROME_PATH)throw Error('Smart fonts or Chrome missing');
 let brightness=100;
 try{
  const p=path.join(dir,'luma.txt');
  ff([...(bgIsVideo?['-ss','1']:[]),'-i',bg,'-vf','scale=160:-1,signalstats,metadata=mode=print:file='+p,'-frames:v','1','-f','null','-']);
  const l=fs.readFileSync(p,'utf8').match(/lavfi.signalstats.YAVG=([\d.]+)/);
  if(l)brightness=Number(l[1]);
 }catch{}
 const browser=await puppeteer.launch({headless:'new',executablePath:CHROME_PATH,args:['--no-sandbox','--disable-setuid-sandbox','--allow-file-access-from-files']});
 const timeline=[];
 try{
  const page=await browser.newPage();await page.setViewport({width:W,height:H,deviceScaleFactor:1});
  for(let i=0;i<slides.length;i++){
   const slide=slides[i];
   const hp=path.join(dir,'slide-'+i+'.html');
   fs.writeFileSync(hp,frameHtml({slide,q,top,index:i,count:slides.length,font,headline,brightness,opacity:1}));
   await page.goto(pathToFileURL(hp).href,{waitUntil:'load'});await page.evaluate(async()=>{await document.fonts.load('700 90px Body','తెలుగు');await document.fonts.load('700 90px Head','తెలుగు');await document.fonts.ready});
   const result=await page.evaluate(()=>{
     const t=document.querySelector('.text'),c=document.querySelector('.content');const size0=parseFloat(getComputedStyle(t).fontSize);
     for(let s=size0;s>=68;s-=4){
       t.style.fontSize=s+'px';
       if(document.querySelector('.rule').getBoundingClientRect().bottom<1335&&t.scrollWidth<=t.clientWidth+1&&t.getBoundingClientRect().height<=c.clientHeight-130&&t.getBoundingClientRect().bottom<1330)return {ok:true,font:s};
     }
     return {ok:false};
   });
   if(!result.ok)throw Error('Smart caption cannot fit at readable size');
   if(i>0){
     await page.evaluate(()=>{document.querySelector('.text').style.opacity='0.48'});
     const fade=path.join(dir,'fade-'+i+'.png');await page.screenshot({path:fade,omitBackground:true});timeline.push({p:fade,d:.10});
     await page.evaluate(()=>{document.querySelector('.text').style.opacity='1'});
   }
   const p=path.join(dir,'slide-'+i+'.png');await page.screenshot({path:p,omitBackground:true});timeline.push({p,d:slide.seconds-(i>0?.10:0)});
   if(i===slides.length-1){
     const cta=selectCTA(deps.ctaIndex);
     await page.evaluate((value)=>{
       const box=document.createElement('div');box.className='cta';box.textContent=value;document.body.appendChild(box);
     },cta);
     const validCTA=await page.evaluate(async()=>{
       const box=document.querySelector('.cta');
       await document.fonts.ready;
       for(let size=43;size>=35;size-=2){
         box.style.fontSize=size+'px';
         const r=box.getBoundingClientRect();
         if(box.scrollWidth<=box.clientWidth+1&&r.bottom<1460&&r.top>document.querySelector('.rule').getBoundingClientRect().bottom+4)return true;
       }
       return false;
     });
     if(!validCTA)throw Error('Smart CTA layout overflow');
     const cp=path.join(dir,'cta.png');await page.screenshot({path:cp,omitBackground:true});timeline.push({p:cp,d:ctaSeconds});
   }
  }
 }finally{await browser.close()}
 const list=path.join(dir,'timeline.txt');fs.writeFileSync(list,timeline.map(x=>"file '"+x.p+"'\nduration "+x.d.toFixed(3)).join('\n')+"\nfile '"+timeline.at(-1).p+"'\n");
 const output=path.join(WORK_DIR,'smart-output.mp4'),bgm=pickBgm();
 const bgInput=bgIsVideo?['-stream_loop','-1','-i',bg]:['-loop','1','-i',bg];
 const brighten=brightness<60?.10:brightness<90?.04:0;
 const bgFilter=bgIsVideo?'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30':'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,zoompan=z=1.02:d=1:s=1080x1920:fps=30,setsar=1';
 const vf='[0:v]'+bgFilter+',eq=brightness='+brighten+':contrast=1.04:saturation=1.04[bg];[1:v]fps=30,format=rgba[overlay];[bg][overlay]overlay=0:0:format=auto,format=yuv420p[v]';
 ff([...bgInput,'-f','concat','-safe','0','-i',list,'-stream_loop','-1','-i',bgm,'-filter_complex_threads','1','-filter_complex',vf,'-map','[v]','-map','2:a:0','-t',total,'-af','loudnorm=I=-21:LRA=8:TP=-2,afade=t=in:d=0.16,afade=t=out:st='+Math.max(0,total-.30)+':d=0.30','-c:v','libx264','-preset','veryfast','-crf','20','-threads','4','-c:a','aac','-b:a','128k','-ar','48000','-movflags','+faststart',output]);
 const m=probe(output),v=m.streams.find(s=>s.codec_type==='video');
 if(!v||v.width!==W||v.height!==H||!m.streams.some(s=>s.codec_type==='audio')||Math.abs(Number(m.format.duration)-total)>.4)throw Error('Smart output verification failed');
 ff(['-i',output,'-frames:v','1','-f','null','-']);
 // Verify meaningful BGM level, not a silent track.
 const stats=require('child_process').spawnSync('ffmpeg',['-hide_banner','-i',output,'-af','volumedetect','-vn','-f','null','-'],{encoding:'utf8',timeout:30000,maxBuffer:2*1024*1024});
 const volume=String(stats.stderr||'').match(/mean_volume:\s*(-?[\d.]+) dB/);
 if(stats.status!==0||!volume||Number(volume[1])<-35)throw Error('Smart audio verification failed');
 logSafe(log,'SMART verified '+Number(m.format.duration).toFixed(2)+'s, BGM '+volume[1]+' dB, luma '+brightness.toFixed(1));
 return output;
}
async function withFallback(smart,legacy,log){
 try{return await smart()}catch(e){logSafe(log,'SMART renderer fallback: '+String(e.message||e).slice(0,220));return legacy()}
}
module.exports={plan,topicQueries,pickFootage,renderSmart,withFallback,splitBeats,selectCTA};

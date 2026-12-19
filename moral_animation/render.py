"""Original 2D Telugu story preview. No remote image/video generation or paid API."""
import argparse, json, math, random, shutil, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, features

ROOT = Path(__file__).resolve().parent
W,H,FPS = 720,1280,24
FONT_PATHS = ["/usr/share/fonts/truetype/noto/NotoSansTelugu-Bold.ttf",
              "/usr/share/fonts/truetype/noto/NotoSansTelugu-Regular.ttf"]

def run(args): return subprocess.run([str(x) for x in args], check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
def duration(path): return float(run(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",path]).stdout)
def font(size):
    for p in FONT_PATHS:
        if Path(p).exists(): return ImageFont.truetype(p,size,layout_engine=ImageFont.Layout.RAQM)
    raise RuntimeError("Noto Telugu font required")
def ellipse(d,b,c,outline=None,width=1): d.ellipse(tuple(int(x) for x in b),fill=c,outline=outline,width=width)
def line(d,pts,c,w): d.line([(int(x),int(y)) for x,y in pts],fill=c,width=w,joint="curve")
def make_bg(place):
    im=Image.new("RGB",(W,H)); d=ImageDraw.Draw(im)
    palettes={"meadow":((91,178,223),(255,236,174)),"storm":((72,94,143),(183,204,211)),"rain":((57,90,133),(179,221,219)),"sunset":((244,136,124),(255,220,142))}
    a,b=palettes[place]
    for y in range(H):
        t=min(y/900,1);d.line((0,y,W,y),fill=tuple(int(a[i]*(1-t)+b[i]*t) for i in range(3)))
    if place in ("meadow","sunset"):
        ellipse(d,(505,145,660,300),"#ffe9a2")
    for x,y,s in [(100,190,1),(390,360,.65),(670,205,.8)]:
        c="#f5e7d1" if place in ("meadow","sunset") else "#738ca7"
        for dx,dy,r in [(-55,8,33),(0,-10,49),(47,12,34)]: ellipse(d,(x+(dx-r)*s,y+(dy-r)*s,x+(dx+r)*s,y+(dy+r)*s),c)
    d.polygon([(0,660),(120,510),(270,590),(420,460),(570,590),(720,495),(720,1280),(0,1280)],fill="#6ca88a")
    d.polygon([(0,730),(150,610),(300,700),(470,560),(720,670),(720,1280),(0,1280)],fill="#87c397")
    d.ellipse((-200,690,940,1500),fill="#4f9b6e")
    d.ellipse((-170,840,920,1660),fill="#77b46d")
    d.polygon([(305,1280),(430,1280),(430,1050),(520,920),(478,825),(395,829),(365,922),(285,1000)],fill="#eac28b")
    # Main tree with branches and layered canopy
    d.polygon([(110,920),(198,920),(176,510),(199,390),(160,390),(140,535),(99,485),(80,500),(128,600)],fill="#85564b")
    line(d,[(150,620),(260,480),(332,456)],"#85564b",35)
    line(d,[(145,780),(153,605)],"#b78162",9)
    for x,y,r,c in [(85,440,115,"#397d65"),(176,390,135,"#408b68"),(265,443,118,"#4c9b6e"),(150,320,94,"#63aa74"),(67,390,72,"#63aa74"),(242,370,73,"#6bb77c")]:
        ellipse(d,(x-r,y-r,x+r,y+r),c)
    rng=random.Random(31)
    for i in range(50):
        x=rng.randrange(20,700);y=rng.randrange(780,1000)
        if 300<x<500:continue
        line(d,[(x,y),(x-5,y-15)],"#387c57",3)
        if i%4==0:ellipse(d,(x-9,y-23,x+2,y-12),["#ffd4a2","#fff4cb","#e4afda"][i%3])
    return im

def nest(d,x,y,s=1):
    ellipse(d,(x-50*s,y-13*s,x+50*s,y+35*s),"#865545","#563a36",3)
    ellipse(d,(x-38*s,y-9*s,x+38*s,y+10*s),"#493a34")
    for j in range(4):line(d,[(x-45*s,y+j*8*s),(x-9*s,y+(j+1)*8*s),(x+45*s,y+j*8*s)],"#cc9465",max(2,int(4*s)))

def rabbit(d,x,y,t,action):
    bob=math.sin(t*7)*5 if action in ("help","guide","happy") else math.sin(t*3)*2
    y+=bob; cream="#fff0d9"; edge="#926b70"
    ellipse(d,(x-65,y+105,x+65,y+125),"#508962")
    ellipse(d,(x-50,y+38,x+50,y+115),cream,edge,3)
    ellipse(d,(x-59,y+95,x-6,y+121),cream,edge,3)
    ellipse(d,(x+5,y+95,x+57,y+121),cream,edge,3)
    ellipse(d,(x+40,y+70,x+73,y+100),"#fffbec",edge,3)
    for dx,lean in [(-28,-6),(24,7)]:
        sway=math.sin(t*4+dx)*5
        ellipse(d,(x+dx-17+lean+sway,y-97,x+dx+18+lean+sway,y+5),cream,edge,3)
        ellipse(d,(x+dx-9+lean+sway,y-85,x+dx+10+lean+sway,y-12),"#efb0ac")
    ellipse(d,(x-65,y-22,x+65,y+78),cream,edge,3)
    blink=math.sin(t*1.7)>.98
    for dx in [-23,23]:
        if blink:line(d,[(x+dx-8,y+27),(x+dx+8,y+27)],"#453642",3)
        else:
            ellipse(d,(x+dx-9,y+12,x+dx+9,y+34),"#433442")
            ellipse(d,(x+dx-5,y+15,x+dx,y+20),"white")
        ellipse(d,(x+dx-12,y+41,x+dx+12,y+49),"#f3b9b1")
    ellipse(d,(x-7,y+36,x+7,y+46),"#af6b79")
    d.arc((x-16,y+38,x+16,y+61),0,180,fill="#704754",width=3)
    arm=math.sin(t*6)*12 if action=="help" else 0
    ellipse(d,(x+30,y+54-arm,x+66,y+82-arm),cream,edge,3)
    ellipse(d,(x-55,y+56,x-21,y+85),cream,edge,3)
    if action=="help":line(d,[(x+54,y+64-arm),(x+93,y+26-arm)],"#8d6042",6)

def bird(d,x,y,t,fly=False,sad=False):
    y+=math.sin(t*4)*8 if fly else math.sin(t*3)*2
    ellipse(d,(x-30,y+34,x+36,y+45),"#578b66")
    for dx in [-12,13]:line(d,[(x+dx,y+24),(x+dx,y+40),(x+dx+7,y+40)],"#bd7950",4)
    d.polygon([(x+22,y+9),(x+65,y-4),(x+47,y+25)],fill="#438fba")
    ellipse(d,(x-37,y-31,x+36,y+34),"#60bdd8","#377d9a",3)
    wing=math.sin(t*13)*31 if fly else math.sin(t*4)*5
    ellipse(d,(x-6,y-4-wing,x+33,y+34),"#368eaf","#377d9a",2)
    ellipse(d,(x-37,y-44,x+14,y+5),"#88d3df","#377d9a",3)
    ellipse(d,(x-21,y-29,x-10,y-15),"#263a4c")
    ellipse(d,(x-19,y-28,x-15,y-24),"white")
    d.polygon([(x-35,y-18),(x-55,y-10),(x-35,y-4)],fill="#e99c42")
    if sad:ellipse(d,(x-23,y-10,x-15,y+1),"#d8f5ff")

def wrap(text,f,maxw,d):
    lines=[]; row=""
    for word in text.split():
        trial=(row+" "+word).strip()
        if row and d.textlength(trial,font=f)>maxw:lines.append(row);row=word
        else:row=trial
    if row:lines.append(row)
    return lines
def frame(bg,scene,title,t,length):
    im=bg.copy();d=ImageDraw.Draw(im); action=scene["action"]; u=min(t/max(length,.01),1)
    if action=="discover":
        nest(d,365,860); rabbit(d,520-230*u,740,t,action);bird(d,410,800,t,False)
    elif action=="sad":
        nest(d,345,860);rabbit(d,500,735,t,action);bird(d,260,820,t,False,True)
    elif action=="help":
        nest(d,285,570);rabbit(d,365-145*u,750,t,action);bird(d,320,620-80*u,t,True)
    elif action=="guide":
        rabbit(d,180+330*u,750,t,action);bird(d,235+330*u,610+30*math.sin(t*2),t,True)
    else:
        nest(d,285,570);rabbit(d,350,735,t,action);bird(d,455,682,t,True)
    if scene["place"] in ("rain","storm"):
        for i in range(65):
            x=(i*107+int(t*140))%W; y=(i*199+int(t*280))%925
            line(d,[(x,y),(x-10,y+25)],"#b4dbe1",2)
    fsmall=font(30);f=font(41)
    d.rounded_rectangle((38,64,682,145),radius=36,fill="#24485a")
    d.text((360,104),"తెలుగు నీతి కథలు",font=fsmall,fill="#fff2ce",anchor="mm")
    lines=wrap(scene["text"],f,565,d)
    if len(lines)>3:raise ValueError("Caption too long")
    top=935
    d.rounded_rectangle((30,top,690,1155),radius=32,fill="#233c4c",outline="#f6d69a",width=3)
    for i,row in enumerate(lines):
        d.text((360,top+110-(len(lines)-1)*30+i*60),row,font=f,anchor="mm",fill="#fff1c8" if action=="happy" else "#ffffff")
    return im

def voice(scene, dest):
    text=scene["text"]
    for name,cmd in [
        ("edge-tts",[sys.executable,"-m","edge_tts","--voice","te-IN-ShrutiNeural","--rate=-5%","--text",text,"--write-media",str(dest)]),
        ("gTTS",[sys.executable,"-c","from gtts import gTTS;import sys;gTTS(sys.argv[1],lang='te').save(sys.argv[2])",text,str(dest)])]:
        try:
            dest.unlink(missing_ok=True)
            subprocess.run(cmd,check=True,timeout=90,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
            if duration(dest)>0.5: print("Voice:",name,flush=True);return
        except (subprocess.SubprocessError,ValueError,OSError):pass
    raise RuntimeError("Both Telugu voice engines failed; refusing to publish silent video")

def render(story,work,silent=False,quick=False):
    work.mkdir(parents=True,exist_ok=True); clips=[]
    for i,scene in enumerate(story["scenes"]):
        audio=work/f"voice{i}.mp3"
        if silent: secs=1.0 if quick else 4.0
        else:voice(scene,audio);secs=duration(audio)+.55
        frames=math.ceil(secs*FPS); secs=frames/FPS
        bg=make_bg(scene["place"]); clip=work/f"scene{i}.mp4"
        cmd=["ffmpeg","-hide_banner","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-"]
        if silent:cmd+=["-f","lavfi","-i","anullsrc=r=48000:cl=mono"]
        else:cmd+=["-i",str(audio)]
        cmd+=["-map","0:v","-map","1:a","-af","apad","-t",str(secs),"-c:v","libx264","-threads","2","-preset","veryfast","-crf","21","-pix_fmt","yuv420p","-c:a","aac","-ar","48000","-ac","1",str(clip)]
        with subprocess.Popen(cmd,stdin=subprocess.PIPE) as p:
            for n in range(frames):p.stdin.write(frame(bg,scene,story["title"],n/FPS,secs).tobytes())
            p.stdin.close()
            if p.wait()!=0:raise RuntimeError("ffmpeg scene failed")
        print("Rendered",i+1,flush=True);clips.append(clip)
    listing=work/"concat.txt";listing.write_text("".join(f"file '{c.resolve()}'\n" for c in clips))
    out=work/"output.mp4";run(["ffmpeg","-y","-f","concat","-safe","0","-i",listing,"-c","copy","-movflags","+faststart",out])
    meta=json.loads(run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",out]).stdout)
    v=next(s for s in meta["streams"] if s["codec_type"]=="video")
    assert (v["width"],v["height"])==(W,H) and any(s["codec_type"]=="audio" for s in meta["streams"])
    assert 0<float(meta["format"]["duration"])<=180
    if not silent:
        audio_stats=subprocess.run(["ffmpeg","-hide_banner","-i",str(out),"-af","volumedetect","-vn","-f","null","-"],capture_output=True,text=True,check=True).stderr
        if "max_volume: -91.0 dB" in audio_stats or "max_volume: -inf" in audio_stats:raise RuntimeError("Silent narration")
    print("Verified",out,meta["format"]["duration"],"seconds",flush=True)
    return out

def main():
    p=argparse.ArgumentParser();p.add_argument("--out",type=Path,default=ROOT/"preview");p.add_argument("--silent-test",action="store_true");p.add_argument("--quick",action="store_true");p.add_argument("--story",default="rabbit-and-the-nest");a=p.parse_args()
    if a.quick and not a.silent_test:p.error("--quick requires --silent-test")
    if not features.check_feature("raqm"):raise RuntimeError("Pillow RAQM needed for Telugu shaping")
    stories=json.loads((ROOT/"stories.json").read_text());story=next(s for s in stories if s["id"]==a.story)
    render(story,a.out,a.silent_test,a.quick)
if __name__=="__main__":main()

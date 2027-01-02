#!/usr/bin/env python3
"""Generate SolWhale social cards and product showcase visuals.
Usage: python3 tools/generate-showcase-visuals.py [--android PNG] [--browser PNG]
Generated showcases retain compact source tiles in assets/visuals/source for regeneration.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter, PngImagePlugin
import argparse

ROOT = Path(__file__).resolve().parents[1]
S = 2
CYAN = (34, 211, 238)
WHITE = (241, 245, 249)
MUTED = (166, 181, 198)
FONT = "/usr/share/fonts/truetype/sand-box/google/Inter/Inter-VariableFont_opsz,wght.ttf"

PAGES = {
 "home": ("SOLWHALE LABS", ["Protect your world"], "Security tools, investigations and apps together.", ["Android", "Browser", "Andreas AI"], "products"),
 "business": ("SOLWHALE BUSINESS", ["See your exposure.", "Fix what matters first."], "Continuous monitoring and autonomous AI triage.", ["Domain monitoring", "AI SOC", "Board briefs"], "business"),
 "personal": ("SOLWHALE PERSONAL", ["Everyday protection", "for phone and browser."], "Security checks on Android and across the web.", ["SolWhale Android", "SolWhale Browser"], "products"),
 "tools": ("SOLWHALE TOOLS", ["Check your exposure", "in seconds."], "Passive checks for links, devices and domains.", ["Domains", "Email", "Devices"], "tools"),
 "reports": ("SOLWHALE INVESTIGATIONS", ["Follow the latest", "cyberattack investigations."], "Incident timelines, posture and defensive priorities.", ["Live dossiers", "Timelines", "Defender guidance"], "reports"),
 "developers": ("SOLWHALE DEVELOPERS", ["Build security checks", "into your workflow."], "Connect domain posture and threat intelligence.", ["API v1", "SBOM checks", "CI security gate"], "developers"),
 "status": ("SOLWHALE STATUS", ["Service telemetry", "made transparent."], "Measured HTTP probes and recorded service events.", ["HTTP probes", "Service health", "Event history"], "status"),
}

def font(size, bold=False, mono=False):
    if mono:
        return ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationMono-" + ("Bold" if bold else "Regular") + ".ttf", round(size*S))
    p = FONT if Path(FONT).exists() else "/usr/share/fonts/truetype/dejavu/DejaVuSans" + ("-Bold" if bold else "") + ".ttf"
    f = ImageFont.truetype(p, round(size*S))
    if p == FONT:
        try: f.set_variation_by_name("Bold" if bold else "Regular")
        except Exception: pass
    return f

class Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.im = Image.new("RGBA", (w*S, h*S), (5,7,11,255))
        glow = Image.new("RGBA", self.im.size, (0,0,0,0))
        g = ImageDraw.Draw(glow)
        g.ellipse(self.box((w*.48,-h*.25,w*1.15,h*1.05)), fill=(8,145,178,100))
        g.ellipse(self.box((-w*.3,h*.1,w*.35,h*.9)), fill=(30,64,175,45))
        self.im = Image.alpha_composite(self.im, glow.filter(ImageFilter.GaussianBlur(110*S)))
        cx,cy=w*.77,h*.43
        for r in range(80, 520, 72):
            self.ellipse((cx-r,cy-r,cx+r,cy+r), outline=(34,211,238,35), width=1)
    def box(self,b): return tuple(round(v*S) for v in b)
    def draw(self): return ImageDraw.Draw(self.im,"RGBA")
    def ellipse(self,b,fill=None,outline=None,width=1):
        self.draw().ellipse(self.box(b),fill=fill,outline=outline,width=max(1,round(width*S)))
    def rect(self,b,r=18,fill=(16,22,31,235),outline=(255,255,255,35),width=1):
        self.draw().rounded_rectangle(self.box(b),radius=round(r*S),fill=fill,outline=outline,width=max(1,round(width*S)))
    def line(self,pts,fill,width=1):
        self.draw().line([tuple(round(v*S) for v in p) for p in pts],fill=fill,width=max(1,round(width*S)))
    def text(self,xy,t,size=24,fill=WHITE,bold=False,mono=False,anchor=None):
        self.draw().text((round(xy[0]*S),round(xy[1]*S)),t,font=font(size,bold,mono),fill=fill,anchor=anchor)
    def width(self,t,size=24,bold=False,mono=False):
        return self.draw().textlength(t,font=font(size,bold,mono))/S
    def paste(self,img,b,r=0):
        x0,y0,x1,y1=self.box(b)
        im=img.convert("RGBA").resize((x1-x0,y1-y0),Image.Resampling.LANCZOS)
        mask=Image.new("L",im.size,0)
        ImageDraw.Draw(mask).rounded_rectangle((0,0,im.width-1,im.height-1),radius=round(r*S),fill=255)
        self.im.paste(im,(x0,y0),mask)
    def logo(self,x,y,size=38):
        cx,cy=x+size/2,y+size/2
        d=self.draw()
        def arc(rad,a,b,lw):
            d.arc(self.box((cx-rad,cy-rad,cx+rad,cy+rad)),a,b,fill=WHITE,width=max(1,round(lw*S)))
        arc(size*.29,142,318,size*.065)
        arc(size*.29,-38,138,size*.065)
        arc(size*.16,135,275,size*.048)
        arc(size*.16,-35,90,size*.048)
        r=size*.045
        self.ellipse((cx-r,cy-r,cx+r,cy+r),fill=CYAN)

    def finish(self):
        return self.im.resize((self.w,self.h),Image.Resampling.LANCZOS).convert("RGB")

def make(key, og=False):
    kicker, titles, subtitle, tags, kind = PAGES[key]
    if og:
        c=Canvas(1200,630)
        c.logo(62,48,44)
        c.text((118,57),"SolWhale Labs",28,bold=True)
    else:
        c=Canvas(1200,650)
        c.logo(62,42,44)
        c.text((118,51),"SolWhale Labs",28,bold=True)

    if og:
        ty=174
        c.text((64,132),kicker,17,CYAN,bold=True)
        size=56 if key!="home" else 76
        if key=="home":
            titles=["Protect your","world"]
    else:
        ty=183
        c.text((64,139),kicker,18,CYAN,bold=True)
        size=55
        if key=="home":
            titles=["Your security","in one place"]
            size=62

    while max(c.width(t,size,True) for t in titles)>620:
        size-=1
    for i,t in enumerate(titles):
        c.text((62,ty+i*(size+12)),t,size,WHITE if i==0 else CYAN,bold=True)
    bottom=ty+len(titles)*(size+12)+20

    words=subtitle.split()
    lines=[]; line=""
    subsize=22 if og else 23
    for word in words:
        test=(line+" "+word).strip()
        if c.width(test,subsize)>610 and line:
            lines.append(line);line=word
        else:line=test
    lines.append(line)
    for i,l in enumerate(lines):
        c.text((64,bottom+i*(subsize+10)),l,subsize,MUTED)

    py=bottom+len(lines)*(subsize+10)+25
    px=64
    for tag in tags:
        tw=c.width(tag,17,True)+34
        c.rect((px,py,px+tw,py+38),r=19,fill=(15,34,43,230),outline=(34,211,238,85))
        c.text((px+17,py+9),tag,17,(165,235,245),bold=True)
        px+=tw+10

    src=ROOT/"assets/visuals/source"
    android=Image.open(src/"android.webp")
    browser=Image.open(src/"browser.webp")
    mascot=Image.open(ROOT/"assets/mascot/andreas-scanning.webp")

    def phone(img,x,y,w,h,label):
        c.rect((x+5,y+9,x+w+5,y+h+9),r=27,fill=(0,0,0,100),outline=(0,0,0,0))
        c.rect((x,y,x+w,y+h),r=27,fill=(13,18,26,255),outline=(100,180,200,150),width=2)
        crop=img.crop((0,0,img.width,min(img.height,round(img.width*(h-38)/max(1,w-12)))))
        c.paste(crop,(x+6,y+6,x+w-6,y+h-32),r=21)
        c.text((x+w/2,y+h-16),label,13,WHITE,bold=True,anchor="mm")

    if kind=="products":
        x0,y0,x1,y1=700,44 if og else 58,1150,526 if og else 580
        c.rect((x0,y0,x1,y1),r=26,fill=(13,19,28,245),outline=(34,211,238,100))
        c.paste(mascot,(x0+20,y0+12,x0+68,y0+60),r=13)
        c.text((x0+82,y0+16),"SolWhale protection",20,WHITE,bold=True)
        c.text((x0+82,y0+41),"With Andreas AI",15,CYAN)

        top=y0+74
        bottom=y1-15
        for img,center,label in [(android,x0+119,"SolWhale Android"),(browser,x1-119,"SolWhale Browser")]:
            ih=bottom-top-34
            iw=round(ih*img.width/img.height)
            if iw>190:
                iw=190
                ih=round(iw*img.height/img.width)
            w=iw+10
            x=round(center-w/2)
            y=round(top+(bottom-top-(ih+32))/2)
            c.rect((x,y,x+w,y+ih+32),r=22,fill=(13,18,26,255),outline=(100,180,200,150),width=2)
            c.paste(img,(x+5,y+5,x+5+iw,y+5+ih),r=17)
            c.text((center,y+ih+18),label,13 if iw>150 else 12,WHITE,bold=True,anchor="mm")
    else:
        x0,y0,x1,y1=710,80 if og else 75,1140,505 if og else 565
        c.rect((x0,y0,x1,y1),r=26,fill=(13,19,28,245),outline=(34,211,238,100),width=1)
        for i,col in enumerate([(71,85,105),(71,85,105),(34,211,238)]):
            c.ellipse((x0+23+i*18,y0+22,x0+32+i*18,y0+31),fill=col)
        headers={
          "business":"Business Workspace",
          "tools":"Passive Security Checks",
          "reports":"Investigation Dossiers",
          "developers":"SolWhale API v1",
          "status":"Service Monitoring"
        }
        c.text((x0+90,y0+16),headers[kind],17,MUTED)
        c.line([(x0+1,y0+53),(x1-1,y0+53)],(255,255,255,25))
        rows={
          "business":[
            ("01","Monitor domains","DNS, TLS and security headers"),
            ("02","Prioritize findings","Ranked remediation guidance"),
            ("03","Review AI triage","Andreas autonomous analysis"),
            ("04","Share board briefs","Clear executive summaries")],
          "tools":[
            ("01","Website Scanner","Domain and security headers"),
            ("02","Email Check","SPF, DKIM and DMARC"),
            ("03","Link & Device Checks","Inspect suspicious links and devices"),
            ("04","Package Check","Review software dependencies")],
          "reports":[
            ("01","Incident overview","What happened and who is affected"),
            ("02","Timeline","Follow reported developments"),
            ("03","External posture","Observed technical evidence"),
            ("04","Defender priorities","Practical hardening actions")],
          "developers":[
            ("API","/v1/scan/domain","Domain posture"),
            ("API","/v1/sbom/check","Dependency checks"),
            ("API","/v1/prioritize","Unified fix priorities"),
            ("API","/v1/alerts","Monitoring alerts")],
          "status":[
            ("01","SolWhale Website","Availability probes"),
            ("02","Business API","Measured HTTP responses"),
            ("03","Scanner & Andreas AI","Service telemetry"),
            ("04","Event history","Recorded probe events")]
        }[kind]
        step=(y1-y0-73)/4
        for i,(num,title,desc) in enumerate(rows):
            y=y0+66+i*step
            c.rect((x0+18,y,x1-18,y+step-10),r=14,fill=(24,32,43,255),outline=(48,60,73,255))
            c.rect((x0+31,y+15,x0+77,y+61),r=11,fill=(15,53,64,255),outline=(30,91,105,255))
            c.text((x0+54,y+38),num,15,CYAN,bold=True,anchor="mm")
            c.text((x0+91,y+14),title,21,WHITE,bold=True,mono=(kind=="developers"))
            c.text((x0+91,y+43),desc,16,MUTED)

    if og:
        # Leave the bottom 84 pixels clear for link-card title overlays.
        c.draw().rectangle(c.box((0,546,1200,630)),fill=(9,13,20,255))
        c.line([(0,546),(1200,546)],(255,255,255,28),1)
    return c.finish()


def make_banner(key):
    """Render a text-free, wide ambient optical-sonar banner."""
    import math
    import random
    import numpy as np

    w, h, scale = 1260, 300, 2
    rng = random.Random(100 + list(PAGES).index(key))
    index = list(PAGES).index(key)
    accents = {
        "home": (34, 211, 238),
        "business": (56, 189, 248),
        "personal": (34, 211, 238),
        "tools": (45, 212, 191),
        "reports": (56, 189, 248),
        "developers": (99, 179, 237),
        "status": (52, 211, 153),
    }
    accent = accents[key]
    yy, xx = np.mgrid[0:h*scale, 0:w*scale].astype(np.float32)
    x, y = xx / scale, yy / scale
    base = np.zeros((h*scale, w*scale, 3), dtype=np.float32)
    base[:] = (5, 7, 11)
    central = np.exp(-(((x-630)/210)**2 + ((y-150)/145)**2))
    left = np.exp(-(((x-230)/310)**2 + ((y-180)/190)**2))
    right = np.exp(-(((x-1050)/320)**2 + ((y-110)/180)**2))
    for c in range(3):
        base[:,:,c] += central * (3, 40, 53)[c]
        base[:,:,c] += left * (5, 15, 38)[c]
        base[:,:,c] += right * ((8, 10, 36) if index % 2 else (2, 25, 35))[c]
    im = Image.fromarray(np.clip(base,0,255).astype("uint8"),"RGB").convert("RGBA")

    def layer():
        return Image.new("RGBA", im.size, (0,0,0,0))
    def pt(a,b):
        return (a*scale,b*scale)
    def ellipse(d,cx,cy,rx,ry=None,fill=None,outline=None,width=1):
        ry = rx if ry is None else ry
        d.ellipse((round((cx-rx)*scale),round((cy-ry)*scale),round((cx+rx)*scale),round((cy+ry)*scale)),
                  fill=fill,outline=outline,width=max(1,round(width*scale)))
    def line(d,pts,fill,width=1):
        d.line([pt(a,b) for a,b in pts],fill=fill,width=max(1,round(width*scale)))

    detail=layer()
    d=ImageDraw.Draw(detail)
    for gx in range(18,w,28):
        for gy in range(10,h,28):
            fade=max(0.15,1-abs(gx-630)/850)
            ellipse(d,gx,gy,.75,fill=(125,190,210,round(48*fade)))

    # Symmetrical telemetry waves flowing into the central aperture.
    for side in (-1,1):
        for band in range(7):
            pts=[]
            for step in range(0,531,3):
                t=step/530
                px=630+side*(75+step)
                envelope=math.sin(math.pi*min(1,t*1.05))**.75
                phase=t*math.pi*(2.2+index*.12)+band*.43+index*.37
                py=150+math.sin(phase)*(18+band*5.2)*envelope
                py+=(band-3)*5.5*(1-t*.45)
                pts.append((px,py))
            alpha=round(105-band*10)
            color=accent if band<4 else (59,130,246)
            line(d,pts,(*color,alpha),1.25 if band==0 else .8)

        # Fine telemetry bars, deliberately abstract and without labels.
        for j in range(43):
            px=630+side*(245+j*8)
            if px<12 or px>w-12: continue
            t=j/42
            amplitude=(8+30*abs(math.sin(j*.47+index*.8))*abs(math.cos(j*.19))) * math.sin(math.pi*(.12+.83*t))
            alpha=round((95 if j%5==0 else 48)*(1-t*.65))
            line(d,[(px,150-amplitude),(px,150+amplitude)],(*accent,alpha),2)

        for j in range(8):
            px=630+side*rng.uniform(190,590)
            py=150+rng.choice((-1,1))*rng.uniform(45,103)
            ellipse(d,px,py,1.8,fill=(*accent,150))
            if j%3==0:
                ellipse(d,px,py,6,outline=(*accent,65))

    # Dark glass panels flank the aperture.
    for side in (-1,1):
        cx=630+side*350
        x0,x1=cx-108,cx+108
        d.rounded_rectangle((x0*scale,99*scale,x1*scale,201*scale),radius=18*scale,
                            fill=(10,18,28,150),outline=(125,211,230,42),width=scale)
        line(d,[(x0+20,100),(x1-20,100)],(180,240,250,62),.8)
        for j in range(25):
            px=x0+18+j*7.5
            val=7+31*abs(math.sin((j+1)*.38+index*.6+(1 if side>0 else 0))) * math.sin(math.pi*(j+1)/26)
            line(d,[(px,150-val),(px,150+val)],(*accent,round(90+90*(1-abs(j-12)/13))),2.5)

    cx,cy=630,150
    before_aperture = detail.copy()
    detail = layer()
    d = ImageDraw.Draw(detail)
    # Perspective sonar rings extending horizontally.
    for rx,ry,alpha in [(590,42,35),(460,65,43),(320,88,55),(235,112,62),(185,128,45)]:
        ellipse(d,cx,cy,rx,ry,outline=(*accent,alpha))

    sweep=layer()
    sd=ImageDraw.Draw(sweep)
    for j in range(65):
        angle=-65+j
        sd.pieslice(tuple(round(v*scale) for v in (cx-112,cy-112,cx+112,cy+112)),
                    start=angle,end=angle+1.5,fill=(*accent,round(3+j*.8)))
    detail=Image.alpha_composite(detail,sweep)
    d=ImageDraw.Draw(detail)

    ellipse(d,cx,cy,119,fill=(7,13,21,190),outline=(*accent,100),width=1)
    ellipse(d,cx,cy,111,outline=(*accent,40))
    for j in range(72):
        a=math.radians(j*5)
        r0=103 if j%6==0 else 107
        line(d,[(cx+math.cos(a)*r0,cy+math.sin(a)*r0),
                (cx+math.cos(a)*111,cy+math.sin(a)*111)],
             (*accent,150 if j%6==0 else 65),1)
    for r,alpha in [(91,110),(72,75),(55,145)]:
        ellipse(d,cx,cy,r,outline=(*accent,alpha))
    for start,end in [(-150,-65),(20,110),(130,165)]:
        d.arc(tuple(round(v*scale) for v in (cx-82,cy-82,cx+82,cy+82)),
              start=start+index*9,end=end+index*9,fill=(165,235,245,205),width=2*scale)

    # Optical aperture iris.
    ellipse(d,cx,cy,53,fill=(9,32,43,255),outline=(*accent,180))
    inner=[]
    for j in range(7):
        a=math.radians(j*360/7-70)
        inner.append((cx+math.cos(a)*25,cy+math.sin(a)*25))
    for j in range(7):
        a=math.radians(j*360/7-70)
        b=math.radians((j+2)*360/7-70)
        outer=(cx+math.cos(b)*51,cy+math.sin(b)*51)
        nxt=(cx+math.cos(b+math.radians(360/7))*49,cy+math.sin(b+math.radians(360/7))*49)
        pts=[inner[j],outer,nxt,inner[(j+1)%7]]
        d.polygon([pt(*q) for q in pts],fill=(12+j*2,42+j*4,55+j*4,255))
        line(d,[inner[j],outer],(34,211,238,155),1)
    d.polygon([pt(*q) for q in inner],fill=(4,12,19,255))
    line(d,inner+[inner[0]],(145,235,248,220),1.3)
    ellipse(d,cx,cy,9,fill=(34,211,238,65))
    ellipse(d,cx,cy,3.8,fill=(190,247,255,255))
    ellipse(d,cx-13,cy-28,3,fill=(220,250,255,150))

    aperture_size=(round(im.width*.76),round(im.height*.76))
    smaller=detail.resize(aperture_size,Image.Resampling.LANCZOS)
    centered=layer()
    centered.paste(smaller,((im.width-aperture_size[0])//2,(im.height-aperture_size[1])//2))
    detail=Image.alpha_composite(before_aperture,centered)

    glow=detail.filter(ImageFilter.GaussianBlur(5*scale))
    im=Image.alpha_composite(im,glow)
    im=Image.alpha_composite(im,detail)
    return im.convert("RGB").resize((w,h),Image.Resampling.LANCZOS)

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--android",default="/workspace/solwhale-app-play-pack/screenshot-1-home.png")
    ap.add_argument("--browser",default="/workspace/solwhale-browser-play-pack/aso-141/01-start-dark.png")
    args=ap.parse_args()
    (ROOT/"assets/og").mkdir(parents=True,exist_ok=True)
    source=ROOT/"assets/visuals/source"
    source.mkdir(parents=True,exist_ok=True)
    for name,path in [("android",args.android),("browser",args.browser)]:
        dest=source/(name+".webp")
        if not dest.exists():
            im=Image.open(path).convert("RGB")
            im.thumbnail((420,760),Image.Resampling.LANCZOS)
            im.save(dest,"WEBP",quality=88,method=6)
    for key in PAGES:
        meta=PngImagePlugin.PngInfo()
        meta.add_text("Author","SolWhale Labs")
        meta.add_text("Creator","SolWhale Labs")
        og=make(key,True)
        out=ROOT/"assets/og"/(key+".png")
        og.save(out,optimize=True,pnginfo=meta)
        if out.stat().st_size>=120000:
            og.quantize(colors=256,method=Image.Quantize.FASTOCTREE).save(out,optimize=True,pnginfo=meta)
        visual=ROOT/"assets/visuals"/(key+".webp")
        if key in ("business", "personal"):
            make_banner(key).save(visual,"WEBP",quality=84,method=6)
            print(key,out.stat().st_size,visual.stat().st_size)
        else:
            print(key,out.stat().st_size)

if __name__=="__main__":
    main()

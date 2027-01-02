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
        landscape=make(key,False)
        landscape.save(visual,"WEBP",quality=84,method=6)

        # Stack the same artwork for readable text and larger product screens on phones.
        left_bottom = 400 if key == "home" else 465
        text_layer = landscape.crop((48, 28, 688, left_bottom))
        if PAGES[key][4] == "products":
            bounds = (700, 58, 1150, 580)
        else:
            bounds = (710, 75, 1140, 565)
        right = landscape.crop(bounds)
        mw = 600
        mh = round(right.height * mw / right.width)
        right = right.resize((mw, mh), Image.Resampling.LANCZOS)
        top_h = text_layer.height + 28
        total_h = 1110
        mobile = Image.new("RGB", (720, total_h), (5, 7, 11))
        # Feather the text artwork into the common dark background.
        mask = Image.new("L", text_layer.size, 0)
        ImageDraw.Draw(mask).rectangle((18, 18, text_layer.width-19, text_layer.height-19), fill=255)
        mask = mask.filter(ImageFilter.GaussianBlur(12))
        mobile.paste(text_layer, (40, 8), mask)
        panel = Image.new("L", right.size, 0)
        ImageDraw.Draw(panel).rounded_rectangle((0, 0, right.width-1, right.height-1), radius=30, fill=255)
        mobile.paste(right, ((720-mw)//2, 1110-mh-24), panel)
        # Keep consistent dimensions across pages by positioning each panel directly below its text.
        mobile = Image.new("RGB", (720, top_h + mh + 24), (5, 7, 11))
        mobile.paste(text_layer, (40, 8), mask)
        mobile.paste(right, ((720-mw)//2, top_h), panel)
        mobile.save(ROOT/"assets/visuals"/(key+"-mobile.webp"),"WEBP",quality=84,method=6)
        print(key,out.stat().st_size,visual.stat().st_size)

if __name__=="__main__":
    main()

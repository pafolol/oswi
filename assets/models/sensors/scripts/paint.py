"""Paint PCB artwork in millimetres. Input is the populated board layout."""
import json, sys, math, random
from PIL import Image, ImageDraw, ImageFont

w,h,color,marks,nets,path=json.load(sys.stdin)
scale=1536/max(w,h)
im=Image.new('RGB',(round(w*scale),round(h*scale)),color)
d=ImageDraw.Draw(im)
def pt(x,y): return (round((x+w/2)*scale),round((h/2-y)*scale))
def line(points,ink,width):
    d.line([pt(*p) for p in points],fill=ink,width=max(1,round(width*scale)),joint='curve')
trace=tuple(min(255,int(c*1.17)+4) for c in im.getpixel((0,0)))
rng=random.Random(227)
for x,y in nets:
    dx,dy=rng.uniform(-2,2),rng.uniform(-2,2)
    q=(x+dx,y+dy)
    line([(x,y),(x+dx,y+abs(dx)*(.5 if dy>0 else -.5)),q],trace,.16)
    a,b=pt(*q); r=.21*scale
    d.ellipse((a-r,b-r,a+r,b+r),fill=trace)
    r*=.47
    d.ellipse((a-r,b-r,a+r,b+r),fill='#183232')
for x,y,s,t in marks:
    if isinstance(t,list):
        line(t,'#dfebe0',s);continue
    font=ImageFont.truetype('/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf',max(8,round(s*scale*1.38)))
    d.text(pt(x,y),t,font=font,anchor='mm',fill='#ecf1e2')
im.save(path)

"""Rasterize original pad-print artwork. Arguments are JSON from build.py."""
import json,sys
from PIL import Image, ImageDraw, ImageFont
p,lines,fg,bg,w,h=json.loads(sys.argv[1])
im=Image.new('RGB',(w,h),bg); d=ImageDraw.Draw(im)
for s,x,y,size,bold in lines:
    face='Arial Narrow Bold' if bold else 'Arial'
    f=ImageFont.truetype('/System/Library/Fonts/Supplemental/'+face+'.ttf',max(1,round(size*h)))
    d.text((w*x,h*y),s,font=f,fill=fg,anchor='mm')
im.save(p)

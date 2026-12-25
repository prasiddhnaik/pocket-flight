"""Small tiling tire trim sheet. Its two shoulders face opposite directions."""
import math
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

def rubber(path):
    width, height = 2048, 384
    rng = random.Random(27)
    im = Image.new('RGB',(width,height))
    d = ImageDraw.Draw(im)
    for y in range(height):
        v = min(y,height-y)/height
        c = int(34 + 13*math.exp(-((v-.105)/.058)**2) + 17*min(1,max(0,(v-.162)*12)))
        if v > .2:
            for groove in (.5, .5-.315*.56/.90):
                c -= round(30*math.exp(-((v-groove)/.026)**6))
        c += rng.randint(-2,2)
        d.line((0,y,width,y), fill=(c,c+1,c+3))
    for _ in range(3300):
        x,y = rng.randrange(width),rng.randrange(76,height-76)
        c = rng.randrange(32,60)
        d.line((x,y,x+rng.randrange(1,13),y),fill=(c,c+1,c+2))
    side = im.crop((0,0,width,76))
    d = ImageDraw.Draw(side)
    fonts = ['/System/Library/Fonts/Supplemental/Arial Bold.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']
    def stamp(x,txt,size):
        font = next((ImageFont.truetype(f,size) for f in fonts if Path(f).exists()),ImageFont.load_default())
        for dy,c in [(2,22),(-1,77),(0,58)]:
            d.text((x,39+dy),txt,font=font,anchor='lm',fill=(c,c+1,c+2))
    stamp(108,'T E R N   /   A E R O',28)
    stamp(585,'RADIAL    •    027',20)
    stamp(1090,'FLIGHT   SERIES',27)
    stamp(1572,'TUBELESS    07 - 25',18)
    for y in (14,59,66):
        d.line((0,y,width,y),fill=(25,26,27),width=2)
        d.line((0,y-1,width,y-1),fill=(65,66,68))
    for i in range(0,width,16):
        d.line((i,70,i+4,75),fill=(32,33,34),width=2)
    d.ellipse((434,31,448,45),fill=(188,137,60))
    # Continue the red index line from the cast lip onto each tire bead.
    d.rectangle((1018,46,1030,75),fill=(171,72,43))
    im.paste(side.transpose(Image.Transpose.FLIP_TOP_BOTTOM),(0,0))
    im.paste(side.transpose(Image.Transpose.FLIP_LEFT_RIGHT),(0,height-76))
    im.save(path,optimize=True)

def door(path, nose):
    # Panel graphics are part of the skin, including the bevel around each
    # fastener. No separate coplanar decal geometry on moving doors.
    w,h = 768, 320 if nose else 768
    rng = random.Random(h)
    im = Image.new('RGB',(w,h),(153,164,174))
    d = ImageDraw.Draw(im)
    for i in range(28):
        c = 147+rng.randrange(-3,4)
        y = int(i*h/28)
        d.rectangle((0,y,w,y+h//28+1),fill=(c,c+10,c+19))
    d.rounded_rectangle((16,15,w-17,h-17),radius=14,outline=(103,118,131),width=2)
    d.rounded_rectangle((18,17,w-19,h-19),radius=13,outline=(171,180,187),width=2)
    def bolt(x,y):
        d.ellipse((x-3,y-3,x+3,y+3),fill=(179,186,189))
        d.ellipse((x-3,y-4,x+2,y+1),fill=(95,108,118))
        d.ellipse((x-2,y-3,x+1,y),fill=(135,147,154))
    for x in range(38,w-35,38):
        for y in (29,h-29): bolt(x,y)
    for y in range(64,h-47,38):
        for x in (30,w-30): bolt(x,y)
    def font(size):
        for name in ['/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']:
            if Path(name).exists(): return ImageFont.truetype(name,size)
        return ImageFont.load_default()
    if nose:
        d.text((84,160),'27',font=font(190),fill=(64,77,87),anchor='lm')
        d.line((337,68,337,250),fill=(107,121,129),width=2)
        for y in range(84,244,38): bolt(348,y)
    else:
        for y in (139,627):
            d.line((17,y,w-17,y),fill=(99,111,119),width=2)
            d.line((17,y+2,w-17,y+2),fill=(183,187,187),width=1)
            for x in range(41,741,48): bolt(x,y-11)
        d.rounded_rectangle((73,369,310,569),radius=28,outline=(92,104,117),width=3)
        d.rounded_rectangle((76,372,307,566),radius=25,outline=(179,190,194),width=2)
        for i in [96,191,286]:
            for y in (391,546):bolt(i,y)
        for x in (121,261):
            d.ellipse((x-14,455,x+14,483),fill=(81,91,98))
            d.ellipse((x-11,457,x+11,479),fill=(146,156,165))
            d.line((x-6,469,x+6,465),fill=(81,91,98),width=3)
    y = 166 if nose else 513
    d.text((514,y),'KEEP CLEAR',font=font(22),fill=(124,73,61))
    d.line((514,y+31,638,y+31),fill=(121,80,74),width=3)
    d.text((514,y+38),'NLG   •   027' if nose else 'MLG   •   027',font=font(14),fill=(74,88,99))
    # Dirt near the edges falls away towards the centre of each skin.
    pix=im.load()
    for y in range(h):
        for x in range(w):
            fade = -17*math.exp(-min(x,y,w-1-x,h-1-y)/14) + rng.gauss(0,2.4)
            pix[x,y]=tuple(round(c+fade) for c in pix[x,y])
    im.quantize(96, dither=Image.Dither.NONE).save(path,optimize=True)

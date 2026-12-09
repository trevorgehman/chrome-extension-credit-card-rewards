"""Build local, supersampled card icons using only Python's standard library."""
from pathlib import Path
import math, struct, zlib
out=Path(__file__).resolve().parents[1]/'extension/icons'
# Simple original monograms, not downloaded issuer logos.
glyphs={'C':['111','100','100','100','111'],'A':['010','101','111','101','101'],'X':['101','101','010','101','101']}
def rounded(x,y,x0,y0,x1,y1,r):
    if not(x0<=x<=x1 and y0<=y<=y1):return False
    return (x-min(max(x,x0+r),x1-r))**2+(y-min(max(y,y0+r),y1-r))**2<=r*r
def pixel(x,y,kind,frame):
    gray=kind=='gray';brand=kind.split('-')[0]
    base=(98,105,111) if gray else (0,87,163) if brand=='chase' else (0,111,207) if brand=='amex' else (20,95,121)
    accent=(175,181,184) if gray else (73,152,221) if brand in ('chase','amex') else (54,203,159)
    if not rounded(x,y,1,4,31,28,4):return (0,0,0,0)
    color=base
    if frame is not None:
        color=(248,251,252) if rounded(x,y,3,6,29,26,2) else base
        # Brand monogram on left; clockwise spinner on right, both within the outline.
        cx=21 if brand in ('chase','amex') else 16
        for dot in range(10):
            a=dot*math.tau/10-math.pi/2
            if (x-cx-math.cos(a)*5.5)**2+(y-16-math.sin(a)*5.5)**2<1.25**2:
                f=.25+.75*(1-((frame-dot)%10)/10);color=tuple(round(248*(1-f)+v*f) for v in base)
    else:
        if x+y>43:color=accent
        if rounded(x,y,5,10,11,15,1):color=(220,204,143) if not gray else (209,209,209)
        if 5<x<16 and 21<y<23:color=(231,238,240)
    if brand in ('chase','amex'):
        letters='C' if brand=='chase' else 'AX'; ox=5 if frame is not None else 15;oy=12 if frame is not None else 9
        scale=1.25
        for i,c in enumerate(letters):
            col=int((x-ox-i*4*scale)/scale);row=int((y-oy)/scale)
            if x>=ox+i*4*scale and y>=oy and 0<=col<3 and 0<=row<5 and glyphs[c][row][col]=='1':color=base if frame is not None else (255,255,255)
    return (*color,255)
def render(kind,size,frame=None):
    samples=4;data=[]
    for y in range(size):
        data.append(b'\0')
        for x in range(size):
            rgba=[pixel((x+(sx+.5)/samples)*32/size,(y+(sy+.5)/samples)*32/size,kind,frame) for sy in range(samples) for sx in range(samples)]
            a=sum(p[3] for p in rgba);rgb=[round(sum(p[i]*p[3] for p in rgba)/a) if a else 0 for i in range(3)]
            data.append(bytes(rgb+[round(a/len(rgba))]))
    def chunk(tag,d):return struct.pack('!I',len(d))+tag+d+struct.pack('!I',zlib.crc32(tag+d)&0xffffffff)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!2I5B',size,size,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(data)))+chunk(b'IEND',b'')
for size in (16,32):
    for kind in ('gray','green','chase','amex'):(out/f'{kind}-{size}.png').write_bytes(render(kind,size))
    for kind in ('generic','chase','amex'):
        for frame in range(10):(out/f'{kind}-activity-{frame}-{size}.png').write_bytes(render(kind,size,frame))
for p in out.glob('activity-*.png'):p.unlink()

(out/'green-128.png').write_bytes(render('green',128))

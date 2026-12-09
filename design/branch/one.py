"""Kimono branch as ONE outline: parts are unioned, then joins are filleted, so no shape pokes past another."""
import math,random,re,json,sys
from shapely.geometry import Polygon
from shapely.ops import unary_union
src=open('gen.py').read(); src=src[:src.index("def variant")]
src=src.replace("list(reversed(left))+[] + cap + right","list(reversed(left)) + right")
exec(src)
def cubic_pts(d,n=24):
    nums=[float(x) for x in re.findall(r'-?\d+\.?\d*',d)]
    pts=[(nums[0],nums[1])];cur=pts[0];i=2
    while i+5<len(nums):
        c1=(nums[i],nums[i+1]);c2=(nums[i+2],nums[i+3]);e=(nums[i+4],nums[i+5])
        pts+=[bez(cur,c1,c2,e,k/n) for k in range(1,n+1)];cur=e;i+=6
    return pts
def pet(dx,dy):
    return (f"M50 48 C36 39 31 21 {41+dx*.3} {9+dy*.3} C{45+dx*.7} {4+dy*.7} {50+dx} {2+dy} {50+dx} {2+dy} "
            f"C{55+dx*.7} {4+dy*.7} {59+dx*.4} {7+dy*.4} {62+dx*.3} {11+dy*.3} C69 22 63 39 50 48")
def flower(rot,vary=.08,seed=7,tip=5,tseed=2,sc=.46,c=(83,41)):
    r=random.Random(seed);tr=random.Random(tseed);polys=[]
    for t in (0,72,144,216,288):
        s=1+r.uniform(-vary,vary);w=1+r.uniform(-vary,vary)*.8;a=math.radians(t+rot+r.uniform(-vary,vary)*45)
        P=[]
        for x,y in cubic_pts(pet(tr.uniform(-tip,tip),tr.uniform(-tip,tip)*.4)):
            x,y=(x-50)*w,(y-50)*s
            x,y=x*math.cos(a)-y*math.sin(a),x*math.sin(a)+y*math.cos(a)
            P.append((c[0]+x*sc,c[1]+y*sc))
        polys.append(Polygon(P).buffer(0))
    polys.append(Polygon([(c[0]+13*sc*math.cos(k/32*6.283),c[1]+13*sc*math.sin(k/32*6.283)) for k in range(32)]))
    return unary_union(polys)
def S(c,w0,w1,rnd,wob,tip=.3,floor=3,press=0): return Polygon(stroke(c,w0,w1,rnd,wob=wob,press=(press,1),tip=tip,floor=floor,n=120)).buffer(0)
def logo(rot=36,top="short",fillet=2.2,low="bud",fc=(83,41),fs=.46):
    rnd=random.Random(4);wob=.035
    dx=fc[0]-80
    STEM=((5,112),(34,101),(54+dx*.5,80),(80+dx,44+fc[1]-41))
    stem=S(STEM,10.5,6.5,rnd,wob,tip=.25,floor=4)
    j1=bez(*STEM,.62); j2=bez(*STEM,.27)
    parts=[stem]
    tw=lambda dx1,dy1,dx2,dy2,dx3,dy3,w0=5.2,w1=3.2,tip=.4:S((j1,(j1[0]+dx1,j1[1]+dy1),(j1[0]+dx2,j1[1]+dy2),(j1[0]+dx3,j1[1]+dy3)),w0,w1,rnd,wob*.7,tip=tip)
    if top=="tall": parts.append(tw(-.5,-8,-3.5,-16,-8.5,-25))
    if top=="short": parts.append(tw(-.5,-5,-2.5,-10,-5.5,-15))
    if top=="mid": parts.append(tw(-.5,-6.5,-3,-13,-7,-20))
    if top=="stub": parts.append(tw(-.5,-3,-1.5,-6,-3,-9.5,5.4,4,.15))
    if top=="bud":
        parts.append(tw(-.5,-4,-2,-8,-4.5,-12,5.2,3.6,.1))
        parts.append(Polygon(petal(j1[0]-3.6,j1[1]-10.5,-1.95,11.5,5,random.Random(5),wob,0)))
    if top=="lean": parts.append(tw(2,-6,5,-11,9.5,-15.5))
    if low=="bud":
        lows=[S((j2,(j2[0]+10,j2[1]-3),(j2[0]+17,j2[1]-2),(j2[0]+22,j2[1]+2)),5.2,3.6,rnd,wob*.7,tip=.1),Polygon(petal(j2[0]+20,j2[1]+.8,.62,12.5,5.4,random.Random(2),wob,0))]
    elif low=="shortbud":
        q=.78
        lows=[S((j2,(j2[0]+10*q,j2[1]-3*q),(j2[0]+17*q,j2[1]-2*q),(j2[0]+22*q,j2[1]+2*q)),5.2,3.6,rnd,wob*.7,tip=.1),Polygon(petal(j2[0]+20*q,j2[1]+.8*q,.62,11.5,5.2,random.Random(2),wob,0))]
    else:
        k={"plain":1.0,"long":1.35,"short":.72,"shorter":.55}[low]
        lows=[S((j2,(j2[0]+10*k,j2[1]-3),(j2[0]+19*k,j2[1]-1),(j2[0]+26*k,j2[1]+6*k)),5.2,3.2,rnd,wob*.7,tip=.4)]
    br=unary_union(parts+lows)
    br=br.buffer(fillet,resolution=24).buffer(-fillet,resolution=24)
    br=br.buffer(-.5,resolution=24).buffer(.5,resolution=24)
    whole=unary_union([br,flower(rot,vary=.035,tip=0,c=fc,sc=fs)])
    return whole.simplify(.03)
def path(g):
    polys=[g] if g.geom_type=="Polygon" else list(g.geoms)
    d=""
    for p in polys:
        for ring in [p.exterior]+list(p.interiors):
            c=list(ring.coords)[:-1]
            d+="M"+" L".join(f"{x:.2f} {y:.2f}" for x,y in c)+"Z"
    return d

fc=(69.5,42)
V=[("C (flower as before)",.46),("1 · flower a bit bigger",.50),("2 · bigger",.54)]
out={};rows=""
g=lambda d,f,sz,vb="-6 -2 130 130":f'<svg viewBox="{vb}" width="{sz}" height="{sz}"><path fill="{f}" fill-rule="evenodd" d="{d}"/></svg>'
t="0 8 112 112"
for n,fs in V:
    d=path(logo(10,'tall',low='short',fc=fc,fs=fs)); out[str(fs)]={"c":d,"c_bud":path(logo(10,'tall',low='shortbud',fc=fc,fs=fs))}
    rows+=f'''<div class="r"><h3>{n}</h3><div class="big">{g(d,"#4e2b37",240)}</div>
<div class="tabs"><div class="lt">{g(d,"#c04d68",16,t)}{g(d,"#c04d68",32,t)}</div><div class="dk">{g(d,"#c04d68",16,t)}{g(d,"#c04d68",32,t)}</div></div>
<div class="eng">{g(d,"#b9a58f",150)}</div></div>'''
json.dump(out,open('size.json','w'))
css=open('sheet4.html').read().split('</style>')[0].replace('repeat(4,1fr)','repeat(3,1fr)')
open('sheet19.html','w').write(css+'</style>'+rows)

"""Kimono branch, brushed but flat: every mark is one closed filled shape (engravable)."""
import math, random, json, sys

def bez(p0,p1,p2,p3,t):
    u=1-t
    return tuple(u*u*u*a+3*u*u*t*b+3*u*t*t*c+t*t*t*d for a,b,c,d in zip(p0,p1,p2,p3))

PW=(.5,.5)
def stroke(ctrl, w0, w1, rnd, wob=.06, press=(.15,1.0), tip=.9, head=1.0, n=60, floor=3.2):
    """A brush stroke along a cubic: pressure rises fast, tapers to a flying tip. Returns a closed polygon."""
    pts=[bez(*ctrl,i/n) for i in range(n+1)]
    left,right=[],[]
    ph=[rnd.uniform(0,6.28) for _ in range(4)]
    for i,(x,y) in enumerate(pts):
        t=i/n
        a=pts[min(i+1,n)];b=pts[max(i-1,0)]
        dx,dy=a[0]-b[0],a[1]-b[1];L=math.hypot(dx,dy) or 1
        nx,ny=-dy/L,dx/L
        # width: quick press-in, swell, taper out
        rise=min(1,t/press[0])**.6 if press[0]>0 else 1
        fall=(1-t)**tip
        w=max(floor,(w0+(w1-w0)*t)*rise*fall*head)
        wl=w*(1+wob*math.sin(t*9+ph[0])+wob*.6*math.sin(t*23+ph[1]))
        wr=w*(1+wob*math.sin(t*7+ph[2])+wob*.6*math.sin(t*19+ph[3]))
        left.append((x+nx*wl/2,y+ny*wl/2)); right.append((x-nx*wr/2,y-ny*wr/2))
    # rounded entry: a few points around the start
    sx,sy=pts[0]; a0=math.atan2(left[0][1]-sy,left[0][0]-sx); r0=math.hypot(left[0][0]-sx,left[0][1]-sy)
    cap=[(sx+r0*1.05*math.cos(a0+math.pi*k/6),sy+r0*1.05*math.sin(a0+math.pi*k/6)) for k in range(1,6)]
    return left[::-1]+cap[::-1][::-1]+right if False else list(reversed(left))+[] + cap + right

def petal(cx,cy,ang,length,width,rnd,irr=.1,notch=.18):
    """One brush dab: pressed at the heart, round and slightly notched at the tip."""
    pts=[]
    for k in range(40):
        s=k/40*2*math.pi
        # teardrop: narrow at base (s=pi), round at tip
        r=length*(.5+.5*math.cos(s))**.55
        x=r*math.cos(s)*.0
        # param in local: u along petal 0..1, v across
        u=(1-math.cos(s))/2  # 0 at base? use polar-ish
    # simpler: build from outline function
    pts=[]
    N=48
    ph=rnd.uniform(0,6.28)
    for k in range(N):
        th=k/N*2*math.pi
        # local shape: circle of radius 1 centred at (0.55,0), squeezed toward origin
        x=.55+.45*math.cos(th); y=.42*math.sin(th)*(x**.5)
        # tip notch
        d=abs(math.atan2(y,x-.55))
        if d<.35: x-=notch*(1-d/.35)*.25
        rr=1+irr*math.sin(th*3+ph)*.5
        X=x*length*rr; Y=y*width*2*rr
        c,s_=math.cos(ang),math.sin(ang)
        pts.append((cx+X*c-Y*s_, cy+X*s_+Y*c))
    return pts

def smooth_path(pts):
    """Closed Catmull-Rom through points, as cubic Béziers."""
    n=len(pts);d=f"M{pts[0][0]:.2f} {pts[0][1]:.2f}"
    for i in range(n):
        p0,p1,p2,p3=pts[i-1],pts[i],pts[(i+1)%n],pts[(i+2)%n]
        c1=(p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6); c2=(p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6)
        d+=f"C{c1[0]:.2f} {c1[1]:.2f} {c2[0]:.2f} {c2[1]:.2f} {p2[0]:.2f} {p2[1]:.2f}"
    return d+"Z"

def blossom(cx,cy,R,rot,rnd,gap=True,irr=.12):
    if not gap: irr=.07
    paths=[]
    for k in range(5):
        a=rot+k*2*math.pi/5+rnd.uniform(-.13,.13)
        L=R*rnd.uniform(.86,1.08)*(1 if gap else 1.12); W=R*(rnd.uniform(.40,.48) if gap else rnd.uniform(*PW))
        off=R*(.2 if gap else .0)
        paths.append(smooth_path(petal(cx+off*math.cos(a),cy+off*math.sin(a),a,L,W,rnd,irr)))
    if not gap:
        c=[(cx+R*.3*(1+.08*math.sin(3*t+1))*math.cos(t),cy+R*.3*(1+.08*math.sin(3*t+1))*math.sin(t)) for t in [k/16*2*math.pi for k in range(16)]]
        paths.append(smooth_path(c))
    return paths

def variant(name,seed,**o):
    rnd=random.Random(seed)
    P=[]
    # main stroke: from bottom-left, slight S, to under the blossom
    s=stroke(o["stem"],o.get("w0",9),o.get("w1",5),rnd,wob=o.get("wob",.07),press=(.08,1),tip=o.get("tip",.3))
    P.append(smooth_path(s[::2]))
    for tw in o.get("twigs",[]):
        P.append(smooth_path(stroke(tw,o.get("tw",5),3.4,rnd,wob=.05,press=(.05,1),tip=.45,floor=2.8)[::2]))
    for b in o["blooms"]:
        P+=blossom(*b,rnd,gap=o.get("gap",True))
    return name,P

def dab(cx,cy,ang,L,W,seed):
    return smooth_path(petal(cx,cy,ang,L,W,random.Random(seed),.1,0))
STEM=((5,95),(26,91),(42,76),(63,42))
def mk(name,seed,wlo,whi,rot):
    global PW; PW=(wlo,whi)
    j=bez(*STEM,.56)   # where the twig leaves, on the stem's centre line
    tw=((j[0]-1.5,j[1]+1),(j[0]+7,j[1]-1.5),(j[0]+12,j[1]-.5),(j[0]+16,j[1]+3))
    n,P=variant(name,seed,stem=STEM,twigs=[tw],blooms=[(68,32,20,rot)],w0=11,w1=7.5,gap=False)
    P.append(dab(j[0]+13,j[1]+1.2,.5,13,5.5,seed))
    return n,P
V=[mk("1 · petals closer",33,.54,.58,-.5),mk("2 · closer still",33,.60,.64,-.5),mk("3 · closer, other hand",12,.56,.61,-.2)]
json.dump([{"n":n,"p":p} for n,p in V],open(sys.argv[1],"w"))

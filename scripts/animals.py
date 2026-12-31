"""Render original stylized animals from analytic 3D ellipsoids, using only numpy and Pillow."""
import numpy as np
from PIL import Image
import io,zipfile,pathlib
from math import sin,cos
dest=pathlib.Path('samples')
orange='#ee6120';cream='#fff2d9';black='#261e29';gray='#889ab9';pink='#df958b'
parts=[]
def e(x,y,z,a,b,c,color,angle=0,tilt=0):
    u,v=cos(angle),sin(angle)
    l,m=cos(tilt),sin(tilt)
    R=np.array([[u,-v,0],[v,u,0],[0,0,1]])@np.array([[1,0,0],[0,l,-m],[0,m,l]])
    parts.append((np.array([x,y,z]),R@np.diag([a,b,c]),np.array(list(bytes.fromhex(color[1:])))))
def fox():
    # thick swept white-tipped brush
    for j in range(36):
        t=j/35
        x=-.57-1.25*t;y=.86-.35*sin(3.7*t)+.09*t
        r=.088+.21*sin(t*3.3)
        e(x,y,.03,.145,r,r*.88,cream if t>.76 else '#da4b18',-.27)
    e(-.48,.85,0,.45,.48,.355,orange)
    e(.03,.92,0,.88,.407,.34,orange)
    e(.59,1.08,0,.39,.59,.375,orange,-.4)
    e(.793,1.045,0,.245,.462,.335,cream,-.27)
    for s in [-1,1]:
        for x in [-.506,.61]:
            a=x+s*.055
            e(a,.665,s*.225,.22 if x<0 else .153,.398,.147,orange,.14 if x<0 else -.06)
            e(a,.319,s*.23,.107,.257,.098,'#45282a',-.09)
            e(a+.058,.098,s*.23,.171,.098,.124,black)
        # taper each triangular ear using nested sections
        for j in range(24):
            t=j/24
            e(.76-.14*t,1.78+.56*t,s*(.303+.11*t),.221*(1-.88*t),.105*(1-.6*t),.168*(1-.88*t),black if t>.79 else orange)
            if .17<t<.83:e(.806-.14*t,1.78+.56*t,s*(.393+.067*t),.116*(1-.8*t),.064,.075*(1-.58*t),'#702e2a')
    e(.9,1.638,0,.557,.481,.52,orange)
    for s in [-1,1]:
        e(.86,1.463,.343*s,.358,.176,.22,cream,-.24)
        e(1.19,1.697,.383*s,.092,.112,.077,black)
        e(1.23,1.741,.439*s,.025,.025,.022,'#ffffff')
        e(1.12,1.862,.383*s,.085,.032,.038,cream,-.18)
    e(1.292,1.458,0,.372,.169,.302,cream,-.12)
    e(1.335,1.565,0,.298,.126,.187,orange,-.22)
    e(1.596,1.476,0,.11,.091,.157,black)
def elephant():
    e(-.2,1.04,0,1.025,.737,.618,gray,.04)
    for s in [-1,1]:
        for x in [-.76,.37]:
            a=x+s*.065
            e(a,.523,.345*s,.241,.61,.221,gray)
            e(a+.035,.143,.345*s,.251,.146,.221,'#7587a9')
            for i in range(3):e(a+.21-i*.061,.101,(.385+i*.065)*s,.065,.072,.061,cream)
    for j in range(20):
        t=j/19
        e(-1.08-.262*t,1.21-.84*t,0,.04,.08,.042,gray)
    e(-1.34,.34,0,.084,.137,.079,'#455877')
    e(.815,1.253,0,.625,.626,.55,gray)
    for s in [-1,1]:
        e(.51,1.3,.495*s,.49,.599,.215,'#627799',-.27)
        e(.523,1.296,.542*s,.403,.522,.19,'#9daad0',-.27)
        e(1.166,1.337,.43*s,.079,.094,.053,'#162139')
        e(1.195,1.37,.47*s,.022,.022,.018,'#ffffff')
        e(1.37,.96,.288*s,.292,.073,.073,cream,-.24)
    for j in range(48):
        t=j/47
        r=.185-.092*t
        e(1.278+.68*t*t,1.27-.825*sin(2.27*t),0,r,r*1.22,r*1.1,gray)
    e(1.95,.647,0,.106,.08,.118,'#7689af',-.53)
def render(name,model):
    parts.clear();model()
    bounds=np.array([[p-i,p+i] for p,r,c in parts for i in [np.linalg.norm(r,axis=1)]])
    lo=bounds[:,0].min(0);hi=bounds[:,1].max(0)
    center=(lo+hi)/2;size=hi-lo
    N=768;scale=N*.875/max(size)
    print(name,size)
    with zipfile.ZipFile(dest/(name+'.zip'),'w',8) as out:
        for label,axes in zip(['Front','Back','Left','Right','Top','Bottom'],[(1,-2,3),(-1,-2,-3),(3,-2,-1),(-3,-2,1),(1,3,2),(1,-3,-2)]):
            M=np.array([np.eye(3)[abs(a)-1]*np.sign(a) for a in axes])
            z=np.full((N,N),-np.inf)
            img=np.zeros((N,N,4),np.uint8)
            for p,r,c in parts:
                x,y,h=M@(p-center)
                R=M@r
                a,b,_=np.linalg.norm(R,axis=1)
                x0,x1,y0,y1=[int(N/2+.5+t*scale) for t in [x-a,x+a,y-b,y+b]]
                v,u=np.ogrid[y0:y1,x0:x1];u=(u+.5-N/2)/scale-x;v=(v+.5-N/2)/scale-y
                A=np.linalg.inv(R@R.T)
                B=A[2,0]*u+A[2,1]*v
                D=B*B-A[2,2]*(A[0,0]*u*u+2*A[0,1]*u*v+A[1,1]*v*v-1)
                d=(np.sqrt(np.maximum(0,D))-B)/A[2,2]
                zsub=z[y0:y1,x0:x1]
                use=(D>=0)&(h+d>zsub)
                zsub[use]=h+d[use]
                img[y0:y1,x0:x1][use]=[*c,255]
            mask=np.isfinite(z)
            dep=np.where(mask,1+np.clip(np.rint((z/size[abs(axes[2])-1]+.5)*254),0,254),0).astype('uint8')
            for key,pixels in [(label,img),(label+'.depth',dep)]:
                buf=io.BytesIO();Image.fromarray(pixels).save(buf,format='PNG')
                out.writestr(key+'.png',buf.getvalue())
    # Sample ground truth occupancy for a geometry regression check.
    n=np.maximum(4,np.rint(size/max(size)*128).astype(int))
    truth=np.zeros(n[::-1],bool)
    for p,r,c in parts:
        extent=np.linalg.norm(r,axis=1)
        start,stop=[np.clip(np.rint(((p-center+i)/size+.5)*n).astype(int),0,n) for i in [-extent,extent]]
        region=tuple(slice(i,j) for i,j in zip(start[::-1],stop[::-1]))
        z,y,x=np.ogrid[region]
        xyz=[(v+.5-n[k]*.5)*size[k]/n[k]+center[k]-p[k] for k,v in enumerate([x,y,z])]
        truth[region]|=sum(sum(q*v for q,v in zip(row,xyz))**2 for row in np.linalg.inv(r))<=1
    (dest/(name+'.vox')).write_bytes(np.packbits(truth).tobytes())
if __name__=='__main__':
    render('Fox',fox);render('Elephant',elephant)

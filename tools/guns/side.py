import json,struct,sys
from PIL import Image,ImageDraw
def load(f):
    b=open(f,'rb').read(); jl=struct.unpack_from('<I',b,12)[0]; j=json.loads(b[20:20+jl]); bs=20+jl+8; bl=struct.unpack_from('<I',b,20+jl)[0]; bin_=b[bs:bs+bl]
    def acc(i):
        a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]; n={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]
        fmt={5126:'f',5125:'I',5123:'H',5121:'B'}[a['componentType']]; sz=struct.calcsize(fmt); st=bv.get('byteStride',n*sz); off=bv.get('byteOffset',0)+a.get('byteOffset',0)
        return [struct.unpack_from('<'+fmt*n,bin_,off+k*st) for k in range(a['count'])]
    tris=[]
    import numpy as np
    def mat(n):
        M=np.eye(4)
        if 'matrix' in n: M=np.array(n['matrix']).reshape(4,4).T
        T=np.eye(4); T[:3,3]=n.get('translation',[0,0,0])
        x,y,z,w=n.get('rotation',[0,0,0,1]); R=np.eye(4); R[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]
        S=np.diag(list(n.get('scale',[1,1,1]))+[1]); return M@T@R@S
    def walk(i,P):
        n=j['nodes'][i]; W=P@mat(n)
        if 'mesh' in n:
            for p in j['meshes'][n['mesh']]['primitives']:
                pos=np.array(acc(p['attributes']['POSITION'])); pos=(W@np.c_[pos,np.ones(len(pos))].T).T[:,:3]
                idx=[k[0] for k in acc(p['indices'])]
                c=j['materials'][p.get('material',0)]['pbrMetallicRoughness'].get('baseColorFactor',[.5,.5,.5,1])
                for t in range(0,len(idx),3): tris.append((pos[idx[t]],pos[idx[t+1]],pos[idx[t+2]],c))
        for c in n.get('children',[]): walk(c,W)
    for r in j['scenes'][j.get('scene',0)]['nodes']: walk(r,np.eye(4))
    return tris
f=sys.argv[1]; ax=sys.argv[2] if len(sys.argv)>2 else 'xy'
tris=load(f); import numpy as np
A={'x':0,'y':1,'z':2}; u,v=A[ax[0]],A[ax[1]]
pts=np.array([p for t in tris for p in t[:3]]); mn=pts.min(0); mx=pts.max(0)
W=900; s=(W-60)/max(mx[u]-mn[u],mx[v]-mn[v]); H=int((mx[v]-mn[v])*s)+60
im=Image.new('RGB',(W,H),'white'); d=ImageDraw.Draw(im)
P=lambda p:(30+(p[u]-mn[u])*s, H-30-(p[v]-mn[v])*s)
for t in tris:
    c=t[3]; col=tuple(int(min(255,(x**(1/2.2))*255*1.6)) for x in c[:3]); d.polygon([P(t[0]),P(t[1]),P(t[2])],fill=col)
# grid every 0.1 units
import math
step=10**math.floor(math.log10(max(mx[u]-mn[u],1e-3)))/ (2 if (mx[u]-mn[u])/10**math.floor(math.log10(mx[u]-mn[u]))<3 else 1)
g=math.floor(mn[u]/step)*step
while g<=mx[u]: x=P([g if k==u else 0 for k in range(3)])[0]; d.line([(x,0),(x,H)],fill=(255,120,120)); d.text((x+2,2),f"{g:.2f}",fill='red'); g+=step
g=math.floor(mn[v]/step)*step
while g<=mx[v]: y=P([g if k==v else 0 for k in range(3)])[1]; d.line([(0,y),(W,y)],fill=(120,120,255)); d.text((2,y-10),f"{g:.2f}",fill='blue'); g+=step
im.save(sys.argv[3] if len(sys.argv)>3 else '/tmp/gunwork/side.png'); print(f, 'min',mn.round(3),'max',mx.round(3),'tris',len(tris))

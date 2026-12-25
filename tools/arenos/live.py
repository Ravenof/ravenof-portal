# Gyvų arenų kaukės: node nereikia, python3 tools/arenos/live.py  (reikia pillow, numpy, scipy, opencv)
# Išveda public/arenas/live/<raktas>.webp (R – liepsnos, G – tekantys plotai), <raktas>-bg.webp (fonas be liepsnų)
# ir src/components/tutorial/arenaLive.data.ts
import sys, os, json, numpy as np, cv2
from PIL import Image
from scipy import ndimage as nd
ROOT=sys.argv[1] if len(sys.argv)>1 else '.'
A=f'{ROOT}/public/arenas'; OUT=f'{A}/live'; os.makedirs(OUT,exist_ok=True)
W,H=1672,941
WARM=[1,.62,.22];CAN=[1,.66,.28];RED=[1,.34,.2];ORA=[1,.42,.12];GRN=[.35,1,.6];PUR=[.66,.48,1];MAG=[.8,.4,1];WHT=[.85,.9,.88];LAN=[1,.7,.3];BLU=[.5,.72,1]
def fl(l,c,r,k,key='warm',spark=1): return [dict(x=a,y=b,w=w,h=h,c=c,r=r,k=k,s=spark,key=key) for a,b,w,h in l]
def li(l,c,k=.75,spark=0): return [dict(x=a,y=b,w=0,h=0,c=c,r=r,k=k,s=spark) for a,b,r in l]
D={
'cathedral':dict(f=fl([(466,92,46,90),(1198,92,46,86)],WARM,300,.75)+fl([(300,778,58,122),(1375,778,58,122)],WARM,400,.85)
  +fl([(274.5,327,7,20),(287,327,6,19),(223,380,7,20),(215.5,402,5,15),(104,472,8,23),(1385,328,6,19),(1399,327,7,20),(1449,380,7,20),(1459,396,5,15),(1569.5,471,8,23)],CAN,85,.5,spark=0)),
'crypt':dict(f=fl([(400,113,24,86),(1270,112,24,78)],GRN,250,.8,'green')+fl([(137,795,38,130),(1535,795,38,130)],GRN,330,.9,'green'),flow='water',
  m=lambda r,g,b:(g-r>14)&(g>55)&(g<200)),
'inferno':dict(f=fl([(320,112,46,88),(1228,76,40,74),(1545,775,58,112)],ORA,320,.75,'fire'),flow='lava',m=lambda r,g,b:(r-b>85)&(r>150)&(r-g>25)&(g>38),center=1),
'dock':dict(f=li([(257,103,130),(206,176,150),(165,258,190),(118,400,190),(77,757,220),(1410,126,130),(1467,172,150),(1545,70,110),(1550,400,190),(1588,772,220)],LAN),flow='water',
  m=lambda r,g,b:(b>95),box=[(690,75,985,155)]),
'arcane':dict(f=fl([(372,92,30,76),(1302,88,28,70)],PUR,260,.7,'spirit')+fl([(47,505,7,30),(107,463,7,24),(86,523,7,26),(135,501,6,20),(1537,493,8,30)],PUR,85,.45,'spirit',0)+li([(112,138,170),(1612,525,150)],PUR,.7),flow='mist',
  m=lambda r,g,b:(b-g>42)&(b>125)&(r>85)&(r-g>5)),
'citadel':dict(f=fl([(408,155,30,56),(1265,155,30,56)],WARM,230,.45)+fl([(382,705,32,74),(1292,705,32,74)],WARM,260,.45),mote=[1,.93,.7]),
'dojo':dict(f=li([(322,65,110),(663,70,130),(1010,70,130),(1350,60,110),(36,340,180),(200,590,150),(470,842,190),(1198,842,190),(1473,635,160)],LAN),flow='mist',
  m=lambda r,g,b:(b-r>28)&(b>112)&(g>r),mote=[1,.66,.8]),
'harbor':dict(f=li([(181,238,200),(1497,232,200)],LAN,.95),flow='water',m=lambda r,g,b:(r>150)&(r-b>70),box=[(515,0,572,75),(1040,0,1088,26),(162,350,218,540),(1378,610,1452,765),(408,845,452,940)]),
'scrapyard':dict(f=fl([(361,50,20,52),(698,64,20,58),(1007,60,20,54),(1388,164,20,52),(168,292,24,70),(216,732,28,82),(1478,702,26,76)],ORA,210,.75,'fire'),flow='acid',
  m=lambda r,g,b:(g-b>70)&(g>=r-4)&(g>95),mote=None),
'aukso-kasykla':dict(f=li([(232,120,170),(463,22,120),(632,15,120),(1050,15,120),(1227,22,120),(76,560,170),(1563,698,190)],LAN,.85),flow='glint',m=lambda r,g,b:(r>165)&(g>115)&(r-b>85),
  not_=[(195,60,265,165),(430,0,500,50),(610,0,660,40),(1030,0,1075,40),(1200,0,1255,50),(45,500,105,600),(1535,640,1600,740),(1600,0,1672,941)],mote=[1,.8,.35]),
'didzioji-aelotes-mene':dict(f=fl([(245,142,28,62),(1430,142,28,64)],RED,280,.75,'red')+fl([(85,452,30,70),(1588,452,30,70)],MAG,240,.75,'violet')+fl([(257,818,36,72),(1415,818,36,72)],MAG,280,.8,'violet'),flow='smoke',
  m=lambda r,g,b:((r-g>42)|(b-g>34))&(np.maximum(r,b)>88),not_=[(480,0,1215,190)]),
'gynybiniai-itvirtinimai':dict(f=fl([(445,70,20,48),(1232,70,20,48)],WARM,190,.7)+fl([(83,186,28,56),(137,172,16,46),(1591,186,28,56),(1535,172,16,46)],WARM,170,.6)+fl([(246,745,34,76),(1425,745,34,82)],WARM,290,.8)),
'siauras-skersgatvis':dict(f=li([(521,118,210),(1489,137,210),(424,852,210),(1097,846,210)],LAN,.95)+li([(200,15,110),(1290,15,130),(237,910,110),(1275,915,110),(1545,890,110)],LAN,.35),flow='water',
  m=lambda r,g,b:(b>88)&(b>=r),box=[(1592,210,1672,620)]),
'volkano-papede':dict(f=li([(150,70,330),(1490,190,190),(1600,385,210),(1520,765,300)],ORA,.6,1),flow='lava',m=lambda r,g,b:(r-b>95)&(r>165)&(r-g>25)),
'ginklu-sandelis':dict(f=fl([(108,752,26,52)],WARM,260,.8),flow='rays',m=lambda r,g,b:(b-r>58)&(b>120),mote=[.7,.85,1]),
'platusus-laukas':dict(f=li([(25,105,120),(80,60,100),(390,62,110),(1285,52,130),(270,165,90),(80,235,110),(50,712,120),(40,895,130),(1600,232,100),(1240,922,110)],ORA,.8,1),flow='mist',
  m=lambda r,g,b:(g-r>18)&(g>82)),
'uzmirstuju-miskas':dict(f=fl([(103,236,30,122),(1536,234,22,96)],WHT,230,.6,'white')+fl([(70,494,18,70),(1628,464,20,80)],WHT,170,.55,'white'),flow='mist',
  m=lambda r,g,b:((r+g+b)/3>92)&(np.abs(r-b)<14),box=[(230,0,1470,165),(0,560,112,612),(195,715,430,795),(1110,800,1405,870),(1555,600,1672,655)]),
'tylos-katedra':dict(f=[],flow='rays',m=lambda r,g,b:(b-r>24)&(b>96),box=[(210,0,620,440),(1040,0,1460,440)],mote=[.75,.85,1]),
'mirties-pelke':dict(f=[],flow='water',m=lambda r,g,b:(g-b>52)&(g>98),mote=[.75,1,.3]),
'temides-miskas':dict(f=li([(836,60,300)],[1,.75,.45],.35),flow='mist',m=lambda r,g,b:((r+g+b)/3>84),box=[(520,20,735,160),(935,20,1165,160)],mote=[1,.82,.45]),
'aidu-tarpeklis':dict(f=[],flow='pulse',m=lambda r,g,b:(r>135)&(r-b>72),box=[(200,178,335,425),(1332,172,1462,425)],mote=[1,.75,.45]),
}
FIELDS={'aukso-kasykla','didzioji-aelotes-mene','gynybiniai-itvirtinimai','siauras-skersgatvis','volkano-papede','ginklu-sandelis','platusus-laukas','uzmirstuju-miskas','tylos-katedra','mirties-pelke','temides-miskas','aidu-tarpeklis'}
KEY={'warm':lambda r,g,b:(r>205)&(g>120)&(r-b>80),'green':lambda r,g,b:(g>105)&(g-r>22),'fire':lambda r,g,b:(r>185)&(r-b>90)&(g>62),
 'spirit':lambda r,g,b:(b>212)&(b-g>4)|((b>150)&(b-r>62)),
 'red':lambda r,g,b:(r>170)&(r-g>60),'violet':lambda r,g,b:(b>135)&(b-g>28),'white':lambda r,g,b:(r+g+b>315)&(np.abs(r-b)<40)}
yy,xx=np.mgrid[0:H,0:W]; EDGE=(((xx-836)/600.)**2+((yy-480)/355.)**2)>1
def inbox(bs):
  m=np.zeros((H,W),bool)
  for a,b,c,d in bs: m[b:d,a:c]=True
  return m
data={}; tot=0
for k,d in D.items():
  p=f'{A}/fields/{k}.webp' if k in FIELDS else f'{A}/{k}.jpg'
  a=np.asarray(Image.open(p).convert('RGB')); r,g,b=[a[...,i].astype(float) for i in range(3)]
  M=np.zeros((H,W),np.float32); boxes=np.zeros((H,W),bool)
  for q in d['f']:
    if not q['w']: continue
    x0,x1=int(max(0,q['x']-q['w']*1.05)),int(min(W,q['x']+q['w']*1.05+1)); y0,y1=int(max(0,q['y']-q['h']*1.12)),int(q['y']+q['h']*.06); s=(slice(y0,y1),slice(x0,x1))
    m=KEY[q['key']](r[s],g[s],b[s]); lab,n=nd.label(nd.binary_opening(m) if q['h']>40 else m)
    if not n: print('!! nera liepsnos',k,q['x'],q['y']); continue
    sz=nd.sum(m,lab,range(1,n+1)); keep=nd.binary_dilation(lab==1+int(np.argmax(sz)),iterations=2)&m
    for i,o in enumerate(nd.find_objects(lab)):
      if q['h']>40 and sz[i]>12 and o[0].stop<(y1-y0)*.5 and abs((o[1].start+o[1].stop)/2-(x1-x0)/2)<q['w']*.55: keep|=lab==i+1
    M[s]=np.maximum(M[s],nd.binary_closing(keep)); X=(slice(int(max(0,q['y']-q['h']*1.6)),int(q['y']+q['h']*.2)),slice(int(max(0,q['x']-q['w']*1.6)),int(q['x']+q['w']*1.6))); boxes[X]=True
    if keep.sum()<q['w']*q['h']*.25: print('! maza',k,q['x'],q['y'],int(keep.sum()))
  G=np.zeros((H,W),np.float32)
  if d.get('flow'):
    G=(d['m'](r,g,b)).astype(np.float32)
    if 'box' in d: G*=inbox(d['box'])
    elif not d.get('center'): G*=EDGE
    if 'not_' in d: G*=~inbox(d['not_'])
    G*=~(cv2.dilate((M>0).astype(np.uint8),np.ones((9,9)))>0)
    G=nd.binary_opening(G>0,iterations=1).astype(np.float32) if d['flow'] not in('pulse','water','lava','glint') else G
    G=cv2.GaussianBlur(G,(0,0),1.6)
  R=cv2.GaussianBlur(cv2.dilate(M,np.ones((3,3))),(0,0),.9)
  Image.fromarray((np.dstack([R,G,R*0]).clip(0,1)*255).astype(np.uint8)).save(f'{OUT}/{k}.webp',quality=72,method=6)
  has=bool(M.any())
  if has:
    dm=cv2.dilate((M>0).astype(np.uint8),np.ones((3,3),np.uint8),iterations=7)
    pl=cv2.inpaint(a[...,::-1].copy(),dm,5,cv2.INPAINT_TELEA)[...,::-1].copy(); pl[~boxes]=0
    Image.fromarray(pl).save(f'{OUT}/{k}-bg.webp',quality=78,method=6)
  sz=sum(os.path.getsize(f'{OUT}/{k}{e}') for e in(['.webp','-bg.webp'] if has else ['.webp'])); tot+=sz; print(k,sz//1024,'KB','flow%',round(float((G>.5).mean()*100),1))
  data[k]=dict(src='/arenas/'+('fields/'+k+'.webp' if k in FIELDS else k+'.jpg'),bg=has,flow=d.get('flow') or None,mote=d.get('mote') or None,f=[[q['x'],q['y'],q['w'],q['h'],q['r'],q['k'],q['s'],*q['c']] for q in d['f']])
print('viso KB',tot//1024)
L=['// Sugeneruota tools/arenos/live.py – ranka nekeisti.','// f: [x, pagrindo y, pusė pločio, aukštis, šviesos spindulys, šviesos stipris, žiežirbos, r, g, b] piešinio taškais (1672×941); plotis 0 = tik šviesa',
"export type LiveFlow = 'lava' | 'water' | 'mist' | 'smoke' | 'acid' | 'glint' | 'rays' | 'pulse'",'export type LiveArena = { src: string; bg: boolean; flow: LiveFlow | null; mote: number[] | null; f: number[][] }','export const LIVE_ARENAS: Record<string, LiveArena> = {']
for k,v in data.items(): L.append(f"  '{k}': {{ src: '{v['src']}', bg: {str(v['bg']).lower()}, flow: {repr(v['flow']) if v['flow'] else 'null'}, mote: {json.dumps(v['mote'])}, f: {json.dumps(v['f'])} }},")
open(sys.argv[2] if len(sys.argv)>2 else f'{ROOT}/src/components/tutorial/arenaLive.data.ts','w').write('\n'.join(L+['}',''])); 

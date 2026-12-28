import sys
from PIL import Image
d,out,h=sys.argv[1],sys.argv[2],int(sys.argv[3]); ims=[Image.open(f"{d}/{n}.png").convert('RGB') for n in sys.argv[4:]]
ims=[i.crop((0,0,i.width,min(i.height,h))) for i in ims]
W=sum(i.width+12 for i in ims); s=Image.new('RGB',(W,max(i.height for i in ims)),'#888'); x=0
for i in ims: s.paste(i,(x,0)); x+=i.width+12
s.save(out)

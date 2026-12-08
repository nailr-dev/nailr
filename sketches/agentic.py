# Builds agentic.html: three rough still sketches, not working tools.
ART=['..ooooo..','.occccco.','ochhcccco','ochccccso','occcccsso','occccssso','.ocsssso.','..ooooo..','....m....','....m....','....m....','....m....','....o....']
COL={'r':('#e5322d','#8f1512'),'y':('#ffc21a','#a87700'),'g':('#23a455','#0e6130')}
def pin(x,y,k,u=4):
    c,s=COL[k]; f={'o':'#15171d','c':c,'s':s,'h':'#fff','m':'#9aa3b2'}
    return f'<g shape-rendering="crispEdges">'+''.join(f'<rect x="{x-4.5*u+i*u}" y="{y-13*u+j*u}" width="{u}" height="{u}" fill="{f[ch]}"/>' for j,row in enumerate(ART) for i,ch in enumerate(row) if ch in f)+'</g>'
def t(x,y,s,fill,size=19,w=500,extra=''): return f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{w}" fill="{fill}" {extra}>{s}</text>'
def r(x,y,w,h,fill,rx=0,extra=''): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" {extra}/>'
def doc(x,y,w,h):
    k=w/700; return (r(x,y,w,h,'#fff',6,'filter="url(#sh)"')+f'<g transform="translate({x},{y}) scale({k})">'+t(40,70,'Q3 report','#16181d',34,700)+t(40,110,'Revenue rose 40% from Q2 to Q3.','#16181d')
      +r(70,260,120,170,'#1d4ed8')+r(260,192,120,238,'#1d4ed8')+'</g>')

# A. Glass: deep blue space, frosted dock and cards, a thin line from each pin to its card.
a=r(0,0,1200,660,'url(#space)')+doc(70,50,720,480)
a+=pin(520,165,'r')+pin(400,330,'y')
a+='<path d="M545 130L820 110H850M425 295L820 270H850" fill="none" stroke="#7fd4ff" stroke-width="1.5"/>'
for y,n,s,sc in [(70,'From what amount?','Agent is rewriting this line','#7fd4ff'),(230,'What is this bar?','Answered','#7ee2a8')]:
    a+=r(850,y,310,100,'#ffffff',16,'fill-opacity=".13" stroke="#fff" stroke-opacity=".25"')+t(875,y+42,n,'#fff')+t(875,y+74,s,sc,16)
a+=r(300,555,260,80,'#fff',40,'fill-opacity=".14" stroke="#fff" stroke-opacity=".25"')+pin(360,622,'r')+pin(430,622,'y')+pin(500,622,'g')

# B. Control room: bright silver, the right side is a live queue the agent works down.
b=r(0,0,1200,660,'#dfe3ea')+r(0,0,90,660,'#fff')+pin(45,110,'r')+pin(45,200,'y')+pin(45,290,'g')+doc(130,60,640,480)
b+=pin(540,175,'r')+pin(430,320,'y')+pin(250,420,'r')
b+=r(810,0,390,660,'#fff')+t(840,55,'Agent run','#0b0e14',24,700)+t(1170,55,'1 of 3','#4b5568',18,500,'text-anchor="end"')
for i,(k,n,s,p) in enumerate([('y','What is this bar?','Answered',1),('r','From what amount?','Editing the report',.6),('r','Label the chart','Waiting',0)]):
    y=90+i*125
    b+=r(830,y,350,108,'#eef1f6',10)+pin(865,y+78,k,3)+t(900,y+40,n,'#0b0e14')+t(900,y+68,s,'#4b5568',16)+r(900,y+82,250,6,'#cdd3de',3)+(r(900,y+82,250*p,6,'#4338ff',3) if p else '')

# C. Command bar: black stage, one floating bar, corner brackets lock on where a pin lands.
c=r(0,0,1200,660,'#07080c')+doc(250,30,700,470)
c+=pin(700,150,'r')+'<path d="M655 85h-20v20M745 85h20v20M655 175h-20v-20M745 175h20v-20" fill="none" stroke="#4338ff" stroke-width="5"/>'
c+=r(180,530,840,105,'#1c1f2b',22,'filter="url(#sh)"')+pin(235,610,'r')+pin(295,610,'y')+pin(355,610,'g')+r(405,550,470,64,'#2d3142',14)+t(430,590,'From what amount?','#fff',21)+r(895,550,105,64,'#fff',14)+t(947,590,'Send','#0b0e14',21,700,'text-anchor="middle"')
c+=r(985,70,190,56,'#1c1f2b',28)+'<circle cx="1015" cy="98" r="7" fill="#7ee2a8"/>'+t(1035,105,'Agent ready','#fff',18)

defs='<linearGradient id="space" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0a1230"/><stop offset=".6" stop-color="#1b2a63"/><stop offset="1" stop-color="#3a2a78"/></linearGradient><filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="18" flood-opacity=".4"/></filter>'
page=f'<!doctype html><meta charset=utf-8><title>Pin Quiver sketches</title><meta name=viewport content="width=device-width"><body style="margin:0 auto;padding:2rem;max-width:1200px;font:600 1.25rem -apple-system,system-ui;color:#0b0e14;background:#fff"><svg width="0" height="0" style="position:absolute"><defs>{defs}</defs></svg>'
for name,art in [('A. Glass',a),('B. Control room',b),('C. Command bar',c)]:
    page+=f'<p>{name}</p><svg viewBox="0 0 1200 660" style="display:block;width:100%;margin-bottom:2rem;font-family:-apple-system,system-ui" role="img" aria-label="{name}">{art}</svg>'
open('agentic.html','w').write(page)

# Builds looks.html: three rough still sketches, not working tools.
def pin(x,y,c,r=17,tilt=18,L=46):
    return f'''<g transform="translate({x},{y}) rotate({tilt})"><ellipse cx="9" cy="1" rx="11" ry="3" fill="#000" opacity=".28"/>
<path d="M-1.6 {-L}L0 0L1.6 {-L}Z" fill="url(#steel)"/><circle cx="0" cy="{-L-r*.7}" r="{r}" fill="url(#{c})"/></g>'''
def ball(i,a,b,c): return f'<radialGradient id="{i}" cx=".35" cy=".3" r=".75"><stop stop-color="{a}"/><stop offset=".45" stop-color="{b}"/><stop offset="1" stop-color="{c}"/></radialGradient>'
defs=ball('r','#ffb3a8','#d61f1f','#6d0a0a')+ball('y','#fff3b0','#f0b400','#8a6200')+ball('g','#b9f2cd','#188a48','#06401f')+'''
<linearGradient id="steel"><stop stop-color="#555"/><stop offset=".5" stop-color="#eee"/><stop offset="1" stop-color="#666"/></linearGradient>
<linearGradient id="leather"><stop stop-color="#3b1d0c"/><stop offset=".4" stop-color="#8a4a22"/><stop offset="1" stop-color="#2c1508"/></linearGradient>
<radialGradient id="dish" cx=".4" cy=".35" r=".8"><stop stop-color="#59616b"/><stop offset=".75" stop-color="#aeb6c0"/><stop offset="1" stop-color="#e8ecf1"/></radialGradient>
<filter id="sh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-opacity=".35"/></filter>'''
def doc(x,y,w,h): 
    s=f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#fff" filter="url(#sh)"/><text x="{x+40}" y="{y+70}" font-size="34" font-weight="700">Q3 report</text><text x="{x+40}" y="{y+112}" font-size="19">Revenue rose 40% from Q2 to Q3.</text>'
    base=y+h-50
    return s+f'<rect x="{x+60}" y="{base-170}" width="110" height="170" fill="#1d4ed8"/><rect x="{x+230}" y="{base-238}" width="110" height="238" fill="#1d4ed8"/>'
def words(x,y,t,fill="#16181d",size=19,w=600): return f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{w}" fill="{fill}">{t}</text>'

# A: leather quiver standing at the left; the note is a paper luggage tag tied to the pin.
a='<rect width="1200" height="640" fill="#1f3a4d"/>'+doc(300,50,620,540)
a+=''.join(pin(x,y,c,22,t,120) for x,y,c,t in [(95,330,'r',-14),(130,320,'r',-3),(165,330,'y',9),(120,345,'g',-20),(152,345,'r',17)])
a+='<path d="M70 290Q130 320 190 290L175 585Q130 605 85 585Z" fill="url(#leather)" filter="url(#sh)"/><path d="M76 330Q130 356 184 330" fill="none" stroke="#e0b57c" stroke-width="3" stroke-dasharray="9 7"/>'
a+=pin(560,160,'r')+'<path d="M565 150Q700 200 850 215" fill="none" stroke="#c9a46a" stroke-width="3"/><g filter="url(#sh)"><path d="M850 215l32-42h250v90H882Z" fill="#d9e6f2"/></g><circle cx="874" cy="215" r="7" fill="#1f3a4d"/>'+words(900,208,'From what amount')+words(900,238,'to what amount?')

# B: brushed steel dish in the corner holding loose pins; the note opens right at the pin.
b='<rect width="1200" height="640" fill="#c3c9d1"/>'+doc(60,50,860,540)
b+='<circle cx="1050" cy="480" r="125" fill="url(#dish)" filter="url(#sh)"/>'+''.join(pin(x,y,c,19,t,52) for x,y,c,t in [(1000,500,'r',-55),(1075,470,'r',70),(1040,540,'r',100),(1105,520,'y',-80),(990,455,'g',40),(1060,500,'r',-15)])
b+=pin(360,160,'r')+'<g filter="url(#sh)"><rect x="410" y="95" width="330" height="86" rx="43" fill="#16181d"/></g>'+words(448,132,'From what amount','#fff')+words(448,160,'to what amount?','#fff')

# C: black foam rail along the bottom with pins stuck upright; red string runs to notes in the margin.
c='<rect width="1200" height="640" fill="#e7eaee"/>'+doc(60,30,700,480)
c+='<rect x="60" y="545" width="700" height="62" rx="14" fill="#15171b" filter="url(#sh)"/>'+''.join(pin(110+i*48,565,col,17,0,44) for i,col in enumerate('rrrrrr'))+''.join(pin(470+i*48,565,'y',17,0,44) for i in range(3))+''.join(pin(660+i*40,565,'g',17,0,44) for i in range(2))
c+=pin(360,140,'r')+pin(300,350,'y')
c+='<path d="M368 84Q620 40 810 110M308 294Q600 330 810 260" fill="none" stroke="#c21d1d" stroke-width="2"/>'+words(825,115,'From what amount to')+words(825,143,'what amount?')+words(825,265,'What is this bar?')

page='<!doctype html><meta charset=utf-8><title>Pin Quiver sketches</title><meta name=viewport content="width=device-width"><body style="margin:0;padding:2rem;background:#fff;font:600 1.25rem Avenir Next,system-ui;color:#16181d;max-width:1200px;margin:auto">'
page+=f'<svg width="0" height="0" style="position:absolute"><defs>{defs}</defs></svg>'
for name,art in [('A. Leather quiver, notes on tags',a),('B. Steel dish, notes at the pin',b),('C. Foam rail, notes on string',c)]:
    page+=f'<p>{name}</p><svg viewBox="0 0 1200 640" style="display:block;width:100%;font-family:Avenir Next,system-ui;margin-bottom:2rem" role="img" aria-label="{name}">{art}</svg>'
open('looks.html','w').write(page)

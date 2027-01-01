#!/usr/bin/env python3
"""Change bins and ticks in an iBOM page that is open in the browser.
  pillbox-live.py BOM_DIR                      start the link (then reload the page once)
  pillbox-live.py BOM_DIR R7=A5 U9=Y-C2        put a part (its whole BOM row) in a slot; ticks Sourced
  pillbox-live.py BOM_DIR R7=none              take it out of its slot
  pillbox-live.py BOM_DIR C52+placed R7-placed tick / untick Placed for that one reference (also: sourced)
Writes BOM_DIR/pillbox-live.js, which the page reads once a second. The page can't report back."""
import json,os,re,sys,time
if len(sys.argv)<2: sys.exit(__doc__)
d=sys.argv[1]; f=os.path.join(d,'pillbox-live.js')
pro=[x for x in os.listdir(os.path.join(d,'..')) if x.endswith('.kicad_pcb')]
if len(pro)!=1: sys.exit('expected one .kicad_pcb next to '+d)
board=pro[0][:-len('.kicad_pcb')]; pcb=open(os.path.join(d,'..',pro[0])).read()
# iBOM names the board after the title block, or the file when there is no title
if m:=re.search(r'\(title_block\s+\(title "((?:[^"\\]|\\.)+)"\)',pcb): board=re.sub(r'\\(.)',r'\1',m[1])
refs=set(re.findall(r'\(property "Reference" "([^"]+)"',pcb))
old=json.loads(open(f).read()[len('ibomPillboxLive('):-3])['cmds'] if os.path.exists(f) else []
i=max([int(time.time()*1000)]+[c['id']+1 for c in old]); new=[]
for a in sys.argv[2:]:
    a=a.strip()
    if m:=re.fullmatch(r'(\w+)=(?:([XYZWVU])-)?([A-D][1-7])',a,re.I): c={'ref':m[1].upper(),'bin':f"{(m[2] or 'X').upper()}-{m[3].upper()}"}
    elif m:=re.fullmatch(r'(\w+)=none',a,re.I): c={'ref':m[1].upper(),'bin':None}
    elif m:=re.fullmatch(r'(\w+)([+-])(placed|sourced)',a,re.I): c={'ref':m[1].upper(),m[3].lower():m[2]=='+'}
    else: sys.exit(f"don't understand {a!r}, nothing written")
    if c['ref'] not in refs: sys.exit(f"no {c['ref']} on {board}, nothing written")
    new.append({'id':i,**c}); i+=1
t=f+'.tmp'; open(t,'w').write('ibomPillboxLive('+json.dumps({'board':board,'cmds':old+new})+');\n'); os.replace(t,f)
print('sent:',', '.join(sys.argv[2:]) or 'nothing, link is ready')

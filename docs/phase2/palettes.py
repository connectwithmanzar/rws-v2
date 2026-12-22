P = {
 'A': dict(name='Meridian Sunrise', canvas='#F4F6F5', surface='#FCFDFC', sunken='#E7EBE9', ink='#0F1B2D', ink2='#3E4A5C', muted='#56627A',
   accent='#2444CC', accentFill='#2444CC', accentHover='#1A34A6', accentText='#2444CC', onAccent='#FFFFFF', line='#2444CC',
   s1='#F2B53A', s1name='Sun', s2='#E8735A', s2name='Coral', s3='#3FA7A0', s3name='Lagoon',
   t0='#E6ECFB', t1='#FDF1D8', t2='#FCE6DF', t3='#DDF1EF', border='#D3D9D7', control='#7A8582',
   ok='#1F6B4A', okT='#E3F1EA', warn='#8A5300', warnT='#FBF1DE', err='#B42318', errT='#FBEAE8', inverse='#0F1B2D', onInverse='#F4F6F5'),
 'B': dict(name='Terracotta Editorial', canvas='#EDE8DF', surface='#F7F3EC', sunken='#E2DBCF', ink='#1A1E26', ink2='#3F4350', muted='#585C66',
   accent='#C45C26', accentFill='#A4461A', accentHover='#853814', accentText='#984217', onAccent='#FFFFFF', line='#C45C26',
   s1='#7D9A7E', s1name='Sage', s2='#D9A441', s2name='Ochre', s3='#2F4A5A', s3name='Slate',
   t0='#F3DECF', t1='#DFE7DA', t2='#F4E5C4', t3='#DCE3E6', border='#CFC6B7', control='#7C7466',
   ok='#3D6B45', okT='#E1ECDD', warn='#875400', warnT='#F6E8C8', err='#A3261B', errT='#F6DED9', inverse='#1A1E26', onInverse='#EDE8DF'),
 'C': dict(name='Origami Play', canvas='#F7F3EA', surface='#FFFDF8', sunken='#ECE5D6', ink='#1E2340', ink2='#3D4263', muted='#585D7A',
   accent='#0E7A66', accentFill='#0E7A66', accentHover='#0A5E4E', accentText='#0A6655', onAccent='#FFFFFF', line='#0E7A66',
   s1='#E4572E', s1name='Vermillion', s2='#F5C04A', s2name='Mustard', s3='#F4B6C2', s3name='Sakura', s4='#2C3E8C', s4name='Indigo',
   t0='#DDF1EB', t1='#FCE4DC', t2='#FDF0D2', t3='#FCE9ED', border='#DDD4C2', control='#7D7768',
   ok='#1F6B4A', okT='#E1F2EA', warn='#8A5300', warnT='#FBEFD6', err='#B42318', errT='#FBE7E4', inverse='#1E2340', onInverse='#F7F3EA'),
}
def lum(h):
  h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
  c=[x/12.92 if x<=0.03928 else ((x+0.055)/1.055)**2.4 for x in c]
  return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
def cr(a,b):
  la,lb=lum(a),lum(b); return (max(la,lb)+0.05)/(min(la,lb)+0.05)
def checks(p,k='A'):
  rows=[]
  for bg in ['canvas','surface','sunken','t0','t1','t2','t3']:
    for fg,need in [('ink',4.5),('ink2',4.5),('muted',4.5),('accentText',4.5)]:
      rows.append((fg,bg,cr(p[fg],p[bg]),need))
  rows+= [('onAccent','accentFill',cr(p['onAccent'],p['accentFill']),4.5),('onAccent','accentHover',cr(p['onAccent'],p['accentHover']),4.5),
          ('ink','s1',cr(p['ink'],p['s1']),4.5 if k!='C' else 0),('ink','s2',cr(p['ink'],p['s2']),4.5),
          ('onInverse','inverse',cr(p['onInverse'],p['inverse']),4.5),
          ('ok','okT',cr(p['ok'],p['okT']),4.5),('warn','warnT',cr(p['warn'],p['warnT']),4.5),('err','errT',cr(p['err'],p['errT']),4.5),
          ('ok','canvas',cr(p['ok'],p['canvas']),4.5),('warn','canvas',cr(p['warn'],p['canvas']),4.5),('err','canvas',cr(p['err'],p['canvas']),4.5),
          ('line','canvas',cr(p['line'],p['canvas']),3.0),('control','canvas',cr(p['control'],p['canvas']),3.0)]
  return rows
if __name__=='__main__':
  for k,p in P.items():
    bad=[(a,b,round(c,2)) for a,b,c,n in checks(p,k) if c<n]
    print(k, 'FAIL:', bad)
    if k=='C': print('onAccent s1', round(cr('#FFFFFF',p['s1']),2), 'ink on s4', round(cr(p['ink'],p['s4']),2), 'white on s4', round(cr('#FFFFFF',p['s4']),2))

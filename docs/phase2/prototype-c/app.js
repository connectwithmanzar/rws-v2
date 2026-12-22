(function(){
'use strict';
var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
var COARSE = matchMedia('(hover: none) and (pointer: coarse)').matches;
function $(s,r){ return (r||document).querySelector(s); }
function $$(s,r){ return Array.prototype.slice.call((r||document).querySelectorAll(s)); }
function clamp(v,a,b){ return v<a?a:v>b?b:v; }
function seg(p,a,b){ return clamp((p-a)/(b-a),0,1); }

/* one shared rAF ticker that sleeps when idle */
var subs = new Set(), raf = 0, last = 0;
function sub(fn){ subs.add(fn); if(!raf){ last = performance.now(); raf = requestAnimationFrame(loop); } }
function loop(t){ var dt = Math.min(0.05,(t-last)/1000); last = t; subs.forEach(function(f){ if(f(dt,t)===false) subs.delete(f); }); raf = subs.size ? requestAnimationFrame(loop) : 0; }

/* spring presets (DESIGN-v2 motion tokens) */
var SPRING = { limb:{k:170,c:20}, hop:{k:260,c:13}, look:{k:420,c:38}, lean:{k:140,c:18} };
function S(x,p){ return {x:x,v:0,t:x,k:p.k,c:p.c}; }
function step(s,dt){ s.v += (-s.k*(s.x-s.t) - s.c*s.v)*dt; s.x += s.v*dt; return Math.abs(s.x-s.t)<0.05 && Math.abs(s.v)<0.05; }

/* ===== character guide ===== */
(function(){
  var C = $('[data-char]'); if(!C) return;
  var body = $('[data-body]',C), armL = $('[data-arm=l]',C), armR = $('[data-arm=r]',C), pupils = $$('[data-pupil]',C), mouth = $('[data-mouth]',C), shadow = $('[data-shadow]',C), eyes = $('.ch-eyes',C);
  var bubble = $('[data-bubble]'), form = $('[data-search]'), input = $('#q'), note = $('[data-searchnote]');
  var REST_L = 130, REST_R = 50;
  var aL = S(REST_L,SPRING.limb), aR = S(REST_R,SPRING.limb), hop = S(0,SPRING.hop), lean = S(0,SPRING.lean), px = S(0,SPRING.look), py = S(0,SPRING.look);
  var state = 'idle', waveUntil = 0, running = false, pointer = null, idleTimer = 0, backTimer = 0;
  var MOUTH = { idle:'M126 184 q14 12 28 0', wave:'M124 182 q16 16 32 0', point:'M128 186 q12 7 24 0', celebrate:'M122 180 q18 26 36 0 z' };
  var SAY = {
    idle:'Hi! Tell me what kind of work you want.',
    wave:'I point you to vetted roles. You apply on the original site.',
    point:'Start here: type a role or skill.',
    typing:'Looks good. Press Search when you are ready.',
    celebrate:'Nice! On the real site this opens your results.'
  };
  function say(key){ if(!bubble) return; var txt = SAY[key]; if(bubble.textContent === txt) return; bubble.textContent = txt; bubble.classList.remove('swap'); void bubble.offsetWidth; if(!RM) bubble.classList.add('swap'); }
  function shoulder(){ var r = C.getBoundingClientRect(), s = r.width/280; return {x:r.left + 74*s, y:r.top + 196*s, s:s, r:r}; }
  function searchCenter(){ var r = input.getBoundingClientRect(); return {x:r.left + Math.min(r.width,220)/2, y:r.top + r.height/2}; }
  function aimAt(pt){ var sh = shoulder(); var ang = Math.atan2(pt.y - sh.y, pt.x - sh.x)*180/Math.PI; if(ang < -90) ang += 360; return ang; }
  function look(pt){ var r = C.getBoundingClientRect(), s = r.width/280; var ex = r.left + 140*s, ey = r.top + 150*s; var dx = pt.x - ex, dy = pt.y - ey, d = Math.hypot(dx,dy) || 1; var m = Math.min(5.5, d/40); px.t = dx/d*m; py.t = dy/d*m; }
  function set(next){
    state = next; C.setAttribute('data-state', next);
    mouth.setAttribute('d', MOUTH[next] || MOUTH.idle); mouth.classList.toggle('open', next==='celebrate');
    if(next==='idle'){ aL.t = REST_L; aR.t = REST_R; lean.t = 0; }
    if(next==='wave'){ aL.t = REST_L; waveUntil = performance.now() + 1700; lean.t = 2; }
    if(next==='point'){ var c = searchCenter(); aL.t = aimAt(c); aR.t = REST_R; lean.t = -3; look(c); }
    if(next==='celebrate'){ aL.t = -140; aR.t = -40; lean.t = 0; hop.v = RM ? 0 : -520; }
    kick();
  }
  function render(){
    body.setAttribute('transform','translate(0 ' + hop.x.toFixed(2) + ') rotate(' + lean.x.toFixed(2) + ' 140 288)');
    armL.setAttribute('transform','rotate(' + aL.x.toFixed(2) + ' 74 196)');
    armR.setAttribute('transform','rotate(' + aR.x.toFixed(2) + ' 206 196)');
    pupils[0].setAttribute('cx',(118+px.x).toFixed(2)); pupils[0].setAttribute('cy',(150+py.x).toFixed(2));
    pupils[1].setAttribute('cx',(162+px.x).toFixed(2)); pupils[1].setAttribute('cy',(150+py.x).toFixed(2));
    shadow.setAttribute('rx', (70*(1 + hop.x/300)).toFixed(1));
  }
  function frame(dt,t){
    if(state==='wave' || t < waveUntil){ if(t < waveUntil) aR.t = -58 + 26*Math.sin(t/1000*11); else if(state==='wave'){ aR.t = REST_R; } }
    var settled = true;
    [aL,aR,hop,lean,px,py].forEach(function(s){ if(!step(s,dt)) settled = false; });
    if(hop.x > 0 && hop.t===0 && hop.v > 0){ hop.x = 0; hop.v *= -0.25; }
    render();
    if(settled && t >= waveUntil){ running = false; return false; }
  }
  function kick(){ if(RM){ [aL,aR,hop,lean,px,py].forEach(function(s){ s.x = s.t; s.v = 0; }); render(); return; } if(!running){ running = true; sub(frame); } }
  function scheduleIdlePoint(){ clearTimeout(idleTimer); idleTimer = setTimeout(function(){ if(document.activeElement !== input && state==='idle'){ set('point'); say('point'); clearTimeout(backTimer); backTimer = setTimeout(function(){ if(state==='point' && document.activeElement !== input){ set('idle'); say('idle'); } }, 4000); } }, 6000); }
  /* inputs */
  if(!COARSE) addEventListener('pointermove', function(e){ pointer = {x:e.clientX, y:e.clientY}; if(state!=='point'){ look(pointer); kick(); } }, {passive:true});
  input.addEventListener('focus', function(){ clearTimeout(backTimer); set('point'); say(input.value ? 'typing' : 'point'); });
  input.addEventListener('input', function(){ say(input.value ? 'typing' : 'point'); });
  input.addEventListener('blur', function(){ setTimeout(function(){ if(state==='point'){ set('idle'); say('idle'); scheduleIdlePoint(); } }, 150); });
  form.addEventListener('pointerenter', function(){ if(state==='idle' || state==='wave'){ waveUntil = 0; set('point'); say('point'); } });
  form.addEventListener('pointerleave', function(){ if(state==='point' && document.activeElement !== input){ set('idle'); say('idle'); } });
  C.addEventListener('pointerenter', function(){ if(state==='idle'){ set('wave'); say('wave'); setTimeout(function(){ if(state==='wave'){ set('idle'); } }, 1800); } });
  C.addEventListener('click', function(){ set('wave'); say('wave'); setTimeout(function(){ if(state==='wave') set('idle'); }, 1800); });
  form.addEventListener('submit', function(e){ e.preventDefault(); set('celebrate'); say('celebrate'); note.textContent = 'Prototype: search is not connected on this page.'; clearTimeout(backTimer); backTimer = setTimeout(function(){ set('idle'); say('idle'); }, 2200); });
  addEventListener('resize', function(){ if(state==='point') set('point'); });
  addEventListener('scroll', function(){ if(state==='point') { aL.t = aimAt(searchCenter()); kick(); } }, {passive:true});
  /* blink */
  if(!RM){ (function blink(){ setTimeout(function(){ if(state!=='celebrate'){ eyes.setAttribute('transform','translate(0 150) scale(1 .12) translate(0 -150)'); setTimeout(function(){ eyes.removeAttribute('transform'); }, 110); } blink(); }, 2800 + Math.random()*3200); })(); }
  render();
  setTimeout(function(){ set('wave'); setTimeout(function(){ if(state==='wave'){ set('idle'); scheduleIdlePoint(); } }, 1800); }, RM ? 0 : 600);
})();

/* ===== scroll-driven: day story + page thread ===== */
var day = $('.day'), track = $('[data-daytrack]');
var thread = $('[data-thread]'), threadPath = thread && $('path', thread), mainEl = $('#main');
var KF = [[0,7],[0.12,7.5],[0.37,8],[0.62,12.5],[0.87,15],[1,19]];
function hourAt(p){ for(var i=1;i<KF.length;i++){ if(p <= KF[i][0]){ var a = KF[i-1], b = KF[i]; return a[1] + (b[1]-a[1])*((p-a[0])/(b[0]-a[0])); } } return 19; }
var chaps = $$('.chap'), nodes = $$('[data-node]'), clock = $('[data-clock]'), rails = $$('.rail__fg');
function renderDay(p){
  var h = hourAt(p), hh = Math.floor(h), mm = Math.floor((h-hh)*4)*15;
  clock.textContent = (hh<10?'0':'') + hh + ':' + (mm<10?'0':'') + mm;
  var ci = p < .25 ? 0 : p < .5 ? 1 : p < .75 ? 2 : 3;
  chaps.forEach(function(c,i){ c.classList.toggle('on', i===ci); c.style.setProperty('--sub', seg(p, i*.25, i*.25+.2).toFixed(3)); });
  nodes.forEach(function(n,i){ n.classList.toggle('on', i<=ci); });
  rails.forEach(function(r){ r.style.setProperty('--draw', (1-p).toFixed(4)); });
}
if(day && !RM){ day.classList.add('scrub'); }
function buildThread(){
  if(!thread || innerWidth < 1400){ if(thread) thread.classList.remove('on'); return; }
  var wrap = $('.wrap'); var wr = wrap.getBoundingClientRect(); var x = Math.max(24, wr.left - 40);
  var mr = mainEl.getBoundingClientRect(), top = mr.top + scrollY;
  var ys = $$('main > section').map(function(s){ var h = s.querySelector('h1,h2'); var r = (h||s).getBoundingClientRect(); return r.top + scrollY - top + 12; });
  thread.setAttribute('width', 60); thread.style.height = mainEl.scrollHeight + 'px';
  var d = 'M' + x + ' ' + ys[0].toFixed(0);
  for(var i=1;i<ys.length;i++){ var y0 = ys[i-1], y1 = ys[i], dy = y1-y0; d += ' C' + (x+26) + ' ' + (y0+dy/3).toFixed(0) + ' ' + (x-26) + ' ' + (y0+2*dy/3).toFixed(0) + ' ' + x + ' ' + y1.toFixed(0); }
  threadPath.setAttribute('d', d); thread.setAttribute('viewBox', '0 0 ' + (x+60) + ' ' + mainEl.scrollHeight); thread.style.width = (x+60) + 'px'; thread.classList.add('on');
}
var q = false;
function onScroll(){ if(q) return; q = true; requestAnimationFrame(function(){ q = false;
  if(day && day.classList.contains('scrub')){ var r = track.getBoundingClientRect(); var tot = r.height - innerHeight; renderDay(clamp(-r.top/(tot>0?tot:1),0,1)); }
  if(thread && thread.classList.contains('on')){ var mr = mainEl.getBoundingClientRect(); var p = clamp((innerHeight*0.55 - mr.top)/mr.height, 0, 1); threadPath.style.strokeDashoffset = (RM ? 0 : 1-p).toFixed(4); }
}); }
addEventListener('scroll', onScroll, {passive:true});
addEventListener('resize', function(){ buildThread(); onScroll(); });
addEventListener('load', function(){ buildThread(); onScroll(); });
if(document.fonts) document.fonts.ready.then(function(){ buildThread(); onScroll(); });
buildThread(); onScroll();
if(!day.classList.contains('scrub')) chaps.forEach(function(c){ c.style.setProperty('--sub', 1); });

/* ===== AI conversational search (scripted) ===== */
(function(){
  var st = $('[data-chat]'); if(!st) return; var log = $('[data-chatlog]',st), form = $('[data-chatform]',st), input = $('#chatq');
  var pool = [
    {t:'Customer support specialist', c:'Northlight', m:'NL', type:'part-time', hrs:'evenings', pay:'$18–22/hr', k:'support', col:'--s1'},
    {t:'Chat support agent', c:'Harbor Desk', m:'HD', type:'part-time', hrs:'evenings', pay:'$16/hr', k:'support', col:'--s2'},
    {t:'Freelance copy editor', c:'Kite & Type', m:'KT', type:'freelance', hrs:'any hours', pay:'€30/hr', k:'writing', col:'--s2'},
    {t:'Blog writer', c:'Fieldnote', m:'FN', type:'freelance', hrs:'any hours', pay:'$0.12/word', k:'writing', col:'--s3'},
    {t:'Junior data annotator', c:'Orbit Data', m:'OD', type:'part-time', hrs:'mornings', pay:'₹35k/month', k:'data', col:'--s3'}
  ];
  function el(tag,cls,txt){ var e = document.createElement(tag); if(cls) e.className = cls; if(txt) e.textContent = txt; return e; }
  function add(n){ if(!RM) n.classList.add('msg-in'); log.appendChild(n); while(log.children.length > 4) log.removeChild(log.firstChild); }
  function ask(qs){
    if(!qs.trim()) return; var low = qs.toLowerCase();
    add(el('div','msg msg--me',qs));
    var type = /freelanc/.test(low) ? 'freelance' : /part.?time/.test(low) ? 'part-time' : null;
    var hrs = /evening/.test(low) ? 'evenings' : /morning/.test(low) ? 'mornings' : /any/.test(low) ? 'any hours' : null;
    var k = /support|customer/.test(low) ? 'support' : /writ|edit|copy/.test(low) ? 'writing' : /data|annot/.test(low) ? 'data' : null;
    var payReq = /pay/.test(low);
    var think = el('div','msg msg--bot','Reading your request…'); add(think);
    setTimeout(function(){
      think.remove();
      var m = el('div','msg msg--bot'); m.appendChild(el('span','','Here is what I understood:'));
      var pills = el('div','pills'); [type && ('Type: ' + type), hrs && ('Hours: ' + hrs), k && ('Field: ' + k), payReq && 'Pay must be stated'].filter(Boolean).forEach(function(p){ pills.appendChild(el('span','',p)); });
      if(!pills.children.length) pills.appendChild(el('span','','Any remote role')); m.appendChild(pills);
      var res = pool.filter(function(j){ return (!type || j.type===type) && (!k || j.k===k) && (!hrs || j.hrs===hrs || j.hrs==='any hours'); }).slice(0,3); if(!res.length) res = pool.slice(0,2);
      var list = el('div','res');
      res.forEach(function(j){ var c = el('div','jc'); var mk = el('span','jc__m',j.m); mk.style.setProperty('--m','var(' + j.col + ')'); var b = el('span'); b.appendChild(el('b','',j.t)); b.appendChild(el('small','',j.c + ' · ' + j.type + ' · ' + j.pay)); c.appendChild(mk); c.appendChild(b); c.appendChild(el('em','','Sample')); list.appendChild(c); });
      m.appendChild(list); m.appendChild(el('p','note','Scripted demo with sample roles. On the real site a person approves every listing first.'));
      add(m);
    }, RM ? 0 : 650);
  }
  form.addEventListener('submit', function(e){ e.preventDefault(); ask(input.value); input.value = ''; });
  $$('[data-sugg]',st).forEach(function(b){ b.addEventListener('click', function(){ ask(b.textContent); }); });
})();
})();
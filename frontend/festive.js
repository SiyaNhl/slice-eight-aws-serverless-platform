/* Continuous, behind-content snowfall; reduced motion and holiday toggle respected. */
(() => {
'use strict';
const body=document.body, btn=document.getElementById('xmas-toggle'), mBtn=document.getElementById('music-toggle'), audio=document.getElementById('xmas-audio'), cv=document.getElementById('snow'), ctx=cv&&cv.getContext('2d'), reduce=matchMedia('(prefers-reduced-motion: reduce)');
const get=k=>{try{return localStorage.getItem(k)}catch{return null}}, set=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
let on=get('s8-xmas');on=on===null?new Date().getMonth()===11:on==='on';
let raf=0, W=0,H=0, flakes=[], last=0;
function size(){if(!ctx)return; const d=Math.min(devicePixelRatio||1,1.5);W=innerWidth;H=innerHeight;cv.width=Math.round(W*d);cv.height=Math.round(H*d);ctx.setTransform(d,0,0,d,0,0);const n=W<600?55:125;flakes=Array.from({length:n},()=>({x:Math.random()*W,y:Math.random()*H,r:.7+Math.random()*2.4,v:17+Math.random()*46,p:Math.random()*6.283,o:.25+Math.random()*.6}));}
function tick(t){const dt=last?Math.min((t-last)/1000,.05):0;last=t;ctx.clearRect(0,0,W,H);for(const f of flakes){f.y+=f.v*dt;f.x+=Math.sin(t/1500+f.p)*12*dt;if(f.y>H+5){f.y=-5;f.x=Math.random()*W}if(f.x>W+5)f.x=-5;if(f.x<-5)f.x=W+5;ctx.fillStyle=`rgba(255,255,255,${f.o})`;ctx.beginPath();ctx.arc(f.x,f.y,f.r,0,Math.PI*2);ctx.fill()}raf=requestAnimationFrame(tick)}
function snow(){cancelAnimationFrame(raf);raf=0;last=0;if(!ctx)return;ctx.clearRect(0,0,W,H);if(on&&!reduce.matches&&!document.hidden){size();raf=requestAnimationFrame(tick)}}
function musicLabel(){if(mBtn&&audio){mBtn.setAttribute('aria-pressed',String(!audio.paused));mBtn.textContent=audio.paused?'♫ Music':'♫ Music on'}}
function apply(save){body.classList.toggle('xmas',on);if(btn){btn.setAttribute('aria-pressed',String(on));btn.textContent=on?'🎄 Holiday: on':'🎄 Holiday'}if(!on&&audio)audio.pause();musicLabel();snow();if(save)set('s8-xmas',on?'on':'off')}
if(btn)btn.onclick=()=>{on=!on;apply(true)};
if(mBtn&&audio){mBtn.onclick=()=>{if(audio.paused)audio.play().then(musicLabel).catch(()=>{mBtn.textContent='♫ Unavailable'});else audio.pause()};audio.addEventListener('play',musicLabel);audio.addEventListener('pause',musicLabel)}
addEventListener('resize',snow);document.addEventListener('visibilitychange',snow);reduce.addEventListener('change',snow);apply(false);
})();

const fs=require('fs'),{execFileSync}=require('child_process');const D='android/app/src/main/assets/app/';
const C={yesil:['tr','zumrut'],acik:['tr','modernist'],ar:['ar','nocturne']};
const src=fs.readFileSync(D+'app.html','utf8');
for(const n in C){const [lang,theme]=C[n];
 const pre=`<script>localStorage.clear();
 (function f(){var a=window.__zkApp;if(!a)return setTimeout(f,100);a.setState({lang:'${lang}',theme:'${theme}',tab:'ayar',view:'main'});setTimeout(function(){
  var s=[].filter.call(document.querySelectorAll('.card *'),function(e){return getComputedStyle(e).position==='sticky'})[0];if(!s){document.title='missing';return}
  var c=s.closest('.card'),p=c.parentElement;while(p&&!(p.scrollHeight>p.clientHeight+5&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;(p||document.scrollingElement).scrollTop+=c.getBoundingClientRect().top+230;
  setTimeout(function(){var a=s.getBoundingClientRect(),b=c.getBoundingClientRect();var d=document.createElement('div');d.style.cssText='position:fixed;bottom:0;left:0;z-index:99999;background:#fff;color:#000;font:12px monospace';d.textContent='sticky '+[a.left,a.right,a.top]+' card '+[b.left,b.right,b.top];document.body.appendChild(d)},300)},2500)})();</script>`;
 fs.writeFileSync(D+'p.html',src.replace(/<head>/i,m=>m+pre));
 execFileSync('google-chrome',['--headless=new','--no-sandbox','--hide-scrollbars','--window-size=540,1000','--force-device-scale-factor=1.5','--virtual-time-budget=9000','--screenshot=prev-'+n+'.png','http://localhost:8790/p.html'],{stdio:'inherit'});}

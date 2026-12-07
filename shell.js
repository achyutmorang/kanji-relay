'use strict';
function welcome(){
  app.innerHTML='<div class="home"><section class="art"><div class="tag">漢字の練習</div><h1>Kanji<br>Relay</h1></section><section class="intro"><div class="tag">Learn · Remember · Compete</div><h2>Welcome to Kanji Relay</h2><p>Build a daily review habit or challenge your classmates.</p><button id="google" class="cta">Continue with Google</button><button id="guest">Continue as guest</button><p>Guest progress stays in this browser. Check sync status on your dashboard.</p><p id="notice" role="alert"></p></section></div>';
  $('guest').onclick=()=>{sessionStorage.setItem('relayGuest','1');enter()};
  $('google').onclick=()=>account.login().catch(()=>$('notice').textContent='Sign-in did not finish. Allow pop-ups and try again.');
}
const sections=['Learn','Practice','Battle','Progress','Settings'];
let screen='Learn';
function enter(){
  study.refresh();stats=readStats();
  const user=account.user;
  document.querySelector('header').insertAdjacentHTML('beforeend','<div class="identity"><span>'+esc(user?.displayName||'Guest')+'</span><button id="exit">'+(user?'Sign out':'Sign in')+'</button></div>');
  if(user?.photoURL?.startsWith('https://lh3.googleusercontent.com/')){
    const img=new Image(32,32);img.src=user.photoURL;img.alt='';$('exit').parentElement.prepend(img);
  }
  $('exit').onclick=async()=>{sessionStorage.removeItem('relayGuest');await account.logout();location.href='./'};
  app.insertAdjacentHTML('beforebegin','<nav aria-label="Main">'+sections.map(n=>'<button id="nav'+n+'">'+n+'</button>').join('')+'</nav><small id="sync">'+esc(account.status)+'</small>');
  for(const name of sections)$('nav'+name).onclick=()=>navigate(name);
  const initial=location.hash.slice(1);
  navigate(sections.includes(initial)?initial:invite?'Battle':'Learn',true);
  window.onpopstate=()=>navigate(location.hash.slice(1),true);
}
function navigate(name,restore=false){
  if(!sections.includes(name))name='Learn';
  if(!restore&&name===screen&&$('setup'))return;
  if(busy){
    if(!confirm('Leave the multiplayer room?')){
      history.replaceState(null,'','#'+screen);return;
    }
    history.replaceState(null,'','./#'+name);location.reload();return;
  }
  clearTimeout(timer);clearTimeout(timeout);state=null;submitted=false;
  screen=name;
  if(!restore)history.pushState(null,'','#'+name);
  else history.replaceState(null,'','#'+name);
  for(const n of sections)$('nav'+n).setAttribute('aria-current',n===name?'page':'false');
  mode=name==='Battle'?(invite?'Join':'Host'):'Solo';
  if(name==='Progress')dashboard();
  else if(name==='Settings')study.settings();
  else home();
  window.scrollTo(0,0);
}
// Firebase snapshots may arrive while a learner is typing.
function dashboard(){
  if(screen!=='Progress')return;
  app.innerHTML='<section class="report" id="setup">'+progressHTML()+'</section>';
}

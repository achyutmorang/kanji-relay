'use strict';
function welcome(){
  app.innerHTML='<div class="home"><section class="art"><div class="tag">漢字の練習</div><h1>Kanji<br>Relay</h1></section><section class="intro"><div class="tag">Learn · Remember · Compete</div><h2>Welcome to Kanji Relay</h2><p>Build a daily review habit or challenge your classmates.</p><button id="google" class="cta">Continue with Google</button><button id="guest">Continue as guest</button><p>Guest progress stays in this browser. Check sync status on your dashboard.</p><p id="notice" role="alert"></p></section></div>';
  $('guest').onclick=()=>{sessionStorage.setItem('relayGuest','1');enter()};
  $('google').onclick=()=>account.login().catch(()=>$('notice').textContent='Sign-in did not finish. Allow pop-ups and try again.');
}
const sections=['Learn','Practice','Battle','Rankings','Progress','Settings'];
let screen='Learn';
function enter(){
  study.refresh();stats=readStats();
  const user=account.user;
  document.querySelector('header').insertAdjacentHTML('afterbegin','<button id="menuToggle" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="sidebar"><span aria-hidden="true">☰</span> <span id="menuLabel">Menu</span></button>');
  document.querySelector('header').insertAdjacentHTML('beforeend','<div class="identity"><span>'+esc(user?'Player':'Guest')+'</span><button id="exit">'+(user?'Sign out':'Sign in')+'</button></div>');
  $('exit').onclick=async()=>{sessionStorage.removeItem('relayGuest');await account.logout();location.href='./'};
  app.insertAdjacentHTML('beforebegin','<dialog id="sidebar" aria-labelledby="menuTitle"><div class="sidebar-body"><div class="bar"><h2 id="menuTitle">Kanji Relay</h2><button id="menuClose" type="button" autofocus aria-label="Close menu">×</button></div><nav aria-label="Main">'+sections.map(n=>'<button type="button" id="nav'+n+'">'+n+'</button>').join('')+'</nav></div></dialog><small id="sync">'+esc(account.status)+'</small>');
  const sidebar=$('sidebar'),toggle=$('menuToggle');
  toggle.onclick=()=>{
    sidebar.showModal();
    toggle.setAttribute('aria-expanded','true');
  };
  sidebar.onclose=()=>toggle.setAttribute('aria-expanded','false');
  sidebar.onclick=event=>{if(event.target===sidebar)sidebar.close()};
  $('menuClose').onclick=()=>sidebar.close();
  for(const name of sections)$('nav'+name).onclick=()=>{
    sidebar.close();
    navigate(name);
  };
  const initial=location.hash.slice(1);
  navigate(sections.includes(initial)?initial:invite?'Battle':'Learn',true);
  players.init();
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
  $('menuLabel').textContent=name;
  $('menuToggle').setAttribute('aria-label','Open menu · '+name);
  if(!restore)history.pushState(null,'','#'+name);
  else history.replaceState(null,'','#'+name);
  for(const n of sections)$('nav'+n).setAttribute('aria-current',n===name?'page':'false');
  mode=name==='Battle'?(invite?'Join':'Host'):'Solo';
  if(name==='Progress')dashboard();
  else if(name==='Settings'){study.settings();players.editor()}
  else if(name==='Rankings')players.rankings();
  else home();
  window.scrollTo(0,0);
}
// Firebase snapshots may arrive while a learner is typing.
function dashboard(){
  if(screen!=='Progress')return;
  app.innerHTML='<section class="report" id="setup">'+progressHTML()+'</section>';
}

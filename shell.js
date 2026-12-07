'use strict';
function welcome(){
  $('stats').hidden=true;
  app.innerHTML='<div class="home"><section class="art"><div class="tag">漢字の練習</div><h1>Kanji<br>Relay</h1></section><section class="intro"><div class="tag">Learn · Remember · Compete</div><h2>Welcome to Kanji Relay</h2><p>Build a daily review habit or challenge your classmates.</p><button id="google" class="cta">Continue with Google</button><button id="guest">Continue as guest</button><p>Guest progress stays in this browser. Check sync status on your dashboard.</p><p id="notice" role="alert"></p></section></div>';
  $('guest').onclick=()=>{sessionStorage.setItem('relayGuest','1');enter()};
  $('google').onclick=()=>account.login().catch(()=>$('notice').textContent='Sign-in did not finish. Allow pop-ups and try again.');
}
function enter(){
  $('stats').hidden=false;
  study.refresh();stats=readStats();
  if(invite){mode='Join';home()}else dashboard();
}
function dashboard(){
  const user=account.user;
  const progress=study.dashboard();
  app.innerHTML='<div class="home"><section class="art"><div class="tag">漢字の練習</div><h1>Kanji<br>Relay</h1></section><section><div class="bar"><h2>'+esc(user?.displayName||'Guest')+'</h2><button id="exit">'+(user?'Sign out':'Sign in')+'</button></div><small id="sync">'+esc(account.status)+'</small><nav>'+['Learn','Practice','Battle','Progress','Settings'].map(n=>'<button id="nav'+n+'">'+n+'</button>').join('')+'</nav>'+progress+'</section></div>';
  if(user?.photoURL?.startsWith('https://lh3.googleusercontent.com/')){
    const img=new Image(42,42);img.src=user.photoURL;img.alt='';img.style.borderRadius='50%';$('exit').parentElement.prepend(img);
  }
  $('exit').onclick=async()=>{sessionStorage.removeItem('relayGuest');await account.logout();location.href='./'};
  $('navProgress').onclick=()=>$('stats').click();
  for(const [name,target] of Object.entries({Learn:'path',Practice:'level',Battle:'nickname',Settings:'limit'})){
    $('nav'+name).onclick=()=>{mode=name==='Battle'?'Host':'Solo';home();$(target).focus();$(target).scrollIntoView({block:'center'})};
  }
}

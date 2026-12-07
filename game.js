'use strict';
const $ = id => document.getElementById(id);
const app = $('app');
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const shuffle = items => {
  const a = items.slice();
  for (let i=a.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
};
const invite = new URLSearchParams(location.search).get('room') || '';
let mode = invite ? 'Join' : 'Solo', chapters, selected, pool, peer, uplink, state, timer, timeout;
let myId='host', host=true, turn=0, submitted=false, busy=false;
const connections=new Map();
const names={'7':'Nature’s Symbols','8':'A World of Opposites','9':'Life in Motion','extra':'Hidden Vocabulary'};
const button=(text,action,cls='')=>'<button class="'+cls+'" data-act="'+action+'">'+text+'</button>';
const line=(left,right)=>'<div class="bar line"><span>'+left+'</span><strong>'+right+'</strong></div>';
const readStats=()=>{try{return JSON.parse(localStorage.getItem('relayStats'))||{}}catch{return {}}};
let stats=readStats();
function record(card,correct){
  const item=stats[card.word] ||= {tries:0,hits:0};
  item.tries++;
  if(correct)item.hits++;
  item.missed=!correct;
  try{localStorage.setItem('relayStats',JSON.stringify(stats))}catch{}
}
function ruby(card){
  const readings=card.readings.filter(r=>r.kind.startsWith('Kana')).map(r=>r.value);
  if(!readings.length)return esc(card.word);
  if(card.word==='大人')return '<ruby>大人<rt>おとな</rt></ruby>';
  return [...card.word].map(ch=>/\p{Script=Han}/u.test(ch)?'<ruby>'+esc(ch)+'<rt>'+esc(readings.shift()||'')+'</rt></ruby>':esc(ch)).join('');
}
function reading(card){
  const parts=card.readings.filter(r=>r.kind.startsWith('Kana')).map(r=>r.value);
  if(!parts.length)return '';
  if(card.word==='大人')return 'おとな';
  return [...card.word].map(ch=>/\p{Script=Han}/u.test(ch)?parts.shift():ch).join('');
}
function home(){
  const joining=mode==='Join';
  const list=chapters.map((ch,i)=>'<button class="chap" data-act="ch'+i+'" aria-pressed="'+selected.has(i)+'"><span lang="ja">'+esc(ch.cards[0].word)+'</span><strong>'+esc(names[ch.id]||ch.title)+'<small>'+esc(ch.id==='extra'?'Bonus':'Chapter '+ch.id)+' · '+ch.cards.length+' cards</small></strong><i>'+(selected.has(i)?'✓':'○')+'</i></button>').join('');
  app.innerHTML='<div class="home"><section class="art"><div class="tag">漢字の練習</div><h1>Kanji<br>Relay</h1><p>Practice solo or race your friends.</p></section><section><h2>Play a round</h2><div class="tabs row">'+['Solo','Host','Join'].map(m=>button(m,m,m===mode?'selected':'')).join('')+'</div>'+
    (mode==='Solo'?'':'<label for="nickname">Nickname</label><input id="nickname" maxlength="18" placeholder="Your name" autocomplete="nickname">')+
    (joining?'<label for="room">Room code</label><input id="room" maxlength="6" inputmode="numeric" value="'+esc(invite)+'">':
    '<label>Choose chapters</label>'+list+'<div class="row"><div><label for="quiz">Challenge</label><select id="quiz"><option>Mixed</option><option>Meaning</option><option>Reading</option><option>Reverse</option></select></div><div><label for="length">Questions</label><select id="length"><option>10</option><option>20</option><option>30</option></select></div></div>')+
    button(joining?'Join room':mode==='Host'?'Create room':'Start solo round','start','cta')+'<div role="alert" class="alert" id="error"></div></section></div>';
}
function questions(cards,count,quiz){
  const available=quiz==='Reading'?cards.filter(reading):cards;
  return shuffle(available).slice(0,count).map(card=>{
    const kind=quiz==='Mixed'?shuffle(reading(card)?['Reading','Meaning','Reverse']:['Meaning','Reverse'])[0]:quiz;
    const answer=c=>kind==='Meaning'?c.meaning:kind==='Reading'?reading(c):c.word;
    const choices=[...new Set(shuffle(cards).map(answer).filter(v=>v&&v!==answer(card)))].slice(0,3);
    return {card,kind,options:shuffle([...choices,answer(card)]),answer:answer(card)};
  });
}
function fail(message){
  clearTimeout(timer);clearTimeout(timeout);
  app.innerHTML='<div class="panel"><h2>'+esc(message)+'</h2><a href="./">Back to lobby</a></div>';
}
function player(name){return {name,score:0,ready:false,choice:null,misses:[]}}
function broadcast(){
  for(const c of connections.values())if(c.open)c.send({state});
  draw();
}
function start(){
  if(busy)return;
  const nickname=$('nickname')?.value.trim()||'';
  const code=$('room')?.value.trim();
  if(mode!=='Solo'&&!nickname)return $('error').textContent='Enter a nickname.';
  if(mode==='Join'&&!/^\d{6}$/.test(code))return $('error').textContent='Enter the six-digit room code.';
  host=mode!=='Join';
  if(host){
    pool=chapters.filter((_,i)=>selected.has(i)).flatMap(ch=>ch.cards);
    if(pool.length<4)return $('error').textContent='Pick at least one chapter.';
    state={phase:'lobby',players:{host:player(nickname||'You')},index:0,quiz:$('quiz').value,count:Number($('length').value),titles:chapters.filter((_,i)=>selected.has(i)).map(ch=>names[ch.id]||ch.title),game:0};
    if(mode==='Solo')return begin();
    state.code=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);
  }
  busy=true;
  app.innerHTML='<div class="panel">Connecting to the room…</div>';
  const prefix='kanji-relay-achyut-v1-';
  timeout=setTimeout(()=>fail('Room unavailable. Check the code or try a different network.'),18000);
  peer=new Peer(host?prefix+state.code:undefined);
  peer.on('error',err=>{
    if(err.type==='peer-unavailable'||!peer.open)fail('Room unavailable. Try hosting again or check the code.');
  });
  peer.on('open',id=>{
    if(host){clearTimeout(timeout);draw();return}
    myId=id;
    uplink=peer.connect(prefix+code,{reliable:true});
    uplink.on('open',()=>uplink.send({type:'hello',name:nickname}));
    uplink.on('data',msg=>{
      if(msg?.error)return fail(msg.error);
      if(!msg?.state)return;
      clearTimeout(timeout);
      const before=state;
      state=msg.state;
      if(state.phase==='question'&&(before?.game!==state.game||before?.index!==state.index||before?.phase!=='question'))submitted=false;
      if(state.phase==='answer'&&before?.phase!=='answer')record(state.q.card,state.players[myId].choice===state.q.answer);
      draw();
    });
    uplink.on('close',()=>fail('The host closed the room.'));
  });
  if(host)peer.on('connection',c=>{
    const id=c.peer;
    if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||Object.hasOwn(state.players,id)){c.close();return}
    c.on('data',msg=>{
      if(!msg)return;
      if(msg.type==='hello'&&!connections.has(id)){
        const name=String(msg.name||'').trim().slice(0,18);
        if(!name||state.phase!=='lobby'||connections.size>=11||Object.values(state.players).some(p=>p.name===name)){
          c.send({error:'Room locked, full, or nickname taken.'});return;
        }
        connections.set(id,c);
        state.players[id]=player(name);
        broadcast();
      }else if(connections.get(id)===c)handle(id,msg);
    });
    c.on('close',()=>{
      if(connections.get(id)!==c)return;
      connections.delete(id);delete state.players[id];
      if(state.phase==='question'&&everyoneAnswered())reveal();else broadcast();
    });
  });
}
let queue=[];
function begin(review){
  queue=questions(review||pool,state.count,review?'Meaning':state.quiz);
  if(review)queue=queue.map(q=>({...q,options:shuffle([q.answer,...shuffle([...new Set(pool.map(c=>c.meaning).filter(v=>v!==q.answer))]).slice(0,3)])}));
  if(!queue.length)return fail('This chapter has no matching questions.');
  state.game++;state.total=queue.length;state.index=0;
  for(const p of Object.values(state.players))Object.assign(p,player(p.name));
  ask();
}
function ask(){
  state.phase='question';state.q=queue[state.index];submitted=false;
  for(const p of Object.values(state.players))p.choice=null;
  state.until=Date.now()+20000;
  if(mode!=='Solo')timer=setTimeout(reveal,20000);
  broadcast();
}
const everyoneAnswered=()=>Object.values(state.players).every(p=>p.choice!==null);
function handle(id,msg){
  const p=state.players[id];
  if(!p)return;
  if(msg.type==='ready'&&state.phase==='lobby'){p.ready=!p.ready;broadcast();return}
  if(msg.type!=='pick'||state.phase!=='question'||msg.game!==state.game||msg.index!==state.index||p.choice!==null||!state.q.options.includes(msg.value))return;
  p.choice=msg.value;
  if(everyoneAnswered())reveal();else broadcast();
}
function reveal(){
  if(state.phase!=='question')return;
  clearTimeout(timer);
  state.phase='answer';
  for(const p of Object.values(state.players)){
    if(p.choice===state.q.answer)p.score+=100;
    else p.misses.push(state.q.card);
  }
  record(state.q.card,state.players.host.choice===state.q.answer);
  broadcast();
}
function draw(){
  const people=Object.values(state.players).sort((a,b)=>b.score-a.score);
  const mine=state.players[myId];
  if(!mine)return fail('Room closed.');
  const lobby=state.phase==='lobby';
  const scores=people.map(p=>line(esc(p.name)+(p===mine?' (you)':''),lobby?(p.ready?'Ready':'Waiting'):p.score+' pts')).join('');
  let html='';
  if(lobby){
    const url=new URL('./',location.href);url.searchParams.set('room',state.code);
    const qr=qrcode(0,'M');qr.addData(url.href);qr.make();
    html='<div class="tag">Room code</div><div class="code">'+state.code+'</div>'+qr.createImgTag(4,4)+'<p>'+esc(state.titles.join(' · '))+'</p><p>'+state.quiz+' · '+state.count+' questions · 20s each</p>'+scores+button(mine.ready?'Cancel ready':'Lock in','ready','cta');
    if(host)html+=people.length>1&&people.every(p=>p.ready)?button('Start match','begin','cta'):'<p>Waiting for at least two players to lock in.</p>';
  }else if(state.phase==='end'){
    const winners=people.filter(p=>p.score===people[0].score);
    html='<div class="tag">Final score</div><h2>'+esc(mode==='Solo'?mine.score/100+' / '+state.total+' correct':winners.map(p=>p.name).join(' & ')+(winners.length>1?' tied!':' wins!'))+'</h2>'+scores;
    if(mine.misses.length)html+='<h3>Words to revisit</h3>'+mine.misses.map(c=>line(ruby(c),esc(c.meaning))).join('');
    if(host)html+=button(mode==='Solo'?'Play again':'Rematch lobby','again','cta');
    if(mode==='Solo'&&mine.misses.length)html+=button('Retry missed words','retry','cta');
    if(!host)html+='<p>Waiting for the host to start a rematch.</p>';
  }else{
    const q=state.q,shown=state.phase==='answer';
    html='<div class="bar"><strong>Round '+(state.index+1)+' / '+state.total+'</strong><span>'+mine.score+' pts</span></div><progress max="'+state.total+'" value="'+(state.index+1)+'"></progress>';
    if(!shown&&mode!=='Solo')html+='<div id="clock"></div>';
    html+='<div class="tag">'+(shown?(mine.choice===q.answer?'Correct · +100':'Answer'):q.kind==='Reverse'?'Choose the kanji':q.kind==='Reading'?'Choose the reading':'Choose the meaning')+'</div>';
    html+=shown||q.kind!=='Reverse'?'<div class="word" lang="ja">'+(shown?ruby(q.card):esc(q.card.word))+'</div>':'<h2>'+esc(q.card.meaning)+'</h2>';
    if(shown)html+='<p>'+esc(q.card.meaning)+'</p>'+q.card.readings.filter(r=>!r.kind.startsWith('Kana')).map(r=>'<p>'+esc(r.kind.replace(/ \d+$/,''))+'　'+esc(r.value)+'</p>').join('');
    html+='<div class="choices">'+q.options.map((v,i)=>'<button data-act="pick'+i+'" '+(shown||submitted||mine.choice!==null?'disabled':'')+' class="'+(shown&&v===q.answer?'correct':v===mine.choice?(shown?'wrong':'picked'):'')+'">'+esc(v)+'</button>').join('')+'</div>';
    if(shown){
      if(mode!=='Solo')html+=scores;
      html+=host?button(state.index+1===state.total?'See results':'Next question','next','cta'):'<p>Waiting for the host…</p>';
    }else if(mode!=='Solo')html+='<p>'+people.filter(p=>p.choice!==null).length+' / '+people.length+' locked in</p>';
  }
  app.innerHTML='<section class="panel">'+html+'</section>';
}
setInterval(()=>{if($('clock'))$('clock').textContent=Math.max(0,Math.ceil((state.until-Date.now())/1000))+'s left'},250);
app.onclick=e=>{
  const action=e.target.closest('button')?.dataset.act;
  if(!action)return;
  if(['Solo','Host','Join'].includes(action)){mode=action;home();return}
  if(action.startsWith('ch')){
    const idx=Number(action.slice(2));
    if(selected.has(idx))selected.delete(idx);else selected.add(idx);
    const b=e.target.closest('button');b.setAttribute('aria-pressed',selected.has(idx));b.querySelector('i').textContent=selected.has(idx)?'✓':'○';return;
  }
  if(action==='start')return start();
  if(action==='ready'||action.startsWith('pick')){
    const msg={type:'ready'};
    if(action!=='ready'){
      if(submitted||state.phase!=='question')return;
      submitted=true;
      Object.assign(msg,{type:'pick',game:state.game,index:state.index,value:state.q.options[Number(action.slice(4))]});
    }
    if(host)handle('host',msg);else{uplink.send(msg);draw()}
    return;
  }
  if(!host)return;
  if(action==='begin'&&state.phase==='lobby'&&connections.size&&Object.values(state.players).every(p=>p.ready))begin();
  if(action==='next'&&state.phase==='answer'){
    if(++state.index<state.total)ask();else{state.phase='end';broadcast()}
  }
  if(action==='again'&&state.phase==='end'){
    if(mode==='Solo')begin();else{state.phase='lobby';broadcast()}
  }
  if(action==='retry'&&state.phase==='end')begin(state.players.host.misses);
};
$('stats').onclick=()=>{
  const list=Object.values(stats);
  const hits=list.reduce((a,v)=>a+v.hits,0),attempts=list.reduce((a,v)=>a+v.tries,0);
  $('details').innerHTML='<h2>My progress</h2>'+line('Cards practiced',list.length)+line('Correct answers',hits+' / '+attempts)+'<p>Saved on this device</p>'+Object.entries(stats).filter(([,v])=>v.missed).map(([word,v])=>line(esc(word),v.hits+' / '+v.tries)).join('');
  document.querySelector('dialog').showModal();
};
$('close').onclick=()=>document.querySelector('dialog').close();
fetch('chapters.json').then(r=>r.json()).then(data=>{
  chapters=data;selected=new Set(data.map((_,i)=>i));home();
}).catch(()=>fail('Could not load vocabulary. Refresh to retry.'));

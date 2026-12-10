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
const readStats=()=>{try{return JSON.parse(localStorage.getItem(account.key('relayStats')))||{}}catch{return {}}};
let stats={};
function record(card,correct){
  const item=stats[card.word] ||= {tries:0,hits:0};
  item.tries++;
  if(correct)item.hits++;
  item.missed=!correct;
  try{localStorage.setItem(account.key('relayStats'),JSON.stringify(stats))}catch{}
}
// Solo practice history is independent of FSRS and multiplayer scores.
let practiceOptions={level:'Intermediate',quiz:'Mixed',length:'10',order:'shuffle'};
function practiceHistory(){
  try{return JSON.parse(localStorage.getItem(account.key('relayPractice')))||{}}catch{return {}}
}
function savePractice(card,correct){
  const history=practiceHistory();
  const item=history[card.word] ||= {pinned:false,recover:0};
  if(correct===undefined)item.pinned=!item.pinned;
  else if(correct)item.recover=Math.max(0,item.recover-1);
  else item.recover=2;
  try{localStorage.setItem(account.key('relayPractice'),JSON.stringify(history))}catch{}
}
function isDifficult(item){return Boolean(item?.pinned||item?.recover)}
function orderPractice(cards){
  const shuffled=shuffle(cards);
  if(mode!=='Solo'||state.order==='shuffle')return shuffled;
  const history=practiceHistory();
  return shuffled.sort((a,b)=>Number(isDifficult(history[b.word]))-Number(isDifficult(history[a.word])));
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
function normalize(value){
  return wanakana.toHiragana(value.normalize('NFKC').trim().toLowerCase().replaceAll('’',"'"));
}
function accepted(card){
  const full=reading(card);
  if(full)return [normalize(full)];
  const values=card.readings.flatMap(r=>r.value.split('、')).filter(v=>v!=='None listed');
  return [...new Set(values.flatMap(v=>{
    const [root,end]=v.replaceAll('-','').replaceAll('）','').split('（');
    if(!end)return [root];
    return [root,/^[ァ-ン]/.test(end)?end:root+end];
  }).map(normalize).filter(Boolean))];
}
const answerModes={Beginner:'Multiple choice',Intermediate:'Type the reading',Expert:'Type in 10 seconds'};
const battleTimes=[10,20,30];
const traceTimes=[30,60];
const fastestBonus=25;
const seconds=()=>state.roundSeconds??(state.level==='Expert'?10:20);
const modeLabel=()=>mode!=='Solo'&&state.level==='Expert'?'Type without hints':answerModes[state.level];
const typing=()=>state.level!=='Beginner';
const timed=()=>mode!=='Solo'||state.level==='Expert';
function updateChapterSummary(){
  const total=chapters.reduce((n,ch,i)=>n+(selected.has(i)?ch.cards.length:0),0);
  if($('maxCards'))$('maxCards').textContent='Max ('+total+')';
  if($('chapterCount')){
    const namesText=selected.size===chapters.length?'All chapters':selected.size+' selected';
    $('chapterCount').textContent=namesText+' · '+total+' '+(total===1?'card':'cards');
  }
}
function home(){
  const joining=mode==='Join';
  const list=chapters.map((ch,i)=>'<button class="chap" data-act="ch'+i+'" aria-pressed="'+selected.has(i)+'"><span lang="ja">'+esc(ch.cards[0].word)+'</span><strong>'+esc(names[ch.id]||ch.title)+'<small>'+esc(ch.id==='extra'?'Bonus':'Chapter '+ch.id)+' · '+ch.cards.length+' cards</small></strong><i>'+(selected.has(i)?'✓':'○')+'</i></button>').join('');
  const learn=screen==='Learn',battle=screen==='Battle';
  const tabs=battle?'<div class="tabs row">'+['Host','Join'].map(m=>button(m,m,m===mode?'selected':'')).join('')+'</div>':'';
  const nickname=$('nickname')?.value||players.name;
  const identity=battle?'<label for="nickname">Nickname</label><input id="nickname" maxlength="18" value="'+esc(nickname)+'" placeholder="Your name" autocomplete="nickname">':'';
  const battleMode=battle&&!joining?'<label for="battleMode">Battle mode</label><select id="battleMode"><option value="quiz">Kanji quiz</option><option value="trace">Kanji Sketch · Guided Trace</option><option value="baba">Baba Nuki</option></select>':'';
  const babaOptions=battle&&!joining?'<div id="babaOptions" hidden><p>Study the chosen words together, then match Japanese cards with their English meanings. Avoid holding the Hell Card at the end.</p><details><summary>Choose words · <span id="babaCount"></span></summary><div class="baba-picker-actions"><button type="button" id="babaAll">Select all</button><button type="button" id="babaNone">Clear selection</button></div><div id="babaWords"></div></details></div>':'';
  const battleTimer=battle&&!joining?'<label for="roundSeconds">Time per question</label><select id="roundSeconds">'+
    battleTimes.map(n=>'<option value="'+n+'"'+(n===20?' selected':'')+'>'+n+' seconds</option>').join('')+
    '</select><small>First correct answer earns a '+fastestBonus+'-point Fastest Finger bonus.</small>':'';
  const quiz='<label for="level">Answer mode</label><select id="level"><option value="Intermediate">Type the reading</option><option value="Beginner">Multiple choice</option><option value="Expert">'+(battle?'Type without hints':'Type in 10 seconds')+'</option></select><small id="rules"></small><div class="row"><div><label for="quiz">Challenge</label><select id="quiz"><option>Mixed</option><option>Meaning</option><option>Reading</option><option>Reverse</option></select></div><div><label for="length">Questions</label><select id="length"><option>10</option><option>20</option><option>30</option><option id="maxCards" value="max">Max</option></select></div></div>';
  const order=screen==='Practice'?'<label for="order">Deck order</label><select id="order"><option value="shuffle">Shuffle all cards</option><option value="difficult">Difficult cards first</option></select><small>Missed cards stay difficult until you answer them correctly twice. You can also mark cards yourself.</small>':'';
  const action=button(joining?'Join room':battle?'Create room':'Preview practice cards','start','cta');
  const descriptions={Learn:'Review due cards and learn new words.',Practice:'Quiz yourself without changing your review schedule.',Battle:'Host a match or join your classmates.'};
  app.innerHTML='<section id="setup"><div class="banner"><h2>'+screen+'</h2><p>'+descriptions[screen]+'</p></div>'+tabs+'<div class="workspace">'+
    '<section class="options">'+
    (joining?'':'<details id="chapterPicker"><summary><span>Chapters</span><small id="chapterCount"></small></summary><div class="chapter-list">'+list+'</div></details>')+
    identity+(joining?'<label for="room">Room code</label><input id="room" maxlength="6" inputmode="numeric" value="'+esc(invite)+'">':'')+
    (learn?study.controls():(joining?'':battleMode+'<div id="quizOptions">'+quiz+order+battleTimer+'</div>'+
      (battle?'<div id="traceOptions" hidden><p>Take turns tracing one kanji while your friends guess its reading in kana or romaji.</p><label for="traceSeconds">Time per turn</label><select id="traceSeconds"><option value="30">30 seconds</option><option value="60" selected>60 seconds</option></select><label for="traceLength">Turns</label><select id="traceLength"><option>6</option><option>12</option><option value="max">All available kanji</option></select></div>':'')+babaOptions)+action)+'<div role="alert" class="alert" id="error"></div></section></div></section>';
  updateChapterSummary();
  if($('battleMode'))$('battleMode').onchange=()=>{
    const variant=$('battleMode').value;
    $('quizOptions').hidden=variant!=='quiz';
    $('traceOptions').hidden=variant!=='trace';
    $('babaOptions').hidden=variant!=='baba';
    if(variant==='baba')baba.updatePicker();
  };
  if(learn){study.bind();return}
  if(!joining){
    const update=()=>{
      const level=$('level').value;
      $('quiz').disabled=level!=='Beginner';
      if(level!=='Beginner')$('quiz').value='Reading';
      else if(!practiceOptions.quiz||mode!=='Solo')$('quiz').value='Mixed';
      $('rules').textContent=({Intermediate:mode==='Solo'?'Type a reading · 200 pts · no options':'Type a reading · 200 pts · options cost half',Beginner:'Four choices · 100 pts',Expert:battle?'Type a reading · 300 pts · no hints':'Type a reading · 300 pts · 10 seconds · no hints'})[level];
    };
    if(mode==='Solo'){
      for(const field of ['level','quiz','length','order'])$(field).value=practiceOptions[field];
    }
    $('level').onchange=update;
    update();
  }
}
function questions(cards,count,quiz){
  if(typing()||quiz==='Reading')return orderPractice(cards).filter(c=>accepted(c).length).slice(0,count).map(card=>{
    const valid=accepted(card),answer=valid[0];
    const distractors=[...new Set(pool.map(c=>accepted(c)[0]).filter(v=>v&&!valid.includes(v)))];
    return {card,kind:'Reading',answer,options:shuffle([answer,...shuffle(distractors).slice(0,3)])};
  });
  return orderPractice(cards).slice(0,count).map(card=>{
    const kind=quiz==='Mixed'?shuffle(reading(card)?['Reading','Meaning','Reverse']:['Meaning','Reverse'])[0]:quiz;
    const answer=c=>kind==='Meaning'?c.meaning:kind==='Reading'?reading(c):c.word;
    const choices=[...new Set(shuffle(pool).map(answer).filter(v=>v&&v!==answer(card)))].slice(0,3);
    return {card,kind,options:shuffle([...choices,answer(card)]),answer:answer(card)};
  });
}
function fail(message){
  clearTimeout(timer);clearTimeout(timeout);
  app.innerHTML='<div class="panel"><h2>'+esc(message)+'</h2><a href="./">Back to lobby</a></div>';
}
function player(name){return {name,score:0,streak:0,bestStreak:0,ready:false,choice:null,misses:[]}}
function broadcast(){
  for(const c of connections.values()){
    if(!c.open)continue;
    const view=state.variant==='baba'?baba.viewFor(c.peer):state.variant==='trace'?trace.viewFor(c.peer):state;
    c.send({state:view});
  }
  draw();
}
async function start(){
  if(busy)return;
  const nickname=$('nickname')?.value.trim()||'';
  const code=$('room')?.value.trim();
  if(mode!=='Solo'&&!nickname)return $('error').textContent='Enter a nickname.';
  if(mode==='Join'&&!/^\d{6}$/.test(code))return $('error').textContent='Enter the six-digit room code.';
  host=mode!=='Join';
  if(host){
    pool=chapters.filter((_,i)=>selected.has(i)).flatMap(ch=>ch.cards);
    if(pool.length<($('battleMode')?.value==='baba'||mode==='Solo'?1:4))return $('error').textContent='Pick at least one chapter.';
    state={phase:'lobby',level:$('level').value,players:{host:player(nickname||'You')},index:0,quiz:$('quiz').value,count:$('length').value==='max'?pool.length:Number($('length').value),titles:chapters.filter((_,i)=>selected.has(i)).map(ch=>names[ch.id]||ch.title),game:0};
    if($('battleMode')?.value==='baba'){
      pool=baba.deck();
      if(!pool.length)return $('error').textContent='Select at least one word to play.';
      state.variant='baba';
      state.count=pool.length;
    }else if($('battleMode')?.value==='trace'){
      const duration=Number($('traceSeconds').value), count=$('traceLength').value;
      busy=true;
      try{await trace.load()}catch{
        if($('error'))$('error').textContent='Stroke guides could not load. Try again.';
        busy=false;return;
      }
      busy=false;
      const available=trace.eligible(pool).length;
      if(!available)return $('error').textContent='Pick a chapter with single-kanji cards.';
      state.variant='trace';
      state.roundSeconds=traceTimes.includes(duration)?duration:60;
      state.count=Math.min(available,count==='max'?available:Number(count));
    }else if(mode!=='Solo'){
      const duration=Number($('roundSeconds').value);
      state.roundSeconds=battleTimes.includes(duration)?duration:20;
    }
    if(mode==='Solo'){
      for(const field of ['level','quiz','length','order'])practiceOptions[field]=$(field).value;
      state.order=practiceOptions.order;
      return begin();
    }
    state.code=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);
  }
  busy=true;
  if(!host)trace.load().catch(()=>{});
  app.innerHTML='<div class="panel">Connecting to the room…</div>';
  const prefix='kanji-relay-achyut-v7-';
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
      }else if(connections.get(id)===c){
        if(state.variant==='baba'&&msg.type!=='ready')baba.handle(id,msg);
        else if(state.variant==='trace'&&msg.type!=='ready')trace.handle(id,msg);
        else handle(id,msg);
      }
    });
    c.on('close',()=>{
      if(connections.get(id)!==c)return;
      connections.delete(id);delete state.players[id];
      if(state.variant==='baba')return baba.disconnect(id);
      if(state.variant==='trace')return trace.disconnect(id);
      if(state.phase==='question'&&everyoneAnswered())reveal();else broadcast();
    });
  });
}
let queue=[];
let submissionOrder=0;
function begin(review){
  if(state.variant==='baba')return baba.begin();
  if(state.variant==='trace')return trace.begin();
  queue=questions(review||pool,state.count,state.quiz);
  if(!queue.length)return fail('This chapter has no matching questions.');
  state.game++;state.total=queue.length;state.index=0;
  for(const p of Object.values(state.players))Object.assign(p,player(p.name));
  if(mode==='Solo'){
    state.phase='practiceStudy';
    return drawPracticeStudy();
  }
  ask();
}
function drawPracticeStudy(){
  const roundCards=new Set(queue.map(q=>q.card));
  const preview=pool.filter(card=>roundCards.has(card));
  app.innerHTML='<section class="panel" id="practiceStudy"><h2>Study before practice</h2>'+
    '<p>Tap to flip · Swipe left for the next card</p>'+
    studyFeed.markup()+
    '<footer class="practice-study-actions" data-study-finish hidden>'+button('Rebuild deck','rebuild')+
    button('Start practice','startPractice','cta')+'</footer></section>';
  studyFeed.bind($('practiceStudy'),preview);
}
function ask(){
  submissionOrder=0;
  state.phase='question';state.q=queue[state.index];submitted=false;
  for(const p of Object.values(state.players))Object.assign(p,{choice:null,entered:'',hint:false,bonus:0,gain:0,steal:false,fastest:false,submissionOrder:0});
  state.until=Date.now()+seconds()*1000;
  if(timed())timer=setTimeout(reveal,seconds()*1000);
  broadcast();
}
const everyoneAnswered=()=>Object.values(state.players).every(p=>p.choice!==null);
function handle(id,msg){
  const p=state.players[id];
  if(!p)return;
  if(msg.type==='ready'&&state.phase==='lobby'){p.ready=!p.ready;broadcast();return}
  if(state.phase!=='question'||msg.game!==state.game||msg.index!==state.index||p.choice!==null)return;
  const receivedAt=Date.now();
  if(timed()&&receivedAt>=state.until)return reveal();
  if(msg.type==='hint'&&state.level==='Intermediate'){p.hint=true;broadcast();return}
  if(msg.type!=='pick'||typeof msg.value!=='string'||msg.value.length>80)return;
  if(typing()&&!p.hint){
    const kana=normalize(msg.value);
    p.choice=accepted(state.q.card).includes(kana)?state.q.answer:'';
    if(mode==='Solo')p.entered=kana;
  }else{
    if(!state.q.options.includes(msg.value))return;
    p.choice=msg.value;
  }
  p.submissionOrder=++submissionOrder;
  if(timed())p.bonus=Math.ceil(50*Math.max(0,state.until-receivedAt)/(seconds()*1000));
  if(everyoneAnswered())reveal();else broadcast();
}
function reveal(){
  if(state.phase!=='question')return;
  clearTimeout(timer);
  state.phase='answer';
  const players=Object.values(state.players);
  const correctPlayers=players.filter(p=>p.choice===state.q.answer);
  const alone=players.length>1&&correctPlayers.length===1;
  const fastest=mode!=='Solo'&&players.length>1
    ? correctPlayers.reduce((first,p)=>!first||p.submissionOrder<first.submissionOrder?p:first,null)
    : null;
  for(const p of players){
    if(p.choice===state.q.answer){
      const base={Beginner:100,Intermediate:200,Expert:300}[state.level];
      p.steal=alone;
      p.fastest=p===fastest;
      const combo=1+Math.min(4,p.streak++)/4;
      p.bestStreak=Math.max(p.bestStreak||0,p.streak);
      const final=state.index===state.total-1?2:1;
      p.gain=Math.round((base+p.bonus+(alone?50:0)+(p.fastest?fastestBonus:0))*combo*final/(p.hint?2:1));
      p.score+=p.gain;
    }else{p.streak=0;p.misses.push(state.q.card)}
  }
  const correct=state.players.host.choice===state.q.answer;
  record(state.q.card,correct);
  if(mode==='Solo')savePractice(state.q.card,correct);
  broadcast();
}
function draw(){
  if(state.phase.startsWith('baba'))return baba.draw();
  if(state.phase.startsWith('trace'))return trace.draw();
  const people=Object.values(state.players).sort((a,b)=>b.score-a.score);
  const mine=state.players[myId];
  if(!mine)return fail('Room closed.');
  const lobby=state.phase==='lobby';
  const scores=people.map(p=>line(esc(p.name)+(p===mine?' (you)':''),lobby?(p.ready?'Ready':'Waiting'):p.score+' pts')).join('');
  let html='';
  if(lobby){
    const url=new URL('./',location.href);url.searchParams.set('room',state.code);
    const qr=qrcode(0,'M');qr.addData(url.href);qr.make();
    const description=state.variant==='baba'?'Baba Nuki · '+state.count+' words':
      (state.variant==='trace'?'Kanji Sketch · Guided Trace · '+state.count+' turns':
        modeLabel()+' · '+state.quiz+' · '+state.count+' questions')+' · '+seconds()+'s each';
    html='<div class="tag">Room code</div><div class="code">'+state.code+'</div>'+qr.createImgTag(4,4)+'<p>'+esc(state.titles.join(' · '))+'</p><p>'+description+'</p>'+scores+button(mine.ready?'Cancel ready':'Lock in','ready','cta');
    if(host){
      const enoughCards=state.variant!=='baba'||state.count*2+1>=people.length;
      if(!enoughCards)html+='<p>There aren’t enough cards for everyone. Create a room with more words.</p>';
      else if(people.length>1&&people.every(p=>p.ready))html+=button(state.variant==='baba'?'Start studying':'Start match','begin','cta');
      else html+='<p>Waiting for at least two players to lock in.</p>';
    }
  }else if(state.phase==='end'){
    const winners=people.filter(p=>p.score===people[0].score);
    if(mode!=='Solo'&&people.length>1&&winners.length===1&&winners[0]===mine)players.win(state.game);
    html='<div class="tag">Final score</div><h2>'+esc(mode==='Solo'?(state.total-mine.misses.length)+' / '+state.total+' correct':winners.map(p=>p.name).join(' & ')+(winners.length>1?' tied!':' wins!'))+'</h2>'+scores;
    if(mine.misses.length)html+='<h3>Words to revisit</h3>'+mine.misses.map(c=>line(ruby(c),esc(c.meaning))).join('');
    if(mode==='Solo')html+='<p>Best streak · '+(mine.bestStreak||0)+'</p>';
    if(host)html+=button(mode==='Solo'?'Remix this deck':'Rematch lobby','again','cta');
    if(mode==='Solo'&&mine.misses.length)html+=button('Comeback round · Retry misses','retry','cta');
    if(!host)html+='<p>Waiting for the host to start a rematch.</p>';
  }else{
    const q=state.q,shown=state.phase==='answer';
    html='<div class="bar"><strong>Round '+(state.index+1)+' / '+state.total+'</strong><span>'+mine.score+' pts</span></div><progress max="'+state.total+'" value="'+(state.index+1)+'"></progress>';
    if(!shown&&timed())html+='<div id="clock"></div>';
    html+='<div class="tag">'+(shown?(mine.choice===q.answer?'Correct · +'+mine.gain+' · Streak '+mine.streak+(mine.steal?' · Steal!':''):'Answer'):typing()&&!mine.hint?'Type a reading':q.kind==='Reverse'?'Choose the kanji':q.kind==='Reading'?'Choose the reading':'Choose the meaning')+'</div>';
    html+=shown||q.kind!=='Reverse'?'<div class="word" lang="ja">'+(shown?ruby(q.card):esc(q.card.word))+'</div>':'<h2>'+esc(q.card.meaning)+'</h2>';
    if(shown)html+='<p>'+esc(q.card.meaning)+'</p>'+q.card.readings.filter(r=>!r.kind.startsWith('Kana')).map(r=>'<p>'+esc(r.kind.replace(/ \d+$/,''))+'　'+esc(r.value)+'</p>').join('');
    if(state.index===state.total-1)html+='<p>Final round · Double points</p>';
    if(typing()&&!mine.hint){
      if(!shown)html+=submitted||mine.choice!==null?'<p>Answer locked in</p>':
        '<form id="response"><input id="typed" aria-label="Reading" placeholder="Hiragana or romaji" maxlength="80" required autocomplete="off" autocapitalize="none" spellcheck="false"><button class="cta">Lock answer</button></form>'+
        (mode==='Solo'?button('Skip and reveal','skip'):state.level==='Intermediate'?button('Show options · Half points','hint'):'');
      else html+=(mode==='Solo'&&mine.entered&&mine.choice!==q.answer?'<p>Your reading · '+esc(mine.entered)+'</p>':'')+'<p class="correct"  lang="ja">'+esc(q.answer)+'</p>';
    }else html+='<div class="choices">'+q.options.map((v,i)=>'<button data-act="pick'+i+'" '+(shown||submitted||mine.choice!==null?'disabled':'')+' class="'+(shown&&v===q.answer?'correct':v===mine.choice?(shown?'wrong':'picked'):'')+'">'+esc(v)+'</button>').join('')+'</div>';
    if(shown){
      if(mode==='Solo'){
        const pinned=practiceHistory()[q.card.word]?.pinned;
        html+='<div class="practice-tools"><button data-act="pin" aria-pressed="'+Boolean(pinned)+'">'+(pinned?'Marked difficult':'Mark difficult')+'</button></div>';
      }
      if(mode!=='Solo'){
        const winner=people.find(p=>p.fastest);
        if(winner)html+='<p class="fastest"><strong>⚡ Fastest Finger</strong> · '+esc(winner.name)+'</p>';
        html+=scores;
      }
      html+=host?button(state.index+1===state.total?'See results':'Next question','next','cta'):'<p>Waiting for the host…</p>';
    }else if(mode!=='Solo')html+='<p>'+people.filter(p=>p.choice!==null).length+' / '+people.length+' locked in</p>';
  }
  if(mode==='Solo'){
    html+='<div class="practice-tools">'+button('Rebuild deck','rebuild')+
      (state.phase!=='end'&&state.total-state.index>2?button('Shuffle upcoming cards','shuffleUpcoming'):'')+'</div><p id="practiceStatus" role="status"></p>';
  }
  if($('typed')&&state.phase==='question'&&!submitted&&!mine.hint&&mine.choice===null&&app.dataset.turn===state.game+'-'+state.index){
    app.querySelector('.panel').lastElementChild.textContent=people.filter(p=>p.choice!==null).length+' / '+people.length+' locked in';
    return;
  }
  app.dataset.turn=state.game+'-'+state.index;
  app.innerHTML='<section class="panel">'+html+'</section>';
  $('typed')?.focus({preventScroll:true});
}
setInterval(()=>{if($('clock'))$('clock').textContent=Math.max(0,Math.ceil((state.until-Date.now())/1000))+'s left'},250);
function sendAnswer(type,value){
  if(submitted||state.phase!=='question')return;
  submitted=type==='pick';
  const msg={type,value,game:state.game,index:state.index};
  if(host)handle('host',msg);else{uplink.send(msg);draw()}
}
app.onsubmit=e=>{
  e.preventDefault();
  const value=$('typed')?.value.trim();
  if(value)sendAnswer('pick',value);
};
app.onclick=e=>{
  const action=e.target.closest('button')?.dataset.act;
  if(!action)return;
  if(['Solo','Host','Join'].includes(action)){mode=action;home();return}
  if(action.startsWith('ch')){
    const idx=Number(action.slice(2));
    if(selected.has(idx))selected.delete(idx);else selected.add(idx);
    updateChapterSummary();
    if($('battleMode')?.value==='baba')baba.updatePicker();
    const b=e.target.closest('button');b.setAttribute('aria-pressed',selected.has(idx));b.querySelector('i').textContent=selected.has(idx)?'✓':'○';return;
  }
  if(action==='skip'&&mode==='Solo')return sendAnswer('pick','');
  if(action==='hint'){state.players[myId].hint=true;return sendAnswer('hint')}
  if(action==='start')return start();
  if(mode==='Solo'&&state){
    if(action==='startPractice'&&state.phase==='practiceStudy'){
      window.scrollTo(0,0);
      return ask();
    }
    if(action==='pin'&&state.phase==='answer'){
      savePractice(state.q.card);
      const pinned=Boolean(practiceHistory()[state.q.card.word]?.pinned);
      const target=e.target.closest('button');
      target.textContent=pinned?'Marked difficult':'Mark difficult';
      target.setAttribute('aria-pressed',pinned);
      return;
    }
    if(action==='shuffleUpcoming'){
      const next=state.index+1;
      queue.splice(next,queue.length-next,...shuffle(queue.slice(next)));
      $('practiceStatus').textContent='Upcoming cards shuffled.';
      return;
    }
    if(action==='rebuild'){
      clearTimeout(timer);
      state=null;
      home();
      window.scrollTo(0,0);
      return;
    }
  }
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
  if(action==='begin'&&state.phase==='lobby'&&connections.size&&Object.values(state.players).every(p=>p.ready)){
    if(state.variant!=='baba'||state.count*2+1>=Object.keys(state.players).length)begin();
  }
  if(action==='next'&&state.phase==='traceAnswer'){state.index++;return trace.next()}
  if(action==='next'&&state.phase==='answer'){
    if(++state.index<state.total)ask();else{state.phase='end';broadcast()}
  }
  if(action==='again'&&state.phase==='end'){
    if(mode==='Solo')begin();else{state.phase='lobby';broadcast()}
  }
  if(action==='retry'&&state.phase==='end')begin(state.players.host.misses);
};
function progressHTML(){
  const list=Object.values(stats);
  const hits=list.reduce((a,v)=>a+v.hits,0),attempts=list.reduce((a,v)=>a+v.tries,0);
  return study.dashboard()+'<h3>Quiz history</h3>'+line('Cards practiced',list.length)+line('Correct answers',hits+' / '+attempts)+'<p>Saved on this device</p>'+Object.entries(stats).filter(([,v])=>v.missed).map(([word,v])=>line(esc(word),v.hits+' / '+v.tries)).join('');

};

fetch('chapters.json').then(r=>r.json()).then(data=>{
  chapters=data;selected=new Set(data.map((_,i)=>i));return account.boot();
}).catch(()=>fail('Could not load vocabulary. Refresh to retry.'));

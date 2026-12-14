'use strict';
const study=(()=>{
  const scheduler=FSRS.fsrs({request_retention:0.9,relearning_steps:['10m']});
  const labels=['New','Learning','Regular review','Relearning'];
  const day=d=>new Date(d).toLocaleDateString('sv-SE');
  const key=()=>account.key('relay.study.1');
  const load=()=>JSON.parse(localStorage.getItem(key())||'{}');
  let data={},limit=10,deck=[],filter,completed,current;
  function refresh(){data=load();limit=Number(localStorage.getItem(account.key('relay.limit'))||10);heatmap()}
  const row=c=>data[c.word];
  const due=c=>row(c)&&Date.parse(row(c).card.due)<=Date.now();
  const cards=()=>[...new Map(chapters.flatMap(ch=>ch.cards.map(card=>[card.word,card]))).values()];
  const remaining=()=>Math.max(0,limit-Object.values(data).filter(r=>r.first===day(Date.now())).length);
  function controls(){
    const count=cards().filter(due).length;
    return '<section style="border-bottom:1px solid #172b3b33;padding:12px 0"><strong>Learning · '+count+' due across all chapters</strong><label for="path">Study selected chapters</label><select id="path"><option value="all">Due first, then new cards</option><option value="due">Daily review</option><option value="new">New words</option><option value="again">Relearning only</option></select><button class="cta" id="learn">Start learning</button><p><a href="'+ankiLearn.link+'">Learn with Anki Desktop</a> · requires the local companion</p></section><section id="activity"></section>';
  }
  function settings(){
    const max=cards().length;
    app.innerHTML='<section class="report" id="setup"><h2>Settings</h2><p>Choose how many new words to introduce each day. Due reviews are unlimited.</p><label for="limit">New cards per day</label><input type="number" min="0" max="'+max+'" id="limit" value="'+limit+'"><button class="cta" id="saveLimit">Save settings</button><p role="status" id="saved"></p></section>';
    $('saveLimit').onclick=()=>{
      const value=$('limit').valueAsNumber;
      if(!Number.isInteger(value)||value<0||value>max)return $('saved').textContent='Enter a whole number from 0 to '+max+'.';
      localStorage.setItem(account.key('relay.limit'),value);limit=value;
      $('saved').textContent='Saved on this device.';
    };
  }
  function heatmap(){
    const box=$('activity');
    if(!box)return;
    const counts=new Map();
    for(const item of Object.values(data)){
      for(const date of new Set(item.days||[item.first])){
        if(!counts.has(date))counts.set(date,[0,0]);
        counts.get(date)[date===item.first?0:1]++;
      }
    }
    const now=new Date(),start=new Date(now);
    start.setHours(12,0,0,0);
    start.setDate(start.getDate()-84-(start.getDay()+6)%7);
    let cells='',months='',active=0;
    for(let i=0;i<91;i++){
      const date=new Date(start);
      date.setDate(start.getDate()+i);
      if(day(date)>day(now))break;
      if(i%7===0&&(i===0||(i>=14&&date.getDate()<=7))){
        months+='<span style="grid-column:'+(2+i/7)+'">'+date.toLocaleDateString('en',{month:'short'})+'</span>';
      }
      const [fresh,review]=counts.get(day(date))||[0,0],total=fresh+review;
      if(total)active++;
      const label=date.toLocaleDateString('en',{weekday:'short',month:'short',day:'numeric'})+' · '+fresh+' new · '+review+' reviewed';
      const level=total>=20?4:total>=10?3:total>=5?2:total?1:0;
      cells+='<button type="button" class="heat h'+level+'" style="grid-column:'+(2+Math.floor(i/7))+';grid-row:'+(2+i%7)+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+(day(date)===day(now))+'"></button>';
    }
    box.innerHTML='<div class="bar"><strong>Study activity</strong><small>'+active+' active '+(active===1?'day':'days')+'</small></div><div class="calendar">'+months+'<span style="grid-area:2/1">Mon</span><span style="grid-area:4/1">Wed</span><span style="grid-area:6/1">Fri</span><span style="grid-area:8/1">Sun</span>'+cells+'</div><div id="dayInfo" aria-live="polite"></div><div class="scale">Cards per day '+['0','1–4','5–9','10–19','20+'].map((v,i)=>'<span><i class="h'+i+'"></i>'+v+'</span>').join('')+'</div>';
    const show=b=>{
      box.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
      b.setAttribute('aria-pressed','true');
      $('dayInfo').textContent=b.title;
    };
    show(box.querySelector('[aria-pressed=true]'));
    box.onclick=e=>{if(e.target.matches('.heat'))show(e.target)};
    box.onfocusin=box.onpointerover=e=>{if(e.target.matches('.heat'))$('dayInfo').textContent=e.target.title};
    box.onpointerleave=()=>show(box.querySelector('[aria-pressed=true]'));
  }
  function bind(){
    heatmap();
    $('learn').onclick=()=>{
      try{data=load()}catch{return $('error').textContent='Enable browser storage to save learning progress.'}
      deck=chapters.filter((_,i)=>selected.has(i)).flatMap(ch=>ch.cards);
      if(!deck.length)return $('error').textContent='Select a chapter first.';
      filter=$('path').value;completed=0;next();
    };
  }
  function next(){
    const reviews=deck.filter(c=>due(c)&&(filter!=='again'||row(c).card.state===3)).sort((a,b)=>Date.parse(row(a).card.due)-Date.parse(row(b).card.due));
    current=filter==='new'?null:reviews[0];
    if(!current&&['all','new'].includes(filter)&&remaining())current=deck.find(c=>!row(c));
    const panel=html=>{app.innerHTML='<section class="panel"><div class="tag">Learning · '+completed+' reviewed</div>'+html+'<p><button id="leave">Back to chapters</button></p></section>';$('leave').onclick=home};
    if(!current){
      const upcoming=deck.filter(c=>row(c)&&(filter!=='again'||row(c).card.state===3)).map(c=>Date.parse(row(c).card.due)).sort((a,b)=>a-b);
      panel('<h2>All caught up</h2><p>'+(filter==='new'?'No more new cards for this selection today.':upcoming.length?'Next review · '+new Date(upcoming[0]).toLocaleString():'No reviews due for this selection.')+'</p><button id="refresh">Check again</button>');
      $('refresh').onclick=next;return;
    }
    const card=current,prior=row(card);
    panel('<p>'+labels[prior?.card.state||0]+'</p><div class="word" lang="ja">'+esc(card.word)+'</div><form id="recall"><input id="reading" aria-label="Reading" autocomplete="off" autocapitalize="none" placeholder="Hiragana or romaji" maxlength="80" required><button class="cta">Check reading</button></form><button id="forget">Skip and reveal</button>');
    $('reading').focus();
    $('recall').onsubmit=e=>{e.preventDefault();if($('reading').value.trim())grade(normalize($('reading').value))};
    $('forget').onclick=()=>grade('');
    function grade(input){
      const good=accepted(card).includes(input),now=new Date();
      const base=prior?{...prior.card,due:new Date(prior.card.due),last_review:new Date(prior.card.last_review)}:FSRS.createEmptyCard(now);
      function save(ok,expected=prior){
        const result=scheduler.next(base,now,ok?FSRS.Rating.Good:FSRS.Rating.Again).card;
        const entry={updated:Date.now(),card:result,first:prior?.first||day(now),hits:(prior?.hits||0)+Number(ok),days:[...new Set([...(prior?.days||[]),day(now)])]};
        players.award(entry,prior,ok);
        try{
          const latest=load();
          if(JSON.stringify(latest[card.word])!==JSON.stringify(expected))throw Error('changed');
          latest[card.word]=entry;
          localStorage.setItem(key(),JSON.stringify(latest));data=load();account.save(card.word,data[card.word]);
        }catch{panel('<p>Could not save. Check storage or reload if another tab reviewed this word.</p>');return}
        panel('<p>'+(ok?'Good':'Again')+' · '+labels[result.state]+'</p><div class="word" lang="ja">'+ruby(card)+'</div><p>'+esc(card.meaning)+'</p>'+(!reading(card)?'<p lang="ja">'+esc(displayReadings(card).join('、'))+'</p>':'')+(input?'<p>Your reading · '+esc(input)+'</p>':'')+'<p>Next review · '+result.due.toLocaleString()+'</p><button class="cta" id="advance">Continue</button><button id="override">Change to '+(ok?'Again':'Good')+'</button>');
        $('advance').onclick=()=>{completed++;next()};
        $('override').onclick=()=>{
          save(!ok,data[card.word]);
        };
      }
      save(good);
    }
  }
  function dashboard(){
    const all=cards(),rows=Object.values(data),days=new Set(rows.flatMap(r=>r.days));
    const date=new Date();let streak=0;
    if(!days.has(day(date)))date.setDate(date.getDate()-1);
    while(days.has(day(date))){streak++;date.setDate(date.getDate()-1)}
    const attempts=rows.reduce((a,r)=>a+r.card.reps,0),hits=rows.reduce((a,r)=>a+r.hits,0);
    return '<h2>Learning progress</h2>'+line('Due now',all.filter(due).length)+line('Study streak',streak+(streak===1?' day':' days'))+line('Recall accuracy',attempts?Math.round(100*hits/attempts)+'%':'—')+labels.map((l,i)=>line(l,all.filter(c=>(row(c)?.card.state||0)===i).length)).join('')+'<h3>In regular review</h3>'+chapters.map(ch=>line(esc(names[ch.id]||ch.title),ch.cards.filter(c=>row(c)?.card.state===2).length+' / '+ch.cards.length)).join('')+'<h3>Next 7 days</h3>'+Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()+i);return line(d.toLocaleDateString(),rows.filter(r=>day(r.card.due)===day(d)).length)}).join('');
  }
  return {settings,refresh,controls,bind,dashboard};
})();
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>console.warn('Offline loading unavailable'));

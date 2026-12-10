'use strict';

const baba=(()=>{
  let excluded=new Set(), match, selectedCardIds=[];
  let handVersion='';
  const keyOf=card=>JSON.stringify([card.word,card.meaning]);

  function selectedDeck(){
    return [...new Map(chapters.filter((_,i)=>selected.has(i))
      .flatMap(ch=>ch.cards.map(c=>[keyOf(c),c]))).values()];
  }

  function deck(){
    return selectedDeck().filter(c=>!excluded.has(keyOf(c)));
  }

  function updatePicker(){
    const box=$('babaOptions');
    if(!box)return;
    const available=selectedDeck();
    const count=$('babaCount');
    const updateCount=()=>{count.textContent=deck().length+' of '+available.length+' selected'};
    $('babaWords').innerHTML=available.map((c,i)=>
      '<label><input type="checkbox" data-word-index="'+i+'" '+(excluded.has(keyOf(c))?'':'checked')+'>'+
      '<span>'+wordFace(c)+'</span><small>'+esc(c.meaning)+'</small></label>').join('')||'<p>Select a chapter to see its words.</p>';
    $('babaWords').onchange=e=>{
      if(e.target.dataset.wordIndex===undefined)return;
      const key=keyOf(available[Number(e.target.dataset.wordIndex)]);
      if(e.target.checked)excluded.delete(key);else excluded.add(key);
      updateCount();
    };
    const selectAll=all=>{
      for(const card of available){
        if(all)excluded.delete(keyOf(card));else excluded.add(keyOf(card));
      }
      updatePicker();
    };
    $('babaAll').onclick=()=>selectAll(true);
    $('babaNone').onclick=()=>selectAll(false);
    updateCount();
  }

  function wordFace(card){
    if(reading(card))return '<span lang="ja" class="baba-kanji">'+ruby(card)+'</span>';
    return '<span lang="ja" class="baba-kanji">'+esc(card.word)+'</span><small lang="ja">'+esc(accepted(card).join('、'))+'</small>';
  }

  function begin(){
    state.game++;
    state.phase='babaStudy';
    match={
      cards:pool.slice(), seats:Object.keys(state.players), ready:new Set(), studyIndex:0,
      hands:new Map(), turn:null, offer:[], version:0, first:null, last:null, played:[], error:null
    };
    broadcast();
  }

  function viewFor(id){
    if(!match||state.phase==='lobby')return state;
    const {cards,studyIndex,ready,hands,turn,offer,version,first,last,played,error}=match;
    const study=state.phase==='babaStudy';
    const active=state.phase==='babaPlay';
    const recipient=active&&offer.length?nextSeat(turn):null;
    const seats=match.seats.filter(seat=>Object.hasOwn(state.players,seat)).map(seat=>({
      id:seat,name:state.players[seat].name,ready:ready.has(seat),count:hands.get(seat)?.length??0
    }));
    return {
      variant:'baba',phase:state.phase,game:state.game,
      baba:{studyIndex,total:cards.length,studyCard:study?cards[studyIndex]:null,seats,hand:active?(hands.get(id)||[]):[],
        turn,recipient,backs:id===recipient?offer.length:0,version,first,last,error:active?(error===id?id:null):error,
        played:active?played.slice(-1):played,matched:played.length}
    };
  }

  function deal(){
    const cards=match.cards.flatMap((card,i)=>[
      {id:i*2,kind:'word',card},
      {id:i*2+1,kind:'meaning',meaning:card.meaning}
    ]);
    cards.push({id:cards.length,kind:'hell'});
    match.seats.forEach(id=>match.hands.set(id,[]));
    shuffle(cards).forEach((card,i)=>match.hands.get(match.seats[i%match.seats.length]).push(card));
    state.phase='babaPlay';
    match.turn=match.seats[0];
    settle();
  }

  function liveHand(id){
    return match.hands.get(id)||[];
  }

  function nextSeat(id){
    const seats=match.seats, index=seats.indexOf(id);
    for(let offset=1;offset<seats.length;offset++){
      const seat=seats[(index+offset)%seats.length];
      if(liveHand(seat).length)return seat;
    }
    return null;
  }

  function hasPair(hand){
    const meanings=new Set(hand.filter(c=>c.kind==='meaning').map(c=>c.meaning));
    return hand.some(c=>c.kind==='word'&&meanings.has(c.card.meaning));
  }

  function markOut(id){
    if(!liveHand(id).length&&!match.first)match.first=state.players[id]?.name||null;
  }

  function settle(){
    match.version++;
    match.error=null;
    const active=match.seats.filter(id=>liveHand(id).length);
    if(active.length===1&&liveHand(active[0]).length===1&&liveHand(active[0])[0].kind==='hell'){
      match.last=state.players[active[0]].name;
      state.phase='babaEnd';
      match.offer=[];
    }else{
      if(!liveHand(match.turn).length)match.turn=nextSeat(match.turn)||active[0];
      const hand=liveHand(match.turn);
      match.offer=hasPair(hand)?[]:shuffle(hand.map(c=>c.id));
    }
    broadcast();
  }

  function studyReady(){
    if(!match.seats.every(id=>match.ready.has(id)))return broadcast();
    match.studyIndex++;
    match.ready.clear();
    if(match.studyIndex===match.cards.length)return deal();
    broadcast();
  }

  function handle(id,msg){
    if(!match||msg.game!==state.game||!match.seats.includes(id))return;
    if(state.phase==='babaStudy'&&msg.type==='babaReady'&&msg.index===match.studyIndex){
      match.ready.add(id);
      return studyReady();
    }
    if(state.phase!=='babaPlay'||msg.version!==match.version)return;
    if(msg.type==='babaPair'&&id===match.turn&&match.offer.length===0){
      const hand=liveHand(id), ids=msg.ids;
      if(!Array.isArray(ids)||ids.length!==2||ids[0]===ids[1])return;
      const cards=ids.map(n=>hand.find(c=>c.id===n));
      const word=cards.find(c=>c?.kind==='word');
      const meaning=cards.find(c=>c?.kind==='meaning');
      if(!word||!meaning||word.card.meaning!==meaning.meaning){
        match.error=id;
        return broadcast();
      }
      match.played.push(word.card);
      match.hands.set(id,hand.filter(c=>!ids.includes(c.id)));
      markOut(id);
      return settle();
    }
    if(msg.type==='babaDraw'&&id===nextSeat(match.turn)&&Number.isInteger(msg.slot)){
      const cardId=match.offer[msg.slot];
      const donor=match.turn, donorHand=liveHand(donor), card=donorHand.find(c=>c.id===cardId);
      if(!card)return;
      match.hands.set(donor,donorHand.filter(c=>c!==card));
      liveHand(id).push(card);
      markOut(donor);
      match.turn=id;
      return settle();
    }
  }

  function disconnect(id){
    if(!match||!['babaStudy','babaPlay'].includes(state.phase))return broadcast();
    const people=match.seats.filter(seat=>seat!==id);
    if(people.length<2){
      match.seats=people;
      match.error='A player left. At least two are needed to continue.';
      state.phase='babaEnd';
      return broadcast();
    }
    if(state.phase==='babaStudy'){
      match.seats=people;
      match.ready.delete(id);
      return studyReady();
    }
    const next=nextSeat(id), cards=liveHand(id);
    const recipients=people.filter(seat=>liveHand(seat).length);
    if(!recipients.length)recipients.push(...people);
    shuffle(cards).forEach((card,i)=>liveHand(recipients[i%recipients.length]).push(card));
    match.hands.delete(id);
    match.seats=people;
    if(match.turn===id)match.turn=next||recipients[0];
    settle();
  }

  function send(type,values={}){
    const message={type,game:state.game,...values};
    if(host)handle(myId,message);else uplink.send(message);
  }

  function sharedPair(card){
    return '<div class="baba-pair">'+wordFace(card)+'<span>'+esc(card.meaning)+'</span></div>';
  }

  function draw(){
    const view=host?viewFor(myId):state;
    const b=view.baba;
    let html='<h2>Baba Nuki</h2>';
    if(view.phase==='babaStudy'){
      const ready=b.seats.filter(s=>s.ready).length;
      html+='<p>Study card '+(b.studyIndex+1)+' of '+b.total+'</p>'+sharedPair(b.studyCard)+
        '<p>'+ready+' / '+b.seats.length+' ready</p><button id="babaReady" class="cta" '+(b.seats.find(s=>s.id===myId)?.ready?'disabled':'')+'>'+
        (b.studyIndex+1===b.total?'Ready to deal':'Ready for next card')+'</button>';
    }else if(view.phase==='babaEnd'){
      html+=b.last?'<p><strong>'+esc(b.first||'Everyone')+'</strong> emptied their hand first.</p><p>Hell Card holder · <strong>'+esc(b.last)+'</strong></p>':'<p>'+esc(b.error)+'</p>';
      if(b.played.length)html+='<details><summary>Review matched pairs</summary>'+b.played.map(sharedPair).join('')+'</details>';
      if(host)html+='<button id="babaRematch" class="cta">Back to room</button>';
    }else{
      const version=view.game+'/'+b.version;
      if(handVersion!==version){handVersion=version;selectedCardIds=[]}
      const name=id=>b.seats.find(s=>s.id===id)?.name||'';
      const playing=b.turn===myId&&b.recipient===null;
      const drawing=b.recipient===myId;
      html+='<ul class="baba-seats">'+b.seats.map(s=>'<li>'+esc(s.name)+(s.id===myId?' (you)':'')+' · '+(s.count?s.count:'out')+'</li>').join('')+'</ul>';
      if(b.first)html+='<p>First out · '+esc(b.first)+'</p>';
      html+='<p role="status">'+(playing?'Your turn · Play a pair':drawing?'Your turn · Draw from '+esc(name(b.turn)):
        b.recipient?esc(name(b.recipient))+' is drawing from '+esc(name(b.turn)):esc(name(b.turn))+' is matching cards')+'</p>';
      if(b.played.length)html+='<div class="baba-table"><small>On the table · '+b.matched+' / '+b.total+' pairs</small>'+sharedPair(b.played[0])+'</div>';
      if(drawing)html+='<div class="baba-backs">'+Array.from({length:b.backs},(_,i)=>'<button type="button" data-baba-slot="'+i+'" aria-label="Draw card '+(i+1)+'">裏</button>').join('')+'</div>';
      if(b.hand.length){
        const tiles=kind=>b.hand.filter(c=>c.kind===kind).map(c=>{
          const face=kind==='word'?wordFace(c.card):kind==='meaning'?esc(c.meaning):'<strong>Hell Card</strong>';
          if(!playing||kind==='hell')return '<div class="baba-tile">'+face+'</div>';
          return '<button type="button" class="baba-tile" data-baba-card="'+c.id+'" aria-pressed="'+selectedCardIds.includes(c.id)+'">'+face+'</button>';
        }).join('');
        html+='<div class="baba-hand"><h3>Your hand</h3>'+
          [['word','Japanese'],['meaning','English'],['hell','']].map(([kind,label])=>{
            const cards=tiles(kind);
            return cards?(label?'<h4>'+label+'</h4>':'')+'<div class="baba-cards">'+cards+'</div>':'';
          }).join('')+'</div>';
        if(playing)html+='<div class="baba-submit"><p id="babaPairError" role="status">'+(b.error===myId?'Those cards don’t match. Try another pair.':'')+'</p><button id="babaPair" class="cta" '+(selectedCardIds.length!==2?'disabled':'')+'>Play pair</button></div>';
      }else html+='<p>You’re out. Watch for the Hell Card reveal.</p>';
    }
    app.innerHTML='<section class="panel" id="babaPanel">'+html+'</section>';
    if($('babaReady'))$('babaReady').onclick=()=>send('babaReady',{index:b.studyIndex});
    if($('babaRematch'))$('babaRematch').onclick=()=>{
      for(const p of Object.values(state.players))p.ready=false;
      match=null;
      state.phase='lobby';
      broadcast();
    };
    for(const tile of app.querySelectorAll('[data-baba-slot]'))tile.onclick=()=>send('babaDraw',{version:b.version,slot:Number(tile.dataset.babaSlot)});
    for(const tile of app.querySelectorAll('[data-baba-card]'))tile.onclick=()=>{
      const id=Number(tile.dataset.babaCard);
      if(selectedCardIds.includes(id))selectedCardIds=selectedCardIds.filter(c=>c!==id);
      else{
        const kind=b.hand.find(card=>card.id===id).kind;
        selectedCardIds=selectedCardIds.filter(selectedId=>b.hand.find(card=>card.id===selectedId).kind!==kind);
        selectedCardIds.push(id);
      }
      for(const card of app.querySelectorAll('[data-baba-card]')){
        card.setAttribute('aria-pressed',String(selectedCardIds.includes(Number(card.dataset.babaCard))));
      }
      $('babaPair').disabled=selectedCardIds.length!==2;
      $('babaPairError').textContent='';
    };
    if($('babaPair'))$('babaPair').onclick=()=>send('babaPair',{version:b.version,ids:selectedCardIds});
  }

  return {deck,updatePicker,begin,handle,disconnect,viewFor,draw};
})();

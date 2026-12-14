'use strict';

const ankiLearn=(()=>{
  const companion='http://127.0.0.1:8877';
  const local=location.origin===companion;
  const link=companion+'/#Learn';
  const root='JAPANESE MASTER::Kanji Relay';

  async function request(action,input={}){
    const response=await fetch('/anki-review/'+action,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)
    });
    const result=await response.json();
    if(!response.ok)throw new Error(result.error);
    return result.result;
  }

  async function open(){
    app.innerHTML='<section class="panel" id="ankiLearn"><h2>Learn with Anki</h2>'+
      '<p>Anki Desktop supplies the queue, intervals, and ratings.</p>'+
      '<p id="ankiStatus" role="status">Connecting to Anki…</p>'+
      '<div id="ankiReview"></div></section>';
    const view=$('ankiLearn'),status=$('ankiStatus'),review=$('ankiReview');
    let decks=[],deck;
    async function run(operation){
      status.textContent='Waiting for Anki…';
      for(const control of review.querySelectorAll('button,input,select'))control.disabled=true;
      try{
        await operation();
        status.textContent='';
      }catch(error){
        if(!view.isConnected)return;
        status.textContent=error.message;
        review.replaceChildren();
        const refresh=document.createElement('button');
        refresh.textContent=deck?'Refresh session':'Reconnect';
        refresh.onclick=deck?()=>run(async()=>render(await request('current'))):open;
        review.append(refresh);
        if(deck){
          const back=document.createElement('button');
          back.textContent='Choose deck';
          back.onclick=setup;
          review.append(back);
        }
        return;
      }
      for(const control of review.querySelectorAll('button,input,select'))control.disabled=false;
    }

    function setup(){
      if(!view.isConnected)return;
      status.textContent='';
      deck=undefined;
      review.innerHTML='<label for="ankiDeck">Anki deck</label><select id="ankiDeck"></select>'+
        '<button class="cta" id="ankiStart">Start review</button>';
      for(const name of decks)$('ankiDeck').add(new Option(name===root?'All Kanji Relay':name.slice(root.length+2).replaceAll('::',' › '),name));
      $('ankiStart').onclick=()=>{
        deck=$('ankiDeck').value;
        run(async()=>render(await request('start',{deck})));
      };
    }

    function render(current,input){
      if(!view.isConnected)return;
      if(!current){
        review.innerHTML='<h3>No card in the Anki reviewer</h3><p>Check Anki for the next review time or start the deck again.</p>'+
          '<button id="ankiCheck">Check again</button><button id="ankiBack">Choose deck</button>';
        $('ankiCheck').onclick=()=>run(async()=>render(await request('start',{deck})));
        $('ankiBack').onclick=setup;
        return;
      }
      const {card,side,token,answers}=current;
      if(side==='answer'){
        const verdict=input?'<p>'+(accepted(card).includes(input)?'Reading matched.':'Check your reading against the answer.')+'</p>':'';
        review.innerHTML=verdict+'<div class="word" lang="ja">'+ruby(card)+'</div><p>'+esc(card.meaning)+'</p>'+
          (!reading(card)?'<p lang="ja">'+esc(displayReadings(card).join('、'))+'</p>':'')+
          '<div class="row" id="ankiRatings" aria-label="Anki ratings"></div>';
        for(const {rating,label} of answers){
          const button=document.createElement('button');
          button.type='button';
          button.textContent=rating[0].toUpperCase()+rating.slice(1)+' · '+label;
          button.onclick=()=>run(async()=>{
            await request('rate',{token,rating});
            render(await request('current'));
          });
          $('ankiRatings').append(button);
        }
      }else{
        review.innerHTML='<div class="word" lang="ja">'+esc(card.word)+'</div>'+
          '<form id="ankiRecall"><input id="ankiReading" aria-label="Reading" autocomplete="off" autocapitalize="none" '+
          'placeholder="Hiragana or romaji" maxlength="80"><button class="cta">Reveal answer</button></form>';
        $('ankiRecall').onsubmit=event=>{
          event.preventDefault();
          const input=normalize($('ankiReading').value);
          run(async()=>render(await request('reveal',{token}),input));
        };
        $('ankiReading').focus();
      }
      const back=document.createElement('button');
      back.textContent='Choose deck';
      back.onclick=setup;
      review.append(back);
    }

    await run(async()=>{
      decks=await request('decks');
      if(!decks.length)throw new Error('The open Anki profile has no Kanji Relay decks.');
      setup();
    });
  }
  return {local,link,open};
})();

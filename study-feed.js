'use strict';

const studyFeed={
  markup(cards){
    return '<div class="study-feed">'+cards.map(card=>{
      const pronunciation=accepted(card).join('、');
      return '<button type="button" class="study-card" aria-pressed="false">'+
        '<span class="study-card-inner">'+
        '<span class="study-face study-front"><span lang="ja">'+esc(card.word)+'</span></span>'+
        '<span class="study-face study-back" aria-hidden="true"><span class="study-reading" lang="ja">'+esc(pronunciation)+'</span>'+
        '<span class="study-meaning">'+esc(card.meaning)+'</span></span></span></button>';
    }).join('')+'</div>';
  },
  bind(container){
    container.querySelector('.study-feed').onclick=event=>{
      const card=event.target.closest('.study-card');
      if(!card)return;
      const flipped=card.getAttribute('aria-pressed')!=='true';
      card.setAttribute('aria-pressed',String(flipped));
      card.querySelector('.study-front').setAttribute('aria-hidden',String(flipped));
      card.querySelector('.study-back').setAttribute('aria-hidden',String(!flipped));
    };
    window.scrollTo(0,0);
  }
};

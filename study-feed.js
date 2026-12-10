'use strict';

const studyFeed={
  markup(){
    return '<div class="study-feed">'+
      '<button type="button" class="study-card" aria-pressed="false">'+
        '<span class="study-card-inner">'+
          '<span class="study-face study-front"><span lang="ja"></span></span>'+
          '<span class="study-face study-back" aria-hidden="true"><span class="study-reading" lang="ja"></span>'+
            '<span class="study-meaning"></span></span>'+
        '</span></button>'+
      '<div class="study-navigation">'+
        '<button type="button" data-study-prev aria-label="Previous card">‹</button>'+
        '<span class="study-count" role="status" aria-atomic="true"></span>'+
        '<button type="button" data-study-next aria-label="Next card">›</button>'+
      '</div></div>';
  },
  bind(container,cards){
    const card=container.querySelector('.study-card');
    const front=card.querySelector('.study-front');
    const back=card.querySelector('.study-back');
    const word=front.querySelector('[lang=ja]');
    const pronunciation=back.querySelector('.study-reading');
    const meaning=back.querySelector('.study-meaning');
    const previous=container.querySelector('[data-study-prev]');
    const next=container.querySelector('[data-study-next]');
    const counter=container.querySelector('.study-count');
    const finish=container.querySelector('[data-study-finish]');
    const faces=card.querySelector('.study-card-inner');
    let index=0, gesture=null, lastSwipe=-Infinity, motion;

    function flip(flipped){
      card.setAttribute('aria-pressed',String(flipped));
      front.setAttribute('aria-hidden',String(flipped));
      back.setAttribute('aria-hidden',String(!flipped));
    }
    function render(){
      faces.classList.add('study-reset');
      flip(false);
      // Apply the reset before allowing the next user-triggered flip.
      void faces.offsetWidth;
      faces.classList.remove('study-reset');
      const current=cards[index];
      word.textContent=current.word;
      pronunciation.textContent=accepted(current).join('、');
      meaning.textContent=current.meaning;
      counter.textContent=(index+1)+' / '+cards.length;
      previous.disabled=index===0;
      next.disabled=index===cards.length-1;
      if(finish)finish.hidden=index!==cards.length-1;
    }
    function move(direction){
      const target=index+direction;
      if(target<0||target>=cards.length)return;
      motion?.cancel();
      index=target;
      render();
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        motion=card.animate([{transform:'translateX('+(direction*20)+'px)',opacity:.65},{transform:'none',opacity:1}],
          {duration:180,easing:'ease-out'});
      }
    }

    card.onclick=event=>{
      if(event.detail!==0&&performance.now()-lastSwipe<350)return;
      flip(card.getAttribute('aria-pressed')!=='true');
    };
    card.onpointerdown=event=>{
      if(!event.isPrimary||event.button!==0)return;
      gesture={id:event.pointerId,x:event.clientX,y:event.clientY};
    };
    card.onpointerup=event=>{
      if(gesture?.id!==event.pointerId)return;
      const dx=event.clientX-gesture.x, dy=event.clientY-gesture.y;
      gesture=null;
      if(Math.abs(dx)<42||Math.abs(dx)<=Math.abs(dy)*1.3)return;
      lastSwipe=performance.now();
      move(dx<0?1:-1);
    };
    card.onpointercancel=()=>{gesture=null};
    previous.onclick=()=>move(-1);
    next.onclick=()=>move(1);
    container.onkeydown=event=>{
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
      event.preventDefault();
      move(event.key==='ArrowLeft'?-1:1);
    };
    render();
    window.scrollTo(0,0);
  }
};

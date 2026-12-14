'use strict';

function studyCharacter(part,annotate){
  const character=document.createElement('span');
  character.className='study-character';
  character.textContent=part.glyph;
  if(annotate&&part.reading){
    const reading=document.createElement('span');
    reading.className='study-furigana';
    reading.textContent=part.reading;
    character.append(reading);
  }
  return character;
}

const studyFeed={
  markup({showStar=false,showBack=false,showUndo=false}={}){
    return '<div class="study-feed"><div class="study-toolbar">'+
      (showBack?'<button type="button" data-act="rebuild" class="study-back-button" aria-label="Back to Practice setup" title="Back to Practice setup">←</button>':'')+
      '<span class="study-count" role="status" aria-atomic="true"></span>'+
      '<button type="button" data-study-fullscreen aria-pressed="false" aria-label="Fullscreen" title="Fullscreen">⛶</button>'+
      '</div><div class="study-stack">'+
      '<div class="study-under-card" aria-hidden="true"><span lang="ja"></span></div>'+
      '<button type="button" class="study-card" aria-pressed="false">'+
        '<span class="study-card-inner">'+
          '<span class="study-face study-front"><span class="study-anchor"><span class="study-glyphs" lang="ja"></span></span></span>'+
          '<span class="study-face study-back" aria-hidden="true"><span class="study-anchor"><span class="study-glyphs" lang="ja"></span>'+
            '<span class="study-meaning"></span></span></span>'+
        '</span></button></div>'+
      '<div class="study-navigation">'+
        (showUndo?'<button type="button" data-study-undo title="Return to the previous card">Undo</button>':
          '<button type="button" data-study-prev aria-label="Previous card">‹</button>')+
        '<button type="button" data-study-shuffle>Shuffle</button>'+
        (showStar?'<button type="button" data-study-star aria-label="Star card" aria-pressed="false" title="Star card">☆</button>':'')+
        '<button type="button" data-study-next aria-label="Next card">›</button>'+
      '</div><p class="study-feedback" role="status"></p></div>';
  },
  bind(container,cards,{onShuffle,stars}={}){
    const card=container.querySelector('.study-card');
    const front=card.querySelector('.study-front');
    const back=card.querySelector('.study-back');
    const frontGlyphs=front.querySelector('.study-glyphs');
    const backGlyphs=back.querySelector('.study-glyphs');
    const meaning=back.querySelector('.study-meaning');
    const previous=container.querySelector('[data-study-prev]');
    const undoButton=container.querySelector('[data-study-undo]');
    const next=container.querySelector('[data-study-next]');
    const shuffleButton=container.querySelector('[data-study-shuffle]');
    const fullscreenButton=container.querySelector('[data-study-fullscreen]');
    const starButton=container.querySelector('[data-study-star]');
    const counter=container.querySelector('.study-count');
    const feedback=container.querySelector('.study-feedback');
    const finish=container.querySelector('[data-study-finish]');
    const faces=card.querySelector('.study-card-inner');
    const under=container.querySelector('.study-under-card');
    const underWord=under.querySelector('span');
    const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
    const history=[];
    let deck=cards.slice(), index=0, gesture=null, suppressClick=false, motion, flipMotion, leaving=false;

    function flip(flipped){
      card.setAttribute('aria-pressed',String(flipped));
      front.setAttribute('aria-hidden',String(flipped));
      back.setAttribute('aria-hidden',String(!flipped));
    }
    function renderStar(){
      if(!starButton)return;
      const starred=stars.has(deck[index]);
      const action=starred?'Remove star':'Star card';
      starButton.textContent=starred?'★':'☆';
      starButton.setAttribute('aria-label',action);
      starButton.setAttribute('aria-pressed',String(starred));
      starButton.title=action;
    }
    if(starButton)starButton.onclick=()=>{
      if(leaving)return;
      stars.toggle(deck[index]);
      renderStar();
      feedback.textContent=stars.has(deck[index])?'Card starred':'Star removed';
    };

    function render(){
      flipMotion?.cancel();
      faces.classList.add('study-reset');
      flip(false);
      void faces.offsetWidth;
      faces.classList.remove('study-reset');
      const current=deck[index];
      const parts=studyGlyphs(current);
      frontGlyphs.replaceChildren(...parts.map(part=>studyCharacter(part,false)));
      backGlyphs.replaceChildren(...parts.map(part=>studyCharacter(part,true)));
      meaning.textContent=current.meaning;
      counter.textContent=(index+1)+' / '+deck.length;
      if(previous)previous.disabled=index===0;
      if(undoButton)undoButton.disabled=history.length===0;
      next.disabled=index===deck.length-1;
      shuffleButton.disabled=deck.length<2;
      if(finish)finish.hidden=index!==deck.length-1;
      renderStar();
    }
    const position=x=>'translateX('+x+'px) rotate('+Math.max(-12,Math.min(12,x/22))+'deg)';

    function resetDrag(){
      card.style.transform='';
      under.classList.remove('is-visible');
    }

    function showAdjacent(direction){
      const adjacent=deck[index+direction];
      under.classList.toggle('is-visible',Boolean(adjacent));
      if(adjacent)underWord.textContent=adjacent.word;
    }

    function move(direction,offset){
      const target=index+direction;
      if(leaving||target<0||target>=deck.length)return;
      const exitSide=offset===undefined?-direction:Math.sign(offset);
      const advance=()=>{
        if(undoButton)history.push({deck,index,exitSide});
        resetDrag();
        index=target;
        render();
      };
      feedback.textContent='';
      motion?.cancel();
      if(offset!==undefined&&!motionPreference.matches){
        leaving=true;
        const width=card.offsetWidth;
        motion=card.animate(
          [{transform:position(offset)},{transform:position(exitSide*(width+80))}],
          {duration:Math.max(120,Math.min(250,(width-Math.abs(offset))*.55)),easing:'cubic-bezier(.35,.02,.82,.68)'});
        motion.onfinish=()=>{
          leaving=false;
          if(card.isConnected)advance();
        };
        return;
      }
      advance();
      if(!motionPreference.matches){
        motion=card.animate([{transform:'translateX('+(direction*24)+'px)',opacity:.72},{transform:'none',opacity:1}],
          {duration:190,easing:'ease-out'});
      }
    }

    function undo(){
      if(leaving||!history.length)return;
      const prior=history.pop();
      feedback.textContent='';
      motion?.cancel();
      resetDrag();
      deck=prior.deck;
      index=prior.index;
      render();
      if(!motionPreference.matches){
        motion=card.animate(
          [{transform:position(prior.exitSide*(card.offsetWidth+80))},{transform:'none'}],
          {duration:260,easing:'cubic-bezier(.2,.7,.3,1)'});
      }
    }

    function releaseDrag(){
      const transform=card.style.transform;
      motion?.cancel();
      card.style.transform='';
      if(transform&&!motionPreference.matches){
        motion=card.animate([{transform},{transform:'none'}],{duration:240,easing:'cubic-bezier(.17,.84,.44,1.18)'});
        motion.onfinish=()=>under.classList.remove('is-visible');
      }else under.classList.remove('is-visible');
    }

    card.onclick=event=>{
      if(leaving||flipMotion?.playState==='running'||(event.detail!==0&&suppressClick))return;
      const flipped=card.getAttribute('aria-pressed')!=='true';
      flip(flipped);
      if(!container.classList.contains('study-immersive')||motionPreference.matches)return;
      const from=flipped?0:180;
      const direction=flipped?1:-1;
      const to=from+direction*180;
      flipMotion=faces.animate([
        {transform:'rotateY('+from+'deg)',easing:'cubic-bezier(.45,0,.62,.9)'},
        {transform:'translateY(-8px) translateZ(20px) rotateY('+(from+direction*91)+'deg)',offset:.47,easing:'cubic-bezier(.21,.23,.34,1)'},
        {transform:'translateY(-2px) translateZ(4px) rotateY('+(to+direction*3)+'deg)',offset:.84,easing:'ease-out'},
        {transform:'rotateY('+to+'deg)'}
      ],{duration:560});
    };
    card.onpointerdown=event=>{
      if(leaving||!event.isPrimary||event.button!==0)return;
      suppressClick=false;
      motion?.cancel();
      resetDrag();
      gesture={id:event.pointerId,x:event.clientX,y:event.clientY,dragging:false};
    };
    const swipeRatio=()=>container.classList.contains('study-immersive')?1:1.2;
    const swipeDirection=dx=>dx>0&&!undoButton?-1:1;
    card.onpointermove=event=>{
      if(gesture?.id!==event.pointerId)return;
      const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
      if(!gesture.dragging){
        if(Math.abs(dx)<8||Math.abs(dx)<=Math.abs(dy)*swipeRatio())return;
        gesture.dragging=true;
        flipMotion?.cancel();
        card.setPointerCapture(event.pointerId);
      }
      if(motionPreference.matches)return;
      const direction=swipeDirection(dx);
      const available=Boolean(deck[index+direction]);
      showAdjacent(direction);
      card.style.transform=position(available?dx:dx*.21);
    };
    card.onpointerup=event=>{
      if(gesture?.id!==event.pointerId)return;
      const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
      const swiped=Math.abs(dx)>=Math.min(75,card.offsetWidth*.18)&&Math.abs(dx)>Math.abs(dy)*swipeRatio();
      suppressClick=swiped||gesture.dragging;
      gesture=null;
      const direction=swipeDirection(dx);
      if(swiped&&deck[index+direction]){
        showAdjacent(direction);
        move(direction,dx);
      }else releaseDrag();
    };
    card.onpointercancel=()=>{gesture=null;releaseDrag()};
    if(previous)previous.onclick=()=>move(-1);
    if(undoButton)undoButton.onclick=undo;
    next.onclick=()=>move(1);
    shuffleButton.onclick=()=>{
      if(leaving||deck.length<2)return;
      motion?.cancel();
      resetDrag();
      const randomized=shuffle(deck);
      if(randomized.every((card,i)=>card===deck[i]))randomized.push(randomized.shift());
      if(undoButton)history.push({deck,index,exitSide:-1});
      deck=randomized;
      index=0;
      render();
      feedback.textContent='Cards shuffled';
      onShuffle?.();
    };
    let requestedNativeFullscreen=false;
    function setFullscreen(enabled){
      flipMotion?.cancel();
      container.classList.toggle('study-immersive',enabled);
      const label=enabled?'Exit fullscreen':'Fullscreen';
      fullscreenButton.textContent=enabled?'×':'⛶';
      fullscreenButton.setAttribute('aria-label',label);
      fullscreenButton.setAttribute('aria-pressed',String(enabled));
      fullscreenButton.title=label;
    }
    async function exitFullscreen(){
      if(document.fullscreenElement===container){
        try{await document.exitFullscreen()}catch{return}
      }
      setFullscreen(false);
    }
    fullscreenButton.onclick=()=>{
      if(container.classList.contains('study-immersive'))return exitFullscreen();
      setFullscreen(true);
      // The viewport layout stays available if native fullscreen is unavailable.
      if(document.fullscreenEnabled&&container.requestFullscreen){
        requestedNativeFullscreen=true;
        container.requestFullscreen().then(()=>{
          if(!container.classList.contains('study-immersive')&&document.fullscreenElement===container)return document.exitFullscreen();
        }).catch(()=>{requestedNativeFullscreen=false});
      }
    };
    container.addEventListener('fullscreenchange',()=>{
      if(requestedNativeFullscreen&&document.fullscreenElement!==container){
        requestedNativeFullscreen=false;
        setFullscreen(false);
      }
    });
    container.onkeydown=event=>{
      if(event.key==='Escape'&&container.classList.contains('study-immersive'))return exitFullscreen();
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
      event.preventDefault();
      if(event.key==='ArrowLeft'&&undoButton)undo();
      else move(event.key==='ArrowLeft'?-1:1);
    };
    render();
    window.scrollTo(0,0);
  }
};

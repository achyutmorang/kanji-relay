'use strict';
const trace=(()=>{
  let guides, remaining, drawerIds, candidates, prompt, replay;
  const eligible=cards=>cards.filter(c=>guides&&Object.hasOwn(guides,c.word));
  let loading;
  function load(){
    return loading??=(fetch('trace-strokes.json').then(r=>{
      if(!r.ok)throw Error('Could not load stroke guides');
      return r.json();
    }).then(data=>guides=data).catch(error=>{loading=null;throw error}));
  }
  function viewFor(id){
    if(!state.trace||state.phase==='lobby'||state.phase==='end')return state;
    const {choices,word,...visible}=state.trace;
    const playerViews=Object.fromEntries(Object.entries(state.players).map(([key,p])=>[key,{name:p.name,score:p.score,rank:p.rank,gain:p.gain,guessResult:key===id?p.guessResult:undefined,hint:key===id?p.hint:undefined}]));
    return {...state,players:playerViews,trace:id===state.trace.drawer?state.trace:visible};
  }
  function begin(){
    remaining=shuffle(eligible(pool));
    drawerIds=Object.keys(state.players);
    state.total=Math.min(remaining.length,state.count);
    state.game++;
    state.index=0;
    for(const p of Object.values(state.players))p.score=0;
    next();
  }
  function next(){
    if(Object.keys(state.players).length<2||state.index>=state.total){
      state.trace=null;
      state.phase='end';
      return broadcast();
    }
    const drawer=drawerIds.shift();
    if(!Object.hasOwn(state.players,drawer))return next();
    drawerIds.push(drawer);
    for(const p of Object.values(state.players))Object.assign(p,{rank:0,gain:0,guessResult:null,hint:null});
    candidates=remaining.slice(0,3);
    prompt=null;
    state.phase='traceChoose';
    state.trace={drawer,choices:candidates.map(c=>c.word),word:null,strokes:[],feedback:0};
    state.until=Date.now()+15000;
    timer=setTimeout(()=>choose(0),15000);
    broadcast();
  }
  function choose(index){
    if(!candidates[index])return;
    clearTimeout(timer);
    prompt=candidates[index];
    remaining=remaining.filter(c=>c.word!==prompt.word);
    state.trace.word=prompt.word;
    state.phase='traceDraw';
    state.until=Date.now()+seconds()*1000;
    timer=setTimeout(finish,seconds()*1000);
    broadcast();
  }
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function matches(points,guide){
    if(!guide||!Array.isArray(points)||points.length<2||points.length>200||
      !points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))return false;
    if(distance(points[0],guide[0])>.09||distance(points.at(-1),guide.at(-1))>.09)return false;
    const lengths=points.reduce((list,p,i)=>{if(i)list.push(list.at(-1)+distance(p,points[i-1]));return list},[0]);
    const length=lengths.at(-1);
    const guideLength=guide.slice(1).reduce((sum,p,i)=>sum+distance(p,guide[i]),0);
    if(length<guideLength*.55||length>guideLength*2.2)return false;
    let segment=1;
    return guide.every((p,i)=>{
      const target=length*i/(guide.length-1);
      while(lengths[segment]<target&&segment<points.length-1)segment++;
      const ratio=(target-lengths[segment-1])/(lengths[segment]-lengths[segment-1]||1);
      const a=points[segment-1],b=points[segment];
      return distance(p,[a[0]+(b[0]-a[0])*ratio,a[1]+(b[1]-a[1])*ratio])<=.1;
    });
  }
  function handle(id,msg){
    if(msg.game!==state.game||msg.index!==state.index||!state.trace)return;
    const t=state.trace;
    if(state.phase==='traceChoose'&&id===t.drawer&&msg.type==='traceChoose'&&Number.isInteger(msg.value)&&msg.value>=0&&msg.value<3)return choose(msg.value);
    if(state.phase!=='traceDraw')return;
    if(Date.now()>=state.until)return finish();
    if(id===t.drawer&&msg.type==='traceStroke'&&msg.stroke===t.strokes.length){
      if(matches(msg.value,guides[prompt.word][msg.stroke]))t.strokes.push(msg.value);
      t.feedback++;
      if(t.strokes.length===guides[prompt.word].length&&allGuessed())return finish();
      broadcast();
    }
    const p=state.players[id];
    if(id===t.drawer||p.rank)return;
    if(msg.type==='traceHint'&&!p.hint){
      const meaning=prompt.meaning.split(',')[0].trim();
      const masked=meaning.replace(/[a-z]+/gi,word=>word.length>1?word[0]+'＿'.repeat(word.length-1):'＿');
      p.hint=masked;
      return broadcast();
    }
    if(msg.type!=='traceGuess'||typeof msg.value!=='string'||msg.value.length>80)return;
    const guess=normalizeMeaning(msg.value);
    if(!guess)return;
    const meanings=prompt.meaning.split(',').map(normalizeMeaning);
    if(meanings.includes(guess)){
      p.guessResult='correct';
      p.rank=1+Object.values(state.players).filter(p=>p.rank).length;
      const points=100+([25,15,5][p.rank-1]||0);
      p.gain=p.hint?Math.floor(points/2):points;
      if(t.strokes.length===guides[prompt.word].length&&allGuessed())return finish();
    }else{
      p.guessResult=meanings.some(meaning=>closeGuess(guess,meaning))?'close':'wrong';
    }
    broadcast();
  }
  function closeGuess(guess,meaning){
    // Short words need exact spelling. Longer words allow one or two edits.
    if(meaning.length<4)return false;
    const limit=meaning.length>=8?2:1;
    if(Math.abs(guess.length-meaning.length)>limit)return false;
    const distances=Array.from({length:guess.length+1},(_,i)=>[i]);
    for(let j=1;j<=meaning.length;j++)distances[0][j]=j;
    for(let i=1;i<=guess.length;i++){
      for(let j=1;j<=meaning.length;j++){
        distances[i][j]=Math.min(distances[i-1][j]+1,distances[i][j-1]+1,
          distances[i-1][j-1]+Number(guess[i-1]!==meaning[j-1]));
        if(i>1&&j>1&&guess[i-1]===meaning[j-2]&&guess[i-2]===meaning[j-1]){
          distances[i][j]=Math.min(distances[i][j],distances[i-2][j-2]+1);
        }
      }
    }
    return distances[guess.length][meaning.length]<=limit;
  }
  function allGuessed(){return Object.entries(state.players).every(([key,p])=>key===state.trace.drawer||p.rank)}
  const normalizeMeaning=s=>s.normalize('NFKC').trim().toLowerCase().replace(/^(a|an|the)\s+/,'').replace(/[.!?]+$/,'').replace(/\s+/g,' ');
  function finish(){
    clearTimeout(timer);
    const t=state.trace;
    if(!t)return;
    state.phase='traceAnswer';
    if(prompt){
      t.answer={card:prompt,guide:guides[prompt.word]};
      const drawer=state.players[t.drawer];
      if(drawer)drawer.gain=25*Object.values(state.players).filter(p=>p.rank).length+(t.strokes.length===t.answer.guide.length?25:0);
      for(const p of Object.values(state.players))p.score+=p.gain;
    }
    delete t.choices;
    broadcast();
  }
  function disconnect(id){
    if(!state.trace||!['traceChoose','traceDraw'].includes(state.phase))return broadcast();
    if(id===state.trace.drawer||Object.keys(state.players).length<2)finish();
    else if(state.phase==='traceDraw'&&Object.entries(state.players).every(([key,p])=>key===state.trace.drawer||p.rank))finish();
    else broadcast();
  }
  function send(type,value,stroke){
    const message={type,value,stroke,game:state.game,index:state.index};
    if(host)handle(myId,message);else uplink.send(message);
  }
  function paint(canvas,paths,guide,ink){
    const ctx=canvas.getContext('2d');
    ctx.setTransform(canvas.width,0,0,canvas.height,0,0);
    ctx.clearRect(0,0,1,1);
    function line(points,color,width){
      if(!points?.length)return;
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for(const point of points.slice(1))ctx.lineTo(...point);
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap=ctx.lineJoin='round';ctx.stroke();
    }
    line([[.5,0],[.5,1]],'#ded6c5',.003);
    line([[0,.5],[1,.5]],'#ded6c5',.003);
    if(guide){
      for(const path of guide)line(path,'#e0d8c8',.024);
      const active=guide[paths.length];
      if(active){
        line(active,'#bf593d',.022);
        ctx.fillStyle='#bf593d';ctx.beginPath();ctx.arc(...active[0],.018,0,Math.PI*2);ctx.fill();
      }
    }
    for(const path of paths)line(path,'#172b3b',.03);
    line(ink,'#172b3b',.03);
  }
  function draw(){
    const t=state.trace,drawer=t.drawer===myId,shown=state.phase==='traceAnswer',choosing=state.phase==='traceChoose';
    const key=[state.game,state.index,state.phase].join('/');
    if($('tracePanel')?.dataset.round!==key){
      clearInterval(replay);
      const header='<div class="bar"><strong>Turn '+(state.index+1)+' / '+state.total+'</strong><span>'+state.players[myId].score+' pts</span></div>';
      const clock=shown?'':'<div id="clock" aria-label="Time remaining"></div>';
      let body='';
      if(choosing)body=drawer?'<h2>Choose a kanji</h2><div class="trace-controls">'+t.choices.map((w,i)=>'<button type="button" lang="ja" data-trace-choice="'+i+'">'+esc(w)+'</button>').join('')+'</div>':'<p>'+esc(state.players[t.drawer]?.name||'The drawer')+' is choosing a kanji.</p>';
      else if(shown)body=t.answer?'<h2 lang="ja">'+ruby(t.answer.card)+'</h2><p>'+esc(t.answer.card.meaning)+'</p><canvas class="trace-board" id="traceCanvas" width="640" height="640" aria-label="Kanji stroke replay"></canvas><button id="replayTrace" type="button">Replay stroke order</button>':'<p>The drawer left before choosing.</p>';
      else body='<h2>'+ (drawer?'Trace the kanji':'Guess the meaning')+'</h2><canvas class="trace-board '+(drawer?'draw-touch':'')+'" id="traceCanvas" width="640" height="640" aria-label="'+(drawer?'Trace from the red dot along the highlighted stroke':'Accepted strokes appear here')+'"></canvas>'+
        (drawer?'<p id="traceFeedback" role="status"></p>':'<form id="traceGuess"><input id="guessMeaning" aria-label="English meaning" placeholder="English meaning" maxlength="80" autocomplete="off" required><button class="cta">Guess</button></form><p id="traceFeedback" role="status"></p><button type="button" id="traceHint">Show meaning hint · Half points</button><p id="traceClue" role="status" hidden></p>');
      const result=shown&&state.players[myId].rank?'<p class="trace-correct">Correct · +'+state.players[myId].gain+' points</p>':'';
      app.innerHTML='<section class="panel" id="tracePanel" data-round="'+key+'">'+header+clock+result+body+'<div id="traceScores"></div>'+(shown?(host?button(state.index+1===state.total?'See results':'Next turn','next','cta'):'<p>Waiting for host…</p>'):'')+'<small>Stroke guides by <a href="https://kanjivg.tagaini.net/">KanjiVG</a> · CC BY-SA 3.0</small></section>';
      for(const choice of app.querySelectorAll('[data-trace-choice]'))choice.onclick=()=>send('traceChoose',Number(choice.dataset.traceChoice));
      if($('traceHint'))$('traceHint').onclick=()=>send('traceHint');
      const canvas=$('traceCanvas');
      if(shown&&t.answer){
        const path=t.answer.guide;
        paint(canvas,path);
        $('replayTrace').onclick=()=>{
          clearInterval(replay);
          let n=0;
          paint(canvas,[]);
          replay=setInterval(()=>{
            if(!canvas.isConnected||n>=path.length){clearInterval(replay);return}
            paint(canvas,path.slice(0,++n));
          },370);
        };
      }else if(drawer&&canvas){
        attachTouch(canvas,t.word);
      }
      if($('traceGuess'))$('traceGuess').onsubmit=e=>{
        e.preventDefault();e.stopPropagation();
        const input=$('guessMeaning');
        if(input.value.trim())send('traceGuess',input.value.trim());
      };
    }
    const feedback=$('traceFeedback'),mine=state.players[myId];
    if(feedback&&!drawer){
      const input=$('guessMeaning');
      const hint=$('traceHint'),clue=$('traceClue');
      if(mine.hint){
        clue.textContent='Meaning hint · '+mine.hint;
        clue.hidden=false;
      }
      hint.disabled=Boolean(mine.hint||mine.rank);
      feedback.dataset.result=mine.guessResult||'';
      if(mine.rank){
        feedback.textContent='Correct · +'+mine.gain+' points';
        input.disabled=true; $('traceGuess').querySelector('button').disabled=true;
      }else if(mine.guessResult)feedback.textContent=mine.guessResult==='close'?'Almost there · Check your spelling':'Wrong · Try another meaning';
    }
    if(state.phase==='traceDraw'&&$('traceCanvas'))$('traceCanvas').updateDrawing?.();
    if(state.phase==='traceDraw'&&!drawer)paint($('traceCanvas'),t.strokes);
    if(shown)$('traceScores').innerHTML=Object.values(state.players).sort((a,b)=>b.score-a.score).map(p=>line(esc(p.name),p.score+' pts'+(p.gain?' · +'+p.gain:''))).join('');
  }
  function attachTouch(canvas,word){
    let points=null,pointer,awaiting=-1,lastAccepted=0,lockout;
    let guide=guides?.[word];
    if(!guide)load().then(()=>{if(canvas.isConnected){guide=guides[word];canvas.updateDrawing()}}).catch(()=>{});
    canvas.updateDrawing=()=>{
      if(!guide){$('traceFeedback').textContent='Stroke guide unavailable.';return}
      if(points)return;
      const t=state.trace, rejected=awaiting>=0&&t.feedback!==awaiting&&t.strokes.length===lastAccepted;
      if(awaiting!==t.feedback)awaiting=-1;
      lastAccepted=t.strokes.length;
      paint(canvas,t.strokes,guide);
      $('traceFeedback').textContent=t.strokes.length===guide.length?'Complete! Give others time to guess.':(rejected?'Try again. Start at the dot and follow the line. ':'')+'Stroke '+(t.strokes.length+1)+' of '+guide.length;
    };
    const position=e=>{
      const r=canvas.getBoundingClientRect();
      const clamp=n=>Math.min(1,Math.max(0,n));
      return [clamp((e.clientX-r.left)/r.width),clamp((e.clientY-r.top)/r.height)];
    };
    canvas.onpointerdown=e=>{
      if(!guide||points||awaiting>=0||state.trace.strokes.length>=guide.length)return;
      canvas.setPointerCapture(e.pointerId);
      pointer=e.pointerId;points=[position(e)];
    };
    canvas.onpointermove=e=>{
      if(!points||pointer!==e.pointerId)return;
      const p=position(e);
      if(points.length<199&&distance(points.at(-1),p)>.003)points.push(p);
      paint(canvas,state.trace.strokes,guide,points);
    };
    canvas.onpointercancel=()=>{points=null;canvas.updateDrawing()};
    canvas.onpointerup=e=>{
      if(!points||pointer!==e.pointerId)return;
      points.push(position(e));
      const path=points, t=state.trace;
      points=null;awaiting=t.feedback;lastAccepted=t.strokes.length;
      clearTimeout(lockout);
      lockout=setTimeout(()=>{if(canvas.isConnected){awaiting=-1;canvas.updateDrawing()}},2000);
      send('traceStroke',path,t.strokes.length);
    };
  }
  return {load,eligible,viewFor,begin,next,handle,disconnect,draw};
})();

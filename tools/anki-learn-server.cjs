'use strict';

const {createHash}=require('node:crypto');
const {createServer}=require('node:http');
const {readFile}=require('node:fs/promises');
const {resolve,extname}=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const chapters=require('../chapters.json');

const host='127.0.0.1';
const port=8877;
const origin='http://'+host+':'+port;
const root='JAPANESE MASTER::Kanji Relay';
const ratings=new Set(['again','hard','good','easy']);
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.webp':'image/webp'};
const assets=new Set(['index.html','style.css','peer.js','qr.js','wanakana.min.js','fsrs.js','account.js','players.js',
  'shell.js','learn.js','anki-learn.js','trace.js','card-readings.js','study-feed.js','baba.js','game.js',
  'sw.js','chapters.json','trace-strokes.json','klee.ttf','wave.webp']);

// Match the permanent note IDs assigned by the Anki importer.
const cardsById=new Map(chapters.flatMap(chapter=>chapter.cards.map(card=>{
  const key=[chapter.id,card.word];
  if((chapter.part??1)>1)key.unshift(chapter.part);
  const id='KR-'+createHash('sha256').update(JSON.stringify(key)).digest('hex').slice(0,24);
  return [id,card];
})));

function problem(message,status){
  return Object.assign(new Error(message),{status});
}
function ankiProblem(error){
  const kind=error?.data?.type;
  if(kind==='conflict'||kind==='staleSession'||kind==='invalidState'){
    return problem('The Anki reviewer changed. Refresh the session before rating again.',409);
  }
  if(kind==='collectionUnavailable')return problem('Open your Kanji Relay profile in Anki Desktop.',503);
  return problem('Anki rejected the review request. Check the Anki Desktop window and refresh the session.',502);
}
async function anki(method,params={}){
  let response;
  try{
    const key=process.env.KANJI_RELAY_ANKI_KEY;
    response=await fetch('http://127.0.0.1:8765/api/v1',{
      method:'POST',headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(12000)
    });
  }catch{
    throw problem('AnkiConnect did not respond. Open Anki Desktop, enable AnkiConnect if needed, and refresh the session.',503);
  }
  if(response.status===401||response.status===403)throw problem('AnkiConnect denied access. Check the local API key in the companion setup.',503);
  if(!response.ok)throw problem('AnkiConnect’s /api/v1 endpoint is unavailable. Use a version that supports its reviewer API.',503);
  const {result,error}=await response.json();
  if(error)throw ankiProblem(error);
  return result;
}
async function complete(method,params){
  const {operationId}=await anki(method,params);
  const deadline=Date.now()+12000;
  do{
    const operation=await anki('operations.get',{operationId});
    if(operation.state==='succeeded')return operation.result;
    if(operation.state==='failed'||operation.state==='cancelled')throw ankiProblem(operation.error);
    await delay(100);
  }while(Date.now()<deadline);
  throw problem('Anki hasn’t confirmed completion. Refresh the session before trying again.',504);
}
const contains=(parent,name)=>typeof name==='string'&&(name===parent||name.startsWith(parent+'::'));

async function current(){
  const review=await anki('reviewer.get');
  if(!review.active)return null;
  if(!contains(root,review.card.deck.name)||review.card.homeDeck){
    throw problem('Open a regular Kanji Relay deck in Anki before reviewing here.',409);
  }
  const note=await anki('notes.get',{id:review.card.noteId});
  const card=cardsById.get(note.fields['Relay ID']);
  if(!card||!note.tags.includes('kanji_relay_managed')){
    throw problem('This Anki card has no matching Kanji Relay lesson. Update the lesson data or review the card in Anki.',409);
  }
  return {card,token:review.stateToken,side:review.side,
    answers:review.answers.filter(answer=>ratings.has(answer.rating)).map(({rating,label})=>({rating,label}))};
}
async function handleReview(action,input){
  if(action==='decks'){
    const decks=await anki('decks.list');
    return decks.filter(deck=>deck.kind==='normal'&&contains(root,deck.name)).map(({name})=>name);
  }
  if(action==='current')return current();
  if(action==='start'){
    if(!contains(root,input.deck))throw problem('Choose a Kanji Relay deck.',400);
    const deck=await anki('decks.get',{deck:{name:input.deck}});
    if(deck.kind!=='normal'||deck.name!==input.deck)throw problem('Choose a regular Kanji Relay deck.',400);
    await complete('application.navigate',{view:'review',deck:{id:deck.id}});
    return current();
  }
  if(action!=='reveal'&&action!=='rate')throw problem('Unknown review action.',404);
  const review=await current();
  if(!review||typeof input.token!=='string'||review.token!==input.token){
    throw problem('The Anki card changed. Refresh the session before rating again.',409);
  }
  if(action==='reveal'){
    if(review.side==='question')await anki('reviewer.showAnswer',{stateToken:review.token});
    return current();
  }
  if(review.side!=='answer'||!review.answers.some(({rating})=>rating===input.rating)){
    throw problem('Reveal the answer and choose one of the ratings offered by Anki.',400);
  }
  const saved=await complete('reviewer.answer',{stateToken:review.token,rating:input.rating});
  return {reviewId:saved.reviewId};
}

async function readInput(request){
  let body='';
  for await(const chunk of request){
    body+=chunk;
    if(body.length>4096)throw problem('Request is too large.',413);
  }
  try{
    const input=JSON.parse(body);
    if(input&&typeof input==='object'&&!Array.isArray(input))return input;
  }catch{}
  throw problem('Invalid review request.',400);
}

let pending=Promise.resolve();
const server=createServer(async (request,response)=>{
  const send=(status,value)=>response.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(value));
  response.setHeader('X-Content-Type-Options','nosniff');
  response.setHeader('Cross-Origin-Resource-Policy','same-origin');
  response.setHeader('X-Frame-Options','DENY');
  try{
    if(request.headers.host!==host+':'+port)throw problem('Use the companion’s loopback address.',403);
    const path=new URL(request.url,origin).pathname;
    if(request.method==='POST'&&path.startsWith('/anki-review/')){
      if(request.headers.origin!==origin||request.headers['content-type']!=='application/json'){
        throw problem('Open the Kanji Relay companion in this browser.',403);
      }
      const input=await readInput(request);
      const operation=pending.then(()=>handleReview(path.slice('/anki-review/'.length),input));
      pending=operation.catch(()=>{});
      return send(200,{result:await operation});
    }
    const asset=path==='/'?'index.html':path.slice(1);
    if(request.method!=='GET'||!assets.has(asset))throw problem('Page not found.',404);
    const data=await readFile(resolve(__dirname,'..',asset));
    response.writeHead(200,{'Content-Type':types[extname(asset)],'Cache-Control':'no-cache'}).end(data);
  }catch(error){
    if(!error.status)console.error(error);
    send(error.status||500,{error:error.status?error.message:'The Kanji Relay companion could not complete the request.'});
  }
});
server.listen(port,host,()=>console.log('Kanji Relay with Anki scheduling is available at '+origin+'/#Learn'));

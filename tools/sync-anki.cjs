'use strict';

const {createHash}=require('node:crypto');
const {readFile}=require('node:fs/promises');
const path=require('node:path');
const {names,studyGlyphs}=require('../card-readings.js');
const chapters=require('../chapters.json');

const parent='JAPANESE MASTER';
const root=parent+'::Kanji Relay';
const model='Kanji Relay Flashcard';
const mediaName='_kanji_relay_klee_semibold.ttf';
const tag='kanji_relay_managed';
const fields=['Relay ID','Kanji','Front glyphs','Back glyphs','English meaning'];

const template={
  Name:'Kanji → Reading and Meaning',
  Front:'<main class="relay-card"><div class="relay-word" lang="ja">{{Front glyphs}}</div></main>',
  Back:'<main class="relay-card"><div class="relay-word" lang="ja">{{Back glyphs}}<div class="relay-meaning">{{English meaning}}</div></div></main>'
};
const css=`
@font-face { font-family: "Klee One Relay"; src: url("_kanji_relay_klee_semibold.ttf") format("truetype"); font-weight: 600; }
.card { background: #f8f4e9; color: #172b3b; margin: 0; padding: 10px; text-align: center; font-family: system-ui, sans-serif; }
.relay-card { box-sizing: border-box; position: relative; min-height: calc(100vh - 20px); background: #fffaf0; border: 1px solid #b7c0c9; border-radius: 20px; }
.relay-word { position: absolute; top: 50%; left: 15px; right: 15px; transform: translateY(-50%); font: 600 clamp(2.3rem, 13vw, 6.5rem)/1.3 "Klee One Relay", "Hiragino Mincho ProN", serif; }
.relay-character { position: relative; display: inline-block; vertical-align: baseline; }
.relay-furigana { position: absolute; bottom: calc(100% + 2px); left: 50%; transform: translateX(-50%); white-space: nowrap; font: 750 clamp(.9rem, 3.9vw, 1.6rem)/1.2 system-ui, sans-serif; }
.relay-meaning { position: absolute; top: calc(100% + clamp(16px, 4vh, 34px)); left: 0; right: 0; font: 500 clamp(1rem, 4vw, 1.45rem)/1.4 system-ui, sans-serif; }
.nightMode.card, .night_mode .card { background: #22272c; color: #f1e9db; }
.nightMode .relay-card, .night_mode .relay-card { background: #303840; border-color: #64717a; }
`;
const escapeHtml=value=>value.replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));

async function anki(action,params={}){
  const response=await fetch('http://127.0.0.1:8765',{
    method:'POST',body:JSON.stringify({action,version:6,params}),signal:AbortSignal.timeout(120000)
  });
  if(!response.ok)throw new Error(action+' failed with HTTP '+response.status);
  const {error,result}=await response.json();
  if(error)throw new Error(action+': '+error);
  return result;
}

function lessonDeck(chapter){
  const number=chapter.id==='extra'?'00':String(chapter.id).padStart(2,'0');
  if(!/^\d+$/.test(number))throw new Error('Unexpected lesson ID '+chapter.id);
  return root+'::L'+number+'-'+(names[chapter.id]||chapter.title);
}

function noteFor(chapter,card){
  const id='KR-'+createHash('sha256').update(JSON.stringify([chapter.id,card.word])).digest('hex').slice(0,24);
  const glyphs=studyGlyphs(card);
  const render=annotate=>glyphs.map(part=>'<span class="relay-character">'+escapeHtml(part.glyph)+
    (annotate&&part.reading?'<span class="relay-furigana">'+escapeHtml(part.reading)+'</span>':'')+'</span>').join('');
  return {
    deckName:lessonDeck(chapter),modelName:model,tags:[tag],
    fields:{
      'Relay ID':id,'Kanji':escapeHtml(card.word),'Front glyphs':render(false),
      'Back glyphs':render(true),'English meaning':escapeHtml(card.meaning)
    }
  };
}

async function sync(dryRun){
  const deckNames=await anki('deckNames');
  if(!deckNames.includes(parent))throw new Error('Open the Anki profile that contains '+parent+'.');
  const notes=chapters.flatMap(chapter=>chapter.cards.map(card=>noteFor(chapter,card)));
  const keys=new Set(notes.map(note=>note.fields['Relay ID']));
  if(keys.size!==notes.length)throw new Error('Duplicate lesson and word combinations in chapters.json.');
  const noteTypes=await anki('modelNames');
  const hasModel=noteTypes.includes(model);
  if(hasModel){
    const existingFields=await anki('modelFieldNames',{modelName:model});
    if(JSON.stringify(existingFields)!==JSON.stringify(fields))throw new Error('The existing note type has an unexpected field layout.');
  }
  const existingIds=hasModel?await anki('findNotes',{query:'tag:'+tag+' note:"'+model+'"'}):[];
  const existing=existingIds.length?await anki('notesInfo',{notes:existingIds}):[];
  const byKey=new Map();
  for(const note of existing){
    const key=note.fields['Relay ID'].value;
    if(byKey.has(key))throw new Error('Duplicate managed note ID '+key+' in Anki.');
    byKey.set(key,note);
  }
  const additions=notes.filter(note=>!byKey.has(note.fields['Relay ID']));
  const changes=notes.filter(note=>{
    const prior=byKey.get(note.fields['Relay ID']);
    return prior&&fields.some(field=>prior.fields[field].value!==note.fields[field]);
  });
  const unchanged=notes.length-additions.length-changes.length;
  const totals=Object.fromEntries(chapters.map(chapter=>[lessonDeck(chapter),chapter.cards.length]));
  console.log(JSON.stringify({dryRun,add:additions.length,update:changes.length,unchanged,decks:totals},null,2));
  if(dryRun)return;

  if(!hasModel){
    await anki('createModel',{modelName:model,inOrderFields:fields,css,isCloze:false,cardTemplates:[template]});
  }
  const stored=await anki('getMediaFilesNames',{pattern:mediaName});
  if(!stored.includes(mediaName)){
    const font=await readFile(path.join(__dirname,'..','klee.ttf'));
    await anki('storeMediaFile',{filename:mediaName,data:font.toString('base64')});
  }
  for(const deck of Object.keys(totals))await anki('createDeck',{deck});
  if(additions.length){
    const ids=await anki('addNotes',{notes:additions});
    if(ids.length!==additions.length||ids.some(id=>typeof id!=='number')){
      throw new Error('Some notes could not be added. Re-run with --dry-run to see which notes remain.');
    }
  }
  for(const note of changes){
    const id=byKey.get(note.fields['Relay ID']).noteId;
    await anki('updateNoteFields',{note:{id,fields:note.fields}});
  }
  for(const [deck,expected] of Object.entries(totals)){
    const cards=await anki('findCards',{query:'deck:"'+deck+'" tag:'+tag});
    if(cards.length!==expected)throw new Error(deck+' has '+cards.length+' managed cards, expected '+expected+'.');
  }
  console.log('Verified '+notes.length+' Anki cards across '+Object.keys(totals).length+' lesson decks.');
}

const args=process.argv.slice(2);
if(args.some(arg=>arg!=='--dry-run')){
  console.error('Usage: node tools/sync-anki.cjs [--dry-run]');
  process.exitCode=1;
}else sync(args.includes('--dry-run')).catch(error=>{
  console.error(error.message);
  process.exitCode=1;
});

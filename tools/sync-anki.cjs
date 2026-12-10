'use strict';

const {createHash}=require('node:crypto');
const {names,studyGlyphs}=require('../card-readings.js');
const chapters=require('../chapters.json');

const parent='JAPANESE MASTER';
const root=parent+'::Kanji Relay';
const model='Kanji Relay Flashcard';
const tag='kanji_relay_managed';
const fields=['Relay ID','Kanji','Front glyphs','Back glyphs','English meaning'];

const template={
  Name:'Kanji → Reading and Meaning',
  Front:'<main class="relay-card"><div class="relay-center"><div class="relay-word" lang="ja">{{Front glyphs}}</div></div></main>',
  Back:'<main class="relay-card"><div class="relay-center"><div class="relay-word" lang="ja">{{Back glyphs}}</div><div class="relay-meaning">{{English meaning}}</div></div></main>'
};
const css=`
.card {
  background: #fff;
  color: #1b1b1b;
  margin: 0;
  padding: 0;
  text-align: center;
  font-family: system-ui, sans-serif;
}
html:has(.relay-card), body.card:has(.relay-card), #qa:has(.relay-card) {
  margin: 0 !important;
  padding: 0 !important;
}
.relay-card {
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  padding-inline: 16px;
}
.relay-center {
  position: relative;
  width: min(100%, 38rem);
}
.relay-word {
  font: 400 clamp(2.375rem, 11vw, 3rem)/1.3 Arial, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif;
  overflow-wrap: anywhere;
  text-align: center;
}
.relay-character { position: relative; display: inline-block; vertical-align: baseline; }
.relay-furigana {
  position: absolute;
  bottom: calc(100% + 2px);
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  font: 700 clamp(.95rem, 3.8vw, 1.4rem)/1.2 Arial, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif;
  -webkit-text-stroke: .2px currentColor;
}
.relay-meaning {
  position: absolute;
  top: calc(100% + clamp(1.2rem, 5vw, 2rem));
  inset-inline: 0;
  font: 400 clamp(1rem, 4.3vw, 1.35rem)/1.4 system-ui, sans-serif;
}
.nightMode.card, .night_mode .card { background: #1f2022; color: #f4f4f4; }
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

async function sync(dryRun,applyStyle){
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
  if(hasModel&&applyStyle){
    const existing=await anki('modelTemplates',{modelName:model});
    if(!Object.hasOwn(existing,template.Name))throw new Error('The Kanji Relay card template was renamed.');
    await anki('updateModelTemplates',{model:{name:model,templates:{
      [template.Name]:{Front:template.Front,Back:template.Back}
    }}});
    await anki('updateModelStyling',{model:{name:model,css}});
    const actual=await anki('modelStyling',{modelName:model});
    if(actual.css.trim()!==css.trim())throw new Error('Anki did not save the expected style.');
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
if(args.some(arg=>!['--dry-run','--apply-style'].includes(arg))){
  console.error('Usage: node tools/sync-anki.cjs [--dry-run] [--apply-style]');
  process.exitCode=1;
}else sync(args.includes('--dry-run'),args.includes('--apply-style')).catch(error=>{
  console.error(error.message);
  process.exitCode=1;
});

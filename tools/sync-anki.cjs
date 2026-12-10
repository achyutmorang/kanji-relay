'use strict';

const {createHash}=require('node:crypto');
const {readFile}=require('node:fs/promises');
const {homedir}=require('node:os');
const path=require('node:path');
const {names,studyGlyphs}=require('../card-readings.js');
const chapters=require('../chapters.json');

const parent='JAPANESE MASTER';
const root=parent+'::Kanji Relay';
const model='Kanji Relay Flashcard';
const tag='kanji_relay_managed';
const glyphDir=process.env.KANJI_RELAY_GLYPHS||path.join(homedir(),'Library','Application Support','Kanji Relay','anki-glyphs');
const fields=['Relay ID','Kanji','Front glyphs','Back glyphs','English meaning'];

const template={
  Name:'Kanji → Reading and Meaning',
  Front:'<main class="relay-card"><div class="relay-word" lang="ja">{{Front glyphs}}</div></main>',
  Back:'<main class="relay-card"><div class="relay-word" lang="ja">{{Back glyphs}}</div><div class="relay-meaning">{{English meaning}}</div></main>'
};
const css=`
.card {
  background: #fff;
  color: #1b1b1b;
  margin: 0;
  padding: 16px;
  text-align: center;
  font-family: system-ui, sans-serif;
}
.relay-card {
  max-width: 38rem;
  margin: 0 auto;
  padding: clamp(2.25rem, 9vw, 3rem) .25rem 1rem;
}
.relay-word {
  font: 700 clamp(2.3rem, 12.5vw, 5rem)/1.25 "YuKyokasho Yoko", "Hiragino Sans", sans-serif;
  overflow-wrap: anywhere;
}
.relay-character { position: relative; display: inline-block; vertical-align: bottom; }
.relay-glyph { display: block; width: 100%; max-width: none; height: 1.25em; max-height: none; margin: 0; }
.nightMode .relay-glyph, .night_mode .relay-glyph { filter: invert(1); }
.relay-furigana {
  position: absolute;
  bottom: calc(100% + 2px);
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  font: 700 clamp(.95rem, 3.8vw, 1.4rem)/1.2 "YuKyokasho Yoko", "Hiragino Sans", sans-serif;
  -webkit-text-stroke: .2px currentColor;
}
.relay-meaning {
  margin-top: clamp(1.2rem, 5vw, 2rem);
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

function noteFor(chapter,card,assets){
  const id='KR-'+createHash('sha256').update(JSON.stringify([chapter.id,card.word])).digest('hex').slice(0,24);
  const glyphs=studyGlyphs(card);
  const render=annotate=>glyphs.map(part=>{
    const image=assets[part.glyph];
    if(!image||!/^kr-yukyokasho-[0-9a-f]{20}\.png$/.test(image.filename)||
      !Number.isFinite(image.widthEm)||image.widthEm<=0)throw new Error('Missing or invalid rendered glyph: '+part.glyph);
    const alt=escapeHtml(part.glyph);
    return '<span class="relay-character" style="width:'+image.widthEm+'em">'+
      '<img class="relay-glyph" src="'+image.filename+'" alt="'+alt+'">'+
      (annotate&&part.reading?'<span class="relay-furigana">'+escapeHtml(part.reading)+'</span>':'')+'</span>';
  }).join('');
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
  const {font,glyphs}=JSON.parse(await readFile(path.join(glyphDir,'manifest.json'),'utf8'));
  if(font!=='YuKyo_Yoko-Bold')throw new Error('Render the Anki assets with the YuKyokasho Yoko Bold font first.');
  const notes=chapters.flatMap(chapter=>chapter.cards.map(card=>noteFor(chapter,card,glyphs)));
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

  const referencedFiles=new Set(notes.flatMap(note=>
    [...note.fields['Front glyphs'].matchAll(/src="(kr-yukyokasho-[0-9a-f]{20}\.png)"/g)].map(match=>match[1])));
  const existingFiles=new Set(await anki('getMediaFilesNames',{pattern:'kr-yukyokasho-*.png'}));
  for(const filename of referencedFiles){
    if(existingFiles.has(filename))continue;
    const data=await readFile(path.join(glyphDir,filename));
    if(!filename.includes(createHash('sha256').update(data).digest('hex').slice(0,20)))throw new Error('Rendered media checksum mismatch: '+filename);
    await anki('storeMediaFile',{filename,data:data.toString('base64')});
  }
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

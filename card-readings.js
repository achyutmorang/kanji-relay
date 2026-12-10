'use strict';

const names={'7':'Nature’s Symbols','8':'A World of Opposites','9':'Life in Motion','extra':'Hidden Vocabulary'};

// Numeric spellings such as 1月 carry readings over the digit and the kanji.
const rubyBase=/[\p{Script=Han}0-9]/u;

function wordReadings(card){
  if(card.kanaGroups){
    return card.kanaGroups.reduce((prefixes,{reading})=>
      prefixes.flatMap(prefix=>reading.split('、').map(part=>prefix+part)), ['']);
  }
  const parts=card.readings.filter(r=>r.kind.startsWith('Kana')).map(r=>r.value);
  if(!parts.length)return [];
  if(card.word==='大人')return ['おとな'];
  return [[...card.word].map(ch=>rubyBase.test(ch)?parts.shift():ch).join('')];
}
function reading(card){
  return wordReadings(card)[0]||'';
}
// Display common readings from the chapter cards. Answer checking keeps its full list.
const mainReadings={
  牛:['ギュウ','うし'], 馬:['バ','うま'], 魚:['ギョ','さかな','うお'],
  貝:['バイ','かい'], 雨:['ウ','あめ'], 天:['テン','あめ'], 気:['キ','ケ','いき'],
  車:['シャ','くるま'], 門:['モン','かど'], 午:['ゴ','うま'],
  大:['ダイ','タイ','おおきい'], 小:['ショウ','ちいさい'],
  高:['コウ','たかい'], 安:['アン','やすい'], 新:['シン','あたらしい'],
  古:['コ','ふるい'], 長:['チョウ','ながい'], 多:['タ','おおい'],
  少:['ショウ','すくない','すこし'], 早:['ソウ','はやい'],
  行:['コウ','いく','おこなう'], 来:['ライ','くる'], 食:['ショク','たべる','くう'],
  見:['ケン','みる','みえる'], 入:['ニュウ','はいる','いれる'],
  出:['シュツ','でる','だす'], 立:['リツ','たつ','たてる'], 書:['ショ','かく'],
  言:['ゲン','ゴン','いう'], 飲:['イン','のむ'], 空:['クウ','そら','あく'],
  人:['ジン','ニン','ひと'], 上:['ジョウ','うえ','あげる'], 絵:['エ','カイ'],
  手:['シュ','て'], 足:['ソク','あし','たりる'], 木:['ボク','モク','き'],
  中:['チュウ','なか'], 目:['モク','め'], 口:['コウ','ク','くち']
};
function displayReadings(card){
  const readings=wordReadings(card);
  if(readings.length)return readings;
  if(card.preferredReadings)return card.preferredReadings;
  if(Object.hasOwn(mainReadings,card.word))return mainReadings[card.word];
  const variants=kind=>[...new Set(card.readings.filter(entry=>entry.kind.startsWith(kind))
    .flatMap(entry=>entry.value.split('、'))
    .map(value=>value.trim())
    .filter(value=>value&&!value.includes('-')&&value!=='None listed')
    .map(value=>kind==='On'?value.split('（')[0]:value.replace(/[（）]/g,'')))];
  const [on,...otherOn]=variants('On');
  const [kun,...otherKun]=variants('Kun');
  return [on,kun,...otherOn,...otherKun].filter(Boolean).slice(0,3);
}
function studyGlyphs(card){
  if(card.kanaGroups)return card.kanaGroups;
  const readings=card.readings.filter(entry=>entry.kind.startsWith('Kana')).map(entry=>entry.value);
  if(!readings.length)return [{glyph:card.word,reading:displayReadings(card).join('、')}];
  if(card.word==='大人')return [{glyph:card.word,reading:'おとな'}];
  return [...card.word].map(glyph=>({
    glyph,
    reading:rubyBase.test(glyph)?readings.shift():''
  }));
}

if(typeof module!=='undefined'&&module.exports)module.exports={names,studyGlyphs};

'use strict';
const players=(()=>{
  const avatars=['🥷','🦊','🐱','🐉','👺','🐼','🗻','🌸','🎎','👹'];
  const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'});
  let profile,ready=false,last='',winGame,loading=false;
  const cache=()=>account.key('relay.player');
  const identity=()=>profile?avatars[profile.avatar]+' '+profile.name:account.user?'Player':'Guest';
  function paint(){
    const el=document.querySelector('.identity span');
    if(el)el.textContent=identity();
    if($('nickname')&&!$('nickname').value&&profile)$('nickname').value=profile.name;
  }
  async function init(){
    if(loading)return;
    loading=true;
    profile=JSON.parse(localStorage.getItem(cache())||'null');paint();
    try{
      if(account.user){
        profile=await account.loadProfile();
        if(profile)localStorage.setItem(cache(),JSON.stringify(profile));
      }
      ready=true;paint();
      if(account.user&&!profile&&!invite&&screen==='Learn'&&$('setup'))navigate('Settings');
      else if(screen==='Settings')editor();
      publish();
    }catch{if(screen==='Settings')editor()}
    finally{loading=false}
  }
  function summary(p){
    const date=today(),d=new Date(date);
    d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
    const week=d.toISOString().slice(0,10),month=date.slice(0,7);
    const cards=Object.values(JSON.parse(localStorage.getItem(account.key('relay.study.1'))||'{}'));
    const score=start=>{
      let xp=0,mastery=0,wins=0;
      for(const c of cards){
        for(const [day,points] of Object.entries(c.awards||{}))if(day>=start)xp+=points;
        if(c.card.state===2&&(c.mastered||c.first)>=start)mastery++;
      }
      for(const [day,n] of Object.entries(p.wins||{}))if(day>=start)wins+=n;
      return [xp,mastery,wins];
    };
    return {name:p.name,avatar:p.avatar,kanji:p.kanji,week,month,weekly:score(week),monthly:score(month+'-01'),total:score('')};
  }
  function publish(){
    if(!ready||!account.user||!profile?.visible)return;
    const row=summary(profile),key=JSON.stringify(row);
    if(key===last)return;
    last=key;
    account.publishScore(profile.handle,row).catch(()=>{last='';if($('sync'))$('sync').textContent='Rankings update pending'});
  }
  function award(entry,prior,good){
    const day=today();
    entry.awards={...prior?.awards};
    if(good&&!entry.awards[day])entry.awards[day]=prior?.card.state===2?15:10;
    entry.mastered=entry.card.state===2?(prior?.mastered||day):'';
  }
  async function win(game){
    if(game===winGame||!ready||!profile)return;
    winGame=game;
    const day=today();
    if(account.user)try{await account.win(day)}catch{return}
    profile.wins??={};profile.wins[day]=(profile.wins[day]||0)+1;
    localStorage.setItem(cache(),JSON.stringify(profile));publish();
  }
  function editor(){
    $('playerForm')?.remove();
    const p=profile||{name:'',kanji:'',avatar:0},signed=!!account.user;
    const [xp,mastery,wins]=summary(p).total;
    $('setup').insertAdjacentHTML('afterbegin','<form id="playerForm"><h2>Player profile</h2><p>Level '+(1+Math.floor(xp/250))+' · '+xp+' XP · '+mastery+' in review · '+wins+' wins</p>'+
      '<label for="gameName">Gaming name</label><input id="gameName" required maxlength="18" value="'+esc(p.name)+'" placeholder="KanjiNinja">'+
      (signed?'<label for="handle">Permanent username</label><input id="handle" required pattern="[A-Za-z0-9_]{3,20}" maxlength="20" value="'+esc(p.handle||'')+'" '+(p.handle?'readonly':'')+'><small>3–20 letters, numbers or underscores. Case insensitive.</small>':'<small>Sign in to reserve a username and join rankings.</small>')+
      '<label for="avatar">Avatar</label><select id="avatar">'+avatars.map((a,i)=>'<option value="'+i+'" '+(p.avatar===i?'selected':'')+'>'+a+'</option>').join('')+'</select><label for="favorite">Favourite kanji (optional)</label><input id="favorite" value="'+esc(p.kanji)+'" maxlength="2" placeholder="夢">'+
      (signed?'<label><input type="checkbox" id="publicRank" '+(p.visible?'checked':'')+'> Show my gaming name, username, avatar, favourite kanji and scores publicly</label>':'')+
      '<button class="cta" id="savePlayer">Save profile</button><p id="profileStatus" role="status"></p></form>');
    if(!ready){$('savePlayer').disabled=true;$('profileStatus').textContent='Waiting for profile connection. Reload to retry.'}
    $('playerForm').onsubmit=async e=>{
      e.preventDefault();
      const msg=$('profileStatus'),save=$('savePlayer');
      const draft={name:$('gameName').value.trim(),avatar:Number($('avatar').value),kanji:$('favorite').value.trim(),visible:!!$('publicRank')?.checked};
      if(!draft.name||!/^\p{Script=Han}?$/u.test(draft.kanji))return msg.textContent='Enter a name and at most one kanji.';
      if(signed)draft.handle=$('handle').value.toLowerCase();
      save.disabled=true;msg.textContent='Saving…';
      try{
        const next={...profile,...draft};
        if(signed)await account.saveProfile(draft,profile,summary(next));
        profile=next;localStorage.setItem(cache(),JSON.stringify(profile));paint();
        if(signed&&$('handle'))$('handle').readOnly=true;
        msg.textContent='Profile saved.';
      }catch(err){msg.textContent=err.code==='permission-denied'?'Username unavailable or access denied. Try a different handle.':'Could not save. Check your connection.'}
      finally{save.disabled=false}
    };
  }
  async function rankings(){
    app.innerHTML='<section class="report" id="setup"><h2>Rankings</h2><p>Community scores · Japan time</p><div class="row"><select aria-label="Category" id="category"><option>Learning XP</option><option>Mastery</option><option>Battle wins</option></select><select aria-label="Period" id="period"><option value="weekly">This week</option><option value="monthly">This month</option><option value="total">All time</option></select></div><p id="rankingHelp"></p><div id="leaders">Loading…</div><button id="editPlayer">Player settings</button></section>';
    $('editPlayer').onclick=()=>navigate('Settings');
    const target=$('leaders');
    try{
      const rows=await account.board();
      if(!target.isConnected)return;
      const {week,month}=summary(profile||{});
      function render(){
        const idx=$('category').selectedIndex,k=$('period').value;
        $('rankingHelp').textContent=['10 XP for a correct learning or relearning answer, 15 for a scheduled review. Once per word per day. Weeks start Monday.','Words currently in regular review that entered it during this period.','Outright multiplayer wins. Draws do not count.'][idx];
        const sorted=rows.map(r=>({...r,points:(k==='weekly'&&r.week!==week||k==='monthly'&&r.month!==month)?0:r[k][idx]})).sort((a,b)=>b.points-a.points||a.handle.localeCompare(b.handle));
        let rank=0;
        const me=sorted.findIndex(r=>r.handle===profile?.handle);
        const gap=me>0?sorted[0].points-sorted[me].points:0;
        const message=gap>0?'<p>'+gap+' '+['XP','words','wins'][idx]+' behind first place.</p>':'';
        target.innerHTML=message+sorted.map((r,i)=>{
          if(!i||r.points!==sorted[i-1].points)rank=i+1;
          return '<div class="rank '+(profile?.handle===r.handle?'mine':'')+'"><bdi>'+(['🥇','🥈','🥉'][rank-1]||rank)+'</bdi><span>'+ (avatars[r.avatar]||'')+' '+esc(r.name)+' '+esc(r.kanji)+'<small>@'+esc(r.handle)+'</small></span><strong>'+r.points+'</strong></div>';
        }).join('')||'<p>No public players yet. Join from Settings.</p>';
      }
      $('category').onchange=$('period').onchange=render;render();
    }catch{target.textContent='Rankings unavailable. Reconnect and try again.'}
  }
  return {init,editor,rankings,award,publish,win,get name(){return profile?.name||''}};
})();

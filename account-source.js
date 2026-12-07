import {initializeApp} from 'firebase/app';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'firebase/auth';
import {getFirestore,doc,onSnapshot,setDoc} from 'firebase/firestore';
const project=initializeApp({apiKey:'AIzaSyD33AHi5SFAw5lMvVzCLAWXS8kHWo6gZdw',authDomain:'kanji-relay.firebaseapp.com',projectId:'kanji-relay',appId:'1:431170154515:web:385cb6333be91bff298fe6'});
const auth=getAuth(project),db=getFirestore(project);
let ref,stop;
function status(text){
  account.status=text;
  const el=document.getElementById('sync');
  if(el)el.textContent=text;
}
function local(){return JSON.parse(localStorage.getItem(account.key('relay.study.1'))||'{}')}
function sync(){
  ref=doc(db,'learners',account.user.uid);
  status('Connecting…');
  stop=onSnapshot(ref,{includeMetadataChanges:true},snapshot=>{
    if(snapshot.metadata.hasPendingWrites)return;
    const remote=snapshot.data()?.cards||{},merged=local(),pending={};
    for(const [word,item] of Object.entries(remote)){
      if(!merged[word]||item.updated>= (merged[word].updated||0))merged[word]=item;
    }
    localStorage.setItem(account.key('relay.study.1'),JSON.stringify(merged));
    study.refresh();
    if(document.getElementById('navLearn'))dashboard();
    if(snapshot.metadata.fromCache)return status('Offline · saved locally');
    for(const [word,item] of Object.entries(merged))if(!remote[word]||item.updated>remote[word].updated)pending[word]=item;
    if(Object.keys(pending).length)upload(pending);else status('Learning progress synced');
  },()=>status('Sync unavailable · saved locally'));
}
function upload(cards){
  status('Sync pending · saved locally');
  setDoc(ref,{cards},{merge:true}).catch(()=>status('Sync unavailable · saved locally'));
}
window.account={
  user:null,status:'Guest · saved on this device',
  key(k){return this.user?k+'.'+this.user.uid:k},
  save(word,item){if(this.user)upload({[word]:item})},
  async login(){await signInWithPopup(auth,new GoogleAuthProvider())},
  async logout(){stop?.();await signOut(auth)},
  boot(){
    let initialized=false;
    onAuthStateChanged(auth,user=>{
      if(initialized&&this.user?.uid!==user?.uid&&this.user)return location.reload();
      initialized=true;this.user=user;
      if(!user)return sessionStorage.getItem('relayGuest')?enter():welcome();
      sessionStorage.removeItem('relayGuest');
      const guest=JSON.parse(localStorage.getItem('relay.study.1')||'{}');
      const flag=this.key('relay.imported');
      if(Object.keys(guest).length&&!localStorage.getItem(flag)){
        if(confirm('Copy guest learning progress to this Google account? Existing account reviews take priority.')){
          const merged=local();
          for(const [word,item] of Object.entries(guest))merged[word]??={...item,updated:0};
          localStorage.setItem(this.key('relay.study.1'),JSON.stringify(merged));
        }
        localStorage.setItem(flag,'1');
      }
      enter();sync();
    });
  }
};

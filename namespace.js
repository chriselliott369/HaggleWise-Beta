/* DEV11 staging candidate. Legacy keys are never written or removed. */
window.hwNamespace=(()=>{
 const keys=['holidayV6','holidayRatesV5','turkeyLastLiveRefreshV4','hagglewise121','hagglewise122trips','hagglewise122manual','holidayV5'];
 const old=id=>'hw-b6-user:'+id+':',next=id=>'hw-b37-user:'+id+':',marker=id=>next(id)+'migration-complete-v3';
 const snapshot=(storage,prefix)=>Object.fromEntries(Object.keys(storage).filter(k=>k.startsWith(prefix)).sort().map(k=>[k.slice(prefix.length),storage.getItem(k)]));
 const records=s=>Object.fromEntries(keys.map(k=>[k,s[k]??null]));
 const encode=s=>JSON.stringify(s);
 const same=(s,t)=>Object.keys(s).length===Object.keys(t).length&&Object.keys(s).every(k=>Object.hasOwn(t,k)&&s[k]===t[k]);
 async function fingerprint(s){if(!globalThis.crypto?.subtle)throw Error('Secure browser connection required');const bytes=new TextEncoder().encode(encode(s));const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));return JSON.stringify({format:3,length:bytes.length,sha256:Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')});}
 let account=null,baseline=null,baselineMarker=null,blocked=false,notify=null;
 function stop(){if(!blocked){blocked=true;try{notify?.()}catch{}}return false;}
 function allows(id){if(account===null)return true;if(blocked||id!==account)return false;try{return localStorage.getItem(marker(id))===baselineMarker&&same(baseline,snapshot(localStorage,old(id)))||stop()}catch{return stop()}}
 async function prepare(id,owns,valid,onBlocked){
  if(typeof id!=='string'||!id||id.includes(':')||!owns())throw Error('Account or editing lock changed');
  if(account!==null)throw Error('Migration already attempted');
  const s=snapshot(localStorage,old(id)),prior=localStorage.getItem(marker(id)),fp=await fingerprint(s);
  const check=()=>{if(!owns()||!same(s,snapshot(localStorage,old(id))))throw Error('Legacy records or account changed');};
  check();
  if(localStorage.getItem(marker(id))!==prior)throw Error('Migration marker changed');
  if(prior!==null){if(prior!==fp)throw Error('Older version changed records');}
  else{
   if(Object.hasOwn(s,'restore-journal-v1')||Object.hasOwn(s,'cloud-inflight-v1'))throw Error('Legacy recovery or sync needs review');
   if(!valid(records(s)))throw Error('Legacy records need recovery');
   const known=new Set([...keys,'cloud-base-v1','cloud-repair-hold','cloud-last-success-v1','cloud-restore-backup']);
   if(Object.keys(s).some(k=>!known.has(k)&&!k.startsWith('cloud-restore-backup:')))throw Error('Unknown legacy records need review');
   if(Object.keys(snapshot(localStorage,next(id))).length)throw Error('Incomplete migration needs review');
   const attempted=[];
   function put(k,v){check();if(localStorage.getItem(k)!==null)throw Error('New storage already exists');attempted.push([k,v]);localStorage.setItem(k,v);if(localStorage.getItem(k)!==v)throw Error('Migration write not verified');}
   try{for(const [k,v] of Object.entries(s))put(next(id)+k,v);check();put(marker(id),fp);check();}
   catch(e){for(const [k,v] of attempted.reverse()){try{if(localStorage.getItem(k)===v)localStorage.removeItem(k)}catch{}}throw e;}
  }
  check();if(localStorage.getItem(marker(id))!==fp)throw Error('Migration marker missing');
  account=id;baseline=s;baselineMarker=fp;notify=onBlocked;
  const recheck=e=>{if(!e||e.key==null||e.key.startsWith(old(id))||e.key===marker(id))allows(id)};
  window.addEventListener('storage',recheck);window.addEventListener('focus',()=>allows(id));window.addEventListener('pageshow',()=>allows(id));document.addEventListener('visibilitychange',()=>allows(id));
  return prior===null?'migrated':'already-migrated';
 }
 function exportCopies(id){if(!id||!window.hwPageAccount?.matches(id)||hwAuth.storedUserId()!==id||hwAuth.accessRestricted?.())throw Error('Verify account first');const legacy=snapshot(localStorage,old(id)),current=snapshot(localStorage,next(id));return {format:'HaggleWiseRecoveryArchive',copies:[{key:'Older version',storage:records(legacy)},{key:'New version',storage:records(current)}],namespaces:{legacy,current}};}
 // Recovery is an explicit user choice, never an automatic merge. A fresh page must prepare again.
 async function review(id,seen,data){
  const owns=()=>window.hwEditor?.canRecover(id)===true;
  const check=()=>{if(!owns())throw Error('Account or editing lock changed. Reload to continue.');const now=exportCopies(id).namespaces;if(!seen||!same(seen.legacy,now.legacy)||!same(seen.current,now.current))throw Error('Saved records changed. Download a fresh recovery copy and try again.');};
  check();if(!window.hwDataValid.snapshot(data)||!Object.values(data).some(v=>v!==null))throw Error('Choose a valid non-empty backup.');
  const fp=await fingerprint(seen.legacy);check();
  if(window.hwDataRepair.pending(id))throw Error('An interrupted restoration needs rollback first.');
  // Never grant general edit/sync access to a blocked page. Use the existing journalled restore, with a cloud review hold.
  window.hwDataRepair.replace(id,data,{review:true,migrationRecovery:true});
  if(!owns()||!same(seen.legacy,snapshot(localStorage,old(id))))throw Error('Older records changed during recovery. Both copies are retained. Download them again.');
  localStorage.setItem(marker(id),fp);
  if(localStorage.getItem(marker(id))!==fp)throw Error('Recovery marker could not be saved. Retry after freeing space.');
  // No state reset: callers reload, which revalidates the marker and current records before any sync.
  return true;
 }
 return {prepare,allows,exportCopies,review,hasMarker:id=>localStorage.getItem(marker(id))!==null};
})();

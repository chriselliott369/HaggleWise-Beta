/* HaggleWise Beta 9: public publishable key only, no server secrets. */
(()=>{'use strict';
const URL='https://rpuzdciyumerclklkffw.supabase.co';
const KEY='sb_publishable_7ZaECXi_ziM6KBt6uARowQ_2JXIP20E';
const STORE='hw-beta6-auth-session';
const RECOVERY='hw-beta-password-recovery';
const CONFIRMED='hw-beta-confirmation-pending';
const redirect=location.origin+location.pathname;
let error='';
function session(){try{return JSON.parse(localStorage.getItem(STORE)||'null')}catch{return null}}
function save(s){if(s?.access_token&&s?.refresh_token)localStorage.setItem(STORE,JSON.stringify(s))}
function clear(){localStorage.removeItem(STORE);sessionStorage.removeItem(RECOVERY)}
// Recovery permission is tied to the callback session, not merely the browser tab.
function saveCallbackSession(s,recovery){if(recovery){const tag=crypto.randomUUID();s={...s,hw_recovery_tag:tag};sessionStorage.setItem(RECOVERY,tag)}save(s)}
// B36: bound both fetch and body reads. A timed-out cloud write has unknown outcome; sync re-reads before retrying.
function transient(message){const e=Error(message);e.retryable=true;return e}
const retryStatus=s=>s===408||s===429||s>=500;
function changed(){const e=Error('Account changed. Reload to continue.');e.accountChanged=true;return e}
function denied(status){const e=Error(status===403?'Access denied. Please sign in again.':'Session expired. Please sign in again.');e.status=status;e.permanent=true;return e}
function assertSession(raw){if(localStorage.getItem(STORE)!==raw)throw changed()}
function authMessage(status){return status===429?'Too many requests. Please try again later.':status===403?'Access denied. Please sign in again.':status===401?'Session expired. Please sign in again.':'Authentication failed. Please try again.'}
async function bounded(url,options,parse){const controller=typeof AbortController==='function'?new AbortController():null;let timer;try{return await Promise.race([(async()=>{const r=await fetch(url,{...options,...(controller?{signal:controller.signal}:{})});return parse(r)})(),new Promise((_,reject)=>{timer=setTimeout(()=>{reject(transient('Network request timeout.'));controller?.abort()},12000)})])}finally{clearTimeout(timer)}}
async function request(path,method='GET',body,token){const {r,data}=await bounded(URL+'/auth/v1/'+path,{method,headers:{apikey:KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})},async r=>{let data;try{data=await r.json()}catch{if(r.ok)throw transient('Unexpected server response.');data={}}return {r,data}});if(!r.ok&&retryStatus(r.status))throw transient('Authentication temporarily unavailable ('+r.status+').');if(!r.ok){if(path.startsWith('token?grant_type=password')&&(r.status===400||r.status===401))throw Error('Email or password not recognised. Please try again or create an account.');if(r.status===401||r.status===403)throw denied(r.status);if(path.startsWith('token?grant_type=refresh_token')&&r.status===400)throw denied(401);const e=Error(authMessage(r.status));e.status=r.status;e.permanent=true;throw e}return data}
async function finish(s){save(s);location.replace(redirect)}
async function callback(){const hash=new URLSearchParams(location.hash.slice(1));const query=new URLSearchParams(location.search);if(hash.get('error')||query.get('error')){sessionStorage.removeItem('hw-google-return');sessionStorage.removeItem(CONFIRMED);error=hash.get('error_description')||query.get('error_description')||'Sign-in was cancelled';history.replaceState(null,'',redirect);return}
if(hash.get('access_token')&&hash.get('refresh_token')){sessionStorage.removeItem(RECOVERY);if(hash.get('type')==='signup')sessionStorage.setItem(CONFIRMED,'1');saveCallbackSession({access_token:hash.get('access_token'),refresh_token:hash.get('refresh_token'),expires_at:Math.floor(Date.now()/1000)+Number(hash.get('expires_in')||3600)},hash.get('type')==='recovery');history.replaceState(null,'',redirect);if(hash.get('provider_token')||sessionStorage.getItem('hw-google-return')==='1'){sessionStorage.removeItem('hw-google-return');location.replace(redirect);await new Promise(()=>{})}}
else if(query.get('code')){try{sessionStorage.removeItem(RECOVERY);if(query.get('type')==='signup')sessionStorage.setItem(CONFIRMED,'1');const s=await request('token?grant_type=pkce','POST',{auth_code:query.get('code'),code_verifier:sessionStorage.getItem('hw-pkce-verifier')});saveCallbackSession(s,query.get('type')==='recovery')}catch(e){sessionStorage.removeItem(CONFIRMED);sessionStorage.removeItem(RECOVERY);error=e.message}history.replaceState(null,'',redirect);if(!error&&sessionStorage.getItem('hw-google-return')==='1'){sessionStorage.removeItem('hw-google-return');location.replace(redirect);await new Promise(()=>{})}}
}
const callbackPromise=callback();
// Beta 16: only a previously server-verified account may reopen offline.
// Never use an unverified token or a guest session as an offline login.
// DEV2: compare the session record at each asynchronous boundary. Never let an
// old response overwrite a newer login or resurrect a signed-out session.
let verification=null, restrictedInPage=false;
async function verifySession(){
 await callbackPromise;
 const raw=localStorage.getItem(STORE);
 if(verification&&verification.raw===raw)return verification.promise;
 const task={raw,promise:null};verification=task;
 // Serialize verification (including refresh-token rotation) across current-version tabs.
 // Re-read only a matching, previously verified account after acquiring the lock.
 const run=()=>{const latest=localStorage.getItem(STORE);if(latest!==raw){let before,after;try{before=JSON.parse(raw||'null');after=JSON.parse(latest||'null')}catch{throw changed()}if(!before?.user_id||before.user_id!==after?.user_id)throw changed()}return verifyCurrent(latest)};
 const operation=typeof navigator.locks?.request==='function'?navigator.locks.request('hagglewise-auth-verification-v1',{mode:'exclusive'},run):Promise.resolve().then(run);
 task.promise=operation.finally(()=>{if(verification===task)verification=null});
 return task.promise;
}
async function verifyCurrent(raw){
 let s;try{s=JSON.parse(raw||'null')}catch{return null}
 if(!s)return null;
 const offline=()=>({id:s.user_id,email:s.verified_email,offline:true});
 if(!navigator.onLine){if(restrictedInPage||s.reverifyRequired)throw Error('Account verification temporarily unavailable. Reconnect and reload to retry.');if(s.user_id&&s.verified_email&&!s.reverifyRequired)return offline();throw Error('Connect to the internet once to verify your account before using it offline.')}
 let refreshed=false,explicitDenial=false;
 async function refresh(){
   refreshed=true;
   const next=await request('token?grant_type=refresh_token','POST',{refresh_token:s.refresh_token});
   assertSession(raw);
   if(!next?.access_token||!next?.refresh_token)throw transient('Unexpected server response.');
   s={...s,...next,expires_at:Math.floor(Date.now()/1000)+Number(next.expires_in||3600)};
   save(s);raw=localStorage.getItem(STORE);
 }
 try{
   if(s.expires_at&&s.expires_at<Math.floor(Date.now()/1000)+90)await refresh();
   let user;
   try{user=await request('user','GET',null,s.access_token)}catch(e){
     assertSession(raw);
     if(e.status!==401||refreshed)throw e;
     explicitDenial=true;restrictedInPage=true;s.reverifyRequired=true;window.hwAuthGate?.(true);save(s);raw=localStorage.getItem(STORE);await refresh();user=await request('user','GET',null,s.access_token);
   }
   assertSession(raw);
   if(!user?.id)throw transient('Unexpected server response.');
   if(s.user_id&&s.user_id!==user.id){clear();throw changed()}
   s.user_id=user.id;s.verified_email=user.email||s.verified_email||'';delete s.reverifyRequired;save(s);restrictedInPage=false;window.hwAuthGate?.(false);return user;
 }catch(e){
   assertSession(raw);
   if(e.status===401||e.status===403){restrictedInPage=true;window.hwAuthGate?.(true);clear();throw denied(e.status===403?403:401)}
   if(explicitDenial||restrictedInPage||s.reverifyRequired)throw Error('Account verification temporarily unavailable. Reconnect and reload to retry.');
   if(s.user_id&&s.verified_email&&(e instanceof TypeError||e.retryable||!navigator.onLine))return offline();
   throw e;
 }
}
function validEmail(email){if(!email?.trim()||!email.includes('@'))throw Error('Enter a valid email address.');return email.trim()}
function validPassword(p){if(!p||p.length<6)throw Error('Password must be at least 6 characters.')}
window.hwAuth={
 takeConfirmedSignup(){if(sessionStorage.getItem(CONFIRMED)==='1'){sessionStorage.removeItem(CONFIRMED);return true}return false},
 async cloudRequest(path,body,uid){const user=await verifySession();if(!user||user.id!==uid)throw Error("Sign in online to synchronise.");if(user.offline)throw transient("Connection unavailable; sign in online to synchronise.");const current=session();if(current?.user_id!==uid||!current.access_token||window.hwPageAccount&&!window.hwPageAccount.matches(uid))throw changed();if(path==='rpc/hagglewise_sync_v2'&&(window.hwEditor?.canWrite(uid)===false||window.__hwUpdatePending||restrictedInPage||current.reverifyRequired))throw Error('Local records or account changed; retry');const token=current.access_token;return bounded(URL+"/rest/v1/"+path,{method:body===undefined?"GET":"POST",headers:{apikey:KEY,Authorization:"Bearer "+token,"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)}),cache:"no-store"},async r=>{if(!r.ok){const message="Cloud request failed ("+r.status+").";if(retryStatus(r.status))throw transient(message);if(r.status===401||r.status===403)throw denied(r.status);let problem=null;try{problem=await r.json()}catch{}const updateRequired=r.status===409&&(problem?.code==='HW_UPDATE_REQUIRED'||problem?.message==='HW_UPDATE_REQUIRED');const e=Error(updateRequired?'Update required. Your records remain saved on this device.':'Cloud synchronisation unavailable. Check your account and try Sync now.');e.permanent=true;e.status=r.status;if(updateRequired)e.updateRequired=true;throw e}return r.json()});},
 accessRestricted(){return restrictedInPage||!!session()?.reverifyRequired},storedUserId(){return session()?.user_id||null},hasCallbackError(){return !!error},callbackError(){return error},verifySession,
 async emailLogin(email,password){if(!navigator.onLine)throw Error('Email sign-in requires an internet connection.');email=validEmail(email);validPassword(password);const s=await request('token?grant_type=password','POST',{email,password});await finish(s);return 'Signing in…'},
 async emailSignup(email,password){if(!navigator.onLine)throw Error('Creating an account requires an internet connection.');email=validEmail(email);validPassword(password);const s=await request('signup?redirect_to='+encodeURIComponent(redirect),'POST',{email,password});if(s.access_token)await finish(s);return 'Check your email to confirm your HaggleWise account. Open the confirmation message and tap the link. If it is not in your inbox, check your junk folder.'},
 async googleLogin(){if(!navigator.onLine)throw Error('Google sign-in requires an internet connection.');sessionStorage.setItem('hw-google-return','1');location.href=URL+'/auth/v1/authorize?provider=google&redirect_to='+encodeURIComponent(redirect);return 'Opening Google…'},
 async microsoftLogin(){if(!navigator.onLine)throw Error('Microsoft sign-in requires an internet connection.');sessionStorage.setItem('hw-google-return','1');location.href=URL+'/auth/v1/authorize?provider=azure&scopes=email&redirect_to='+encodeURIComponent(redirect);return 'Opening Microsoft…'},
 async resetPassword(email){if(!navigator.onLine)throw Error('Password reset requires an internet connection.');email=validEmail(email);await request('recover?redirect_to='+encodeURIComponent(redirect),'POST',{email});return 'If this email has an account, check your inbox for recovery instructions.'},
 isRecovery(){const tag=sessionStorage.getItem(RECOVERY);return !!tag&&tag!=='1'&&session()?.hw_recovery_tag===tag},
 async updatePassword(password,expectedId=this.storedUserId()){if(!navigator.onLine)throw Error('Password reset requires an internet connection.');if(!this.isRecovery()||!expectedId||this.storedUserId()!==expectedId)throw Error('Request a new password reset link.');validPassword(password);const user=await verifySession();const raw=localStorage.getItem(STORE),current=session();if(!user||user.offline||user.id!==expectedId||current?.user_id!==expectedId||!current.access_token||!this.isRecovery())throw Error('Account changed. Request a new password reset link.');await request('user','PUT',{password},current.access_token);assertSession(raw);await this.signOut();},
 async signOut(){const s=session();clear();if(s?.access_token&&navigator.onLine)try{await request('logout','POST',{},s.access_token)}catch(e){} }
};
})();

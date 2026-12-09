// NxS-HUB-Verknüpfung (setzt window.NXL); Quelle identisch in allen NxS-Spielen
/* NxS HUB-Verknüpfung: verbindet das Konto eines Spiels mit dem HUB-Konto (Firebase-Projekt hub-infos) */
(function(){if(window.NXL)return;
var K='AIzaSyCiMQjFS-J8J8yQKyBiod51qoAEccQjCGM',F='https://firestore.googleapis.com/v1/projects/hub-infos/databases/(default)/documents/',IT='https://identitytoolkit.googleapis.com/v1/accounts:',LS;try{LS=localStorage}catch(e){LS={getItem:function(){return null},setItem:function(){}}}
try{if(/[?&]via=hub\b/.test(location.search)){sessionStorage.setItem('nxs_via','1');var u=new URL(location.href);u.searchParams.delete('via');history.replaceState(null,'',u)}}catch(e){}
function ld(){try{return JSON.parse(LS.getItem('nxs_auth')||'null')}catch(e){return null}}
function sv(a){try{LS.setItem('nxs_auth',JSON.stringify(a));if(a.name)LS.setItem('nxs_name',a.name)}catch(e){}}
async function tok(){var a=ld();if(!a||!a.rt)return null;if(a.idt&&a.exp>Date.now()+60000)return a;try{var r=await fetch('https://securetoken.googleapis.com/v1/token?key='+K,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=refresh_token&refresh_token='+encodeURIComponent(a.rt)});if(!r.ok)throw 0;var j=await r.json();a.idt=j.id_token;a.rt=j.refresh_token||a.rt;a.exp=Date.now()+(+j.expires_in||3600)*1000;sv(a);return a}catch(e){return null}}
async function idt(ep,b){var r=await fetch(IT+ep+'?key='+K,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});var j=await r.json().catch(function(){return{}});if(!r.ok)throw new Error(((j.error||{}).message||'X').split(/[ :]/)[0]);return j}
function mk(j,email,name,auto){return{uid:j.localId,email:email,name:name,rt:j.refreshToken,idt:j.idToken,exp:Date.now()+(+j.expiresIn||3600)*1000,auto:auto?1:0}}
function slug(n){return String(n).toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,20)||'spieler'}
function rnd(){return Math.random().toString(36).slice(2,8)}
/* Gibt true zurück, wenn ein HUB-Konto vorhanden ist. Legt eines an, wenn das Spiel über den HUB geöffnet wurde. */
async function ensure(name,pw){if(ld())return true;var via=false;try{via=sessionStorage.getItem('nxs_via')==='1'}catch(e){}if(!via||!name)return false;
name=String(name).slice(0,16);var base=slug(name),pass=pw||(rnd()+rnd()+rnd()+'Aa1'),cand=[base,base+rnd()];
for(var i=0;i<2;i++){var email=cand[i]+'@nxs-hub.app';try{var j=await idt('signUp',{email:email,password:pass,returnSecureToken:true});try{await idt('update',{idToken:j.idToken,displayName:name,returnSecureToken:false})}catch(e){}sv(mk(j,email,name,!pw));return true}
catch(e){if(e.message==='EMAIL_EXISTS'){if(pw){try{var j2=await idt('signInWithPassword',{email:email,password:pw,returnSecureToken:true});sv(mk(j2,email,j2.displayName||name,false));return true}catch(e2){}}}else return false}}return false}
async function fsr(path,o){o=o||{};var a=await tok();if(!a)return null;var p=path.charAt(0)===':'?F.slice(0,-1)+path:F+path;p+=(p.indexOf('?')<0?'?':'&')+'key='+K;var h={Authorization:'Bearer '+a.idt};if(o.body)h['Content-Type']='application/json';try{return await fetch(p,{method:o.m||'GET',headers:h,body:o.body?JSON.stringify(o.body):undefined})}catch(e){return null}}
function gk(g){return String(g).replace(/-/g,'_')}
var pc=0;async function ensureCode(a){if(pc)return;pc=1;var r=await fsr('hubUsers/'+a.uid);if(r&&r.ok){var j=await r.json();if(j.fields&&j.fields.code)return}var al='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',c='';for(var i=0;i<6;i++)c+=al.charAt(Math.floor(Math.random()*al.length));
await fsr('hubUsers/'+a.uid+'?updateMask.fieldPaths=code&updateMask.fieldPaths=name',{m:'PATCH',body:{fields:{code:{stringValue:c},name:{stringValue:String(a.name||'').slice(0,16)}}}})}
async function sync(game,data){var a=await tok();if(!a){if(!(await ensure(data&&data.name,null)))return false;a=await tok();if(!a)return false}
var r=await fsr('profiles/'+a.uid+'/games/'+game,{m:'PATCH',body:{fields:{game:{stringValue:game},name:{stringValue:String(data.name||'').slice(0,40)},j:{stringValue:JSON.stringify(data)},t:{doubleValue:Date.now()}}}});
if(data.ident){var f={};f[gk(game)]={stringValue:String(data.ident).slice(0,60)};await fsr('hubUsers/'+a.uid+'?updateMask.fieldPaths=name&updateMask.fieldPaths=games.'+gk(game),{m:'PATCH',body:{fields:{name:{stringValue:String(a.name||'').slice(0,16)},games:{mapValue:{fields:f}}}}});ensureCode(a)}
return!!(r&&r.ok)}
/* Kennungen der HUB-Freunde in diesem Spiel (z. B. Benutzernamen) */
var fc={};async function friends(game){var a=await tok();if(!a)return[];var k=gk(game);if(fc[k]&&Date.now()-fc[k].t<60000)return fc[k].v;fc[k]={t:Date.now(),v:[]};
var r=await fsr('hubUsers/'+a.uid+'/friends?pageSize=300');if(!r||!r.ok)return[];var j=await r.json(),ids=(j.documents||[]).map(function(d){return d.name.split('/').pop()});if(!ids.length)return[];
var b=await fsr(':batchGet',{m:'POST',body:{documents:ids.map(function(i){return'projects/hub-infos/databases/(default)/documents/hubUsers/'+i})}});if(!b||!b.ok)return[];var v=[];
(await b.json()).forEach(function(x){try{var s=x.found.fields.games.mapValue.fields[k].stringValue;if(s)v.push(s)}catch(e){}});fc[k]={t:Date.now(),v:v};return v}
var tm={};function syncSoon(game,fn,ms){if(tm[game])return;tm[game]=setTimeout(function(){tm[game]=0;try{sync(game,fn())}catch(e){}},ms||15000)}
window.NXL={ensure:ensure,sync:sync,syncSoon:syncSoon,friends:friends,has:function(){return!!ld()}}})();

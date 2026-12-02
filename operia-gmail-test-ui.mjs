import {escapeHTML as e} from './domain.mjs';

const origin='https://j-freaz.github.io';
const states={prepared:'Préparé · non envoyé',sending:'Résultat à vérifier dans Gmail · ne pas renvoyer',sent:'Envoi confirmé par Gmail · réception à vérifier avec le destinataire',unknown:'Résultat incertain · vérifier Gmail avant toute autre action'};

export function eligiblePersonalTest({record,brand,user,members=[],demo=false}){
 return !demo&&brand?.profile==='operia'&&!!brand.id&&!!user?.id&&record?.brand_id===brand.id&&
  record.kind==='contact'&&!record.archived&&record.status!=='Ne plus contacter'&&!['Opposition','Gagné','Perdu'].includes(record.metadata?.operia?.stage)&&record.metadata?.operia?.registryStatus!=='C'&&
  record.name?.startsWith('TEST INTERNE')&&
  members.some(m=>m.brand_id===brand.id&&m.user_id===user.id&&m.role==='owner');
}

export function personalTestMarkup(){
 return `<section class="scan-panel" id="op-personal-test"><h3>Tester avec mon Gmail</h3>
 <p id="op-test-addresses">Les adresses de ce test seront affichées après vérification de votre accès.</p>
 <p class="note">Réservé au propriétaire autorisé. La connexion permet l’envoi pendant 24 heures ; elle ne permet pas de lire votre boîte. Les autres membres ne peuvent pas utiliser cette connexion. Aucun envoi automatique.</p>
 <p id="op-test-status" role="status">Vérification de la connexion…</p><p id="op-test-open"></p>
 <div class="form-footer"><button type="button" id="op-test-connect" disabled>Connecter mon Gmail pour ce test</button><button type="button" id="op-test-disconnect" hidden>Déconnecter ce test du CRM</button><button type="button" id="op-test-prepare" disabled>Prévisualiser l’envoi test</button></div>
 <p class="note">Enregistrez et relisez le brouillon avant de préparer l’envoi. Le résultat de ce test reste séparé des statistiques de prospection.</p>
 <div id="op-test-preview"></div><details><summary>Historique de mes essais</summary><button type="button" id="op-test-refresh" disabled>Actualiser les essais</button><div id="op-test-history"></div></details></section>`;
}

// Every operation is re-authorized by the server; visibility is only a UI aid.
export function bindPersonalTest({dialog,record,store,getDraft,isReviewed,isSaved,isCurrent=()=>true}){
 const host=dialog.querySelector('#op-personal-test');if(!host)return ()=>{};
 const q=id=>host.querySelector('#'+id),status=q('op-test-status'),connect=q('op-test-connect'),disconnect=q('op-test-disconnect'),prepare=q('op-test-prepare'),preview=q('op-test-preview');
 let disposed=false,connected=false,configured=false,authorized=false,mailbox='',recipient='',busy=false,locked=false,cleanupOAuth=()=>{};
 const address=value=>typeof value==='string'&&value.length<=254&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value)?value.toLowerCase():'';
 const alive=()=>!disposed&&host.isConnected&&isCurrent();
 const update=()=>{if(!alive())return;prepare.disabled=!configured||!connected||busy||locked||!isReviewed()||!isSaved();connect.disabled=!configured||busy||locked;disconnect.disabled=busy;disconnect.hidden=!connected;q('op-test-refresh').disabled=!authorized;};
 const tell=s=>{if(alive())status.textContent=s;};
 const history=async()=>{if(!authorized||!alive())return;try{const rows=await store.operiaTest('history',{contact_id:record.id});if(!alive())return;
  q('op-test-history').innerHTML=rows.length?rows.map(r=>`<details><summary>${e(states[r.status]||r.status)} · ${e(r.subject)}</summary><p>${e(new Date(r.sent_at||r.created_at).toLocaleString('fr-FR'))}</p><pre style="white-space:pre-wrap;font:inherit">${e(r.body)}</pre></details>`).join(''):'Aucun essai enregistré.';
 }catch(err){if(alive())q('op-test-history').textContent=err.message;}};
 const refresh=async()=>{try{const s=await store.operiaTest('status');if(!alive())return false;
  mailbox=address(s.email);recipient=address(s.recipient);authorized=!!mailbox&&!!recipient;
  configured=authorized&&s.configured===true;connected=configured&&s.connected===true;
  q('op-test-addresses').textContent=authorized?`De ${mailbox} vers ${recipient}, uniquement pour ce test interne.`:'Adresses du test non disponibles.';
  tell(!authorized?'Raccordement du test à terminer.':connected?`Gmail connecté pour ce test jusqu’au ${new Date(s.expiresAt).toLocaleString('fr-FR')}. Aucun message envoyé pendant la connexion.`:configured?'Gmail non connecté pour ce test.':'Raccordement du test à terminer.');
  update();return authorized;
 }catch(err){connected=false;configured=false;authorized=false;mailbox='';recipient='';q('op-test-addresses').textContent='Accès au test non autorisé ou indisponible.';tell(err.message);update();return false;}};
 const invalidate=()=>{if(!alive())return;if(!locked)preview.replaceChildren();update();};
 const close=()=>{disposed=true;cleanupOAuth();dialog.removeEventListener('close',close);};dialog.addEventListener('close',close,{once:true});
 for(const id of ['op-recipient','op-signature','op-subject','op-body'])dialog.querySelector('#'+id)?.addEventListener('input',invalidate);
 dialog.querySelector('#op-reviewed')?.addEventListener('change',invalidate);
 connect.onclick=async()=>{
  if(busy||locked||!configured||!alive())return;busy=true;update();cleanupOAuth();
  const popup=window.open('about:blank','operia-personal-test-gmail','popup,width=650,height=750');
  let listener,channel,timer,done=false;
  const cleanup=()=>{if(listener)window.removeEventListener('message',listener);clearTimeout(timer);channel?.close();if(alive())q('op-test-open').replaceChildren();};cleanupOAuth=cleanup;
  try{
   const start=await store.operiaTest('start');if(!alive()){popup?.close();cleanup();return;}
   const url=new URL(start.url);if(url.origin!=='https://accounts.google.com'||!/^[-\w]{43}$/.test(start.state))throw Error('Adresse Google invalide.');
   const complete=async data=>{
    if(done||!alive()||data?.type!=='nanaye-gmail-oauth'||data.state!==start.state)return;done=true;cleanup();popup?.close();
    try{if(data.error)throw Error('Autorisation Google annulée.');await store.operiaTest('finish',{code:data.code,state:start.state});await refresh();}
    catch(err){tell(err.message);}finally{busy=false;update();}
   };
   listener=event=>{if(event.origin===origin&&event.source===popup)complete(event.data);};window.addEventListener('message',listener);
   channel=new BroadcastChannel('nanaye-gmail-'+start.state);channel.onmessage=event=>complete(event.data);
   const link=document.createElement('a');link.href=start.url;link.target='_blank';link.rel='noopener';link.textContent='Ouvrir Google pour connecter mon Gmail';q('op-test-open').append(link);
   timer=setTimeout(()=>{done=true;cleanup();busy=false;tell('Connexion expirée. Vous pouvez la relancer.');update();},600000);
   if(popup)popup.location.href=start.url;tell(`Choisissez ${mailbox} dans Google. Autorisez uniquement l’envoi et l’identification de votre compte.`);
  }catch(err){popup?.close();cleanup();busy=false;tell(err.message);update();}
 };
 disconnect.onclick=async()=>{if(busy||!alive())return;busy=true;update();try{await store.operiaTest('disconnect');connected=false;preview.replaceChildren();tell('Connexion retirée du CRM. Pour retirer aussi l’autorisation Google, utilisez les paramètres de votre compte Google.');}catch(err){tell(err.message);}finally{busy=false;update();}};
 prepare.onclick=async()=>{
  if(busy||locked||!configured||!connected||!isReviewed()||!isSaved()||!alive())return;
  const draft=getDraft(),captured=JSON.stringify(draft);if(draft.recipient.trim().toLowerCase()!==recipient){tell(`Ce test est réservé à ${recipient}.`);return;}
  busy=true;update();preview.textContent='Préparation de la prévisualisation…';
  try{
   const message=await store.operiaTest('prepare',{...draft,contact_id:record.id});
   if(!alive())return;
   if(!configured||!connected||JSON.stringify(getDraft())!==captured||!isReviewed()||!isSaved()){preview.textContent='Le brouillon a changé. Enregistrez et relisez la nouvelle version.';return;}
   if(address(message.recipient)!==recipient)throw Error('Destinataire du test inattendu.');
   preview.innerHTML=`<h4>Confirmer cet envoi test</h4><p><strong>De :</strong> ${e(mailbox)}<br><strong>À :</strong> ${e(message.recipient)}<br><strong>Objet :</strong> ${e(message.subject)}</p><pre style="white-space:pre-wrap;font:inherit">${e(message.body)}</pre><p class="note">Aucune pièce jointe. La vidéo est accessible par son lien. Cette prévisualisation est figée.</p><p id="op-test-result" role="status">${e(states[message.status]||message.status)}</p><label class="checkrow"><input type="checkbox" id="op-test-approved"> Je confirme l’envoi de ce test au destinataire affiché depuis mon Gmail.</label><button type="button" id="op-test-send" disabled>Envoyer ce test maintenant</button>`;
   const check=q('op-test-approved'),send=q('op-test-send'),result=q('op-test-result');check.disabled=message.status!=='prepared';
   check.onchange=()=>{send.disabled=!configured||!connected||!check.checked||locked;};
   send.onclick=async()=>{
    if(locked||!configured||!connected||!check.checked||!alive()||JSON.stringify(getDraft())!==captured||!isReviewed()||!isSaved())return;
    locked=true;busy=true;send.disabled=true;check.disabled=true;update();result.textContent='Envoi en cours…';
    try{const sent=await store.operiaTest('send',{id:message.id,confirm:true});if(alive())result.textContent=states[sent.status]||'Résultat à vérifier dans Gmail. Ne renvoyez pas le message.';}
    catch(err){if(alive())result.textContent=err.message+' Vérifiez les messages envoyés dans Gmail avant toute nouvelle tentative.';}
    finally{busy=false;update();if(alive())await history();}
   };
   await history();
  }catch(err){if(alive())preview.textContent=err.message;}finally{busy=false;update();}
 };
 q('op-test-refresh').onclick=history;
 void refresh().then(ok=>{if(ok)void history();});
 // Called after saving a draft, since saving changes the eligibility to preview.
 return {update,dispose:close};
}

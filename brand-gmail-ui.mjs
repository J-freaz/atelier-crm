import {escapeHTML as e} from './domain.mjs';

const origin='https://j-freaz.github.io';
const states={prepared:'Préparé · non envoyé',superseded:'Prévisualisation remplacée · rouvrez la fiche pour préparer la version actuelle',sending:'Envoi engagé · résultat à vérifier, ne pas renvoyer',sent:'Envoi confirmé par Gmail · réception non vérifiée',unknown:'Résultat incertain · vérifier les messages envoyés dans Gmail, ne pas renvoyer'};
const address=value=>typeof value==='string'&&value.length<=254&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value)?value.toLowerCase():'';
const statusFor=(value,brandId)=>{
 if(value?.brandId!==brandId||!address(value.email))throw Error('La boîte commerciale de cet espace est indisponible.');
 return {...value,email:address(value.email)};
};
const statusText=s=>!s.configured?'Configuration du raccordement à terminer. Les brouillons restent disponibles.':!s.connected?'Boîte non connectée. L’administrateur doit autoriser son compte Gmail.':!s.sendEnabled?'Boîte connectée. Les envois commerciaux ne sont pas encore activés.':'Boîte connectée. Chaque message exige une prévisualisation et votre confirmation.';
const stamp=value=>value?new Date(value).toLocaleString('fr-FR'):'';
export const isCommercialMailContact=record=>record?.kind==='contact'&&!record.name?.startsWith('TEST INTERNE');

export function renderBrandGmailPanel({brand,demo=false,owner=false}){
 return `<section class="panel" id="brand-gmail-panel"><h2>Boîte commerciale · ${e(brand?.name||'Cette marque')}</h2><p id="brand-gmail-address">Adresse vérifiée auprès du CRM lors du chargement.</p><p class="note">Cette connexion sert uniquement à envoyer les messages de cette marque. Elle ne donne pas accès à la lecture de Gmail. Chaque contact et chaque action restent soumis aux droits du CRM.</p><p id="brand-gmail-status" role="status">${demo?'Connexion indisponible en démonstration.':'Vérification de la connexion…'}</p><p id="brand-gmail-open"></p>${owner?'<div class="form-footer"><button type="button" id="brand-gmail-connect" disabled>Autoriser la boîte dans Google</button><button type="button" id="brand-gmail-disconnect" disabled hidden>Déconnecter la boîte du CRM</button></div>':'<p class="note">La connexion de la boîte est réservée à l’administrateur.</p>'}<p class="note">Connecter la boîte ne déclenche aucun envoi.</p></section>`;
}

export function bindBrandGmailPanel({root=document,store,brandId,owner=false,demo=false,isCurrent=()=>true}){
 const host=root.querySelector('#brand-gmail-panel');if(!host||demo)return {dispose(){}};
 const q=id=>host.querySelector('#'+id),label=q('brand-gmail-status'),connect=q('brand-gmail-connect'),disconnect=q('brand-gmail-disconnect');
 let disposed=false,busy=false,state=null,cleanupOAuth=()=>{};
 const alive=()=>!disposed&&host.isConnected&&isCurrent();
 const update=()=>{if(!alive())return;if(connect)connect.disabled=busy||!owner||!state?.canManage||!state?.configured;if(disconnect){disconnect.disabled=busy||!owner||!state?.canManage;disconnect.hidden=!state?.connected;}};
 const tell=text=>{if(alive())label.textContent=text;};
 const refresh=async()=>{try{const next=await store.brandGmail('status',brandId);if(!alive())return;state=statusFor(next,brandId);q('brand-gmail-address').textContent=state.email;label.textContent=statusText(state);}catch(err){if(!alive())return;state=null;q('brand-gmail-address').textContent='Adresse non disponible.';label.textContent=err.message;}update();};
 if(connect)connect.onclick=async()=>{
  if(!alive()||busy||!owner||!state?.canManage||!state?.configured)return;
  busy=true;update();cleanupOAuth();const popup=window.open('about:blank','brand-commercial-gmail','popup,width=650,height=750');
  let listener,channel,timer,done=false;
  const cleanup=()=>{if(listener)window.removeEventListener('message',listener);clearTimeout(timer);channel?.close();popup?.close();if(alive())q('brand-gmail-open').replaceChildren();};cleanupOAuth=cleanup;
  try{
   const start=await store.brandGmail('start',brandId);if(!alive()){cleanup();return;}
   const url=new URL(start.url);if(url.origin!=='https://accounts.google.com'||!/^[-\w]{43}$/.test(start.state))throw Error('Adresse Google invalide.');
   const complete=async data=>{
    if(done||!alive()||data?.type!=='nanaye-gmail-oauth'||data.state!==start.state)return;done=true;cleanup();
    try{if(data.error)throw Error('Autorisation Google annulée.');await store.brandGmail('finish',brandId,{code:data.code,state:start.state});if(alive())await refresh();}
    catch(err){tell(err.message);}finally{busy=false;update();}
   };
   listener=event=>{if(event.origin===origin&&event.source===popup)void complete(event.data);};window.addEventListener('message',listener);
   channel=new BroadcastChannel('nanaye-gmail-'+start.state);channel.onmessage=event=>complete(event.data);
   const link=document.createElement('a');link.href=start.url;link.target='_blank';link.rel='noopener';link.textContent='Ouvrir Google pour autoriser cette boîte';q('brand-gmail-open').append(link);
   timer=setTimeout(()=>{done=true;cleanup();busy=false;tell('Connexion expirée. Vous pouvez la relancer.');update();},600000);
   if(popup)popup.location.href=start.url;tell(`Choisissez uniquement ${state.email} dans Google. Aucun message ne sera envoyé pendant la connexion.`);
  }catch(err){cleanup();busy=false;tell(err.message);update();}
 };
 if(disconnect)disconnect.onclick=async()=>{
  if(!alive()||busy||!owner||!state?.canManage||!state?.connected)return;
  busy=true;update();cleanupOAuth();try{await store.brandGmail('disconnect',brandId);if(alive()){await refresh();tell('Connexion retirée du CRM. Pour retirer aussi l’autorisation Google, utilisez les paramètres de votre compte Google.');}}catch(err){tell(err.message);}finally{busy=false;update();}
 };
 void refresh();return {dispose(){disposed=true;cleanupOAuth();},refresh};
}

export function brandMailHistoryMarkup(){return '<section id="brand-mail-history" class="scan-panel"><h3>Messages commerciaux de cette fiche</h3><p class="note">Envois enregistrés dans le CRM. La réception et les réponses ne sont pas synchronisées avec Gmail.</p><button type="button" id="brand-mail-history-refresh">Actualiser l’historique</button><div id="brand-mail-history-list" role="status">Chargement…</div></section>';}
export function bindBrandMailHistory({root,store,record,isCurrent=()=>true}){
 const host=root.querySelector('#brand-mail-history');if(!host)return {dispose(){}};
 const button=host.querySelector('#brand-mail-history-refresh'),list=host.querySelector('#brand-mail-history-list');let disposed=false,busy=false;
 const alive=()=>!disposed&&host.isConnected&&isCurrent();
 const refresh=async()=>{if(!alive()||busy)return;busy=true;button.disabled=true;try{const rows=await store.brandGmail('history',record.brand_id,{contact_id:record.id});if(!alive())return;
  if(!Array.isArray(rows)||rows.some(r=>r.brand_id!==record.brand_id||r.contact_id!==record.id))throw Error('Historique indisponible pour cette fiche.');
  list.innerHTML=rows.length?rows.map(r=>`<details><summary>${e(states[r.status]||'État à vérifier')} · ${e(r.subject)}</summary><p>${e(stamp(r.sent_at||r.created_at))}<br>De ${e(r.from_email)} vers ${e(r.recipient)}</p><pre style="white-space:pre-wrap;font:inherit">${e(r.body)}</pre></details>`).join(''):'Aucun message commercial préparé ou envoyé depuis le CRM.';
 }catch(err){if(alive())list.textContent=err.message;}finally{busy=false;if(alive())button.disabled=false;}};
 button.onclick=refresh;void refresh();return {refresh,dispose(){disposed=true;}};
}

export function commercialDraftMarkup(){return `<section class="scan-panel" id="brand-mail-draft"><h3>Envoyer depuis la boîte de cette marque</h3><p id="brand-mail-address">Adresse de la boîte en cours de vérification…</p><p id="brand-mail-status" role="status">Vérification du raccordement…</p><p class="note">Enregistrez puis relisez ce brouillon. La prévisualisation reprend uniquement la version enregistrée dans le CRM. Aucune pièce jointe. Si le brouillon contient un lien vers la vidéo, il sera conservé.</p><button type="button" id="brand-mail-prepare" disabled>Prévisualiser le message enregistré</button><div id="brand-mail-preview"></div></section>`;}

export function bindCommercialDraft({dialog,record,store,getDraft,getSavedDraft,isReviewed,isSaved,isCurrent=()=>true,canEdit=()=>true}){
 const host=dialog.querySelector('#brand-mail-draft');if(!host)return {dispose(){},update(){}};
 const q=id=>host.querySelector('#'+id),label=q('brand-mail-status'),preview=q('brand-mail-preview'),prepare=q('brand-mail-prepare');
 let state=null,disposed=false,busy=false,locked=false,revision=0;
 const alive=()=>!disposed&&host.isConnected&&dialog.open!==false&&isCurrent();
 const editable=()=>alive()&&canEdit();
 const ready=()=>editable()&&state?.canSend===true&&isReviewed()&&isSaved()&&Number.isInteger(getSavedDraft()?.version);
 const canSend=()=>ready()&&state?.configured===true&&state?.connected===true&&state?.sendEnabled===true;
 const snapshot=()=>JSON.stringify({draft:getDraft(),version:getSavedDraft()?.version});
 const update=()=>{if(alive())prepare.disabled=!ready()||busy||locked;};
 const refresh=async()=>{try{const next=await store.brandGmail('status',record.brand_id);if(!alive())return;state=statusFor(next,record.brand_id);q('brand-mail-address').textContent=`Boîte de cette marque : ${state.email}`;label.textContent=statusText(state);}catch(err){if(!alive())return;state=null;q('brand-mail-address').textContent='Adresse non disponible.';label.textContent=err.message;}update();};
 const invalidate=()=>{revision++;if(alive()&&!locked)preview.replaceChildren();update();};
 const listeners=[];for(const id of ['op-recipient','op-signature','op-subject','op-body']){const el=dialog.querySelector('#'+id);if(el){el.addEventListener('input',invalidate);listeners.push([el,'input']);}}
 const reviewed=dialog.querySelector('#op-reviewed');if(reviewed){reviewed.addEventListener('change',invalidate);listeners.push([reviewed,'change']);}
 const dispose=()=>{disposed=true;for(const [el,event]of listeners)el.removeEventListener(event,invalidate);dialog.removeEventListener('close',dispose);};dialog.addEventListener('close',dispose,{once:true});
 prepare.onclick=async()=>{
  if(!ready()||busy||locked)return;busy=true;update();const captured=snapshot(),atRevision=revision;preview.textContent='Préparation de la prévisualisation…';
  try{
   const message=await store.brandGmail('prepare',record.brand_id,{contact_id:record.id,draft_version:getSavedDraft().version});
   if(!alive())return;if(!ready()||captured!==snapshot()||revision!==atRevision){preview.textContent='Le brouillon ou votre accès a changé. Enregistrez et relisez la nouvelle version.';return;}
   if(message.brand_id!==record.brand_id||message.contact_id!==record.id||address(message.from_email)!==state.email||address(message.recipient)!==address(getDraft().recipient)||message.subject!==getDraft().subject||message.body!==getDraft().body||typeof message.id!=='string')throw Error('La prévisualisation ne correspond plus au brouillon enregistré. Fermez puis rouvrez la fiche.');
   const terminal=message.status!=='prepared';if(terminal)locked=true;
   preview.innerHTML=`<h4>Prévisualisation du message enregistré</h4><p><strong>De :</strong> ${e(message.from_name)} &lt;${e(message.from_email)}&gt;<br><strong>À :</strong> ${e(message.recipient)}<br><strong>Objet :</strong> ${e(message.subject)}</p><pre style="white-space:pre-wrap;font:inherit">${e(message.body)}</pre><p id="brand-mail-result" role="status">${e(states[message.status]||'État à vérifier')}</p>${terminal?'':`<p class="note" id="brand-mail-send-state">${e(canSend()?'Vérifiez une dernière fois l’expéditeur, le destinataire et le contenu avant de confirmer.':statusText(state))}</p><label class="checkrow"><input type="checkbox" id="brand-mail-approved" ${canSend()?'':'disabled'}> Je confirme l’envoi de ce message au destinataire affiché, depuis cette boîte commerciale.</label><button type="button" id="brand-mail-send" disabled>Envoyer ce message maintenant</button>`}`;
   if(terminal)return;
   const check=q('brand-mail-approved'),send=q('brand-mail-send'),result=q('brand-mail-result');
   const unchanged=()=>alive()&&send.isConnected&&revision===atRevision&&captured===snapshot();
   check.onchange=()=>{send.disabled=!canSend()||!unchanged()||!check.checked||locked||busy;};
   send.onclick=async()=>{
    if(!unchanged()||!canSend()||!check.checked||busy||locked)return;
    locked=true;busy=true;send.disabled=true;check.disabled=true;update();result.textContent='Envoi en cours…';
    try{const sent=await store.brandGmail('send',record.brand_id,{id:message.id,confirm:true});if(alive())result.textContent=states[sent.status]||'Résultat à vérifier dans Gmail. Ne renvoyez pas ce message.';}
    catch(err){if(alive())result.textContent=err.message+' Vérifiez l’historique et les messages envoyés dans Gmail avant toute autre tentative.';}
    finally{busy=false;update();}
   };
  }catch(err){if(alive())preview.textContent=err.message;}finally{busy=false;update();}
 };
 void refresh();return {dispose,update,invalidate,refresh};
}

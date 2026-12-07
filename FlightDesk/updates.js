const updateMessages={
 checking:'Проверяем обновления…',
 downloading:'Загружаем обновление…',
 verifying:'Проверяем подпись обновления…',
 installing:'Устанавливаем обновление. Приложение перезапустится. На Mac подтверди системный запрос.',
 current:'У тебя последняя версия FlightDeck.',
 unpublished:'Обновления еще не опубликованы в GitHub Releases.',
 invalid:'Подпись или контрольная сумма обновления не прошла проверку. Установка отменена.',
 unsupported:'Для новой версии требуется более новая macOS.',
 installFailed:'Установка отменена или завершилась ошибкой. Можно попробовать снова.',
 failed:'Не удалось получить обновление. Проверь интернет и попробуй снова.',
 development:'Обновления доступны в установленной версии приложения.'
};
const updateBusyStates=['checking','downloading','verifying','installing'];
let updateState='idle', updateInfo, promptForUpdate=false;
const updateBridge=window.webkit?.messageHandlers?.updateApplication;
const updateRequest=action=>{
 if(updateBridge)updateBridge.postMessage(action);
 else if(window.flightDeckUpdates)window.flightDeckUpdates.request(action).catch(()=>window.flightDeckUpdateStatus('failed'));
 else window.flightDeckUpdateStatus('development');
};
function releaseNotesLanguage(label){
 const heading=label.trim().replace(/[*_:]+/g,'').trim().toLowerCase();
 if(/^(?:🇷🇺\s*)?(ru|русский|на русском|russian|ru\s*[·—-]\s*русский)$/.test(heading))return 'ru';
 if(/^(?:🇬🇧\s*|🇺🇸\s*)?(en|english|in english|английский|en\s*[·—-]\s*english)$/.test(heading))return 'en';
}
function localizedReleaseBlocks(blocks,language){
 const languages={ru:[],en:[]},intro=[];
 let section=intro;
 for(const block of blocks){
  if(block.language)section=languages[block.language];
  else section.push(block);
 }
 const legacyLanguage=intro.some(block=>/[\p{Script=Cyrillic}]/u.test(block.text))?'ru':'en';
 return [...(legacyLanguage===language?intro:[]),...languages[language]];
}
function renderReleaseNotes(container,notes){
 container.replaceChildren();
 const add=(parent,tag,value)=>{
  const element=document.createElement(tag);
  element.textContent=value;
  parent.append(element);
  return element;
 };
 let blocks;
 if(/^\s*<(?:ul|ol|li|p|div|h[1-6])\b/i.test(notes)){
  const template=document.createElement('template');
  template.innerHTML=notes;
  template.content.querySelectorAll('script,style,template').forEach(node=>node.remove());
  const collect=parent=>Array.from(parent.childNodes).flatMap(block=>{
   const text=block.textContent?.trim()||'';
   if(block.nodeName==='DIV'&&block.children.length)return collect(block);
   if(block.nodeName==='UL'||block.nodeName==='OL'){
    const items=Array.from(block.children).filter(item=>item.nodeName==='LI').map(item=>item.textContent.trim()).filter(Boolean);
    return items.length?[{text,items,tag:block.nodeName.toLowerCase()}]:[];
   }
   return text?[{text,language:releaseNotesLanguage(text)}]:[];
  });
  blocks=collect(template.content);
 } else {
  blocks=notes.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
   const item=line.match(/^[-*+]\s+(.+)/),text=line.replace(/^#{1,6}\s+/,'');
   return item?{text:item[1],items:[item[1]],tag:'ul'}:{text,language:releaseNotesLanguage(text)};
  });
 }
 let list;
 for(const block of localizedReleaseBlocks(blocks,appLanguage())){
  if(block.items){
   if(list?.localName!==block.tag){list=document.createElement(block.tag);container.append(list);}
   for(const item of block.items)add(list,'li',item);
  }else{
   list=null;
   add(container,'p',block.text);
  }
 }
 if(!container.childElementCount)add(container,'p',tr('Описание выпуска недоступно.'));
}
function paintUpdateDialog(){
 const status=byId('updateStatus');
 if(!status)return;
 status.textContent=updateMessages[updateState]?tr(updateMessages[updateState]):'';
 const busy=updateBusyStates.includes(updateState);
 byId('releaseVersion').textContent=updateInfo?'FlightDeck v'+updateInfo.version:'';
 byId('releaseDetails').hidden=!updateInfo;
 renderReleaseNotes(byId('releaseNotes'),updateInfo?.notes??'');
 byId('installUpdate').hidden=busy||!updateInfo;
 byId('retryUpdate').hidden=busy||!!updateInfo;
 byId('closeUpdate').disabled=updateState==='installing';
}
window.flightDeckUpdateStatus=state=>{
 if(!Object.hasOwn(updateMessages,state))return;
 updateState=state;
 paintUpdateDialog();
};
window.flightDeckUpdateAvailable=(version,notes)=>{
 if(typeof version!=='string'||typeof notes!=='string')return;
 updateInfo={version,notes};
 updateState='available';
 paintUpdateDialog();
 maybeOfferUpdate();
};
window.flightDeckUpdates?.onStatus(window.flightDeckUpdateStatus);
window.flightDeckUpdates?.onAvailable(window.flightDeckUpdateAvailable);
function checkApplicationUpdate(atLaunch=false){
 if(updateBusyStates.includes(updateState))return;
 promptForUpdate=atLaunch;
 updateInfo=undefined;
 window.flightDeckUpdateStatus('checking');
 updateRequest('check');
}
function maybeOfferUpdate(){
 if(!promptForUpdate||!updateInfo||byId('dialog').open||tourRoot)return;
 promptForUpdate=false;
 openApplicationUpdate();
}
function openApplicationUpdate(){
 openDialog('<h2 id="updateTitle">'+tr('Обновление FlightDeck')+'</h2>'+
 '<section id="releaseDetails" class="release-details" hidden><strong id="releaseVersion"></strong><h3>'+tr('Что нового')+'</h3><div id="releaseNotes"></div></section>'+
 '<p id="updateStatus" role="status" aria-live="polite"></p><div class="update-actions"><button type="button" id="installUpdate" class="primary">'+tr('Обновить')+'</button>'+
 '<button type="button" id="retryUpdate">'+tr('Проверить снова')+'</button><button type="button" id="closeUpdate" data-action="close">'+tr('Закрыть')+'</button></div>','update');
 byId('installUpdate').onclick=()=>{
  if(!updateInfo||updateBusyStates.includes(updateState))return;
  save();
  window.flightDeckUpdateStatus('downloading');
  updateRequest('install');
 };
 byId('retryUpdate').onclick=()=>checkApplicationUpdate();
 if(updateState==='idle')checkApplicationUpdate();
 else paintUpdateDialog();
}
document.addEventListener('click',event=>{if(event.target.closest('[data-action="update"]'))openApplicationUpdate();});
byId('dialog').addEventListener('close',maybeOfferUpdate);
byId('dialog').addEventListener('cancel',event=>{
 if(event.currentTarget.dataset.layout==='update'&&updateState==='installing')event.preventDefault();
});

let applicationUpdateTimer;
function startApplicationUpdates(){
 if(applicationUpdateTimer||!updateBridge&&!window.flightDeckUpdates)return;
 checkApplicationUpdate(true);
 applicationUpdateTimer=setInterval(()=>checkApplicationUpdate(true),30*60*1000);
}

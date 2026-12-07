// Device-only editing state. Neither drafts nor completion undo enter cloudSnapshot().
const editingOwner=()=>cloudSession?.user.id||'';
const cloneEditing=value=>JSON.parse(JSON.stringify(value));
const plannerDraftLifetime=12*60*60*1000;
const plannerDraftEdits=new WeakMap();
let plannerAirportOwner='';
let plannerPage=null;
function openFlightPlanner(html){
 const main=byId('main'),dialog=byId('dialog');
 if(!plannerPage)plannerPage={origin:page,owner:editingOwner(),airport:airportDetail};
 else byId('editForm')?.disposePlannerDraft?.();
 closeCalendar();
 if(dialog.open)dialog.close();
 dialog.replaceChildren();
 page='planner';
 render();
 main.innerHTML=html;
 byId('flightEditorTitle').focus();
}
function closeFlightPlanner(){
 if(!plannerPage)return;
 page=plannerPage.origin;
 airportDetail=plannerPage.airport;
 render();
 document.querySelector('[data-action="new"]')?.focus();
}
function plannerDraft(form){
 return {plannerVersion:2,owner:editingOwner(),fields:[...form.elements].filter(e=>e.name&&e.matches('input,select,textarea')).map(e=>({name:e.name,value:e.value,checked:e.checked})),
  step:Number(form.dataset.planningStep)||0,manualArrival:form.routeDraftState?.(),scroll:form.querySelector('.flight-editor-body')?.scrollTop||0,
  focus:document.activeElement?.form===form?document.activeElement.name:'',estimatedMinutes:form.dataset.estimatedMinutes,
  returnFlight:form.returnFlight||undefined,manualActual:form.completedTimeEdits?.()};
}
function savePlannerDraft(form){
 if(form.dataset.plannerCommitted||!editingOwner()||form.dataset.owner!==editingOwner())return;
 const draft=plannerDraft(form),edit=plannerDraftEdits.get(form);
 if(edit?.lastEditedAt!==undefined)draft.lastEditedAt=edit.lastEditedAt;
 if(!cloudSame(draft,data.flightDraft)){data.flightDraft=draft;save(false);}
}
function discardExpiredPlannerDraft(now=Date.now()){
 const draft=data.flightDraft,owner=editingOwner(),edited=draft?.lastEditedAt;
 if(!owner||draft?.owner!==owner||!Number.isFinite(edited)||edited<=0||now-edited<plannerDraftLifetime)return false;
 const editor=byId('editForm');
 if(plannerAirportOwner===owner||plannerPage?.owner===owner&&editor?.matches('[data-planning]'))return false;
 delete data.flightDraft;
 save(false);
 return true;
}
function restorePlannerDraft(form,draft){
 if(!draft||draft.owner!==editingOwner()||!Array.isArray(draft.fields))return;
 const restore=()=>draft.fields.forEach(({name,value,checked})=>{
  const field=form.elements.namedItem(name);
  if(!field||!field.matches?.('input,select,textarea'))return;
  field.value=value;if(field.type==='checkbox'||field.type==='radio')field.checked=!!checked;
 });
 restore();form.restoreRouteDraftState?.(draft.manualArrival);restore();
 if(draft.estimatedMinutes)form.dataset.estimatedMinutes=draft.estimatedMinutes;
 form.restoreCompletedTimeEdits?.(draft.manualActual,draft.fields);
 form.restorePlanningStep?.(draft.plannerVersion===2?draft.step:draft.step>0?Number(draft.step)+1:0);
 form.querySelector('.flight-editor-body').scrollTop=draft.scroll||0;
 form.elements.namedItem(draft.focus)?.focus({preventScroll:true});
}
function bindPlannerDraft(form,resume){
 form.dataset.owner=editingOwner();
 restorePlannerDraft(form,resume);
 const contents=()=>{const {fields,manualArrival}=plannerDraft(form);return JSON.stringify([fields,manualArrival]);};
 const edit={value:contents(),lastEditedAt:resume?.lastEditedAt};
 plannerDraftEdits.set(form,edit);
 let timer,dirty=false;
 const flush=()=>{clearTimeout(timer);if(form.isConnected&&(dirty||resume))savePlannerDraft(form);};
 const schedule=()=>{
  const value=contents();
  if(value===edit.value)return;
  edit.value=value;
  edit.lastEditedAt=Date.now();
  dirty=true;
  clearTimeout(timer);
  timer=setTimeout(flush,200);
 };
 form.addEventListener('input',schedule);form.addEventListener('change',schedule);
 form.addEventListener('plannerstepchange',()=>{edit.value=contents();flush();});
 window.addEventListener('pagehide',flush);window.addEventListener('beforeunload',flush);
 form.flushPlannerDraft=flush;
 form.disposePlannerDraft=()=>{
  window.removeEventListener('pagehide',flush);window.removeEventListener('beforeunload',flush);
  flush();
 };
}
function requestNewFlight(){
 if(plannerPage?.owner===editingOwner()&&byId('editForm')?.matches('[data-planning]')){byId('flightEditorTitle').focus();return;}
 discardExpiredPlannerDraft();
 const draft=data.flightDraft,owner=editingOwner();
 if(!draft||draft.owner!==owner||!Array.isArray(draft.fields)){editFlight();return;}
 openFlightPlanner('<header class="section-heading planner-page-heading"><h1 id="flightEditorTitle" tabindex="-1">'+tr('Новый рейс')+'</h1></header>'+
  '<section class="panel planner-draft-choice"><h2>'+tr('Черновик рейса')+'</h2><p>'+tr('Продолжить сохранённое заполнение или создать новый рейс?')+'</p>'+
  '<div class="controls"><button type="button" class="primary" id="resumeFlightDraft">'+tr('Продолжить заполнение')+'</button><button type="button" id="newFlightDraft">'+tr('Создать новый рейс')+'</button><button type="button" data-action="cancel-planner">'+tr('Отмена')+'</button></div></section>');
 byId('resumeFlightDraft').onclick=()=>{
  if(editingOwner()!==owner)return;
  if(discardExpiredPlannerDraft()||!data.flightDraft)editFlight(null,false,{});
  else if(data.flightDraft===draft)editFlight(null,false,null,cloneEditing(draft));
 };
 byId('newFlightDraft').onclick=()=>{
  if(editingOwner()!==owner||data.flightDraft&&data.flightDraft!==draft)return;
  delete data.flightDraft;save(false);editFlight(null,false,{});
 };
}
function addPlannerAirport(){
 const form=byId('editForm');if(!form?.matches('[data-planning]'))return;
 if(!editingOwner()||form.dataset.owner!==editingOwner()){notice(tr('Аккаунт изменился. Повтори действие.'));return;}
 savePlannerDraft(form);
 const draft=cloneEditing(data.flightDraft),owner=editingOwner();
 const missing=['dep','arr'].find(key=>!airport(resolveAirportInput(form.elements[key].value)));
 const initialCode=missing?form.elements[missing].value.trim().toUpperCase():'';
 const resume=code=>{
  plannerAirportOwner='';
  if(editingOwner()!==owner)return;
  if(code&&missing){
   const field=draft.fields.find(f=>f.name===missing);
   if(field&&field.value!==code){field.value=code;draft.lastEditedAt=Date.now();}
  }
  data.flightDraft=draft;save(false);editFlight(null,false,null,draft);
 };
 plannerAirportOwner=owner;
 addAirport({owner,initialCode,onAdded:resume,onCancel:()=>resume()});
}
const completionFields=['status','ata','ataDate','actualMinutes'];
function completionContext(leg){
 const {note,depStand,arrStand,...context}=leg;
 return context;
}
function rememberCompletion(root,before,legName='flight'){
 const after=legName==='continuation'?root.continuation:root;
 if(!editingOwner()||!after||legFlown(before)||!legFlown(after))return;
 const fields=Object.fromEntries(completionFields.map(key=>[key,{present:Object.hasOwn(before,key),value:before[key]}]));
 data.completionUndo={...data.completionUndo,[root.id]:{owner:editingOwner(),leg:legName,fields,after:cloneEditing(completionContext(after)),createdAt:Date.now()}};
}
function completionUndoRecord(root){
 if(data.flights.filter(f=>f.id===root.id).length!==1||!data.flights.includes(root))return null;
 const record=data.completionUndo?.[root.id],leg=record?.leg==='continuation'?root.continuation:root;
 return record?.owner===editingOwner()&&leg&&cloudSame(record.after,completionContext(leg))&&legFlown(leg)?record:null;
}
function undoCompletion(id){
 const root=data.flights.find(f=>f.id===id),record=root&&completionUndoRecord(root);
 if(!record){notice(tr('Рейс изменился. Отмена завершения недоступна.'));return false;}
 const leg=record.leg==='continuation'?root.continuation:root;
 for(const key of completionFields){const old=record.fields[key];if(old.present)leg[key]=old.value;else delete leg[key];}
 delete data.completionUndo[id];
 explicitAircraft=true;tail=root.tail;selected=root.id;page='center';save();render();
 notice(tr('Завершение отменено. Предыдущий статус восстановлен.'));return true;
}
function completionUndoButton(root){
 return completionUndoRecord(root)?'<button type="button" data-undo-completion="'+esc(root.id)+'">'+tr('Отменить завершение')+'</button>':'';
}
function completionUndoBanner(){
 const recent=data.flights.filter(f=>completionUndoRecord(f)).sort((a,b)=>data.completionUndo[b.id].createdAt-data.completionUndo[a.id].createdAt)[0];
 return recent?'<aside class="completion-undo" role="status"><span>'+flightNumber(recent)+' · '+tr('Рейс завершён')+'</span>'+completionUndoButton(recent)+'</aside>':'';
}

function cloudReplacementDiff(source,target){
 const group=(rows,key)=>{
  const result=new Map();for(const row of rows||[]){const id=String(row[key]??'');if(!result.has(id))result.set(id,[]);result.get(id).push(row);}return result;
 };
 const collection=(rows,old,key)=>{
  const left=group(rows,key),right=group(old,key),result={added:[],removed:[],changed:[]};
  for(const id of [...new Set([...left.keys(),...right.keys()])].sort()){
   const a=[...(left.get(id)||[])],b=[...(right.get(id)||[])];
   for(let i=a.length-1;i>=0;i--){const same=b.findIndex(value=>cloudSame(a[i],value));if(same>=0){a.splice(i,1);b.splice(same,1);}}
   while(a.length&&b.length)result.changed.push({before:b.shift(),after:a.shift()});
   result.added.push(...a);result.removed.push(...b);
  }
  return result;
 };
 return {flights:collection(source?.flights,target?.flights,'id'),airports:collection(source?.airports,target?.airports,'icao'),
  history:collection(Object.entries(cleanAirportHistory(source?.airportHistory)).map(([icao,a])=>({...a,icao})),Object.entries(cleanAirportHistory(target?.airportHistory)).map(([icao,a])=>({...a,icao})),'icao'),
  profileName:{before:target?.profileName||'',after:source?.profileName||''},profilePhotoChanged:(target?.profilePhoto||'')!==(source?.profilePhoto||'')};
}
function cloudDifferenceFields(before,after,prefix=''){
 const result=[];
 for(const key of [...new Set([...Object.keys(before||{}),...Object.keys(after||{})])].sort()){
  const a=before?.[key],b=after?.[key],path=prefix?prefix+'.'+key:key;
  if(cloudSame(a,b))continue;
  if(a&&b&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b))result.push(...cloudDifferenceFields(a,b,path));
  else result.push({path,before:a,after:b});
 }
 return result;
}
function cloudDiffValue(value,path=''){
 const key=path.split('.').at(-1);
 if(value===undefined||value===null||value==='')return '—';
 if(typeof value==='boolean')return tr(value?'Да':'Нет');
 if(typeof value==='object')return JSON.stringify(value,(key,entry)=>key==='note'?undefined:entry);
 if(key==='status')return tr(String(value));
 if(key==='hubLevel'&&[0,1,2].includes(Number(value)))return tr(['Не является хабом','Хаб первого уровня','Хаб второго уровня'][Number(value)]);
 if(['date','staDate','atdDate','ataDate'].includes(key)&&/^\d{4}-\d{2}-\d{2}$/.test(value))return displayDate(value);
 if(path.startsWith('stages.')&&/^\d{4}-\d{2}-\d{2}T.*Z$/.test(value))return displayDate(value.slice(0,10))+' '+value.slice(11,-1)+' UTC';
 return String(value);
}
const cloudFieldLabels={takeoffFuelKg:'Топливо при взлёте, кг',landingFuelKg:'Топливо при посадке, кг',status:'Статус',date:'Дата',std:'Вылет по плану UTC',sta:'Прилет по плану UTC',staDate:'Дата прилета UTC',
 atd:'Вылет фактически UTC',ata:'Посадка фактически UTC',atdDate:'Дата фактического вылета UTC',ataDate:'Дата фактического прилета UTC',actualMinutes:'Фактическое время полета, мин',
 dep:'Вылет',arr:'Прилет',tail:'Борт',number:'Номер рейса',pax:'Пассажиры',baggageKg:'Загрузка багажа, кг',cargoKg:'Коммерческий груз, кг',
 hubLevel:'Статус хаба',name:'Название аэропорта',nameRu:'Название на русском',nameEn:'Название на английском',cityRu:'Город на русском',cityEn:'Город на английском',timezone:'Часовой пояс IANA',
 stages:'Время этапов',continuation:'Продолжение',fuel:'Заправка',bags:'Загрузка багажа',board:'Посадка',close:'Посадка завершена'};
function cloudDifferenceHTML(source,target){
 const diff=cloudReplacementDiff(source,target);
 const label=(record,kind)=>kind==='flights'?[record.number||record.id,displayDate(record.date)||record.date,record.dep,record.arr].filter(Boolean).join(' · '):[record.icao,record.name||record.nameRu].filter(Boolean).join(' · ');
 const sections=[['flights','Рейсы'],['airports','Аэропорты'],['history','Аэропорты старых рейсов']].map(([kind,title])=>{
  const changes=diff[kind];
  return '<section class="cloud-diff-section"><h3>'+tr(title)+'</h3>'+['added','removed','changed'].map((operation,index)=>{
   const rows=changes[operation];
   return '<details'+(rows.length&&rows.length<=12?' open':'')+'><summary>'+tr(['Будет добавлено','Будет удалено','Будет изменено'][index])+': '+rows.length+'</summary><ul>'+rows.map(row=>{
    const record=operation==='changed'?row.after:row;
    return '<li><strong>'+esc(label(record,kind))+'</strong>'+(operation==='changed'?'<dl>'+cloudDifferenceFields(row.before,row.after).filter(change=>kind!=='flights'||!change.path.split('.').includes('note')).map(change=>
     '<dt>'+esc(change.path.split('.').map(key=>tr(cloudFieldLabels[key]||key)).join(' · '))+'</dt><dd><del>'+esc(cloudDiffValue(change.before,change.path))+'</del> → <strong>'+esc(cloudDiffValue(change.after,change.path))+'</strong></dd>').join('')+'</dl>':'')+'</li>';
   }).join('')+'</ul></details>';
  }).join('')+'</section>';
 }).join('');
 return sections+'<section class="cloud-diff-section"><h3>'+tr('Профиль')+'</h3><p>'+tr('Имя')+': '+esc(diff.profileName.before||'—')+' → '+esc(diff.profileName.after||'—')+'</p><p>'+tr(diff.profilePhotoChanged?'Фотография профиля изменится':'Фотография профиля не изменится')+'</p></section>';
}
function reviewCloudReplacement(choice,conflict){
 if(cloudBusy||!cloudSession||!conflict)return;
 const expected=cloneEditing({...conflict,owner:conflict.owner||editingOwner()});
 if(expected.owner!==editingOwner())return;
 const download=choice==='download',source=download?expected.remote:expected.local,target=download?expected.local:expected.remote;
 if(!source)return;
 const title=tr(download?'Заменить данные на компьютере':'Заменить данные в облаке');
 openDialog('<h2 id="cloudReviewTitle" tabindex="-1">'+title+'</h2><p>'+tr('Проверь изменения. Будет заменена вся выбранная копия, включая рейсы, аэропорты и профиль.')+'</p>'+
  '<p class="muted">'+tr('Удалённые и изменённые данные будут заменены. Последующая синхронизация передаст изменения на другие устройства.')+'</p>'+
  '<div class="cloud-diff">'+cloudDifferenceHTML(source,target)+'</div><label class="clear-confirm"><input id="replacementConsent" type="checkbox">'+tr('Я проверил различия и подтверждаю замену этой копии.')+'</label>'+
  '<p id="replacementStatus" role="status" aria-live="polite"></p><div class="controls"><button data-action="close">'+tr('Отмена')+'</button><button id="confirmReplacement" type="button" disabled>'+title+'</button></div>','cloud-review');
 const dialog=byId('dialog'),consent=byId('replacementConsent'),button=byId('confirmReplacement');
 dialog.setAttribute('aria-labelledby','cloudReviewTitle');byId('cloudReviewTitle').focus();
 consent.onchange=()=>button.disabled=!consent.checked;
 button.onclick=async()=>{
  if(!consent.checked||cloudBusy)return;
  cloudBusy=true;clearTimeout(cloudTimer);updateCloudIndicator();
  const controls=[...dialog.querySelectorAll('button,input')];controls.forEach(e=>e.disabled=true);
  const prevent=event=>event.preventDefault();dialog.addEventListener('cancel',prevent);
  try{
   const result=await synchronizeCloud(choice,{...expected,confirmedChoice:choice});
   if(!result.message)throw Error('Журнал изменился. Нажми «Синхронизировать» и проверь копии снова.');
   cloudConflict=null;cloudState='ready';cloudStatus=result.message;dialog.close();render();
  }catch(error){if(editingOwner()===expected.owner){const status=dialog.querySelector('#replacementStatus');if(status)status.textContent=cloudMessage(error.message);consent.checked=false;cloudState='error';}}
  finally{cloudBusy=false;dialog.removeEventListener('cancel',prevent);controls.forEach(e=>e.disabled=false);button.disabled=true;updateCloudIndicator();}
 };
}

function applySelectedFlightStatus(){
 const f=flight(),status=byId('status')?.value;
 if(!f||!status||status===displayRouteLeg(f).status)return;
 if(status==='Уход на запасной'||isDiversion(displayRouteLeg(f)))editFlight(f,status==='Уход на запасной');
 else changeFlightStatus(f,status);
}

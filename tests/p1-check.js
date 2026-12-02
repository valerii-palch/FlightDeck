async function verifyP1Scenarios(capture='cloud',language='ru'){
 const check=(ok,message)=>{if(!ok)throw Error('P1: '+message);};
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const saved={data,cloudSession,cloudBase,cloudRemoteBase,cloudConflict,cloudBusy,cloudState,cloudStatus,journalOwner,page,tail,selected,explicitAircraft,
  request:cloudRequest,queue:queueCloudSync,languages:window.flightDeckSystemLanguages,promptForUpdate,updateInfo};
 clearTimeout(cloudTimer);queueCloudSync=()=>{};cloudBusy=false;promptForUpdate=false;updateInfo=undefined;
 cloudSession={user:{id:'p1-test',email:'test@example.test'},expiresAt:Date.now()+3600000,access_token:'synthetic'};
 journalOwner='p1-test';cloudBase=cloudRemoteBase=cloudConflict=null;
 window.flightDeckSystemLanguages=[language];applyLanguage();
 const airports=[{icao:'UUEE',name:'Departure',countryCode:'RU',timezone:'Europe/Moscow'},{icao:'VVCR',name:'Arrival',countryCode:'VN',timezone:'Asia/Ho_Chi_Minh'},{icao:'USPP',name:'Alternate',countryCode:'RU',timezone:'Asia/Yekaterinburg'}];
 data={airports:cloneEditing(airports),flights:[],preferences:{profileName:'Local Pilot'}};
 let backend={version:7,journal:{flights:[],airports:[],profileName:'Remote Pilot',profilePhoto:'',airportHistory:{}}},writes=0;
 cloudRequest=async(path,options={})=>{
  check(path.includes('flightdeck_journals'),'only the synthetic logbook endpoint');
  if(!options.method)return [cloneEditing(backend)];
  if(options.method==='PATCH'&&!path.endsWith('version=eq.'+backend.version))return [];
  writes++;backend={version:options.body.version,journal:cloneEditing(options.body.journal)};return [cloneEditing(backend)];
 };
 const set=(form,name,value)=>{form.elements[name].value=value;form.elements[name].dispatchEvent(new Event('input',{bubbles:true}));};
 const fields=form=>Object.fromEntries([...form.elements].filter(e=>e.name&&e.matches('input,select,textarea')).map(e=>[e.name,e.value]));
 page='home';render();editFlight();
 let form=byId('editForm');
 for(const [name,value] of Object.entries({flightCode:'AFL',number:'002S',airline:'Custom airline',dep:'UUEE',arr:'ZZZZ',date:displayDate(dateUTC()),std:'23:50',sta:'01:10',staDate:displayDate(datePlus(dateUTC(),1)),pax:'0',baggageKg:'12',cargoKg:'0'}))set(form,name,value);
 form.restorePlanningStep(2);
 const before=fields(form);addPlannerAirport();
 check(!!byId('airportForm'),'airport form opened from planner');
 byId('dialog').close();await wait(80);
 form=byId('editForm');check(!!form,'cancel returns to planner');
 check(cloudSame(fields(form),before),'cancel keeps every raw field and zero values');
 check(form.dataset.planningStep==='2','planner step restored');
 addPlannerAirport();
 const af=byId('airportForm');
 for(const [name,value] of Object.entries({icao:'ZZZZ',cityRu:'Тестовый город',nameRu:'Тестовый аэропорт',timezone:'Europe/Moscow'}))set(af,name,value);
 af.requestSubmit();await wait(100);
 form=byId('editForm');check(!!form&&!!airport('ZZZZ'),'airport saved and planner restored');
 check(cloudSame(fields(form),before),'adding an airport keeps all planner input');
 check(form.dataset.planningStep==='2','step survives airport creation');
 const draftForCapture=cloneEditing(data.flightDraft);
 // The raw draft must also retain partially entered or invalid values.
 form.restorePlanningStep(0);set(form,'std','25:99');savePlannerDraft(form);addPlannerAirport();byId('dialog').close();await wait(80);
 check(byId('editForm').elements.std.value==='25:99','invalid raw time is not discarded');
 byId('editForm').dataset.plannerCommitted='true';byId('dialog').close();
 const makeFlight=()=>({id:'p1-flight',number:'AFL 002S',tail:fleet[0].tail,dep:'UUEE',arr:'VVCR',date:dateUTC(),std:'00:10',sta:'01:40',status:'Запланирован',pax:42,note:'Original'});
 data.flights=[makeFlight()];tail=fleet[0].tail;selected='p1-flight';explicitAircraft=true;page='center';render();
 document.querySelector('[data-next-stage]').click();
 const f=data.flights[0],stagesBefore=JSON.stringify(f.stages);
 check(f.status==='Запланирован'&&Number.isFinite(Date.parse(f.stages.fuel)),'clock recording does not change status');
 byId('status').value='Вылетел';byId('status').dispatchEvent(new Event('change',{bubbles:true}));
 check(f.status==='Запланирован','selecting a status is only a preview');
 byId('applyFlightStatus').click();
 check(f.status==='Вылетел'&&f.atd&&JSON.stringify(f.stages)===stagesBefore,'applying status preserves milestone times');
 changeFlightStatus(f,'Выполнен');
 check(!!document.querySelector('[data-undo-completion]'),'completion offers undo after navigation');
 data=JSON.parse(JSON.stringify(data));data.flights[0].note='Corrected note';
 document.querySelector('[data-undo-completion]').click();
 check(data.flights[0].status==='Вылетел'&&!data.flights[0].ata&&data.flights[0].atd,'undo restores flight state and departure');
 check(data.flights[0].note==='Corrected note'&&JSON.stringify(data.flights[0].stages)===stagesBefore,'undo keeps independent corrections');
 const root={...makeFlight(),status:'Уход на запасной',diversionAirport:'USPP',atd:'00:15',ata:'00:30',continuation:{date:dateUTC(),std:'00:40',sta:'02:00',atd:'00:45',status:'Вылетел'}};
 data.flights=[root];selected=root.id;render();editActualFlight(continuationLeg(root),false,root);
 const actual=byId('editForm');actual.elements.status.value='Выполнен';set(actual,'ataDate',displayDate(dateUTC()));set(actual,'ata','01:30');actual.requestSubmit();
 check(root.continuation.status==='Выполнен'&&!!completionUndoRecord(root),'continuation completion is undoable');
 undoCompletion(root.id);check(root.status==='Уход на запасной'&&root.ata==='00:30'&&root.continuation.status==='Вылетел'&&!root.continuation.ata,'inbound alternate data survives undo');
 const localFlight={...makeFlight(),status:'Вылетел',atd:'00:15',stages:{fuel:'2026-11-20T00:00:00Z'},mobileExtra:{retained:true}};
 data.flights=[localFlight,{...makeFlight(),id:'local-only',number:'LOCAL'}];data.preferences={profileName:'Local Pilot'};data.airports=cloneEditing(airports);
 backend={version:7,journal:{...cloudSnapshot(),flights:[{...localFlight,ata:'04:35',status:'Выполнен',stages:{fuel:'2026-11-20T00:05:00Z'}},{...makeFlight(),id:'remote-only',number:'REMOTE'}],profileName:'Remote Pilot',airports:airports.map(a=>({...a,hubLevel:2}))}};
 const original=cloneEditing(cloudSnapshot());
 const conflict=()=>({owner:editingOwner(),version:backend.version,local:cloudSnapshot(),remote:cloneEditing(backend.journal)});
 page='pilot';cloudConflict=conflict();render();byId('cloudDownload').click();
 check(byId('dialog').getAttribute('aria-labelledby')==='cloudReviewTitle','comparison dialog is named');
 check(byId('confirmReplacement').disabled&&!byId('replacementConsent').checked,'replacement requires separate unchecked consent');
 const comparison=byId('dialog').querySelector('.cloud-diff').textContent;
 if(language==='en')check(!/[А-Яа-яЁё]/.test(comparison),'comparison labels and canonical statuses are translated');
 check(comparison.includes('LOCAL')&&comparison.includes('REMOTE')&&comparison.includes('04:35')&&comparison.includes('00:05:00'),'detailed added, removed and nested changed records');
 byId('confirmReplacement').click();check(writes===0&&cloudSame(original,cloudSnapshot()),'no replacement before consent');
 byId('dialog').close();check(cloudSame(original,cloudSnapshot()),'cancel keeps local journal');
 reviewCloudReplacement('download',conflict());byId('replacementConsent').checked=true;byId('replacementConsent').dispatchEvent(new Event('change'));
 await byId('confirmReplacement').onclick();
 check(cloudSame(cloudComparable(backend.journal,cloudSnapshot()),cloudSnapshot()),'confirmed download applies exactly the reviewed copy');
 check(data.flights[0].mobileExtra.retained,'unknown shared fields are preserved');
 data.flights=[localFlight];data.preferences={profileName:'Local Pilot'};
 const stale=conflict();reviewCloudReplacement('upload',stale);backend.version++;
 byId('replacementConsent').checked=true;byId('replacementConsent').dispatchEvent(new Event('change'));const priorWrites=writes;
 await byId('confirmReplacement').onclick();
 check(writes===priorWrites&&!!byId('replacementStatus').textContent,'stale cloud revision cannot be confirmed');
 byId('dialog').close();reviewCloudReplacement('upload',conflict());byId('replacementConsent').checked=true;byId('replacementConsent').dispatchEvent(new Event('change'));
 await byId('confirmReplacement').onclick();check(cloudSame(cloudSnapshot(),backend.journal),'confirmed upload preserves the selected full copy');
 check(!('flightDraft' in backend.journal)&&!('completionUndo' in backend.journal),'device-only metadata never synchronizes');
 window.showP1Scenario=view=>{
  if(byId('dialog').open)byId('dialog').close();
  if(view==='draft'){data.flightDraft=draftForCapture;editFlight(null,false,null,draftForCapture);}
  else if(view==='undo'){data.flights=[{...makeFlight(),status:'Вылетел',atd:'00:15'}];selected='p1-flight';page='center';changeFlightStatus(data.flights[0],'Выполнен');}
  else {data.flights=[localFlight];data.preferences={profileName:'Local Pilot'};backend.journal={...cloudSnapshot(),flights:[{...localFlight,ata:'04:35',status:'Выполнен'}],profileName:'Remote Pilot'};page='pilot';render();reviewCloudReplacement('download',conflict());}
 };
 window.restoreP1Fixture=()=>{
  if(byId('editForm'))byId('editForm').dataset.plannerCommitted='true';
  if(byId('dialog').open)byId('dialog').close();clearTimeout(cloudTimer);
  ({data,cloudSession,cloudBase,cloudRemoteBase,cloudConflict,cloudBusy,cloudState,cloudStatus,journalOwner,page,tail,selected,explicitAircraft,promptForUpdate,updateInfo}=saved);
  cloudRequest=saved.request;queueCloudSync=saved.queue;window.flightDeckSystemLanguages=saved.languages;applyLanguage();render();
 };
 showP1Scenario(capture);await wait(150);
 return 'PASS: airport draft round-trip and cancel, isolated milestone/status controls, ordinary and alternate completion undo, explicit cloud review, stale-revision protection, shared-data preservation ('+language+')';
}

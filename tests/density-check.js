// Native WebKit/Electron UI review. Synthetic account only; never attaches a real session.
const densityViews=['diversion-journal','diversion-history','home-full-route','completed-badges','home','center','flight-weather','journal','fleet','fleet-a350','fleet-b777','aircraft','airports','airport','airport-form','pilot','profile-name','photo-crop','settings','planner','actual','loading','loading-a350','loading-b777','review','edit','draft','stage','fuel','stand','diversion','delete','backup','clear-flights','clear-airports','conflict','replacement','update','calendar','notice','login','splash','tour-0','tour-1','tour-2','tour-3','tour-4','empty-home','empty-journal','large-journal','pilot-achievements','center-stages','feedback','return-prompt','continuation','continuation-actual','home-scheduled','home-active','home-diversion','theme-morning','theme-day','theme-evening','theme-night'];
function prepareDensityReview(language='ru') {
 queueCloudSync=()=>{};clearTimeout(cloudTimer);cloudBusy=false;
 cloudSession={user:{id:'density-review',email:'synthetic@example.test'},expiresAt:Date.now()+3600000};journalOwner='density-review';
 window.flightDeckSystemLanguages=[language];applyLanguage();
 data={preferences:{profileName:language==='ru'?'Тестовый пилот':'Synthetic pilot'},airports:[
 {icao:'UUEE',iata:'SVO',cityRu:'Москва',cityEn:'Moscow',nameRu:'Международный аэропорт Шереметьево имени А. С. Пушкина',nameEn:'Sheremetyevo Alexander S. Pushkin International Airport',timezone:'Europe/Moscow',countryCode:'RU',hubLevel:1},
 {icao:'VVCR',iata:'CXR',cityRu:'Нячанг',cityEn:'Nha Trang',nameRu:'Международный аэропорт Камрань',nameEn:'Cam Ranh International Airport',timezone:'Asia/Ho_Chi_Minh',countryCode:'VN',hubLevel:2}],flights:[]};
 aviationWeather.cache.clear();aviationWeather.retry.clear();aviationWeather.failures.clear();
 const f={id:'density-flight',number:'AFL 0295',tail:fleet[1].tail,dep:'VVCR',arr:'UUEE',date:'2026-12-01',std:'07:00',sta:'18:00',atd:'07:46',ata:'18:31',status:'Выполнен',pax:298,type:'Регулярный'};
 data.flights=[f];tail=f.tail;selected=f.id;explicitAircraft=true;query='';journalQuery='';airportFilter='all';airportCountryFilter='RU';regionFilter='all';airportListPage=0;
 const weatherDate=new Date().toISOString(),weatherToken=weatherDate.slice(8,10)+weatherDate.slice(11,13)+weatherDate.slice(14,16);
 aviationWeather.request=async(product,ids)=>ids.map(icaoId=>product==='metar'?{icaoId,obsTime:Date.now()/1000,rawOb:`METAR ${icaoId} ${weatherToken}Z 24008KT 9999 SCT030 05/02 Q1018`,temp:5,wdir:240,wspd:8,visib:'6+',altim:1018,clouds:[{cover:'SCT',base:3000}]}:{icaoId,issueTime:new Date().toISOString(),validTimeFrom:Date.now()/1000-3600,validTimeTo:Date.now()/1000+86400,rawTAF:`TAF ${icaoId} ${weatherToken}Z 0612/0712 24008KT 9999 SCT030`});
 page='home';render();byId('splash').classList.add('ready');byId('splash').setAttribute('aria-hidden','true');byId('accessGate').hidden=true;
 document.querySelector('.shell').inert=false;
 window.densityFlight=f;
}
async function densityView(name) {
 if(tourRoot)finishTour();
 const dialog=byId('dialog');
 if(dialog.open)await new Promise(resolve=>{dialog.addEventListener('close',resolve,{once:true});dialog.close();});
 closeCalendar();
 await new Promise(r=>setTimeout(r,0));
 byId('splash').classList.add('ready');byId('splash').setAttribute('aria-hidden','true');byId('accessGate').hidden=true;
 data.flights=[densityFlight];cloudSession={user:{id:'density-review',email:'synthetic@example.test'},expiresAt:Date.now()+3600000};page='home';render();
 const form=()=>byId('editForm');
 const planner=()=>editFlight(null,false,{dep:'VVCR',arr:'UUEE',date:'2026-12-01',std:'07:00',sta:'18:00',tail:fleet[1].tail,status:'Выполнен'});
 if(name==='home-full-route'||name==='completed-badges'){await reviewCompletedRoute(name);}
 else if(name.startsWith('theme-')){daylightPreference=name.slice(6);updateDaylight();editSettings();}
 else if(name.startsWith('home-')){const f={...densityFlight,status:name==='home-scheduled'?'Запланирован':name==='home-active'?'Вылетел':'Уход на запасной'};delete f.ata;if(name==='home-scheduled')delete f.atd;if(name==='home-diversion'){f.diversionAirport='USPP';f.continuation={date:f.date,std:'20:00',sta:'22:00',atd:'20:10',dep:'USPP',arr:f.arr,status:'Вылетел'};}data.flights=[f];page='home';render();}
 else if(['home','center','journal','fleet','airports','pilot'].includes(name)){page=name;render();}
 else if(name.startsWith('fleet-')){page='fleet';fleetSlide=name==='fleet-a350'?1:2;render();}
 else if(name==='aircraft'){detailTail=fleet[1].tail;page='aircraft';render();}
 else if(name==='airport')openAirportCard('UUEE');
 else if(name==='flight-weather')document.querySelector('[data-action=flight-weather]').click();
 else if(name==='airport-form')addAirport();
 else if(name==='pilot-achievements'){page='pilot';render();document.querySelector('.achievement-grid').scrollIntoView({block:'center'});}
 else if(name==='center-stages'){page='center';render();document.querySelector('.flight-danger').scrollIntoView({block:'end'});}
 else if(name==='feedback')openFeedback();
 else if(name==='return-prompt')offerReturnFlight(densityFlight);
 else if(name==='continuation'){const f={...densityFlight,status:'Уход на запасной',diversionAirport:'USPP'};data.flights=[f];editContinuation(f);}
 else if(name==='diversion-journal'||name==='diversion-history'){await checkDiversions(name);}
 else if(name==='continuation-actual'){const f={...densityFlight,status:'Уход на запасной',diversionAirport:'USPP',continuation:{date:densityFlight.date,std:'20:00',sta:'22:00',atd:'20:05',dep:'USPP',arr:'UUEE',status:'Вылетел'}};data.flights=[f];editFlight(f);}
 else if(name==='profile-name')editProfileName();
 else if(name==='photo-crop'){const img=new Image();img.src=brandImage;await img.decode();editProfileCrop(img,profilePhotoOwner());}
 else if(name==='settings')editSettings();
 else if(['planner','actual','loading','loading-a350','loading-b777','review'].includes(name)){
  planner();if(name.startsWith('loading')){const a=fleet[name==='loading'?0:name==='loading-a350'?1:2];form().elements.tail.value=a.tail;form().elements.tail.dispatchEvent(new Event('input',{bubbles:true}));}
  if(name!=='planner')form().restorePlanningStep(name==='actual'?1:name==='review'?3:2);
 }
 else if(name==='edit')editFlightDetails(densityFlight);
 else if(name==='draft'){planner();savePlannerDraft(form());closeFlightPlanner();requestNewFlight();}
 else if(name==='stage'||name==='fuel'){page='center';render();editStage(name==='fuel'?'fuel':'bags');}
 else if(name==='stand')manualStand(densityFlight,'dep');
 else if(name==='diversion')editFlight(densityFlight,true);
 else if(name==='delete')confirmFlightDeletion(densityFlight);
 else if(name==='backup')backup();
 else if(name.startsWith('clear-'))confirmCollectionClear(name==='clear-flights'?'flights':'airports');
 else if(name==='conflict')openDialog(cloudConflictPanel({local:cloudSnapshot(),remote:{...cloudSnapshot(),flights:[]}},''));
 else if(name==='replacement')reviewCloudReplacement('download',{owner:editingOwner(),local:cloudSnapshot(),remote:{...cloudSnapshot(),flights:[]}});
 else if(name==='update')openApplicationUpdate();
 else if(name==='calendar'){planner();const anchor=form().querySelector('[data-action="pick-date"]');openCalendar(anchor,'2026-12-01',()=>{});}
 else if(name==='notice')notice(tr('Не удалось открыть ссылку в браузере.'));
 else if(name==='login'){cloudSession=null;render();byId('cloudStatus').textContent=tr('Не удалось открыть ссылку в браузере.');}
 else if(name==='splash'){byId('splash').classList.remove('ready');byId('splash').removeAttribute('aria-hidden');}
 else if(name.startsWith('tour-')){startTour();tourIndex=Number(name.slice(5));showTourStep();}
 else if(name.startsWith('empty-')){data.flights=[];page=name.slice(6);render();}
 else if(name==='large-journal'){data.flights=Array.from({length:250},(_,i)=>({...densityFlight,id:'density-'+i,number:'AFL '+String(i).padStart(4,'0')}));page='journal';render();}
 document.getAnimations().forEach(a=>{if(Number.isFinite(a.effect?.getComputedTiming().endTime))a.finish();});
 if(name==='home'||name==='airport'){await aviationWeather.ensure(['UUEE','VVCR'],true);updateWeatherPanels();}
 await new Promise(r=>setTimeout(r,150));
 return densityGeometry(name);
}
function densityGeometry(name){
 const failures=[];
 const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
 const rect=e=>e.getBoundingClientRect();
 const middle=r=>(r.top+r.bottom)/2;
 const apart=(x,y)=>Math.abs(x-y)>1;
 for(const e of document.querySelectorAll('.sidebar .nav-label'))if(e.scrollWidth>e.clientWidth+1)failures.push('menu clips '+e.textContent);
 const d=byId('dialog');if(d.open){const r=d.getBoundingClientRect();if(r.top<0||r.bottom>innerHeight+1||r.left<0||r.right>innerWidth+1)failures.push('dialog outside viewport');}
 if(name.startsWith('home')||name==='empty-home'){
  const w=byId('main').parentElement;if(innerWidth>=800&&innerHeight>=600&&w.scrollHeight>w.clientHeight+1)failures.push('home scroll '+w.scrollHeight+'/'+w.clientHeight);
  for(const e of document.querySelectorAll('.dashboard-card'))if(e.scrollHeight>e.clientHeight+1)failures.push('card overflow '+e.className);
  if(innerWidth>=800){
   const bounds=selector=>document.querySelector(selector).getBoundingClientRect();
   const latest=bounds('.dashboard-latest'),activity=bounds('.dashboard-activity'),fleetCard=bounds('.dashboard-fleet'),airports=bounds('.dashboard-airports');
   const gap=activity.left-latest.right;
   if([latest.top-activity.top,latest.bottom-airports.bottom,fleetCard.top-activity.bottom-gap,airports.top-fleetCard.bottom-gap].some(delta=>Math.abs(delta)>1))failures.push('dashboard edges and gaps misaligned');
  }
  if(name==='empty-home'&&document.querySelector('.flight-summary-number button'))failures.push('empty flight has a link');
  const endpoints=[...byId('main').querySelectorAll('.route-summary-endpoint')];
  if(endpoints.length===2){
   for(const selector of ['.route-local .clock-value','.route-city','.code b']){
    const [dep,arr]=endpoints.map(e=>e.querySelector(selector));
    if(dep&&arr&&apart(rect(dep).top,rect(arr).top))failures.push('route height '+selector);
   }
   endpoints.forEach((e,i)=>{
    const edge=i?'right':'left';
    if(['.time','.route-local','.code b'].some(s=>apart(rect(e.querySelector(s))[edge],rect(e.firstElementChild)[edge])))failures.push('route edge '+edge);
   });
  }
 }
 if(name.includes('journal')&&innerWidth>720){
  for(const row of byId('main').querySelectorAll('.flight-board tbody:not(.board-date-heading) tr')){
   for(const cell of row.cells){
    const children=[...cell.children].filter(visible);
    if(!children.length)continue;
    const bounds=cell.rowSpan>1?rect(row.parentElement):rect(row);
    const center=(rect(children[0]).top+rect(children.at(-1)).bottom)/2;
    if(apart(center,middle(bounds)))failures.push('journal content off center in column '+(cell.cellIndex+1));
   }
  }
 }
 if(name==='settings'){
  const list=d.querySelector('.settings-list'),close=d.querySelector('.settings-header button');
  const before=rect(close).top;
  list.scrollTop=list.scrollHeight;
  if(apart(rect(close).top,before)||rect(close).bottom>innerHeight)failures.push('settings close button moves while scrolling');
  if([...list.querySelectorAll('button.settings-row,.theme-choice')].some(e=>rect(e).height<44))failures.push('settings controls too short');
  list.scrollTop=0;
 }
 if(name.startsWith('loading')){const e=formBody();if(innerHeight>=620&&e.scrollHeight>e.clientHeight+1)failures.push('loading scroll '+e.scrollHeight+'/'+e.clientHeight);}
 const main=byId('main');if(main&&main.scrollWidth>main.clientWidth+1)failures.push('main horizontal overflow '+main.scrollWidth+'/'+main.clientWidth);
 if(name==='calendar'&&!calendarPopup?.open)failures.push('calendar missing');
 const buttons=[...document.querySelectorAll('dialog[open] button')].filter(visible);
 return {name,size:[innerWidth,innerHeight],failures,buttons:buttons.length,bodyFont:getComputedStyle(document.body).fontSize,blocks:name.startsWith('home')?[...document.querySelector('.dashboard-latest').children].map(e=>[e.className,e.getBoundingClientRect().height,getComputedStyle(e).marginTop,getComputedStyle(e).marginBottom]):undefined};
}
function formBody(){return document.querySelector('.flight-editor-body');}
window.prepareDensityReview=prepareDensityReview;
window.densityView=densityView;
window.densityGeometry=densityGeometry;
window.verifyDensitySuite=async function(){
 if(tourRoot)finishTour();if(byId('dialog').open)byId('dialog').close();await new Promise(r=>setTimeout(r,50));prepareDensityReview(appLanguage());
 const results=[];
 for(const theme of ['morning','day','evening','night']){results.push(await verifyFlightLayout(theme));restoreFlightLayoutFixture();}
 results.push(await verifyIntroExperience(2,appLanguage()));restoreIntroFixture();
 results.push(await verifyFlightUpdates(appLanguage()));restoreFlightUpdateFixture();
 prepareDensityReview(appLanguage());return results;
};

async function checkDiversions(view){
 const check=(condition,message)=>{if(!condition)throw Error('Diversion: '+message);};
 const root={...densityFlight,status:'Вылетел',std:'15:00',atd:'15:05',sta:'18:00',ata:'',pax:180,note:'legacy-only'};
 data.airports.push({icao:'USSS',cityRu:'Екатеринбург',cityEn:'Yekaterinburg',timezone:'Asia/Yekaterinburg'},
  {icao:'UHSS',cityRu:'Южно-Сахалинск',cityEn:'Yuzhno-Sakhalinsk',timezone:'Asia/Sakhalin'});
 data.flights=[root];page='center';explicitAircraft=true;selected=root.id;render();
 const field=(form,name,value)=>{
  form.elements[name].value=value;form.elements[name].dispatchEvent(new Event('input',{bubbles:true}));
 };
 const actual=(alternateCode,atd,ata,local=false)=>{
  document.querySelector(alternateCode?'[data-action="divert"]':
   isDiversion(root)?'[data-action="edit-leg"][data-leg-index="'+currentLegIndex(root)+'"]':'[data-action="record-times"]').click();
  const form=byId('editForm');
  const status=alternateCode?'Уход на запасной':ata?'Выполнен':'Вылетел';
  if(alternateCode)field(form,'diversionAirport',alternateCode);
  field(form,'atdDate','01.12.2026');field(form,'atd',atd);
  if(ata){
   field(form,local?'ataLocalDate':'ataDate',local?'02.12.2026':'01.12.2026');
   field(form,local?'ataLocal':'ata',ata);
  }
  form.requestSubmit();
  check(!byId('dialog').open,'actual editor saved '+status+' '+alternateCode);
 };
 const plan=(arrival,type)=>{
  const planned=flightTimes(root).scheduledArrival;
  const stamp=new Date(planned).toISOString();
  document.querySelector('[data-action="continuation"]').click();
  const form=byId('editForm'),last=physicalLegs(root).at(-1);
  check(form.elements.std.value===stamp.slice(11,16)&&form.elements.sta.value===stamp.slice(11,16)&&
   form.elements.date.value===displayDate(stamp.slice(0,10))&&form.elements.staDate.value===form.elements.date.value,'same original planned instant');
  check(form.elements.localDeparture.value===airportLocalStamp(last.arr,planned).slice(11)&&
   form.elements.localArrival.value===airportLocalStamp(root.arr,planned).slice(11),'local times use their own airports');
  check(form.elements.dep.value===last.arr&&form.elements.arr.value===root.arr,'onward endpoints');
  if(type)field(form,'type',type);
  if(arrival)field(form,'sta',arrival);
  byId('plannerNext').click();byId('plannerNext').click();byId('plannerSave').click();
  check(page==='center'&&data.flights.length===1,'same root after planner save');
  check(!root.continuation.atd&&!root.continuation.ata,'fresh leg has empty facts');
 };
 actual('USSS','15:05','18:37');
 check(awaitingContinuation(root)&&!Number.isFinite(destinationArrival(root))&&transportedPassengers([root])===0,'first alternate landing');
 editContinuation(root);closeFlightPlanner();check(awaitingContinuation(root),'cancel keeps recorded landing');
 plan(null,'Перегоночный');check(root.continuation.pax===0,'empty ferry saved');
 actual(null,'18:45','');check(!Number.isFinite(flightTimes(root.continuation).estimatedArrival)&&routeProgress(root)===0,'zero-duration plan');
 actual('USSS','18:45','19:05');
 plan('20:00',null);check(root.continuation.type==='Перегоночный'&&root.continuation.pax===0,'ferry inherited');
 actual(null,'19:15','');actual('UHSS','19:15','06:45',true);
 check(displayRouteLeg(root).ata==='19:45'&&awaitingContinuation(root),'local landing crosses midnight');
 check(root.continuation.std==='18:00'&&root.continuation.sta==='20:00','manual plan preserved after change of landing airport');
 const waiting=JSON.parse(JSON.stringify(root));
 plan(null,null);check(root.continuation.std==='18:00','new leg defaults to original schedule');
 actual(null,'20:05','');actual(null,'20:05','21:00');
 check(physicalLegs(root).length===4&&flightAirborneMinutes(root)===317,'four airborne legs without ground time');
 check(transportedPassengers(data.flights)===180&&root.note==='legacy-only','final passengers and legacy note');
 check(undoCompletion(root.id)&&transportedPassengers(data.flights)===0,'undo final completion');
 actual(null,'20:05','21:00');check(transportedPassengers(data.flights)===180,'resave');
 if(view==='diversion-history'){byId('continuationPanel').scrollIntoView({block:'center'});return;}
 data.flights=[waiting];page='journal';render();
 const group=document.querySelector('.flight-board tbody.board-linked'),rows=[...group.rows];
 check(group.dataset.arrival==='neutral','awaiting onward flight is neutral');
 check(rows.map(row=>row.querySelector('.flight-kind span').textContent).join('/')===
  [3,2,1].map(n=>tr('Участок')+' '+n).join('/'),'newest leg first with flight-order numbering');
 const action=group.querySelector('.board-group-action'),arrow=action.querySelector('button');
 check(group.querySelectorAll('button[data-flight]').length===1&&action.rowSpan===3,'one arrow spans all legs');
 const bounds=group.getBoundingClientRect(),buttonBounds=arrow.getBoundingClientRect();
 check(Math.abs(bounds.top+bounds.height/2-buttonBounds.top-buttonBounds.height/2)<=2,'one arrow centered in group');
 check(rows.length===3&&rows[1].querySelectorAll('.board-route')[0].textContent===rows[1].querySelectorAll('.board-route')[1].textContent,'group includes same-airport leg');
 for(const row of rows){
  check(row.querySelector('.board-original:not([aria-hidden]) del')?.textContent===airportCity(root.arr)&&!row.querySelector('del .code'),'only original city struck');
 }
 journalQuery='UHSS';check(boardRows().match(/<tr class="board-(?:diverted-)?leg"/g)?.length===3,'alternate search returns all legs');journalQuery='';
 arrow.click();
 const panel=byId('continuationPanel');
 check(page==='center'&&document.activeElement===byId('flightDetailTitle')&&panel.querySelectorAll('.segment-history-row').length===3&&
  byId('flightDetailTitle').closest('.whole-flight').textContent.includes(waiting.arr),'group arrow focuses the entire history');
 page='journal';render();
}
async function reviewCompletedRoute(view){
 const check=(condition,message)=>{if(!condition)throw Error('Completed route: '+message);};
 const root={...densityFlight,dep:'HEGN',arr:'UUEE',date:'2026-12-06',std:'16:00',atd:'16:04',sta:'23:48',
  ata:'20:05',status:'Уход на запасной',diversionAirport:'USPP',pax:180,baggageKg:2400,stages:{fuel:'2026-12-06T15:00:00Z'},
  continuation:{date:'2026-12-06',std:'20:50',sta:'03:15',atd:'20:50',ata:'03:45',status:'Выполнен',pax:0,type:'Перегоночный'}};
 const ordinary={...densityFlight,baggageKg:1190,stages:{fuel:'2026-12-01T04:30:00Z'}};
 const commit=(button,time)=>{
  button.click();const form=byId('editForm');
  form.elements.ata.value=time;form.elements.ata.dispatchEvent(new Event('input',{bubbles:true}));
  form.requestSubmit();check(!byId('dialog').open,'saved actual time');
 };
 data.flights=[ordinary];page='center';selected=ordinary.id;render();
 commit(document.querySelector('[data-action="record-times"]'),'18:35');
 check(ordinary.ata==='18:35'&&ordinary.atd==='07:46'&&ordinary.baggageKg===1190&&ordinary.status==='Выполнен','ordinary edit preserves status, departure and load');
 data.flights=[root];page='center';selected=root.id;render();
 check(arrivalDelay(root)===237&&legArrivalDelay(physicalLegs(root)[1])===30,'whole-flight and last-leg delay compare different plans');
 const overnightCard=byId('continuationPanel').querySelector('li:last-child');
 check(overnightCard.textContent.includes('20:50')&&overnightCard.textContent.includes('03:45')&&
  overnightCard.textContent.includes('07.12.2026')&&overnightCard.querySelector('.day-offset')?.textContent==='+1','overnight DMY date/time');
 check(document.querySelector('.flight-summary-badges').textContent.includes('237'),'overall delay on summary');
 check(document.querySelector('.segment-history-row:last-child').textContent.includes('30'),'leg delay in history');
 commit(document.querySelector('[data-action="edit-leg"][data-leg-index="0"]'),'20:07');
 check(root.status==='Уход на запасной'&&root.ata==='20:07'&&root.continuation.ata==='03:45'&&root.baggageKg===2400,'history edit changes only selected leg');
 commit(document.querySelector('[data-action="edit-leg"][data-leg-index="1"]'),'03:46');
 check(root.ata==='20:07'&&root.continuation.ataDate==='2026-12-07'&&root.continuation.ata==='03:46','continued edit retains root and next day');
 const reloaded=JSON.parse(JSON.stringify(root));
 check(data.flights.length===1&&flown(reloaded)&&transportedPassengers([reloaded])===180&&flightStats([reloaded]).minutes===659,'reopened one record, final status and counts');
 const restored=cloneEditing(reloaded);
 restored.staDate='2026-12-07';restored.sta='03:48';restored.continuation.ata='03:47';
 data.flights=[restored];page='journal';render();
 const board=()=>document.querySelector('.board-linked');
 check(board().dataset.arrival==='on-time'&&board().rows[0].querySelector('.badge.late')&&
  board().rows[1].querySelector('.badge.diverted'),'early group can have late and diverted leg badges');
 check(!board().rows[0].querySelector('.badge.late').textContent.includes(tr('По участку')),'journal delay has no leg prefix');
 const offsets=()=>[...board().rows[0].cells[3].querySelectorAll('.day-offset')].map(e=>e.textContent);
 const alternateBadges=()=>[...board().rows[1].querySelectorAll('.badge')].map(e=>e.textContent);
 check(offsets().join() === '+1,+1','planned and actual arrival use the next-day badge');
 check(alternateBadges().join() === [tr('Выполнен'),tr('Уход на запасной')].join(),'landed diversion shows completed and diverted, with no delay judgement');
 const journalFailures=densityGeometry('diversion-journal').failures;
 check(!journalFailures.length,'logbook blocks centered · '+journalFailures.join(' · '));
 const originalAta=restored.ata,originalMinutes=restored.actualMinutes;
 restored.ata='';delete restored.actualMinutes;restored.continuation.status='Запланирован';render();
 check(alternateBadges().join()===tr('Уход на запасной'),'active diversion only shows diverted');
 restored.ata=originalAta;restored.actualMinutes=originalMinutes;restored.continuation.status='Выполнен';
 restored.continuation.ataDate='2026-12-08';render();
 check(offsets().join() === '+1,+2','plan and actual keep their separate day offsets');
 delete restored.continuation.ataDate;
 Object.assign(restored.continuation,{date:'2026-12-07',std:'00:05',atd:'00:15',atdDate:'2026-12-07'});
 for(const date of ['2026-12-06','2026-12-07']){
  journalDate=date;render();
  check(board().rows.length===2,'date filter retains both legs across midnight');
  if(date==='2026-12-07'){
   const departure=board().rows[1].cells[0];
   check([...departure.querySelectorAll('.board-clock-date')].map(el=>el.textContent).join()==='06.12.2026',
    'earlier departure shows one shared calendar date');
   check(departure.querySelector('del')?.textContent==='16:00','only the changed planned clock is struck');
   check(!board().querySelector('.day-offset')?.textContent.startsWith('-'),'logbook has no negative day badges');
  }
  for(const stamp of board().querySelectorAll('.board-clock-date,.board-time .clock-stamp')){
   const text=document.createRange();text.selectNodeContents(stamp);
   check(text.getBoundingClientRect().right<=stamp.closest('td').getBoundingClientRect().right+1,'overnight date and time fit within the journal cell');
  }
 }
 journalDate='';
 for(const [ata,expected] of [['03:48','on-time'],['03:49','late'],['','neutral']]){
  restored.continuation.ata=ata;render();check(board().dataset.arrival===expected,'arrival tone '+(ata||'missing'));
 }
 restored.continuation.ata='03:47';restored.continuation.arr='USPP';render();
 check(board().dataset.arrival==='neutral','landed at alternate does not count as final arrival');
 delete restored.continuation.arr;
 restored.continuation.ata='03:48';render();
 const historyButton=board().querySelector('button[data-flight]');
 check(board().rows.length===2&&board().querySelectorAll('button[data-flight]').length===1,'one button for two legs');
 historyButton.click();
 check([...byId('continuationPanel').querySelectorAll('li:first-child .segment-route strong')].map(e=>e.textContent).join(' → ')===airportCity(root.dep)+' → '+airportCity('USPP'),
  'one link opens the flight history in travel order');
 const overnight={...restored,id:'overnight-continuation',continuation:null,sta:'00:05',ata:'20:05'};
 overnight.staDate='2026-12-07';data.flights=[overnight];page='center';selected=overnight.id;render();editContinuation(overnight);
 const onward=byId('editForm').elements;
 check(onward.date.value==='07.12.2026'&&onward.staDate.value==='07.12.2026'&&onward.std.value==='00:05'&&onward.sta.value==='00:05',
  'overnight default inherits the original arrival UTC date');
 check(onward.localDeparture.value==='05:05'&&onward.localArrival.value==='03:05','local default uses the alternate and final zones');
 closeFlightPlanner();selected=reloaded.id;
 reloaded.continuation.ata='03:45';data.flights=[reloaded];
 page=view==='home-full-route'?'home':'center';render();
 if(view==='home-full-route'){
  const home=byId('main');
  const endpointCodes=()=>[...home.querySelectorAll('.route-summary-endpoint .code b')].map(e=>e.textContent).join();
  const clockValues=()=>[...home.querySelectorAll('.route-summary-endpoint .time .clock-value')].map(e=>e.textContent).join();
  const weatherCodes=()=>[...home.querySelectorAll('.route-weather-area [data-weather-code]')].map(e=>e.dataset.weatherCode).join();
  check(endpointCodes()==='HEGN,UUEE'&&weatherCodes()==='HEGN,UUEE'&&clockValues()==='16:04,03:45','home endpoints, weather and actual times use the original airports');
  check(home.querySelector('.route-stop').textContent===airportCity('USPP')&&!home.querySelector('.route-chain'),'home labels the stop by city only');
  check(!home.querySelector('.flight-summary-badges').textContent.includes(tr('По рейсу')),'home does not repeat the badge scope');
  check(!home.querySelector('.flight-summary-facts .flight-fact-note'),'home shows only the model');
  const second={date:'2026-12-06',std:'21:00',sta:'22:00',atd:'21:08',ata:'22:08',status:'Уход на запасной',diversionAirport:'USPP'};
  const waiting={...reloaded,divertedLegs:[second],continuation:null};
  data.flights=[waiting];render();
  const stops=[...home.querySelectorAll('.route-stop')];
  const rail=byId('flightTrack').getBoundingClientRect(),width=rail.width;
  check(stops.length===2&&stops.every((stop,i)=>stop.dataset.airport==='USPP'&&
   Math.abs(stop.getBoundingClientRect().left+stop.offsetWidth/2-(rail.left+width*(i+1)/3))<2),'repeat landing has its own equally spaced stop');
  const labels=stops.map(stop=>stop.firstElementChild.getBoundingClientRect());
  const marker=home.querySelector('.flight-marker').getBoundingClientRect();
  check(labels.every(label=>label.top>=marker.bottom-1)&&
   (labels[0].right<=labels[1].left+1||labels[0].bottom<=labels[1].top+1),'landing captions clear the plane and one another');
  check(Math.abs(Number(byId('flightTrack').getAttribute('aria-valuenow'))-200/3)<.1&&clockValues()==='16:04,23:48',
   'waiting stays at the latest landing and original arrival is still planned');
  data.flights=[reloaded];render();
 }else{
  check(document.querySelector('.route-chain').textContent.includes('HEGN')&&document.querySelector('.route-chain [aria-current]').textContent.includes('UUEE'),'full route and highlighted last leg');
 }
 const pill=byId('main').querySelector('.flight-summary-badges');
 check(getComputedStyle(pill).overflow==='hidden'&&pill.children.length===2,'joined pill clips both fills');
 if(view==='home-full-route')return;
 const initialTheme=daylightPreference;
 for(const theme of ['morning','day','evening','night']){
  daylightPreference=theme;updateDaylight();
  check([...pill.children].every(e=>getComputedStyle(e).borderRadius==='0px'&&e.getBoundingClientRect().right<=pill.getBoundingClientRect().right),'status fill fits '+theme);
 }
 daylightPreference=initialTheme;updateDaylight();
}

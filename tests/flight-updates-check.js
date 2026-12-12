// Shared native WebKit/Electron scenarios. Uses a synthetic account and local fixtures only.
async function verifyFlightUpdates(language='ru'){
 const check=(ok,message)=>{if(!ok)throw Error('Flight updates: '+message);};
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const snapshot={query,airportFilter,regionFilter,airportCountryFilter,airportListPage,data,cloudSession,journalOwner,page,tail,selected,explicitAircraft,queueCloudSync,request:aviationWeather.request,weatherCache:new Map(aviationWeather.cache),weatherRetry:new Map(aviationWeather.retry),weatherFailures:new Map(aviationWeather.failures),languages:window.flightDeckSystemLanguages};
 queueCloudSync=()=>{};clearTimeout(cloudTimer);
 cloudSession={user:{id:'flight-updates-test',email:'virtual@example.test'},expiresAt:Date.now()+3600000};journalOwner='flight-updates-test';
 window.flightDeckSystemLanguages=[language];applyLanguage();
 const notes=document.createElement('div');
 renderReleaseNotes(notes,'- Исправлен запуск.\n\n### English\n\n- Fixed startup.');
 check(notes.textContent===(language==='ru'?'Исправлен запуск.':'Fixed startup.'),'older bilingual notes select the interface language');
 renderReleaseNotes(notes,'<h2>Русский</h2><ul><li>Новая тема</li></ul><h2>English</h2><ul><li>New theme</li></ul>');
 check(notes.textContent===(language==='ru'?'Новая тема':'New theme'),'legacy HTML headings select the interface language');
 renderReleaseNotes(notes,'- Прежнее описание.');
 check(notes.textContent===(language==='ru'?'Прежнее описание.':tr('Описание выпуска недоступно.')),'legacy monolingual notes stay in their language');
 const now=Math.floor(Date.now()/1000),iso=new Date(now*1000).toISOString(),stamp=iso.slice(8,10)+iso.slice(11,13)+iso.slice(14,16),metar=code=>({icaoId:code,obsTime:now,rawOb:`METAR ${code} ${stamp}Z 24008G14KT 210V260 9999 SCT030 BKN060 05/02 Q1018`,temp:5,dewp:2,wdir:240,wspd:8,wgst:14,visib:'6+',altim:1018,clouds:[{cover:'SCT',base:3000},{cover:'BKN',base:6000}]}),taf=code=>({icaoId:code,issueTime:new Date().toISOString(),validTimeFrom:now-3600,validTimeTo:now+86400,rawTAF:`TAF ${code} ${stamp}Z 0212/0312 24008KT 9999 SCT030`,fcsts:[
  {timeFrom:now-3600,timeTo:now+86400,wdir:240,wspd:8,visib:6,clouds:[{cover:'SCT',base:3000}]},
  {timeFrom:now+3600,timeTo:now+7200,fcstChange:'TEMPO',probability:30,wxString:'-RA',visib:2}
 ]});
 aviationWeather.request=async(product,ids)=>ids.map(product==='metar'?metar:taf);
 // Let requests started by the preceding screen finish before clearing their results.
 // An in-flight live METAR must not replace the synthetic VFR fixture afterwards.
 await aviationWeather.work;
 aviationWeather.cache.clear();aviationWeather.retry.clear();aviationWeather.failures.clear();
 tail=fleet[0].tail;explicitAircraft=true;
 data={airports:[{icao:'UUEE',timezone:'Europe/Moscow',countryCode:'RU'},{icao:'USPP',timezone:'Asia/Yekaterinburg',countryCode:'RU'}],flights:[]};
 const set=(form,key,value)=>{const field=form.elements[key];field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));};
 const fill=form=>{for(const [key,value]of Object.entries({flightCode:'AFL',number:'1201',dep:'UUEE',arr:'USPP',date:'31.12.2026',std:'23:30',sta:'01:00'}))set(form,key,value);};
 const step=()=>document.querySelector('[data-flight-step]:not([hidden])')?.id;
 const previousTheme=localStorage.getItem('flightdeck.theme');
 const previousPreference=daylightPreference;
 editSettings();
 const themeChoices=byId('themePreference');
 const intervals=['05:00–11:00','11:00–17:00','17:00–21:00','21:00–05:00'];
 check([...themeChoices.querySelectorAll('small')].map(e=>e.textContent).join()===intervals.join(),'theme intervals come from the automatic schedule');
 check(themeChoices.querySelector('.theme-auto input').value==='auto'&&!themeChoices.querySelector('.theme-auto small'),'automatic choice has no interval');
 for(const theme of ['morning','day','evening','night']){
  const choice=themeChoices.querySelector(`input[value="${theme}"]`);
  choice.click();
  updateDaylight(new Date(2026,0,1,12));
  check(choice.checked&&document.body.dataset.daylight===theme&&localStorage.getItem('flightdeck.theme')===theme,'manual theme stays active and persists '+theme);
 }
 themeChoices.querySelector('input[value="auto"]').click();
 const automatic=document.body.dataset.daylight;
 updateDaylight(new Date());check(document.body.dataset.daylight===automatic,'automatic theme applies immediately');
 for(const [hour,theme] of [[4,'night'],[5,'morning'],[10,'morning'],[11,'day'],[16,'day'],[17,'evening'],[20,'evening'],[21,'night']]){
  updateDaylight(new Date(2026,0,1,hour));check(document.body.dataset.daylight===theme,'automatic boundary at '+hour);
 }
 if(previousTheme===null)localStorage.removeItem('flightdeck.theme');else localStorage.setItem('flightdeck.theme',previousTheme);
 daylightPreference=previousPreference;updateDaylight();byId('dialog').close();await wait(30);
 page='home';render();editFlight();let form=byId('editForm');
 check(form.closest('#main[data-page="planner"]')&&!byId('dialog').open,'new flight opens as a page');
 check(!form.querySelector('.aviation-weather')&&!activeWeatherCodes().length,'new planner has no weather panels or requests');
 fill(form);refreshAviationWeather();await wait(350);
 check(!form.querySelector('.aviation-weather')&&!activeWeatherCodes().length,'selecting airports does not request weather');
 check(form.elements.localArrival.value==='06:00'&&form.elements.staDate.value==='01.01.2027','local arrival and UTC year rollover');
 check(form.elements.pax.value>=146,'morning arrival passenger peak');
 check(!byId('plannerReturn'),'return action is absent from editor');
 const routeInputs=[...form.querySelectorAll('.planner-route-fields input[name]')].map(e=>e.name);
 check(routeInputs.join('|')==='dep|arr|date|staDate|std|sta|localDeparture|localArrival','route inputs follow airport, UTC date, UTC time, Local rows');
 check(form.querySelector('.planner-route-options select').name==='type'&&form.querySelectorAll('.planner-route-options select')[1].name==='status','matching type/status cards');

 set(form,'status','Выполнен');byId('plannerNext').click();
 check(step()==='planner-actual','completed status exposes actual timing step after route');
 check(form.elements.atd.value==='23:30'&&form.elements.ataDate.value==='01.01.2027'&&form.elements.ata.value==='01:00','actual times default to their scheduled UTC dates');
 check(form.elements.stage_board.value==='23:00'&&form.elements.stage_close.value==='23:20','boarding defaults to plan, closing to 20 minutes later');
 set(form,'stage_board','23:50');
 check(form.elements.stage_close.value==='00:10'&&form.elements.stage_closeDate.value==='01.01.2027','boarding defaults roll into the next day');
 set(form,'stage_close','00:14');set(form,'stage_board','23:51');
 check(form.elements.stage_close.value==='00:14','manual closure survives board time edits');
 for(const [key,value]of Object.entries({atdLocalDate:'01.01.2027',atdLocal:'02:45',ataLocalDate:'01.01.2027',ataLocal:'06:20',stage_fuelLocalDate:'01.01.2027',stage_fuelLocal:'02:00'}))set(form,key,value);
 check(form.elements.atd.value==='23:45'&&form.elements.atdDate.value==='31.12.2026','actual local departure converts to UTC previous day');
 check(form.elements.ata.value==='01:20'&&form.elements.ataDate.value==='01.01.2027','actual local arrival UTC date');
 byId('plannerNext').click();check(step()==='planner-loading','completed advances to load');
 set(form,'pax','10');check(Number(form.elements.baggageKg.value)>=100&&Number(form.elements.baggageKg.value)<=230,'pax updates baggage');
 set(form,'baggageKg','177');set(form,'cargoKg','33');
 check(!form.elements.takeoffFuelKg&&!form.elements.landingFuelKg,'fuel inputs are absent from flight creation');
 check(byId('plannerWeights').querySelectorAll('.strip').length===3,'loading has payload, cargo and ZFW only');
 const body=form.querySelector('.flight-editor-body'),loading=byId('planner-loading').getBoundingClientRect();
 check(body.scrollHeight<=body.clientHeight+1,'loading fits without scrolling '+body.scrollHeight+'/'+body.clientHeight);
 check(loading.bottom<=body.getBoundingClientRect().bottom+1,'loading stays inside editor body');
 for(const a of fleet){
  set(form,'tail',a.tail);
  const map=byId('plannerSeatMap'),seats=[...map.querySelectorAll('.cabin-seat')].map(e=>e.getBoundingClientRect());
  check(seats.length===a.seats.reduce((n,v)=>n+v,0),'seat count '+a.short);
  check(seats.every(r=>r.width>0&&r.top>=body.getBoundingClientRect().top&&r.bottom<=body.getBoundingClientRect().bottom),'all seats fit '+a.short);
  for(let i=0;i<seats.length;i++)for(let j=i+1;j<seats.length;j++){
   const x=seats[i],y=seats[j];check(Math.min(x.right,y.right)-Math.max(x.left,y.left)<.1||Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)<.1,'seats separate '+a.short+' '+i+'/'+j);
  }
 }
 set(form,'tail',fleet[0].tail);

 set(form,'pax','10');set(form,'baggageKg','177');set(form,'cargoKg','33');
 byId('plannerNext').click();check(step()==='planner-review','review after completed timing/load');
 byId('plannerSave').click();
 check(data.flights.length===1&&!!byId('confirmReturnFlight'),'original saved before return prompt');
 const completed=data.flights[0];
 check(completed.std==='23:30'&&completed.sta==='01:00'&&completed.atd==='23:45'&&completed.ata==='01:20'&&completed.actualMinutes===95,'schedule and actual times are stored separately');
 check(completed.stages.fuel==='2026-12-31T23:00:00Z','other timing stored as UTC ISO');
 check(completed.stages.board==='2026-12-31T23:51:00Z'&&completed.stages.close==='2027-01-01T00:14:00Z'&&completed.stages.bags==='2026-12-31T22:55:00Z','all four preparation events use the existing journal format');
 check(['23:45','01:20','23:00','22:55','23:51','00:14'].every(time=>byId('main').textContent.includes(time)),'reopened flight center shows all six events');
 check(!Object.keys(completed).some(k=>k.endsWith('Local')||k.startsWith('stage_')),'helper form fields not stored');
 const scheduleBefore=JSON.stringify([completed.std,completed.sta,completed.pax,completed.baggageKg,completed.cargoKg,completed.status]);
 check(aircraftWeights(aircraftFor(completed.tail),completed).takeoffKg===null&&aircraftWeights(aircraftFor(completed.tail),completed).landingKg===null,'missing fuel is unknown');
 editStage('fuel');let fuelForm=byId('stageForm');
 check(!!fuelForm.elements.takeoffFuelKg&&Number(fuelForm.elements.takeoffFuelKg.max)===23342,'fuel belongs to actual fuel milestone with aircraft limit');
 set(fuelForm,'takeoffFuelKg','23343');fuelForm.requestSubmit();check(byId('dialog').open&&!completed.takeoffFuelKg,'fuel over capacity cannot save');
 set(fuelForm,'takeoffFuelKg','12000');set(fuelForm,'landingFuelKg','9000');fuelForm.requestSubmit();
 check(completed.takeoffFuelKg===12000&&completed.landingFuelKg===9000,'fuel values persist independently of load');
 check(JSON.stringify([completed.std,completed.sta,completed.pax,completed.baggageKg,completed.cargoKg,completed.status])===scheduleBefore,'fuel edit preserves status, schedule and payload');
 check(aircraftWeights(aircraftFor(completed.tail),completed).takeoffKg===aircraftWeights(aircraftFor(completed.tail),completed).zfwKg+12000,'takeoff weight uses entered fuel');
 editStage('fuel');fuelForm=byId('stageForm');set(fuelForm,'landingFuelKg','');fuelForm.requestSubmit();
 check(aircraftWeights(aircraftFor(completed.tail),completed).landingKg===null,'clearing landing fuel keeps LW unknown');

 const before=JSON.stringify(completed);page='home';render();page='center';render();editActualFlight(completed);byId('dialog').close();await wait(30);
 check(before===JSON.stringify(completed),'opening/status display does not regenerate load');
 offerReturnFlight(completed);byId('confirmReturnFlight').click();form=byId('editForm');
 check(data.flights.length===1&&form.elements.dep.value==='USPP'&&form.elements.arr.value==='UUEE'&&form.elements.number.value==='1202','return form uses saved reversed route and incremented number');
 check(form.elements.status.value==='Запланирован','return starts scheduled');
 set(form,'sta','04:00');byId('plannerNext').click();check(step()==='planner-loading','scheduled skips actual step');
 set(form,'pax','20');set(form,'baggageKg','333');set(form,'cargoKg','44');
 byId('plannerBack').click();check(step()==='planner-route','back skips unused actual step');
 const nativeRandom=Math.random;
 try{
  Math.random=()=>0;byId('plannerNext').click();check(Number(form.elements.pax.value)===146,'each load entry regenerates the morning percentage');
  set(form,'pax','10');set(form,'baggageKg','111');set(form,'cargoKg','7');byId('plannerNext').click();
  Math.random=()=>.999999;byId('plannerBack').click();check(Number(form.elements.pax.value)===183&&Number(form.elements.baggageKg.value)===4209,'return to loading regenerates passengers and baggage');
  check(form.elements.cargoKg.value==='1262','return to loading regenerates commercial cargo');
 }finally{Math.random=nativeRandom;}
 set(form,'pax','20');set(form,'baggageKg','333');set(form,'cargoKg','44');byId('plannerBack').click();
 const count=data.flights.length;byId('plannerClear').click();
 check(step()==='planner-route'&&form.elements.dep.value===''&&form.elements.std.value===''&&byId('scheduledDuration').textContent==='—','clear only route and route calculations');
 check(form.elements.pax.value==='20'&&form.elements.baggageKg.value==='333'&&form.elements.cargoKg.value==='44'&&data.flights.length===count,'clear retains other steps and saved flights');
 savePlannerDraft(form);closeFlightPlanner();const draft=cloneEditing(data.flightDraft);await wait(40);
 data.flightDraft=JSON.parse(JSON.stringify(draft));requestNewFlight();check(!!byId('resumeFlightDraft')&&!!byId('newFlightDraft'),'reopening offers continue or new');
 closeFlightPlanner();await wait(20);check(JSON.stringify(data.flightDraft)===JSON.stringify(draft),'cancel keeps saved draft');
 requestNewFlight();byId('resumeFlightDraft').click();form=byId('editForm');
 check(form.elements.pax.value==='20'&&form.elements.baggageKg.value==='333','draft survives route clearing and resume');
 fill(form);byId('plannerNext').click();byId('plannerGenerate').click();
 check(Number(form.elements.baggageKg.value)>=Number(form.elements.pax.value)*10,'regenerate recalculates baggage');
 set(form,'pax','30');check(Number(form.elements.baggageKg.value)>=300&&Number(form.elements.baggageKg.value)<=690,'manual passenger change recalculates dependent load');
 set(form,'baggageKg','11548');set(form,'cargoKg','1');check(byId('plannerWeights').querySelector('[role=alert]'),'overweight produces warning');
 byId('plannerNext').click();byId('plannerSave').click();check(data.flights.length===count,'overweight cannot be committed');
 closeFlightPlanner();await wait(40);
 requestNewFlight();byId('newFlightDraft').click();check(!data.flightDraft&&byId('editForm').elements.dep.value==='','new choice clears only the draft after confirmation');closeFlightPlanner();await wait(30);delete data.flightDraft;
 const undo=JSON.stringify(data.completionUndo);
 data.flightDraft={...draft,lastEditedAt:Date.now()-plannerDraftLifetime-1000};
 window.dispatchEvent(new Event('focus'));
 check(!data.flightDraft&&JSON.stringify(data.completionUndo)===undo&&data.flights.length===count,'resuming the app clears just the expired draft');
 requestNewFlight();check(byId('editForm')?.elements.dep.value===''&&!byId('resumeFlightDraft'),'expired draft opens a blank planner');
 form=byId('editForm');
 set(form,'number','1042');savePlannerDraft(form);
 const changed=data.flightDraft.lastEditedAt;
 check(Number.isFinite(changed)&&changed>draft.lastEditedAt,'real input starts a new expiration period');
 check(!discardExpiredPlannerDraft(changed+plannerDraftLifetime),'open draft is not discarded');
 set(form,'number','1042');form.restorePlanningStep(0);savePlannerDraft(form);
 check(data.flightDraft.lastEditedAt===changed,'no-op input, step and save preserve expiry');
 closeFlightPlanner();await wait(30);
 data.flightDraft=JSON.parse(JSON.stringify(data.flightDraft));
 check(!discardExpiredPlannerDraft(changed+plannerDraftLifetime-1)&&discardExpiredPlannerDraft(changed+plannerDraftLifetime),'serialized draft expires at the exact 12-hour boundary');
 data.flightDraft={...draft};delete data.flightDraft.lastEditedAt;
 requestNewFlight();check(byId('resumeFlightDraft'),'legacy draft without a timestamp remains available');
 const draftFooter=document.querySelector('#main .planner-draft-choice .controls');
 check(getComputedStyle(draftFooter).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(draftFooter).position!=='sticky','draft actions have no painted rectangle');
 closeFlightPlanner();await wait(30);delete data.flightDraft;
 page='home';render();document.getAnimations().forEach(a=>{if(Number.isFinite(a.effect?.getComputedTiming().endTime))a.finish();});await wait(30);check(document.querySelectorAll('.dashboard-flight-details > div').length===3,'three facts in one home row');
 const facts=[...document.querySelectorAll('.dashboard-flight-details > div')].map(e=>e.getBoundingClientRect());
 check(facts.every(r=>Math.abs(r.y-facts[0].y)<1),'one aligned row');
 check(Math.abs(facts[0].width-facts[1].width)<1,'equal tile widths');
 check(!document.querySelector('.latest-meta'),'duplicate aircraft line removed');
 check(byId('dashboardAirborne').textContent===duration(95),'actual duration under progress');
 const workspace=byId('main').parentElement;
 check(workspace.scrollHeight<=workspace.clientHeight+1,'home fits without vertical scroll: '+workspace.scrollHeight+'/'+workspace.clientHeight);
 check(document.querySelector('.dashboard-grid').getBoundingClientRect().bottom<=innerHeight+1,'dashboard stays inside viewport');
 const homeLinks=[['.flight-summary-number button','center'],['.dashboard-activity h2 button','journal'],['.dashboard-fleet h2 button','fleet'],['.dashboard-airports h2 button','airports']];
 for(const [selector,destination] of homeLinks){
  const link=document.querySelector(selector);
  check(link?.tabIndex===0&&getComputedStyle(link).cursor==='pointer','home link is a focusable button '+destination);
  link.focus();check(document.activeElement===link,'home link takes focus '+destination);
  link.click();check(page===destination,'home link opens '+destination);page='home';render();
 }
 page='pilot';render();
 check(document.querySelectorAll('.profile-stat-tile').length>=5,'profile has glass type/activity tiles');
 check(document.querySelector('#main').textContent.includes(tr('Перевезено пассажиров')),'passenger total shown');
 const achievements=document.createElement('div');
 for(const [goal] of passengerMilestones)for(const delta of [-1,0,1]){
  const past={...completed,date:'2001-01-01',pax:goal+delta},scheduled={...past,id:'synthetic-scheduled',status:'Запланирован'};
  achievements.innerHTML=passengerAchievements([past,scheduled]);
  const tile=achievements.querySelector(`[data-passenger-goal="${goal}"]`);
  check(tile.classList.contains('earned')===(delta>=0)&&tile.querySelector('progress').value===Math.min(goal,goal+delta),'passenger milestone, historical flights and threshold '+goal+'/'+delta);
  const next=passengerMilestones.find(([threshold])=>threshold>goal+delta)?.[0];
  const visible=[...achievements.querySelectorAll('.passenger-achievement:not(.earned):not(.is-locked)')];
  check(visible.map(e=>Number(e.dataset.passengerGoal)).join() === (next??'').toString()&&
   [...achievements.querySelectorAll('.is-locked')].every(e=>e.querySelector('.achievement-lock')&&!e.querySelector('progress')),
   'only the nearest unearned award shows progress');
 }
 detailTail=fleet[0].tail;page='aircraft';render();
 check(document.querySelectorAll('.aircraft-spec-group').length===6,'aircraft specs have six thematic groups');
 const overview=document.querySelector('.aircraft-overview').getBoundingClientRect(),cabin=document.querySelector('.aircraft-cabin-panel').getBoundingClientRect(),firstSpec=document.querySelector('.aircraft-spec-group').getBoundingClientRect();
 check(cabin.top>=overview.bottom&&(innerWidth>1100?cabin.top>=firstSpec.bottom:cabin.bottom<=firstSpec.top),'cabin is the second grid row');
 if(innerWidth>1100)check(Math.abs(overview.top-firstSpec.top)<1&&Math.abs(overview.height-firstSpec.height)<1,'first grid row aligned');
 check(document.querySelector('.aircraft-specs-grid').textContent.includes('CFM56-5B3')&&document.querySelector('.aircraft-specs-grid').textContent.includes('SDE3FGHIRWY'),'engines and equipment retained');
 page='center';selected=completed.id;tail=completed.tail;explicitAircraft=true;render();
 check(['divert','edit'].every(action=>document.querySelectorAll(`main [data-action="${action}"]`).length===1&&document.querySelector(`.flight-center-heading [data-action="${action}"]`)),'flight actions appear once in the header');
 const weightsPanel=document.querySelector('#main .weight-summary'),weightRows=[...weightsPanel.querySelectorAll('.strip')];
 check(parseFloat(getComputedStyle(weightsPanel).paddingLeft)>=14,'weight text has inset padding');
 check(weightRows.every(e=>Math.abs(e.getBoundingClientRect().height-weightRows[0].getBoundingClientRect().height)<1),'weight row heights match');
 data.airports[0].hubLevel=1;data.airports[1].hubLevel=2;data.airports.push({icao:'UNKL',iata:'KJA',hubLevel:2,countryCode:'RU',cityRu:'Красноярск'});
 query='';airportFilter='all';regionFilter='all';airportCountryFilter='RU';airportListPage=0;page='airports';render();check(!document.querySelector('.airport-list [data-weather-code]'),'catalog list has no weather requests');
 const hubs=[...document.querySelectorAll('.airport-list .hub-badge')].map(e=>e.getBoundingClientRect());
 check(hubs.length===3&&hubs.every(r=>Math.abs(r.left-hubs[0].left)<1&&Math.abs(r.width-hubs[0].width)<1),'hub badges share one column and width '+JSON.stringify(hubs.map(r=>[r.left,r.width])));
 page='home';render();check(document.querySelectorAll('.route-weather-area').length===2,'weather for departure and arrival');
 await aviationWeather.ensure(['UUEE','USPP'],true);updateWeatherPanels();
 const compact=document.querySelector('[data-weather-route][data-weather-code="UUEE"]');
 check(compact.querySelector('.weather-category')?.textContent==='VFR'&&compact.querySelectorAll('.route-weather-metrics dd').length===3,'current conditions and compact metrics');
 check(compact.closest('.route-weather-area').querySelector('.route-weather-current')?.title.includes(tr('Текущая погода, не на дату рейса')),'completed flight weather is explicitly current');
 compact.closest('.route-weather-area').querySelector('[data-action="flight-weather"]').click();
 const report=byId('dialog');
 check(report.open&&report.querySelector('.weather-tile-grid .weather-compass')&&report.textContent.includes('210°–260°')&&report.textContent.includes('14 kt')&&report.textContent.includes('UTC'),'aviation details show observation, wind sector and gusts');
 check(report.querySelector('.weather-timeline li:nth-child(2)').textContent.includes(tr('Временно'))&&report.querySelector('.weather-timeline').textContent.includes('30%'),'TAF labels conditional periods');
 const originals=report.querySelector('.weather-details');
 check(originals&&!originals.open,'raw reports are in a separate section');
 originals.querySelector('summary').click();
 check(originals.open&&originals.textContent.includes('METAR UUEE')&&originals.textContent.includes('TAF UUEE'),'both raw reports are reachable');
 const copyReport=report.querySelector('[data-weather-copy]');
 check(!copyReport.disabled&&report.querySelector('[data-weather-refresh]'),'copy and refresh controls available');
 copyReport.click();
 for(let attempt=0;attempt<10&&!byId('notice').textContent.includes(tr('Скопировано'));attempt++)await wait(50);
 check(byId('notice').textContent.includes(tr('Скопировано')),'weather report copy succeeds');
 report.close();await wait(40);
 const fixture=aviationWeather.get('UUEE');
 compact.closest('.route-weather-area').querySelector('[data-action="flight-weather"]').click();
 aviationWeather.cache.delete('UUEE');aviationWeather.failures.delete('metar:UUEE');
 updateWeatherPanels();check(compact.querySelector('[data-state=empty]'),'missing weather state');
 check(report.querySelector('[data-state=empty]')&&!report.querySelector('.weather-tile-grid'),'detail empty state omits missing measurements');
 aviationWeather.inflight.add('metar:UUEE');updateWeatherPanels();check(compact.querySelector('[data-state=loading]'),'loading weather state');
 check(report.querySelector('[data-state=loading]'),'detail loading state');
 aviationWeather.inflight.delete('metar:UUEE');aviationWeather.failures.set('metar:UUEE',Date.now());updateWeatherPanels();check(compact.querySelector('[data-state=error]'),'weather error state');
 check(report.querySelector('[data-state=error]'),'detail error state');
 const staleAt=new Date(Date.now()-4*3600000).toISOString();
 const staleToken=staleAt.slice(8,10)+staleAt.slice(11,13)+staleAt.slice(14,16)+'Z';
 aviationWeather.failures.delete('metar:UUEE');aviationWeather.cache.set('UUEE',{...fixture,metar:{...fixture.metar,
  obsTime:Date.parse(staleAt)/1000,rawOb:fixture.metar.rawOb.replace(/\b\d{6}Z\b/,staleToken)}});
 updateWeatherPanels();check(compact.querySelector('.is-aging')?.textContent.includes(tr('Устаревшие данные')),'stale observation state');
 check(report.querySelector('.weather-report-quality')?.textContent.includes(tr('Устаревшие данные')),'detail stale observation state');
 report.close();await wait(40);
 aviationWeather.cache.set('UUEE',fixture);updateWeatherPanels();
 openAirportCard('UUEE');
 const airportPage=byId('main');
 check(airportPage.dataset.page==='airport'&&!byId('dialog').open&&document.activeElement===byId('airportPageTitle'),'airport opens as a focused page');
 check(airportPage.textContent.includes('METAR UUEE')&&airportPage.textContent.includes('TAF UUEE'),'airport details show original reports');
 aviationWeather.request=async()=>{throw Error('offline fixture');};await aviationWeather.ensure(['UUEE'],true);updateWeatherPanels();
 check(airportPage.textContent.includes(tr('Нет обновления. Показан кеш.'))&&airportPage.textContent.includes('METAR UUEE'),'offline cache remains visible');
 closeAirportPage();check(page==='home','airport back restores the origin');
 page='airports';airportCode='UUEE';query='UUEE';render();
 const airportButton=document.querySelector('[data-airport-card="UUEE"]');
 airportButton.click();
 document.querySelector('.airport-back').click();
 check(page==='airports'&&byId('airportSearch').value==='UUEE'&&document.activeElement?.dataset.airportCard==='UUEE','airport back restores catalog search and focus');
 offerReturnFlight(completed);byId('confirmReturnFlight').click();
 form=byId('editForm');set(form,'sta','04:00');byId('plannerNext').click();byId('plannerNext').click();
 const flightsBeforeReturn=data.flights.length;
 set(form,'cargoKg','999999');byId('plannerSave').click();
 check(data.flights.length===flightsBeforeReturn,'invalid return flight does not create a record');
 set(form,'pax','20');set(form,'baggageKg','160');set(form,'cargoKg','20');byId('plannerNext').click();byId('plannerSave').click();
 check(data.flights.length===flightsBeforeReturn+1&&!byId('confirmReturnFlight')&&page==='center','successful return saves once without a new prompt');
 check(!Object.hasOwn(data.flights.at(-1),'returnFlight'),'return origin remains out of the journal');
 await verifyGroupedJournal();
 window.captureFlightUpdateView=view=>{if(byId('dialog').open)byId('dialog').close();closeFlightPlanner();if(view==='empty'){editFlight(null,false,{});}else if(view==='prompt'){editFlight(null,false,{dep:'UUEE',arr:'USPP'});savePlannerDraft(byId('editForm'));closeFlightPlanner();requestNewFlight();}else if(view==='planner'){editFlight(null,false,{});fill(byId('editForm'));}else if(view.startsWith('loading')){editFlight(null,false,{});fill(byId('editForm'));const a=fleet[view==='loading-a350'?1:view==='loading-b777'?2:0];set(byId('editForm'),'tail',a.tail);byId('plannerNext').click();}else if(view==='profile'){page='pilot';render();document.querySelector('.profile-stat-grid').closest('.grid').scrollIntoView({block:'start'});}else if(view==='catalog'){page='airports';render();document.querySelector('.airport-grid').scrollIntoView({block:'start'});}else if(view.startsWith('fleet')){detailTail=fleet[view==='fleet-a350'?1:view==='fleet-b777'?2:0].tail;page='aircraft';render();document.querySelector('.aircraft-overview').scrollIntoView({block:'start'});}else if(view==='fuel'){page='center';selected=completed.id;tail=completed.tail;render();editStage('fuel');}else if(view==='weather'){openAirportCard('UUEE');}else{page='home';render();}byId('dialog').getAnimations({subtree:true}).forEach(animation=>{if(Number.isFinite(animation.effect?.getComputedTiming().endTime))animation.finish();});};
 window.restoreFlightUpdateFixture=()=>{if(byId('dialog').open)byId('dialog').close();closeFlightPlanner();({query,airportFilter,regionFilter,airportCountryFilter,airportListPage}=snapshot);data=snapshot.data;cloudSession=snapshot.cloudSession;journalOwner=snapshot.journalOwner;page=snapshot.page;tail=snapshot.tail;selected=snapshot.selected;explicitAircraft=snapshot.explicitAircraft;queueCloudSync=snapshot.queueCloudSync;aviationWeather.request=snapshot.request;aviationWeather.cache=snapshot.weatherCache;aviationWeather.retry=snapshot.weatherRetry;aviationWeather.failures=snapshot.weatherFailures;window.flightDeckSystemLanguages=snapshot.languages;applyLanguage();render();};
 return 'PASS: localized releases, manual and automatic themes, home links, draft expiration, passenger milestones, flight actions, flight workflow and detailed METAR/TAF ('+language+')';
}

async function verifyGroupedJournal(){
 const check=(condition,message)=>{if(!condition)throw Error('Grouped journal: '+message);};
 const previous=data;
 const codes=['ZAAA','ZBBB','ZCCC','ZDDD','ZEEE'];
 const airports=codes.map((icao,index)=>({icao,name:'Test '+index,cityEn:'Test city '+index,cityRu:'Тестовый город '+index,
  nameEn:'Test airport '+index,nameRu:'Тестовый аэропорт '+index,countryCode:'CN',timezone:'Asia/Shanghai',lat:40+index,lon:110+index}));
 const date='2026-12-05',nextDay='2026-12-06',registration=fleet[0].tail;
 const journey={id:'repeat',number:'AFL 0011',tail:registration,date,dep:'ZAAA',arr:'ZDDD',std:'20:00',sta:'02:00',staDate:nextDay,
  atd:'20:00',ata:'21:15',status:'Уход на запасной',diversionAirport:'ZBBB',type:'Регулярный',pax:120,
  divertedLegs:[{date,dep:'ZBBB',std:'22:00',sta:'23:00',atd:'22:15',ata:'22:45',status:'Уход на запасной',diversionAirport:'ZBBB',originalId:'legacy-duplicate'},
   {date,dep:'ZBBB',std:'23:10',sta:'01:10',atd:'23:15',ata:'00:30',status:'Уход на запасной',diversionAirport:'ZCCC'}],
  continuation:{date:nextDay,dep:'ZCCC',arr:'ZDDD',std:'01:00',sta:'02:30',atd:'01:05',ata:'02:25',status:'Выполнен',type:'Перегоночный',pax:0}};
 const earlier={id:'ordinary',number:'AFL 0012',tail:fleet[1].tail,date,dep:'ZAAA',arr:'ZEEE',std:'19:00',sta:'22:30',atd:'19:15',ata:'22:30',status:'Выполнен'};
 const duplicate={...earlier,id:'legacy-duplicate',tail:registration,arr:'ZBBB'};
 const cancelled={...earlier,id:'cancelled',date:nextDay,ata:'23:30',status:'Отменен'};
 Object.assign(journey.continuation,{marker:'legacy continuation field'});
 data={...previous,airports,flights:[earlier,journey,duplicate,cancelled]};
 query=journalQuery=journalDate='';journalFilter=typeFilter=statusFilter='all';page='journal';render();
 document.getAnimations().forEach(animation=>{if(Number.isFinite(animation.effect?.getComputedTiming().endTime))animation.finish();});
 const rows=byId('main').querySelectorAll('.flight-board tbody:not(.board-date-heading) tr');
 check(rows.length===6,'exactly six unique visible rows');
 const grouped=byId('main').querySelector('.board-linked');
 const ordinary=[...rows].find(row=>row.querySelector('[data-flight="ordinary"]'));
 if(innerWidth>720){
  for(const row of grouped.rows)for(let column=0;column<7;column++){
   const a=row.cells[column].getBoundingClientRect(),b=ordinary.cells[column].getBoundingClientRect();
   check(Math.abs(a.left-b.left)<1&&Math.abs(a.width-b.width)<1,'every group column shares the ordinary grid');
  }
 }
 grouped.querySelector('button[data-flight]').click();
 const panel=byId('continuationPanel'),segments=panel.querySelectorAll('.segment-history-row');
 check(segments.length===4&&segments[3].textContent.includes(tr('Без пассажиров')),'four chronological cards including a ferry');
 check([...document.querySelectorAll('.route-chain li > span:nth-child(2)')].map(n=>n.textContent).join(' → ')==='ZAAA → ZBBB → ZBBB → ZCCC → ZDDD','real repeated airport occurs exactly twice');
 check(transportedPassengers(data.flights)===120&&arrivalDelay(journey)===25&&flightStats([journey]).minutes===260,'passenger, delay and airborne totals');
 check(byId('windowControls').querySelector('.toolbar-landing')?.textContent.includes(airportName('ZDDD')),'last landing uses corrected UTC and ignores cancellation');

 segments[1].querySelector('[data-action="edit-leg"]').click();
 let form=byId('editForm');
 check(byId('flightEditorTitle').textContent.includes('ZBBB → ZBBB')&&form.elements.ata.value==='22:45'&&!form.elements.pax,'compact time editor for the selected leg');
 form.elements.ata.value='22:46';form.elements.ata.dispatchEvent(new Event('input',{bubbles:true}));form.requestSubmit();
 check(journey.divertedLegs[0].ata==='22:46'&&journey.continuation.ata==='02:25'&&flightStats([journey]).minutes===261,'leg correction changes airborne time without touching other facts');
 document.querySelector('[data-action="edit-leg-details"][data-leg-index="0"]').click();
 form=byId('editForm');form.elements.pax.value='118';form.requestSubmit();
 check(journey.pax===118&&journey.continuation.ata==='02:25'&&journey.continuation.marker==='legacy continuation field','full editor preserves untouched legs and unknown data');
 const final=cloneEditing(journey.continuation);
 journey.continuation.status='Отменен';render();
 check(journalStatus(journey)==='Ожидает продолжения'&&journalLandings([journey]).length===3&&
  byId('continuationPanel').querySelector('li:last-child .cancelled'),'cancelled continuation remains visible and retains prior landings');
 journey.continuation=final;
 const old={...earlier,id:'old-complete-without-ata',ata:'',actualMinutes:195};
 data.flights.push(old);editActualFlight(old);
 form=byId('editForm');form.elements.atd.value='19:16';
 form.elements.atd.dispatchEvent(new Event('input',{bubbles:true}));form.requestSubmit();
 check(old.atd==='19:16'&&old.status==='Выполнен'&&old.actualMinutes===195,'editing an incomplete legacy record preserves completion and its saved duration');
 data.flights.pop();
 page='airports';render();openAirportCard('ZBBB');
 const counts=()=>[...document.querySelectorAll('.airport-arrivals dd')].map(el=>el.textContent);
 check(counts()[0]==='2'&&counts()[1]==='—','repeated landings and a second aircraft without arrivals');
 document.querySelector('[data-action="delete-airport"]').click();
 byId('dialog').querySelector('[data-action="close"]').click();
 check(!!airport('ZBBB'),'cancelled airport deletion');
 document.querySelector('[data-action="delete-airport"]').click();byId('confirmAirportDeletion').click();
 check(!airport('ZBBB')&&airportName('ZBBB')===airports[1][appLanguage()==='ru'?'nameRu':'nameEn']&&
  airportInfo('ZBBB').timezone==='Asia/Shanghai'&&airportInfo('ZBBB').lat===41&&journalLandings([journey]).length===4,'archived airport keeps name, timezone, coordinates and route');
 addAirport();
 const input=byId('airportForm').elements;
 for(const [key,value] of Object.entries(airports[1]))if(input[key])input[key].value=value;
 byId('airportForm').requestSubmit();
 check(!!airport('ZBBB'),'deleted airport can be added again');openAirportCard('ZBBB');
 check(counts()[0]==='2','re-added airport uses the same journal totals');
 closeAirportPage();
 const unused={icao:'ZFFF',name:'Unused',countryCode:'CN',timezone:'Asia/Shanghai'};
 data.airports.push(unused);openAirportCard(unused.icao);
 document.querySelector('[data-action="delete-airport"]').click();byId('confirmAirportDeletion').click();
 check(!airport(unused.icao)&&!data.airportHistory?.[unused.icao],'unused airport removal does not create an archive entry');
 page='pilot';render();
 const flag=document.querySelector('.country-flag');
 check(!!flag,'country achievements render image flags');
 const sprite=new Image();
 sprite.src=getComputedStyle(flag).backgroundImage.match(/^url\("?([^"]+?)"?\)$/)?.[1]||'';
 await sprite.decode();
 check(sprite.naturalWidth===640&&sprite.naturalHeight>400,'embedded PNG decodes offline');
 data=previous;page='home';render();
 return 'PASS: shared journal columns, repeat landings, segment editors, archived airports and offline flags';
}

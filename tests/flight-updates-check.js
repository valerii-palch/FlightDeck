// Shared native WebKit/Electron scenarios. Uses a synthetic account and local fixtures only.
async function verifyFlightUpdates(language='ru'){
 const check=(ok,message)=>{if(!ok)throw Error('Flight updates: '+message);};
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const snapshot={query,airportFilter,regionFilter,airportCountryFilter,airportListPage,data,cloudSession,journalOwner,page,tail,selected,explicitAircraft,queueCloudSync,request:aviationWeather.request,weatherCache:new Map(aviationWeather.cache),weatherRetry:new Map(aviationWeather.retry),weatherFailures:new Map(aviationWeather.failures),languages:window.flightDeckSystemLanguages};
 queueCloudSync=()=>{};clearTimeout(cloudTimer);
 cloudSession={user:{id:'flight-updates-test',email:'virtual@example.test'},expiresAt:Date.now()+3600000};journalOwner='flight-updates-test';
 window.flightDeckSystemLanguages=[language];applyLanguage();
 const now=Math.floor(Date.now()/1000),iso=new Date(now*1000).toISOString(),stamp=iso.slice(8,10)+iso.slice(11,13)+iso.slice(14,16),metar=code=>({icaoId:code,obsTime:now,rawOb:`METAR ${code} ${stamp}Z 24008G14KT 9999 SCT030 BKN060 05/02 Q1018`,temp:5,dewp:2,wdir:240,wspd:8,wgst:14,visib:'6+',altim:1018,clouds:[{cover:'SCT',base:3000},{cover:'BKN',base:6000}]}),taf=code=>({icaoId:code,issueTime:new Date().toISOString(),validTimeFrom:now-3600,validTimeTo:now+86400,rawTAF:`TAF ${code} ${stamp}Z 0212/0312 24008KT 9999 SCT030`,fcsts:[{timeFrom:now-3600,timeTo:now+86400,wdir:240,wspd:8,visib:6,clouds:[{cover:'SCT',base:3000}]}]});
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
 page='home';render();editFlight();let form=byId('editForm');
 check(document.querySelectorAll('#plannerWeather [data-weather-placeholder]').length===2,'both empty route weather slots remain visible');
 const reservedHeight=byId('plannerWeather').getBoundingClientRect().height;fill(form);
 check(Math.abs(byId('plannerWeather').getBoundingClientRect().height-reservedHeight)<2,'weather slots do not resize when selecting airports');
 check(form.elements.localArrival.value==='06:00'&&form.elements.staDate.value==='01.01.2027','local arrival and UTC year rollover');
 check(form.elements.pax.value>=146,'morning arrival passenger peak');
 check(!byId('plannerReturn'),'return action is absent from editor');
 const routeInputs=[...form.querySelectorAll('.planner-route-fields input[name]')].map(e=>e.name);
 check(routeInputs.join('|')==='dep|arr|date|staDate|std|sta|localDeparture|localArrival','route inputs follow airport, UTC date, UTC time, Local rows');
 check(Boolean(byId('plannerWeather').compareDocumentPosition(form.querySelector('.planner-route-fields'))&Node.DOCUMENT_POSITION_FOLLOWING),'weather is above route');
 check(!byId('plannerWeather').querySelector('.weather-forecast'),'creation has METAR without TAF block');
 check(form.querySelector('.planner-route-options select').name==='type'&&form.querySelectorAll('.planner-route-options select')[1].name==='status','matching type/status cards');

 set(form,'status','Выполнен');byId('plannerNext').click();
 check(step()==='planner-actual','completed status exposes actual timing step after route');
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
 savePlannerDraft(form);const draft=cloneEditing(data.flightDraft);byId('dialog').close();await wait(40);
 data.flightDraft=JSON.parse(JSON.stringify(draft));requestNewFlight();check(!!byId('resumeFlightDraft')&&!!byId('newFlightDraft'),'reopening offers continue or new');
 byId('dialog').close();await wait(20);check(JSON.stringify(data.flightDraft)===JSON.stringify(draft),'cancel keeps saved draft');
 requestNewFlight();byId('resumeFlightDraft').click();form=byId('editForm');
 check(form.elements.pax.value==='20'&&form.elements.baggageKg.value==='333','draft survives route clearing and resume');
 fill(form);byId('plannerNext').click();byId('plannerGenerate').click();
 check(Number(form.elements.baggageKg.value)>=Number(form.elements.pax.value)*10,'regenerate recalculates baggage');
 set(form,'pax','30');check(Number(form.elements.baggageKg.value)>=300&&Number(form.elements.baggageKg.value)<=690,'manual passenger change recalculates dependent load');
 set(form,'baggageKg','11548');set(form,'cargoKg','1');check(byId('plannerWeights').querySelector('[role=alert]'),'overweight produces warning');
 byId('plannerNext').click();byId('plannerSave').click();check(data.flights.length===count,'overweight cannot be committed');
 byId('dialog').close();await wait(40);
 requestNewFlight();byId('newFlightDraft').click();check(!data.flightDraft&&byId('editForm').elements.dep.value==='','new choice clears only the draft after confirmation');byId('dialog').close();await wait(30);delete data.flightDraft;
 page='home';render();document.getAnimations().forEach(a=>{if(Number.isFinite(a.effect?.getComputedTiming().endTime))a.finish();});await wait(30);check(document.querySelectorAll('.dashboard-flight-details > div').length===3,'three facts in one home row');
 const facts=[...document.querySelectorAll('.dashboard-flight-details > div')].map(e=>e.getBoundingClientRect());
 check(facts.every(r=>Math.abs(r.y-facts[0].y)<1),'one aligned row');
 check(Math.abs(facts[0].width-facts[1].width)<1,'equal tile widths');
 check(!document.querySelector('.latest-meta'),'duplicate aircraft line removed');
 check(byId('dashboardAirborne').textContent===duration(95),'actual duration under progress');
 const workspace=byId('main').parentElement;
 check(workspace.scrollHeight<=workspace.clientHeight+1,'home fits without vertical scroll: '+workspace.scrollHeight+'/'+workspace.clientHeight);
 check(document.querySelector('.dashboard-grid').getBoundingClientRect().bottom<=innerHeight+1,'dashboard stays inside viewport');
 page='pilot';render();
 check(document.querySelectorAll('.profile-stat-tile').length>=5,'profile has glass type/activity tiles');
 check(document.querySelector('#main').textContent.includes(tr('Перевезено пассажиров')),'passenger total shown');
 detailTail=fleet[0].tail;page='aircraft';render();
 check(document.querySelectorAll('.aircraft-spec-group').length===6,'aircraft specs have six thematic groups');
 const overview=document.querySelector('.aircraft-overview').getBoundingClientRect(),cabin=document.querySelector('.aircraft-cabin-panel').getBoundingClientRect(),firstSpec=document.querySelector('.aircraft-spec-group').getBoundingClientRect();
 check(cabin.top>=overview.bottom&&(innerWidth>1100?cabin.top>=firstSpec.bottom:cabin.bottom<=firstSpec.top),'cabin is the second grid row');
 if(innerWidth>1100)check(Math.abs(overview.top-firstSpec.top)<1&&Math.abs(overview.height-firstSpec.height)<1,'first grid row aligned');
 check(document.querySelector('.aircraft-specs-grid').textContent.includes('CFM56-5B3')&&document.querySelector('.aircraft-specs-grid').textContent.includes('SDE3FGHIRWY'),'engines and equipment retained');
 page='center';selected=completed.id;tail=completed.tail;render();
 const weightsPanel=document.querySelector('#main .weight-summary'),weightRows=[...weightsPanel.querySelectorAll('.strip')];
 check(parseFloat(getComputedStyle(weightsPanel).paddingLeft)>=14,'weight text has inset padding');
 check(weightRows.every(e=>Math.abs(e.getBoundingClientRect().height-weightRows[0].getBoundingClientRect().height)<1),'weight row heights match');
 data.airports[0].hubLevel=1;data.airports[1].hubLevel=2;data.airports.push({icao:'UNKL',iata:'KJA',hubLevel:2,countryCode:'RU',cityRu:'Красноярск'});
 query='';airportFilter='all';regionFilter='all';airportCountryFilter='RU';airportListPage=0;page='airports';render();check(!document.querySelector('.airport-list [data-weather-code]'),'catalog list has no weather requests');
 const hubs=[...document.querySelectorAll('.airport-list .hub-badge')].map(e=>e.getBoundingClientRect());
 check(hubs.length===3&&hubs.every(r=>Math.abs(r.left-hubs[0].left)<1&&Math.abs(r.width-hubs[0].width)<1),'hub badges share one column and width '+JSON.stringify(hubs.map(r=>[r.left,r.width])));
 page='home';render();check(!document.querySelector('.weather-home .weather-stamp')&&!document.querySelector('.weather-home details'),'home weather is minimal');
 await aviationWeather.ensure(['UUEE','USPP'],true);updateWeatherPanels();
 check(document.querySelector('[data-weather-code] .weather-category')?.textContent==='VFR','actual conditions rendered');
 check(!document.querySelector('.weather-current-label')&&document.querySelector('[data-weather-historical]')?.title.includes(tr('Текущая погода, не на дату рейса')),'compact historical weather remains explicitly current in tooltip');
 openAirportCard('UUEE');check(byId('dialog').textContent.includes('METAR UUEE')&&byId('dialog').textContent.includes('TAF UUEE'),'airport details show original reports');
 aviationWeather.request=async()=>{throw Error('offline fixture');};await aviationWeather.ensure(['UUEE'],true);updateWeatherPanels();
 check(byId('dialog').textContent.includes(tr('Нет обновления. Показан кеш.'))&&byId('dialog').textContent.includes('METAR UUEE'),'offline cache remains visible');
 window.captureFlightUpdateView=view=>{if(byId('dialog').open)byId('dialog').close();if(view==='empty'){editFlight(null,false,{});}else if(view==='prompt'){editFlight(null,false,{dep:'UUEE',arr:'USPP'});savePlannerDraft(byId('editForm'));byId('dialog').close();requestNewFlight();}else if(view==='planner'){editFlight(null,false,{});fill(byId('editForm'));}else if(view.startsWith('loading')){editFlight(null,false,{});fill(byId('editForm'));const a=fleet[view==='loading-a350'?1:view==='loading-b777'?2:0];set(byId('editForm'),'tail',a.tail);byId('plannerNext').click();}else if(view==='profile'){page='pilot';render();document.querySelector('.profile-stat-grid').closest('.grid').scrollIntoView({block:'start'});}else if(view==='catalog'){page='airports';render();document.querySelector('.airport-grid').scrollIntoView({block:'start'});}else if(view.startsWith('fleet')){detailTail=fleet[view==='fleet-a350'?1:view==='fleet-b777'?2:0].tail;page='aircraft';render();document.querySelector('.aircraft-overview').scrollIntoView({block:'start'});}else if(view==='fuel'){page='center';selected=completed.id;tail=completed.tail;render();editStage('fuel');}else if(view==='weather'){openAirportCard('UUEE');}else{page='home';render();}byId('dialog').getAnimations({subtree:true}).forEach(animation=>{if(Number.isFinite(animation.effect?.getComputedTiming().endTime))animation.finish();});};
 window.restoreFlightUpdateFixture=()=>{if(byId('dialog').open)byId('dialog').close();({query,airportFilter,regionFilter,airportCountryFilter,airportListPage}=snapshot);data=snapshot.data;cloudSession=snapshot.cloudSession;journalOwner=snapshot.journalOwner;page=snapshot.page;tail=snapshot.tail;selected=snapshot.selected;explicitAircraft=snapshot.explicitAircraft;queueCloudSync=snapshot.queueCloudSync;aviationWeather.request=snapshot.request;aviationWeather.cache=snapshot.weatherCache;aviationWeather.retry=snapshot.weatherRetry;aviationWeather.failures=snapshot.weatherFailures;window.flightDeckSystemLanguages=snapshot.languages;applyLanguage();render();};
 return 'PASS: new flight workflow, separate actuals, return, clear/draft, loading, weight guards, three facts, METAR/TAF and offline cache ('+language+')';
}

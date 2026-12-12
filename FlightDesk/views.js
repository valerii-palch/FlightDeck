const planeIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M22 12c0-1.1-.9-2-2-2h-4.7L9 2H7l3.5 8H6L3 7H1l1.5 5L1 17h2l3-3h4.5L7 22h2l6.3-8H20c1.1 0 2-.9 2-2Z"/></svg>';
const statusColors = {
 'Выполнен':'complete', 'Отменен':'cancelled', 'Уход на запасной':'diverted', 'Ожидает продолжения':'diverted', 'Задержан':'late',
 'Запланирован':'scheduled', 'Подготовка':'progress', 'Загрузка багажа':'progress', 'Идет посадка':'progress', 'Посадка завершена':'progress', 'Вылетел':'progress'
};
const day = 86400000;
function flightTimes(f) {
 const scheduledDeparture = clockOn(f.date,f.std);
 let scheduledArrival = clockOn(f.staDate||f.date,f.sta);
 if (!f.staDate && scheduledArrival < scheduledDeparture) scheduledArrival += day;
 let actualDeparture = clockOn(f.atdDate || f.date,f.atd);
 if (!f.atdDate && Math.abs(actualDeparture-scheduledDeparture)>day/2)
  actualDeparture += actualDeparture<scheduledDeparture ? day : -day;
 let actualArrival = clockOn(f.ataDate || f.date,f.ata);
 if (!f.ataDate && Number.isFinite(actualArrival)) {
  if (Number.isFinite(actualDeparture)) {
   while (actualArrival < actualDeparture) actualArrival += day;
   while (actualArrival - actualDeparture >= day) actualArrival -= day;
  } else if (Number.isFinite(scheduledArrival)) {
   actualArrival += Math.round((scheduledArrival-actualArrival)/day)*day;
  }
 }
 const duration=scheduledArrival-scheduledDeparture;
 const estimatedArrival=!preflightStatuses.includes(f.status)&&f.status!=='Отменен'&&
  Number.isFinite(actualDeparture)&&duration>0?actualDeparture+duration:NaN;
 return {scheduledDeparture,scheduledArrival,actualDeparture,actualArrival,estimatedArrival};
}
function actualFlightMinutes(f,times=flightTimes(f)) {
 const elapsed=Math.round((times.actualArrival-times.actualDeparture)/minute);
 return Number.isFinite(elapsed)&&elapsed>=0?elapsed:null;
}
const preflightStatuses=['Запланирован','Задержан','Подготовка','Загрузка багажа','Идет посадка','Посадка завершена'];
function resetFlightActuals(f,status){
 if(f.status===status)return;
 if(preflightStatuses.includes(status)){
  f.atd=f.atdDate=f.ata=f.ataDate='';
  f.actualMinutes=null;
 }else if(status==='Вылетел'&&f.ata){
  f.ata=f.ataDate='';
  f.actualMinutes=null;
 }
}
function setFlightStatus(f,status,now=Date.now()) {
 if(f.status===status)return true;
 const reverted={...f};
 resetFlightActuals(reverted,status);
 const mark=status==='Вылетел'&&!reverted.atd?'atd':status==='Выполнен'&&!reverted.ata?'ata':null;
 if(mark){
  const stamp=new Date(now).toISOString();
  const fieldDate=mark+'Date';
  const candidate={...reverted,[mark]:stamp.slice(11,16),[fieldDate]:stamp.slice(0,10)};
  const {actualDeparture,actualArrival}=flightTimes(candidate);
  if(actualArrival<actualDeparture)return false;
  reverted[mark]=candidate[mark];
  reverted[fieldDate]=candidate[fieldDate];
 }
 reverted.actualMinutes=actualFlightMinutes(reverted)??reverted.actualMinutes;
 Object.assign(f,reverted,{status});
 return true;
}
function changeFlightStatus(f,status){
 const leg=f.continuation||f,before=cloneEditing(leg),updated={...leg};
 const inbound=f.continuation?flightTimes(priorDiversions(f).at(-1)||f).actualArrival:NaN;
 if(!setFlightStatus(updated,status)||flightTimes(updated).actualDeparture<inbound||flightTimes(updated).actualArrival<inbound){
  notice(tr("Прилет должен быть после вылета."));
  return;
 }
 Object.assign(leg,updated);rememberCompletion(f,before,f.continuation?'continuation':'flight');save();
 render();
}
const stampLabel = (value,date) => Number.isFinite(value)?formatTime(value,date)+' UTC':'—';
function destinationArrival(f,times=flightTimes(f)) {
 if(f.status==='Отменен'||preflightStatuses.includes(f.status)) return NaN;
 if(!isDiversion(f)) return times.actualArrival;
 const next=continuationLeg(f);
 return next&&!isDiversion(next)&&legFlown(next)?flightTimes(next).actualArrival:NaN;
}
function arrivalDelay(f) {
 const times=flightTimes(f);
 return Math.round((destinationArrival(f,times)-times.scheduledArrival)/minute);
}
function legArrivalDelay(leg){
 const {scheduledArrival,actualArrival}=flightTimes(leg);
 if(preflightStatuses.includes(leg.status)||leg.status==='Отменен')return NaN;
 return Math.round((actualArrival-scheduledArrival)/minute);
}
function delayBadge(f) {
 return arrivalDifferenceBadge(arrivalDelay(f),isDiversion(f)?'По рейсу':'');
}
function arrivalDifferenceBadge(difference,scope='') {
 if(!difference) return '';
 const minutes=Math.abs(difference),prefix=scope?tr(scope)+' · ':'';
 if(appLanguage()==='en'){
  const unit=minutes===1?'minute':'minutes';
  return '<span class="badge '+(difference>0?'late':'good')+'">'+prefix+minutes+' '+unit+(difference>0?' late':' early')+'</span>';
 }
 const unit={one:'минуту',few:'минуты',many:'минут'}[new Intl.PluralRules('ru').select(minutes)]||'минут';
 return '<span class="badge '+(difference>0?'late':'good')+'">' +prefix+(difference>0?'Задержка на ':'Раньше на ')+minutes+' '+unit+'</span>';
}
function journalStatus(f) {
 if (f.status==='Отменен'||preflightStatuses.includes(f.status)) return f.status;
 if (isDiversion(f)) {
  const next=continuationLeg(f);
  if(awaitingContinuation(f))return 'Ожидает продолжения';
  return next&&next.status!=='Отменен'?(legFlown(next)?'Выполнен':next.status):f.status;
 }
 return f.ata ? 'Выполнен' : f.status;
}
const badgeForStatus = status => '<span class="badge '+(statusColors[status]||'scheduled')+'">'+esc(tr(status))+'</span>';
const statusBadge = f => badgeForStatus(journalStatus(f));
const flightNumber = f => esc(f.number?formatFlightNumber(f.number):tr("Без номера"));
function flightTable(rows) {
 return `<div class="table-wrap"><table class="journal-table flight-summary-table"><thead><tr><th>${tr("Дата UTC")}</th><th>${tr("Рейс")}</th><th>${tr("Борт")}</th><th>${tr("Маршрут")}</th><th>${tr("Статус")}</th><th></th></tr></thead><tbody>`+
 rows.map(f=>'<tr class="'+(arrivalDelay(f)>0?'arrival-late':statusColors[journalStatus(f)]||'')+'"><td>'+displayDate(f.date)+'</td><td>' +flightNumber(f)+'</td><td class="board-aircraft"><span class="aircraft-model">'+esc(aircraftModel(aircraftFor(f.tail)))+'</span><small>'+esc(f.tail)+'</small></td><td><div class="codes">'+codeLabel(f.dep)+' <span>→</span> '+codeLabel(f.arr)+'</div></td><td><div class="flight-badges">'+statusBadge(f)+delayBadge(f)+'</div></td><td><button data-flight="'+esc(f.id)+`">${tr("Открыть")}</button></td></tr>`).join('')+'</tbody></table></div>';
}
const flown = f => isDiversion(f) ? !!continuationLeg(f)&&!isDiversion(continuationLeg(f))&&legFlown(continuationLeg(f)) : legFlown(f);
function loggedMinutes(f) {
 const elapsed=actualFlightMinutes(f);
 if(elapsed!==null)return elapsed;
 if (Number.isFinite(f.actualMinutes) && f.actualMinutes>=0) return f.actualMinutes;
 return 0;
}
function flightStats(rows) {
 const completed = rows.filter(flown);
 return {count:completed.length, minutes:rows.flatMap(physicalLegs).filter(legFlown).reduce((sum,f)=>sum+loggedMinutes(f),0)};
}
const newest = rows => [...rows].sort((a,b)=>(b.date+b.std).localeCompare(a.date+a.std)||String(b.id||'').localeCompare(String(a.id||'')));
const activeFlight = rows => newest(rows.filter(f=>!flown(f)&&['Подготовка','Загрузка багажа','Идет посадка','Посадка завершена','Вылетел','Уход на запасной','Задержан'].includes(f.status)))[0];
function workingFlight(rows, now=Date.now()) {
 return activeFlight(rows)||newest(rows.filter(f=>(f.status==='Запланирован'||f.status==='Задержан')&&!flown(f))).at(-1);
}
function dashboardFlight(rows,now=Date.now()){
 const active=activeFlight(rows);
 if(active)return {flight:active,upcoming:false};
 const upcoming=workingFlight(rows,now);
 if(upcoming)return {flight:upcoming,upcoming:true};
 const completion=f=>{
  const times=flightTimes(f);
  const actual=destinationArrival(f,times);
  return Number.isFinite(actual)?actual:Number.isFinite(times.scheduledArrival)?times.scheduledArrival:times.scheduledDeparture;
 };
 const completed=newest(rows.filter(flown)).sort((a,b)=>completion(b)-completion(a))[0];
 return {flight:completed,upcoming:false};
}
const nextStatus = {
 'Запланирован':'Подготовка','Задержан':'Подготовка','Подготовка':'Загрузка багажа','Загрузка багажа':'Идет посадка',
 'Идет посадка':'Посадка завершена','Посадка завершена':'Вылетел','Вылетел':'Выполнен'
};
function flightStatusHint(f,status){
 if(status!==f.status&&preflightStatuses.includes(status)&&(f.atd||f.ata))return tr('Сбросит фактический вылет и прилёт. Время этапов сохранится.');
 if(status==='Вылетел'&&f.ata)return tr('Сбросит фактический прилёт. Вылет и время этапов сохранятся.');
 return tr(status==='Вылетел'&&!f.atd?'Запишет фактический вылет сейчас':status==='Выполнен'&&!f.ata?'Запишет фактический прилёт сейчас':'Без изменения времени этапов');
}
function nextFlightButton(f) {
 const leg=displayRouteLeg(f),next=nextStatus[leg.status];
 return next&&workingFlight(summaryFlights())?.id===f.id
  ? '<div class="flight-action-group status-action"><small>'+tr('Статус рейса')+'</small><button class="flight-next" data-next-flight="'+esc(f.id)+'">'+tr('Сменить статус')+' → '+tr(next)+'</button><small>'+flightStatusHint(leg,next)+'</small></div>' : '';
}
function advanceFlight(id) {
 const f=workingFlight(summaryFlights());
 const next=f&&nextStatus[displayRouteLeg(f).status];
 if(!next||id!==f.id)return;
 changeFlightStatus(f,next);
}
const preparationStatuses=['Подготовка','Загрузка багажа','Идет посадка','Посадка завершена'];
const stageStatus={fuel:0,bags:1,board:2,close:3};
const canAdvanceStage=f=>preflightStatuses.includes(f.status);
const pendingStage=f=>canAdvanceStage(f)&&stages.find(([key])=>!Number.isFinite(Date.parse(f.stages?.[key])));
function recordFlightStage(f,key,stamp){
 f.stages??={};
 if(!stamp){delete f.stages[key];return;}
 f.stages[key]=stamp;

}
function nextStageButton(next){
 if(!next)return '';
 return '<div class="flight-action-group timing-action"><small>'+tr('Время этапа')+'</small><button type="button" class="preparation-next" data-next-stage="'+next[0]+'"><span>'+
  tr('Записать время сейчас')+'</span><small>'+tr(next[1])+'</small></button><small>'+tr('Статус рейса не изменится')+'</small></div>';
}
function advanceStage(key){
 const f=flight();
 if(!f||pendingStage(displayRouteLeg(f))?.[0]!==key)return;
 recordFlightStage(storedFlightLegs(f)[currentLegIndex(f)],key,new Date().toISOString());
 save();
 render();
 const target=document.querySelector('.preparation-next')||byId('preparationTitle');
 target?.focus({preventScroll:true});
}
const aircraftImage = a => '<div class="aircraft-art '+a.short.toLowerCase()+'" role="img" aria-label="'+tr('Иллюстрация')+' '+a.type+` ${tr("в ливрее Аэрофлота")}"></div>`;
const metric = (label,value) => '<div class="metric"><small>'+label+'</small><strong>'+value+'</strong></div>';
function actualTimeTone(planned,actual,estimated=false){
 return estimated||!Number.isFinite(planned)||!Number.isFinite(actual)?'':actual>planned?'late':'good';
}
function flightTimeStack(planned,actual,date,utc=false,estimated=false,showEstimate=true) {
 const label=value=>utc?stampLabel(value,date):Number.isFinite(value)?formatTime(value,date):'—';
 const changed=Number.isFinite(planned)&&Number.isFinite(actual)&&(estimated||planned!==actual);
 return '<span class="flight-time-stack">'+(changed?'<del>'+label(planned)+'</del>':'')+
  '<strong class="time '+actualTimeTone(planned,actual,estimated)+'">'+label(Number.isFinite(actual)?actual:planned)+'</strong>'+(estimated&&showEstimate?'<small>'+tr('Расчётное')+'</small>':'')+'</span>';
}
function flightSummaryFacts(f,details=false) {
 f=displayRouteLeg(f);
 const model=aircraftFor(f.tail),passengers=recordedPassengerCount(f);
 const item=(icon,label,value,detail='')=>`<div>${navIcon(icon)}<div><dt>${tr(label)}</dt><dd>${esc(value??'—')}</dd>${detail?`<dd class="flight-fact-note">${esc(detail)}</dd>`:''}</div></div>`;
 return '<dl class="flight-summary-facts dashboard-flight-details">'+
  item('pilot','Пассажиры',passengers,details&&model&&f.pax!=null?paxText(f):'')+
  item('fleet','Самолёт',model?aircraftModel(model):details?f.tail||'—':'—',details&&model?f.tail:'')+
  item('journal','Тип рейса',(tr(flightType(f))+(f.type==='Перегоночный'?' · '+tr('без пассажиров'):'')))+'</dl>';
}
function flightSummaryTitle(f,upcoming=preflightStatuses.includes(f.status)) {
 return tr(f.status==='Отменен'?'Рейс':flown(f)?'Недавний рейс':upcoming?'Ближайший рейс':'Текущий рейс');
}
function flightSummaryHeading(f,title,link=false) {
 const number=flightNumber(f);
 return `<header class="flight-summary-heading">
  <div class="dashboard-card-heading"><h2>${title}</h2><time class="muted" datetime="${esc(f.date)}">${displayDate(f.date)||'—'}</time></div>
  <div class="flight-summary-identity"><p class="flight-summary-number">${link?`<button type="button" class="dashboard-link flight-open" data-flight="${esc(f.id)}" aria-label="${tr('Открыть данные рейса')} · ${number}"><span>${number}</span></button>`:`<span>${number}</span>`}</p><div class="flight-summary-badges">${statusBadge(f)}${link?arrivalDifferenceBadge(arrivalDelay(f)):delayBadge(f)}</div></div>
 </header>`;
}
function home() {
 const rows=summaryFlights();
 const cutoff=new Date(Date.now()-29*day).toISOString().slice(0,10);
 const recent=rows.filter(f=>f.date>=cutoff&&f.date<=dateUTC());
 const stats=flightStats(recent);
 const countsByTail=new Map();
 for(const f of rows)if(flown(f))countsByTail.set(f.tail,(countsByTail.get(f.tail)||0)+1);
 const {flight:latest,upcoming}=dashboardFlight(rows);
 const name=preferences().profileName.trim().split(/\s+/)[0];
 const next=latest?nextFlightButton(latest):'';
 const widget=(icon,label,destination=icon)=>`<header class="widget-heading"><h2><button type="button" class="dashboard-link" data-page="${destination}"><span class="nav-glyph" aria-hidden="true">${navIcon(icon)}</span>${tr(label)}</button></h2></header>`;
 return `<header class="dashboard-heading section-heading"><div><h1>${tr('Главная')}</h1>`+(name?`<p class="muted">${tr('Привет,')} ${esc(name)}!</p>`:'')+'</div></header>'+
 '<div class="dashboard-grid"><section class="panel dashboard-card dashboard-latest flight-summary">'+
 (latest?flightSummaryHeading(latest,flightSummaryTitle(latest,upcoming),true)+flightRouteSummary(latest,true)+flightSummaryFacts(latest)+
  (next?`<footer class="dashboard-flight-actions">${next}</footer>`:''):
  `<header class="dashboard-card-heading"><h2>${tr('Недавний рейс')}</h2></header><p class="muted">${tr('Нет запланированных или выполненных рейсов')}</p>`)+
 '</section>'+
 `<div class="dashboard-secondary"><section class="panel dashboard-card dashboard-activity" data-tone="journal">${widget('journal','Активность')}<p class="muted">${tr("Последние 30 дней")}</p>`+dashboardActivity(recent)+
 '<p>'+stats.count+` ${tr("выполнено ·")} `+duration(stats.minutes)+'</p></section>'+
 `<section class="panel dashboard-card dashboard-fleet" data-tone="fleet">${widget('fleet','Флот')}`+fleet.map(a=>{
  const count=countsByTail.get(a.tail)||0;
  return '<div class="dashboard-aircraft"><div><span>'+aircraftModel(a)+'</span><small>'+a.tail+'</small></div><strong>'+count+'</strong></div>';
 }).join('')+(fleet.length?'':`<p class="muted">${tr('Нет самолётов')}</p>`)+'</section>'+
 `<section class="panel dashboard-card dashboard-airports" data-tone="airports">${widget('airports','Аэропорты')}<p class="dashboard-number">`+data.airports.filter(a=>a.scenery).length+' <small>/ '+data.airports.length+'</small></p>'+
 `<p class="muted">${tr("Установлено сценариев")}</p></section></div></div>`;
}
let fleetSlide = 0;
function fleetPage() {
 const a = fleet[fleetSlide];
 const stats = flightStats(summaryFlights().filter(f=>f.tail===a.tail));
 const previous = (fleetSlide+fleet.length-1)%fleet.length;
 const next = (fleetSlide+1)%fleet.length;
 return `<section class="fleet-carousel" aria-roledescription="${tr("карусель")}" aria-label="${tr("Борта флота")}">`+
 '<div class="fleet-groups">'+[[tr("Ближнемагистральные"),[0]],[tr("Дальнемагистральные"),[1,2]]].map(([title,items])=>
 '<div class="fleet-group"><small>'+title+'</small><div class="fleet-tabs">'+items.map(i=>'<button data-slide="'+i+'" data-slide-focus="tab" aria-pressed="'+(i===fleetSlide)+'" class="'+(i===fleetSlide?'active':'')+'">'+aircraftModel(fleet[i])+'</button>').join('')+'</div></div>').join('')+'</div>'+
 '<article class="panel fleet-slide" aria-label="'+a.type+' · '+(fleetSlide+1)+` ${tr("из")} `+fleet.length+'">'+aircraftImage(a)+
 '<div class="fleet-slide-body"><div><h2>'+a.type+'</h2><p class="muted">'+tr(a.name)+' · '+a.tail+'</p>'+
 (aircraftDisplayName(a)?'<p class="airframe-name">'+tr('Название самолёта')+' · '+esc(aircraftDisplayName(a))+'</p>':'')+'</div>'+
 '<div class="fleet-metrics">'+metric(tr("Мест на борту"),capacity(a))+metric(tr("Налет"),duration(stats.minutes))+'</div>'+
 '<div class="fleet-slide-actions"><button class="primary" data-aircraft="'+a.tail+`">${tr("Открыть борт")}</button>`+
 '<div class="fleet-controls"><button data-slide="'+previous+`" data-slide-focus="previous" aria-label="${tr("Предыдущий борт")}">←</button>`+
 '<small class="muted">'+(fleetSlide+1)+' / '+fleet.length+'</small><button data-slide="'+next+`" data-slide-focus="next" aria-label="${tr("Следующий борт")}">→</button></div></div></div></article></section>`;
}
function aircraftPage() {
 const a = fleet.find(a=>a.tail===detailTail);
 const rows = newest(summaryFlights().filter(f=>f.tail===a.tail));
 const stats = flightStats(rows);
 return `<div class="controls page-actions"><button data-page="fleet">← ${tr("К флоту")}</button><button data-tail="`+a.tail+`">${tr("Полетный центр борта")}</button></div>`+
 '<div class="aircraft-detail-grid"><section class="panel aircraft-overview"><h2>'+a.type+'</h2><p class="muted">'+tr(a.name)+' · '+a.tail+'</p>'+
 (aircraftDisplayName(a)?'<p class="airframe-name">'+tr('Название самолёта')+' · '+esc(aircraftDisplayName(a))+'</p>':'')+aircraftImage(a)+`<div class="strip row"><span>${tr("Выполнено перелетов")}</span><strong>`+stats.count+`</strong></div><div class="strip row"><span>${tr("Налет по журналу")}</span><strong>`+duration(stats.minutes)+'</strong></div></section>'+
 `<section class="panel aircraft-cabin-panel"><h2>${tr("Схема салона")}</h2>`+fleetCabinDiagram(a)+'</section>'+aircraftSpecificationRows(a)+'</div>'+
 `<section class="panel facts"><h2>${tr("Рейсы борта")}</h2>`+(rows.length?flightTable(rows):`<p class="muted">${tr("Рейсов пока нет.")}</p>`)+'</section>';
}
function profileStatTile(icon,label,value,detail=''){
 return '<div class="profile-stat-tile">'+navIcon(icon)+'<div><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</div></div>';
}
function pilot() {
 const rows=summaryFlights();
 const stats = flightStats(rows);
 const completed = rows.filter(flown);
 const cutoff = days => new Date(Date.now()-days*day).toISOString().slice(0,10);
 const recent = days => flightStats(rows.filter(f=>f.date>=cutoff(days)&&f.date<=dateUTC()));
 const landings = journalLandings(rows).length;
 const savedAirport=code=>airport(code)||data.airportHistory?.[code];
 const routes=completed.map(f=>[savedAirport(f.dep),savedAirport(f.arr)]).filter(([dep,arr])=>dep&&arr);
 const domestic=routes.filter(([dep,arr])=>isDomestic(dep)&&isDomestic(arr)).length;
 const international=routes.filter(([dep,arr])=>airportCountry(dep)!==airportCountry(arr)).length;
 const name=preferences().profileName;
 return `<section class="panel pilot-identity">${profileAvatar()}<div class="pilot-name"><div class="eyebrow">${tr("Летная книжка · симулятор")}</div><h2>${esc(name||tr('Летная книжка'))}</h2></div><div class="pilot-profile-actions"><button data-action="profile-name">${tr(name?'Изменить имя':'Указать имя')}</button><button type="button" id="cloudLogout"${cloudBusy?' disabled':''}>${tr('Выйти')}</button></div></section>`+pilotRankPanel(stats.minutes)+
 '<div class="profile-metrics facts">'+metric(tr("Общее время"),duration(stats.minutes))+metric(tr('Перевезено пассажиров'),transportedPassengers(rows).toLocaleString(appLanguage()))+
 metric(tr("Выполнено перелетов"),stats.count)+metric(tr("Посадки"),landings)+metric(tr("Страны"),travelAchievements(rows).countries.size)+'</div>'+
 `<div class="grid two facts"><section class="panel"><h2>${tr("Налет по типам")}</h2>`+
 '<div class="profile-stat-grid">'+fleet.map(a=>{const part=flightStats(rows.filter(f=>f.tail===a.tail));return profileStatTile('fleet',aircraftModel(a),duration(part.minutes),part.count+' '+tr('перел.'));}).join('')+'</div></section>'+
 `<section class="panel"><h2>${tr("Активность")}</h2><div class="profile-stat-grid">`+[30,90].map(days=>{const part=recent(days);return profileStatTile('clock',tr('За')+' '+days+' '+tr('дней UTC'),duration(part.minutes),part.count+' '+tr('перел.'));}).join('')+
 profileStatTile('home',tr('Внутренние перелеты'),domestic)+profileStatTile('airports',tr('Международные перелеты'),international)+'</div></section></div>' +routeMap()+achievementPanel()+cloudProfilePanel();
}

function displayRouteLeg(f) {
 const legs=physicalLegs(f);
 return legs[currentLegIndex(f,legs)];
}
function routeChain(f){
 const legs=physicalLegs(f),current=currentLegIndex(f,legs),waiting=awaitingContinuation(f);
 const routeLegs=legs.map((leg,index)=>({leg,index})).filter(({leg})=>leg.status!=='Отменен');
 return '<div class="route-stop-label">'+
  '<ol class="route-chain" tabindex="0" aria-label="'+esc(tr('Участки рейса'))+'">'+routeLegs.map(({leg,index},position)=>{
   const status=legStatus(leg),landed=confirmedLegLanding(leg,legs[index+1]),tone=landed?'complete':isDiversion(leg)?'progress':statusColors[status]||'scheduled',active=index===current;
   const route=(!position||routeLegs[position-1].leg.arr!==leg.dep?leg.dep+' → ':'')+leg.arr;
   const label=[leg.dep+' → '+leg.arr,tr(status),active?tr('Текущий участок'):''].filter(Boolean).join(' · ');
   return '<li class="'+tone+'"'+(active?' aria-current="step"':'')+' title="'+esc(label)+'"><span class="route-chain-dot" aria-hidden="true"></span>'+
    '<span>'+esc(route)+'</span><span class="route-chain-description">'+esc(label)+'</span></li>';
  }).join('')+(routeLegs.at(-1)?.leg.arr!==f.arr?'<li class="scheduled"><span class="route-chain-dot" aria-hidden="true"></span><span>'+esc(f.arr)+'</span><span class="route-chain-description">'+tr('Конечный пункт')+'</span></li>':'')+'</ol>'+
  '<small>'+esc(waiting?tr('Самолёт в аэропорту')+' '+legs[current].arr+' · '+tr('Ожидает продолжения'):tr(legStatus(legs[current]))+' · '+legs[current].dep+' → '+legs[current].arr)+'</small></div>';
}
function routeLocalTime(code,stamp,date,arriving) {
 const local=airportLocalStamp(code,stamp);
 if(!local)return '—';
 const wall=Date.parse(local+':00Z'),offset=Math.round((wall-stamp)/minute),absolute=Math.abs(offset);
 const gmt='GMT'+(offset<0?'−':'+')+Math.floor(absolute/60)+(absolute%60?':'+String(absolute%60).padStart(2,'0'):'');
 const zone='<span>'+gmt+'</span>',time=formatTime(wall,date);
 const separator=' <span aria-hidden="true">·</span> ';
 return arriving?time+separator+zone:zone+separator+time;
}
function routeAirportName(code){
 const name=airportName(code)||'—';
 const parts=appLanguage()==='ru'&&/^(.+?)\s+(имени\s+.+)$/iu.exec(name);
 return `<small class="route-airport-name" title="${esc(name)}">${parts?esc(parts[1])+'<br><span>'+esc(parts[2])+'</span>':esc(name)}</small>`;
}
function homeRoute(f,leg=displayRouteLeg(f)){
 const legs=physicalLegs(f),index=currentLegIndex(f,legs);
 const stops=legs.filter(item=>isDiversion(item)&&alternate(item)).map(item=>item.arr);
 const count=stops.length+1;
 const last=flightTimes(leg),root=flightTimes(f);
 const stored=storedFlightLegs(f)[index];
 const finalLeg=!isDiversion(leg)&&(!index||!stored?.arr||stored.arr===f.arr)&&leg.arr===f.arr&&
  !preflightStatuses.includes(leg.status)&&leg.status!=='Отменен';
 const actual=finalLeg?last.actualArrival:NaN;
 const expected=finalLeg?last.estimatedArrival:NaN;
 const estimated=!Number.isFinite(actual)&&Number.isFinite(expected);
 return {legs,index,stops,count,endpoints:[
  {code:f.dep,label:'Вылет',planned:root.scheduledDeparture,actual:preflightStatuses.includes(f.status)?NaN:root.actualDeparture},
  {code:f.arr,label:'Прилет',planned:root.scheduledArrival,actual:estimated?expected:actual,estimated,arriving:true}
 ]};
}
function homeRouteProgress(f,now=Date.now(),route=homeRoute(f)){
 const leg=route.legs[route.index];
 const completed=legFlown(leg)?1:segmentProgress(leg,now)/100;
 return Math.min(100,(route.index+completed)*100/route.count);
}
function flightRouteSummary(f,overview=false) {
 const leg=displayRouteLeg(f),times=flightTimes(leg),historical=flown(f)||f.status==='Отменен';
 const estimated=!Number.isFinite(times.actualArrival)&&Number.isFinite(times.estimatedArrival);
 const route=overview?homeRoute(f,leg):null;
 const date=overview?f.date:leg.date;
 const endpoints=route?.endpoints??[
  {code:leg.dep,label:'Вылет',planned:times.scheduledDeparture,actual:preflightStatuses.includes(leg.status)?NaN:times.actualDeparture},
  {code:leg.arr,label:'Прилет',planned:times.scheduledArrival,actual:estimated?times.estimatedArrival:times.actualArrival,estimated,arriving:true}
 ];
 const endpoint=({code,label,planned,actual,estimated,arriving})=>{
  const stamp=Number.isFinite(actual)?actual:planned, iata=airportIata(code);
  const timeType=estimated?'Расчётное':Number.isFinite(actual)?'Факт':Number.isFinite(planned)?'План':'';
  const codes=iata?(arriving?`<small>${esc(iata)} /</small> <b>${esc(code)}</b>`:`<b>${esc(code)}</b> <small>/ ${esc(iata)}</small>`):`<b>${esc(code||'—')}</b>`;
  return `<div class="route-summary-endpoint${arriving?' route-arrival':''}">
   <small>${tr(label)} · UTC${timeType?' · '+tr(timeType):''}</small>
   ${flightTimeStack(planned,actual,date,false,estimated,false)}
   <small class="route-local" aria-label="${tr('Местное время')}" title="${tr('Местное время')}">${routeLocalTime(code,stamp,date,arriving)}</small>
   <span class="route-city">${esc(airportCity(code)||'—')}</span><span class="code">${codes}</span>
   ${routeAirportName(code)}</div>`;
 };
 const progress=route?homeRouteProgress(f,Date.now(),route):routeProgress(f);
 const stops=route?.stops??[];
 const markers=stops.map((code,index)=>{
  const fraction=(index+1)/route.count,city=airportCity(code)||code;
  return `<span class="route-stop" style="--stop:${fraction*100}%;--slot:${100/route.count}%" data-airport="${esc(code)}" title="${esc(city)}"><span>${esc(city)}</span></span>`;
 }).join('');
 const rail=`<div class="route-rail${stops.length?' route-rail-stops':''}">
  <span id="dashboardAirborne" class="route-duration">${routeDisplayDuration(f)}</span>
  <div id="flightTrack" class="flight-track" role="progressbar" aria-label="${tr('Прогресс рейса')}" aria-valuenow="${progress}" aria-valuetext="${esc(routeProgressLabel(f,progress))}" data-flight-id="${esc(f.id)}"${overview?' data-route-overview':''} style="--progress:${progress}%">
   <span class="flight-track-fill"></span><span class="flight-marker" aria-hidden="true">${planeIcon}</span>
  </div>${stops.length?`<div class="route-stops">${markers}</div>`:''}</div>`;
 const weather=endpoints.map(({code,label,planned,estimated,actual})=>
  `<section class="route-weather-area" aria-label="${tr(label)} · ${esc(code||'—')}">
   <div class="route-weather-heading"><h3>${tr(label)} <b>${esc(code||'—')}</b>${overview&&code?` <small class="route-weather-current" title="${tr('Текущая погода, не на дату рейса')}">${tr('Текущая погода')}</small>`:''}</h3>${code?`<button type="button" class="weather-report-button" data-action="flight-weather" aria-label="${tr('Подробная информация')} · ${esc(code)}">${tr('Подробнее')}</button>`:''}</div>
   ${weatherPanel(code,{route:true,placeholder:true,at:historical?null:estimated?actual:planned,historical})}</section>`).join('');
 return '<div class="flight-route-summary">'+endpoint(endpoints[0])+rail+endpoint(endpoints[1])+'</div>'+

  `<div class="route-weather-grid" aria-label="${tr('Погода')}">${weather}</div>`;
}
function routeDisplayDuration(f,now=Date.now()) {
 return duration(flightAirborneMinutes(f,now)??NaN);
}

function hubLevel(a) {
 const level=Number(a?.hubLevel);
 return level===1||level===2?level:0;
}
function hubLabel(a) {
 const level=hubLevel(a);
 return level?tr(level===1?'Хаб первого уровня':'Хаб второго уровня'):'';
}
function compareAirports(left,right) {
 const a=typeof left==='string'?airport(left)||{icao:left}:left;
 const b=typeof right==='string'?airport(right)||{icao:right}:right;
 return (hubLevel(a)||3)-(hubLevel(b)||3)||a.icao.localeCompare(b.icao,'en');
}
function orderedAirports(rows=data.airports) { return [...rows].sort(compareAirports); }
function hubBadge(a) {
 const level=hubLevel(a);
 return level?'<span class="hub-badge hub-'+level+'" title="'+hubLabel(a)+'">'+tr('Хаб')+' '+level+'</span>':'';
}

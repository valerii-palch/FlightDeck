const planeIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M22 12c0-1.1-.9-2-2-2h-4.7L9 2H7l3.5 8H6L3 7H1l1.5 5L1 17h2l3-3h4.5L7 22h2l6.3-8H20c1.1 0 2-.9 2-2Z"/></svg>';
const statusColors = {
 'Выполнен':'complete', 'Отменен':'cancelled', 'Уход на запасной':'diverted', 'Задержан':'late',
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
  Number.isFinite(actualDeparture)&&duration>=0?actualDeparture+duration:NaN;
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
 const before=cloneEditing(f);
 if(!setFlightStatus(f,status)){
  notice(tr("Прилет должен быть после вылета."));
  return;
 }
 rememberCompletion(f,before);save();
 render();
}
const stampLabel = (value,date) => Number.isFinite(value)?formatTime(value,date)+' UTC':'—';
function destinationArrival(f,times=flightTimes(f)) {
 if(f.status==='Отменен'||preflightStatuses.includes(f.status)) return NaN;
 if(!isDiversion(f)) return times.actualArrival;
 const next=continuationLeg(f);
 return next&&next.status!=='Отменен'?flightTimes(next).actualArrival:NaN;
}
function arrivalDelay(f) {
 const times=flightTimes(f);
 return Math.round((destinationArrival(f,times)-times.scheduledArrival)/minute);
}
function delayBadge(f) {
 const difference=arrivalDelay(f);
 if(!difference) return '';
 const minutes=Math.abs(difference);
 if(appLanguage()==='en'){
  const unit=minutes===1?'minute':'minutes';
  return '<span class="badge '+(difference>0?'late':'good')+'">'+minutes+' '+unit+(difference>0?' late':' early')+'</span>';
 }
 const unit={one:'минуту',few:'минуты',many:'минут'}[new Intl.PluralRules('ru').select(minutes)]||'минут';
 return '<span class="badge '+(difference>0?'late':'good')+'">'+(difference>0?'Задержка на ':'Раньше на ')+minutes+' '+unit+'</span>';
}
function journalStatus(f) {
 if (f.status==='Отменен'||preflightStatuses.includes(f.status)) return f.status;
 if (isDiversion(f)) {
  const next=continuationLeg(f);
  return next&&legFlown(next)?'Выполнен':f.status;
 }
 return f.ata ? 'Выполнен' : f.status;
}
const statusBadge = f => '<span class="badge '+(statusColors[journalStatus(f)]||'scheduled')+'">'+esc(tr(journalStatus(f)))+'</span>';
const flightNumber = f => esc(f.number?formatFlightNumber(f.number):tr("Без номера"));
function flightTable(rows) {
 return `<div class="table-wrap"><table class="journal-table flight-summary-table"><thead><tr><th>${tr("Дата UTC")}</th><th>${tr("Рейс")}</th><th>${tr("Борт")}</th><th>${tr("Маршрут")}</th><th>${tr("Статус")}</th><th></th></tr></thead><tbody>`+
 rows.map(f=>'<tr class="'+(arrivalDelay(f)>0?'arrival-late':statusColors[journalStatus(f)]||'')+'"><td>'+displayDate(f.date)+'</td><td>' +flightNumber(f)+'</td><td class="board-aircraft"><span class="aircraft-model">'+esc(aircraftModel(aircraftFor(f.tail)))+'</span><small>'+esc(f.tail)+'</small></td><td><div class="codes">'+codeLabel(f.dep)+' <span>→</span> '+codeLabel(f.arr)+'</div></td><td><div class="flight-badges">'+statusBadge(f)+delayBadge(f)+'</div></td><td><button data-flight="'+esc(f.id)+`">${tr("Открыть")}</button></td></tr>`).join('')+'</tbody></table></div>';
}
const flown = f => isDiversion(f) ? !!continuationLeg(f)&&legFlown(continuationLeg(f)) : legFlown(f);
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
 const next=nextStatus[f.status];
 return next&&workingFlight(summaryFlights())?.id===f.id
  ? '<div class="flight-action-group status-action"><small>'+tr('Статус рейса')+'</small><button class="flight-next" data-next-flight="'+esc(f.id)+'">'+tr('Сменить статус')+' → '+tr(next)+'</button><small>'+flightStatusHint(f,next)+'</small></div>' : '';
}
function advanceFlight(id) {
 const f=workingFlight(summaryFlights());
 const next=f&&nextStatus[f.status];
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
 if(!f||pendingStage(f)?.[0]!==key)return;
 recordFlightStage(f,key,new Date().toISOString());
 save();
 render();
 const target=document.querySelector('.preparation-next')||byId('preparationTitle');
 target?.focus({preventScroll:true});
}
const aircraftImage = a => '<div class="aircraft-art '+a.short.toLowerCase()+'" role="img" aria-label="'+tr('Иллюстрация')+' '+a.type+` ${tr("в ливрее Аэрофлота")}"></div>`;
const metric = (label,value) => '<div class="metric"><small>'+label+'</small><strong>'+value+'</strong></div>';
function flightTimeStack(planned,actual,date,utc=false,estimated=false) {
 const label=value=>utc?stampLabel(value,date):Number.isFinite(value)?formatTime(value,date):'—';
 const changed=Number.isFinite(planned)&&Number.isFinite(actual)&&(estimated||planned!==actual);
 return '<span class="flight-time-stack">'+(changed?'<del>'+label(planned)+'</del>':'')+
  '<strong class="time '+(Number.isFinite(actual)?actual>planned?'late':'good':'')+'">'+label(Number.isFinite(actual)?actual:planned)+'</strong>'+(estimated?'<small>'+tr('Расчётное')+'</small>':'')+'</span>';
}
function dashboardFlightEndpoint(code,label,planned,actual,date) {
 const city=airportCity(code), name=airportName(code);
 return '<div class="dashboard-flight-endpoint"><small>'+tr(label)+' UTC</small>'+
  flightTimeStack(planned,actual,date)+(city&&city!==code?'<span class="dashboard-city">'+esc(city)+'</span>':'')+codeLabel(code)+
  (name&&name!==city&&name!==code?'<small class="dashboard-airport-name">'+esc(name)+'</small>':'')+weatherPanel(code)+'</div>';
}
function dashboardFlightFacts(f,times) {
 const recorded=physicalLegs(f).filter(leg=>legFlown(leg)&&(Number.isFinite(leg.actualMinutes)||
  (leg.atd&&leg.ata)));
 const plannedMinutes=Math.round((times.scheduledArrival-times.scheduledDeparture)/minute);
 const minutes=recorded.length?recorded.reduce((total,leg)=>total+loggedMinutes(leg),0):plannedMinutes;
 const item=(icon,label,value)=>'<div>'+navIcon(icon)+'<div><dt>'+tr(label)+'</dt><dd>'+value+'</dd></div></div>';
 return '<dl class="dashboard-flight-details">'+item('clock',recorded.length?'Время полета':'Время полета по плану',duration(minutes))+
  item('pilot','Пассажиры',esc(f.pax??'—'))+item('fleet','Самолёт',esc(aircraftModel(aircraftFor(f.tail)))+'<small>'+esc(f.tail)+'</small>')+item('journal','Тип рейса',esc(tr(flightType(f))))+'</dl>';
}
function home() {
 const rows=summaryFlights();
 const cutoff=new Date(Date.now()-29*day).toISOString().slice(0,10);
 const recent=rows.filter(f=>f.date>=cutoff&&f.date<=dateUTC());
 const stats=flightStats(recent);
 const countsByTail=new Map();
 for(const f of rows)if(flown(f))countsByTail.set(f.tail,(countsByTail.get(f.tail)||0)+1);
 const {flight:latest,upcoming}=dashboardFlight(rows);
 const progress=latest?Math.round(routeProgress(latest)):0;
 const name=preferences().profileName.trim().split(/\s+/)[0];
 const leg=latest?displayRouteLeg(latest):null;
 const times=leg?flightTimes(leg):null;
 return `<header class="dashboard-heading section-heading"><div><h1>${tr("Главная")}</h1>`+(name?`<p class="muted">${tr("Привет,")} ${esc(name)}!</p>`:'')+'</div></header>'+
 '<div class="dashboard-grid"><section class="panel dashboard-card dashboard-latest"><header class="dashboard-card-heading"><h2>'+
 (upcoming?tr("Ближайший рейс"):latest&&!flown(latest)?tr("Рейс в работе"):tr("Недавний рейс"))+'</h2>'+
 (latest?'<time class="muted" datetime="'+esc(latest.date)+'">'+displayDate(latest.date)+'</time>':'')+'</header>'+
 (latest?'<div class="dashboard-flight-heading"><p class="dashboard-number">'+'<span>'+flightNumber(latest)+'</span></p><div class="flight-badges">'+statusBadge(latest)+delayBadge(latest)+'</div></div>'+
 flightRouteSummary(latest)+
 '<div class="dashboard-flight-meter"><div class="dashboard-progress-track" id="dashboardFlightProgress" role="progressbar" aria-label="'+tr('Прогресс рейса')+'" aria-valuenow="'+progress+'" aria-valuetext="'+esc(routeProgressLabel(latest,progress))+'" data-flight-id="'+esc(latest.id)+'" style="--progress:'+progress+'%">'+
 '<span class="dashboard-progress-fill"></span><span class="dashboard-progress-plane" aria-hidden="true">'+planeIcon+'</span></div></div>'+
 dashboardFlightFacts(latest,times)+'<footer class="dashboard-flight-actions"><button class="flight-open" data-flight="'+esc(latest.id)+'">'+`${tr("Открыть данные рейса")}</button>`+nextFlightButton(latest)+'</footer>':`<p class="muted">${tr("Нет запланированных или выполненных рейсов")}</p>`)+
 '</section>'+
 `<section class="panel dashboard-card dashboard-activity" data-tone="journal"><header class="widget-heading"><h2><span class="nav-glyph">${navIcon('journal')}</span>${tr("Активность")}</h2><button data-page="journal">${tr("Журнал полетов")}</button></header><p class="muted">${tr("Последние 30 дней")}</p>`+dashboardActivity(recent)+
 '<p>'+stats.count+` ${tr("выполнено ·")} `+duration(stats.minutes)+'</p></section>'+
 `<section class="panel dashboard-card dashboard-fleet" data-tone="fleet"><header class="widget-heading"><h2><span class="nav-glyph">${navIcon('fleet')}</span>${tr("Флот")}</h2><button data-page="fleet">${tr("Открыть флот")}</button></header>`+fleet.map(a=>{
  const count=countsByTail.get(a.tail)||0;
  return '<div class="dashboard-aircraft"><div><span>'+aircraftModel(a)+'</span><small>'+a.tail+'</small></div><strong>'+count+'</strong></div>';
 }).join('')+'</section>'+
 `<section class="panel dashboard-card dashboard-airports" data-tone="airports"><header class="widget-heading"><h2><span class="nav-glyph">${navIcon('airports')}</span>${tr("Аэропорты")}</h2><button data-page="airports">${tr("Каталог аэропортов")}</button></header><p class="dashboard-number">`+data.airports.filter(a=>a.scenery).length+' <small>/ '+data.airports.length+'</small></p>'+
 `<p class="muted">${tr("Установлено сценариев")}</p></section></div>`;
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
 '<div class="grid two"><section class="panel"><h2>'+a.type+'</h2><p class="muted">'+tr(a.name)+' · '+a.tail+'</p>'+
 (aircraftDisplayName(a)?'<p class="airframe-name">'+tr('Название самолёта')+' · '+esc(aircraftDisplayName(a))+'</p>':'')+aircraftImage(a)+`<div class="strip row"><span>${tr("Выполнено перелетов")}</span><strong>`+stats.count+`</strong></div><div class="strip row"><span>${tr("Налет по журналу")}</span><strong>`+duration(stats.minutes)+'</strong></div></section>'+
 `<section class="panel"><h2>${tr("Пассажирский салон")}</h2><div class="strip row"><span>${tr("Всего мест")}</span><strong>`+capacity(a)+'</strong></div>'+
 a.seats.map((n,i)=>'<div class="strip row"><span>'+[tr("Эконом"),tr("Комфорт"),tr("Бизнес")][i]+'</span><strong>'+(n||'—')+'</strong></div>').join('')+
 (a.short==='B777'?`<p class="facts muted">${tr("Стоянки по списку Airbus A350")}</p>`:'')+'</section></div>'+
 aircraftSpecificationRows(a)+`<section class="panel facts"><h2>${tr("Схема салона")}</h2>`+fleetCabinDiagram(a)+'</section>'+
 `<section class="panel facts"><h2>${tr("Рейсы борта")}</h2>`+(rows.length?flightTable(rows):`<p class="muted">${tr("Рейсов пока нет.")}</p>`)+'</section>';
}
function pilot() {
 const rows=summaryFlights();
 const stats = flightStats(rows);
 const completed = rows.filter(flown);
 const cutoff = days => new Date(Date.now()-days*day).toISOString().slice(0,10);
 const recent = days => flightStats(rows.filter(f=>f.date>=cutoff(days)&&f.date<=dateUTC()));
 const landings = rows.reduce((total,f)=>total+
  (isDiversion(f)?Number(alternateLanded(f))+Number(flown(f)):Number(legFlown(f))),0);
 const routes = completed.filter(f=>airport(f.dep)&&airport(f.arr));
 const domestic = routes.filter(f=>isDomestic(airport(f.dep))&&isDomestic(airport(f.arr))).length;
 const international = routes.filter(f=>airport(f.dep).country!==airport(f.arr).country).length;
 const name=preferences().profileName;
 return `<section class="panel pilot-identity">${profileAvatar()}<div class="pilot-name"><div class="eyebrow">${tr("Летная книжка · симулятор")}</div><h2>${esc(name||tr('Летная книжка'))}</h2></div><div class="pilot-profile-actions"><button data-action="profile-name">${tr(name?'Изменить имя':'Указать имя')}</button><button type="button" id="cloudLogout"${cloudBusy?' disabled':''}>${tr('Выйти')}</button></div></section>`+pilotRankPanel(stats.minutes)+
 '<div class="profile-metrics facts">'+metric(tr("Общее время"),duration(stats.minutes))+metric(tr("Выполнено перелетов"),stats.count)+metric(tr("Посадки"),landings)+metric(tr("Страны"),travelAchievements(rows).countries.size)+'</div>'+
 `<div class="grid two facts"><section class="panel"><h2>${tr("Налет по типам")}</h2>`+
 fleet.map(a=>{const part=flightStats(rows.filter(f=>f.tail===a.tail));return '<div class="strip row"><span>'+a.type+'</span><strong>'+duration(part.minutes)+' · '+part.count+` ${tr("перел.")}</strong></div>`;}).join('')+'</section>'+
 `<section class="panel"><h2>${tr("Активность")}</h2>`+[30,90].map(days=>{const part=recent(days);return `<div class="strip row"><span>${tr("За")} `+days+` ${tr("дней UTC")}</span><strong>`+duration(part.minutes)+' · '+part.count+` ${tr("перел.")}</strong></div>`;}).join('')+
 `<div class="strip row"><span>${tr("Внутренние перелеты")}</span><strong>`+domestic+'</strong></div>'+
 `<div class="strip row"><span>${tr("Международные перелеты")}</span><strong>`+international+'</strong></div>'+
 `<p class="facts muted">${tr("При отсутствии записанного времени используется интервал между фактическим вылетом и прилетом.")}</p></section></div>`+routeMap()+achievementPanel()+cloudProfilePanel();
}

function displayRouteLeg(f) {
 const next=continuationLeg(f);
 if(next&&alternateLanded(f)&&next.status!=='Отменен')return next;
 return isDiversion(f)?{...f,arr:alternate(f)||f.arr}:f;
}
function flightRouteSummary(f) {
 const leg=displayRouteLeg(f), times=flightTimes(leg);
 const estimated=!Number.isFinite(times.actualArrival)&&Number.isFinite(times.estimatedArrival);
 const endpoint=(code,label,planned,actual,estimate=false)=>{
  const stamp=Number.isFinite(actual)?actual:planned;
  const local=airportLocalStamp(code,stamp);
  return '<div class="route-summary-endpoint"><small>'+tr(label)+' · UTC</small>'+
   flightTimeStack(planned,actual,leg.date,false,estimate)+
   '<small class="route-local">'+(local?tr('Местное время')+' · '+formatTime(Date.parse(local+':00Z'),leg.date):'&nbsp;')+'</small>'+
   '<span class="route-city">'+esc(airportCity(code))+'</span>'+codeLabel(code)+
   weatherPanel(code,{at:label==='Прилет'&&Number.isFinite(times.estimatedArrival)?times.estimatedArrival:planned,historical:flown(f)||f.status==='Отменен',home:page==='home'})+'<small>'+esc(airportName(code))+'</small></div>';
 };
 return '<div class="flight-route-summary">'+
  endpoint(leg.dep,'Вылет',times.scheduledDeparture,preflightStatuses.includes(leg.status)?NaN:times.actualDeparture)+
  endpoint(leg.arr,'Прилет',isDiversion(leg)?NaN:times.scheduledArrival,
   estimated?times.estimatedArrival:times.actualArrival,estimated)+'</div>'+
  (isDiversion(f)?'<p class="route-stop-label">'+tr('Уход на запасной')+' · '+esc(alternate(f))+
   (leg!==f&&leg.dep===alternate(f)?' → '+esc(f.arr):'')+'</p>':'');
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

const flightTypes = ['Регулярный','Чартерный','Перегоночный'];
const flightType = f => flightTypes.includes(f.type) ? f.type : 'Не указан';
const alternate = f => f.diversionAirport || f.note?.match(/Запасной аэропорт\s+([A-Z]{4})/i)?.[1]?.toUpperCase() || '';
const isDiversion = f => f.status==='Уход на запасной';
const priorDiversions = f => Array.isArray(f.divertedLegs) ? f.divertedLegs : [];
function onwardLeg(root,record,departure,date=root.date){
 return {...record,date:record.date||date,dep:record.dep||departure,arr:isDiversion(record)?alternate(record)||root.arr:root.arr,
  type:record.type||root.type,pax:record.pax??record.originalPax,number:root.number,tail:root.tail,id:root.id,demo:root.demo};
}
const continuationLeg = f => isDiversion(f)&&f.continuation
 ? onwardLeg(f,f.continuation,alternate(priorDiversions(f).at(-1)||f)) : null;
const legFlown = leg => leg.status!=='Отменен' && !preflightStatuses.includes(leg.status) && (!!leg.ata || leg.status==='Выполнен' || (isDiversion(leg)&&Number.isFinite(leg.actualMinutes)));
function alternateLanded(f) {
 return isDiversion(f)&&!!alternate(f)&&confirmedLegLanding(f,storedFlightLegs(f)[1]);
}
function confirmedLegLanding(leg,next){
 return legFlown(leg)||isDiversion(leg)&&!!alternate(leg)&&!!next&&next.status!=='Отменен'&&
  !preflightStatuses.includes(next.status)&&(!!next.atd||next.status==='Вылетел'||legFlown(next));
}
function physicalLegs(f) {
 if(!isDiversion(f))return [f];
 const legs=[{...f,arr:alternate(f)||f.arr}];
 for(const record of [...priorDiversions(f),...(f.continuation?[f.continuation]:[])]){
  const previous=legs.findLast(leg=>leg.status!=='Отменен')||legs[0];
  legs.push(onwardLeg(f,record,previous.arr,previous.date));
 }
 return legs;
}
function storedFlightLegs(root){
 return [root,...priorDiversions(root),...(root.continuation?[root.continuation]:[])];
}
function currentLegIndex(root,legs=physicalLegs(root)){
 const last=legs.length-1;
 if(last&&!alternateLanded(root))return 0;
 return Math.max(0,legs.findLastIndex(leg=>leg.status!=='Отменен'));
}
function awaitingContinuation(root){
 const legs=physicalLegs(root),leg=legs[currentLegIndex(root,legs)];
 return isDiversion(leg)&&!!alternate(leg)&&confirmedLegLanding(leg,legs[currentLegIndex(root,legs)+1]);
}
function legStatus(leg){
 if(isDiversion(leg)||leg.status==='Отменен'||preflightStatuses.includes(leg.status))return leg.status;
 return legFlown(leg)?'Выполнен':leg.status;
}
function linkedContinuationIds(rows){
 return new Set(rows.flatMap(f=>[...priorDiversions(f),f.continuation].map(leg=>leg?.originalId).filter(Boolean)));
}
function journalLandings(rows){
 const linked=linkedContinuationIds(rows),seen=new Set(),landings=[];
 for(const f of rows){
  if(f.demo||linked.has(f.id)||seen.has(f.id))continue;
  if(f.id)seen.add(f.id);
  const legs=physicalLegs(f);
  for(const [index,leg] of legs.entries()){
   if(leg.arr&&confirmedLegLanding(leg,legs[index+1]))landings.push({airport:leg.arr,tail:f.tail,stamp:flightTimes(leg).actualArrival});
  }
 }
 return landings;
}

function lastLandingLabel(rows){
 const last=journalLandings(rows).reduce((latest,item)=>Number.isFinite(item.stamp)&&
  (!latest||item.stamp>latest.stamp)?item:latest,null);
 if(!last)return '';
 const code=last.airport, info=airport(code)||data.airportHistory?.[code];
 if(!info)return code;
 const city=appLanguage()==='en'?info.cityEn||info.cityRu:info.cityRu||info.cityEn;
 const name=(appLanguage()==='en'?info.nameEn||info.nameRu:info.nameRu||info.nameEn)||info.name;
 return [...new Set([city,name].filter(Boolean))].join(' | ')||code;
}

// Derived monitoring values only: never write elapsed time or totals back to a journal.
function flightAirborneMinutes(f,now=Date.now()) {
 const legs=physicalLegs(f).filter(leg=>leg.status!=='Отменен');
 const beforeFlight=preflightStatuses.includes(f.status);
 if(beforeFlight){
  const t=flightTimes(f),minutes=(t.scheduledArrival-t.scheduledDeparture)/minute;
  return Number.isFinite(minutes)&&minutes>=0?Math.round(minutes):null;
 }
 if(f.status==='Отменен')return null;
 let total=0,known=false;
 for(const [index,leg] of legs.entries()){
  const t=flightTimes(leg);
  if(legFlown(leg)||(index===0&&isDiversion(f)&&alternateLanded(f))){
   const actual=actualFlightMinutes(leg,t);
   // Legacy actualMinutes is recorded actual duration, never a schedule substitute.
   const value=actual??(Number.isFinite(leg.actualMinutes)&&leg.actualMinutes>=0?leg.actualMinutes:null);
   if(value===null)return null;
   total+=value;known=true;
  }else if(['Вылетел','Уход на запасной'].includes(leg.status)){
   if(!Number.isFinite(t.actualDeparture)||!Number.isFinite(now)||now<t.actualDeparture)return null;
   total+=Math.floor((now-t.actualDeparture)/minute);known=true;
  }
 }
 return known?total:null;
}
function recordedPassengerCount(f){
 const number=value=>value!==null&&value!==undefined&&value!==''&&Number.isInteger(Number(value))&&Number(value)>=0?Number(value):null;
 return number(f.actualPax)??number(f.pax);
}
function transportedPassengers(rows){
 const continuations=linkedContinuationIds(rows),seen=new Set();
 let total=0;
 for(const f of rows){
  if(f.demo||!f.id||seen.has(f.id)||continuations.has(f.id))continue;
  seen.add(f.id);
  // An inbound alternate landing is not completion of the original flight.
  if((isDiversion(f)?continuationLeg(f)?.status:f.status)!=='Выполнен')continue;
  for(const leg of physicalLegs(f)){
   if(leg.type==='Перегоночный')continue;
   const count=recordedPassengerCount(leg);
   if(count!==null){total+=count;break;}
  }
 }
 return total;
}

function appendContinuation(root,values){
 if(!awaitingContinuation(root))return false;
 const previous=physicalLegs(root)[currentLegIndex(root)];
 if(values.dep!==previous.arr||values.arr!==root.arr)return false;
 if(root.continuation)root.divertedLegs=[...priorDiversions(root),root.continuation];
 root.continuation={...values,status:'Запланирован',stages:{}};
 if(values.type==='Перегоночный')root.continuation.pax=0;
 return true;
}

function migrateDiversion(state) {
 // The source workbook records the documented SU 1485 continuation as row 3-62.
 const first=state.flights.find(f=>f.id==='3-60');
 const next=state.flights.find(f=>f.id==='3-62');
 if (!first || !next || first.continuation || !isDiversion(first) || first.number!=='SU 1485' ||
     (next.number && next.number!==first.number) || next.tail!==first.tail ||
     next.dep!==alternate(first) || next.arr!==first.arr || next.date!==first.date) return state;
 const {id,tail,dep,arr,number,pax,...continuation}=next;
 first.continuation={...continuation,originalId:id,originalPax:pax};
 state.flights=state.flights.filter(f=>f!==next);
 return state;
}

function segmentAirport(code){
 return '<div><strong>'+esc(airportCity(code)||code||'—')+'</strong><small>'+codeLabel(code)+'</small></div>';
}
function segmentTime(title,code,planCode,date,planned,actual,estimate,arriving){
 const stamp=(label,time,airport)=>'<div><dt>'+label+'</dt><dd>'+stampLabel(time,date)+
  (Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)!==date?'<small>'+displayDate(new Date(time).toISOString().slice(0,10))+'</small>':'')+
  (Number.isFinite(time)?'<small>'+routeLocalTime(airport,time,date,arriving)+'</small>':'')+'</dd></div>';
 return '<section class="segment-time"><h4>'+tr(title)+'</h4><dl>'+
  stamp(tr('План'),planned,planCode)+stamp(tr('Факт'),actual,code)+
  (Number.isFinite(estimate)?stamp('ETA',estimate,code):'')+'</dl></section>';
}
function continuationPanel(f) {
 if (!isDiversion(f)) return '';
 const legs=physicalLegs(f),current=currentLegIndex(f,legs),waiting=awaitingContinuation(f);
 const rows=legs.map((leg,index)=>{
  const t=flightTimes(leg),active=current===index&&!flown(f)&&!waiting;
  const diverted=isDiversion(leg)&&leg.arr!==f.arr,estimate=active&&!legFlown(leg)?t.estimatedArrival:NaN;
  const number=tr('Участок')+' '+(index+1),route=leg.dep+' → '+leg.arr;
  const metric=(label,value)=>'<div><dt>'+tr(label)+'</dt><dd>'+esc(value??'—')+'</dd></div>';
  const mass=(label,value)=>value!=null&&value!==''&&Number.isFinite(Number(value))?metric(label,value+' '+tr('кг')):'';
  const pax=recordedPassengerCount(leg),knownAirborne=actualFlightMinutes(leg)??leg.actualMinutes;
  return '<li class="segment-history-row'+(active?' is-current':'')+'"'+(active?' aria-current="step"':'')+'>'+
   '<header><small>'+number+' · '+displayDate(leg.date)+(active?' · '+tr('Текущий участок'):'')+'</small>'+
   '<div class="flight-badges">'+(diverted&&confirmedLegLanding(leg,legs[index+1])?badgeForStatus('Выполнен'):'')+
   badgeForStatus(legStatus(leg))+(diverted?'':arrivalDifferenceBadge(legArrivalDelay(leg)))+'</div></header>'+
   '<div class="segment-route">'+segmentAirport(leg.dep)+'<span aria-hidden="true">→</span>'+
   segmentAirport(leg.arr)+'</div>'+
   (diverted?'<p class="segment-planned muted">'+tr('Назначение по плану')+' · '+esc(airportCity(f.arr)||f.arr)+' · '+codeLabel(f.arr)+'</p>':'')+
   '<div class="segment-times">'+segmentTime('Вылет',leg.dep,leg.dep,leg.date,t.scheduledDeparture,t.actualDeparture,NaN,false)+
   segmentTime('Прилет',leg.arr,diverted?f.arr:leg.arr,leg.date,t.scheduledArrival,t.actualArrival,estimate,true)+'</div>'+
   '<div class="controls segment-actions"><button type="button" data-action="edit-leg" data-leg-index="'+index+
   '" aria-label="'+esc(tr('Внести время')+' · '+number+' · '+route)+'">'+tr('Внести время')+'</button>'+
   '<button type="button" data-action="edit-leg-details" data-leg-index="'+index+'">'+tr('Редактировать участок')+'</button></div>'+
   '<dl class="segment-metrics">'+metric('Тип рейса',tr(flightType(leg)))+
   metric('Пассажиры',leg.type==='Перегоночный'&&pax===0?tr('Без пассажиров'):pax)+
   metric('Налёт',duration(legFlown(leg)?knownAirborne:null))+metric('Стоянка вылета',leg.depStand||null)+metric('Стоянка прилета',leg.arrStand||null)+
   mass('Загрузка багажа',leg.baggageKg)+mass('Коммерческий груз',leg.cargoKg)+
   mass('Топливо на вылете',leg.takeoffFuelKg??leg.fuelKg)+mass('Топливо на посадке',leg.landingFuelKg)+'</dl></li>';
 }).join('');
 const landings=journalLandings([f]),pax=flown(f)?transportedPassengers([f]):null;
 return '<section id="continuationPanel" class="panel facts" tabindex="-1"><h2>'+tr('Участки рейса')+'</h2>'+
  '<ol class="segment-history">'+rows+'</ol>'+
  (waiting?'<p class="segment-waiting">'+tr('Ожидает продолжения')+' · '+codeLabel(legs[current].arr)+'</p><button class="primary" data-action="continuation">'+tr('Следующий сегмент')+'</button>':'')+
  '<section class="segment-total"><h3>'+tr('Итог по рейсу')+'</h3><dl class="segment-metrics"><div><dt>'+tr('Посадки')+'</dt><dd>'+landings.length+
  '</dd></div><div><dt>'+tr('Налёт')+'</dt><dd>'+duration(landings.length?flightStats([f]).minutes:null)+'</dd></div><div><dt>'+
  tr('Пассажиры')+'</dt><dd>'+(pax??'—')+'</dd></div></dl></section></section>';
}
function wholeFlightHeading(f){
 return '<section class="panel whole-flight"><header><div><small>'+displayDate(f.date)+' · '+esc(aircraftModel(aircraftFor(f.tail)))+
  ' · '+esc(f.tail)+'</small><h2 id="flightDetailTitle" tabindex="-1">'+flightNumber(f)+'</h2></div><div class="flight-badges">'+
  statusBadge(f)+arrivalDifferenceBadge(arrivalDelay(f))+'</div></header>'+
  '<p class="muted">'+tr('Исходный маршрут')+'</p><div class="segment-route">'+segmentAirport(f.dep)+'<span aria-hidden="true">→</span>'+
  segmentAirport(f.arr)+'</div>'+routeChain(f)+'</section>';
}
function editContinuation(f){
 if(!awaitingContinuation(f))return;
 const leg=displayRouteLeg(f),arrival=flightTimes(f).scheduledArrival;
 const stamp=Number.isFinite(arrival)?new Date(arrival).toISOString():'';
 const date=stamp.slice(0,10),time=stamp.slice(11,16);
 const number=(f.number||'').trim().match(/^([A-Z]+)\s*(.*)$/i);
 editFlight(null,false,{dep:leg.arr,arr:f.arr,tail:f.tail,airline:f.airline||'',flightCode:number?.[1]||'',
  number:number?.[2]||f.number||'',type:leg.type,date,staDate:date,std:time,sta:time,
  pax:leg.type==='Перегоночный'?0:recordedPassengerCount(leg)},null,f);
}
function diversionGroupTone(root) {
 const last=root.continuation;
 if(!last||preflightStatuses.includes(last.status)||(last.arr&&last.arr!==root.arr)||
    (last.diversionAirport&&last.diversionAirport!==root.arr))return 'neutral';
 const difference=arrivalDelay(root);
 return Number.isFinite(difference)?(difference>0?'late':'on-time'):'neutral';
}

function boardRow(root,f,date,index,groupSize=0) {
 const t=flightTimes(f),segment=groupSize>0;
 const city=code=>esc(airportCity(code));
 const original=isDiversion(f)&&f.arr!==root.arr?root.arr:'';
 const place=(code,label,previous='')=>'<td class="board-place"><span class="board-compact-label">'+label+'</span>'+
  '<strong class="board-city board-primary" title="'+city(code)+'">'+city(code)+'</strong><span class="board-route">'+codeLabel(code)+'</span>'+
  (previous?'<small class="board-original" title="'+city(previous)+'"><del>'+city(previous)+'</del></small>':'')+'</td>';
 const time=(planned,actual,estimated=false,neutral=false)=>{
  const changed=Number.isFinite(planned)&&Number.isFinite(actual)&&planned!==actual;
  const result=Number.isFinite(actual)?actual:planned;
  const utcDate=stamp=>Number.isFinite(stamp)?new Date(stamp).toISOString().slice(0,10):'';
  const resultDate=utcDate(result),planDate=utcDate(planned);
  const differentDates=changed&&planDate!==resultDate;
  const firstDate=differentDates?planDate:resultDate&&resultDate<date?resultDate:'';
  const dayLabel=day=>'<span class="board-clock-date">'+displayDate(day)+'</span>';
  const clock=(stamp,day,struck=false)=>Number.isFinite(stamp)?formatTime(stamp,day<date?day:date,struck):'—';
  return '<span class="board-time">'+(firstDate?dayLabel(firstDate):'')+
   (changed?'<span class="board-plan board-primary">'+clock(planned,planDate,true)+'</span>':'')+
   (differentDates?dayLabel(resultDate):'')+
   '<strong class="'+(changed?'':'board-primary ')+(neutral?'':actualTimeTone(planned,actual,estimated))+'">'+clock(result,resultDate)+'</strong>'+
   (estimated?'<small>'+tr('Расчётное')+'</small>':'')+'</span>';
 };
 const actualArrival=t.actualArrival;
 const estimated=!Number.isFinite(actualArrival)&&Number.isFinite(t.estimatedArrival);
 const arrival=`<td class="board-arrival"><span class="board-compact-label">${tr("Прилет UTC")}</span>`+
  time(t.scheduledArrival,estimated?t.estimatedArrival:actualArrival,estimated,isDiversion(f))+'</td>';
 const status=legStatus(f);
 const difference=segment?legArrivalDelay(f):arrivalDelay(root);
 const badges=isDiversion(f)
  ?(confirmedLegLanding(f,physicalLegs(root)[index+1])?badgeForStatus('Выполнен'):'')+badgeForStatus(status)
  :badgeForStatus(status)+arrivalDifferenceBadge(difference);
 const color=segment?(original?'board-diverted-leg':'board-leg'):difference>0?'arrival-late':statusColors[status]||'';
 const label=tr('Открыть рейс')+' · '+flightNumber(root);
 const arrow=!segment||index===groupSize-1?'<td'+(segment?' class="board-group-action" rowspan="'+groupSize+'"':'')+
  '><button data-flight="'+esc(root.id)+'"'+(segment?' data-show-continuation':'')+' aria-label="'+label+'">→</button></td>':'';
 return '<tr class="'+color+'"><td>'+time(t.scheduledDeparture,preflightStatuses.includes(f.status)?NaN:t.actualDeparture)+'</td>'+
  place(f.dep,tr('Отправление'))+place(f.arr,tr('Назначение'),original)+arrival+
 '<td><strong class="board-primary board-number" title="'+flightNumber(root)+'">'+flightNumber(root)+'</strong>'+
  '<small class="flight-kind">'+(segment?'<span>'+tr('Участок')+' '+(index+1)+'</span><span class="board-leg-type">'+esc(tr(flightType(f)))+'</span>':esc(tr(flightType(f))))+'</small></td>'+
  '<td class="board-aircraft"><span class="aircraft-model board-primary" title="'+esc(aircraftModel(aircraftFor(f.tail)))+'">'+esc(aircraftModel(aircraftFor(f.tail)))+'</span><small>'+esc(f.tail)+'</small></td>'+
  '<td><div class="flight-badges">'+badges+'</div></td>'+arrow+'</tr>';
}

function boardRows() {
 const needle=journalQuery.trim().toLocaleLowerCase('ru').replace(/\s+/g,'');
 const matching=summaryFlights().filter(f=>{
  const legs=physicalLegs(f),codes=[f.arr,...legs.flatMap(leg=>[leg.dep,leg.arr])];
  const terms=[f.number,f.tail,...codes.flatMap(c=>[c,airportIata(c),airportInfo(c)?.cityRu,airportInfo(c)?.cityEn])];
  return terms.join(' ').toLocaleLowerCase('ru').replace(/\s+/g,'').includes(needle) &&
   (journalFilter==='all'||f.tail===journalFilter) &&
   (typeFilter==='all'||legs.some(leg=>typeFilter===flightType(leg))) &&
   (statusFilter==='all'||statusFilter===journalStatus(f)||
    legs.some(leg=>statusFilter===legStatus(leg))||
    statusFilter==='Уход на запасной'&&isDiversion(f)||statusFilter==='arrival'&&arrivalDelay(f)>0);
 });
 const blocks=matching.map(f=>{
  const legs=physicalLegs(f),dates=legs.map(leg=>{
   const t=flightTimes(leg),departure=Number.isFinite(t.actualDeparture)?t.actualDeparture:t.scheduledDeparture;
   return {leg,date:Number.isFinite(departure)?new Date(departure).toISOString().slice(0,10):leg.date,departure};
  });
  const selected=dates.slice().reverse().find(entry=>!journalDate||entry.date===journalDate);
  return selected&&{root:f,dates,...selected};
 }).filter(Boolean)
  .sort((a,b)=>b.date.localeCompare(a.date)||(b.departure||0)-(a.departure||0));
 if (!blocks.length) return `<p class="empty muted">${tr("Рейсы не найдены.")}</p>`;
 const groups=new Map();
 for (const block of blocks) {
  if (!groups.has(block.date)) groups.set(block.date,[]);
  groups.get(block.date).push(block);
 }
 const headings=`<tr class="board-labels">${['Вылет UTC','Отправление','Назначение','Прилет UTC','Рейс','Борт','Статус'].map(label=>'<th scope="col">'+tr(label)+'</th>').join('')}<th scope="col"></th></tr>`;
 return '<table class="journal-table flight-board"><colgroup><col><col><col><col><col><col><col><col></colgroup>'+
 [...groups].map(([date,items])=>'<tbody class="board-date-heading"><tr><th colspan="8">'+displayDate(date)+'</th></tr>'+headings+'</tbody>'+
 items.map(({root,dates})=>{
  if(!isDiversion(root))return '<tbody>'+boardRow(root,root,date,0)+'</tbody>';
  return '<tbody class="board-linked" data-arrival="'+diversionGroupTone(root)+'">'+
   dates.map(({leg},index)=>boardRow(root,leg,date,index,dates.length)).reverse().join('')+'</tbody>';
 }).join('')).join('')+'</table>';
}

let journalQuery='', journalDate='', typeFilter='all';
function journal() {
 return '<section class="panel board-panel"><div class="controls board-filters">'+
 `<input id="journalSearch" type="search" aria-label="${tr("Поиск рейсов")}" placeholder="${tr("Поиск рейса")}" value="`+esc(journalQuery)+'">'+
 '<div class="board-date"><button id="journalDate" type="button" class="board-date-field" data-action="journal-calendar" aria-haspopup="dialog" aria-expanded="false"><span>'+
 (journalDate?displayDate(journalDate):tr("Все даты"))+'</span>'+toolbarIcon('calendar')+'</button>'+
 (journalDate?`<button type="button" data-action="clear-journal-date" aria-label="${tr("Сбросить дату")}">×</button>`:'')+'</div>'+
 `<select id="typeFilter" aria-label="${tr("Тип рейса")}">`+option('all',tr("Все типы"),typeFilter)+[...flightTypes,'Не указан'].map(t=>option(t,tr(t),typeFilter)).join('')+'</select>'+
 `<select id="journalFilter" aria-label="${tr("Борт")}">`+option('all',tr("Все борта"),journalFilter)+fleet.map(a=>option(a.tail,aircraftModel(a)+' · '+a.tail,journalFilter)).join('')+'</select>'+
 `<select id="statusFilter" aria-label="${tr("Статус")}">`+option('all',tr("Все статусы"),statusFilter)+option('arrival',tr("Позднее прибытие"),statusFilter)+statuses.map(s=>option(s,tr(s),statusFilter)).join('')+'</select></div>'+
 '<div id="boardRows">'+boardRows()+'</div></section>';
}

const flightTypes = ['Регулярный','Чартерный','Перегоночный'];
const flightType = f => flightTypes.includes(f.type) ? f.type : 'Не указан';
const alternate = f => f.diversionAirport || f.note?.match(/Запасной аэропорт\s+([A-Z]{4})/i)?.[1]?.toUpperCase() || '';
const isDiversion = f => f.status==='Уход на запасной';
const priorDiversions = f => Array.isArray(f.divertedLegs) ? f.divertedLegs : [];
function onwardLeg(root,record,departure){
 return {...record,dep:record.dep||departure,arr:isDiversion(record)?alternate(record)||root.arr:root.arr,
  type:record.type||root.type,pax:record.pax??root.pax,number:root.number,tail:root.tail,id:root.id,demo:root.demo};
}
const continuationLeg = f => isDiversion(f)&&f.continuation
 ? onwardLeg(f,f.continuation,alternate(priorDiversions(f).at(-1)||f)) : null;
const legFlown = leg => leg.status!=='Отменен' && !preflightStatuses.includes(leg.status) && (!!leg.ata || leg.status==='Выполнен' || (isDiversion(leg)&&Number.isFinite(leg.actualMinutes)));
function alternateLanded(f) {
 const next=continuationLeg(f);
 return isDiversion(f)&&!!alternate(f)&&(legFlown(f)||!!next&&(!!next.atd||next.status==='Вылетел'||legFlown(next)));
}
function physicalLegs(f) {
 if(!isDiversion(f))return [f];
 const legs=[{...f,arr:alternate(f)||f.arr}];
 for(const record of priorDiversions(f))legs.push(onwardLeg(f,record,legs.at(-1).arr));
 if(f.continuation)legs.push(onwardLeg(f,f.continuation,legs.at(-1).arr));
 return legs;
}
function storedFlightLegs(root){
 return [root,...priorDiversions(root),...(root.continuation?[root.continuation]:[])];
}
function currentLegIndex(root,legs=physicalLegs(root)){
 const last=legs.length-1;
 if(last&&!alternateLanded(root))return 0;
 return last&&legs[last].status==='Отменен'?last-1:last;
}
function awaitingContinuation(root){
 const legs=physicalLegs(root),leg=legs[currentLegIndex(root,legs)];
 return isDiversion(leg)&&!!alternate(leg)&&legFlown(leg);
}
function legStatus(leg){
 if(isDiversion(leg)||leg.status==='Отменен'||preflightStatuses.includes(leg.status))return leg.status;
 return legFlown(leg)?'Выполнен':leg.status;
}
function linkedContinuationIds(rows){
 return new Set(rows.flatMap(f=>[...priorDiversions(f),f.continuation].map(leg=>leg?.originalId).filter(Boolean)));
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
 if(root.continuation&&root.continuation.status!=='Отменен')root.divertedLegs=[...priorDiversions(root),root.continuation];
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

function continuationPanel(f) {
 if (!isDiversion(f)) return '';
 const legs=physicalLegs(f);
 const row=(leg,index)=>{
  const t=flightTimes(leg);
  return '<li class="segment-history-row"><div><small>'+tr('Участок')+' '+(index+1)+'</small><strong>'+
   esc(airportCity(leg.dep)||leg.dep)+' → '+esc(airportCity(leg.arr)||leg.arr)+'</strong><small>'+esc(leg.dep)+' → '+esc(leg.arr)+'</small><small>'+
   tr(flightType(leg))+' · '+(leg.type==='Перегоночный'?tr('без пассажиров'):tr('Пассажиры')+' '+(recordedPassengerCount(leg)??'—'))+'</small>'+
   '<button type="button" class="segment-edit" data-action="edit-leg" data-leg-index="'+index+'">'+tr('Изменить участок')+'</button></div>'+
   '<div><small>'+tr('План')+' · UTC</small>'+displayMoment(t.scheduledDeparture)+' → '+displayMoment(t.scheduledArrival)+'</div>'+
   '<div><small>'+tr('Факт')+' · UTC</small>'+displayMoment(t.actualDeparture)+' → '+displayMoment(t.actualArrival)+
   '<div class="flight-badges">'+badgeForStatus(legStatus(leg))+arrivalDifferenceBadge(legArrivalDelay(leg),'По участку')+'</div></div></li>';
 };
 return '<section id="continuationPanel" class="panel facts" tabindex="-1"><h2>'+tr('Участки рейса')+'</h2><p>'+
  tr('Конечный пункт')+' · '+esc(airportCity(f.arr)||f.arr)+' · '+codeLabel(f.arr)+'</p><ol class="segment-history">'+legs.map(row).join('')+'</ol>'+
  (awaitingContinuation(f)?'<p>'+tr('Ожидает продолжения')+' · '+codeLabel(displayRouteLeg(f).arr)+'</p><button class="primary" data-action="continuation">'+tr('Следующий сегмент')+'</button>':'')+'</section>';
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
 const time=(planned,actual,estimated=false)=>{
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
   '<strong class="'+(changed?'':'board-primary ')+actualTimeTone(planned,actual,estimated)+'">'+clock(result,resultDate)+'</strong>'+
   (estimated?'<small>'+tr('Расчётное')+'</small>':'')+'</span>';
 };
 const actualArrival=t.actualArrival;
 const estimated=!Number.isFinite(actualArrival)&&Number.isFinite(t.estimatedArrival);
 const arrival=`<td class="board-arrival"><span class="board-compact-label">${tr("Прилет UTC")}</span>`+
  time(t.scheduledArrival,estimated?t.estimatedArrival:actualArrival,estimated)+'</td>';
 const status=legStatus(f);
 const difference=segment?legArrivalDelay(f):arrivalDelay(root);
 const badges=isDiversion(f)
  ?(legFlown(f)?badgeForStatus('Выполнен'):'')+badgeForStatus(status)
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
 return [...groups].map(([date,items])=>'<div class="board-group"><table class="journal-table flight-board">'+
 '<caption>'+displayDate(date)+'</caption><colgroup><col><col><col><col><col><col><col><col></colgroup>'+
 `<thead><tr><th>${tr("Вылет UTC")}</th><th>${tr("Отправление")}</th><th>${tr("Назначение")}</th><th>${tr("Прилет UTC")}</th><th>${tr("Рейс")}</th><th>${tr("Борт")}</th><th>${tr("Статус")}</th><th></th></tr></thead>`+
 items.map(({root,dates})=>{
  if(!isDiversion(root))return '<tbody>'+boardRow(root,root,date,0)+'</tbody>';
  return '<tbody class="board-linked" data-arrival="'+diversionGroupTone(root)+'">'+
   dates.map(({leg},index)=>boardRow(root,leg,date,index,dates.length)).reverse().join('')+'</tbody>';
 }).join('')+'</table></div>').join('');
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

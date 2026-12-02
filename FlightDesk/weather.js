// AWC adapter + platform-neutral cache/decoder. Weather never enters cloudSnapshot.
const weatherEpoch=value=>typeof value==='number'?value*1000:typeof value==='string'?Date.parse(value):NaN;
const weatherNumber=value=>['number','string'].includes(typeof value)&&value!==''&&Number.isFinite(Number(value))?Number(value):null;
function visibilitySM(value){
 if(value===null||value===undefined||value==='')return null;
 const text=String(value).replace(/[+PM]/g,'').trim();
 const fraction=/^(?:(\d+) )?(\d+)\/(\d+)$/.exec(text);
 if(fraction)return Number(fraction[1]||0)+Number(fraction[2])/Number(fraction[3]);
 return weatherNumber(text);
}
function flightCategory(visibilityMeters,ceilingFeet){
 if(visibilityMeters===null||ceilingFeet===null||!(visibilityMeters>=0)||!(ceilingFeet>=0))return null;
 const miles=visibilityMeters/1609.344;
 if(ceilingFeet<500||miles<1)return 'LIFR';
 if(ceilingFeet<1000||miles<3)return 'IFR';
 if(ceilingFeet<=3000||miles<=5)return 'MVFR';
 return 'VFR';
}
function decodeAviationWeather(record={}){
 const raw=String(record.rawOb||record.rawTAF||'');
 const cavok=/\bCAVOK\b/.test(raw)||record.cavok===true;
 const wind=/\b(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS|KMH)\b/.exec(raw);
 const factor=wind?.[4]==='MPS'?1.94384449:wind?.[4]==='KMH'?.5399568:1;
 const temperature=/\b(M?\d{2})\/(M?\d{2}|\/\/)(?:\s|$)/.exec(raw);
 const signed=value=>value?Number(value.replace('M','-')):null;
 const altimeter=/\b(Q\d{4}|A\d{4})\b/.exec(raw)?.[1];
 const rawClouds=[...raw.matchAll(/\b(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?(?=\s|$)/g)].map(m=>({cover:m[1],base:m[2]==='///'?null:Number(m[2])*100,type:m[3]}));
 const clouds=Array.isArray(record.clouds)&&record.clouds.length?record.clouds.map(c=>({cover:String(c.cover||''),base:weatherNumber(c.base),type:c.type})):rawClouds;
 if(!clouds.length){const code=/\b(SKC|CLR|NSC|NCD)\b/.exec(raw)?.[1];if(code)clouds.push({cover:code,base:null});}
 const ceilingLayers=clouds.filter(c=>['BKN','OVC','VV'].includes(c.cover));
 const vertVis=weatherNumber(record.vertVis);
 const clear=cavok||/\b(SKC|CLR|NSC|NCD)\b/.test(raw)||['SKC','CLR','NSC','NCD'].includes(record.cover)||clouds.some(c=>['SKC','CLR','NSC','NCD'].includes(c.cover));
 const ceiling=ceilingLayers.length?ceilingLayers.some(c=>c.base===null)?null:Math.min(...ceilingLayers.map(c=>c.base)):
  vertVis!==null?vertVis:clear||clouds.length&&clouds.every(c=>['FEW','SCT'].includes(c.cover)&&c.base!==null)?Infinity:null;
 let visibilityMeters=visibilitySM(record.visib);
 visibilityMeters=visibilityMeters===null?null:visibilityMeters*1609.344;
 if(visibilityMeters===null){
  const metric=/\b\d{6}Z\s+(?:(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS|KMH)\s+)?(?:\d{3}V\d{3}\s+)?(\d{4})(?:\s|$)/.exec(raw);
  const sm=/(?:^|\s)(P?\d+(?: \d+\/\d+)?|M?\d+\/\d+)SM\b/.exec(raw);
  if(cavok)visibilityMeters=10000;
  else if(metric)visibilityMeters=Number(metric[1])===9999?10000:Number(metric[1]);
  else if(sm)visibilityMeters=visibilitySM(sm[1])*1609.344;
 }
 if(cavok||/\b9999\b/.test(raw))visibilityMeters=10000;
 const direction=record.wdir==='VRB'||wind?.[1]==='VRB'?'VRB':weatherNumber(record.wdir)??weatherNumber(wind?.[1]);
 const wx=record.wxString??[...raw.matchAll(/(?:^|\s)([+-]?(?:VC)?(?:MI|PR|BC|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS){1,3})(?=\s|$)/g)].map(m=>m[1]).join(' ');
 return {raw,observedAt:weatherEpoch(record.obsTime??record.reportTime),temp:weatherNumber(record.temp)??signed(temperature?.[1]),
  dewpoint:weatherNumber(record.dewp)??(temperature?.[2]==='//'?null:signed(temperature?.[2])),
  direction,speed:weatherNumber(record.wspd)??(wind?Number(wind[2])*factor:null),gust:weatherNumber(record.wgst)??(wind?.[3]?Number(wind[3])*factor:null),
  variableSector:/\b(\d{3}V\d{3})\b/.exec(raw)?.[1]||'',visibilityMeters,
  visibilityAtLeast:cavok||/\b9999\b|\bP\d+SM\b/.test(raw)||String(record.visib??'').endsWith('+'),
  qnh:weatherNumber(record.altim)??(altimeter?altimeter[0]==='Q'?Number(altimeter.slice(1)):Number(altimeter.slice(1))*.338638867:null),
  clouds,ceiling,wx,cavok,category:flightCategory(visibilityMeters,ceiling)};
}
function forecastAt(taf,stamp){
 if(!taf||!Number.isFinite(weatherEpoch(taf.validTimeFrom))||!Number.isFinite(weatherEpoch(taf.validTimeTo))||!Number.isFinite(stamp)||stamp<weatherEpoch(taf.validTimeFrom)||stamp>=weatherEpoch(taf.validTimeTo))return null;
 let prevailing=null;const alternatives=[];
 for(const period of taf.fcsts||[]){
  const from=weatherEpoch(period.timeFrom),to=weatherEpoch(period.timeTo),change=String(period.fcstChange||'');
  if(!Number.isFinite(from)||!Number.isFinite(to))continue;
  const temporary=/TEMPO|PROB/.test(change)||weatherNumber(period.probability)>0;
  const inPeriod=stamp>=from&&stamp<to;
  if(temporary){if(inPeriod)alternatives.push({...prevailing,...period});continue;}
  if(change==='BECMG'){
   const end=weatherEpoch(period.timeBec);
   // Do not turn a transition window into a certain forecast.
   const effective=Number.isFinite(end)?end:to;
   if(stamp>=from&&stamp<effective)alternatives.push({...prevailing,...period,fcstChange:'BECMG'});
   if(stamp<effective)continue;
  }else if(stamp<from)continue;
  prevailing={...(/^(FM|FROM)/.test(change)?{}:prevailing),...Object.fromEntries(Object.entries(period).filter(([,v])=>v!==null&&v!==undefined))};
  if(period.wspd!==null&&period.wspd!==undefined)prevailing.wgst=period.wgst??null;
 }
 if(!prevailing)return null;
 return {conditions:decodeAviationWeather(prevailing),alternatives:alternatives.map(p=>({label:[p.fcstChange,p.probability? p.probability+'%':''].filter(Boolean).join(' '),conditions:decodeAviationWeather(p)}))};
}
class AviationWeatherService{
 constructor({request,storage,now=()=>Date.now(),onChange=()=>{},delay=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  this.request=request;this.storage=storage;this.now=now;this.onChange=onChange;this.delay=delay;this.cache=new Map();this.pending=new Map();this.inflight=new Set();this.failures=new Map();this.running=false;
  try{const saved=JSON.parse(storage?.getItem('flightdeck.weather.v1')||'[]');for(const [id,value] of saved.slice(-500))if(/^[A-Z]{4}$/.test(id)&&value&&typeof value==='object')this.cache.set(id,value);}catch{}
 }
 get(code){return this.cache.get(code)||{};}
 ensure(codes,force=false){
  for(const code of [...new Set(codes)].filter(c=>/^[A-Z]{4}$/.test(c))){
   if(this.inflight.has(code))continue;
   const value=this.get(code),recent=Math.min(value.metarFetchedAt||0,value.tafFetchedAt||0);
   if(force||this.now()-recent>=900000){
    if(!force&&this.now()-(this.failures.get(code)||0)<60000)continue;
    this.pending.set(code,true);
   }
  }
  if(!this.running)this.work=this.drain();
  return this.work||Promise.resolve();
 }
 async drain(){
  this.running=true;
  try{while(this.pending.size){
   const ids=[...this.pending.keys()].slice(0,25);ids.forEach(id=>{this.pending.delete(id);this.inflight.add(id);});
   let failed=false;
   const responses=await Promise.allSettled(['metar','taf'].map(product=>this.request(product,ids)));
   for(let index=0;index<2;index++){
    const product=['metar','taf'][index],response=responses[index];
    if(response.status==='rejected'||!Array.isArray(response.value)){failed=true;continue;}
    for(const id of ids){
     const rows=response.value.filter(r=>r.icaoId===id).sort((a,b)=>weatherEpoch(b[product==='metar'?'obsTime':'issueTime'])-weatherEpoch(a[product==='metar'?'obsTime':'issueTime']));
     this.cache.set(id,{...this.get(id),[product]:rows[0]||null,[product+'FetchedAt']:this.now()});

    }
   }
   ids.forEach(id=>{this.inflight.delete(id);if(failed)this.failures.set(id,this.now());else this.failures.delete(id);});
   while(this.cache.size>500)this.cache.delete(this.cache.keys().next().value);
   try{this.storage?.setItem('flightdeck.weather.v1',JSON.stringify([...this.cache]));}catch{}
   this.onChange();
   if(this.pending.size)await this.delay(2000);
  }}finally{this.running=false;}
 }
}
async function requestAviationWeather(product,ids){
 if(window.flightDeckWeather)return window.flightDeckWeather.request(product,ids);
 const handler=window.webkit?.messageHandlers?.aviationWeather;
 if(handler)return handler.postMessage({product,ids});
 throw new Error('Native weather transport unavailable');
}
let weatherStorage;try{weatherStorage=localStorage;}catch{}
const aviationWeather=new AviationWeatherService({request:requestAviationWeather,storage:weatherStorage,onChange:()=>updateWeatherPanels()});
function weatherPanel(code,{full=false,at=null,historical=false}={}){
 if(!/^[A-Z]{4}$/.test(code||''))return '';
 return '<div class="aviation-weather'+(full?' weather-full':' weather-compact')+'" data-weather-code="'+esc(code)+'"'+(full?' data-weather-full':'')+(Number.isFinite(at)?' data-weather-at="'+at+'"':'')+(historical?' data-weather-historical':'')+'></div>';
}
function weatherStamp(code,stamp,short=false){
 if(!Number.isFinite(stamp))return '—';
 const iso=new Date(stamp).toISOString(),local=airportLocalStamp(code,stamp);
 return (short?'':displayDate(iso.slice(0,10))+' ')+iso.slice(11,16)+' UTC'+(local?' · '+(short?'':displayDate(local.slice(0,10))+' ')+local.slice(11)+' Local':'');
}
const weatherPhenomena={MI:'Мелкий',PR:'Частичный',BC:'Местами',DR:'Позёмок',BL:'Низовая метель',SH:'Ливень',TS:'Гроза',FZ:'Переохлаждённые',
 DZ:'Морось',RA:'Дождь',SN:'Снег',SG:'Снежные зёрна',IC:'Ледяные кристаллы',PL:'Ледяная крупа',GR:'Град',GS:'Мелкий град',UP:'Неизвестные осадки',BR:'Дымка',FG:'Туман',FU:'Дым',VA:'Вулканический пепел',DU:'Пыль',SA:'Песок',HZ:'Мгла',PY:'Водяная пыль',PO:'Пыльный вихрь',SQ:'Шквал',FC:'Смерч',SS:'Песчаная буря',DS:'Пыльная буря',NSW:'Без значимых явлений'};
function describeWeather(wx){
 if(!wx)return '—';
 return wx.split(/\s+/).map(token=>{
  if(token==='NSW')return tr(weatherPhenomena.NSW);
  let value=token;const result=[];
  if(value[0]==='-'){result.push(tr('Слабый'));value=value.slice(1);}else if(value[0]==='+'){result.push(tr('Сильный'));value=value.slice(1);}
  if(value.startsWith('VC')){result.push(tr('В окрестностях'));value=value.slice(2);}
  for(let i=0;i<value.length;i+=2)result.push(weatherPhenomena[value.slice(i,i+2)]?tr(weatherPhenomena[value.slice(i,i+2)]):value.slice(i,i+2));
  return result.join(' ');
 }).join(' · ');
}
function weatherConditionsHTML(w,full){
 const value=(n,unit)=>n===null?'—':Math.round(n*10)/10+unit;
 const wind=(w.direction===null?'—':w.direction==='VRB'?'VRB':w.direction+'°')+' '+value(w.speed,' kt')+(w.gust===null?'':' G'+value(w.gust,' kt'))+(w.variableSector?' · '+w.variableSector:'');
 const visibility=w.visibilityMeters===null?'—':(w.visibilityAtLeast?'≥ ':'')+(w.visibilityMeters>=1000?value(w.visibilityMeters/1000,' '+tr('км')):value(w.visibilityMeters,' '+tr('м')));
 const icon=w.wx?.includes('TS')?'⛈':/RA|DZ/.test(w.wx)?'☂':/SN|SG|PL/.test(w.wx)?'❄':w.ceiling!==Infinity&&w.clouds.length?'☁':w.ceiling===Infinity?'☀':'◌';
 const category=w.category?'<span class="weather-category" data-category="'+w.category+'">'+w.category+'</span>':'';
 const compact='<span class="weather-icon" aria-hidden="true">'+icon+'</span><span>'+value(w.temp,' °C')+'</span><span>'+wind+'</span><span>'+visibility+'</span>'+category;
 if(!full)return '<div class="weather-line">'+compact+'</div>';
 const coverLabels={FEW:'Малооблачно',SCT:'Рассеянная',BKN:'Значительная',OVC:'Сплошная',VV:'Вертикальная видимость',CLR:'Ясно',SKC:'Ясно',NSC:'Нет значимой облачности',NCD:'Облачность не обнаружена'};
 const clouds=w.clouds.map(c=>tr(coverLabels[c.cover]||c.cover)+(c.base===null?'':' · '+c.base+' ft AGL')+(c.type?' '+c.type:'')).join('; ')|| (w.cavok?tr('CAVOK: видимость ≥10 км, без значимой облачности и явлений'):'—');
 return '<div class="weather-line">'+compact+'</div><dl class="weather-parameters">'+[
 ['Точка росы',value(w.dewpoint,' °C')],['QNH',value(w.qnh,' hPa')],['Облачность',clouds],['Погодные явления',describeWeather(w.wx)]
 ].map(([label,v])=>'<div><dt>'+tr(label)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';
}
function renderWeatherPanel(node){
 const code=node.dataset.weatherCode,entry=aviationWeather.get(code),full=node.hasAttribute('data-weather-full'),historical=node.hasAttribute('data-weather-historical');
 const metar=entry.metar&&decodeAviationWeather(entry.metar),at=Number(node.dataset.weatherAt),hasAt=node.hasAttribute('data-weather-at');
 node.title=[historical?tr('Текущая погода, не на дату рейса'):'',tr('Наблюдение')+': '+weatherStamp(code,metar?.observedAt),tr('Обновлено')+': '+weatherStamp(code,entry.metarFetchedAt)].filter(Boolean).join(' · ');
 const outdated=!metar||!Number.isFinite(metar.observedAt)||Date.now()-metar.observedAt>90*60000||Date.now()-(entry.metarFetchedAt||0)>20*60000;
 let html='<header class="weather-heading"><small>'+esc(code)+' · '+tr(historical?'Текущая погода, не на дату рейса':'Фактическая погода')+'</small>'+
 (full?'<button type="button" data-weather-refresh="'+esc(code)+'" aria-label="'+tr('Обновить погоду')+'">↻</button>':'')+'</header>';
 html+=metar?weatherConditionsHTML(metar,full):'<small class="muted">'+tr('Данные недоступны')+'</small>';
 if(metar){html+='<small class="weather-stamp">'+tr('Наблюдение')+': '+esc(weatherStamp(code,metar.observedAt,!full))+'</small>';
  if(outdated)html+='<small class="late">'+tr('Устаревшие данные')+'</small>';
 }
 if(aviationWeather.failures.has(code))html+='<small class="muted">'+tr('Не удалось обновить. Показан кеш.')+'</small>';
 if(!full)html+='<small class="weather-stamp">'+tr('Обновлено')+': '+esc(Number.isFinite(entry.metarFetchedAt)?new Date(entry.metarFetchedAt).toISOString().slice(11,16)+' UTC':'—')+'</small>';
 if(full){
  html+='<small class="weather-stamp">METAR · '+tr('Обновлено')+': '+esc(weatherStamp(code,entry.metarFetchedAt))+'</small>';
  html+='<small class="weather-stamp">TAF · '+tr('Обновлено')+': '+esc(weatherStamp(code,entry.tafFetchedAt))+'</small>';
  if(entry.taf){
   html+='<small class="weather-stamp">TAF · '+tr('Выпущен')+': '+esc(weatherStamp(code,weatherEpoch(entry.taf.issueTime)))+'</small>';
   html+='<small class="weather-stamp">'+tr('Срок действия')+': '+esc(weatherStamp(code,weatherEpoch(entry.taf.validTimeFrom)))+' — '+esc(weatherStamp(code,weatherEpoch(entry.taf.validTimeTo)))+'</small>';
   if(Date.now()>weatherEpoch(entry.taf.validTimeTo)||Date.now()-(entry.tafFetchedAt||0)>20*60000)html+='<small class="late">TAF · '+tr('Устаревшие данные')+'</small>';
  }
 }
 if(hasAt&&!historical){
  const forecast=forecastAt(entry.taf,at);
  html+='<div class="weather-forecast"><small>TAF · '+tr('Прогноз на время рейса')+' · '+esc(weatherStamp(code,at,!full))+'</small>'+
   (forecast?weatherConditionsHTML(forecast.conditions,full)+forecast.alternatives.map(p=>'<div><small>'+esc(p.label)+'</small>'+weatherConditionsHTML(p.conditions,false)+'</div>').join(''):'<small class="muted">'+tr('Прогноз на это время недоступен')+'</small>')+'</div>';
 }
 if(full){
  html+='<details><summary>METAR / SPECI · '+tr('Оригинал и расшифровка')+'</summary><pre>'+esc(entry.metar?.rawOb||tr('Данные недоступны'))+'</pre></details>';
  html+='<details><summary>TAF · '+tr('Оригинал и расшифровка')+'</summary><pre>'+esc(entry.taf?.rawTAF||tr('Данные недоступны'))+'</pre>'+
   (entry.taf?.fcsts||[]).map(p=>'<div class="weather-taf-period"><small>'+esc([p.fcstChange,p.probability?p.probability+'%':'',weatherStamp(code,weatherEpoch(p.timeFrom)),weatherStamp(code,weatherEpoch(p.timeTo))].filter(Boolean).join(' · '))+'</small>'+weatherConditionsHTML(decodeAviationWeather(p),true)+'</div>').join('')+'</details>';
  html+='<div class="controls"><button type="button" '+(entry.metar?.rawOb||entry.taf?.rawTAF?'':'disabled ')+'data-weather-copy="'+esc(code)+'">'+tr('Копировать METAR/TAF')+'</button></div><small class="muted">NOAA / Aviation Weather Center · '+tr('Только для виртуальных полётов')+'</small>';
 }
 if(node.innerHTML!==html)node.innerHTML=html;
}
function updateWeatherPanels(){document.querySelectorAll('[data-weather-code]').forEach(renderWeatherPanel);}
function mountWeatherPanels(){
 updateWeatherPanels();
 const codes=[...document.querySelectorAll('[data-weather-code]')].map(n=>n.dataset.weatherCode);
 aviationWeather.ensure(codes);
}
function flightWeatherPanels(f,full=true){
 const leg=displayRouteLeg(f),t=flightTimes(leg),root=flightTimes(f),historical=flown(f)||f.status==='Отменен';
 const arrival=leg.arr===f.arr&&Number.isFinite(t.estimatedArrival)?t.estimatedArrival:root.scheduledArrival;
 return '<div class="flight-weather-grid">'+[[f.dep,root.scheduledDeparture],[f.arr,arrival],[alternate(f),null]].filter(([code],i,all)=>code&&all.findIndex(c=>c[0]===code)===i)
  .map(([code,at])=>weatherPanel(code,{full,at:historical?null:at,historical})).join('')+'</div>';
}
function bindPlannerWeather(form){
 let key='',timer;
 const update=()=>{
  const fields=form.elements,dep=resolveAirportInput(fields.dep.value),arr=resolveAirportInput(fields.arr.value);
  const t=flightTimes({date:parseDisplayDate(fields.date.value),std:parseFlightTime(fields.std.value),sta:parseFlightTime(fields.sta.value),staDate:parseDisplayDate(fields.staDate.value)});
  const next=[dep,arr,t.scheduledDeparture,t.scheduledArrival,fields.status.value].join('|');if(next===key)return;key=next;
  const historical=fields.status.value==='Выполнен';
  byId('plannerWeather').innerHTML=weatherPanel(dep,{at:t.scheduledDeparture,historical})+weatherPanel(arr,{at:t.scheduledArrival,historical});mountWeatherPanels();
 };
 form.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{if(form.isConnected)update();},300);});
 form.addEventListener('change',update);byId('dialog').addEventListener('close',()=>clearTimeout(timer),{once:true});update();
}
function refreshAviationWeather(force=false){
 const active=dashboardFlight(summaryFlights()).flight;
 const codes=active?[active.dep,active.arr,alternate(active),active.continuation?.dep,active.continuation?.arr]:[];
 aviationWeather.ensure(codes.filter(Boolean),force);
 aviationWeather.ensure([...document.querySelectorAll('[data-weather-code]')].map(n=>n.dataset.weatherCode).concat(data.airports.map(a=>a.icao)),force);
 updateWeatherPanels();
}
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-weather-refresh],[data-weather-copy]');if(!button)return;
 event.preventDefault();event.stopPropagation();
 if(button.dataset.weatherRefresh){button.disabled=true;await aviationWeather.ensure([button.dataset.weatherRefresh],true);if(button.isConnected)button.disabled=false;}
 if(button.dataset.weatherCopy){
  const entry=aviationWeather.get(button.dataset.weatherCopy),text=[entry.metar?.rawOb,entry.taf?.rawTAF].filter(Boolean).join('\n\n');
  try{if(window.webkit?.messageHandlers?.copyWeather)window.webkit.messageHandlers.copyWeather.postMessage(text);else await navigator.clipboard.writeText(text);notice(tr('Скопировано'));}catch{notice(tr('Не удалось скопировать'));}
 }
},true);
setInterval(()=>refreshAviationWeather(true),900000);
window.addEventListener('online',()=>refreshAviationWeather());

// AWC adapter. UTC observation/revision times govern freshness; cache never enters the journal.
const weatherPolicy=Object.freeze({freshMinutes:90,agingMinutes:180,futureMinutes:5,metarInterval:30*60000,tafInterval:60*60000,retryBase:60000,retryLimit:3,batchSize:25});
const weatherEpoch=value=>typeof value==='number'?value*1000:typeof value==='string'?Date.parse(value):NaN;
const weatherNumber=value=>['number','string'].includes(typeof value)&&String(value).trim()!==''&&Number.isFinite(Number(value))?Number(value):null;
function weatherDayTime(token,reference,hourOnly=false){
 if(!Number.isFinite(reference)||!/^\d{4}(?:\d{2})?$/.test(token))return NaN;
 const day=Number(token.slice(0,2)),hour=Number(token.slice(2,4)),minute=hourOnly?0:Number(token.slice(4)||0),r=new Date(reference),choices=[];
 if(day<1||day>31||hour>24||minute>59||(hour===24&&(minute!==0||!hourOnly)))return NaN;
 for(const offset of [-1,0,1]){const base=new Date(Date.UTC(r.getUTCFullYear(),r.getUTCMonth()+offset,day));if(base.getUTCDate()!==day)continue;choices.push(base.getTime()+hour*3600000+minute*60000);}
 return choices.sort((a,b)=>Math.abs(a-reference)-Math.abs(b-reference))[0]??NaN;
}
function weatherIdentity(record,product,now=Date.now()){
 const raw=String(record[product==='metar'?'rawOb':'rawTAF']||'').trim();
 const header=/^(?:(?:METAR|SPECI|TAF|AMD|COR)\s+)*([A-Z]{4})(?:\s+(?:AMD|COR))*\s+(\d{6})Z\b/.exec(raw);
 const id=String(record.icaoId||header?.[1]||'').toUpperCase();
 const supplied=weatherEpoch(record[product==='metar'?'obsTime':'issueTime']??(product==='metar'?record.reportTime:undefined));
 const stamp=header?weatherDayTime(header[2],Number.isFinite(supplied)?supplied:now):supplied;
 const valid=/^[A-Z]{4}$/.test(id)&&(!header||header[1]===id)&&Number.isFinite(stamp)&&stamp<=now+weatherPolicy.futureMinutes*60000;
 return {id,stamp,valid,raw,nil:/\bNIL\b/.test(raw),cancelled:/\bCNL\b/.test(raw),revision:/\bCOR\b/.test(raw)?2:/\bAMD\b/.test(raw)?1:0};
}
function observationStatus(stamp,now=Date.now()){
 if(!Number.isFinite(stamp)||stamp>now+weatherPolicy.futureMinutes*60000)return 'untrusted';
 const age=(now-stamp)/60000;
 return age<=weatherPolicy.freshMinutes?'current':age<=weatherPolicy.agingMinutes?'aging':'stale';
}
function visibilitySM(value){
 if(value===null||value===undefined||String(value).trim()==='')return null;
 const text=String(value).replace(/[+PM]/g,'').trim(),fraction=/^(?:(\d+) )?(\d+)\/(\d+)$/.exec(text);
 if(fraction)return Number(fraction[3])?Number(fraction[1]||0)+Number(fraction[2])/Number(fraction[3]):null;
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
function decodeAviationWeather(record={},now=Date.now()){
 const raw=String(record.rawOb||record.rawTAF||''),nil=/\b(?:NIL|CNL)\b/.test(raw);
 const cavok=/\bCAVOK\b/.test(raw)||record.cavok===true;
 const wind=/\b(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS|KMH)\b/.exec(raw);
 const factor=wind?.[4]==='MPS'?1.94384449:wind?.[4]==='KMH'?.5399568:1;
 const temperature=/(?:^|\s)(M?\d{2}|\/\/)\/(M?\d{2}|\/\/)(?=\s|$)/.exec(raw);
 const signed=value=>value&&value!=='//'?Number(value.replace('M','-')):null;
 const altimeter=/\b(Q\d{4}|A\d{4})\b/.exec(raw)?.[1];
 const rawClouds=[...raw.matchAll(/\b(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?(?=\s|$)/g)].map(m=>({cover:m[1],base:m[2]==='///'?null:Number(m[2])*100,type:m[3]}));
 const clouds=Array.isArray(record.clouds)&&record.clouds.length?record.clouds.map(c=>({cover:String(c.cover||''),base:weatherNumber(c.base),type:c.type})):rawClouds;
 if(!clouds.length){const code=/\b(SKC|CLR|NSC|NCD)\b/.exec(raw)?.[1];if(code)clouds.push({cover:code,base:null});}
 const ceilingLayers=clouds.filter(c=>['BKN','OVC','VV'].includes(c.cover)),vertVis=weatherNumber(record.vertVis);
 const clear=cavok||/\b(SKC|CLR|NSC|NCD)\b/.test(raw)||['SKC','CLR','NSC','NCD'].includes(record.cover)||clouds.some(c=>['SKC','CLR','NSC','NCD'].includes(c.cover));
 const ceiling=ceilingLayers.length?ceilingLayers.some(c=>c.base===null)?null:Math.min(...ceilingLayers.map(c=>c.base)):vertVis!==null?vertVis:clear||clouds.length&&clouds.every(c=>['FEW','SCT'].includes(c.cover)&&c.base!==null)?Infinity:null;
 let visibilityMeters=visibilitySM(record.visib);visibilityMeters=visibilityMeters===null?null:visibilityMeters*1609.344;
 if(visibilityMeters===null){
  const metric=/(?:^|\s)(\d{4})(?=\s|$)/.exec(raw),sm=/(?:^|\s)([PM]?\d+(?: \d+\/\d+)?|[PM]?\d+\/\d+)SM\b/.exec(raw);
  if(cavok)visibilityMeters=10000;
  else if(metric)visibilityMeters=Number(metric[1])===9999?10000:Number(metric[1]);
  else if(sm){const miles=visibilitySM(sm[1]);if(miles!==null)visibilityMeters=miles*1609.344;}
 }
 if(cavok||/\b9999\b/.test(raw))visibilityMeters=10000;
 const visibilityRelation=/\bM\d+(?:\/\d+)?SM\b/.test(raw)||String(record.visib??'').startsWith('M')?'less':/\bP\d+(?:\/\d+)?SM\b/.test(raw)||String(record.visib??'').endsWith('+')?'greater':cavok||/\b9999\b/.test(raw)?'atLeast':'';
 const direction=record.wdir==='VRB'||wind?.[1]==='VRB'?'VRB':weatherNumber(record.wdir)??weatherNumber(wind?.[1]);
 const wx=record.wxString??[...raw.matchAll(/(?:^|\s)([+-]?(?:VC)?(?:MI|PR|BC|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS){1,3})(?=\s|$)/g)].map(m=>m[1]).join(' ');
 return {raw,nil,observedAt:weatherIdentity(record,'metar',now).stamp,temp:nil?null:weatherNumber(record.temp)??signed(temperature?.[1]),
  dewpoint:nil?null:weatherNumber(record.dewp)??signed(temperature?.[2]),direction:nil?null:direction,speed:nil?null:weatherNumber(record.wspd)??(wind?Number(wind[2])*factor:null),gust:nil?null:weatherNumber(record.wgst)??(wind?.[3]?Number(wind[3])*factor:null),
  variableSector:/\b(\d{3}V\d{3})\b/.exec(raw)?.[1]||'',visibilityMeters:nil?null:visibilityMeters,visibilityAtLeast:cavok||/\b9999\b|\bP\d+SM\b/.test(raw)||String(record.visib??'').endsWith('+'),qnh:nil?null:weatherNumber(record.altim)??(altimeter?altimeter[0]==='Q'?Number(altimeter.slice(1)):Number(altimeter.slice(1))*.338638867:null),clouds:nil?[]:clouds,ceiling:nil?null:ceiling,wx:nil?'':wx,cavok,visibilityRelation,category:nil?null:flightCategory(visibilityMeters===null?null:visibilityMeters+(visibilityRelation==='less'?-1e-6:visibilityRelation==='greater'?1e-6:0),ceiling)};
}
function rawForecastPeriods(raw,start,end,includeRaw=false){
 const body=raw.replace(/^.*?\b\d{4}\/\d{4}\s*/,''),changes=[...body.matchAll(/\b(FM\d{6}|(?:PROB(?:30|40)(?:\s+TEMPO)?|TEMPO|BECMG)\s+\d{4}\/\d{4})\b/g)];
 const parts=[{token:'',start:0,end:changes[0]?.index??body.length},...changes.map((m,i)=>({token:m[1],start:m.index+m[0].length,end:changes[i+1]?.index??body.length}))];
 return parts.map(part=>{
  const token=part.token,text=body.slice(part.start,part.end).trim(),w=decodeAviationWeather({rawOb:text},start),period={timeFrom:start/1000,timeTo:end/1000};
  if(token.startsWith('FM')){period.fcstChange='FM';period.timeFrom=weatherDayTime(token.slice(2),start)/1000;}
  else if(token){const range=/(\d{4})\/(\d{4})/.exec(token);period.fcstChange=token.replace(/\s+\d.*$/,'');period.timeFrom=weatherDayTime(range[1],start,true)/1000;period.timeTo=weatherDayTime(range[2],period.timeFrom*1000,true)/1000;if(period.timeTo<=period.timeFrom)period.timeTo+=86400;const prob=/PROB(30|40)/.exec(token);if(prob)period.probability=Number(prob[1]);if(token.startsWith('BECMG'))period.timeBec=period.timeTo;}
  if(w.direction!==null)period.wdir=w.direction;if(w.speed!==null){period.wspd=w.speed;period.wgst=w.gust;}
  if(w.visibilityMeters!==null)period.visib=w.visibilityMeters/1609.344;
  if(w.clouds.length||w.cavok){period.clouds=w.cavok?[{cover:'NSC',base:null}]:w.clouds;period.cavok=w.cavok;}
  if(w.wx||/\bNSW\b/.test(text)||w.cavok)period.wxString=w.wx||'';
  if(includeRaw)period.rawOb=text;
  return period;
 });
}
function normalizeForecast(record={},now=Date.now()){
 const identity=weatherIdentity(record,'taf',now),raw=identity.raw,range=/\b(\d{4})\/(\d{4})\b/.exec(raw);
 let start=weatherEpoch(record.validTimeFrom),end=weatherEpoch(record.validTimeTo);
 if(!Number.isFinite(start)&&range)start=weatherDayTime(range[1],identity.stamp,true);
 if(!Number.isFinite(end)&&range)end=weatherDayTime(range[2],start,true);
 if(end<=start&&range)end+=86400000;
 return {...record,issueTime:identity.stamp/1000,validTimeFrom:start/1000,validTimeTo:end/1000,cancelled:identity.cancelled,nil:identity.nil,
  fcsts:Array.isArray(record.fcsts)&&record.fcsts.length?record.fcsts:range?rawForecastPeriods(raw,start,end):[]};
}
function forecastAt(input,stamp){
 const taf=input&&normalizeForecast(input);
 if(!taf||taf.cancelled||taf.nil||!Number.isFinite(stamp)||!Number.isFinite(weatherEpoch(taf.validTimeFrom))||!Number.isFinite(weatherEpoch(taf.validTimeTo))||stamp<weatherEpoch(taf.validTimeFrom)||stamp>=weatherEpoch(taf.validTimeTo))return null;
 let prevailing=null;const alternatives=[];
 const periods=[...(taf.fcsts||[])].sort((a,b)=>weatherEpoch(a.timeFrom)-weatherEpoch(b.timeFrom));
 for(const period of periods){
  const from=weatherEpoch(period.timeFrom),to=weatherEpoch(period.timeTo),change=String(period.fcstChange||'');if(!Number.isFinite(from)||!Number.isFinite(to))continue;
  const temporary=/TEMPO|PROB/.test(change)||weatherNumber(period.probability)>0;
  const inPeriod=stamp>=from&&stamp<to;
  if(temporary){if(inPeriod)alternatives.push(period);continue;}
  if(change==='BECMG'){const end=weatherEpoch(period.timeBec),effective=Number.isFinite(end)?end:to;if(stamp>=from&&stamp<effective)alternatives.push({...period,fcstChange:'BECMG'});if(stamp<effective)continue;}
  else if(stamp<from)continue;
  prevailing={...(/^(FM|FROM)/.test(change)?{}:prevailing),...Object.fromEntries(Object.entries(period).filter(([,v])=>v!==null&&v!==undefined))};
  if(period.wspd!==null&&period.wspd!==undefined)prevailing.wgst=period.wgst??null;
  if(period.visib!=null||period.clouds?.length)prevailing.cavok=period.cavok===true;
 }
 if(!prevailing)return null;
 return {conditions:decodeAviationWeather(prevailing),alternatives:alternatives.map(p=>({label:[p.fcstChange,p.probability?p.probability+'%':''].filter(Boolean).join(' '),conditions:decodeAviationWeather({...prevailing,...p,...(p.visib!=null||p.clouds?.length?{cavok:p.cavok===true}:{}),...(p.wspd!=null?{wgst:p.wgst??null}:{})})}))};
}
class AviationWeatherService{
 constructor({request,storage,now=()=>Date.now(),onChange=()=>{},delay=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  this.request=request;this.storage=storage;this.now=now;this.onChange=onChange;this.delay=delay;this.cache=new Map();this.pending=new Map();this.inflight=new Set();this.failures=new Map();this.retry=new Map();this.running=false;
  try{const saved=JSON.parse(storage?.getItem('flightdeck.weather.v1')||'[]');for(const [id,value] of saved.slice(-500))if(/^[A-Z]{4}$/.test(id)&&value&&typeof value==='object'){if(value.metar&&value.metar.obsTime==null&&Number.isFinite(value.metarFetchedAt)){const stamp=weatherIdentity(value.metar,'metar',value.metarFetchedAt).stamp;if(Number.isFinite(stamp))value.metar={...value.metar,obsTime:stamp/1000};}this.cache.set(id,value);}}catch{}
 }
 get(code){return this.cache.get(code)||{};}
 ensure(codes,force=false){
  for(const id of [...new Set(codes)].filter(c=>/^[A-Z]{4}$/.test(c)))for(const product of ['metar','taf']){
   const key=product+':'+id,entry=this.get(id),retry=this.retry.get(key),interval=weatherPolicy[product+'Interval'];
   if(this.inflight.has(key)||this.pending.has(key)||(!force&&retry&&this.now()<retry.next))continue;
   if(force||!Number.isFinite(entry[product+'FetchedAt'])||entry[product+'FetchedAt']>this.now()+weatherPolicy.futureMinutes*60000||this.now()-entry[product+'FetchedAt']>=interval)this.pending.set(key,{id,product});
  }
  if(!this.running)this.work=this.drain();return this.work||Promise.resolve();
 }
 async drain(){
  this.running=true;
  try{while(this.pending.size){
   const product=this.pending.values().next().value.product,items=[...this.pending.values()].filter(x=>x.product===product).slice(0,weatherPolicy.batchSize),ids=items.map(x=>x.id);
   for(const id of ids){const key=product+':'+id;this.pending.delete(key);this.inflight.add(key);}
   try{
    const response=await this.request(product,ids);if(!Array.isArray(response))throw Error('Invalid weather response');
    for(const id of ids){
     const key=product+':'+id,entry=this.get(id),checked=response.filter(r=>String(r.icaoId||'').toUpperCase()===id).map(r=>({record:r,identity:weatherIdentity(r,product,this.now())}));
     const valid=checked.filter(x=>{if(!x.identity.valid)return false;if(product!=='taf'||x.identity.nil||x.identity.cancelled)return true;const forecast=normalizeForecast(x.record,this.now());return Number.isFinite(forecast.validTimeFrom)&&Number.isFinite(forecast.validTimeTo)&&forecast.validTimeTo>forecast.validTimeFrom&&forecast.validTimeTo*1000>x.identity.stamp;}).sort((a,b)=>b.identity.stamp-a.identity.stamp||b.identity.revision-a.identity.revision||weatherEpoch(b.record.dbPopTime??b.record.reportTime)-weatherEpoch(a.record.dbPopTime??a.record.reportTime));
     let next={...entry,[product]:entry[product]??null,[product+'FetchedAt']:this.now(),[product+'Untrusted']:checked.length>0&&!valid.length,[product+'Unavailable']:!checked.length};
     if(valid.length){const candidate=valid[0],previous=entry[product]&&weatherIdentity(entry[product],product,this.now());
      if(!previous||!previous.valid||candidate.identity.stamp>previous.stamp||candidate.identity.stamp===previous.stamp&&(candidate.identity.revision>previous.revision||candidate.identity.revision===previous.revision&&weatherEpoch(candidate.record.dbPopTime??candidate.record.reportTime)>weatherEpoch(entry[product].dbPopTime??entry[product].reportTime)))next[product]=product==='taf'?normalizeForecast(candidate.record,this.now()):{...candidate.record,obsTime:candidate.identity.stamp/1000};
     }
     this.cache.set(id,next);this.retry.delete(key);this.failures.delete(key);
    }
   }catch{
    for(const id of ids){const key=product+':'+id,count=(this.retry.get(key)?.count||0)+1;this.failures.set(key,this.now());this.retry.set(key,{count,next:this.now()+(count<=weatherPolicy.retryLimit?weatherPolicy.retryBase*2**(count-1):weatherPolicy[product+'Interval'])});}
   }
   for(const id of ids)this.inflight.delete(product+':'+id);
   while(this.cache.size>500)this.cache.delete(this.cache.keys().next().value);
   try{this.storage?.setItem('flightdeck.weather.v1',JSON.stringify([...this.cache]));}catch{}
   this.onChange();if(this.pending.size)await this.delay(2000);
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
function weatherPanel(code,{full=false,detail=false,at=null,historical=false,route=false,placeholder=false,forecast=false,observationOnly=false}={}){
 const valid=/^[A-Z]{4}$/.test(code||'');if(!valid&&!placeholder)return '';
 return '<div class="aviation-weather'+(full?' weather-full':' weather-compact')+(route?' route-weather':'')+(detail?' weather-report':'')+(placeholder&&!route?' weather-reserved':'')+'" '+(valid?'data-weather-code="'+esc(code)+'"':'data-weather-placeholder')+(full?' data-weather-full':'')+(detail?' data-weather-detail':'')+(route?' data-weather-route':'')+(observationOnly?' data-weather-observation-only':'')+(Number.isFinite(at)?' data-weather-at="'+at+'"':'')+(forecast?' data-weather-forecast':'')+(historical?' data-weather-historical':'')+'></div>';
}
function weatherStamp(code,stamp,short=false){
 if(!Number.isFinite(stamp))return '—';const iso=new Date(stamp).toISOString();
 return (short?'':displayDate(iso.slice(0,10))+' ')+iso.slice(11,16)+' UTC';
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
function weatherValues(w){
 const value=(n,unit)=>n===null?'—':Math.round(n*10)/10+unit;
 const direction=w.direction===null?'':w.direction==='VRB'?'VRB':w.direction+'°';
 const wind=[direction,w.speed===null?'':value(w.speed,' kt'),w.gust===null?'':'G'+value(w.gust,' kt')].filter(Boolean).join(' ')+(w.variableSector?' · '+w.variableSector:'');
 const visibility=w.visibilityMeters===null?'—':(w.visibilityRelation==='less'?'< ':w.visibilityRelation==='greater'?'> ':w.visibilityAtLeast?'≥ ':'')+(w.visibilityMeters>=1000?value(w.visibilityMeters/1000,' '+tr('км')):value(w.visibilityMeters,' '+tr('м')));
 return {wind:wind||'—',visibility,temperature:value(w.temp,' °C'),qnh:value(w.qnh,' hPa'),dewpoint:value(w.dewpoint,' °C')};
}
const cloudCoverLabels={FEW:'Малооблачно',SCT:'Облачно с прояснениями',BKN:'Облачно',OVC:'Пасмурно',VV:'Вертикальная видимость',CLR:'Ясно',SKC:'Ясно',NSC:'Нет значимой облачности',NCD:'Облачность не обнаружена'};
function weatherCondition(w){
 const cover=[...w.clouds].reverse().find(c=>cloudCoverLabels[c.cover])?.cover;
 const label=w.wx?describeWeather(w.wx):w.cavok?tr('Без значимых явлений'):tr(cloudCoverLabels[cover]||'Условия не указаны');
 const icon=w.wx?.includes('TS')?'⛈':/RA|DZ/.test(w.wx)?'☂':/SN|SG|PL/.test(w.wx)?'❄':/FG|BR|HZ/.test(w.wx)?'≋':
  ['FEW','SCT','BKN','OVC','VV'].includes(cover)?'☁':w.cavok||['SKC','CLR','NSC','NCD'].includes(cover)?'☀':'◌';
 return {label,icon};
}
function weatherCategoryHTML(w){
 return w.category?`<span class="weather-category" data-category="${w.category}">${w.category}</span>`:'';
}
function weatherConditionsHTML(w,full){
 const {wind,visibility,temperature,qnh,dewpoint}=weatherValues(w),{icon}=weatherCondition(w);
 const category=weatherCategoryHTML(w)||'<span class="weather-category">'+tr('Н/Д')+'</span>';
 const compact='<span class="weather-icon" aria-hidden="true">'+icon+'</span><span>'+temperature+'</span><span>'+esc(wind)+'</span><span>'+esc(visibility)+'</span>'+category;
 if(!full)return '<div class="weather-line">'+compact+'</div>';
 const coverLabels={FEW:'Малооблачно',SCT:'Рассеянная',BKN:'Значительная',OVC:'Сплошная',VV:'Вертикальная видимость',CLR:'Ясно',SKC:'Ясно',NSC:'Нет значимой облачности',NCD:'Облачность не обнаружена'};
 const clouds=w.clouds.map(c=>tr(coverLabels[c.cover]||c.cover)+(c.base===null?'':' · '+c.base+' ft AGL')+(c.type?' '+c.type:'')).join('; ')|| (w.cavok?tr('CAVOK: видимость ≥10 км, без значимой облачности и явлений'):'—');
 return '<div class="weather-line">'+compact+'</div><dl class="weather-parameters">'+[
 ['Точка росы',dewpoint],['QNH',qnh],['Облачность',clouds],['Погодные явления',describeWeather(w.wx)]
 ].map(([label,v])=>'<div><dt>'+tr(label)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';
}
function renderRouteWeather(code,metar,entry,status,historical,currentInHeading=false){
 const key='metar:'+code,loading=aviationWeather.inflight.has(key)||aviationWeather.pending.has(key),failed=aviationWeather.failures.has(key);
 if(!metar){
  const state=loading?'loading':failed||entry.metarUntrusted?'error':'empty';
  const label=loading?'Загрузка погоды…':failed?'Не удалось обновить погоду':entry.metarUntrusted?'Время сводки недостоверно':'Данные недоступны';
  return `<div class="route-weather-message" data-state="${state}" role="status">${tr(label)}</div>`;
 }
 const {wind,visibility,qnh,temperature}=weatherValues(metar),{label,icon}=weatherCondition(metar);
 const statusLabel=entry.metarUntrusted?'Время сводки недостоверно':failed||entry.metarUnavailable?'Нет обновления. Показан кеш.':status==='stale'?'Устаревшие данные':status==='aging'?'Устаревающие данные':'';
 return `<div class="route-weather-conditions"><span aria-hidden="true" class="route-weather-icon">${icon}</span>
  <strong>${temperature}</strong><span class="route-weather-label">${esc(label)}</span>${weatherCategoryHTML(metar)}</div>
  <dl class="route-weather-metrics">${[['Ветер',wind],['Видимость',visibility],['QNH',qnh]].map(([key,value])=>`<div><dt>${tr(key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
  ${statusLabel||historical&&!currentInHeading?`<small class="route-weather-note${statusLabel?' is-aging':''}" title="${historical?tr('Текущая погода, не на дату рейса'):''}">${[statusLabel&&tr(statusLabel),historical&&!currentInHeading&&tr('Текущая погода')].filter(Boolean).join(' · ')}</small>`:''}`;
}
function openFlightWeather(button){
 const panel=button.closest('.route-weather-area')?.querySelector('[data-weather-code]');
 if(!panel)return;
 const {weatherCode}=panel.dataset,city=airportCity(weatherCode),name=airportName(weatherCode),iata=airportIata(weatherCode);
 openDialog(`<header class="weather-dialog-header">
  <div><h2 id="flightWeatherTitle" tabindex="-1">${esc(city===weatherCode?tr('Погода'):city)}</h2>
  ${name!==city&&name!==weatherCode?`<p>${esc(name)}</p>`:''}<span>${esc([weatherCode,iata].filter(Boolean).join(' / '))}</span></div>
  <button type="button" class="icon-button" data-action="close" aria-label="${tr('Закрыть')}">${toolbarIcon('close')}</button></header>
  ${weatherPanel(weatherCode,{full:true,detail:true,historical:panel.hasAttribute('data-weather-historical')})}`,'flight-weather',button);
 byId('flightWeatherTitle').focus();
}
const weatherCategoryHelp={
 VFR:'Условия для визуального полёта',MVFR:'Пограничные условия для визуального полёта',
 IFR:'Условия для полёта по приборам',LIFR:'Очень низкая видимость или нижняя граница облаков'
};
function weatherReportTiles(w){
 const {temperature,dewpoint,visibility,qnh}=weatherValues(w),number=(n,unit)=>Math.round(n*10)/10+' '+unit;
 const tile=(title,value,detail='',extra='')=>`<div class="weather-tile"><dt>${tr(title)}</dt><dd>${extra}<strong>${esc(value)}</strong>${detail?`<small>${esc(detail)}</small>`:''}</dd></div>`;
 const from=w.direction==='VRB'?tr('Переменное направление'):Number.isFinite(w.direction)&&w.speed!==0?tr('Откуда дует')+' '+String(w.direction).padStart(3,'0')+'°':'';
 const sector=w.variableSector?tr('Переменное направление')+' '+w.variableSector.replace('V','°–')+'°':'';
 const windDetail=[w.gust!==null?tr('Порывы')+' '+number(w.gust,'kt'):'',sector].filter(Boolean).join(' · ');
 const compass=Number.isFinite(w.direction)&&w.speed!==0?`<span class="weather-compass" aria-hidden="true"><span>${tr('С')}</span><i style="--bearing:${w.direction}deg">↑</i></span>`:'';
 const wind=[w.speed===0?tr('Штиль'):w.speed===null?'':number(w.speed,'kt'),from].filter(Boolean).join(' · ');
 const cloudText=w.clouds.map(({cover,base,type})=>[cover,tr(cloudCoverLabels[cover]||cover),base===null?'':number(base,'ft AGL'),type].filter((value,i,all)=>value&&!(i===1&&value===all[0])).join(' · ')).join(' / ');
 const ceiling=Number.isFinite(w.ceiling)?number(w.ceiling,'ft AGL'):w.ceiling===Infinity?tr('Значимая нижняя граница отсутствует'):'';
 const tiles=[
  wind||windDetail?tile('Ветер',wind||windDetail,wind?windDetail:'',compass):'',
  w.visibilityMeters!==null?tile('Видимость',visibility):'',
  cloudText||ceiling?tile('Облачность',ceiling||cloudText,ceiling?cloudText:''):'',
  w.qnh!==null?tile('QNH',qnh,tr('Давление на уровне моря')):'',
  w.temp!==null||w.dewpoint!==null?tile(w.temp===null?'Точка росы':'Температура',w.temp===null?dewpoint:temperature,w.temp!==null&&w.dewpoint!==null?tr('Точка росы')+' · '+dewpoint:''):'',
  w.wx&&w.wx!=='NSW'?tile('Погодные явления',describeWeather(w.wx),w.wx):''
 ].filter(Boolean);
 return tiles.length?`<dl class="weather-tile-grid">${tiles.join('')}</dl>`:'';
}
function weatherForecastTimeline(code,taf){
 if(!taf||taf.nil||taf.cancelled)return '';
 const end=weatherEpoch(taf.validTimeTo),start=weatherEpoch(taf.validTimeFrom);
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)return '';
 const rawPeriods=/\b\d{4}\/\d{4}\b/.test(taf.rawTAF||'')?rawForecastPeriods(taf.rawTAF,start,end,true):[];
 const source=rawPeriods.length&&rawPeriods.length===taf.fcsts?.length?rawPeriods:taf.fcsts||[];
 const periods=source.map(period=>({period,from:weatherEpoch(period.timeFrom),to:weatherEpoch(period.timeTo),change:String(period.fcstChange||'')}))
  .filter(({from,to})=>Number.isFinite(from)&&Number.isFinite(to)&&to>from&&from<end&&to>start).sort((a,b)=>a.from-b.from);
 const items=periods.map(({period,from,to,change},index)=>{
  const probability=weatherNumber(period.probability)??Number(/PROB(30|40)/.exec(change)?.[1]||0);
  const temporary=change.includes('TEMPO'),gradual=change==='BECMG';
  const label=[temporary?tr('Временно'):gradual?tr('Постепенный переход'):/^(FM|FROM)/.test(change)?tr('С указанного времени'):probability?'':tr('Преобладающие условия'),probability?tr('Вероятность')+' '+probability+'%':''].filter(Boolean).join(' · ');
  const next=temporary||gradual||probability?null:periods.slice(index+1).find(p=>/^(FM|FROM)/.test(p.change));
  const w=decodeAviationWeather(period),{wind,visibility}=weatherValues(w),condition=weatherCondition(w);
  const summary=[w.wx||w.clouds.length||w.cavok?condition.label:'',wind==='—'?'':tr('Ветер')+' '+wind,visibility==='—'?'':tr('Видимость')+' '+visibility,Number.isFinite(w.ceiling)?tr('Нижняя граница')+' '+w.ceiling+' ft AGL':''].filter(Boolean);
  return `<li><div><strong>${esc(label)}</strong><small>${esc(weatherStamp(code,Math.max(start,from)))} – ${esc(weatherStamp(code,Math.min(end,to,next?.from??end)))}</small></div>
   ${summary.length?`<p>${esc(summary.join(' · '))} ${weatherCategoryHTML(w)}</p>`:`<p>${tr('Условия не указаны')}</p>`}</li>`;
 });
 return items.length?`<section class="weather-timeline"><h3>TAF · ${tr('Прогноз')}</h3>
  <p class="weather-stamp">${tr('Срок действия')} · ${esc(weatherStamp(code,start))} – ${esc(weatherStamp(code,end))}${end<=Date.now()?' · '+tr('Срок прогноза истёк'):''}</p>
  <ol>${items.join('')}</ol></section>`:'';
}
function renderWeatherReport(code,metar,taf,entry,status,historical){
 const key='metar:'+code,loading=aviationWeather.inflight.has(key)||aviationWeather.pending.has(key),failed=aviationWeather.failures.has(key);
 const quality=[status==='stale'?'Устаревшие данные':status==='aging'?'Устаревающие данные':'',entry.metarUntrusted?'Время сводки недостоверно':failed||entry.metarUnavailable?'Нет обновления. Показан кеш.':''].filter(Boolean).map(tr);
 const {label,icon}=metar?weatherCondition(metar):{};
 const age=metar?Math.max(0,Math.floor((Date.now()-metar.observedAt)/60000)):null;
 const observation=metar?`<div class="weather-report-hero"><div class="weather-report-reading"><span class="weather-icon" aria-hidden="true">${icon}</span>
   ${metar.temp===null?'':`<strong>${weatherValues(metar).temperature}</strong>`}<span>${esc(label)}</span></div>
   ${metar.category?`<div class="weather-report-category">${weatherCategoryHTML(metar)} <span>${tr(weatherCategoryHelp[metar.category])}</span></div>`:''}
   <p class="weather-stamp">${tr('Наблюдение')} · ${esc(weatherStamp(code,metar.observedAt))} · ${tr('{minutes} мин назад').replace('{minutes}',age)}</p>
   ${quality.length?`<p class="weather-report-quality" role="status">${quality.join(' · ')}</p>`:''}</div>`:
  `<div class="weather-report-empty">${renderRouteWeather(code,null,entry,status,historical)}</div>`;
 const rawMetar=entry.metar?.rawOb,rawTaf=entry.taf?.rawTAF;
 return `<section class="weather-report-observation">
   <header class="weather-heading"><small>METAR / SPECI${historical?' · '+tr('Текущая погода, не на дату рейса'):''}</small>
   <button type="button" data-weather-refresh="${esc(code)}" aria-label="${tr('Обновить погоду')}" ${loading?'aria-busy="true"':''}>↻</button></header>
   ${observation}${metar?weatherReportTiles(metar):''}</section>
   ${weatherForecastTimeline(code,taf)||(taf?.cancelled?`<p class="muted">TAF · ${tr('Прогноз отменён')}</p>`:'')}
   <details class="weather-details"><summary>${tr('Исходные сводки')} · METAR / SPECI / TAF</summary>
    ${rawMetar?`<h3>METAR / SPECI</h3><pre>${esc(rawMetar)}</pre>`:''}
    ${rawTaf?`<h3>TAF</h3><pre>${esc(rawTaf)}</pre>`:''}
    ${rawMetar||rawTaf?`<div class="controls"><button type="button" data-weather-copy="${esc(code)}">${tr('Копировать METAR/TAF')}</button></div>`:`<p class="muted">${tr('Данные недоступны')}</p>`}
    <small class="muted">NOAA / Aviation Weather Center · ${tr('Только для виртуальных полётов')}</small>
   </details>`;
}
function renderWeatherPanel(node){
 const placeholder=node.hasAttribute('data-weather-placeholder'),code=node.dataset.weatherCode,entry=aviationWeather.get(code),full=node.hasAttribute('data-weather-full'),route=node.hasAttribute('data-weather-route'),historical=node.hasAttribute('data-weather-historical');
 const identity=entry.metar&&weatherIdentity(entry.metar,'metar'),decoded=identity?.valid?decodeAviationWeather(entry.metar):null,metar=decoded&&!decoded.nil?decoded:null;
 const at=node.hasAttribute('data-weather-at')?Number(node.dataset.weatherAt):Date.now(),taf=entry.taf&&weatherIdentity(entry.taf,'taf').valid?normalizeForecast(entry.taf):null,forecast=forecastAt(taf,at),status=observationStatus(metar?.observedAt);
 const empty='<small class="muted">'+tr(placeholder?'Погода будет доступна после выбора аэропорта':'Данные недоступны')+'</small>';
 let html='';
 if(route){
  html=renderRouteWeather(code,metar,entry,status,historical,!!node.closest('main[data-page="home"]'));
 }else if(node.hasAttribute('data-weather-detail')){
  html=renderWeatherReport(code,metar,taf,entry,status,historical);
 }else{
  html='<section class="weather-observation"><header class="weather-heading"><small>'+(code?esc(code)+' · ':'')+'METAR / SPECI'+(historical?' · '+tr('Текущая погода, не на дату рейса'):'')+'</small>'+(code?'<button type="button" data-weather-refresh="'+esc(code)+'" aria-label="'+tr('Обновить погоду')+'">↻</button>':'')+'</header>';
  html+=metar?weatherConditionsHTML(metar,false):empty;
  html+='<small class="weather-stamp">'+tr('Наблюдение')+': '+esc(weatherStamp(code,metar?.observedAt))+'</small>';
  if(metar&&status!=='current')html+='<small class="'+(status==='stale'?'late':'weather-aging')+'">'+tr(status==='aging'?'Устаревающие данные':'Устаревшие данные')+'</small>';
  if(entry.metarUntrusted)html+='<small class="late">'+tr('Время сводки недостоверно')+'</small>';
  if(aviationWeather.failures.has('metar:'+code)||entry.metarUnavailable&&metar)html+='<small class="muted">'+tr('Нет обновления. Показан кеш.')+'</small>';
  html+='</section>';
  if(!node.hasAttribute('data-weather-observation-only')&&(full||node.hasAttribute('data-weather-forecast')||node.hasAttribute('data-weather-at'))){
   html+='<section class="weather-forecast"><small>TAF · '+tr('Прогноз')+'</small><small class="weather-stamp">'+tr('Срок действия')+': '+esc(weatherStamp(code,weatherEpoch(taf?.validTimeFrom)))+' — '+esc(weatherStamp(code,weatherEpoch(taf?.validTimeTo)))+'</small>';
   if(placeholder)html+=empty;
   else if(historical)html+='<small class="muted">'+tr('Текущий прогноз, не на дату рейса')+'</small>'+(forecastAt(taf,Date.now())?weatherConditionsHTML(forecastAt(taf,Date.now()).conditions,false):'<small>'+tr('Данные недоступны')+'</small>');
   else html+=forecast?weatherConditionsHTML(forecast.conditions,false)+forecast.alternatives.map(p=>'<div class="weather-alternative"><small>'+esc(p.label)+'</small>'+weatherConditionsHTML(p.conditions,false)+'</div>').join(''):'<small class="muted">'+tr(taf?.cancelled?'Прогноз отменён':'Прогноз на это время недоступен')+'</small>';
   html+='</section>';
  }
  if(!placeholder){
   html+='<details class="weather-details"><summary>'+tr('Подробная информация')+'</summary>';
   if(metar)html+=weatherConditionsHTML(metar,true);
   html+='<small class="weather-stamp">METAR · '+tr('Обновлено')+': '+esc(weatherStamp(code,entry.metarFetchedAt))+'</small><small class="weather-stamp">TAF · '+tr('Обновлено')+': '+esc(weatherStamp(code,entry.tafFetchedAt))+'</small><small class="weather-stamp">TAF · '+tr('Выпущен')+': '+esc(weatherStamp(code,weatherEpoch(taf?.issueTime)))+'</small>';
   if(forecast)html+='<small>'+tr(!historical&&node.hasAttribute('data-weather-at')?'Прогноз на время рейса':'Прогноз на текущее время')+': '+esc(weatherStamp(code,at))+'</small>';
   html+='<p>METAR / SPECI</p><pre>'+esc(entry.metar?.rawOb||tr('Данные недоступны'))+'</pre><p>TAF</p><pre>'+esc(taf?.rawTAF||tr('Данные недоступны'))+'</pre>';
   for(const p of taf?.fcsts||[])html+='<div class="weather-taf-period"><small>'+esc([p.fcstChange,p.probability?p.probability+'%':'',weatherStamp(code,weatherEpoch(p.timeFrom)),weatherStamp(code,weatherEpoch(p.timeTo))].filter(Boolean).join(' · '))+'</small>'+weatherConditionsHTML(decodeAviationWeather(p),true)+'</div>';
   html+='<div class="controls"><button type="button" '+(entry.metar?.rawOb||taf?.rawTAF?'':'disabled ')+'data-weather-copy="'+esc(code)+'">'+tr('Копировать METAR/TAF')+'</button></div><small class="muted">NOAA / Aviation Weather Center · '+tr('Только для виртуальных полётов')+'</small></details>';
  }
 }
 if(node.weatherMarkup===html)return;
 const opened=node.querySelector('details')?.open,active=document.activeElement;
 const focus=node.contains(active)&&['summary','[data-weather-refresh]','[data-weather-copy]'].find(selector=>active.matches(selector));
 node.innerHTML=html;node.weatherMarkup=html;
 if(opened&&node.querySelector('details'))node.querySelector('details').open=true;
 if(focus)node.querySelector(focus)?.focus({preventScroll:true});
}
function updateWeatherPanels(){document.querySelectorAll('[data-weather-code],[data-weather-placeholder]').forEach(renderWeatherPanel);}
function activeWeatherCodes(){
 const active=dashboardFlight(summaryFlights()).flight,leg=active&&displayRouteLeg(active);
 const codes=leg?[leg.dep,leg.arr,alternate(active)]:[];
 // Only the route being edited and airport/flight details currently shown. The catalog has no weather nodes.
 codes.push(...[...document.querySelectorAll(byId('dialog').open?'#dialog [data-weather-code]':'#main [data-weather-code]')].map(n=>n.dataset.weatherCode));
 return [...new Set(codes)].filter(Boolean);
}
function mountWeatherPanels(){const pending=aviationWeather.ensure(activeWeatherCodes());updateWeatherPanels();return pending;}
function flightWeatherPanels(f,shownCodes){
 const leg=displayRouteLeg(f),t=flightTimes(leg),root=flightTimes(f),historical=flown(f)||f.status==='Отменен';
 const arrival=leg.arr===f.arr&&Number.isFinite(t.estimatedArrival)?t.estimatedArrival:root.scheduledArrival;
 const other=[[f.dep,root.scheduledDeparture],[f.arr,arrival],[alternate(f),null]].filter(([code],i,all)=>code&&!shownCodes.includes(code)&&all.findIndex(c=>c[0]===code)===i);
 return other.length?'<div class="flight-weather-grid">'+other.map(([code,at])=>weatherPanel(code,{full:true,at:historical?null:at,historical})).join('')+'</div>':'';
}
function bindPlannerWeather(form){
 let key='',timer;
 const update=()=>{
  const fields=form.elements,dep=resolveAirportInput(fields.dep.value),arr=resolveAirportInput(fields.arr.value);
  const t=flightTimes({date:parseDisplayDate(fields.date.value),std:parseFlightTime(fields.std.value),sta:parseFlightTime(fields.sta.value),staDate:parseDisplayDate(fields.staDate.value)});
  const next=[dep,arr,t.scheduledDeparture,t.scheduledArrival,fields.status.value].join('|');if(next===key)return;key=next;
  const historical=fields.status.value==='Выполнен';
  byId('plannerWeather').innerHTML=weatherPanel(dep,{at:t.scheduledDeparture,historical,placeholder:true,observationOnly:true})+weatherPanel(arr,{at:t.scheduledArrival,historical,placeholder:true,observationOnly:true});mountWeatherPanels();
 };
 form.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{if(form.isConnected)update();},300);});form.addEventListener('change',update);
 const closed=()=>{if(form.isConnected&&byId('dialog').open)return;clearTimeout(timer);byId('dialog').removeEventListener('close',closed);};byId('dialog').addEventListener('close',closed);update();
}
function refreshAviationWeather(force=false){aviationWeather.ensure(activeWeatherCodes(),force);updateWeatherPanels();}
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-weather-refresh],[data-weather-copy]');if(!button)return;event.preventDefault();event.stopPropagation();
 if(button.dataset.weatherRefresh){button.disabled=true;await aviationWeather.ensure([button.dataset.weatherRefresh],true);if(button.isConnected)button.disabled=false;}
 if(button.dataset.weatherCopy){const entry=aviationWeather.get(button.dataset.weatherCopy),text=[entry.metar?.rawOb,entry.taf?.rawTAF].filter(Boolean).join('\n\n');try{if(window.webkit?.messageHandlers?.copyWeather)window.webkit.messageHandlers.copyWeather.postMessage(text);else if(window.flightDeckWeather?.copy)await window.flightDeckWeather.copy(text);else await navigator.clipboard.writeText(text);notice(tr('Скопировано'));}catch{notice(tr('Не удалось скопировать'));}}
},true);
// One lightweight due-time check; no per-airport timers or blind forced refreshes.
setInterval(()=>refreshAviationWeather(),60000);
window.addEventListener('online',()=>refreshAviationWeather());

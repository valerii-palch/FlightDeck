const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({setTimeout,Date,Promise,Map,Set});
vm.runInContext(fs.readFileSync('FlightDesk/weather.js','utf8').split('async function requestAviationWeather')[0]+`globalThis.api={decodeAviationWeather,flightCategory,forecastAt,AviationWeatherService,weatherPolicy,weatherIdentity,observationStatus,weatherDayTime,normalizeForecast};`,context);
const {decodeAviationWeather:decode,flightCategory:category,forecastAt:forecast,AviationWeatherService:Service}=context.api;
test('flight category thresholds require both visibility and a known ceiling',()=>{
 const sm=1609.344;
 for(const [vis,ceil,expected] of [[6,3001,'VFR'],[5,9000,'MVFR'],[6,3000,'MVFR'],[3,1000,'MVFR'],[2.99,3000,'IFR'],[6,999,'IFR'],[1,500,'IFR'],[.99,5000,'LIFR'],[6,499,'LIFR']])assert.equal(category(vis*sm,ceil),expected);
 for(const v of [null,NaN])assert.equal(category(v,Infinity),null);
 assert.equal(category(10000,null),null);
 assert.equal(decode({rawOb:'METAR UUEE 021200Z 00000KT CAVOK M02/M05 Q1020'}).category,'VFR');
 assert.equal(decode({rawOb:'METAR UUEE 021200Z 18005MPS 0500 VV/// M02/M05 Q1020'}).category,null);
});
test('METAR/SPECI parsing covers metric/SM visibility, VRB, gusts, pressure and cloud layers',()=>{
 const w=decode({rawOb:'SPECI UUEE 021200Z 24005G12MPS 180V280 1500 -SN BKN004 OVC020 M02/M05 Q1003',obsTime:1796212800});
 assert.equal(w.temp,-2);assert.equal(w.dewpoint,-5);assert.equal(w.qnh,1003);assert.equal(w.direction,240);assert.ok(Math.abs(w.speed-9.719)<.01);assert.ok(Math.abs(w.gust-23.326)<.01);
 assert.equal(w.variableSector,'180V280');assert.equal(w.visibilityMeters,1500);assert.equal(w.ceiling,400);assert.equal(w.category,'LIFR');assert.equal(w.wx,'-SN');
 const us=decode({rawOb:'METAR KJFK 021251Z VRB05G10KT 1 1/2SM BR SCT010 BKN020 05/02 A2992'});
 assert.equal(us.direction,'VRB');assert.equal(us.visibilityMeters,1.5*1609.344);assert.ok(Math.abs(us.qnh-1013.2)<.1);assert.equal(us.ceiling,2000);assert.equal(us.category,'IFR');
 assert.equal(decode({rawOb:'METAR UUEE 021200Z 00000KT 9999 NSC 05/02 Q1020'}).visibilityMeters,10000);
 assert.equal(decode({visib:'10+',clouds:[{cover:'SCT',base:5000}]}).category,'VFR');
 assert.equal(decode({visib:'M1/4',clouds:[{cover:'OVC',base:200}]}).category,'LIFR');
 assert.equal(decode({}).category,null);assert.equal(decode({temp:null}).temp,null);
});
test('TAF validity and temporary/probabilistic periods remain distinct from prevailing conditions',()=>{
 const start=Date.parse('2026-12-02T00:00Z')/1000;
 const taf={validTimeFrom:start,validTimeTo:start+86400,fcsts:[
  {timeFrom:start,timeTo:start+86400,wdir:180,wspd:10,visib:6,clouds:[{cover:'SCT',base:4000}]},
  {timeFrom:start+3600,timeTo:start+7200,fcstChange:'TEMPO',visib:1,clouds:[{cover:'BKN',base:400}]},
  {timeFrom:start+7200,timeTo:start+14400,timeBec:start+10800,fcstChange:'BECMG',visib:2,clouds:[{cover:'BKN',base:800}]}
 ]};
 assert.equal(forecast(taf,(start-1)*1000),null);assert.equal(forecast(taf,(start+86400)*1000),null);
 let f=forecast(taf,(start+4000)*1000);assert.equal(f.conditions.category,'VFR');assert.equal(f.alternatives[0].conditions.category,'LIFR');
 f=forecast(taf,(start+8000)*1000);assert.equal(f.conditions.category,'VFR');assert.equal(f.alternatives[0].label,'BECMG');
 f=forecast(taf,(start+12000)*1000);assert.equal(f.conditions.category,'IFR');assert.equal(f.conditions.speed,10);
});
const {weatherIdentity:identity,observationStatus:age,weatherDayTime:daytime,normalizeForecast:normalize,weatherPolicy:policy}=context.api;
const epoch=Date.parse('2027-01-01T00:02:00Z');
const metar=(time=epoch,extra={})=>({icaoId:'UUEE',obsTime:time/1000,rawOb:'METAR UUEE '+new Date(time).toISOString().slice(8,10)+new Date(time).toISOString().slice(11,13)+new Date(time).toISOString().slice(14,16)+'Z 00000KT CAVOK M02/M05 Q1020',...extra});
test('observation freshness uses UTC observation time, exact 90/180 minute and +5 minute boundaries',()=>{
 for(const [minutes,expected]of [[0,'current'],[90,'current'],[90.001,'aging'],[180,'aging'],[180.001,'stale'],[-5,'current'],[-5.001,'untrusted']])assert.equal(age(epoch-minutes*60000,epoch),expected);
 assert.equal(age(NaN,epoch),'untrusted');assert.equal(policy.metarInterval,1800000);assert.equal(policy.tafInterval,3600000);
});
test('DDHHMMZ infers month and year rollover; SPECI COR AUTO NIL keep identity, no fabricated values',()=>{
 const raw={rawOb:'SPECI COR UUEE 312359Z AUTO VRB02KT 9999 FEW020 M02/// Q1000 COR'};
 const id=identity(raw,'metar',epoch);assert.equal(id.id,'UUEE');assert.equal(id.stamp,Date.parse('2026-12-31T23:59Z'));assert.ok(id.valid);assert.equal(id.revision,2);
 assert.equal(identity({...raw,icaoId:'KJFK'},'metar',epoch).valid,false);
 assert.equal(identity(metar(epoch+6*60000),'metar',epoch).valid,false);
 assert.equal(daytime('010010',Date.parse('2026-12-31T23:59Z')),Date.parse('2027-01-01T00:10Z'));
 assert.equal(daytime('280030',Date.parse('2027-03-01T00:01Z')),Date.parse('2027-02-28T00:30Z'));
 assert.ok(Number.isNaN(daytime('322359',epoch)));
 const missing=decode({rawOb:'METAR UUEE 010000Z NIL'},epoch);assert.ok(missing.nil);for(const key of ['temp','dewpoint','speed','gust','qnh','category'])assert.equal(missing[key],null);
 assert.equal(decode(raw,epoch).dewpoint,null);assert.equal(decode({temp:' '}).temp,null);
 assert.equal(decode({rawOb:'00000KT M1SM SKC 10/05 Q1000'}).category,'LIFR');
 assert.equal(decode({rawOb:'00000KT P5SM SKC 10/05 Q1000'}).category,'VFR');
});
test('all condition units and missing values retain their meaning',()=>{
 const calm=decode({rawOb:'METAR UUEE 010000Z 00000KT CAVOK 00/M01 Q0998'});assert.equal(calm.direction,0);assert.equal(calm.speed,0);assert.equal(calm.gust,null);assert.equal(calm.temp,0);assert.equal(calm.qnh,998);
 const kmh=decode({rawOb:'METAR UUEE 010000Z 09036G54KMH 0800 VV002 M10/M15 Q1000'});assert.ok(Math.abs(kmh.speed-19.438)<.01);assert.equal(kmh.category,'LIFR');
 assert.equal(decode({rawOb:'METAR UUEE 010000Z /////KT //// ////// /// Q////'}).visibilityMeters,null);
 assert.equal(decode({rawOb:'METAR KJFK 010000Z 18005KT P6SM SCT030 10/05 A3000'}).ceiling,Infinity);
 for(const cover of ['BKN','OVC','VV'])assert.equal(decode({rawOb:'18005KT 9999 '+cover+'005 10/05 Q1000'}).category,'IFR');
});
test('raw TAF handles AMD/COR, FM, BECMG, TEMPO, PROB30/40, month rollover and cancellation',()=>{
 const raw='TAF AMD UUEE 312330Z 0100/0206 18010KT 9999 SCT030 TEMPO 0100/0102 1000 BKN004 PROB30 TEMPO 0101/0103 0500 FG BKN002 BECMG 0102/0104 4000 BKN010 FM010600 24015G25KT 9999 SCT040 PROB40 0107/0109 2000 SN BKN006';
 const taf=normalize({icaoId:'UUEE',rawTAF:raw},epoch);assert.equal(weatherEpochForTest(taf.validTimeFrom),Date.parse('2027-01-01T00:00Z'));
 let f=forecast(taf,Date.parse('2027-01-01T01:30Z'));assert.equal(f.conditions.category,'VFR');assert.equal(f.alternatives.length,2);assert.ok(f.alternatives.some(p=>p.label.includes('30')));
 f=forecast(taf,Date.parse('2027-01-01T03:00Z'));assert.ok(f.alternatives.some(p=>p.label==='BECMG'));assert.equal(f.conditions.category,'VFR');
 f=forecast(taf,Date.parse('2027-01-01T05:00Z'));assert.equal(f.conditions.category,'IFR');assert.equal(f.conditions.speed,10);
 f=forecast(taf,Date.parse('2027-01-01T07:30Z'));assert.equal(f.conditions.speed,15);assert.equal(f.conditions.gust,25);assert.equal(f.conditions.category,'VFR');assert.ok(f.alternatives[0].label.includes('40'));
 assert.equal(forecast({...taf,rawTAF:'TAF UUEE 010000Z CNL'},epoch),null);
 assert.equal(forecast(taf,Date.parse('2027-01-02T06:00Z')),null);
});
function weatherEpochForTest(value){return typeof value==='number'?value*1000:Date.parse(value);}
test('an old issue remains usable throughout TAF validity; amendments and cancellation replace earlier revisions',async()=>{
 let now=epoch+12*3600000,record={icaoId:'UUEE',issueTime:epoch/1000,validTimeFrom:epoch/1000,validTimeTo:epoch/1000+86400,rawTAF:'TAF UUEE 010002Z 0100/0200 00000KT CAVOK'};
 const service=new Service({now:()=>now,delay:async()=>{},request:async p=>p==='taf'?[record]:[]});await service.ensure(['UUEE']);assert.ok(forecast(service.get('UUEE').taf,now));
 record={...record,rawTAF:'TAF AMD UUEE 010002Z 0100/0200 18010KT 2000 BKN008'};await service.ensure(['UUEE'],true);assert.ok(service.get('UUEE').taf.rawTAF.includes('AMD'));
 record={...record,rawTAF:'TAF UUEE 010002Z 0100/0200 00000KT CAVOK'};await service.ensure(['UUEE'],true);assert.ok(service.get('UUEE').taf.rawTAF.includes('AMD'));
 record={...record,issueTime:(epoch+3600000)/1000,rawTAF:'TAF COR UUEE 010102Z CNL'};await service.ensure(['UUEE'],true);assert.equal(forecast(service.get('UUEE').taf,now),null);
});
test('per-product cadence, deduplication, observed-time ordering, ICAO and future guards, persistent offline cache',async()=>{
 let now=epoch,calls=[],offline=false,record=metar(),text='';const storage={getItem:()=>text,setItem:(k,v)=>{assert.equal(k,'flightdeck.weather.v1');text=v;}};
 const service=new Service({storage,now:()=>now,delay:async()=>{},request:async(product,ids)=>{calls.push([product,ids]);if(offline)throw Error('offline');return product==='metar'?[record]:[];}});
 await Promise.all([service.ensure(['UUEE','UUEE','KJFK']),service.ensure(['UUEE'])]);assert.equal(calls.length,2);assert.equal(service.get('KJFK').metar,null);
 now+=30*60000;await service.ensure(['UUEE']);assert.equal(calls.length,3);assert.equal(calls[2][0],'metar');
 record=metar(epoch-3600000);await service.ensure(['UUEE'],true);assert.equal(service.get('UUEE').metar.obsTime,epoch/1000);
 record=metar(now+6*60000);await service.ensure(['UUEE'],true);assert.ok(service.get('UUEE').metarUntrusted);assert.equal(service.get('UUEE').metar.obsTime,epoch/1000);
 record=metar(now,{rawOb:'METAR KJFK 010032Z 00000KT CAVOK'});await service.ensure(['UUEE'],true);assert.equal(service.get('UUEE').metar.obsTime,epoch/1000);
 const restored=new Service({storage,now:()=>now});assert.equal(restored.get('UUEE').metar.obsTime,epoch/1000);
 now+=61*60000;offline=true;await service.ensure(['UUEE']);const failed=calls.length;assert.ok(service.failures.has('metar:UUEE'));await service.ensure(['UUEE']);assert.equal(calls.length,failed);assert.equal(service.get('UUEE').metar.obsTime,epoch/1000);
 now+=60000;await service.ensure(['UUEE']);assert.equal(calls.length,failed+2);const retry=service.retry.get('metar:UUEE');assert.equal(retry.next,now+120000);
 offline=false;record=metar(now);await service.ensure(['UUEE'],true);assert.ok(!service.failures.has('metar:UUEE'));assert.ok(!text.includes('cloudSnapshot'));
});
test('batch size and bounded exponential retry avoid request storms without background timers',async()=>{
 let now=epoch,calls=0;const service=new Service({now:()=>now,delay:async()=>{},request:async(p,ids)=>{assert.ok(ids.length<=25);calls++;throw Error('offline');}});
 for(const delta of [0,60000,120000,240000]){now+=delta;await service.ensure(['UUEE']);}
 assert.equal(calls,8);const before=calls;now+=60000;await service.ensure(['UUEE']);assert.equal(calls,before);
 now+=3600000;await service.ensure(['UUEE']);assert.equal(calls,before+2);
 const ids=Array.from({length:60},(_,i)=>'AA'+String.fromCharCode(65+Math.floor(i/26))+String.fromCharCode(65+i%26));await service.ensure(ids);assert.ok(calls>before+2);
});

test('raw-only cached observation keeps its resolved month across a later restart',async()=>{
 let now=Date.parse('2026-12-31T23:59Z'),text='';const storage={getItem:()=>text,setItem:(k,v)=>text=v};
 const service=new Service({storage,now:()=>now,delay:async()=>{},request:async p=>p==='metar'?[{icaoId:'UUEE',rawOb:'METAR UUEE 312350Z 00000KT CAVOK 00/M01 Q1000'}]:[]});await service.ensure(['UUEE']);
 now=Date.parse('2027-01-31T23:59Z');const restored=new Service({storage,now:()=>now});assert.equal(identity(restored.get('UUEE').metar,'metar',now).stamp,Date.parse('2026-12-31T23:50Z'));assert.equal(age(identity(restored.get('UUEE').metar,'metar',now).stamp,now),'stale');
});

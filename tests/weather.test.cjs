const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({setTimeout,Date,Promise,Map,Set});
vm.runInContext(fs.readFileSync('FlightDesk/weather.js','utf8').split('async function requestAviationWeather')[0]+`globalThis.api={decodeAviationWeather,flightCategory,forecastAt,AviationWeatherService};`,context);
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
test('cache deduplicates batches, preserves offline data, keeps unavailable distinct, expires and persists outside journals',async()=>{
 let now=1800000000000,calls=[],offline=false;const storage={text:'',getItem(){return this.text;},setItem(k,v){assert.equal(k,'flightdeck.weather.v1');this.text=v;}};
 const service=new Service({storage,now:()=>now,delay:async()=>{},request:async(product,ids)=>{
  calls.push([product,ids]);if(offline)throw Error('offline');return product==='metar'?[{icaoId:'UUEE',rawOb:'UUEE',obsTime:now/1000}]:[];
 }});
 await Promise.all([service.ensure(['UUEE','UUEE','BAD','KJFK']),service.ensure(['UUEE'])]);
 assert.equal(service.get('UUEE').metar.rawOb,'UUEE');assert.equal(service.get('KJFK').metar,null);assert.equal(calls.length,2);
 const count=calls.length;await service.ensure(['UUEE']);assert.equal(calls.length,count);
 const restored=new Service({storage});assert.equal(restored.get('UUEE').metar.rawOb,'UUEE');
 now+=901000;offline=true;await service.ensure(['UUEE']);assert.equal(service.get('UUEE').metar.rawOb,'UUEE');assert.ok(service.failures.has('UUEE'));
 assert.ok(!storage.text.includes('cloudSnapshot'));const failed=calls.length;await service.ensure(['UUEE']);assert.equal(calls.length,failed);
 offline=false;await service.ensure(['UUEE'],true);assert.ok(!service.failures.has('UUEE'));
 const ids=Array.from({length:60},(_,i)=>'AA'+String.fromCharCode(65+Math.floor(i/26))+String.fromCharCode(65+i%26));await service.ensure(ids);
 assert.ok(calls.every(([,ids])=>ids.length<=25));
});

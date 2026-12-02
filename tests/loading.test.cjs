const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context=vm.createContext({});
vm.runInContext(`const fleet=[{tail:'RA-73709'},{tail:'RA-73155'},{tail:'RA-73132'}];`+fs.readFileSync('FlightDesk/aircraft.js','utf8')+fs.readFileSync('FlightDesk/planning.js','utf8')+`
 globalThis.api={fleet,suggestedLoadPercent,suggestedPassengers,suggestedPayload,generatedAircraftLoad,aircraftWeights};`,context);
const {fleet,suggestedLoadPercent:percent,suggestedPassengers:pax,suggestedPayload:payload,generatedAircraftLoad:load,aircraftWeights:weights}=context.api;
const seeded=()=>{let seed=1234567;return ()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);};
test('all local arrival boundaries and inclusive uniform integer percentage endpoints',()=>{
 for(const t of ['00:00','00:59','06:00','12:59','19:00','23:59']){
  assert.equal(percent(t,()=>0),80);assert.equal(percent(t,()=>.999999),100);
 }
 for(const t of ['01:00','05:59','13:00','18:59']){
  let draws=[.049999,0];assert.equal(percent(t,()=>draws.shift()),20);
  draws=[0,.999999];assert.equal(percent(t,()=>draws.shift()),50);
  draws=[.05,0];assert.equal(percent(t,()=>draws.shift()),51);
  draws=[.95,.999999];assert.equal(percent(t,()=>draws.shift()),100);
 }
 for(const t of ['', '24:00', '00:99','garbage'])assert.equal(percent(t),null);
 assert.equal(pax(183,'06:00',()=>0),146);assert.equal(pax(316,'19:00',()=>.999999),316);
});
test('5/95 split and uniform percentages over a deterministic large sample',()=>{
 const random=seeded(),buckets=Array(101).fill(0),N=200000;
 for(let i=0;i<N;i++)buckets[percent('13:00',random)]++;
 const low=buckets.slice(20,51).reduce((a,b)=>a+b,0)/N;
 assert.ok(low>.048&&low<.052,String(low));
 for(let p=20;p<=50;p++)assert.ok(buckets[p]>250&&buckets[p]<400);
 for(let p=51;p<=100;p++)assert.ok(buckets[p]>3500&&buckets[p]<4100);
 const peak=Array(101).fill(0);for(let i=0;i<N;i++)peak[percent('00:59',random)]++;
 for(let p=80;p<=100;p++)assert.ok(peak[p]>9000&&peak[p]<10050);
});
test('individual 10–23 kg baggage and commercial 0–30% are recomputed including zero passengers',()=>{
 assert.deepEqual(JSON.parse(JSON.stringify(payload(0,183,11548))),{baggageKg:0,cargoKg:0});
 assert.equal(payload(10,183,11548,()=>0).baggageKg,100);
 const high=payload(10,183,11548,()=>.999999);assert.equal(high.baggageKg,230);assert.equal(high.cargoKg,69);
 for(let pax=1;pax<30;pax++){const w=payload(pax,183,11548,()=>.999999);assert.ok(w.cargoKg<=w.baggageKg*.3);}
 let draws=[0,.999999,.5,.5];const different=payload(3,183,11548,()=>draws.shift());assert.equal(different.baggageKg,50);assert.equal(different.cargoKg,7);
});
test('fleet specifications provide payload, ZFW, TOW and LW without changing inputs',()=>{
 for(const a of fleet){
  const values={pax:a.capacity,baggageKg:a.capacity*23,cargoKg:0,takeoffFuelKg:10000,landingFuelKg:5000},before=JSON.stringify(values),w=weights(a,values);
  assert.equal(w.payloadKg,a.capacity*(a.passengerKg+23));assert.equal(w.zfwKg,a.emptyKg+w.payloadKg);assert.equal(w.takeoffKg,w.zfwKg+10000);assert.equal(w.landingKg,w.zfwKg+5000);
  assert.equal(JSON.stringify(values),before);
  assert.equal(weights(a,{pax:0,baggageKg:0,cargoKg:0}).takeoffKg,null);
  assert.equal(weights(a,{pax:null,baggageKg:0,cargoKg:0}).zfwKg,null);
  for(let i=0;i<1000;i++){const generated=load(a,a.capacity);assert.equal(weights(a,{pax:a.capacity,...generated}).warnings.length,0);}
  const bad=weights(a,{pax:a.capacity+1,baggageKg:a.maxCargoKg,cargoKg:1,takeoffFuelKg:a.maxFuelKg+1,landingFuelKg:a.maxFuelKg});
  assert.ok(['PAX','CARGO','MZFW','FUEL','MTOW','MLW'].every(k=>bad.warnings.some(w=>w.key===k)));
 }
 assert.deepEqual(Array.from(fleet,a=>a.capacity),[183,316,402]);
});
test('fuel mass keeps explicit zero distinct from missing data and respects capacity boundaries',()=>{
 for(const a of fleet){
  const base={pax:0,baggageKg:0,cargoKg:0};
  assert.equal(weights(a,{...base,takeoffFuelKg:null,landingFuelKg:''}).takeoffKg,null);
  assert.equal(weights(a,{...base,takeoffFuelKg:0,landingFuelKg:0}).takeoffKg,a.emptyKg);
  assert.ok(!weights(a,{...base,takeoffFuelKg:a.maxFuelKg}).warnings.some(w=>w.key==='FUEL'));
  assert.ok(weights(a,{...base,takeoffFuelKg:a.maxFuelKg+1}).warnings.some(w=>w.key==='FUEL'));
  assert.ok(weights(a,{...base,landingFuelKg:-1}).warnings.some(w=>w.key==='FUEL'));
 }
});
test('aircraft groups retain simulator, limits, fuel and equipment specifications',()=>{
 fleet.forEach((a,i)=>a.seats=[[167,0,16],[264,24,28],[324,48,30]][i]);
 const groups=vm.runInContext('fleet.map(aircraftSpecificationGroups)',context);
 for(let i=0;i<fleet.length;i++){
  const a=fleet[i],rows=groups[i].flatMap(g=>g[1]);
  assert.equal(groups[i].length,6);
  const values=rows.map(r=>r[1]);
  for(const key of ['tail','type','icao','modeS','engines','configuration','capacity','passengerKg','emptyKg','mzfwKg','mtowKg','mlwKg','maxCargoKg','maxFuelKg','costIndex','equipment','transponder','pbn','flightRules','planUnits','weightUnits'])assert.ok(values.includes(a[key]),key);
 }
});

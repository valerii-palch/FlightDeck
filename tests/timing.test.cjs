const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const context=vm.createContext({});
vm.runInContext(readFileSync(join(__dirname,'../FlightDesk/views.js'),'utf8')+
 readFileSync(join(__dirname,'../FlightDesk/planning.js'),'utf8')+`
 const minute=60000;
 const clockOn=(date,time)=>time?Date.parse(date+'T'+time+':00Z'):NaN;
 const airportInfo=code=>({timezone:{UUEE:'Europe/Moscow',KJFK:'America/New_York'}[code]});
 globalThis.times=flightTimes;globalThis.local=airportLocalStamp;globalThis.utc=localToUTC;globalThis.tone=actualTimeTone;
`,context);
const base={date:'2026-12-31',std:'23:00',sta:'01:00',status:'Вылетел',atd:'23:45'};
test('ETA uses actual departure and original duration across year boundary',()=>{
 const original=JSON.stringify(base),t=context.times(base);
 assert.equal(new Date(t.estimatedArrival).toISOString(),'2027-01-01T01:45:00.000Z');
 assert.equal(JSON.stringify(base),original);
 assert.equal(t.scheduledArrival,Date.parse('2027-01-01T01:00Z'));
});
test('explicit multi-day schedules and actual arrival keep separate dates',()=>{
 const t=context.times({...base,staDate:'2027-01-03',ata:'02:00',ataDate:'2027-01-04'});
 assert.equal(new Date(t.estimatedArrival).toISOString(),'2027-01-03T01:45:00.000Z');
 assert.equal(new Date(t.actualArrival).toISOString(),'2027-01-04T02:00:00.000Z');
});
test('actual time accents compare each entire timestamp and exclude missing or estimated values',()=>{
 const schedule={...base,status:'Выполнен',ata:'00:59',ataDate:'2027-01-01'};
 const mixed=context.times(schedule);
 assert.equal(context.tone(mixed.scheduledDeparture,mixed.actualDeparture),'late');
 assert.equal(context.tone(mixed.scheduledArrival,mixed.actualArrival),'good');
 assert.equal(context.tone(mixed.scheduledArrival,mixed.scheduledArrival),'good');
 assert.equal(context.tone(mixed.scheduledArrival,Date.parse('2027-01-02T00:50Z')),'late');
 assert.equal(context.tone(NaN,mixed.actualDeparture),'');
 assert.equal(context.tone(mixed.scheduledDeparture,NaN),'');
 assert.equal(context.tone(mixed.scheduledArrival,mixed.actualArrival,true),'');
});
test('preflight, cancelled and missing departures have no ETA',()=>{
 for(const f of [{...base,status:'Запланирован'},{...base,status:'Отменен'},{...base,atd:''}])
  assert.ok(Number.isNaN(context.times(f).estimatedArrival));
});
test('UTC/local conversion preserves dates and handles DST gaps and overlap',()=>{
 const stamp=Date.parse('2026-11-27T23:45Z');
 assert.equal(context.local('UUEE',stamp),'2026-11-28T02:45');
 assert.equal(context.utc('UUEE','2026-11-28','02:45')[0],stamp);
 assert.equal(context.utc('KJFK','2026-03-08','02:30').length,0);
 assert.equal(context.utc('KJFK','2026-11-01','01:30').length,2);
 assert.equal(context.local('UNKNOWN',stamp),'');
});
test('hubs sort by level and then ICAO without mutating the catalog',()=>{
 const c=vm.createContext({});
 vm.runInContext(readFileSync(join(__dirname,'../FlightDesk/views.js'),'utf8')+`
  const data={airports:[{icao:'AAAA'},{icao:'ZZZZ',hubLevel:1},{icao:'CCCC',hubLevel:2},{icao:'BBBB',hubLevel:1}]};
  const airport=code=>data.airports.find(a=>a.icao===code);
  globalThis.sorted=orderedAirports().map(a=>a.icao);
  globalThis.initial=data.airports.map(a=>a.icao);
  globalThis.codes=['AAAA','CCCC','ZZZZ','BBBB'].sort(compareAirports);
 `,c);
 assert.deepEqual(Array.from(c.sorted),['BBBB','ZZZZ','CCCC','AAAA']);
 assert.deepEqual(Array.from(c.codes),Array.from(c.sorted));
 assert.deepEqual(Array.from(c.initial),['AAAA','ZZZZ','CCCC','BBBB']);
});

test('canonical clock rejects empty/incomplete dates and clocks consistently across engines',()=>{
 const html=readFileSync(join(__dirname,'../FlightDesk/index.template.html'),'utf8');
 const definition=html.match(/^const clockOn = .*$/m)[0];
 const parse=vm.runInNewContext(definition+';clockOn');
 for(const [date,time] of [['',''],['','00:00'],['2026-12-02',''],['2026-12-02','24:00'],['2026-12-02','12:99']])assert.ok(Number.isNaN(parse(date,time)));
 assert.equal(parse('2026-12-31','23:59'),Date.parse('2026-12-31T23:59:00Z'));
});

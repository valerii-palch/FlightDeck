const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
function harness(){
 const context=vm.createContext({window:{},document:{},console});
 const source=name=>fs.readFileSync(path.join(__dirname,'../FlightDesk',name),'utf8');
 vm.runInContext(source('views.js')+source('journal.js').split('function migrateDiversion')[0]+source('cloud.js')+source('safety.js')+`
 const minute=60000,clockOn=(d,t)=>t?Date.parse(d+'T'+t+':00Z'):NaN;
 const tr=s=>s,notice=()=>{},save=()=>{},render=()=>{};
 let data={flights:[]},tail,selected,page,explicitAircraft;
 cloudSession={user:{id:'a'}};
 const f={id:'one',tail:'TEST',status:'Вылетел',dep:'UUEE',arr:'VVCR',date:'2026-11-20',std:'23:00',sta:'02:00',atd:'23:10',atdDate:'2026-11-20',stages:{fuel:'2026-11-20T22:00:00Z'},note:'original',pax:42};
 const complete=leg=>{const before=cloneEditing(leg);setFlightStatus(leg,'Выполнен',clockOn('2026-11-21','02:30'));return before;};
 `,context);
 return code=>vm.runInContext(code,context);
}
test('stage recording and status changes are independent',()=>{
 const run=harness();const result=run(`f.status='Запланирован';delete f.atd;recordFlightStage(f,'bags','2026-11-20T22:20:00Z');const status=f.status;const stages=JSON.stringify(f.stages);setFlightStatus(f,'Подготовка');JSON.stringify([status,stages===JSON.stringify(f.stages)]);`);
 assert.deepEqual(JSON.parse(result),['Запланирован',true]);
});
test('completion undo survives local serialization and preserves schedule, departure, stages and notes',()=>{
 const run=harness();const result=run(`data.flights=[f];const before=complete(f);rememberCompletion(f,before);data=JSON.parse(JSON.stringify(data));data.flights[0].note='corrected note';const ok=undoCompletion('one');JSON.stringify([ok,data.flights[0]]);`);
 const [ok,f]=JSON.parse(result);assert.equal(ok,true);assert.equal(f.status,'Вылетел');assert.equal(f.ata,undefined);assert.equal(f.ataDate,undefined);assert.equal(f.atd,'23:10');assert.equal(f.sta,'02:00');assert.equal(f.pax,42);assert.equal(f.note,'corrected note');assert.ok(f.stages.fuel);
});
test('undo refuses newer flight data and another account',()=>{
 const run=harness();const result=run(`data.flights=[f];const before=complete(f);rememberCompletion(f,before);f.ata='02:45';const changed=undoCompletion('one');f.ata='02:30';cloudSession.user.id='b';const foreign=undoCompletion('one');JSON.stringify([changed,foreign,f.status,f.ata]);`);
 assert.deepEqual(JSON.parse(result),[false,false,'Выполнен','02:30']);
});
test('undo completion of a continuation keeps the inbound diversion intact',()=>{
 const run=harness();const result=run(`const root={...f,status:'Уход на запасной',diversionAirport:'USPP',ata:'23:45',continuation:{...f,date:'2026-11-21',std:'00:10',sta:'02:00',atd:'00:15',atdDate:'2026-11-21'}};data.flights=[root];const before=complete(root.continuation);rememberCompletion(root,before,'continuation');const ok=undoCompletion(root.id);JSON.stringify([ok,root.status,root.ata,root.continuation.status,root.continuation.atd,root.continuation.ata]);`);
 assert.deepEqual(JSON.parse(result),[true,'Уход на запасной','23:45','Вылетел','00:15',null]);
});
test('duplicate flight identifiers never undo an ambiguous record',()=>{
 const run=harness();const result=run(`data.flights=[f];const before=complete(f);rememberCompletion(f,before);data.flights.push(cloneEditing(f));JSON.stringify([undoCompletion('one'),data.flights.map(f=>f.status)]);`);
 assert.deepEqual(JSON.parse(result),[false,['Выполнен','Выполнен']]);
});
test('a draft from another or signed-out account is never saved',()=>{
 const run=harness();const result=run(`const form={dataset:{owner:'other'}};savePlannerDraft(form);const foreign=data.flightDraft;cloudSession=null;savePlannerDraft({dataset:{owner:''}});JSON.stringify([foreign===undefined,data.flightDraft===undefined]);`);
 assert.deepEqual(JSON.parse(result),[true,true]);
});

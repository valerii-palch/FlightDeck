const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({minute:60000,clockOn:(d,t)=>d&&t?Date.parse(d+'T'+t+':00Z'):NaN,tr:x=>x,esc:x=>String(x??''),aircraftModel:a=>a.type});
const views=fs.readFileSync('FlightDesk/views.js','utf8');
vm.runInContext(views.split('const statusBadge')[0]+views.match(/^const flown = .*$/m)[0]+fs.readFileSync('FlightDesk/journal.js','utf8').split('function migrateDiversion')[0]+`
const fleet=[{tail:'RA-73709',short:'A321',seats:[167,0,16],type:'A321'},{tail:'RA-73155',short:'A350',seats:[264,24,28],type:'A350'},{tail:'RA-73132',short:'B777',seats:[324,48,30],type:'B777'}];
`+fs.readFileSync('FlightDesk/planning.js','utf8')+`globalThis.api={appendContinuation,physicalLegs,awaitingContinuation,flown,flightTimes,destinationArrival,flightAirborneMinutes,transportedPassengers,recordedPassengerCount,fleet,fleetCabinDiagram};`,context);
const {flightAirborneMinutes:airborne,transportedPassengers:passengers,recordedPassengerCount:count,fleet,fleetCabinDiagram:diagram}=context.api;
const flight=(extra={})=>({id:'root',date:'2026-12-31',std:'23:00',sta:'01:00',staDate:'2027-01-01',status:'Запланирован',pax:298,...extra});
const now=Date.parse('2027-01-01T04:00Z');
test('airborne duration switches from plan to elapsed ATD and final actuals without schedule substitution',()=>{
 assert.equal(airborne(flight(),now),120);
 assert.equal(airborne(flight({atd:'23:30',ata:'01:00'}),now),120);
 assert.equal(airborne(flight({status:'Вылетел',atd:'23:30'}),Date.parse('2027-01-01T00:15Z')),45);
 assert.equal(airborne(flight({status:'Вылетел'}),now),null);
 assert.equal(airborne(flight({status:'Выполнен',atd:'23:30',ata:'01:45',ataDate:'2027-01-01'}),now),135);
 assert.equal(airborne(flight({status:'Выполнен'}),now),null);
 assert.equal(airborne(flight({status:'Выполнен',actualMinutes:97}),now),97);
 assert.equal(airborne(flight({status:'Отменен',atd:'23:00'}),now),null);
 assert.equal(airborne(flight({status:'Вылетел',atd:'23:30'}),Date.parse('2026-12-31T23:15Z')),null);
});
test('diversion duration excludes parking and sums known flown legs plus the live continuation',()=>{
 const inbound=flight({status:'Уход на запасной',diversionAirport:'ZZBB',atd:'23:00',ata:'00:00',ataDate:'2027-01-01'});
 assert.equal(airborne(inbound,now),60);
 const continuing={...inbound,continuation:{date:'2027-01-01',std:'02:00',sta:'04:00',atd:'02:30',status:'Вылетел'}};
 assert.equal(airborne(continuing,now),150);
 continuing.continuation={...continuing.continuation,ata:'04:20',status:'Выполнен'};
 assert.equal(airborne(continuing,now),170);
 assert.equal(airborne({...continuing,ata:''},now),null);
 assert.equal(airborne({...inbound,continuation:{...continuing.continuation,status:'Отменен'}},now),60);
});
test('passengers count completed root IDs, prefer actual count including zero, never aircraft capacity',()=>{
 const done=flight({status:'Выполнен',atd:'23:00',ata:'01:00'});
 assert.equal(passengers([done]),298);
 assert.equal(passengers([done,{...done,id:'return'}]),596);
 assert.equal(passengers([done,{...done}]),298);
 assert.equal(passengers([{...done,actualPax:290}]),290);
 assert.equal(passengers([{...done,actualPax:0}]),0);
 assert.equal(passengers([{...done,pax:null}]),0);
 for(const status of ['Запланирован','Вылетел','Отменен']){assert.equal(passengers([flight({status})]),0);assert.equal(passengers([{...done,status}]),0);}
 assert.equal(passengers([{...done,type:'Перегоночный',pax:0}]),0);
 assert.equal(passengers([{...done,demo:true}]),0);
 assert.equal(count({...done,pax:0}),0);
 assert.equal(count({...done,pax:''}),null);
});
test('alternate waiting, explicit final alternate completion and linked continuation never double count passengers',()=>{
 const waiting=flight({status:'Уход на запасной',diversionAirport:'ZZBB',atd:'23:00',ata:'00:00'});
 assert.equal(passengers([waiting]),0);
 assert.equal(passengers([{...waiting,status:'Выполнен'}]),298);
 const root={...waiting,continuation:{originalId:'leg-2',date:'2027-01-01',std:'02:00',sta:'04:00',status:'Выполнен',atd:'02:00',ata:'04:00',pax:298}};
 const standalone=flight({id:'leg-2',status:'Выполнен'});
 assert.equal(passengers([root,standalone]),298);
 assert.equal(passengers([{...root,continuation:{...root.continuation,status:'Вылетел'}}]),0);
 assert.equal(passengers([{...root,continuation:{...root.continuation,status:'Запланирован',ata:''}}]),0);
 assert.equal(passengers([{...root,continuation:{...root.continuation,status:'Отменен'}}]),0);
 assert.equal(passengers([root,{...root,id:'other-root',continuation:{...root.continuation,originalId:'other-leg'}}]),596);
 // Recalculation follows edits/removal/undo without an accumulated mutable counter.
 root.pax=280;assert.equal(passengers([root]),280);root.continuation.status='Вылетел';root.continuation.ata='';assert.equal(passengers([root]),0);assert.equal(passengers([]),0);
});
test('fleet SVGs retain class counts and every rotated seat has separate bounds inside the cabin',()=>{
 for(const aircraft of fleet){
  const svg=diagram(aircraft),seats=[];
  for(const match of svg.matchAll(/<rect class="cabin-seat-shape"([^>]*)\/>/g)){
   const attrs=Object.fromEntries([...match[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]));
   const x=Number(attrs.x),y=Number(attrs.y),width=Number(attrs.width),height=Number(attrs.height),angle=Number(/rotate\(([-\d.]+)/.exec(attrs.transform||'')?.[1]||0)*Math.PI/180;
   const bw=Math.abs(Math.cos(angle))*width+Math.abs(Math.sin(angle))*height,bh=Math.abs(Math.sin(angle))*width+Math.abs(Math.cos(angle))*height;
   const rect={left:x+width/2-bw/2,right:x+width/2+bw/2,top:y+height/2-bh/2,bottom:y+height/2+bh/2};
   assert.ok(rect.top>=39&&rect.bottom<=125,aircraft.short+' cabin bounds');seats.push(rect);
  }
  assert.equal(seats.length,aircraft.seats.reduce((a,b)=>a+b,0));
  for(let i=0;i<seats.length;i++)for(let j=i+1;j<seats.length;j++){
   const a=seats[i],b=seats[j],overlap=Math.min(a.right,b.right)-Math.max(a.left,b.left)>1e-6&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1e-6;
   assert.equal(overlap,false,aircraft.short+' overlapping seats '+i+'/'+j);
  }
 }
});

test('repeat diversions, same-airport landing and empty final leg count a single completed flight',()=>{
 const {appendContinuation,physicalLegs,awaitingContinuation,flown,flightTimes,destinationArrival}=context.api;
 const root={id:'synthetic',type:'Регулярный',pax:182,actualPax:180,dep:'AAAA',arr:'DDDD',date:'2026-12-07',
  status:'Уход на запасной',diversionAirport:'BBBB',std:'16:00',sta:'18:00',atd:'16:00',ata:'18:37'};
 const add=(dep,sta,type)=>appendContinuation(root,{dep,arr:'DDDD',type,pax:180,date:root.date,std:'18:00',sta});
 const land=(dep,arr,atd,ata)=>Object.assign(root.continuation,{dep,diversionAirport:arr,status:'Уход на запасной',atd,ata});
 assert.ok(awaitingContinuation(root));assert.equal(passengers([root]),0);
 assert.ok(add('BBBB','18:00','Перегоночный'));assert.equal(root.continuation.pax,0);
 assert.equal(add('BBBB','18:00','Перегоночный'),false);
 Object.assign(root.continuation,{status:'Вылетел',atd:'18:50',originalId:'legacy'});
 assert.ok(!Number.isFinite(flightTimes(root.continuation).estimatedArrival));
 land('BBBB','BBBB','18:50','19:10');
 assert.ok(awaitingContinuation(root));assert.ok(!flown(root));assert.ok(!Number.isFinite(destinationArrival(root)));
 assert.ok(add('BBBB','20:00','Перегоночный'));land('BBBB','CCCC','19:20','20:01');
 assert.ok(add('CCCC','21:00','Перегоночный'));Object.assign(root.continuation,{status:'Вылетел',atd:'20:15'});
 assert.equal(passengers([root]),0);
 Object.assign(root.continuation,{status:'Выполнен',ata:'21:01'});
 const reopened=JSON.parse(JSON.stringify(root));
 assert.deepEqual(Array.from(physicalLegs(reopened),l=>l.dep+'-'+l.arr),['AAAA-BBBB','BBBB-BBBB','BBBB-CCCC','CCCC-DDDD']);
 assert.equal(airborne(reopened),157+20+41+46);
 const rows=[reopened,{id:'legacy',pax:180,status:'Выполнен'}];
 assert.equal(passengers(rows),180);assert.equal(passengers(rows),180);
 reopened.continuation.status='Вылетел';assert.equal(passengers(rows),0);
 reopened.continuation.status='Выполнен';reopened.actualPax=0;assert.equal(passengers(rows),0);
 reopened.type='Перегоночный';reopened.pax=0;reopened.continuation.type='Чартерный';reopened.continuation.actualPax=90;
 assert.equal(passengers(rows),90);
});

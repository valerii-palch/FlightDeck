// Simulator profiles supplied by the user. No journal records are rewritten.
const aircraftCommon=Object.freeze({contingencyPercent:3,contingencyMinutes:15,etopsThresholdMinutes:60,
 minimumRunwayFeet:7000,flightRules:'IFR',planUnits:'Kilograms',weightUnits:'Kilograms'});
const aircraftSpecifications={
 'RA-73709':{icao:'A321',engines:'CFM56-5B3',modeS:'151FED',configuration:'Fenix A321 SL – 2 ACT',capacity:183,passengerKg:76,
 emptyKg:50176,mzfwKg:75600,mtowKg:93500,mlwKg:77800,maxFuelKg:23342,maxCargoKg:11548,performanceCode:'D',weightCategory:'Medium',
 ceilingFeet:39000,costIndex:15,takeoffThrustLbf:32000,etopsMinutes:'Auto',reserveMinutes:30,equipment:'SDE3FGHIRWY',transponder:'LB1',pbn:'A1B1C1D1O1S1'},
 'RA-73155':{icao:'A359',engines:'TRENT XWB-84',modeS:'151DC3',configuration:'iniBuilds A350-900',capacity:316,passengerKg:79,
 emptyKg:140000,mzfwKg:196112,mtowKg:283000,mlwKg:207000,maxFuelKg:110523,maxCargoKg:42500,performanceCode:'C',weightCategory:'Heavy',
 ceilingFeet:43100,costIndex:50,takeoffThrustLbf:84000,etopsMinutes:370,reserveMinutes:60,equipment:'SDE2E3GHIJ1J3J4J5LM1ORWXYZ',transponder:'LB1D1',pbn:'A1B1C1D1L1O1S2'},
 'RA-73132':{icao:'B77W',engines:'GE90-115BL2',modeS:'151DAC',configuration:'PMDG 777-300ER',capacity:402,passengerKg:86,
 emptyKg:168591,mzfwKg:237683,mtowKg:352442,mlwKg:251290,maxFuelKg:145513,maxCargoKg:38254,performanceCode:'D',weightCategory:'Heavy',
 ceilingFeet:43000,costIndex:50,takeoffThrustLbf:115300,etopsMinutes:330,reserveMinutes:60,equipment:'SDE1E2E3FGHIJ2J3J4J5M1RWXYZ',transponder:'LB1D1',pbn:'A1B1C1D1L1O1S2'}
};
for(const aircraft of fleet)Object.assign(aircraft,aircraftCommon,aircraftSpecifications[aircraft.tail]);
function aircraftWeights(aircraft,values){
 const number=key=>values[key]!==null&&values[key]!==undefined&&values[key]!==''&&Number.isFinite(Number(values[key]))?Number(values[key]):null;
 const pax=number('pax'),bags=number('baggageKg'),cargo=number('cargoKg');
 const totalCargoKg=bags!==null&&cargo!==null?bags+cargo:null;
 const payloadKg=pax!==null&&totalCargoKg!==null?pax*aircraft.passengerKg+totalCargoKg:null;
 const zfwKg=payloadKg===null?null:aircraft.emptyKg+payloadKg;
 const takeoffFuelKg=number('takeoffFuelKg'),landingFuelKg=number('landingFuelKg');
 const takeoffKg=zfwKg!==null&&takeoffFuelKg!==null?zfwKg+takeoffFuelKg:null;
 const landingKg=zfwKg!==null&&landingFuelKg!==null?zfwKg+landingFuelKg:null;
 const warnings=[];
 for(const [key,value,limit] of [['PAX',pax,aircraft.capacity],['CARGO',totalCargoKg,aircraft.maxCargoKg],['MZFW',zfwKg,aircraft.mzfwKg],
  ['MTOW',takeoffKg,aircraft.mtowKg],['MLW',landingKg,aircraft.mlwKg],['FUEL',takeoffFuelKg,aircraft.maxFuelKg],['FUEL',landingFuelKg,aircraft.maxFuelKg]]){
  if(value!==null&&(value<0||value>limit))warnings.push({key,value,limit});
 }
 return {totalCargoKg,payloadKg,zfwKg,takeoffKg,landingKg,warnings};
}
function weightSummary(aircraft,values,{includeFuel=true}={}){
 const result=aircraftWeights(aircraft,values);
 const entries=[['Общая грузовая загрузка',result.totalCargoKg],['Полезная нагрузка',result.payloadKg],['ZFW',result.zfwKg],['TOW',result.takeoffKg],['LW',result.landingKg]];
 return '<div class="panel weight-summary">'+entries.filter(([key])=>includeFuel||!['TOW','LW'].includes(key)).map(([key,value])=>'<div class="strip row"><span>'+tr(key)+'</span><strong>'+(value===null?'—':Math.round(value).toLocaleString(appLanguage())+' '+tr('кг'))+'</strong></div>').join('')+
 result.warnings.map(w=>'<p class="late" role="alert">'+tr('Превышено ограничение')+' '+esc(w.key)+': '+w.value.toLocaleString(appLanguage())+' / '+w.limit.toLocaleString(appLanguage())+'</p>').join('')+'</div>';
}
function fuelEditorValues(form){
 return Object.fromEntries(['takeoffFuelKg','landingFuelKg'].map(key=>[key,form.elements[key].value.trim()===''?null:Number(form.elements[key].value)]));
}
function fuelEditorFields(a,f){
 return ['takeoffFuelKg','landingFuelKg'].map((key,index)=>'<label>'+tr(index?'Топливо при посадке, кг':'Топливо при взлёте, кг')+
  '<input name="'+key+'" type="number" min="0" max="'+a.maxFuelKg+'" step="1" value="'+esc(f[key]??'')+'"></label>').join('')+
  '<small class="full muted">'+tr('Максимум топлива, кг')+': '+a.maxFuelKg.toLocaleString(appLanguage())+'</small><div class="full" id="fuelWeights"></div>';
}
function aircraftSpecificationGroups(a){
 return [
  ['Основная информация',[
   ['Модель',a.type],['Регистрация',a.tail],['ICAO',a.icao],['Mode-S',a.modeS],['Двигатели',a.engines],['Конфигурация',a.configuration,true]]],
  ['Вместимость и загрузка',[
   ['Всего мест',a.capacity],['Эконом',a.seats[0]],['Комфорт',a.seats[1]],['Бизнес',a.seats[2]],['Вес пассажира, кг',a.passengerKg],['Максимум груза, кг',a.maxCargoKg]]],
  ['Весовые ограничения',[
   ['Вес пустого ВС, кг',a.emptyKg],['MZFW, kg',a.mzfwKg],['MTOW, kg',a.mtowKg],['MLW, kg',a.mlwKg]]],
  ['Лётные характеристики',[
   ['Performance Code',a.performanceCode],['Weight Category',a.weightCategory],['Ceiling, ft',a.ceilingFeet],['Takeoff Thrust, lbf',a.takeoffThrustLbf],['Minimum Runway, ft',a.minimumRunwayFeet]]],
  ['Планирование топлива',[
   ['Максимум топлива, кг',a.maxFuelKg],['Cost Index',a.costIndex],['ETOPS Certification',a.etopsMinutes==='Auto'?'Auto':a.etopsMinutes+' min'],
   ['Reserve Fuel',a.reserveMinutes+' min'],['Contingency Fuel',a.contingencyPercent+'% / '+a.contingencyMinutes+' min'],['ETOPS Threshold',a.etopsThresholdMinutes+' min'],['Plan Units',a.planUnits],['Weight Units',a.weightUnits]]],
  ['Навигация и оборудование',[
   ['Flight Rules',a.flightRules],['Transponder',a.transponder],['ICAO Equipment',a.equipment,true],['PBN',a.pbn,true]]]
 ];
}
function aircraftSpecificationRows(a){
 return '<div class="aircraft-specs-grid facts">'+aircraftSpecificationGroups(a).map(([title,entries])=>
  '<section class="panel aircraft-spec-group"><h2>'+tr(title)+'</h2><dl class="aircraft-spec-tiles">'+entries.map(([key,value,wide])=>
   '<div class="aircraft-spec-tile'+(wide?' spec-wide':'')+'"><dt>'+tr(key)+'</dt><dd>'+
   esc(typeof value==='number'?value.toLocaleString(appLanguage()):value)+'</dd></div>').join('')+'</dl></section>').join('')+'</div>';
}

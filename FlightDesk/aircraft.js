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
function weightSummary(aircraft,values){
 const result=aircraftWeights(aircraft,values);
 const entries=[['Общая грузовая загрузка',result.totalCargoKg],['Полезная нагрузка',result.payloadKg],['ZFW',result.zfwKg],['TOW',result.takeoffKg],['LW',result.landingKg]];
 return '<div class="panel weight-summary">'+entries.map(([key,value])=>'<div class="strip row"><span>'+tr(key)+'</span><strong>'+(value===null?'—':Math.round(value).toLocaleString(appLanguage())+' '+tr('кг'))+'</strong></div>').join('')+
 result.warnings.map(w=>'<p class="late" role="alert">'+tr('Превышено ограничение')+' '+esc(w.key)+': '+w.value.toLocaleString(appLanguage())+' / '+w.limit.toLocaleString(appLanguage())+'</p>').join('')+'</div>';
}
function aircraftSpecificationRows(a){
 const entries=[['ICAO',a.icao],['Двигатели',a.engines],['Mode-S',a.modeS],['Конфигурация',a.configuration],['Вес пассажира, кг',a.passengerKg],
 ['Вес пустого ВС, кг',a.emptyKg],['MZFW, kg',a.mzfwKg],['MTOW, kg',a.mtowKg],['MLW, kg',a.mlwKg],['Максимум топлива, кг',a.maxFuelKg],['Максимум груза, кг',a.maxCargoKg],
 ['Performance Code',a.performanceCode],['Weight Category',a.weightCategory],['Ceiling, ft',a.ceilingFeet],['Cost Index',a.costIndex],['Takeoff Thrust, lbf',a.takeoffThrustLbf],
 ['ETOPS Certification',a.etopsMinutes==='Auto'?'Auto':a.etopsMinutes+' min'],['Reserve Fuel',a.reserveMinutes+' min'],['ICAO Equipment',a.equipment],['Transponder',a.transponder],['PBN',a.pbn],
 ['Contingency Fuel',a.contingencyPercent+'% / '+a.contingencyMinutes+' min'],['ETOPS Threshold',a.etopsThresholdMinutes+' min'],['Minimum Runway, ft',a.minimumRunwayFeet],['Flight Rules',a.flightRules],['Plan Units',a.planUnits],['Weight Units',a.weightUnits]];
 return '<section class="panel facts aircraft-specs"><h2>'+tr('Характеристики')+'</h2>'+entries.map(([key,value])=>'<div class="strip row"><span>'+tr(key)+'</span><strong>'+esc(value)+'</strong></div>').join('')+'</section>';
}

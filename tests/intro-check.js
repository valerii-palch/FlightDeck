async function verifyStartupAnimation(){
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const splash=byId('splash'),motion=matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(splash.classList.contains('ready'))throw Error('Startup was hidden before its first visible frame');
 const first=getComputedStyle(splash,'::before'),transform=first.transform;
 if((first.maskImage||first.webkitMaskImage||'none')!=='none')throw Error('Startup gradient is masked');
 if(!first.backgroundImage.includes('radial-gradient'))throw Error('Missing startup gradient');
 if(!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('#splash'))throw Error('Startup is obscured');
 await wait(180);
 const next=getComputedStyle(splash,'::before');
 if(motion){if(next.animationName!=='none')throw Error('Reduced motion is ignored');}
 else if(next.animationName!=='splash-light'||next.transform===transform)throw Error('Startup gradient does not animate');
 return 'PASS: visible startup gradient, animation and motion preference';
}
async function verifyStartupCompletion(){
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),splash=byId('splash');
 const deadline=Date.now()+5000;
 while(!splash.classList.contains('ready')){if(Date.now()>deadline)throw Error('Startup never completes');await wait(20);}
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
  await wait(100);const opacity=Number(getComputedStyle(splash).opacity);
  if(!(opacity>0&&opacity<1))throw Error('Startup has no fade transition');
 }
 await wait(520);
 if(getComputedStyle(splash,'::before').animationName!=='none'||getComputedStyle(splash).visibility!=='hidden'||byId('accessGate').inert)throw Error('Startup blocks the application');
 return 'PASS: smooth startup fade and accessible application';
}
async function verifyIntroExperience(captureStep=0,language='ru'){
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const check=(ok,message)=>{if(!ok)throw Error('Intro: '+message);};
 const saved={flights:data.flights,airports:data.airports,page,tail,selected,explicitAircraft,languages:window.flightDeckSystemLanguages};
 if(tourRoot)finishTour();
 window.flightDeckSystemLanguages=[language];applyLanguage();
 data.airports=[{icao:'UUEE',iata:'SVO',cityRu:'Москва',nameRu:'Шереметьево',timezone:'Europe/Moscow'},
  {icao:'VVCR',iata:'CXR',cityRu:'Нячанг',nameRu:'Камрань',timezone:'Asia/Ho_Chi_Minh'}];
 const fixture={id:'intro-test',tail:fleet[0].tail,number:'AFL 0295',date:'2026-11-28',std:'19:05',sta:'05:25',staDate:'2026-11-29',dep:'UUEE',arr:'VVCR',status:'Запланирован',pax:120};
 data.flights=[fixture];page='home';render();startTour();
 const verify=()=>{
  const target=document.querySelector(tourSteps[tourIndex].target),raw=target.getBoundingClientRect(),bounds=visibleTourBounds(target);bounds.width=bounds.right-bounds.left;bounds.height=bounds.bottom-bounds.top;
  const highlight=tourRoot.querySelector('.tour-highlight'),h=highlight.getBoundingClientRect(),c=tourRoot.querySelector('.tour-card').getBoundingClientRect();
  check(!highlight.hidden,'highlight is present at step '+tourIndex);
  check(['left','top','width','height'].every(key=>Math.abs(h[key]-bounds[key])<1.1),'exact target bounds at step '+tourIndex+' actual='+JSON.stringify([h.left,h.top,h.width,h.height])+' expected='+JSON.stringify([bounds.left,bounds.top,bounds.width,bounds.height]));
  check(parseFloat(getComputedStyle(highlight).borderTopLeftRadius)>=0,'finite target radius');
  const overlap=Math.max(0,Math.min(c.right,bounds.right)-Math.max(c.left,bounds.left))*Math.max(0,Math.min(c.bottom,bounds.bottom)-Math.max(c.top,bounds.top));
  check(overlap===0,'callout overlaps target at step '+tourIndex);
  check(c.left>=11&&c.top>=11&&c.right<=innerWidth-11&&c.bottom<=innerHeight-11,'callout inside viewport');
  check(tourRoot.querySelector('.tour-shade').style.clipPath.includes('path('),'spotlight hole');
  check(document.querySelector('.shell').inert,'background interaction is blocked');
 };
 for(let i=0;i<tourSteps.length;i++){
  await wait(100);verify();
  if(i<tourSteps.length-1)tourRoot.querySelector('[data-tour=next]').click();
 }
 tourRoot.querySelector('[data-tour=back]').click();await wait(100);check(tourIndex===3,'back navigation');verify();
 // Re-rendered content and changing target geometry must update the outline.
 render();await wait(100);verify();
 const target=document.querySelector(tourSteps[tourIndex].target),padding=target.style.paddingBottom;
 target.style.paddingBottom='45px';await wait(220);verify();target.style.paddingBottom=padding;
 finishTour();check(!document.querySelector('.shell').inert,'background restored');
 data.flights=[];page='home';render();startTour();tourIndex=1;showTourStep();await wait(100);verify();finishTour();
 data.flights=[fixture];page='pilot';render();byId('main').parentElement.scrollTop=90;const originScroll=byId('main').parentElement.scrollTop;startTour();finishTour();check(page==='pilot'&&Math.abs(byId('main').parentElement.scrollTop-originScroll)<2,'tour restores origin screen and scroll');
 for(const row of document.querySelectorAll('.achievement-grid')){
  const tiles=[...row.children],tops=tiles.map(e=>e.getBoundingClientRect().top);
  if(row.classList.contains('continent-achievements')){
   check(tiles.length===7&&row.scrollWidth<=row.clientWidth+1,'all continent awards fit without horizontal scrolling');
   if(innerWidth>1100)check(Math.max(...tops)-Math.min(...tops)<1.1,'continents fit in one row on a standard window');
   continue;
  }
  check(Math.max(...tops)-Math.min(...tops)<1.1,'achievements are one row');
  check(tiles.every(e=>e.getBoundingClientRect().width>=165),'readable achievement widths');
  if(row.scrollWidth>row.clientWidth){row.scrollLeft=row.scrollWidth;check(row.scrollLeft>0,'achievement scrolling');row.scrollLeft=0;}
 }
 page='home';render();startTour();tourIndex=captureStep;showTourStep();await wait(100);verify();
 window.showIntroStep=index=>{tourIndex=index;showTourStep();};
 window.restoreIntroFixture=()=>{finishTour();data.flights=saved.flights;data.airports=saved.airports;page=saved.page;tail=saved.tail;selected=saved.selected;explicitAircraft=saved.explicitAircraft;window.flightDeckSystemLanguages=saved.languages;applyLanguage();render();};
 return 'PASS: all five tour steps, empty dashboard, rerender, resizing, continent and scrollable award layouts, '+language+' at '+innerWidth+'px';
}

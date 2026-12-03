const feedbackEmail='valvah2000@gmail.com';
const tourStorageKey='flightdeck.onboarding.v1';
let tourRoot=null,tourIndex=0,tourReturnPage='home',tourReturnState,tourFrame,tourResizeObserver,tourTarget,tourWatch,tourLastBounds;
const tourSteps=[
 {page:'home',target:'.sidebar-new',title:'Добавь рейс',body:'Укажи маршрут, дату и время вылета.'},
 {page:'home',target:'.dashboard-latest',title:'Следи за рейсом',body:'Открой карточку рейса, чтобы отметить этапы полёта.'},
 {page:'journal',target:'.board-filters',title:'Открой журнал',body:'Найди рейс по номеру, дате или борту.'},
 {page:'pilot',target:'.cloud-profile',title:'Проверь синхронизацию',body:'В профиле виден статус синхронизации журнала.'},
 {page:'home',target:'[data-action="settings"]',title:'Открой настройки',body:'Здесь можно обновить приложение или повторить обучение.'}
];
function tourCompleted(){
 if(typeof window.flightDeckTourCompleted==='boolean')return window.flightDeckTourCompleted;
 try{return localStorage.getItem(tourStorageKey)==='done';}catch{return false;}
}
function finishTour(){
 if(!tourRoot)return;
 window.flightDeckTourCompleted=true;
 const native=window.webkit?.messageHandlers?.completeOnboarding;
 if(native)native.postMessage('done');
 else try{localStorage.setItem(tourStorageKey,'done');}catch{}
 tourRoot.remove();tourRoot=null;cancelAnimationFrame(tourFrame);
 tourResizeObserver?.disconnect();tourResizeObserver=null;tourTarget=null;clearInterval(tourWatch);
 document.querySelector('.shell').inert=false;
 window.removeEventListener('resize',positionTour);
 document.removeEventListener('scroll',positionTour,true);
 document.removeEventListener('keydown',tourKeydown,true);
 page=tourReturnPage;
 if(tourReturnState){({tail,selected,explicitAircraft,detailTail,airportCode}=tourReturnState);}
 render();
 const workspace=byId('main').parentElement;
 workspace.scrollTop=tourReturnState?.scroll||0;
 (tourReturnState?.focus?.isConnected?tourReturnState.focus:byId('main').querySelector('h1'))?.focus({preventScroll:true});
 tourReturnState=null;
 maybeOfferUpdate();
}
function tourKeydown(event){
 if(event.key==='Escape'){event.preventDefault();finishTour();return;}
 if(event.key!=='Tab')return;
 const buttons=[...tourRoot.querySelectorAll('button')].filter(b=>!b.disabled);
 const first=buttons[0],last=buttons.at(-1);
 if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
 else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
}
function visibleTourBounds(target){
 const raw=target.getBoundingClientRect();
 let left=Math.max(0,raw.left),top=Math.max(0,raw.top),right=Math.min(innerWidth,raw.right),bottom=Math.min(innerHeight,raw.bottom);
 for(let parent=target.parentElement;parent;parent=parent.parentElement){
  const style=getComputedStyle(parent),bounds=parent.getBoundingClientRect();
  if(/auto|scroll|hidden|clip/.test(style.overflowX)){left=Math.max(left,bounds.left);right=Math.min(right,bounds.right);}
  if(/auto|scroll|hidden|clip/.test(style.overflowY)){top=Math.max(top,bounds.top);bottom=Math.min(bottom,bounds.bottom);}
 }
 return {raw,left,top,right:Math.max(left,right),bottom:Math.max(top,bottom)};
}
function positionTour(immediate=false){
 if(!tourRoot)return;
 cancelAnimationFrame(tourFrame);
 const paint=()=>{
  if(!tourRoot)return;
  const target=document.querySelector(tourSteps[tourIndex].target)||byId('main');
  if(target!==tourTarget){target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});tourResizeObserver?.disconnect();tourTarget=target;tourResizeObserver?.observe(target,{box:'border-box'});tourResizeObserver?.observe(byId('main'));tourResizeObserver?.observe(document.querySelector('.workspace'));}
  const {raw,left,top,right,bottom}=visibleTourBounds(target),style=getComputedStyle(target);
  tourLastBounds=[raw.left,raw.top,raw.width,raw.height,innerWidth,innerHeight].join('/');
  const radius=key=>Math.max(0,Math.min((right-left)/2,(bottom-top)/2,parseFloat(style[key])||0));
  const tl=left===raw.left&&top===raw.top?radius('borderTopLeftRadius'):0;
  const tr=right===raw.right&&top===raw.top?radius('borderTopRightRadius'):0;
  const br=right===raw.right&&bottom===raw.bottom?radius('borderBottomRightRadius'):0;
  const bl=left===raw.left&&bottom===raw.bottom?radius('borderBottomLeftRadius'):0;
  const hole=`M ${left+tl} ${top} H ${right-tr} A ${tr} ${tr} 0 0 1 ${right} ${top+tr}
   V ${bottom-br} A ${br} ${br} 0 0 1 ${right-br} ${bottom}
   H ${left+bl} A ${bl} ${bl} 0 0 1 ${left} ${bottom-bl}
   V ${top+tl} A ${tl} ${tl} 0 0 1 ${left+tl} ${top} Z`.replace(/\s+/g,' ');
  tourRoot.querySelector('.tour-shade').style.clipPath=`path(evenodd, "M 0 0 H ${innerWidth} V ${innerHeight} H 0 Z ${hole}")`;
  const highlight=tourRoot.querySelector('.tour-highlight');
  Object.assign(highlight.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px',
   borderRadius:`${tl}px ${tr}px ${br}px ${bl}px`,clipPath:'none'});
  const card=tourRoot.querySelector('.tour-card'),pad=12,gap=16;
  const areas=[
   {side:'below',left:pad,top:bottom+gap,right:innerWidth-pad,bottom:innerHeight-pad},
   {side:'above',left:pad,top:pad,right:innerWidth-pad,bottom:top-gap},
   {side:'right',left:right+gap,top:pad,right:innerWidth-pad,bottom:innerHeight-pad},
   {side:'left',left:pad,top:pad,right:left-gap,bottom:innerHeight-pad}
  ];
  const candidates=[];
  for(const [priority,area] of areas.entries()){
   const width=Math.min(360,area.right-area.left),available=area.bottom-area.top;
   if(width<160||available<120)continue;
   Object.assign(card.style,{width:width+'px',maxHeight:available+'px'});
   const height=card.offsetHeight,overflow=card.scrollHeight-card.clientHeight;
   const x=Math.max(area.left,Math.min(left,area.right-width)),y=Math.max(area.top,Math.min(top,area.bottom-height));
   candidates.push({x,y,width,height,available,score:Math.max(0,overflow)*100+(360-width)+priority*10});
  }
  candidates.sort((a,b)=>a.score-b.score);
  const choice=candidates[0];
  highlight.hidden=!choice;
  if(choice)Object.assign(card.style,{left:choice.x+'px',top:choice.y+'px',width:choice.width+'px',maxHeight:choice.available+'px'});
  else Object.assign(card.style,{left:pad+'px',top:pad+'px',width:Math.min(360,innerWidth-2*pad)+'px',maxHeight:innerHeight-2*pad+'px'});
 };
 if(immediate===true||immediate instanceof Event)paint();
 else tourFrame=requestAnimationFrame(paint);
}
function showTourStep(){
 const step=tourSteps[tourIndex];page=step.page;render();
 const target=document.querySelector(step.target)||byId('main');
 target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
 tourRoot.querySelector('h2').textContent=tr(step.title);
 tourRoot.querySelector('.tour-description').textContent=tr(step.body);
 tourRoot.querySelector('.tour-count').textContent=(tourIndex+1)+' / '+tourSteps.length;
 tourRoot.querySelector('[data-tour="back"]').disabled=tourIndex===0;
 tourRoot.querySelector('[data-tour="next"]').textContent=tr(tourIndex===tourSteps.length-1?'Готово':'Далее');
 positionTour(true);tourRoot.querySelector('[data-tour="next"]').focus();
}
function startTour(){
 if(tourRoot||byId('splash').getAttribute('aria-hidden')!=='true')return;
 tourReturnPage=page;tourReturnState={tail,selected,explicitAircraft,detailTail,airportCode,scroll:byId('main').parentElement.scrollTop,focus:document.activeElement};
 byId('dialog').close();tourIndex=0;
 tourRoot=document.createElement('div');tourRoot.className='tour-overlay';
 tourRoot.innerHTML='<div class="tour-shade" aria-hidden="true"></div><div class="tour-highlight" aria-hidden="true"></div><section class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tourTitle" aria-describedby="tourDescription"><div class="row"><small class="tour-count"></small><button type="button" data-tour="skip">'+tr('Пропустить')+'</button></div><h2 id="tourTitle"></h2><p class="tour-description" id="tourDescription"></p><div class="controls"><button type="button" data-tour="back">'+tr('Назад')+'</button><button type="button" class="primary" data-tour="next"></button></div></section>';
 document.body.append(tourRoot);document.querySelector('.shell').inert=true;
 tourResizeObserver=new ResizeObserver(()=>positionTour(true));
 tourWatch=setInterval(()=>{
  if(!tourRoot)return;
  const rect=(document.querySelector(tourSteps[tourIndex].target)||byId('main')).getBoundingClientRect();
  if([rect.left,rect.top,rect.width,rect.height,innerWidth,innerHeight].join('/')!==tourLastBounds)positionTour(true);
 },80);
 tourRoot.addEventListener('click',event=>{
  const action=event.target.closest('[data-tour]')?.dataset.tour;
  if(action==='skip'||action==='next'&&tourIndex===tourSteps.length-1){finishTour();return;}
  if(action==='back')tourIndex=Math.max(0,tourIndex-1);
  if(action==='next')tourIndex++;
  if(action)showTourStep();
 });
 window.addEventListener('resize',positionTour);
 document.addEventListener('scroll',positionTour,true);
 document.addEventListener('keydown',tourKeydown,true);
 showTourStep();
}
function openFeedback(){
 openDialog('<h2>'+tr('Обратная связь')+'</h2><form id="feedbackForm" class="stack"><label>'+tr('Тема')+'<input name="subject" required maxlength="120" value="FlightDeck"></label><label>'+tr('Сообщение')+'<textarea name="message" required maxlength="5000" rows="6"></textarea></label><p class="muted">'+tr('Откроется черновик письма. Отправь его из почты, чтобы сообщение дошло.')+'</p><p class="muted">'+tr('Получатель')+': '+feedbackEmail+'</p><div class="controls"><button class="primary">'+tr('Открыть письмо')+'</button><button type="button" data-action="close">'+tr('Отмена')+'</button></div><a id="gmailFeedback" href="https://mail.google.com/mail/u/0/#inbox" rel="noopener" hidden>'+tr('Написать через Gmail')+'</a></form>');
 const form=byId('feedbackForm');
 const prepareDraft=()=>{
  const subject=form.elements.subject.value.trim(),message=form.elements.message.value.trim();
  if(!message){form.elements.message.setCustomValidity(tr('Напиши сообщение.'));form.reportValidity();return null;}
  const body=message+'\n\nFlightDeck v__VERSION__ · '+appLanguage()+'\n'+navigator.platform;
  const params=new URLSearchParams({subject:'FlightDeck · '+subject,body});
  const gmail=byId('gmailFeedback');gmail.href='https://mail.google.com/mail/?view=cm&fs=1&to='+encodeURIComponent(feedbackEmail)+'&su='+encodeURIComponent('FlightDeck · '+subject)+'&body='+encodeURIComponent(body);gmail.hidden=false;
  return 'mailto:'+feedbackEmail+'?'+params.toString().replaceAll('+','%20');
 };
 form.onsubmit=event=>{
  event.preventDefault();
  const address=prepareDraft();if(!address)return;
  const link=document.createElement('a');link.href=address;document.body.append(link);link.click();link.remove();
 };
 byId('gmailFeedback').onclick=event=>{if(!form.reportValidity()||!prepareDraft())event.preventDefault();};
 form.elements.message.oninput=()=>form.elements.message.setCustomValidity('');
}
document.addEventListener('click',event=>{
 const action=event.target.closest('[data-action]')?.dataset.action;
 if(action==='tour')startTour();
 if(action==='feedback')openFeedback();
});

const assert = require('node:assert/strict');
const { mkdtemp, rm, mkdir, readFile } = require('node:fs/promises');
const { createRequire } = require('node:module');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

const windows = resolve(__dirname, '../FlightDeck-Windows');
const requireWindows = createRequire(join(windows, 'package.json'));
const { _electron: electron } = requireWindows('playwright-core');

async function testApplication() {
  const profile = await mkdtemp(join(tmpdir(), 'flightdeck-test-'));
  let app;
  try {
    app = await electron.launch({
      cwd: windows,
      executablePath: process.env.FLIGHTDECK_TEST_EXE || requireWindows('electron'),
      args: [...(process.env.FLIGHTDECK_TEST_EXE?[]:['.']), '--user-data-dir=' + profile],
      timeout: 30000
    });
    const page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForFunction(()=>typeof byId==='function');
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(20000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://**/*', route => route.abort());
    if(process.argv.includes('--ui-density-test')) {
      await mkdir(resolve(__dirname,'ui-artifacts'),{recursive:true});
      await reviewDesktopDensity(app,page);
      assert.deepEqual(errors,[]);
      return;
    }
    const introScript=await readFile(resolve(__dirname,'intro-check.js'),'utf8');
    await mkdir(resolve(__dirname,'ui-artifacts'),{recursive:true});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.addScriptTag({content:introScript});
    console.log(await page.evaluate(()=>verifyStartupAnimation()));
    await page.screenshot({path:resolve(__dirname,'ui-artifacts/startup-no-preference.png')});
    console.log(await page.evaluate(()=>verifyStartupCompletion()));
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.evaluate(()=>{splash.classList.remove('ready');splash.removeAttribute('aria-hidden');});
    console.log(await page.evaluate(()=>verifyStartupAnimation()));
    await page.screenshot({path:resolve(__dirname,'ui-artifacts/startup-reduce.png')});
    await page.evaluate(()=>{splash.classList.add('ready');splash.setAttribute('aria-hidden','true');});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.waitForSelector('#splash[aria-hidden="true"]', { state: 'attached' });
    assert.equal(await page.locator('#accessGate').isVisible(), true);
    assert.equal(await page.locator('#openDemo').count(), 0);
    assert.equal(await page.locator('[data-window-action]').count(), 1);
    assert.equal(await page.locator('[data-window-action=close]').isVisible(), true);

    await page.evaluate(() => {
      window.flightDeckSystemLanguages = ['ru'];
      applyLanguage();
      cloudSession = { user: { id: 'test-account', email: 'test@example.test' }, expiresAt: Date.now() + 3600000 };
      data.airports = [
        { icao: 'UUEE', name: 'Шереметьево', iata: 'SVO', timezone: 'Europe/Moscow' },
        { icao: 'USPP', name: 'Большое Савино', iata: 'PEE', timezone: 'Asia/Yekaterinburg' }
      ];
      render();
    });
    await page.locator('[data-action=settings]').click();
    assert.equal(await page.locator('#dialog input[name=themePreference]').count(), 5);
    assert.equal(await page.locator('#dialog input[name=themePreference]:checked').inputValue(), 'auto');
    assert.equal(await page.locator('#dialog .settings-list-section').filter({ has: page.locator('[data-action=update]') }).locator('h3').textContent(), 'Обновления');
    await page.locator('#dialog [data-action=close]').first().click();
    await page.locator('#dialog').waitFor({ state: 'hidden' });

    await page.locator('#sidebarPages [data-page=pilot]').click();
    assert.equal(await page.locator('.pilot-profile-actions #cloudLogout').isVisible(), true);
    await page.locator('[data-action=profile-name]').click();
    await page.locator('#profileNameForm input').fill('Тестовый пилот');
    await page.locator('#profileNameForm button[type=submit]').click();
    assert.equal(await page.locator('.pilot-name h2').textContent(), 'Тестовый пилот');

    await page.locator('[data-action=new]').click();
    const tabs = page.locator('[data-step-indicator]:visible');
    const activeStep = () => page.locator('[data-flight-step]:visible').getAttribute('id');
    const wizardSize = () => page.locator('#main[data-page=planner]').evaluate(el => [el.offsetWidth, el.offsetHeight]);
    const initialWizardSize = await wizardSize();
    for (const tab of [1, 2]) {
      await tabs.nth(tab).click();
      assert.equal(await activeStep(), 'planner-route');
    }
    for (const [name, value] of Object.entries({ flightCode: 'afl', number: '002s', date: '23.11.2026', dep: 'UUEE', arr: 'USPP', std: '2335', localArrival: '0615' })) {
      await page.locator('#editForm [name=' + name + ']').fill(value);
    }
    assert.equal(await page.locator('#editForm [name=number]').inputValue(), '002S');
    assert.equal(await page.locator('#editForm [name=airline]').inputValue(), 'Аэрофлот');
    assert.equal(await page.locator('#editForm [name=std]').inputValue(), '23:35');
    assert.equal(await page.locator('#editForm [name=localDeparture]').inputValue(), '02:35');
    assert.equal(await page.locator('#editForm [name=sta]').inputValue(), '01:15');
    assert.equal(await page.locator('#editForm [name=staDate]').inputValue(), '24.11.2026');
    assert.equal(await page.locator('[data-planner-clock]:visible').count(), 1);
    assert.match(await page.locator('[data-utc-time]:visible').textContent(), /^\d{2}:\d{2} UTC$/);
    assert.match(await page.locator('[data-utc-date]:visible').textContent(), /^\d{2}\.\d{2}\.\d{4}$/);
    const identity = await page.locator('.planner-route-header > *').evaluateAll(elements =>
      elements.map(el => ({ x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth })));
    assert.equal(identity[0].y, identity[1].y);
    assert.ok(identity[0].x < identity[1].x && Math.abs(identity[0].width - identity[1].width) <= 1);
    assert.equal(await page.locator('#editForm [name=note]').count(), 0);
    for (const [tail, model, classes] of [
      ['RA-73709', 'Airbus A321-211', { business: 16, economy: 167 }],
      ['RA-73155', 'Airbus A350-900', { business: 28, comfort: 24, economy: 264 }],
      ['RA-73132', 'Boeing 777-300ER', { business: 30, comfort: 48, economy: 324 }]
    ]) {
      await page.locator('#editForm [name=tail]').selectOption(tail);
      await page.locator('#plannerNext').click();
      const seatMap = page.locator('#plannerSeatMap');
      assert.equal(await seatMap.locator('.seat-model').textContent(), model);
      assert.equal((await wizardSize())[0], initialWizardSize[0]);
      assert.ok((await wizardSize())[1] <= initialWizardSize[1]);
      assert.equal(await seatMap.locator('.seat-legend').count(), 1);
      const drawn = await seatMap.locator('.seat-section').evaluateAll(sections => Object.fromEntries(sections.map(section =>
        [section.dataset.cabin, section.querySelectorAll('.cabin-seat').length])));
      assert.deepEqual(drawn, classes);
      const geometry = await seatMap.locator('.seat-row').evaluateAll(rows => rows.every(row => {
        const bounds = row.getBoundingClientRect();
        const left = row.querySelector('[data-bank=left]').getBoundingClientRect();
        const right = row.querySelector('[data-bank=right]').getBoundingClientRect();
        const center = row.querySelector('[data-bank=center]')?.getBoundingClientRect();
        return Math.abs(left.left - bounds.left) < 1 && Math.abs(right.right - bounds.right) < 1 &&
          (center ? Math.abs(center.left + center.right - bounds.left - bounds.right) < 2 &&
            left.right < center.left && center.right < right.left : left.right < right.left);
      }));
      assert.equal(geometry, true, model + ' seat banks must align with windows and aisles');
      const squareSeats = await seatMap.locator('.cabin-seat').evaluateAll(seats => seats.every(seat => {
        const { width, height } = seat.getBoundingClientRect();
        return width > 0 && Math.abs(width - height) < 0.1;
      }));
      assert.equal(squareSeats, true, model + ' seats must remain square');
      assert.equal(await page.locator('[data-planner-clock]:visible').count(), 1);
      assert.ok(await page.locator('#editForm [name=pax]').evaluate(field => Number(field.value) > 0 && Number(field.value) <= Number(field.max)));
      const positions = await page.locator('.planner-loading-grid > *').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().left));
      assert.ok(positions[0] < positions[1]);
      const sideGutter = await seatMap.evaluate(panel =>
        (panel.getBoundingClientRect().width - panel.querySelector('.seat-figure').getBoundingClientRect().width) / 2);
      if(sideGutter > 15) await page.screenshot({path:resolve(__dirname,'ui-artifacts/cabin-gutter.png')});
      assert.ok(sideGutter <= 15, model+' cabin gutter '+sideGutter+' '+JSON.stringify(await seatMap.evaluate(panel=>({panel:panel.getBoundingClientRect().toJSON(),figure:panel.querySelector('.seat-figure').getBoundingClientRect().toJSON(),style:getComputedStyle(panel).width,figureStyle:getComputedStyle(panel.querySelector('.seat-figure')).width}))));
      const passengerField = page.locator('#editForm [name=pax]');
      const capacity = Object.values(classes).reduce((sum, count) => sum + count, 0);
      for (const count of [0, 1, Math.floor(capacity / 2), capacity - 1, capacity, capacity + 1, 0]) {
        await passengerField.fill(String(count));
        const occupied = Math.min(count, capacity);
        const percent = Math.round(occupied / capacity * 100);
        assert.equal(await seatMap.locator('.seat-occupied').count(), occupied);
        assert.equal(await seatMap.locator('.cabin-seat:not(.seat-occupied)').count(), capacity - occupied);
        assert.equal(await page.locator('#plannerLoadTrack').getAttribute('aria-valuenow'), String(percent));
        assert.match(await page.locator('#plannerLoad').textContent(), new RegExp('^' + occupied + ' / ' + capacity));
        assert.equal(await passengerField.evaluate(field => field.validity.rangeOverflow), count > capacity);
        const counters = await seatMap.locator('[data-cabin-count]').evaluateAll(labels => Object.fromEntries(labels.map(label => [
          label.dataset.cabinCount, label.textContent
        ])));
        const occupiedByClass = await seatMap.locator('.seat-section').evaluateAll(sections => Object.fromEntries(sections.map(section =>
          [section.dataset.cabin, section.querySelectorAll('.seat-occupied').length])));
        assert.deepEqual(counters, Object.fromEntries(Object.entries(classes).map(([kind, total]) =>
          [kind, occupiedByClass[kind] + ' / ' + total])));
      }
      await passengerField.fill('');
      await page.locator('#plannerBack').click();
    }
    await tabs.nth(1).click();
    assert.equal(await activeStep(), 'planner-loading');
    await page.locator('#editForm [name=pax]').fill('42');
    await page.locator('#editForm [name=baggageKg]').fill('');
    await tabs.nth(0).click();
    await tabs.nth(2).click();
    assert.equal(await activeStep(), 'planner-loading');
    assert.equal(await page.locator('#editForm [name=baggageKg]').evaluate(field => field === document.activeElement), true);
    await page.locator('#editForm [name=baggageKg]').fill('735');
    await page.locator('#editForm [name=cargoKg]').fill('215');
    assert.equal(await page.locator('#plannerLoadTrack').getAttribute('aria-valuenow'), '10');
    assert.equal(await page.locator('#plannerLoadTrack').evaluate(el => getComputedStyle(el, '::after').content), 'none');
    await tabs.nth(2).click();
    assert.equal(await activeStep(), 'planner-review');
    assert.equal((await wizardSize())[0], initialWizardSize[0]);
      assert.ok((await wizardSize())[1] <= initialWizardSize[1]);
    assert.equal(await page.locator('[data-planner-clock]:visible').count(), 0);
    assert.match(await page.locator('#plannerSummary').textContent(), /42 \/ 402/);
    await tabs.nth(0).click();
    assert.equal(await activeStep(), 'planner-route');
    await tabs.nth(2).click();
    assert.equal(await activeStep(), 'planner-review');
    await tabs.nth(1).click();
    assert.equal(await activeStep(), 'planner-loading');
    assert.notEqual(await page.locator('#editForm [name=baggageKg]').inputValue(), '735');
    await page.locator('#editForm [name=pax]').fill('42');
    await page.locator('#editForm [name=baggageKg]').fill('735');
    await page.locator('#editForm [name=cargoKg]').fill('215');
    await page.locator('#plannerNext').click();
    await page.locator('#plannerSave').click();
    if(await page.locator('#confirmReturnFlight').count())await page.locator('#dialog [data-action=close]').click();
    await page.locator('#dialog').waitFor({ state: 'hidden' });
    await page.evaluate(() => { data.flights[0].note='legacy note'; });
    await page.locator('[data-action=edit]').click();
    assert.equal(await page.locator('#editForm [name=note]').count(), 0);
    await page.locator('#plannerSave').click();
    await page.locator('#dialog').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => data.flights[0].note), 'legacy note');
    await page.locator('#sidebarPages [data-page=journal]').click();
    assert.match(await page.locator('.flight-board').textContent(), /AFL 002S/);
    assert.equal(await page.evaluate(() => data.flights[0].pax), 42);
    assert.equal(await page.evaluate(() => (flightTimes(data.flights[0]).scheduledArrival - flightTimes(data.flights[0]).scheduledDeparture) / 60000), 100);

    await page.evaluate(() => {
      window.flightDeckUpdateAvailable('0.5.0', '<ul><li>Первое &amp; второе</li></ul>');
      openApplicationUpdate();
    });
    assert.equal(await page.locator('#releaseNotes li').textContent(), 'Первое & второе');
    await page.locator('#closeUpdate').click();

    await mkdir(resolve(__dirname, 'ui-artifacts'), {recursive:true});
    await page.evaluate(() => {
      const f=data.flights[0];
      Object.assign(f,{status:'Вылетел',date:'2026-11-27',std:'23:00',sta:'01:00',staDate:'2026-11-28',atd:'23:45',atdDate:'2026-11-27'});
      page='home'; render();
    });
    assert.equal(await page.locator('.flight-route-summary .day-offset').first().textContent(), '+1');
    assert.match(await page.locator('.flight-route-summary').textContent(), /01:45/);
    for(const theme of ['morning','day','evening','night']){
      await page.evaluate(theme=>{
        daylightPreference=theme;
        updateDaylight();
      },theme);
      await page.waitForTimeout(2600);
      assert.equal(await page.evaluate(()=>document.body.dataset.daylight),theme);
      await page.screenshot({path:resolve(__dirname,'ui-artifacts/home-'+theme+'.png')});
      const colors=await page.locator('.dashboard-card').evaluateAll(cards=>cards.map(card=>getComputedStyle(card).getPropertyValue('--section-rgb').trim()));
      assert.equal(new Set(colors).size,1);
    }
    await page.addScriptTag({content:await readFile(resolve(__dirname,'layout-check.js'),'utf8')});
    const layoutWindow=await app.browserWindow(page);
    const originalLayoutSize=await layoutWindow.evaluate(window=>window.getContentSize());
    for(const size of [[960,700],[1500,900]]) {
      await layoutWindow.evaluate((window,size)=>window.setContentSize(...size),size);
      for(const theme of ['morning','day','evening','night']) {
        console.log(await page.evaluate(theme=>verifyFlightLayout(theme,({morning:0,day:1,evening:2,night:6})[theme]),theme));
        await page.screenshot({path:resolve(__dirname,'ui-artifacts/layout-'+theme+'-'+size[0]+'.png')});
        await page.evaluate(()=>restoreFlightLayoutFixture());
      }
    }
    await layoutWindow.evaluate((window,size)=>window.setContentSize(...size),originalLayoutSize);
    for(const [width,height,language] of [[960,640,'ru'],[1500,900,'en']]) {
      await layoutWindow.evaluate((window,size)=>window.setContentSize(...size),[width,height]);
      console.log(await page.evaluate(language=>verifyIntroExperience(0,language),language));
      for(let step=0;step<5;step++) {
        await page.evaluate(step=>showIntroStep(step),step);
        await page.waitForTimeout(150);
        await page.screenshot({path:resolve(__dirname,'ui-artifacts/tour-'+width+'-'+step+'.png')});
      }
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.tour-overlay').count(),0);
      await page.evaluate(()=>{page='pilot';render();document.querySelector('.achievement-grid').scrollIntoView({block:'center'});});
      const strip=page.locator('.achievement-grid').last();
      if(await strip.evaluate(el=>el.scrollWidth>el.clientWidth)){
        await strip.focus();
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(200);
        assert.ok(await strip.evaluate(el=>el.scrollLeft)>0);
      }
      await page.screenshot({path:resolve(__dirname,'ui-artifacts/achievement-row-'+width+'.png')});
      await page.evaluate(()=>restoreIntroFixture());
    }
    await layoutWindow.evaluate((window,size)=>window.setContentSize(...size),originalLayoutSize);
    await page.addScriptTag({content:await readFile(resolve(__dirname,'p1-check.js'),'utf8')});
    for(const [width,height,language] of [[960,640,'ru'],[1500,900,'en']]) {
      await layoutWindow.evaluate((window,size)=>window.setContentSize(...size),[width,height]);
      console.log(await page.evaluate(language=>verifyP1Scenarios('cloud',language),language));
      for(const scenario of ['cloud','draft','undo']) {
        await page.evaluate(scenario=>showP1Scenario(scenario),scenario);
        await page.waitForTimeout(200);
        await page.screenshot({path:resolve(__dirname,'ui-artifacts/p1-'+scenario+'-'+width+'.png')});
      }
      await page.evaluate(()=>restoreP1Fixture());
    }
    await layoutWindow.evaluate((window,size)=>window.setContentSize(...size),originalLayoutSize);
    await page.locator('.flight-open').click();
    await page.waitForTimeout(400);
    await page.screenshot({path:resolve(__dirname,'ui-artifacts/card.png')});
    await page.locator('[data-action=record-times]').click();
    assert.equal(await page.locator('#editForm [name=pax]').count(),0);
    assert.equal(await page.locator('#editForm [name=std]').count(),0);
    await page.locator('#editForm [name=atdLocal]').fill('03:45');
    assert.equal(await page.locator('#editForm [name=atd]').inputValue(),'00:45');
    assert.equal(await page.locator('#editForm [name=atdDate]').inputValue(),'28.11.2026');
    await page.screenshot({path:resolve(__dirname,'ui-artifacts/editor.png')});
    await page.locator('#plannerSave').click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>data.flights[0].std),'23:00');
    assert.equal(await page.evaluate(()=>data.flights[0].pax),42);

    for(const key of ['fuel','bags','board','close']){
      await page.evaluate(key=>editStage(key),key);
      await page.locator('#stageForm [name=localDate]').fill('28.11.2026');
      await page.locator('#stageForm [name=localTime]').fill('02:30');
      assert.equal(await page.locator('#stageForm [name=date]').inputValue(),'27.11.2026');
      assert.equal(await page.locator('#stageForm [name=time]').inputValue(),'23:30');
      await page.screenshot({path:resolve(__dirname,'ui-artifacts/stage-'+key+'.png')});
      await page.locator('#stageForm button[type=submit],#stageForm button:not([type])').first().click();
      await page.locator('#dialog').waitFor({state:'hidden'});
      assert.equal(await page.evaluate(key=>data.flights[0].stages[key],key),'2026-11-27T23:30:00Z');
    }
    await page.evaluate(()=>{
      data.airports[0].hubLevel=2; data.airports[1].hubLevel=1;
      editFlight();
    });
    assert.deepEqual(await page.locator('#icaoChoices option').evaluateAll(options=>options.map(o=>o.value)),['USPP','UUEE']);
    const order=await page.locator('#editForm input').evaluateAll(inputs=>inputs.map(i=>i.name));
    assert.ok(order.indexOf('date')<order.indexOf('std'));
    assert.ok(order.indexOf('std')<order.indexOf('localDeparture'));
    await page.locator('#main [data-action=cancel-planner]').click();
    await page.locator('[data-action=settings]').click();
    assert.equal(await page.locator('#settingsTitle').evaluate(el=>getComputedStyle(el).outlineStyle),'none');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.body.dataset.inputMode),'keyboard');
    assert.notEqual(await page.locator('#dialog :focus').evaluate(el=>getComputedStyle(el).outlineStyle),'none');
    await page.locator('#dialog [data-action=close]').first().click();
    assert.equal(await page.locator('body').evaluate(el=>getComputedStyle(el).userSelect),'none');
    await page.evaluate(()=>editFlight(data.flights[0]));
    assert.equal(await page.locator('#editForm [name=atd]').evaluate(el=>getComputedStyle(el).userSelect),'text');
    await page.locator('#dialog [data-action=close]').first().click();
    for(const kind of ['flights','airports']){
      const before=await page.evaluate(()=>JSON.stringify(cloudSnapshot()));
      await page.evaluate(kind=>confirmCollectionClear(kind),kind);
      assert.equal(await page.locator('#confirmCollectionClear').isDisabled(),true);
      assert.equal(await page.locator('#clearConsent').isChecked(),false);
      await page.screenshot({path:resolve(__dirname,'ui-artifacts/clear-'+kind+'.png')});
      await page.locator('#dialog [data-action=close]').first().click();
      assert.equal(await page.evaluate(()=>JSON.stringify(cloudSnapshot())),before);
    }
    const beforeClear=await page.evaluate(()=>JSON.parse(JSON.stringify(data)));
    await page.evaluate(()=>{
      window.originalClearCollection=clearCloudCollection;
      clearCloudCollection=async kind=>{
        if(kind==='flights')data.flights=[];
        else {data.airportHistory=archiveFlightAirports(cloudSnapshot());data.airports=[];}
      };
    });
    for(const kind of ['flights','airports']){
      await page.evaluate(({fixture,kind})=>{data=structuredClone(fixture);confirmCollectionClear(kind);},{fixture:beforeClear,kind});
      await page.locator('#clearConsent').check();
      assert.equal(await page.locator('#confirmCollectionClear').isDisabled(),false);
      await page.locator('#confirmCollectionClear').click();
      await page.locator('#dialog').waitFor({state:'hidden'});
      const cleared=await page.evaluate(()=>JSON.parse(JSON.stringify(data)));
      assert.equal(cleared[kind].length,0);
      assert.deepEqual(cleared[kind==='flights'?'airports':'flights'],beforeClear[kind==='flights'?'airports':'flights']);
      assert.deepEqual(cleared.preferences,beforeClear.preferences);
    }
    await page.evaluate(fixture=>{clearCloudCollection=window.originalClearCollection;data=fixture;},beforeClear);
    await page.evaluate(()=>{
      page='fleet';render();
    });
    await page.screenshot({path:resolve(__dirname,'ui-artifacts/fleet.png')});
    await page.evaluate(()=>{page='pilot';render();});
    assert.equal(await page.locator('.achievement:not(.passenger-achievement) .achievement-mark svg').count(),7);
    assert.equal(await page.locator('.passenger-achievement:not(.earned) progress').count(),1);
    assert.equal(await page.locator('.passenger-achievement.is-locked progress').count(),0);
    await page.screenshot({path:resolve(__dirname,'ui-artifacts/achievements.png')});
    await page.evaluate(()=>{
      const base=data.flights[0];
      data.flights=['Выполнен','Выполнен','Вылетел','Подготовка','Запланирован','Задержан','Отменен','Уход на запасной'].map((status,index)=>({
        ...base,id:'color-'+index,status,date:'2026-11-27',std:'09:00',sta:'11:00',staDate:'2026-11-27',
        atd:['Выполнен','Вылетел','Уход на запасной'].includes(status)?'09:05':'',atdDate:'2026-11-27',
        ata:status==='Выполнен'?(index===0?'10:55':'11:30'):'',ataDate:'2026-11-27',
        diversionAirport:status==='Уход на запасной'?'UUWW':'',continuation:undefined
      }));
      page='journal';render();
    });
    const fills=await page.locator('.flight-board tbody:not(.board-date-heading) tr').evaluateAll(rows=>rows.map(row=>{
      const group=row.closest('.board-linked');
      const surface=getComputedStyle(group||row);
      return { image:surface.backgroundImage, color:surface.backgroundColor,
        unified:!group||getComputedStyle(row).backgroundImage==='none' };
    }));
    assert.ok(fills.length>=8);
    assert.ok(fills.every(fill=>fill.unified&&fill.image.includes('linear-gradient')&&fill.color==='rgba(0, 0, 0, 0)'), JSON.stringify(fills));
    await page.screenshot({path:resolve(__dirname,'ui-artifacts/journal-statuses.png')});
    await page.evaluate(()=>{page='airports';airportCountryFilter='RU';render();});
    assert.equal(await page.locator('.airport-list button').first().getAttribute('data-airport'),'USPP');
    await page.screenshot({path:resolve(__dirname,'ui-artifacts/airport-hubs.png')});
    await page.evaluate(()=>openAirportCard('USPP'));
    await page.locator('#airportCardForm [name=hubLevel]').selectOption('0');
    await page.locator('#airportCardForm button[type=submit]').click();
    assert.equal(await page.evaluate(()=>airport('USPP').hubLevel),0);
    assert.equal(await page.locator('.airport-list button').first().getAttribute('data-airport'),'UUEE');
    assert.equal(await page.locator('.airport-list .hub-badge').count(),1);
    if(process.env.FLIGHTDECK_EXPECT_MAPS==='1'){
      assert.equal(await page.evaluate(()=>!!tilesKey),true);
      await page.route('https://tiles.api-maps.yandex.ru/**',route=>route.continue());
      for(const section of ['pilot','airports']){
        await page.evaluate(section=>{
          data.flights=[{...data.flights[0],status:'Выполнен',atd:'09:00',ata:'11:00',diversionAirport:'',continuation:undefined}];
          page=section;airportCode='UUEE';airportCountryFilter='RU';render();
        },section);
        await page.waitForFunction(()=>document.querySelector('#onlineMap.loaded .tile-map-pictures img')?.naturalWidth>0,{},{timeout:30000});
        assert.match(await page.locator('.tile-map-pictures').evaluate(el=>getComputedStyle(el).filter),/invert/);
        assert.equal(await page.locator('.tile-map-credit').evaluate(el=>getComputedStyle(el).filter),'none');
        await page.locator('[data-tile-airport=UUEE]').click();
        if(section==='airports'){
          await page.locator('#airportCardForm').waitFor();
          await page.locator('main[data-page=airport] .airport-back').click();
        }
      }
      console.log('PASS: live dark basemaps in the installed Windows application');
    }

    await page.addScriptTag({content:await readFile(resolve(__dirname,'flight-updates-check.js'),'utf8')});
    const featureWindow=await app.browserWindow(page);
    for(const [width,height,language] of [[960,700,'ru'],[1500,900,'en']]){
      await featureWindow.evaluate((window,size)=>window.setContentSize(...size),[width,height]);
      console.log(await page.evaluate(language=>verifyFlightUpdates(language),language));
      for(const view of ['home','empty','planner','loading','loading-a350','loading-b777','fuel','fleet','fleet-a350','fleet-b777','profile','catalog','prompt','weather']){
        await page.evaluate(view=>captureFlightUpdateView(view),view);await page.waitForTimeout(500);
        await page.screenshot({path:resolve(__dirname,'ui-artifacts/flight-updates-'+view+'-'+width+'.png')});
      }
      await page.evaluate(()=>restoreFlightUpdateFixture());
    }
    await featureWindow.evaluate((window,size)=>window.setContentSize(...size),originalLayoutSize);
    // Real API smoke test covers both native transport and returned decoded schema.
    const live=await page.evaluate(async()=>{
      const ids=['UUEE','ULLI','KJFK','EGLL'];
      const products=await Promise.all(['metar','taf'].map(product=>window.flightDeckWeather.request(product,ids)));
      if(!products.every(Array.isArray)||!products[0].some(r=>r.rawOb)||!products[1].some(r=>r.rawTAF))throw Error('Live AWC reports unavailable');
      return products.map((rows,index)=>rows.map(r=>{const identity=weatherIdentity(r,index?'taf':'metar');if(!ids.includes(identity.id)||!identity.valid)throw Error('Invalid live weather identity/time');if(!index){const w=decodeAviationWeather(r);if(w.temp!==null&&!Number.isFinite(w.temp)||w.qnh!==null&&!Number.isFinite(w.qnh))throw Error('Invalid decoded weather');}return {icao:r.icaoId,raw:!!(r.rawOb||r.rawTAF),verified:true};}));
    });console.log('PASS: live METAR/TAF API',live);
    require('node:child_process').execFileSync(process.execPath,[resolve(__dirname,'visual-preview.cjs')],{stdio:'inherit'});
    const nativeWindow = await app.browserWindow(page);
    const initialSize = await nativeWindow.evaluate(window => window.getContentSize());
    const workArea = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workAreaSize);
    const bounds = await nativeWindow.evaluate(window => window.getBounds());
    const insets = [bounds.width - initialSize[0], bounds.height - initialSize[1]];
    assert.deepEqual(initialSize, [Math.min(1500, workArea.width-insets[0]), Math.min(900, workArea.height-insets[1])]);
    assert.equal(await nativeWindow.evaluate(window => window.isResizable()), false);
    assert.equal(await nativeWindow.evaluate(window => window.isMaximizable()), false);
    assert.equal(await nativeWindow.evaluate(window => window.isFullScreenable()), false);
    await page.evaluate(async()=>{await window.flightDeckWindow.request('maximize');await window.flightDeckWindow.request('fullscreen');});
    assert.equal(await nativeWindow.evaluate(window => window.isMaximized() || window.isFullScreen()), false);
    await page.locator('.window-brand').dblclick({force:true});
    assert.equal(await nativeWindow.evaluate(window => window.isMaximized()), false);
    assert.equal(await page.locator('[data-window-action]').count(),1);
    assert.equal(await page.locator('[data-window-action=close]').isVisible(),true);
    assert.equal(await page.evaluate(()=>navigator.windowControlsOverlay?.visible??false),false);
    assert.equal(await page.evaluate(()=>{
      const close=document.querySelector('[data-window-action=close]');
      const settings=document.querySelector('[data-action=settings]');
      const a=close.getBoundingClientRect(),b=settings.getBoundingClientRect();
      return a.width===b.width&&a.height===b.height&&Math.abs(a.y-b.y)<1&&
        getComputedStyle(close).borderRadius===getComputedStyle(settings).borderRadius;
    }),true);
    assert.equal(await app.evaluate(({screen,BrowserWindow})=>{
      const frame=BrowserWindow.getAllWindows()[0].getBounds(),area=screen.getDisplayMatching(frame).workArea;
      return frame.x>=area.x&&frame.y>=area.y&&frame.x+frame.width<=area.x+area.width&&frame.y+frame.height<=area.y+area.height;
    }),true);
    await nativeWindow.evaluate(window=>{window.focus();window.webContents.focus();});
    for (const key of ['F11','Alt+Enter','Control+Shift+f']) {
      await page.keyboard.press(key);
      assert.equal(await nativeWindow.evaluate(window => window.isFullScreen() || window.isMaximized()), false);
    }
    assert.deepEqual(await nativeWindow.evaluate(window => window.getContentSize()), initialSize);
    assert.equal(await nativeWindow.evaluate(window => window.isResizable()), false);
    await page.evaluate(()=>window.flightDeckWindow.request('minimize'));
    await waitFor(() => nativeWindow.evaluate(window => window.isMinimized()));
    await nativeWindow.evaluate(window => { window.restore(); window.focus(); });
    assert.deepEqual(errors, []);
    await page.evaluate(()=>{
      queueCloudSync=()=>{};cloudSession={user:{id:'draft-disk-test'},expiresAt:Date.now()+3600000};journalOwner='draft-disk-test';data={airports:[{icao:'UUEE',timezone:'Europe/Moscow'},{icao:'ULLI',timezone:'Europe/Moscow'}],flights:[]};tail=fleet[0].tail;
      setDaylightPreference('evening');
      editFlight(null,false,{dep:'UUEE',arr:'ULLI',date:'2027-01-01',std:'10:00',sta:'11:00'});
      const form=byId('editForm');form.restorePlanningStep(2);
      form.elements.pax.value='7';form.elements.pax.dispatchEvent(new Event('input',{bubbles:true}));
      form.elements.baggageKg.value='140';form.elements.cargoKg.value='14';savePlannerDraft(form);
    });
    const closed = app.waitForEvent('close', { timeout: 10000 });
    await page.evaluate(()=>closeFlightPlanner());
    await page.locator('[data-window-action=close]').click();
    await closed;
    app = await electron.launch({cwd:windows,executablePath:process.env.FLIGHTDECK_TEST_EXE||requireWindows('electron'),args:[...(process.env.FLIGHTDECK_TEST_EXE?[]:['.']),'--user-data-dir='+profile],timeout:30000});
    const restarted=await app.firstWindow();await restarted.waitForLoadState('domcontentloaded');await restarted.waitForFunction(()=>typeof requestNewFlight==='function');
    assert.equal(await restarted.evaluate(()=>data.flightDraft?.owner),'draft-disk-test');
    assert.equal(await restarted.evaluate(()=>Number.isFinite(data.flightDraft?.lastEditedAt)),true);
    assert.equal(await restarted.evaluate(()=>document.body.dataset.daylight),'evening');
    await restarted.evaluate(()=>{cloudSession={user:{id:'draft-disk-test'},expiresAt:Date.now()+3600000};journalOwner='draft-disk-test';queueCloudSync=()=>{};requestNewFlight();});
    await restarted.locator('#resumeFlightDraft').click();
    assert.equal(await restarted.locator('#editForm').getAttribute('data-planning-step'),'2');
    assert.equal(await restarted.locator('#editForm [name=pax]').inputValue(),'7');
    assert.equal(await restarted.locator('#editForm [name=baggageKg]').inputValue(),'140');
    assert.equal(await restarted.locator('#editForm [name=cargoKg]').inputValue(),'14');
    console.log('PASS: Windows application restart preserves draft, owner, prompt, values and last step');

    console.log('PASS: Windows startup, settings, profile, flight planning, journal, release notes, and native window actions');
  } finally {
    await Promise.race([app?.close(),new Promise(resolve=>setTimeout(resolve,10000))]);
    await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(()=>{});
  }
}

async function reviewDesktopDensity(app,page) {
    await page.addScriptTag({content:await readFile(resolve(__dirname,'density-check.js'),'utf8')});
    const densityWindow=await app.browserWindow(page);
    for(const [width,height,language] of [[1500,900,'ru'],[960,700,'en'],[800,600,'en']]) {
      await densityWindow.evaluate((window,size)=>window.setContentSize(...size),[width,height]);
      const effective=await page.evaluate(()=>[innerWidth,innerHeight]);
      if(effective[0]!==width||effective[1]!==height)await page.setViewportSize({width,height});
      assert.deepEqual(await page.evaluate(()=>[innerWidth,innerHeight]),[width,height]);
      await page.evaluate(language=>prepareDensityReview(language),language);
      const views=await page.evaluate(small=>small?['home','center','flight-weather','planner','loading','loading-a350','loading-b777','settings','login','theme-morning','theme-day','theme-evening','theme-night']:densityViews,width<960);
      for(const view of views) {
        const result=await page.evaluate(view=>densityView(view),view);
        await page.screenshot({path:resolve(__dirname,'ui-artifacts/density-windows-'+width+'-'+view+'.png')});
        assert.deepEqual(result.failures,[],JSON.stringify(result));
      }
      console.log('PASS: all density review screens at '+width+'×'+height+' ('+language+')');
    }
}

async function waitFor(condition) {
  const deadline = Date.now() + 7000;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('Expected native window state was not reached');
}

testApplication().catch(error => { console.error(error); process.exit(1); });

# История выпусков

## v0.9.1

- Если журнал не удалось прочитать, приложение защищает его от перезаписи. При создании рейса и установке обновления FlightDeck ждёт подтверждения сохранения данных.
- При удалении и восстановлении рейса все связанные участки перемещаются вместе. При импорте журнал проверяется на дубли и ошибки во времени и загрузке.
- Исправили расчёт длительности рейсов с посадкой на запасном аэродроме. При смене борта приложение проверяет загрузку и пересечения с другими рейсами на всех участках.
- В полётном центре теперь один блок управления статусом. Для перехода к следующему статусу передвиньте ползунок. Чтобы выбрать другой, нажмите «Другой статус» и подтвердите выбор ползунком.
- В редакторе рейса вылет и прилёт теперь стоят рядом. Исправили наложения при переключении экранов и открытии формы нового рейса.

### English

- If FlightDeck can’t read your logbook, it protects it from being overwritten. When you create a flight or install an update, FlightDeck waits for confirmation that your data has been saved.
- Deleting or restoring a flight now moves all linked legs together. FlightDeck checks imported logbooks for duplicates, timing errors and invalid loads.
- Fixed flight duration calculations after diversions. When you change aircraft, FlightDeck checks the load and scheduling conflicts on every leg.
- The flight center now has one set of status controls. Slide to advance to the next status, or choose “Other status” and slide to confirm your choice.
- Departure and arrival fields now appear side by side in the flight editor. Fixed overlapping controls when switching screens and opening the new flight form.

## v0.9.0

- На главной теперь видны ход рейса, время по плану и по факту, прогноз прилёта и погода в обоих аэропортах. Переключайте борта на нижней панели.
- В полётном центре кнопка «К этапам» ведёт к следующей отметке. Чтобы записать текущее время или сменить статус, передвиньте ползунок. Если время неизвестно, оставьте поле пустым.
- В журнале можно искать рейсы по дате всего рейса или отдельного участка. Откройте рейс, чтобы посмотреть итог или повторить маршрут.
- Во флоте рядом с данными самолёта теперь доступна схема салона. Из рейса можно открыть аэропорт по его коду и вернуться обратно.
- Погода показывает облачность, осадки и время суток в аэропорту. В настройках можно выбрать одну из четырёх тем, включить автоматическую смену темы или отключить анимации.
- Теперь можно создать аккаунт прямо в приложении и подтвердить адрес по электронной почте.
- В Windows исправили изменение размера окна при переносе между экранами с разным масштабом.

### English

- Home now shows flight progress, scheduled and actual times, estimated arrival and weather at both airports. Use the bottom bar to switch aircraft.
- In the flight center, jump to the next milestone. Slide to record the current time or change the flight status. If you don’t know a time, leave it blank.
- Search the logbook by flight date or by the date of an individual leg. Open a flight to view its summary or repeat the route.
- Fleet now shows the cabin layout alongside aircraft details. Select an airport code in a flight to open the airport and return to the same flight.
- Weather scenes reflect cloud cover, precipitation and the local time of day. In Settings, choose one of four themes, switch themes automatically or turn off animations.
- Create an account in the app and confirm your email address.
- On Windows, the window now keeps its size when you move it between displays with different scaling settings.

## v0.8.0

- Переработали полётный центр. План и факт теперь видны рядом, а приложение подсказывает следующий шаг. Этап подготовки можно пропустить или отметить задним числом.
- Рейс можно повторить или сохранить как шаблон. Для обратного вылета задайте время стоянки. Незаконченные планы хранятся на этом компьютере 12 часов после последней правки.
- В журнале появились итоги рейса по участкам и заметки. Совмещайте поиск с фильтрами и сохраняйте выбранные рейсы в CSV или PDF.
- На карте теперь видны фактические маршруты с посадками на запасных аэродромах. Планы можно посмотреть отдельно. В профиле появилась статистика за выбранный период.
- Перед заменой журнала можно сравнить данные. Удалённые рейсы можно вернуть из корзины.
- Если вы забыли пароль, запросите письмо на экране входа. Откройте ссылку на том же компьютере и оставьте FlightDeck открытым до смены пароля.

### English

- The redesigned flight center shows planned and actual times side by side and suggests what to do next. You can skip a preparation step or enter its time later.
- Repeat a flight or save a route as a template. Set the turnaround time for your return flight. Drafts stay on this computer for 12 hours after your last edit.
- The logbook now includes a summary of each leg and space for notes. Combine search and filters, then save the results as a CSV or PDF.
- The map shows routes actually flown, including landings at alternate airports. View plans separately and choose a date range for your profile statistics.
- Compare changes before replacing your logbook and restore deleted flights from the trash.
- Forgot your password? Request a reset email on the sign-in screen. Open the link on the same computer and keep FlightDeck open until you change your password.

## v0.7.9

- После активного рейса приложение показывает ближайший будущий вылет.
- Планы с прошедшим STD можно открыть в журнале без изменения их статуса.
- Для рейса с уходом на запасной отдельно показаны отклонения прилёта всего рейса и последнего участка.
- При планировании продолжения учитывается последняя фактическая посадка, а время прилёта вводится отдельно.
- Проверка времени не позволяет сохранить новую нулевую или отрицательную длительность.
- При возможном дубле или пересечении рейсов одного борта можно вернуться к вводу или подтвердить сохранение.

### English

- After the active flight, FlightDeck shows the next scheduled departure.
- You can open plans past their STD in the logbook without changing their status.
- Diverted flights show separate arrival differences for the whole flight and the final leg.
- Onward planning accounts for the last actual landing and leaves arrival time for you to enter.
- New or edited times must give a positive flight duration.
- Possible duplicates and overlapping flights on the same aircraft now prompt you to review or save anyway.

## v0.7.8

- При изменении профиля сохраняются дополнительные данные журнала и архивных аэропортов.
- Если журнал не изменился, фоновая синхронизация проверяет только его версию.
- Правки во время синхронизации сохраняются на компьютере до отправки.
- Повреждённая копия больше не заменяет журнал.
- Налёт после посадки перестал расти при неполных данных об уходе на запасной.
- Отменённые участки больше не влияют на подсчёт пассажиров и посадок.
- Обратная связь открывается в GitHub Issues.

### English

- Profile changes preserve extra logbook and archived airport data.
- Background sync checks only the version when the logbook is unchanged.
- Edits made during sync stay on your computer until uploaded.
- Invalid backups no longer replace the logbook.
- Flight time stops increasing after landing even when diversion times are missing.
- Cancelled legs no longer affect passenger and landing totals.
- Feedback now opens GitHub Issues.

## v0.7.7

- Журнал использует общие колонки для обычных рейсов и рейсов с несколькими участками.
- В подробностях видны исходный маршрут, история участков и итог рейса.
- Фактическое время участка и данные рейса редактируются в отдельных формах.
- Флаги стран и территорий отображаются офлайн на macOS и Windows.
- Экран погоды показывает только доступные параметры, прогноз и исходные сводки.
- Аэропорт можно удалить из каталога с сохранением сведений в истории.
- Рядом с часами показан аэропорт последней фактической посадки.
- Форма добавления рейса больше не загружает погоду.
- В карточке аэропорта видны фактические прилёты по каждому борту.

### English

- All logbook rows use the same columns, including grouped legs.
- Flight details show the original route, individual legs and trip totals.
- Actual times and flight details have separate editors.
- Country and territory flags display offline on macOS and Windows.
- Weather details show available metrics, forecasts and raw reports.
- Airports can be removed from the catalog while preserving flight history.
- The clock also shows the airport of the latest recorded landing.
- The new-flight planner no longer requests weather.
- Airport cards show recorded arrivals by aircraft registration.

## v0.7.6

- В журнале содержимое строк и кнопки подробностей выровнены по вертикальному центру.
- Строки настроек и карточки тем стали просторнее, кнопка закрытия видна при прокрутке.
- На главной выровнены строки местного времени, города и коды аэропортов.

### English

- Logbook row contents and detail buttons are vertically centered.
- Settings rows and theme cards have more room, and the close button stays visible while scrolling.
- Local times, city names and airport codes align on the home screen.

## v0.7.5

- Выровнены строки журнала и упрощены даты, время и плашки.
- Разделитель между участками рейса плавно исчезает к краям.
- На главной полоска прогресса расположена между аэропортами и подписывает промежуточные посадки.
- В узком окне боковое меню сворачивается до иконок.
- Во флоте исправлена рамка выбранного самолёта.
- В профиле выровнены показатели и карточки достижений.

### English

- Logbook rows are aligned, with clearer dates, times and status badges.
- The divider between legs fades at both ends.
- The home progress bar sits between the airports and labels intermediate stops.
- The sidebar collapses to icons in narrow windows.
- Fixed the outline around the selected aircraft.
- Aligned profile statistics and achievement cards.

## v0.7.4

- На главной виден весь маршрут от исходного вылета до назначения.
- Промежуточные посадки отмечены на полоске прогресса.
- В журнале снова видны отметки следующих суток.
- В журнале посадка на запасном отмечается без оценки задержки.
- Настройки собраны в один список с наглядным выбором темы.
- В профиле выделены общее время, пассажиры и ближайшая награда.
- На Mac ⌘W закрывает окно, а ⌘Q сразу завершает приложение.

### English

- The home screen shows the route from the original departure to the original destination.
- Diversion stops appear on the progress bar.
- The logbook shows next-day markers again.
- The logbook marks alternate landings without rating their arrival time.
- Settings use one list with a clearer theme picker.
- The profile highlights total flight time, passengers and the next award.
- On Mac, ⌘W closes the window and ⌘Q quits the app immediately.

## v0.7.3

- Участки рейса с уходом показаны в журнале от последнего к первому.
- Цвет группы показывает, вовремя ли рейс прибыл в исходный аэропорт назначения.
- Одна стрелка открывает историю всех участков.
- Время нового продолжения подставляется из исходного плана прилёта.

### English

- Diverted flight legs appear newest first in the logbook.
- The group colour shows whether the flight reached its original destination on time.
- One arrow opens the history of all flight legs.
- New onward legs start with the original scheduled arrival time.

## v0.7.2

- Участки рейса снова видны в журнале, а полный маршрут — на главной.
- Общая задержка и задержка отдельных участков подписаны отдельно.
- Исправлено отображение дат, времени и цветных плашек.
- Можно исправить время выполненного участка в истории рейса.

### English

- Flight legs are visible in the logbook again, and the full route is on the home screen.
- Overall and individual leg delays are labelled separately.
- Fixed the display of dates, times and coloured status badges.
- You can correct the times of a completed leg in the flight history.

## v0.7.1

- После посадки на запасном можно запланировать следующий участок рейса.
- Самолёт может повторно уйти на тот же или другой запасной.
- Перегоночный участок можно выполнить без пассажиров.
- В журнале один рейс занимает одну строку. В подробностях видны все его участки.
- Пассажиры учитываются один раз после завершения всего рейса.
- Примечания к рейсам убраны из интерфейса.
- На Mac ⌘W сворачивает окно, а удержание ⌘Q в течение секунды завершает приложение.

### English

- After landing at an alternate, you can plan the next leg.
- A flight can divert again to the same or a different airport.
- A ferry leg can fly without passengers.
- Each flight has one logbook row. Flight details show every leg.
- Passengers count once when the entire flight is complete.
- Flight notes have been removed from the interface.
- On Mac, ⌘W minimizes the window. Hold ⌘Q for one second to quit.

## v0.7.0

### Что изменилось с 0.6.0

- Выполнен редизайн карточки рейса и главного экрана.
- Обновлены верхняя панель, шрифты и матовое оформление.
- Поздний вылет и прилёт выделены жёлтым, ранний и точный — зелёным.
- Действия рейса перенесены в верхнюю часть Полётного центра.
- Улучшена читаемость статусов в журнале.
- Добавление рейса открывается на отдельной странице.
- Черновик восстанавливается после перезапуска и хранится 12 часов после последней правки.
- Фактическое время можно заполнить по плану и изменить в UTC или Local.
- Время окончания посадки автоматически подставляется через 20 минут после начала.
- Исправлено повторное предложение добавить обратный рейс.
- Погода по маршруту дополнена прогнозом, исходными сводками и копированием.
- Последняя доступная погода сохраняется для просмотра без интернета.
- Аэропорты открываются на отдельных страницах. Каталог запоминает поиск и позицию.
- Обновлены карточки и характеристики самолётов, схемы салонов, хабы и профиль.
- Улучшена случайная и ручная загрузка пассажиров, багажа и груза.
- Количество топлива можно ввести при записи заправки. Вес пересчитывается после сохранения.
- В профиле появился общий итог перевезённых пассажиров и пять достижений.
- Добавлен ручной выбор темы.
- Улучшены заставка и обучение с учётом настройки уменьшения движения.
- Окно подстраивается под экран. На Mac сохранён полный экран, на Windows появилась кнопка закрытия.
- Исправлен вылет приложения при закрытии окна на Mac.
- Заметки об обновлении показываются на языке интерфейса.

### English

#### What changed since 0.6.0

- Redesigned the flight card and Home screen.
- Updated the toolbar, number fonts, and frosted glass appearance.
- Late departures and arrivals appear in yellow. Early and on-time events appear in green.
- Flight actions moved to the top of Flight Center.
- Made flight statuses easier to read in the logbook.
- New flights open on a dedicated page.
- Drafts survive a restart and expire 12 hours after the last edit.
- Actual times can start from the schedule and be edited in UTC or local time.
- Boarding closes 20 minutes after it starts by default.
- Fixed repeated prompts to add a return flight.
- Route weather includes forecasts and original reports you can copy.
- The last available airport weather is saved for offline viewing.
- Airports have dedicated pages. The catalog remembers your search and position.
- Updated aircraft cards and specifications, cabin diagrams, hubs, and the profile.
- Improved automatic and manual entry of passengers, baggage, and cargo.
- Fuel can be recorded with refueling. Aircraft weight updates after you save.
- The profile shows total passengers carried and five passenger milestones.
- Added manual theme selection.
- Improved startup and the tutorial, with support for Reduce Motion.
- The window adapts to your screen. Mac keeps full screen, and Windows has a close button.
- Fixed a Mac crash when closing the window.
- Update notes follow the app language.

## v0.6.0

### Что изменилось с 0.5.0

- Добавлена авиационная погода с прогнозом и исходными сводками.
- Последняя доступная погода сохраняется для просмотра без интернета.
- Обновлены главная, карточка рейса, флот и значки достижений.
- Изменённое плановое время зачёркивается. Переход суток выделен отдельно.
- Фактическое время рейса и этапов можно вводить в UTC и местном времени.
- Запись времени этапа и смена статуса выполняются отдельно.
- Ошибочное завершение рейса можно отменить.
- Добавлены автоматическая загрузка, характеристики самолётов и расчёт веса.
- Маршрут можно очистить, сохранив данные других этапов.
- После сохранения можно сразу добавить обратный рейс.
- Черновик сохраняется при добавлении недостающего аэропорта.
- Перед заменой локального или облачного журнала видны различия и запрос подтверждения.
- Карты стали тёмными. Хабы можно отметить и синхронизировать между компьютерами.
- Журнал и аэропорты можно очищать отдельно с сохранением профиля.
- Названия удалённых аэропортов видны в старых рейсах.
- Улучшены заставка, обучение и управление с клавиатуры.
- Достижения можно прокручивать по горизонтали.
- Исправлена работа системных кнопок окна и возврат из полноэкранного режима.

### English

#### What changed since 0.5.0

- Added aviation weather with forecasts and original reports.
- The last available weather is saved for offline viewing.
- Updated Home, the flight card, the fleet, and achievement icons.
- Changed scheduled times are crossed out. Date changes are marked separately.
- Actual flight times and preparation times can be entered in UTC or local time.
- Logging a preparation time and changing the flight status are separate actions.
- An accidental completion can be undone.
- Added automatic loads, aircraft specifications, and weight estimates.
- The route can be cleared while keeping the other steps.
- A return flight can be added after saving.
- Flight drafts are kept while adding a missing airport.
- Changes are shown for confirmation before replacing a local or cloud logbook.
- Maps are darker. Hub designations sync between computers.
- Flights and airports can be cleared separately while preserving the profile.
- Names of deleted airports remain visible in past flights.
- Improved startup, the tutorial, and keyboard navigation.
- Achievements scroll horizontally.
- Fixed the window controls and restoration after full screen.

## v0.5.0

- Обновлены главный экран и карточка рейса.
- Все разделы и окно обновления используют цвета выбранной темы.
- Главная показывает выполняемый рейс, затем ближайший запланированный, затем последний завершённый. Учитываются продолжения через запасной аэропорт.
- В редактировании рейса остались фактические данные и тайминги. Время UTC и местное время пересчитываются в обе стороны.
- После вылета показывается расчётное время прилёта, после посадки — фактическое. Переход на следующие сутки отмечается плашкой «+1», «+2» и далее.
- Убраны счётчик и упоминания уходов на второй круг.
- Обновления проверяются при запуске и каждые 30 минут.
- Добавление рейса разделено на маршрут, загрузку и проверку данных. Можно сразу добавить обратный рейс.
- Добавлены схемы салонов A321, A350 и Boeing 777 с отображением загрузки по классам.
- В профиле появилась карта перелётов, в каталоге — интерактивная карта аэропортов и отдельные карточки с их настройками.
- Улучшены синхронизация при смене аккаунта и сравнение локального и облачного журналов.
- В профиле можно изменить имя и выйти из аккаунта. Сброс журнала и проверка обновлений доступны в настройках.
- Исправлены полноэкранный режим Windows, возврат рейса в запланированные и расчёт фактической продолжительности полёта.

### English

- Updated Home and the flight card.
- All sections and update dialogs follow the selected theme.
- Home shows the active, next scheduled, or last completed flight, including diversions.
- Flight editing covers actual flight and preparation times in UTC and local time.
- Estimated arrival appears after takeoff and actual arrival after landing. Date changes are marked.
- Removed go-around counts and references.
- Updates are checked at startup and every 30 minutes.
- Flight creation has route, load, and review steps. You can add a return flight immediately.
- Added cabin diagrams and cabin class loads for the A321, A350, and Boeing 777.
- Added a profile flight map, an interactive airport map, and airport settings pages.
- Improved account switching and local and cloud logbook comparison.
- Edit your name or sign out in the profile. Clear the logbook or check for updates in settings.
- Fixed Windows full screen, returning a flight to scheduled, and actual flight duration.

## v0.4.0

- На главной появились карточка рейса, активность, флот и аэропорты.
- Оформление меняется по времени суток. Обновлены навигация и окно добавления рейса.
- В полётном центре можно отдельно отмечать этапы подготовки и менять статус рейса.
- Возвращены стандартные кнопки окна macOS. Язык определяется настройками системы.

<p align="center">
  <img src="brand.png" width="120" height="120" alt="FlightDeck">
</p>
<h1 align="center">FlightDeck</h1>
<p align="center"><strong>Планировщик и журнал полётов для авиасимуляторов</strong><br>
Windows · macOS &nbsp; / &nbsp; Русский · English</p>

<p align="center">
  <strong><a href="https://github.com/valerii-palch/FlightDeck/releases/latest">Скачать FlightDeck</a></strong> &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Что нового</a> &nbsp;·&nbsp;
  <a href="https://github.com/valerii-palch/FlightDeck/issues/new/choose">Обратная связь</a> &nbsp;·&nbsp;
  <a href="#english-guide">English</a>
</p>

Спланируйте рейс, рассчитайте загрузку самолёта и следите за временем в пути. После посадки сравните план с фактом и посмотрите, как изменились карта маршрутов и общий налёт.

<a name="screenshots"></a>

## Как выглядит FlightDeck

<a href="https://raw.githubusercontent.com/valerii-palch/FlightDeck/f63b05ca5a347d2ec9cd5bd8333a392758e88567/0.9.1/home.jpg"><img src="https://raw.githubusercontent.com/valerii-palch/FlightDeck/f63b05ca5a347d2ec9cd5bd8333a392758e88567/0.9.1/home.jpg" width="100%" alt="Главная в ночной теме. Рейс Москва — Нячанг, время до прилёта, погода и активность за месяц"></a>

<table>
  <tr>
    <td width="50%" align="center"><a href="https://raw.githubusercontent.com/valerii-palch/FlightDeck/f63b05ca5a347d2ec9cd5bd8333a392758e88567/0.9.1/fleet.jpg"><img src="https://raw.githubusercontent.com/valerii-palch/FlightDeck/f63b05ca5a347d2ec9cd5bd8333a392758e88567/0.9.1/preview/fleet.jpg" width="100%" alt="Airbus A350-900 и схема салона на 316 мест в дневной теме"></a><br><strong>Флот · Fleet</strong></td>
    <td width="50%" align="center"><a href="https://raw.githubusercontent.com/valerii-palch/FlightDeck/f63b05ca5a347d2ec9cd5bd8333a392758e88567/0.9.1/payload.jpg"><img src="https://raw.githubusercontent.com/valerii-palch/FlightDeck/f63b05ca5a347d2ec9cd5bd8333a392758e88567/0.9.1/preview/payload.jpg" width="100%" alt="Размещение пассажиров по классам, багаж и груз в вечерней теме"></a><br><strong>Загрузка · Payload</strong></td>
  </tr>
  <tr>
    <td width="50%" align="center"><a href="https://raw.githubusercontent.com/valerii-palch/FlightDeck/f63b05ca5a347d2ec9cd5bd8333a392758e88567/0.9.1/weather.jpg"><img src="https://raw.githubusercontent.com/valerii-palch/FlightDeck/f63b05ca5a347d2ec9cd5bd8333a392758e88567/0.9.1/preview/weather.jpg" width="100%" alt="Погода в Нячанге и прогноз ко времени прилёта"></a><br><strong>Погода · Weather</strong></td>
    <td width="50%" align="center"><a href="https://raw.githubusercontent.com/valerii-palch/FlightDeck/f63b05ca5a347d2ec9cd5bd8333a392758e88567/0.9.1/logbook.jpg"><img src="https://raw.githubusercontent.com/valerii-palch/FlightDeck/f63b05ca5a347d2ec9cd5bd8333a392758e88567/0.9.1/preview/logbook.jpg" width="100%" alt="Рейсы по датам, фактическое время и задержки в утренней теме"></a><br><strong>Журнал · Logbook</strong></td>
  </tr>
</table>

<p align="center"><sub>FlightDeck 0.9.1 · macOS · Демонстрационные данные · Нажмите на снимок, чтобы увеличить</sub></p>

## Скачать и установить

На [странице последнего выпуска](https://github.com/valerii-palch/FlightDeck/releases/latest) откройте **Assets** и выберите один установщик.

| Платформа | Какой файл выбрать |
| --- | --- |
| **Windows 10 или 11** · x64 и ARM64 | Файл с окончанием `-Windows-Setup.exe` |
| **macOS 13 и новее** · Apple Silicon и Intel | Файл с расширением `.pkg` |

Откройте скачанный файл и следуйте подсказкам установщика. Файлы `.blockmap`, `.yml` и `.json` приложение загружает само при обновлении.

> **Хотите сначала посмотреть?** На экране входа нажмите **«Открыть демо»**. Примеры рейсов можно просматривать без регистрации.

## Первый рейс

1. **Войдите в аккаунт.** Выберите «Продолжить с Google» или «Зарегистрироваться». При регистрации по электронной почте откройте ссылку из письма на том же компьютере, оставив FlightDeck открытым.
2. **Нажмите «Добавить рейс».** Выберите борт, аэропорты и время вылета и прилёта. Используйте UTC или местное время аэропорта. FlightDeck пересчитает время и покажет смену даты.
3. **Проверьте загрузку.** Сгенерируйте загрузку или введите данные вручную. Проверьте число пассажиров и массу багажа и груза. Схемы салонов доступны для Airbus A321, Airbus A350 и Boeing 777.
4. **Откройте «Полетный центр».** Нажмите «К этапам», чтобы перейти к следующей отметке. Передвиньте ползунок, чтобы записать время или сменить статус. Если время неизвестно, оставьте поле пустым.
5. **Найдите рейс в журнале.** Откройте запись, чтобы посмотреть итог или повторить маршрут. Выбранные рейсы можно сохранить в CSV или PDF.

## Что ещё есть в FlightDeck

- **Главная** показывает ход рейса, прогноз прилёта и погоду в обоих аэропортах. Нажмите на код аэропорта, чтобы открыть его карточку.
- **Погода** показывает ветер, видимость, облачность и прогноз. В подробной сводке доступны исходные сообщения METAR, SPECI и TAF.
- **Уход на запасной** сохраняет связь между участками. Если вы продолжите полёт до пункта назначения, весь маршрут останется в одном рейсе.
- **Профиль** показывает карту маршрутов, налёт и достижения.
- В **настройках** можно выбрать одну из четырёх тем, включить автоматическую смену темы или отключить анимации.

## Как сохранить журнал

Войдите в один и тот же аккаунт на обоих компьютерах. Для входа, синхронизации, онлайн-карт и свежей погоды нужен интернет. Если связь прервётся, приложение сохранит изменения на компьютере и отправит их после подключения.

| Задача | Куда перейти |
| --- | --- |
| Продолжить незаконченный план | **Добавить рейс** → выберите черновик. Он доступен 12 часов после последней правки на этом компьютере. |
| Вернуть удалённый рейс | **Настройки → Корзина рейсов**. Связанные участки восстановятся вместе. |
| Сохранить копию журнала | **Настройки → Резервная копия → Сохранить JSON** |
| Вернуться к прежнему состоянию | **Настройки → История восстановления** на том компьютере, где меняли журнал |

**Перед импортом JSON сохраните отдельную копию текущего журнала.** Выберите файл и нажмите «Сравнить копии». После подтверждения импорт заменит текущий журнал, а изменения попадут в очередь синхронизации.

## Обновление и помощь

FlightDeck проверяет наличие новой версии при запуске. Для ручной проверки откройте **Настройки → Обновить приложение**. В окне обновления можно прочитать список изменений перед установкой.

[Сообщить об ошибке](https://github.com/valerii-palch/FlightDeck/issues/new?template=bug_report.md) · [Предложить улучшение](https://github.com/valerii-palch/FlightDeck/issues/new?template=feature_request.md)

Обращения публичны. Скройте личные данные на снимках экрана и не прикладывайте файлы журнала, пароли или ссылки из писем.

---

<a name="english-guide"></a>

## English

**FlightDeck is a flight planner and logbook for flight simulation.** Plan a route, set passenger and cargo loads, and track your flight from preparation to arrival. Review actual times against the schedule, revisit routes on the map and export selected flights to CSV or PDF.

[Screenshots](#screenshots) · [Download the latest release](https://github.com/valerii-palch/FlightDeck/releases/latest) · [Release notes](CHANGELOG.md) · [Report a bug](https://github.com/valerii-palch/FlightDeck/issues/new?template=bug_report.md) · [Suggest a feature](https://github.com/valerii-palch/FlightDeck/issues/new?template=feature_request.md)

- **Windows 10 or 11** · Choose the `-Windows-Setup.exe` installer for x64 or ARM64.
- **macOS 13 or later** · Choose the `.pkg` installer for Apple silicon or Intel.

Select **Open demo** to explore sample flights without an account. To start your own logbook, sign in with Google or sign up with your email address. Open the confirmation link on the same computer while FlightDeck is running.

Choose **Add flight**, select your aircraft and enter departure and arrival times in UTC or local time. Check the cabin layout and payload, then use the flight center to record milestones and confirm status changes with the slider. If you divert, add a continuation to keep the legs together.

Use the same account on both computers to sync your logbook. Before importing a JSON backup, save a separate copy of the current logbook. Confirming an import replaces the current logbook and queues the changes for sync.

**Только для виртуальных полётов · For flight simulation only.**

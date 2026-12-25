// Reviewed against CRM 672f3cb. Only product facts, no tenant data.
// Keep links aligned with src/lib/tutorialVideos.ts.
const cards = [
  ['deadlines','calendar','Is3FaT2eugc',
   'Чтобы не держать сроки в голове, внесите в дело даты сдачи отпечатков и ожидаемого решения. CRM создаёт задачи по этим датам и напоминание о дополнительных документах за 45 дней до ожидаемого решения. Это план работы, а не юридический срок.',
   'Щоб не тримати строки в пам’яті, вкажіть у справі дати здачі відбитків і очікуваного рішення. CRM створює завдання на ці дати й нагадування про додаткові документи за 45 днів до очікуваного рішення. Це план роботи, а не законодавчий строк.',
   'Wpisz w sprawie terminy pobrania odcisków palców i przewidywanej decyzji. CRM tworzy zadania na te daty i przypomnienie o dodatkowych dokumentach 45 dni przed przewidywaną decyzją. To plan pracy, a nie termin ustawowy.'],
  ['mos','cases','gJrXtWAT9SM',
   'После подачи заявления не теряйте дело из виду. При включённых напоминаниях MOS CRM планирует действия через 14, 30, 60 и 120 дней от даты подачи, а если её нет — от даты отправки в MOS. Например, через 120 дней сотрудник получает задачу проверить статус.',
   'Після подання заяви продовжуйте супровід справи. Якщо нагадування MOS увімкнено, CRM планує дії через 14, 30, 60 і 120 днів від подання або, якщо дати немає, від відправлення в MOS. Через 120 днів працівник має перевірити статус.',
   'Po złożeniu wniosku sprawa nadal wymaga uwagi. Przy włączonych przypomnieniach MOS system planuje działania po 14, 30, 60 i 120 dniach od daty złożenia lub, gdy jej brak, od wysłania w MOS. Po 120 dniach pracownik ma sprawdzić status.'],
  ['documents','cases','gJrXtWAT9SM',
   'Откройте документы дела и создайте список по услуге. Команда видит, какие обязательные и дополнительные документы готовы, чего ещё ждут и что отмечено для MOS.',
   'Відкрийте документи справи й створіть перелік за послугою. Команда бачить, які обов’язкові й додаткові документи готові, на які ще чекають і що позначено для MOS.',
   'Otwórz dokumenty sprawy i utwórz listę dla usługi. Zespół widzi, które dokumenty obowiązkowe i dodatkowe są gotowe, czego brakuje i co oznaczono do MOS.'],
  ['cases','cases','gJrXtWAT9SM',
   'Откройте карточку дела и проверьте ответственного. Чтобы понять загрузку команды, выберите ответственного в делах и сравните счётчики по статусам. Откройте нужный статус, чтобы перейти от числа к конкретным делам.',
   'Щоб оцінити навантаження команди, виберіть відповідального у справах і порівняйте лічильники за статусами. Відкрийте потрібний статус, щоб перейти до конкретних справ.',
   'Wybierz sprawę na liście i sprawdź osobę odpowiedzialną w jej karcie. Aby ocenić obciążenie zespołu, wybierz osobę odpowiedzialną w sprawach i porównaj liczniki według statusu. Kliknij status, aby otworzyć listę spraw.'],
  ['leads','leads','2PgsiQ5sy2Q',
   'Чтобы не терять обращения, отберите лиды по нескольким статусам и дате контакта. Назначьте ответственного, запланируйте следующий контакт и переведите лида в клиенты, когда он готов начать работу.',
   'Щоб не втрачати звернення, відберіть ліди за кількома статусами й датою контакту. Призначте відповідального, заплануйте наступний контакт і перетворіть лід на клієнта, коли він готовий почати роботу.',
   'Żeby nie zgubić zgłoszeń, wybierz kilka statusów i datę kontaktu na liście leadów. Przypisz opiekuna, zaplanuj kolejny kontakt i przekształć lead w klienta, gdy zdecyduje się na współpracę.'],
  ['finance','cases','gJrXtWAT9SM',
   'Для контроля оплат укажите стоимость дела и внесите платежи с датами. В списке дел виден остаток к оплате по каждому делу. Поступления за месяц и долг на сегодня отвечают на разные вопросы.',
   'Для контролю оплат вкажіть вартість справи та внесіть платежі з датами. У списку справ видно залишок до сплати за кожною справою. Надходження за місяць і борг на сьогодні — різні показники.',
   'Wpisz wartość sprawy i wpłaty z datami. Na liście spraw widać pozostałą kwotę do zapłaty dla każdej sprawy. Wpływy w miesiącu i aktualne zadłużenie to różne wskaźniki.'],
  ['tasks','tasks','Is3FaT2eugc',
   'Чтобы договорённость не осталась только в переписке, создайте задачу со сроком и ответственным. Сверяйте работу со списком задач и календарём.',
   'Щоб домовленість не залишилася лише в листуванні, створіть завдання зі строком і відповідальним. Звіряйте роботу зі списком завдань і календарем.',
   'Ustalenia z rozmowy zamień w zadanie z terminem i osobą odpowiedzialną. Kontroluj pracę na liście zadań i w kalendarzu.'],
  ['meta','leads','2PgsiQ5sy2Q',
   'При включённой интеграции Meta откройте «Лиды» и отберите обращения из форм Facebook или Instagram. Назначьте ответственного за первый контакт.',
   'За ввімкненої інтеграції Meta відкрийте «Ліди» та відберіть заявки з форм Facebook або Instagram. Призначте відповідального за перший контакт.',
   'Przy włączonej integracji Meta otwórz listę leadów i odfiltruj zgłoszenia z formularzy Facebooka lub Instagrama. Wyznacz osobę do pierwszego kontaktu.'],
  ['bulk','cases','gJrXtWAT9SM',
   'В разделе «Дела» отфильтруйте дела, отметьте нужные строки и выберите массовое действие. Перед подтверждением сверьте количество, например при передаче дел коллеге.',
   'У розділі «Справи» застосуйте фільтри, позначте рядки й виберіть масову дію. Перед передачею справ колезі перевірте кількість.',
   'Na liście spraw ustaw filtry, zaznacz wiersze i wybierz operację zbiorczą. Przed przekazaniem spraw współpracownikowi sprawdź liczbę pozycji.'],
  ['workflow','stages','gJrXtWAT9SM',
   'Откройте этапы и настройте процесс для услуги, например от сбора документов до решения. В делах фильтруйте по статусу и ответственному. В карточке дела проверьте, кому оно назначено.',
   'Відкрийте етапи та налаштуйте процес послуги від збору документів до рішення. У справах відфільтруйте статус та відповідального. У картці справи перевірте призначення.',
   'Otwórz etapy i dopasuj proces do usługi, od kompletowania dokumentów po decyzję. Otwórz Sprawy, wybierz konkretną sprawę i sprawdź osobę odpowiedzialną w jej karcie.'],
  ['setup','settings','VxGUsadsPxo',
   'Начните со своих услуг, статусов дел и команды. Добавьте клиента и первое дело, чтобы проверить весь процесс на привычном для вашей компании примере.',
   'Почніть із власних послуг, статусів справ і команди. Додайте клієнта й першу справу, щоб перевірити процес на типовому для вашої компанії прикладі.',
   'Zacznij od swoich usług, statusów spraw i zespołu. Dodaj klienta i pierwszą sprawę, żeby przejść cały proces na przykładzie znanym z pracy firmy.'],
]
export const topics = ['overview', ...cards.map(row=>row[0])]
export function guide({topic='overview',lang='ru'}={}) {
  const column = ['ru','ua','pl'].indexOf(lang==='uk'?'ua':lang)
  if(column<0 || !topics.includes(topic)) throw Error('INVALID_HELP_QUERY')
  return {kind:'product_guide', lang, cards:cards
    .filter(row=>topic==='overview'||row[0]===topic)
    .map(row=>({topic:row[0],section:'https://app.legalhubcrm.com/'+row[1],
      video:'https://youtu.be/'+row[2],text:row[3+column]}))}
}

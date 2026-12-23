'use client'
import Link from 'next/link'
import { useState,useEffect } from 'react'
import { useLanguage } from '@/context/LanguageContext'

const texts={
  ru:{title:'Подключения ChatGPT и Claude',intro:'Доступ только к сводным отчётам. Каждое подключение требует вашего согласия. Доступ можно отозвать здесь.',off:'Подключения пока недоступны.',enable:'Разрешить подключения организации',disable:'Отключить и отозвать все подключения',revoke:'Отозвать',revoked:'Отозвано',empty:'У вас нет подключений.',error:'Не удалось выполнить запрос.',back:'Настройки'},
  uk:{title:'Підключення ChatGPT і Claude',intro:'Доступ лише до зведених звітів. Кожне підключення потребує вашої згоди. Доступ можна відкликати тут.',off:'Підключення поки недоступні.',enable:'Дозволити підключення організації',disable:'Вимкнути та відкликати всі підключення',revoke:'Відкликати',revoked:'Відкликано',empty:'У вас немає підключень.',error:'Не вдалося виконати запит.',back:'Налаштування'},
  pl:{title:'Połączenia ChatGPT i Claude',intro:'Dostęp wyłącznie do raportów zbiorczych. Każde połączenie wymaga Twojej zgody. Tutaj możesz cofnąć dostęp.',off:'Połączenia nie są jeszcze dostępne.',enable:'Zezwól na połączenia organizacji',disable:'Wyłącz i cofnij wszystkie połączenia',revoke:'Cofnij dostęp',revoked:'Cofnięto',empty:'Nie masz połączeń.',error:'Nie udało się wykonać żądania.',back:'Ustawienia'},
}
const consentCopy={ru:'Я уполномочен разрешить передачу сводных отчётов организации в подключённые ChatGPT и Claude. Настройки хранения данных этих аккаунтов проверены.',uk:'Я уповноважений дозволити передачу зведених звітів організації до підключених ChatGPT і Claude. Налаштування зберігання даних цих облікових записів перевірено.',pl:'Mam uprawnienie do udostępnienia raportów zbiorczych organizacji połączonym kontom ChatGPT i Claude. Sprawdzono ustawienia przechowywania danych tych kont.'}
const privacyCopy={ru:'Отчёты имеют указанную дату asOf и ограничения конфиденциальности. k=5 не гарантирует анонимность человека. Отзыв прекращает новые запросы. Уже переданные данные нельзя отозвать у провайдера.',uk:'Звіти мають дату asOf та обмеження конфіденційності. k=5 не гарантує анонімність особи. Відкликання припиняє нові запити, але не повертає вже передані дані.',pl:'Raporty mają datę asOf i ograniczenia prywatności. k=5 nie gwarantuje anonimowości osoby. Cofnięcie blokuje nowe żądania, ale nie usuwa danych wcześniej przekazanych dostawcy.'}
const retentionCopy = {
  ru: 'Ответы с данными отчётов могут остаться в истории чатов после отключения. Проверьте, кто видит чаты и разрешено ли использовать их для обучения моделей. Для удаления беседы откройте её в ChatGPT или Claude и выберите удаление.',
  uk: 'Відповіді з даними звітів можуть залишитися в історії чатів після відключення. Перевірте, хто бачить чати й чи дозволено використовувати їх для навчання моделей. Щоб видалити розмову, відкрийте її в ChatGPT або Claude та виберіть видалення.',
  pl: 'Odpowiedzi z danymi z raportów mogą pozostać w historii czatów po odłączeniu. Sprawdź, kto widzi czaty i czy mogą być używane do trenowania modeli. Aby usunąć rozmowę, otwórz ją w ChatGPT lub Claude i wybierz opcję usunięcia.',
}
const guide = {
  ru: {
    owner: 'Подключения разрешает владелец организации.',
    title: 'Как подключить свой аккаунт',
    start: 'Выберите один сервис или оба. В настройках своего аккаунта добавьте удалённый MCP-сервер LegalHub с авторизацией OAuth. Если такой возможности нет, уточните права у администратора сервиса.',
    next: 'Укажите URL и Client ID выбранного сервиса. Секрет клиента не нужен. Войдите в LegalHub, проверьте организацию и подтвердите доступ к отчётам. Затем вернитесь сюда и обновите список.',
    test: 'В новом чате выберите подключение LegalHub и спросите',
    prompt: 'Вызови analytics_catalog. Какие показатели доступны и что они означают?',
    refresh: 'Обновить список', expired: 'Срок истёк', active: 'Действует', mine: 'Мои подключения', missing: 'Параметры подключения пока недоступны.',
  },
  uk: {
    owner: 'Підключення дозволяє власник організації.',
    title: 'Як підключити свій обліковий запис',
    start: 'Виберіть один сервіс або обидва. У налаштуваннях свого облікового запису додайте віддалений MCP-сервер LegalHub з авторизацією OAuth. Якщо такої можливості немає, уточніть права в адміністратора сервісу.',
    next: 'Вкажіть URL і Client ID вибраного сервісу. Секрет клієнта не потрібен. Увійдіть у LegalHub, перевірте організацію й підтвердьте доступ до звітів. Потім поверніться сюди й оновіть список.',
    test: 'У новому чаті виберіть підключення LegalHub і запитайте',
    prompt: 'Виклич analytics_catalog. Які показники доступні й що вони означають?',
    refresh: 'Оновити список', expired: 'Термін минув', active: 'Активне', mine: 'Мої підключення', missing: 'Параметри підключення поки недоступні.',
  },
  pl: {
    owner: 'Właściciel organizacji może zezwolić na połączenia.',
    title: 'Jak połączyć swoje konto',
    start: 'Wybierz jedną lub obie usługi. W ustawieniach konta dodaj zdalny serwer MCP LegalHub z autoryzacją OAuth. Jeśli ta opcja jest niedostępna, sprawdź uprawnienia u administratora usługi.',
    next: 'Podaj URL i Client ID wybranej usługi. Sekret klienta jest zbędny. Zaloguj się do LegalHub, sprawdź organizację i potwierdź dostęp do raportów. Wróć tutaj i odśwież listę.',
    test: 'W nowym czacie wybierz połączenie LegalHub i zapytaj',
    prompt: 'Wywołaj analytics_catalog. Jakie wskaźniki są dostępne i co oznaczają?',
    refresh: 'Odśwież listę', expired: 'Wygasło', active: 'Aktywne', mine: 'Moje połączenia', missing: 'Parametry połączenia są jeszcze niedostępne.',
  },
}
type State = {
  enabled: boolean
  setup: {provider: string; clientId: string; endpoint: string}[]
  connections: {id: string; client: string; revoked: boolean; expires?: string}[]
}

export default function ConnectionsClient({available, canEnable=false, managementUrl}: {
  available: boolean; canEnable?: boolean; managementUrl?: string
}) {
  const {lang} = useLanguage()
  const copy = texts[lang], help = guide[lang]
  const [state,setState] = useState<State>()
  const [error,setError] = useState(false)
  const [busy,setBusy] = useState(false)
  const [acknowledged,setAcknowledged] = useState(false)

  async function refresh(body?: unknown) {
    setBusy(true)
    setError(false)
    try {
      if (body) {
        const response = await fetch('/api/mcp-connections', {
          method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
        })
        if (!response.ok) throw new Error()
      }
      const result = await fetch('/api/mcp-connections',{cache:'no-store'})
      if (!result.ok) throw new Error()
      setState(await result.json())
    } catch {
      setState(undefined)
      setError(true)
    } finally {
      setAcknowledged(false)
      setBusy(false)
    }
  }
  useEffect(()=>{ if(available) void refresh() },[available])

  return <div className="page-body" style={{maxWidth:760,overflowWrap:'anywhere'}}>
    <h1>{copy.title}</h1>
    <p>{copy.intro}</p>
    <p>{privacyCopy[lang]}</p>
    <p id="retention-note" data-testid="retention-note">{retentionCopy[lang]}</p>
    <Link href="/settings">{copy.back}</Link>
    {managementUrl ? <p><Link href={managementUrl}>{copy.title}</Link></p> : !available ? <p>{copy.off}</p> : <>
      {state && <>
        {!state.enabled && (canEnable ?
          <label><input data-testid="ack" aria-describedby="retention-note" type="checkbox" disabled={busy} checked={acknowledged}
            onChange={e=>setAcknowledged(e.target.checked)}/> {consentCopy[lang]}</label>
          : <p>{help.owner}</p>)}
        {(state.enabled || canEnable) && <p><button className="btn btn-secondary" data-testid="configure"
          style={{whiteSpace:'normal',height:'auto'}} disabled={busy || (!state.enabled && !acknowledged)}
          onClick={()=>refresh({action:'configure',enabled:!state.enabled,acknowledged})}>
          {state.enabled ? copy.disable : copy.enable}
        </button></p>}
        {state.enabled && (state.setup.length ? <section data-testid="setup">
          <h2>{help.title}</h2><p>{help.start}</p>
          {state.setup.map(item=><details key={item.provider}>
            <summary style={{cursor:'pointer',paddingBlock:10}}><strong>{item.provider}</strong></summary>
            <p>{help.next}</p>
            <label>MCP URL<input style={{width:'100%'}} readOnly value={item.endpoint} onFocus={e=>e.target.select()}/></label>
            <label>Client ID<input style={{width:'100%'}} readOnly value={item.clientId} onFocus={e=>e.target.select()}/></label>
          </details>)}
          <p>{help.test}</p><blockquote>{help.prompt}</blockquote>
        </section> : <p>{help.missing}</p>)}
        <h2>{help.mine}</h2>
        {state.connections.length===0 ? <p>{copy.empty}</p> : <ul>{state.connections.map(c=>
          <li key={c.id} data-testid="grant">{state.setup.find(s=>s.clientId===c.client)?.provider || c.client} — {
            c.revoked ? copy.revoked : c.expires && Date.parse(c.expires)<=Date.now() ? help.expired :
            <>{help.active} <button className="btn btn-secondary" disabled={busy}
              onClick={()=>refresh({action:'revoke',id:c.id})}>{copy.revoke}</button></>
          }</li>)}</ul>}
      </>}
      {error && <p role="alert">{copy.error}</p>}
      <button className="btn btn-secondary" data-testid="refresh" disabled={busy} onClick={()=>refresh()}>{help.refresh}</button>
    </>}
  </div>
}

'use client'
import Link from 'next/link'
import { useState,useEffect } from 'react'
import { useLanguage } from '@/context/LanguageContext'

const texts={
  ru:{title:'Подключения ChatGPT и Claude',intro:'Доступ только к обезличенным сводным отчётам. Каждое подключение требует вашего согласия. Доступ можно отозвать здесь.',off:'Подключения пока недоступны.',enable:'Разрешить подключения организации',disable:'Отключить и отозвать все подключения',revoke:'Отозвать',revoked:'Отозвано',empty:'У вас нет подключений.',error:'Не удалось выполнить запрос.',back:'Настройки'},
  uk:{title:'Підключення ChatGPT і Claude',intro:'Доступ лише до знеособлених зведених звітів. Кожне підключення потребує вашої згоди. Доступ можна відкликати тут.',off:'Підключення поки недоступні.',enable:'Дозволити підключення організації',disable:'Вимкнути та відкликати всі підключення',revoke:'Відкликати',revoked:'Відкликано',empty:'У вас немає підключень.',error:'Не вдалося виконати запит.',back:'Налаштування'},
  pl:{title:'Połączenia ChatGPT i Claude',intro:'Dostęp wyłącznie do anonimowych raportów zbiorczych. Każde połączenie wymaga Twojej zgody. Tutaj możesz cofnąć dostęp.',off:'Połączenia nie są jeszcze dostępne.',enable:'Zezwól na połączenia organizacji',disable:'Wyłącz i cofnij wszystkie połączenia',revoke:'Cofnij dostęp',revoked:'Cofnięto',empty:'Nie masz połączeń.',error:'Nie udało się wykonać żądania.',back:'Ustawienia'},
}
const consentCopy={ru:'Я уполномочен разрешить передачу сводных отчётов организации в подключённые ChatGPT и Claude. Настройки хранения данных этих аккаунтов проверены.',uk:'Я уповноважений дозволити передачу зведених звітів організації до підключених ChatGPT і Claude. Налаштування зберігання даних цих облікових записів перевірено.',pl:'Mam uprawnienie do udostępnienia raportów zbiorczych organizacji połączonym kontom ChatGPT i Claude. Sprawdzono ustawienia przechowywania danych tych kont.'}
const privacyCopy={ru:'Отчёты имеют указанную дату asOf и ограничения конфиденциальности. k=5 не гарантирует анонимность человека. Отзыв прекращает новые запросы; уже переданные данные нельзя отозвать у провайдера.',uk:'Звіти мають дату asOf та обмеження конфіденційності. k=5 не гарантує анонімність особи. Відкликання припиняє нові запити, але не повертає вже передані дані.',pl:'Raporty mają datę asOf i ograniczenia prywatności. k=5 nie gwarantuje anonimowości osoby. Cofnięcie blokuje nowe żądania, ale nie usuwa danych wcześniej przekazanych dostawcy.'}
type State={enabled:boolean;connections:{id:string;client:string;revoked:boolean;expires?:string}[]}
export default function ConnectionsClient({available,canEnable=false,managementUrl}:{available:boolean;canEnable?:boolean;managementUrl?:string}){
  const {lang}=useLanguage(),copy=texts[lang];const [state,setState]=useState<State>(),[error,setError]=useState(false),[busy,setBusy]=useState(false),[acknowledged,setAcknowledged]=useState(false)
  async function refresh(){const response=await fetch('/api/mcp-connections',{cache:'no-store'});if(!response.ok)throw new Error();setState(await response.json())}
  useEffect(()=>{if(available)void refresh().catch(()=>setError(true))},[available])
  async function change(body:unknown){setBusy(true);setError(false);try{const response=await fetch('/api/mcp-connections',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!response.ok)throw new Error();await refresh()}catch{setError(true)}finally{setBusy(false)}}
  return <div className="page-body" style={{maxWidth:760}}><h1>{copy.title}</h1><p>{privacyCopy[lang]}</p><Link href="/settings">{copy.back}</Link>{managementUrl?<p><Link href={managementUrl}>{copy.title}</Link></p>:!available?<p>{copy.off}</p>:<>
    {state&&<>{!state.enabled&&canEnable&&<label><input type="checkbox" checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)}/>{consentCopy[lang]}</label>}<p><button className="btn btn-secondary" disabled={busy||(!state.enabled&&(!canEnable||!acknowledged))} onClick={()=>change({action:'configure',enabled:!state.enabled,acknowledged})}>{state.enabled?copy.disable:copy.enable}</button></p>
    {state.connections.length===0?<p>{copy.empty}</p>:<ul>{state.connections.map(connection=><li key={connection.id}>{connection.client} — {connection.revoked?copy.revoked:connection.expires&&Date.parse(connection.expires)<=Date.now()?'Expired':<button className="btn btn-secondary" disabled={busy} onClick={()=>change({action:'revoke',id:connection.id})}>{copy.revoke}</button>}</li>)}</ul>}</>}
    {error&&<p role="alert">{copy.error}</p>}</>}</div>
}

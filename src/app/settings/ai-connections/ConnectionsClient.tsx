'use client'
import Link from 'next/link'
import { useState,useEffect } from 'react'
import { useLanguage } from '@/context/LanguageContext'

const texts={
  ru:{title:'Подключения ChatGPT и Claude',intro:'Доступ только к обезличенным сводным отчётам. Каждое подключение требует вашего согласия. Доступ можно отозвать здесь.',off:'Подключения пока недоступны.',enable:'Разрешить подключения организации',disable:'Отключить и отозвать все подключения',revoke:'Отозвать',revoked:'Отозвано',empty:'У вас нет подключений.',error:'Не удалось выполнить запрос.',back:'Настройки'},
  uk:{title:'Підключення ChatGPT і Claude',intro:'Доступ лише до знеособлених зведених звітів. Кожне підключення потребує вашої згоди. Доступ можна відкликати тут.',off:'Підключення поки недоступні.',enable:'Дозволити підключення організації',disable:'Вимкнути та відкликати всі підключення',revoke:'Відкликати',revoked:'Відкликано',empty:'У вас немає підключень.',error:'Не вдалося виконати запит.',back:'Налаштування'},
  pl:{title:'Połączenia ChatGPT i Claude',intro:'Dostęp wyłącznie do anonimowych raportów zbiorczych. Każde połączenie wymaga Twojej zgody. Tutaj możesz cofnąć dostęp.',off:'Połączenia nie są jeszcze dostępne.',enable:'Zezwól na połączenia organizacji',disable:'Wyłącz i cofnij wszystkie połączenia',revoke:'Cofnij dostęp',revoked:'Cofnięto',empty:'Nie masz połączeń.',error:'Nie udało się wykonać żądania.',back:'Ustawienia'},
}
type State={enabled:boolean;connections:{id:string;client:string;revoked:boolean}[]}
export default function ConnectionsClient({available}:{available:boolean}){
  const {lang}=useLanguage(),copy=texts[lang];const [state,setState]=useState<State>(),[error,setError]=useState(false),[busy,setBusy]=useState(false)
  async function refresh(){const response=await fetch('/api/mcp-connections',{cache:'no-store'});if(!response.ok)throw new Error();setState(await response.json())}
  useEffect(()=>{if(available)void refresh().catch(()=>setError(true))},[available])
  async function change(body:unknown){setBusy(true);setError(false);try{const response=await fetch('/api/mcp-connections',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!response.ok)throw new Error();await refresh()}catch{setError(true)}finally{setBusy(false)}}
  return <div className="page-body" style={{maxWidth:760}}><h1>{copy.title}</h1><p>{copy.intro}</p><Link href="/settings">{copy.back}</Link>{!available?<p>{copy.off}</p>:<>
    {state&&<><p><button className="btn btn-secondary" disabled={busy} onClick={()=>change({action:'configure',enabled:!state.enabled})}>{state.enabled?copy.disable:copy.enable}</button></p>
    {state.connections.length===0?<p>{copy.empty}</p>:<ul>{state.connections.map(connection=><li key={connection.id}>{connection.client} — {connection.revoked?copy.revoked:<button className="btn btn-secondary" disabled={busy} onClick={()=>change({action:'revoke',id:connection.id})}>{copy.revoke}</button>}</li>)}</ul>}</>}
    {error&&<p role="alert">{copy.error}</p>}</>}</div>
}

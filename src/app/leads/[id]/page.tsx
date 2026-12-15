'use client'
import { useMetaMessageAck } from '@/hooks/useMetaMessageAck'
import NotificationBell from '@/components/NotificationBell'
import { warsawDateTimeLocal } from '@/lib/warsawDateTime'
import { useScreenRefresh, markScreenFetched } from '@/hooks/useScreenRefresh'
import { useEntityAutosave } from '@/hooks/useEntityAutosave'
import { LEAD_AUTOSAVE_FIELDS, entityFieldPolicy, customFormValues, patchEntity } from '@/lib/entityAutosave'
import { sameValue } from '@/lib/caseAutosave'
import { appExperienceText } from '@/lib/appExperienceI18n'
import EntitySaveStatus from '@/components/EntitySaveStatus'
import CustomSectionsRenderer from '@/components/CustomSectionsRenderer'
import { freshJson } from '@/lib/screenRefresh'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { DEFAULT_LEAD_STATUSES, LEAD_SOURCES, LEAD_TEMPERATURES, POLISH_VOIVODESHIPS, leadDisplayName, type LeadSourceOption } from '@/lib/leads'
import { useLanguage } from '@/context/LanguageContext'
import { LEAD_LOCALES, leadSourceLabel, leadSourceOptionLabel, leadStatusLabel, leadTemperatureLabel, leadText } from '@/lib/leadI18n'
import { normalizeLang } from '@/lib/translations'
import PhoneListEditor, { ensurePhoneRows } from '@/components/PhoneListEditor'
import LeadDetailMobile from './LeadDetailMobile'
import { useLeadMobileAccess } from '../LeadMobileAccessContext'

function safeLeadBackHref(value: string | null) {
  return value === '/leads' || value?.startsWith('/leads?') ? value : '/leads'
}

export default function LeadDetailPage() {
  const { id } = (useParams() ?? {})
  const router = useRouter()
  const { lang: currentLang } = useLanguage()
  const { restrictedAccess } = useLeadMobileAccess()
  const lang = normalizeLang(currentLang)
  const locale = LEAD_LOCALES[lang] || 'ru-RU'
  const lt = (key: string) => leadText(lang, key)
  const [lead, setLead] = useState<any>(null)
  const [form, setFormState] = useState<any>({})
  const [services, setServices] = useState<any[]>([])
  const [employees, setEmployees] = useState<any[]>([])
  const [leadStatuses, setLeadStatuses] = useState<any[]>([])
  const [leadSources, setLeadSources] = useState<LeadSourceOption[]>(LEAD_SOURCES.map((item, index) => ({ ...item, order: index, system: true })))
  const [messages, setMessages] = useState<any[]>([])
  const [messageEnvelope, setMessageEnvelope] = useState<{ leadId: string; snapshot: string | null } | null>(null)
  const messageSnapshot = messageEnvelope?.leadId === String(id) ? messageEnvelope.snapshot : null
  const conversationSearch = (useSearchParams() ?? new URLSearchParams()).toString()
  const [reminders, setReminders] = useState<any[]>([])
  const [messageForm, setMessageForm] = useState({
    text: '',
    direction: 'outgoing',
    senderType: 'employee',
    channel: 'manual',
  })
  const [quickNote, setQuickNote] = useState('')
  const [quickNextContactAt, setQuickNextContactAt] = useState('')
  const [quickNextContactNote, setQuickNextContactNote] = useState('')
  const [reminderForm, setReminderForm] = useState({ reminderAt: '', note: '' })
  const [quickSaving, setQuickSaving] = useState(false)
  const [showConvert, setShowConvert] = useState(false)
  const [convertForm, setConvertForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    city: '',
    country: '',
    createCase: true,
    serviceId: '',
    totalValue: '',
    assignedToId: '',
    caseNotes: '',
  })
  const [saving, setSaving] = useState(false)
  const [savingMessage, setSavingMessage] = useState(false)
  const [savingReminder, setSavingReminder] = useState(false)
  const [converting, setConverting] = useState(false)
  const [error, setError] = useState('')
  const [backToLeads, setBackToLeads] = useState('/leads')

  const saveCopy = appExperienceText[lang]
  const hasOtherDrafts = () => Boolean(messageForm.text.trim() || quickNote.trim() || quickNextContactAt || quickNextContactNote.trim() || reminderForm.reminderAt || reminderForm.note.trim() || showConvert)
  const autosave = useEntityAutosave(async (patch, version) => {
    const updated = await patchEntity('/api/leads/' + id, patch, version)
    setLead((current: any) => ({ ...current, ...updated }))
    // Assignment/name are derived by the same server business rules; keep clean companion fields in sync.
    for (const key of ['assignedToId', 'fullName']) if (!(key in patch) && sameValue(autosave.values[key], autosave.baseline[key])) {
      const value = key === 'assignedToId' ? updated[key] ? String(updated[key]) : '' : updated[key] || ''
      autosave.values = { ...autosave.values, [key]: value }; autosave.baseline = { ...autosave.baseline, [key]: value }
    }
    setFormState({ ...autosave.values })
    return updated.updatedAt
  }, saveCopy.leave, hasOtherDrafts, entityFieldPolicy(LEAD_AUTOSAVE_FIELDS))
  function setForm(action: any) {
    const next = typeof action === 'function' ? action(autosave.values) : action
    for (const [key, value] of Object.entries(next)) if (!sameValue(value, autosave.values[key])) autosave.change(key, value)
    setFormState({ ...autosave.values })
  }
  async function goBack() {
    if ((await autosave.flush() && !hasOtherDrafts()) || !confirm(saveCopy.leave)) router.push(backToLeads)
  }

  const dialogRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    setBackToLeads(safeLeadBackHref(new URLSearchParams(window.location.search).get('backTo')))
  }, [])

  useEffect(() => {
    fetch('/api/services').then(r => r.json()).then(data => setServices(Array.isArray(data) ? data.filter((s: any) => s.active) : []))
    fetch('/api/employees').then(r => r.json()).then(data => setEmployees(Array.isArray(data) ? data.filter((item: any) => item.active || String(item.id) === String(lead?.employeeId || '')) : []))
    fetch('/api/lead-statuses').then(r => r.json()).then(data => setLeadStatuses(Array.isArray(data) ? data : []))
    fetch('/api/lead-sources', { cache: 'no-store' }).then(r => r.json()).then(data => {
      if (Array.isArray(data.sources)) setLeadSources(data.sources)
    })
    loadMessages()
    loadReminders()
    void loadDetail()
  }, [id])

  function loadDetail(force = false) {
    const revision = autosave.revision
    const version = autosave.version
    return freshJson(`/api/leads/${id}`)
      .then(data => {
        if (!force && (!autosave.safeToRefresh || revision !== autosave.revision || version !== autosave.version)) return
        markScreenFetched()
        setLead(data)
        const values = {
          status: data.status || 'Новый',
          source: data.source || 'manual',
          fullName: data.fullName || '',
          firstName: data.firstName || '',
          lastName: data.lastName || '',
          phone: data.phone || '',
          phones: ensurePhoneRows(data.phones, data.phone || ''),
          email: data.email || '',
          instagram: data.instagram || '',
          facebook: data.facebook || '',
          city: data.city || '',
          voivodeship: data.voivodeship || '',
          country: data.country || '',
          language: data.language || '',
          serviceInterest: data.serviceInterest || '',
          budget: data.budget || '',
          urgency: data.urgency || '',
          statusReason: data.statusReason || '',
          statusReasonComment: data.statusReasonComment || '',
          deadlineAt: data.deadlineAt?.slice(0, 10) || '',
          employeeId: data.employeeId ? String(data.employeeId) : '',
          assignedToId: data.assignedToId ? String(data.assignedToId) : '',
          nextContactAt: warsawDateTimeLocal(data.nextContactAt),
          nextContactNote: data.nextContactNote || '',
          lastContactAt: warsawDateTimeLocal(data.lastContactAt),
          lastContactNote: data.lastContactNote || '',
          notes: data.notes || '',
          ...customFormValues(data.customFieldValues),
        }
        autosave.initialize(values, data.updatedAt)
        setFormState(values)
        setMessageForm(current => ({ ...current, channel: data.source || 'manual' }))
        setConvertForm(current => ({
          ...current,
          firstName: data.firstName || '',
          lastName: data.lastName || '',
          phone: data.phone || '',
          email: data.email || '',
          city: data.city || '',
          country: data.country || '',
          totalValue: data.budget || '',
          assignedToId: data.assignedToId ? String(data.assignedToId) : '',
          caseNotes: data.notes || '',
        }))
      })
  }
  useScreenRefresh(async () => { await loadDetail(); await Promise.all([loadMessages(), loadReminders()]); }, () => !saving && autosave.safeToRefresh && !hasOtherDrafts())


  const sourceByValue = useMemo(() => {
    const map: Record<string, LeadSourceOption> = {}
    for (const item of leadSources) map[item.value] = item
    return map
  }, [leadSources])
  const sourceLabel = (value?: string | null) => {
    const source = sourceByValue[String(value || '')]
    return source ? leadSourceOptionLabel(lang, source) : leadSourceLabel(lang, String(value || 'manual'))
  }
  const instagramHref = (value?: string | null) => {
    const text = String(value || '').trim()
    if (!text) return ''
    if (/^https?:\/\//i.test(text)) return text
    const username = text.replace(/^@+/, '').split(/[/?#]/)[0]
    return username ? `https://www.instagram.com/${encodeURIComponent(username)}` : ''
  }
  const facebookHref = (value?: string | null) => {
    const text = String(value || '').trim()
    if (!text) return ''
    if (/^https?:\/\//i.test(text)) return text
    if (/^(www\.)?facebook\.com\//i.test(text)) return `https://${text.replace(/^https?:\/\//i, '')}`
    return ''
  }
  const messageSources = useMemo(() => {
    const hasMessenger = leadSources.some(source => source.value === 'messenger')
    const hasManual = leadSources.some(source => source.value === 'manual')
    return [
      ...leadSources,
      ...(hasMessenger ? [] : [{ value: 'messenger', label: 'Messenger', order: leadSources.length, system: true }]),
      ...(hasManual ? [] : [{ value: 'manual', label: lt('manual'), order: leadSources.length + 1, system: true }]),
    ]
  }, [leadSources, lang])

  useEffect(() => {
    if (!services.length || !lead?.serviceInterest || convertForm.serviceId) return
    const service = services.find(item => item.name === lead.serviceInterest)
    if (service) setConvertForm(current => ({ ...current, serviceId: String(service.id) }))
  }, [services, lead?.serviceInterest, convertForm.serviceId])

  const messageLoadRef = useRef(0)
  useMetaMessageAck(dialogRef, String(id), messageSnapshot, lead?.id === String(id))
  async function loadMessages() {
    const generation = ++messageLoadRef.current
    const response = await fetch(`/api/leads/${id}/messages`, { cache: 'no-store' })
    if (!response.ok) return
    const data = await response.json()
    if (generation !== messageLoadRef.current || !Array.isArray(data)) return
    setMessages(data)
    setMessageEnvelope({ leadId: String(id), snapshot: response.headers.get('X-Meta-Message-Snapshot') })
  }
  useEffect(() => {
    const refresh = () => { void loadMessages() }
    window.addEventListener('meta-messages-changed', refresh)
    return () => { messageLoadRef.current++; window.removeEventListener('meta-messages-changed', refresh) }
  }, [id])
  const conversationOpenedRef = useRef<string | null>(null)
  useEffect(() => {
    const navigation = `${String(id)}?${conversationSearch}`
    if (new URLSearchParams(conversationSearch).get('conversation') !== '1') { conversationOpenedRef.current = null; return }
    if (conversationOpenedRef.current !== navigation && messageSnapshot && dialogRef.current && window.innerWidth > 768) {
      conversationOpenedRef.current = navigation
      dialogRef.current.scrollIntoView({ block: 'center' })
    }
  }, [id, conversationSearch, messageSnapshot, lead?.id])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.scrollTop = dialog.scrollHeight
  }, [messages])

  async function loadReminders() {
    const data = await fetch(`/api/leads/${id}/reminders`, { cache: 'no-store' }).then(r => r.json())
    setReminders(Array.isArray(data) ? data : [])
  }

  const selectedStatusConfig = leadStatuses.find(status => status.name === form.status)
  const selectedStatusReasons = Array.isArray(selectedStatusConfig?.reasons)
    ? selectedStatusConfig.reasons.map((item: any) => String(item || '').trim()).filter(Boolean)
    : []

  function set(key: string) {
    return (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setForm((current: any) => ({ ...current, [key]: event.target.value }))
    }
  }

  function setMessage(key: string) {
    return (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const value = event.target.value
      setMessageForm(current => {
        const next = { ...current, [key]: value }
        if (key === 'direction') next.senderType = value === 'outgoing' ? 'employee' : 'lead'
        return next
      })
    }
  }

  function setConvert(key: string) {
    return (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const value = event.target instanceof HTMLInputElement && event.target.type === 'checkbox' ? event.target.checked : event.target.value
      setConvertForm(current => ({ ...current, [key]: value }))
    }
  }

  function toDateTimeLocal(value?: string) {
    return warsawDateTimeLocal(value)
  }

  function formatContactNoteEntry(contactAt: string, note: string) {
    return `${new Date(contactAt).toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} - ${note}`
  }

  function prependContactNote(previous: string, contactAt: string, note: string) {
    return [formatContactNoteEntry(contactAt, note), String(previous || '').trim()].filter(Boolean).join('\n')
  }

  async function addMessage() {
    if (!messageForm.text.trim()) return
    setSavingMessage(true)
    setError('')
    try {
      const res = await fetch(`/api/leads/${id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(messageForm),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || lt('add_message_failed'))
        return
      }
      setMessages(current => [...current, data])
      setMessageForm(current => ({ ...current, text: '' }))
    } finally {
      setSavingMessage(false)
    }
  }

  async function recordQuickContact(actionKey: string) {
    if (!await autosave.flush(true)) return
    setQuickSaving(true)
    setError('')
    const baseNote = lt(actionKey)
    const note = [baseNote, quickNote.trim()].filter(Boolean).join(': ')
    try {
      const res = await fetch(`/api/leads/${id}/contacts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactAt: new Date().toISOString(),
          note,
          nextContactAt: quickNextContactAt,
          nextContactNote: quickNextContactNote,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || lt('save_failed'))
        return
      }
      await loadDetail()
      setQuickNote('')
      setQuickNextContactAt('')
      setQuickNextContactNote('')
    } finally {
      setQuickSaving(false)
    }
  }

  async function scheduleQuickContact() {
    if (!quickNextContactAt && !quickNextContactNote.trim()) return
    setQuickSaving(true)
    try {
      setForm((current: any) => ({ ...current, nextContactAt: quickNextContactAt, nextContactNote: quickNextContactNote }))
      if (await autosave.flush()) { setQuickNextContactAt(''); setQuickNextContactNote('') }
    } finally { setQuickSaving(false) }
  }

  async function addReminder() {
    if (!reminderForm.reminderAt || !reminderForm.note.trim()) return
    setSavingReminder(true)
    setError('')
    try {
      const res = await fetch(`/api/leads/${id}/reminders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reminderForm),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || lt('add_reminder_failed'))
        return
      }
      setReminders(current => [...current, data].sort((a, b) => new Date(a.reminderAt || a.dueDate).getTime() - new Date(b.reminderAt || b.dueDate).getTime()))
      setReminderForm({ reminderAt: '', note: '' })
    } finally {
      setSavingReminder(false)
    }
  }

  async function completeReminder(reminder: any) {
    const meta = (() => {
      try { return JSON.parse(reminder.description || '{}') } catch { return {} }
    })()
    const res = await fetch(`/api/tasks/${reminder.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: reminder.title,
        description: JSON.stringify(meta),
        priority: reminder.priority,
        status: 'done',
        dueDate: reminder.dueDate,
        clientName: reminder.clientName,
      }),
    })
    if (res.ok) setReminders(current => current.map(item => item.id === reminder.id ? { ...item, status: 'done' } : item))
  }

  async function save() {
    setSaving(true)
    try { await autosave.flush(true) } finally { setSaving(false) }
  }

  function openConvertModal() {
    const service = services.find(item => item.name === form.serviceInterest)
    setConvertForm(current => ({
      ...current,
      serviceId: current.serviceId || (service ? String(service.id) : ''),
      totalValue: current.totalValue || form.budget || '',
      assignedToId: current.assignedToId || form.assignedToId || '',
    }))
    setShowConvert(true)
  }

  async function convertToClient() {
    if (!await autosave.flush(true)) return
    setConverting(true)
    setError('')
    try {
      const res = await fetch(`/api/leads/${id}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(convertForm),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || lt('convert_failed'))
        return
      }
      router.push(data.caseId ? `/cases/${data.caseId}` : `/clients/${data.clientId}`)
    } finally {
      setConverting(false)
    }
  }

  async function deleteLead() {
    if (!confirm(lt('delete_confirm'))) return
    await fetch(`/api/leads/${id}`, { method: 'DELETE' })
    router.push(backToLeads)
  }

  if (!lead) return <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{lt('loading')}</div>

  return (
    <div className="fade-in lead-detail-page">
      <style suppressHydrationWarning>{`
        @media (max-width: 768px) {
          .lead-detail-page .lead-detail-desktop-presentation {
            display: none !important;
          }
          .lead-detail-page .lead-convert-card {
            max-height: calc(100dvh - 100px) !important;
            margin-bottom: calc(72px + env(safe-area-inset-bottom));
          }
          .lead-detail-page .lead-convert-grid {
            grid-template-columns: minmax(0, 1fr) !important;
          }
          .lead-detail-page .lead-convert-grid > * {
            grid-column: 1 !important;
          }
        }
      `}</style>
      <LeadDetailMobile
        lead={lead}
        form={form}
        setForm={setForm}
        lang={lang}
        locale={locale}
        services={services}
        employees={employees}
        leadStatuses={leadStatuses}
        leadSources={leadSources}
        messages={messages}
        messageSnapshot={messageSnapshot}
        reminders={reminders}
        messageSources={messageSources}
        messageForm={messageForm}
        setMessageForm={setMessageForm}
        quickNote={quickNote}
        setQuickNote={setQuickNote}
        quickNextContactAt={quickNextContactAt}
        setQuickNextContactAt={setQuickNextContactAt}
        quickNextContactNote={quickNextContactNote}
        setQuickNextContactNote={setQuickNextContactNote}
        reminderForm={reminderForm}
        setReminderForm={setReminderForm}
        saving={saving}
        savingMessage={savingMessage}
        savingReminder={savingReminder}
        quickSaving={quickSaving}
        converting={converting}
        error={error}
        restrictedAccess={restrictedAccess}
        sourceLabel={sourceLabel}
        instagramHref={instagramHref}
        facebookHref={facebookHref}
        onBack={goBack}
        onSave={save}
        saveStatus={<EntitySaveStatus engine={autosave} lang={lang} reload={() => void loadDetail(true)} />}
        onOpenConvert={openConvertModal}
        onDelete={deleteLead}
        onQuickAction={recordQuickContact}
        onScheduleQuickContact={scheduleQuickContact}
        onAddMessage={addMessage}
        onAddReminder={addReminder}
        onCompleteReminder={completeReminder}
      />
      <div className="page-header lead-detail-desktop-presentation">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={goBack} className="btn btn-ghost" style={{ padding: '6px 10px' }}>←</button>
          <div>
            <div className="page-title">{leadDisplayName(lead)}</div>
            <div className="page-subtitle">{form.phone || lead.phone || lead.email || lead.instagram || lt('contact_not_set')}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Link href="/dashboard" className="btn btn-secondary">{lt('dashboard')}</Link>
          {lead.convertedClientId ? (
            <Link className="btn btn-secondary" href={`/clients/${lead.convertedClientId}`}>{lt('open_client')}</Link>
          ) : (
            <button className="btn btn-secondary" onClick={openConvertModal} disabled={converting}>
              {converting ? lt('converting') : lt('convert_to_client')}
            </button>
          )}
          <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? lt('saving') : lt('save')}</button>
        </div>
      <NotificationBell /></div>

      <div className="page-body lead-detail-desktop-presentation">
        <EntitySaveStatus engine={autosave} lang={lang} reload={() => void loadDetail(true)} />
        {error && <div className="error-msg">{error}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 16 }}>
          <div>
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="section-title"><span>◎</span>{lt('funnel')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="form-group">
                  <label className="label">{lt('status')}</label>
                  <select
                    className="select"
                    value={form.status}
                    onChange={event => setForm((current: any) => ({
                      ...current,
                      status: event.target.value,
                      statusReason: '',
                      statusReasonComment: '',
                    }))}
                  >
                    {(leadStatuses.length ? leadStatuses : DEFAULT_LEAD_STATUSES).map(status => <option key={status.name} value={status.name}>{leadStatusLabel(lang, status.name)}</option>)}
                  </select>
                </div>
                {selectedStatusConfig?.requireReason && (
                  <>
                    <div className="form-group">
                      <label className="label">{lt('status_reason')}</label>
                      <select className="select" value={form.statusReason || ''} onChange={set('statusReason')}>
                        <option value="">{lt('choose_reason')}</option>
                        {selectedStatusReasons.map((reason: string) => <option key={reason} value={reason}>{reason}</option>)}
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="label">{lt('reason_comment')}</label>
                      <textarea className="input" rows={3} value={form.statusReasonComment || ''} onChange={set('statusReasonComment')} placeholder={lt('comment_placeholder')} />
                    </div>
                  </>
                )}
                <div className="form-group">
                  <label className="label">{lt('source')}</label>
                  <select className="select" value={form.source} onChange={set('source')}>
                    {leadSources.map(source => <option key={source.value} value={source.value}>{leadSourceOptionLabel(lang, source)}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="label">{lt('responsible')}</label>
                  <select className="select" value={form.employeeId || ''} onChange={set('employeeId')}>
                    <option value="">{lt('not_assigned')}</option>
                    {employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="label">{lt('interested_service')}</label>
                  <select className="select" value={form.serviceInterest || ''} onChange={set('serviceInterest')}>
                    <option value="">{lt('choose_service')}</option>
                    {services.map(service => <option key={service.id} value={service.name}>{service.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="label">{lt('last_contact')}</label>
                  <input className="input" type="datetime-local" value={form.lastContactAt} onChange={set('lastContactAt')} />
                </div>
                <div className="form-group">
                  <label className="label">{lt('next_contact')}</label>
                  <input className="input" type="datetime-local" value={form.nextContactAt} onChange={set('nextContactAt')} />
                </div>
                <div className="form-group">
                  <label className="label">{lt('last_contact_about')}</label>
                  <textarea className="input" rows={3} value={form.lastContactNote || ''} onChange={set('lastContactNote')} placeholder={lt('last_contact_note_placeholder')} />
                </div>
                <div className="form-group">
                  <label className="label">{lt('next_contact_about')}</label>
                  <textarea className="input" rows={3} value={form.nextContactNote || ''} onChange={set('nextContactNote')} placeholder={lt('next_contact_note_placeholder')} />
                </div>
              </div>
            </div>

            <div className="card" style={{ marginBottom: 16 }}>
              <div className="section-title"><span>☎</span>{lt('contacts')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="form-group"><label className="label">{lt('first_name')}</label><input className="input" value={form.firstName || ''} onChange={set('firstName')} /></div>
                <div className="form-group"><label className="label">{lt('last_name')}</label><input className="input" value={form.lastName || ''} onChange={set('lastName')} /></div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="label">{lt('phone')}</label>
                  <PhoneListEditor
                    phones={form.phones || ensurePhoneRows([], form.phone || '')}
                    onChange={phones => {
                      const primary = phones.find(item => item.isPrimary)?.phone || phones[0]?.phone || ''
                      setForm((current: any) => ({ ...current, phones, phone: primary }))
                    }}
                  />
                </div>
                <div className="form-group"><label className="label">{lt('email')}</label><input className="input" type="email" value={form.email} onChange={set('email')} /></div>
                <div className="form-group">
                  <label className="label">Instagram</label>
                  <input className="input" value={form.instagram} onChange={set('instagram')} />
                  {instagramHref(form.instagram) && (
                    <a href={instagramHref(form.instagram)} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', marginTop: 6, fontSize: 12, fontWeight: 700, color: 'var(--primary)' }}>
                      {lt('open_instagram')}
                    </a>
                  )}
                </div>
                <div className="form-group">
                  <label className="label">Facebook</label>
                  <input className="input" value={form.facebook} onChange={set('facebook')} />
                  {facebookHref(form.facebook) && (
                    <a href={facebookHref(form.facebook)} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', marginTop: 6, fontSize: 12, fontWeight: 700, color: 'var(--primary)' }}>
                      {lt('open_facebook')}
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="card" style={{ marginBottom: 16 }}>
              <div className="section-title"><span>💬</span>{lt('dialog')}</div>
              <div ref={dialogRef} style={{ border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface)', padding: 12, minHeight: 160, maxHeight: 360, overflow: 'auto', marginBottom: 12 }}>
                {messages.length === 0 ? (
                  <div style={{ color: 'var(--muted)', fontSize: 13 }}>{lt('no_messages')}</div>
                ) : (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {messages.map(message => {
                      const outgoing = message.direction === 'outgoing'
                      const sender = message.senderType === 'bot'
                        ? lt('bot')
                        : message.senderType === 'employee'
                          ? (message.author?.name || lt('employee'))
                          : (message.senderName || lt('lead'))
                      return (
                        <div key={message.id} style={{ display: 'flex', justifyContent: outgoing ? 'flex-end' : 'flex-start' }}>
                          <div style={{
                            maxWidth: '78%',
                            border: outgoing ? '1px solid #2563eb' : '1px solid var(--border)',
                            borderRadius: 8,
                            padding: 10,
                            background: outgoing ? '#2563eb' : 'white',
                            color: outgoing ? 'white' : 'var(--text)',
                          }}>
                            <div style={{ fontSize: 11, opacity: outgoing ? 0.85 : 0.65, marginBottom: 5 }}>
                              {sender} · {sourceLabel(message.channel || 'manual')} · {new Date(message.sentAt).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                            </div>
                            <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.45 }}>{message.text}</div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '160px 160px 1fr', gap: 10, alignItems: 'start' }}>
                <div className="form-group">
                  <label className="label">{lt('message_type')}</label>
                  <select className="select" value={messageForm.direction} onChange={setMessage('direction')}>
                    <option value="outgoing">{lt('company_reply')}</option>
                    <option value="incoming">{lt('lead_message')}</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="label">{lt('author')}</label>
                  <select className="select" value={messageForm.senderType} onChange={setMessage('senderType')}>
                    <option value="employee">{lt('employee')}</option>
                    <option value="lead">{lt('lead')}</option>
                    <option value="bot">{lt('bot')}</option>
                    <option value="system">{lt('system')}</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="label">{lt('channel')}</label>
                  <select className="select" value={messageForm.channel} onChange={setMessage('channel')}>
                    {messageSources.map(source => <option key={source.value} value={source.value}>{leadSourceOptionLabel(lang, source)}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="label">{lt('message')}</label>
                  <textarea className="input" rows={3} value={messageForm.text} onChange={setMessage('text')} placeholder={lt('message_placeholder')} />
                </div>
                <div style={{ gridColumn: '1/-1', display: 'flex', justifyContent: 'flex-end' }}>
                  <button className="btn btn-primary" onClick={addMessage} disabled={savingMessage || !messageForm.text.trim()}>
                    {savingMessage ? lt('saving') : lt('add_message')}
                  </button>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="section-title"><span>✦</span>{lt('qualification')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="form-group"><label className="label">{lt('city')}</label><input className="input" value={form.city} onChange={set('city')} /></div>
                <div className="form-group">
                  <label className="label">{lt('voivodeship')}</label>
                  <select className="select" value={form.voivodeship || ''} onChange={set('voivodeship')}>
                    <option value="">{lt('no_value')}</option>
                    {POLISH_VOIVODESHIPS.map(item => <option key={item} value={item}>{item}</option>)}
                  </select>
                </div>
                <div className="form-group"><label className="label">{lt('country')}</label><input className="input" value={form.country} onChange={set('country')} /></div>
                <div className="form-group"><label className="label">{lt('language')}</label><input className="input" value={form.language} onChange={set('language')} /></div>
                <div className="form-group"><label className="label">{lt('budget')}</label><input className="input" value={form.budget} onChange={set('budget')} /></div>
                <div className="form-group">
                  <label className="label">{lt('urgency')}</label>
                  <select className="select" value={form.urgency || ''} onChange={set('urgency')}>
                    <option value="">{lt('temperature_empty')}</option>
                    {LEAD_TEMPERATURES.map(item => <option key={item.value} value={item.value}>{leadTemperatureLabel(lang, item.value)}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="label">{lt('deadline_at')}</label>
                  <input className="input" type="date" value={form.deadlineAt || ''} onChange={set('deadlineAt')} title={lt('deadline_hint')} />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}><label className="label">{lt('notes')}</label><textarea className="input" rows={7} value={form.notes} onChange={set('notes')} /></div>
              </div>
            </div>
          </div>

          <div>
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="section-title"><span>⚡</span>{lt('quick_actions')}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <button type="button" className="btn btn-secondary" onClick={() => recordQuickContact('quick_called')} disabled={quickSaving}>{lt('quick_called')}</button>
                <button type="button" className="btn btn-secondary" onClick={() => recordQuickContact('quick_wrote')} disabled={quickSaving}>{lt('quick_wrote')}</button>
                <button type="button" className="btn btn-secondary" onClick={() => recordQuickContact('quick_no_answer')} disabled={quickSaving}>{lt('quick_no_answer')}</button>
              </div>
              <div className="form-group">
                <label className="label">{lt('quick_contact_note')}</label>
                <textarea className="input" rows={3} value={quickNote} onChange={event => setQuickNote(event.target.value)} placeholder={lt('quick_note_placeholder')} />
              </div>
              <div style={{ borderTop: '1px solid var(--border)', marginTop: 12, paddingTop: 12 }}>
                <div className="section-title" style={{ marginBottom: 10 }}><span>◷</span>{lt('schedule_next_contact')}</div>
                <div className="form-group">
                  <label className="label">{lt('next_contact')}</label>
                  <input className="input" type="datetime-local" value={quickNextContactAt} onChange={event => setQuickNextContactAt(event.target.value)} />
                </div>
                <div className="form-group">
                  <label className="label">{lt('next_contact_note')}</label>
                  <textarea className="input" rows={3} value={quickNextContactNote} onChange={event => setQuickNextContactNote(event.target.value)} placeholder={lt('next_contact_note_placeholder')} />
                </div>
                <button type="button" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={scheduleQuickContact} disabled={quickSaving || (!quickNextContactAt && !quickNextContactNote.trim())}>
                  {quickSaving ? lt('saving') : lt('quick_schedule')}
                </button>
              </div>
            </div>

            <div className="card" style={{ marginBottom: 16 }}>
              <div className="section-title"><span>🔔</span>{lt('lead_reminders')}</div>
              <div className="form-group">
                <label className="label">{lt('date_time')}</label>
                <input
                  className="input"
                  type="datetime-local"
                  value={reminderForm.reminderAt}
                  onChange={event => setReminderForm(current => ({ ...current, reminderAt: event.target.value }))}
                />
              </div>
              <div className="form-group">
                <label className="label">{lt('remind_about')}</label>
                <textarea
                  className="input"
                  rows={3}
                  value={reminderForm.note}
                  onChange={event => setReminderForm(current => ({ ...current, note: event.target.value }))}
                  placeholder={lt('reminder_placeholder')}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={addReminder}
                disabled={savingReminder || !reminderForm.reminderAt || !reminderForm.note.trim()}
              >
                {savingReminder ? lt('saving') : lt('add_reminder')}
              </button>

              <div style={{ borderTop: '1px solid var(--border)', marginTop: 14, paddingTop: 14 }}>
                <div className="section-title" style={{ marginBottom: 10 }}><span>☑</span>{lt('all_reminders')}</div>
                {reminders.length === 0 ? (
                  <div style={{ color: 'var(--muted)', fontSize: 13 }}>{lt('no_reminders')}</div>
                ) : (
                  <div style={{ display: 'grid', gap: 8 }}>
                    {reminders.map(reminder => {
                      const reminderDate = reminder.reminderAt || reminder.dueDate
                      const done = reminder.status === 'done'
                      return (
                        <div
                          key={reminder.id}
                          style={{
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                            padding: 10,
                            background: done ? 'var(--surface)' : 'white',
                            opacity: done ? 0.65 : 1,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                            <strong style={{ fontSize: 13 }}>
                              {reminderDate ? new Date(reminderDate).toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : lt('no_date')}
                            </strong>
                            <span style={{
                              borderRadius: 999,
                              padding: '2px 7px',
                              background: done ? '#dcfce7' : '#dbeafe',
                              color: done ? '#166534' : '#1d4ed8',
                              fontSize: 11,
                              fontWeight: 700,
                            }}>
                              {done ? lt('reminder_done') : lt('reminder_active')}
                            </span>
                          </div>
                          <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, marginTop: 6 }}>{reminder.reminderNote || reminder.title}</div>
                          <div style={{ color: 'var(--muted)', fontSize: 12, marginTop: 6 }}>
                            {reminder.assignedTo?.name || lt('no_value')}
                          </div>
                          {!done && !reminder.synthetic && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
                              onClick={() => completeReminder(reminder)}
                            >
                              {lt('mark_completed')}
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="card" style={{ marginBottom: 16 }}>
              <div className="section-title"><span>ⓘ</span>{lt('info')}</div>
              <div style={{ display: 'grid', gap: 8, fontSize: 13 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--muted)' }}>{lt('created')}</span><strong>{new Date(lead.createdAt).toLocaleDateString(locale)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--muted)' }}>{lt('updated')}</span><strong>{new Date(lead.updatedAt).toLocaleDateString(locale)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--muted)' }}>{lt('responsible')}</span><strong>{employees.find(employee => String(employee.id) === String(form.employeeId))?.name || lead.employee?.name || lead.assignedTo?.name || lt('no_value')}</strong></div>
              </div>
            </div>

            <div className="card">
              <div className="section-title"><span>⚠</span>{lt('danger_zone')}</div>
              <button className="btn btn-danger" onClick={deleteLead} style={{ width: '100%', justifyContent: 'center' }}>{lt('delete_lead')}</button>
            </div>
          </div>
        </div>
      </div>
      {showConvert && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 50 }}
          onClick={() => setShowConvert(false)}
        >
          <div className="card lead-convert-card" style={{ width: 'min(720px, 100%)', maxHeight: '90vh', overflow: 'auto' }} onClick={event => event.stopPropagation()}>
            <div className="section-title"><span>→</span>{lt('convert_title')}</div>
            <div className="lead-convert-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="form-group"><label className="label">{lt('first_name')}</label><input className="input" value={convertForm.firstName} onChange={setConvert('firstName')} /></div>
              <div className="form-group"><label className="label">{lt('last_name')}</label><input className="input" value={convertForm.lastName} onChange={setConvert('lastName')} /></div>
              <div className="form-group"><label className="label">{lt('phone')}</label><input className="input" value={convertForm.phone} onChange={setConvert('phone')} /></div>
              <div className="form-group"><label className="label">{lt('email')}</label><input className="input" value={convertForm.email} onChange={setConvert('email')} /></div>
              <div className="form-group"><label className="label">{lt('city')}</label><input className="input" value={convertForm.city} onChange={setConvert('city')} /></div>
              <div className="form-group"><label className="label">{lt('country')}</label><input className="input" value={convertForm.country} onChange={setConvert('country')} /></div>
              <label style={{ gridColumn: '1/-1', display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700, marginTop: 4 }}>
                <input type="checkbox" checked={convertForm.createCase} onChange={setConvert('createCase')} />
                {lt('create_case_after_client')}
              </label>
              {convertForm.createCase && (
                <>
                  <div className="form-group">
                    <label className="label">{lt('service')}</label>
                    <select className="select" value={convertForm.serviceId} onChange={setConvert('serviceId')}>
                      <option value="">{lt('choose_service')}</option>
                      {services.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}
                    </select>
                  </div>
                  <div className="form-group"><label className="label">{lt('cost')}</label><input className="input" type="number" step="0.01" value={convertForm.totalValue} onChange={setConvert('totalValue')} /></div>
                  <div className="form-group" style={{ gridColumn: '1/-1' }}>
                    <label className="label">{lt('case_note')}</label>
                    <textarea className="input" rows={3} value={convertForm.caseNotes} onChange={setConvert('caseNotes')} />
                  </div>
                </>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setShowConvert(false)}>{lt('cancel')}</button>
              <button type="button" className="btn btn-primary" onClick={convertToClient} disabled={converting || !convertForm.firstName.trim()}>
                {converting ? lt('converting') : lt('convert')}
              </button>
            </div>
          </div>
        </div>
      )}
      <CustomSectionsRenderer scope="lead" recordId={String(id)} managedValues={autosave.values} onManagedChange={(fieldId, value) => setForm((p: any) => ({ ...p, [`custom:${fieldId}`]: value }))} standaloneSave={false} />
    </div>
  )
}

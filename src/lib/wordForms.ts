export const WORD_FORM_TYPES = [
  { type: 'poa_permanent', label: 'Pełnomocnictwo — pobyt stały' },
  { type: 'poa_temporary', label: 'Pełnomocnictwo — pobyt czasowy' },
  { type: 'poa_eu_resident', label: 'Pełnomocnictwo — rezydent UE' },
  { type: 'family_declaration', label: 'Oświadczenie o rodzinie' },
  { type: 'work_declaration', label: 'Oświadczenie — praca' },
] as const

type WordFormType = typeof WORD_FORM_TYPES[number]['type']
type Labels = readonly [pl: string, ru: string, uk: string]
type Field = { key: string; label: Labels; kind?: 'date' | 'year' | 'choice' | 'grammar'; client?: string; max?: number; optional?: boolean }
const date: Field = { key: 'date', label: ['Data podpisania', 'Дата подписания', 'Дата підписання'], kind: 'date' }
const city: Field = { key: 'city', label: ['Miejscowość podpisania', 'Город подписания', 'Місто підписання'], max: 60 }
const first: Field = { key: 'firstName', label: ['Imię', 'Имя', 'Ім’я'], client: 'firstName', max: 70 }
const last: Field = { key: 'lastName', label: ['Nazwisko', 'Фамилия', 'Прізвище'], client: 'lastName', max: 70 }
const citizenship: Field = { key: 'citizenship', label: ['Obywatelstwo', 'Гражданство', 'Громадянство'], client: 'citizenship', max: 70 }
const passport: Field = { key: 'passport', label: ['Numer paszportu (z serią)', 'Номер паспорта (с серией)', 'Номер паспорта (із серією)'], client: 'passport', max: 35 }
const address: Field[] = [
  { key: 'street', label: ['Ulica i numer zamieszkania', 'Улица и номер проживания', 'Вулиця і номер проживання'], client: 'street', max: 110 },
  { key: 'postalCity', label: ['Kod pocztowy i miejscowość zamieszkania', 'Индекс и город проживания', 'Індекс і місто проживання'], client: 'postalCity', max: 100 },
]
const power: Field[] = [city, date, first, last,
  { key: 'birthDate', label: ['Data urodzenia', 'Дата рождения', 'Дата народження'], client: 'birthDate', kind: 'date' },
  citizenship, ...address,
  { key: 'voivodePl', label: ['Określenie wojewody po polsku (z kim?)', 'Воевода по-польски (с кем?)', 'Воєвода польською (з ким?)'], max: 80 },
  { key: 'voivodeUk', label: ['Określenie wojewody po ukraińsku (z kim?)', 'Воевода по-украински (с кем?)', 'Воєвода українською (з ким?)'], max: 80 },
  { key: 'repGrammar', kind: 'grammar', label: ['Forma zwrotu do pełnomocnika', 'Форма обращения к представителю', 'Форма звертання до представника'] },
  { key: 'repNamePl', label: ['Imię i nazwisko pełnomocnika po polsku (komu?)', 'Имя представителя по-польски (кому?)', 'Ім’я представника польською (кому?)'], max: 90 },
  { key: 'repNameUk', label: ['Imię i nazwisko pełnomocnika po ukraińsku (komu?)', 'Имя представителя по-украински (кому?)', 'Ім’я представника українською (кому?)'], max: 90 },
  { key: 'repDocument', label: ['Numer dokumentu pełnomocnika', 'Номер документа представителя', 'Номер документа представника'], max: 35 },
  { key: 'repContactName', label: ['Imię i nazwisko do korespondencji', 'Имя для корреспонденции', 'Ім’я для листування'], max: 90 },
  { key: 'repPostalCity', label: ['Kod pocztowy i miasto pełnomocnika', 'Индекс и город представителя', 'Індекс і місто представника'], max: 100 },
  { key: 'repStreet', label: ['Ulica i numer pełnomocnika', 'Улица и номер представителя', 'Вулиця і номер представника'], max: 110 },
  { key: 'repPhone', label: ['Telefon pełnomocnika', 'Телефон представителя', 'Телефон представника'], max: 40, optional: true },
  { key: 'repEmail', label: ['E-mail pełnomocnika', 'E-mail представителя', 'E-mail представника'], max: 100, optional: true },
  { key: 'repDelivery', label: ['Adres do e-Doręczeń', 'Адрес e-Doręczeń', 'Адреса e-Doręczeń'], max: 60, optional: true },
]
const family: Field[] = [city, date, first, last, citizenship, passport,
  { key: 'dependents', kind: 'choice', label: ['Czy masz członków rodziny na utrzymaniu?', 'Есть ли члены семьи на иждивении?', 'Чи є члени сім’ї на утриманні?'] },
  ...Array.from({ length: 5 }, (_, i): Field => ({
    key: 'family' + (i + 1), max: 80, optional: true, label: [
      `Członek rodziny — wiersz ${i + 1}`, `Член семьи — строка ${i + 1}`, `Член сім’ї — рядок ${i + 1}`,
    ],
  })),
]
const work: Field[] = [city, date, first, last, ...address, citizenship, passport,
  { key: 'workYear', kind: 'year', label: ['Rok wykonywania pracy', 'Год работы', 'Рік роботи'] },
  { key: 'taxYear', kind: 'year', label: ['Rok rozliczenia PIT', 'Год декларации PIT', 'Рік декларації PIT'] },
  { key: 'shares', kind: 'choice', label: ['Posiadasz udziały lub akcje w wymienionych spółkach?', 'Есть ли доли или акции в перечисленных компаниях?', 'Чи маєте частки або акції в перелічених компаніях?'] },
  { key: 'board', kind: 'choice', label: ['Pełnisz funkcję w zarządzie osoby prawnej?', 'Входите ли вы в правление юридического лица?', 'Чи входите ви до правління юридичної особи?'] },
  { key: 'worked', kind: 'choice', label: ['Pracowałeś/aś w Polsce w podanym roku?', 'Работали ли вы в Польше в указанном году?', 'Чи працювали ви в Польщі у вказаному році?'] },
  { key: 'taxFiled', kind: 'choice', label: ['Rozliczyłeś/aś PIT za podany rok?', 'Пода́ли ли вы PIT за указанный год?', 'Чи подали ви PIT за вказаний рік?'] },
  { key: 'taxDebt', kind: 'choice', label: ['Zalegasz z podatkami?', 'Есть ли задолженность по налогам?', 'Чи є заборгованість за податками?'] },
  { key: 'workStatement', kind: 'choice', label: ['Masz zarejestrowane oświadczenie o powierzeniu pracy?', 'Есть ли зарегистрированное заявление о поручении работы?', 'Чи є зареєстрована заява про доручення роботи?'] },
  { key: 'startedWork', kind: 'choice', label: ['Podjąłeś/aś pracę na podstawie tego oświadczenia?', 'Начали ли вы работу на основании этого заявления?', 'Чи почали ви роботу на підставі цієї заяви?'] },
]

export function getWordFormFields(type: string): Field[] | undefined {
  if (!WORD_FORM_TYPES.some(item => item.type === type)) return
  const formType = type as WordFormType
  return formType === 'family_declaration' ? family : formType === 'work_declaration' ? work : power
}

export function wordFormDefaults(type: string, client: Record<string, unknown> = {}) {
  // Split only an unambiguous two-part Polish address with a postcode; otherwise ask.
  const addressText = typeof client.addressInPoland === 'string' ? client.addressInPoland : ''
  const parts = addressText.match(/^([^,\r\n]+)[,\r\n]+\s*(\d{2}-\d{3}\s+[^,\r\n]+)$/)
  const passportParts = [client.passportSeries, client.passportNumber].filter((value): value is string => typeof value === 'string' && !!value.trim())
  const values: Record<string, unknown> = {
    ...client, passport: client.passportNumber ? passportParts.join(' ') : '', street: parts?.[1], postalCity: parts?.[2],
    birthDate: typeof client.birthDate === 'string' ? client.birthDate.slice(0, 10) : '',
  }
  return Object.fromEntries((getWordFormFields(type) ?? []).map(field => {
    const value = field.client ? values[field.client] : ''
    return [field.key, typeof value === 'string' ? value.trim() : '']
  }))
}

function polishDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1900) return ''
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return ''
  return value.split('-').reverse().join('.')
}

export function buildWordFormData(type: string, payload: unknown) {
  const fields = getWordFormFields(type)
  if (!fields || !payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  const raw = payload as Record<string, unknown>
  if (Object.keys(raw).some(key => !fields.some(field => field.key === key))) return null
  const form: Record<string, string> = {}
  for (const field of fields) {
    const supplied = Object.hasOwn(raw, field.key) ? raw[field.key] : ''
    if (typeof supplied !== 'string') return null
    const value = supplied.trim()
    if ((!value && !field.optional) || value.length > (field.max ?? 10) || /[\u0000-\u001F\u007F]/.test(value)) return null
    if (field.kind === 'choice' && value !== 'yes' && value !== 'no') return null
    if (field.kind === 'grammar' && value !== 'm' && value !== 'f') return null
    if (field.kind === 'year' && !/^(?:19|20)\d{2}$/.test(value)) return null
    form[field.key] = field.kind === 'date' ? polishDate(value) : value
    if (field.kind === 'date' && !form[field.key]) return null
  }
  if (type.startsWith('poa_')) {
    const female = form.repGrammar === 'f'
    form.repTitlePl = female ? 'Pani' : 'Panu'
    form.repTitleUk = female ? 'пані' : 'пану'
    form.repHolderPl = female ? 'legitymującej' : 'legitymującemu'
    form.repHolderUk = female ? 'власниці' : 'власнику'
  } else if (type === 'family_declaration') {
    const rows = [1, 2, 3, 4, 5].map(i => form['family' + i])
    if (form.dependents === 'yes' ? !rows.some(Boolean) : rows.some(Boolean)) return null
    form.dependents = form.dependents === 'yes' ? 'mam' : 'nie mam'
    rows.forEach((value, i) => { form['family' + (i + 1)] = value || '_'.repeat(74) })
  } else if (type === 'work_declaration') {
    for (const field of fields.filter(field => field.kind === 'choice')) {
      form[field.key + 'Yes'] = form[field.key] === 'yes' ? '☑' : '☐'
      form[field.key + 'No'] = form[field.key] === 'no' ? '☑' : '☐'
    }
  }
  return form
}

export function getWordFormTags(type: string) {
  return getWordFormFields(type)?.flatMap(field => field.kind === 'grammar'
    ? ['form.repTitlePl', 'form.repTitleUk', 'form.repHolderPl', 'form.repHolderUk']
    : type === 'work_declaration' && field.kind === 'choice'
      ? [`form.${field.key}Yes`, `form.${field.key}No`] : [`form.${field.key}`])
}

export function wordFormLabel(labels: Labels, lang: string) {
  return labels[lang === 'pl' ? 0 : lang === 'uk' ? 2 : 1]
}

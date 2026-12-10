import { documentNameKey } from './documentChecklistPolicy.ts'

export type MosLocale = 'ru' | 'uk' | 'pl'
export type MosNames = Record<MosLocale, string>
export type MosEntry = { id: string; value: string; names: MosNames; hidden: boolean; kind: 'system' | 'legacy' | 'custom'; serviceOnly?: boolean }
type Adjustment = { names: MosNames; hidden: boolean }
export type MosCatalogSettings = { revision: number; order: string[]; overrides: Record<string, Adjustment>; custom: MosEntry[] }
export const MOS_CATALOG_KEY = 'mosDocumentCatalogV1'
export const EMPTY_MOS_CATALOG: MosCatalogSettings = { revision: 0, order: [], overrides: {}, custom: [] }
export const MOS_NAME_MAX = 200
export const MOS_CUSTOM_MAX = 150

// Immutable storage values are exactly the original Case Options suggestions.
// RU/UA/PL are presentation labels, never checklist keys or MOS task names.
const rows = [
  ['passport','Действующий заграничный паспорт','Заграничный паспорт','Закордонний паспорт','Paszport zagraniczny'],
  ['trusted-profile','Профиль зауфаны / Profil Zaufany','Доверенный профиль','Довірений профіль','Profil zaufany'],
  ['photo','Цифровая фотография в формате JPG, 684×893 px','Цифровая фотография JPG, 684×893 px','Цифрова фотографія JPG, 684×893 px','Zdjęcie cyfrowe JPG, 684×893 px'],
  ['stamp-duty','Квитанция об оплате гербового сбора: 440, 340 или 640 PLN','Квитанция об уплате гербового сбора: 440, 340 или 640 PLN','Квитанція про сплату гербового збору: 440, 340 або 640 PLN','Potwierdzenie opłaty skarbowej: 440, 340 lub 640 PLN'],
  ['card-fee','Квитанция об оплате за изготовление пластиковой карты: 100 PLN','Квитанция об оплате карты побыта: 100 PLN','Квитанція про оплату карти побиту: 100 PLN','Potwierdzenie opłaty za kartę pobytu: 100 PLN'],
  ['lease','Договор аренды жилья / Umowa najmu','Договор аренды жилья','Договір оренди житла','Umowa najmu lokalu mieszkalnego'],
  ['property','Свидетельство о праве собственности на недвижимость','Подтверждение права собственности на недвижимость','Підтвердження права власності на нерухомість','Dokument potwierdzający prawo własności nieruchomości'],
  ['registration','Справка о прописке / Meldunek','Справка о регистрации по месту жительства','Довідка про реєстрацію місця проживання','Zaświadczenie o zameldowaniu'],
  ['work-contract','Трудовой договор / Umowa o pracę, Umowa zlecenie или Umowa o dzieło','Трудовой договор или гражданско-правовой договор','Трудовий договір або цивільно-правовий договір','Umowa o pracę, umowa zlecenia lub umowa o dzieło'],
  ['annex-1','Приложение №1 / Załącznik nr 1 — от работодателя','Приложение № 1 от работодателя','Додаток № 1 від роботодавця','Załącznik nr 1 od pracodawcy'],
  ['annex-5','Приложение №5 / Załącznik nr 5 — от учебного заведения','Приложение № 5 от учебного заведения','Додаток № 5 від закладу освіти','Załącznik nr 5 od placówki edukacyjnej'],
  ['zus','Справка из ZUS о страховании и отсутствии задолженности / ZUS RCA, ZUS ZUA','Подтверждение страхования и отсутствия задолженности в ZUS (RCA, ZUA)','Підтвердження страхування та відсутності заборгованості в ZUS (RCA, ZUA)','Potwierdzenie ubezpieczenia i niezalegania w ZUS (RCA, ZUA)'],
  ['private-insurance','Полис частного медицинского страхования','Полис частного медицинского страхования','Поліс приватного медичного страхування','Prywatna polisa ubezpieczenia zdrowotnego'],
  ['nfz','Договор страхования с NFZ / Narodowy Fundusz Zdrowia','Договор медицинского страхования с NFZ','Договір медичного страхування з NFZ','Umowa ubezpieczenia zdrowotnego z NFZ'],
  ['bank','Выписка из польского банковского счёта о наличии денежных средств','Выписка из польского банка о наличии средств','Виписка з польського банку про наявність коштів','Wyciąg z polskiego rachunku bankowego potwierdzający posiadane środki'],
  ['income','Справка о доходах / подтверждение регулярного стабильного дохода','Справка о стабильном регулярном доходе','Довідка про стабільний регулярний дохід','Zaświadczenie o stałym i regularnym dochodzie'],
  ['pit','Налоговая декларация за прошлый год / PIT-37, PIT-36 или PIT-11','Налоговый документ за прошлый год: PIT-37, PIT-36 или PIT-11','Податковий документ за минулий рік: PIT-37, PIT-36 або PIT-11','Dokument podatkowy za poprzedni rok: PIT-37, PIT-36 lub PIT-11'],
  ['tax-clearance','Справка об отсутствии налоговой задолженности / Zaświadczenie o niezaleganiu w podatkach','Справка об отсутствии налоговой задолженности','Довідка про відсутність податкової заборгованості','Zaświadczenie o niezaleganiu w podatkach'],
  ['marriage','Свидетельство о браке с присяжным переводом','Свидетельство о браке с присяжным переводом','Свідоцтво про шлюб із присяжним перекладом','Akt małżeństwa z tłumaczeniem przysięgłym'],
  ['birth','Свидетельство о рождении ребёнка с присяжным переводом','Свидетельство о рождении ребёнка с присяжным переводом','Свідоцтво про народження дитини з присяжним перекладом','Akt urodzenia dziecka z tłumaczeniem przysięgłym'],
  ['family-id','Копия карты побыта или паспорта супруга / родителя','Копия карты побыта или паспорта супруга или родителя','Копія карти побиту або паспорта чоловіка, дружини чи одного з батьків','Kopia karty pobytu lub paszportu małżonka albo rodzica'],
  ['enrollment','Свидетельство о зачислении в вуз или полицеальную школу','Справка о зачислении в вуз или полицеальную школу','Довідка про зарахування до ЗВО або поліцеальної школи','Zaświadczenie o przyjęciu na studia lub do szkoły policealnej'],
  ['study','Справка о продолжении обучения и табель успеваемости','Справка о продолжении обучения и выписка оценок','Довідка про продовження навчання та виписка оцінок','Zaświadczenie o kontynuowaniu nauki i wykaz ocen'],
  ['tuition','Квитанция об оплате семестра или года обучения в вузе','Квитанция об оплате семестра или года обучения в вузе','Квитанція про оплату семестру або року навчання у ЗВО','Potwierdzenie opłaty za semestr lub rok studiów'],
  ['krs','Выписка из судебного реестра компаний / KRS','Выписка из судебного реестра компаний (KRS)','Витяг із судового реєстру компаній (KRS)','Odpis z Krajowego Rejestru Sądowego (KRS)'],
  ['ceidg','Выписка из реестра индивидуальных предпринимателей / CEIDG','Выписка из реестра индивидуальных предпринимателей (CEIDG)','Витяг із реєстру фізичних осіб-підприємців (CEIDG)','Wydruk wpisu do CEIDG'],
  ['articles','Устав компании / Umowa spółki','Учредительный договор или устав компании','Установчий договір або статут компанії','Umowa lub statut spółki'],
  ['finance','Финансовый баланс компании и отчёт о прибылях и убытках / декларация CIT-8','Баланс и отчёт о прибылях и убытках компании / CIT-8','Баланс і звіт про прибутки та збитки компанії / CIT-8','Bilans i rachunek zysków i strat spółki / deklaracja CIT-8'],
  ['criminal-abroad','Справка о несудимости из страны происхождения с присяжным переводом','Справка о несудимости из страны происхождения с присяжным переводом','Довідка про несудимість із країни походження з присяжним перекладом','Zaświadczenie o niekaralności z kraju pochodzenia z tłumaczeniem przysięgłym'],
  ['criminal-pl','Справка о несудимости в Польше / KRK','Справка о несудимости в Польше (KRK)','Довідка про несудимість у Польщі (KRK)','Informacja o niekaralności z Krajowego Rejestru Karnego (KRK)'],
  ['pole-card','Карта Поляка','Карта поляка','Карта поляка','Karta Polaka'],
  ['protection','Решение о предоставлении международной защиты или статуса беженца','Решение о предоставлении международной защиты или статуса беженца','Рішення про надання міжнародного захисту або статусу біженця','Decyzja o udzieleniu ochrony międzynarodowej lub nadaniu statusu uchodźcy'],
  ['ancestry','Документы, подтверждающие польское происхождение, например архивные справки','Документы о польском происхождении, например архивные справки','Документи про польське походження, наприклад архівні довідки','Dokumenty potwierdzające polskie pochodzenie, np. zaświadczenia archiwalne'],
  ['translation','Присяжный перевод / Tłumaczenie przysięgłe любого документа, составленного не на польском языке','Присяжный перевод документа, составленного не на польском языке','Присяжний переклад документа, складеного не польською мовою','Tłumaczenie przysięgłe dokumentu sporządzonego w języku innym niż polski'],
] as const

export const SYSTEM_MOS_CATALOG: readonly MosEntry[] = rows.map(([id, value, ru, uk, pl]) =>
  ({ id: 'system:' + id, value, names: { ru, uk, pl }, hidden: false, kind: 'system' }))

export type MosLegacyOption = { id: number; type: string; value: string; order: number }
export const mosObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

export function mosNames(value: unknown): MosNames | null {
  const raw = mosObject(value)
  const result = {} as MosNames
  for (const lang of ['ru', 'uk', 'pl'] as const) {
    const name = raw[lang]
    if (typeof name !== 'string' || name.trim().length === 0 || name.length > MOS_NAME_MAX || /[\u0000-\u001f]/.test(name)) return null
    result[lang] = name.trim()
  }
  return result
}

export function readMosCatalog(settings: unknown): MosCatalogSettings {
  const raw = mosObject(mosObject(settings)[MOS_CATALOG_KEY])
  const revision = typeof raw.revision === 'number' && Number.isSafeInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0
  const order = Array.isArray(raw.order) ? raw.order.filter((x): x is string => typeof x === 'string').slice(0, 1000) : []
  const overrides: Record<string, Adjustment> = Object.create(null)
  for (const [id, value] of Object.entries(mosObject(raw.overrides))) {
    if (!/^(system:[a-z0-9-]+|legacy:\d+)$/.test(id)) continue
    const item = mosObject(value), names = mosNames(item.names)
    if (names && typeof item.hidden === 'boolean') overrides[id] = { names, hidden: item.hidden }
  }
  const custom: MosEntry[] = []
  const ids = new Set<string>()
  for (const value of (Array.isArray(raw.custom) ? raw.custom.slice(0, MOS_CUSTOM_MAX) : [])) {
    const item = mosObject(value), names = mosNames(item.names)
    if (typeof item.id !== 'string' || !/^custom:[0-9a-f-]{36}$/.test(item.id) || ids.has(item.id)
      || typeof item.value !== 'string' || !item.value.trim() || item.value.length > MOS_NAME_MAX || !names || typeof item.hidden !== 'boolean') continue
    ids.add(item.id)
    custom.push({ id: item.id, value: item.value, names, hidden: item.hidden, kind: 'custom' })
  }
  return { revision, order, overrides, custom }
}

export function effectiveMosCatalog(settings: MosCatalogSettings, legacy: readonly MosLegacyOption[]) {
  const legacyEntries = [...legacy].sort((a, b) => Number(a.type !== 'mosDocument') - Number(b.type !== 'mosDocument') || a.order - b.order || a.id - b.id)
  const basis = [...SYSTEM_MOS_CATALOG, ...settings.custom, ...legacyEntries.map((row): MosEntry => ({
    id: 'legacy:' + row.id, value: row.value.trim(), names: { ru: row.value.trim(), uk: row.value.trim(), pl: row.value.trim() },
    hidden: false, kind: 'legacy', serviceOnly: row.type !== 'mosDocument',
  }))]
  const records = new Map<string, MosEntry>()
  const keys = new Set<string>()
  for (const entry of basis) {
    const key = documentNameKey(entry.value)
    if (!key || keys.has(key)) continue
    keys.add(key)
    records.set(entry.id, { ...entry, ...settings.overrides[entry.id] })
  }
  const order = Array.from(new Set([...settings.order, ...Array.from(records.keys())]))
  return order.flatMap(id => records.has(id) ? [records.get(id)!] : [])
}

export function mosLabel(entry: MosEntry, lang: MosLocale) {
  const pl = entry.names.pl
  return lang === 'pl' || documentNameKey(entry.names[lang]) === documentNameKey(pl) ? pl : entry.names[lang] + ' / ' + pl
}

export function mosByName(entries: readonly MosEntry[]) {
  return new Map(entries.map(entry => [documentNameKey(entry.value), entry]))
}

export function conflictsWithMosName(entries: readonly MosEntry[], names: MosNames, exceptId?: string) {
  const keys = new Set(Object.values(names).map(documentNameKey))
  return entries.some(row => row.id !== exceptId
    && [row.value, ...Object.values(row.names)].some(name => keys.has(documentNameKey(name))))
}

export function legacyMosChoices(entries: readonly MosEntry[], options: readonly MosLegacyOption[], serviceId: string | number | null) {
  const specific = serviceId ? options.filter(row => row.type === 'mosDocument:' + serviceId) : []
  const byName = mosByName(entries)
  // Service-specific lists keep membership and order; the general list uses
  // the organization's catalog. Only future choices honor hidden entries.
  const candidates = specific.length ? [...specific].sort((a, b) => a.order - b.order || a.id - b.id)
    .map(row => byName.get(documentNameKey(row.value)) ?? ({
      id: 'legacy:' + row.id, value: row.value.trim(), names: { ru: row.value.trim(), uk: row.value.trim(), pl: row.value.trim() },
      hidden: false, kind: 'legacy',
    } satisfies MosEntry)) : entries.filter(entry => !entry.serviceOnly)
  const seen = new Set<string>()
  return candidates.filter(entry => {
    const key = documentNameKey(entry.value)
    if (entry.hidden || !key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

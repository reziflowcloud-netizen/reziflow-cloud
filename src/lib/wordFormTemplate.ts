import Docxtemplater from 'docxtemplater'
import PizZip from 'pizzip'
import InspectModule from 'docxtemplater/js/inspect-module'
import { getWordFormTags } from './wordForms'

export function openWordFormTemplate(type: string, content: Buffer) {
  const expected = getWordFormTags(type)
  if (!expected) throw new Error('Unsupported form')
  const inspector = new InspectModule()
  const doc = new Docxtemplater(new PizZip(content), {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: '{{', end: '}}' },
    errorLogging: false,
    modules: [inspector],
    parser(tag) {
      const path = tag.trim()
      return { get: (scope: { form?: Record<string, string> }) =>
        scope.form && path.startsWith('form.') && Object.hasOwn(scope.form, path.slice(5)) ? scope.form[path.slice(5)] : '' }
    },
  })
  const actual = Object.keys(inspector.getAllTags()).sort()
  if (actual.join('\n') !== expected.sort().join('\n')) throw new Error('Unexpected form placeholders')
  return doc
}

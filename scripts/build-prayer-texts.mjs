/* Builds the three text-only prayer books from scripts/prayer-texts/:
     node scripts/build-prayer-texts.mjs
   <name>.txt is the source text, one paragraph per line, never edited.
   corrections.json lists suspected typing slips in it; only the entries with
   "ok": true (approved by the owner) are applied.
   The one change made without asking is the owner's own spelling rule for the
   prayer book: ኲሉ (not ኩሉ), and ው (not ዉ) except in plural verb endings. */
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const at = (p) => new URL(p, import.meta.url)
export const TEXTS = [
  { name: 'anqetse-birhan', id: 'anqetse-birhan', title: 'አንቀጸ ብርሃን', file: 'anqetseBirhanMarks' },
  { name: 'melkea-maryam', id: 'melkea-maryam', title: 'መልክዐ ማርያም', file: 'melkeaMaryamMarks' },
  { name: 'melkea-iyesus', id: 'melkea-iyesus', title: 'መልክዐ ኢየሱስ', file: 'melkeaIyesusMarks' },
]
const SOURCE = 'awdemehret.org text; no reading marks and no recording yet'
/* ኣምርያም, ኣርያም, ማርይም ... are typing slips of the names, so they are red too. */
const HOLY = /እግዚአብሔር|ኢግዚአብሔር|ሥላሴ|ኢየሱስ|እየሱስ|እየሱሱ|ክርስቶስ|ክርስስቶስ|ክራስቶስ|ክስቶስ|ማርያም|ማርይም|ማሪያም|ኣምርያም|^ኣርያም$/
const PLURAL = new Set(['ወአርኅዉ', 'ወኢያኅትዉ', 'ወአንሶስዉ'])

export const spell = (w) => (PLURAL.has(w) ? w : w.replaceAll('ዉ', 'ው')).replace(/ኩ(?=[ሉሎ]|ለንታ)/, 'ኲ')

export function readSource(name) {
  const fixes = JSON.parse(readFileSync(at('./prayer-texts/corrections.json'), 'utf8'))[name]
  return readFileSync(at(`./prayer-texts/${name}.txt`), 'utf8').trim().split('\n').map((line, i) => {
    let s = line
    for (const f of fixes) {
      if (f.par !== i + 1) continue
      if (!s.includes(f.from)) throw new Error(`${name} ${f.par}: "${f.from}" is not in the text`)
      if (f.ok) s = s.replace(f.from, f.to)
    }
    return s
  })
}

/** A paragraph can hold several verses; each opens its own section. */
const verses = (p) => p
  .replaceAll('"', '').replaceAll('፡፡', '።').replace(/።+/g, '።')
  .replace(/።\s*(?=ሰላም (እብል )?ለ)/g, '።\n')
  .replace(/(ሰአሊ ለነ ቅድስት።)\s*(?=\S+ \S+ )/g, '$1\n')
  .split('\n')

export function buildUnits(paragraphs) {
  const units = []
  for (const v of paragraphs.flatMap(verses)) {
    let first = true
    for (const [, raw, p] of v.matchAll(/([^\s፡።፤፣]+)\s*([፡።፤፣]?)/g)) {
      const w = spell(raw)
      const u = { w: [w] }
      if (first || HOLY.test(w)) u.h = [0]
      if (first) u.s = 1
      if (p) u.p = p
      units.push(u)
      first = false
    }
  }
  return units
}

export const buildBook = ({ name, id, title }) => ({ id, title, source: SOURCE, units: buildUnits(readSource(name)) })

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  for (const t of TEXTS) {
    const book = buildBook(t)
    writeFileSync(at(`../src/data/${t.file}.json`), JSON.stringify(book))
    console.log(t.id, book.units.length, 'words', book.units.filter((u) => u.s).length, 'sections')
  }
}

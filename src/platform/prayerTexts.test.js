import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { TEXTS, buildBook } from '../../scripts/build-prayer-texts.mjs'
import ANQETSE from '../data/anqetseBirhanMarks.json'
import MARYAM from '../data/melkeaMaryamMarks.json'
import IYESUS from '../data/melkeaIyesusMarks.json'
import { refrainCrossUnits } from './prayerBook'
import { passageCoverage } from './passageTiming'

const BOOKS = { 'anqetse-birhan': ANQETSE, 'melkea-maryam': MARYAM, 'melkea-iyesus': IYESUS }
const loose = (s) => s.replace(/[^\u1200-\u135a]/g, '').replaceAll('ዉ', 'ው').replaceAll('ኲ', 'ኩ')
const fixes = JSON.parse(readFileSync('scripts/prayer-texts/corrections.json', 'utf8'))

describe.each(TEXTS)('$title', (t) => {
  const book = BOOKS[t.id]
  const words = book.units.map((u) => u.w[0])
  it('is what the build script makes', () => expect(book).toEqual(buildBook(t)))
  it('holds the whole source text in order, changed only by approved corrections', () => {
    const paras = readFileSync(`scripts/prayer-texts/${t.name}.txt`, 'utf8').trim().split('\n')
    for (const f of fixes[t.name]) if (f.ok) paras[f.par - 1] = paras[f.par - 1].replace(f.from, f.to)
    expect(loose(words.join(''))).toBe(loose(paras.join('')))
  })
  it('is clean Ethiopic and keeps the owner spelling rules', () => {
    expect(passageCoverage(book.units.map((u) => u.w[0] + (u.p || '')).join(' ')).unknown).toEqual([])
    expect(words.filter((w) => /ኩ[ሉሎ]/.test(w))).toEqual([])
    expect(words.filter((w) => /ዉ./.test(w))).toEqual([])
  })
  it('opens every section in red and claims no marks or clips', () => {
    for (const u of book.units) {
      if (u.s) expect(u.h).toEqual([0])
      expect(u.m ?? u.li ?? u.a).toBeUndefined()
    }
  })
})

it('each refrain of አንቀጸ ብርሃን but the last is followed by a cross', () => {
  expect(refrainCrossUnits(ANQETSE.units).length).toBeGreaterThanOrEqual(12)
})

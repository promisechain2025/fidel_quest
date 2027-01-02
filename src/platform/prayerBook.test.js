import { existsSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import BOOK from '../data/tselotMarks.json'
import MON from '../data/wudaseMondayMarks.json'
import TUE from '../data/wudaseTuesdayMarks.json'
import WED from '../data/wudaseWednesdayMarks.json'
import THU from '../data/wudaseThursdayMarks.json'
import FRI from '../data/wudaseFridayMarks.json'
import SAT from '../data/wudaseSaturdayMarks.json'
import SUN from '../data/wudaseSundayMarks.json'
import { markNames, paginate, pageOfUnit, nextRecorded, glowLetter, geezNumeral, unitLetterCount, MARK_TYPES, refrainCrossUnits } from './prayerBook'
import { passageCoverage } from './passageTiming'

describe('prayer book data', () => {
  it('every unit has a known mark on a real letter of its last word', () => {
    for (const u of BOOK.units) {
      expect(MARK_TYPES).toContain(u.m)
      const last = [...u.w[u.w.length - 1]]
      expect(u.li).toBeGreaterThanOrEqual(0)
      expect(u.li).toBeLessThan(last.length)
    }
  })
  it('text is clean Ethiopic (no copy artifacts, no Latin)', () => {
    const text = BOOK.units.map((u) => u.w.join(' ') + (u.p || '')).join(' ')
    expect(/[A-Za-z]/.test(text)).toBe(false)
    const cov = passageCoverage(text)
    expect(cov.unknown).toEqual([])
  })
  it('every unit has a word clip that exists on disk', () => {
    for (const [i, u] of BOOK.units.entries()) {
      expect(u.a).toBe(`reader/tselot/${String(i).padStart(3, '0')}.mp3`)
      expect(existsSync(`${process.cwd()}/public/audio/fidel/${u.a}`)).toBe(true)
    }
  })
  it('carries the owner review of 19 Oct: ትንሣኤ/ሰማያዊ ወዳቂ, ወላዲተ‿ኣምላክ joined ተጣይ, ለመንፈስ‿ቅዱስ ተጣይ', () => {
    expect(BOOK.units[254]).toMatchObject({ w: ['ትንሣኤ', 'ምውታን'], m: 'tetay', li: 3 })
    expect(BOOK.units[273]).toMatchObject({ w: ['ሰማያዊ'], m: 'wedaqi', li: 3 })
    expect(BOOK.units[325]).toMatchObject({ w: ['ለመንፈስ', 'ቅዱስ'], m: 'tetay' })
    expect(BOOK.units[418]).toMatchObject({ w: ['ወላዲተ', 'አምላክ'], m: 'tetay', li: 2, p: '።' })
    expect(BOOK.units.some((u) => u.w.length === 1 && u.w[0] === 'ወላዲተ')).toBe(false)
    expect(BOOK.units[47]).toMatchObject({ w: ['ይትቀነይ'], m: 'seyaf' })
    expect(BOOK.units[79]).toMatchObject({ w: ['በከመ', 'በሰማይ'], m: 'tetay' })
    expect(BOOK.units[80]).toMatchObject({ w: ['ከማሁ'], m: 'wedaqi' })
    expect(BOOK.units[84]).toMatchObject({ w: ['ሃበነ'], m: 'tenesh' })
    expect(BOOK.units[448]).toMatchObject({ w: ['ሕሊና', 'ልቦሙ'], m: 'tenesh' })
  })
  it('carries the owner review of 19 Oct (2nd round): ኦ always ወዳቂ, ድንግል always ተጣይ, እሁድ/ረቡዕ/ሠሉስ/ቀዳሚት answers', async () => {
    const files = ['tselot', 'wudaseMonday', 'wudaseTuesday', 'wudaseWednesday', 'wudaseThursday', 'wudaseFriday', 'wudaseSaturday', 'wudaseSunday']
    let dingil = 0
    for (const f of files) {
      const B = (await import(`../data/${f === 'tselot' ? 'tselotMarks' : f + 'Marks'}.json`)).default
      for (const u of B.units) {
        if (u.w.length === 1 && u.w[0] === 'ኦ') expect([f, u.m, u.li]).toEqual([f, 'wedaqi', 0])
        if (u.w.length === 1 && u.w[0] === 'ድንግል') { dingil++; expect([f, u.m]).toEqual([f, 'tetay']) }
      }
    }
    expect(dingil).toBeGreaterThanOrEqual(17)
    const SUN = (await import('../data/wudaseSundayMarks.json')).default.units
    for (const i of [74, 187, 207]) expect(SUN[i]).toMatchObject({ w: ['ዘእግዚአብሔር'], m: 'tetay', li: 6 })
    expect(SUN[80]).toMatchObject({ w: ['መለኮት'], m: 'tetay', li: 2 })
    expect((await import('../data/wudaseWednesdayMarks.json')).default.units[388]).toMatchObject({ w: ['ምሕረተ'], m: 'tenesh' })
    const TUE = (await import('../data/wudaseTuesdayMarks.json')).default.units
    expect(TUE[16]).toMatchObject({ w: ['ቃለ'], m: 'tenesh' })
    expect(TUE[31]).toMatchObject({ w: ['ኃይለ', 'ወሊዶታ'], m: 'wedaqi' })
    expect(TUE[60]).toMatchObject({ m: 'tetay' }); expect(TUE[72]).toMatchObject({ m: 'tetay' })
    for (const i of [45, 96, 153, 292]) expect(BOOK.units[i].m).toBe('tetay')
    expect(BOOK.units[292]).toMatchObject({ w: ['በመለኮት'], p: '።' })
  })
  it('carries the owner review: #200 ብእሴ ወዳቂ, ወነበረ / በየማነ‿አቡሁ split', () => {
    expect(BOOK.units[200]).toMatchObject({ w: ['ብእሴ'], m: 'wedaqi' })
    expect(BOOK.units[218].w).toEqual(['ወነበረ'])
    expect(BOOK.units[219].w).toEqual(['በየማነ', 'አቡሁ'])
  })
  it('red only for the holy names and each paragraph opener', () => {
    const STEMS = ['እግዚአብሔር', 'ሥላሴ', 'ስላሴ', 'ኢየሱስ', 'ክርስቶስ', 'ማርያም']
    for (const u of BOOK.units) {
      for (const k of u.h || []) expect(STEMS.some((t) => u.w[k].includes(t)) || (u.s && k === 0)).toBe(true)
      if (u.s) expect(u.h).toContain(0)
    }
    expect(BOOK.units.filter((u) => u.s).length).toBe(13)
  })
  it('clip paths stay under reader/', () => {
    for (const u of BOOK.units) if (u.a) expect(u.a).toMatch(/^reader\/tselot\/\d{3}\.mp3$/)
  })
})

describe('owner spelling follow-up', () => {
  const cp = (s) => [...s].map((c) => c.codePointAt(0))
  const books = [BOOK, MON, TUE, WED, THU, FRI, SAT, SUN]
  const words = books.flatMap((b) => b.units.flatMap((u) => u.w))
  it('locks ሕያዋነ, እምአንስት, አንስት, ቤተ ልሔም, and በኲሉ by code point', () => {
    expect(cp(BOOK.units[224].w[0])).toEqual([0x1215, 0x12EB, 0x12CB, 0x1290]) // ሕያዋነ
    expect(BOOK.units[224]).toMatchObject({ w: ['ሕያዋነ'], m: 'tenesh', li: 2 })
    expect(cp(BOOK.units[126].w[0])).toEqual([0x12A5, 0x121D, 0x12A0, 0x1295, 0x1235, 0x1275]) // እምአንስት
    expect(cp(FRI.units[9].w[0])).toEqual([0x12A5, 0x121D, 0x12A0, 0x1295, 0x1235, 0x1275])
    expect(cp(SUN.units[11].w[0])).toEqual([0x12A5, 0x121D, 0x12A0, 0x1295, 0x1235, 0x1275])
    expect(cp(FRI.units[109].w[0])).toEqual([0x12A0, 0x1295, 0x1235, 0x1275]) // አንስት
    expect(cp(BOOK.units[392].w[0])).toEqual([0x1260, 0x12B2, 0x1209]) // በኲሉ, ኲ = U+12B2
    expect(MON.units[132]).toMatchObject({ w: ['ቤተ', 'ልሔም'], m: 'tetay', li: 1, a: 'reader/wudase-mon/132.mp3' })
    expect(cp(MON.units[132].w[0])).toEqual([0x1264, 0x1270])
    expect(cp(MON.units[132].w[1])).toEqual([0x120D, 0x1214, 0x121D])
    expect(THU.units[351]).toMatchObject({ w: ['ቤተ', 'ልሔም'], li: 1, a: 'reader/wudase-thu/351.mp3' })
    expect(THU.units[363]).toMatchObject({ w: ['ቤተ', 'ልሔም'], li: 1, a: 'reader/wudase-thu/363.mp3' })
    expect(THU.units[400]).toMatchObject({ w: ['እምዓዘቅተ', 'ቤተ', 'ልሔም'], li: 1, a: 'reader/wudase-thu/400.mp3' })
    // The prefixed form was already one word before #108; audio alignment stays.
    expect(cp(THU.units[464].w[0])).toEqual([0x1260, 0x1264, 0x1270, 0x120D, 0x1214, 0x121D])
    for (const bad of ['ህያዋነ', 'እምኣንስት', 'ኣንስት', 'ቤተልሔም', 'ብኲሉ']) expect(words).not.toContain(bad)
    for (const w of words) {
      const chars = [...w]
      for (let i = 0; i < chars.length - 2; i++) {
        if (chars[i + 1] === 'ን' && chars[i + 2] === 'ቲ' && (chars[i] === 'አ' || chars[i] === 'ኣ')) {
          expect(chars[i].codePointAt(0)).toBe(0x12A0) // አንቲ stays U+12A0
        }
      }
      if (w.endsWith('ንስት')) expect(chars[chars.length - 4].codePointAt(0)).toBe(0x12A0)
    }
    expect(BOOK.units).toHaveLength(470)
    expect(MON.units).toHaveLength(228)
    expect(TUE.units).toHaveLength(402)
    expect(WED.units).toHaveLength(420)
    expect(THU.units).toHaveLength(474)
    expect(FRI.units).toHaveLength(319)
    expect(SAT.units).toHaveLength(250)
    expect(SUN.units).toHaveLength(279)
  })
  it('locks the owner spelling pass: joined words, ኢታብአነ, ኲሎ, ጸሎተ, ው not ዉ in ውስተ/ውላጤ/ውልድ', () => {
    const cp = (s) => [...s].map((c) => c.codePointAt(0))
    expect(BOOK.units[92]).toMatchObject({ w: ['ለዘአበሰ'], li: 3 })
    expect(cp(BOOK.units[94].w[0])).toEqual([0x12A2, 0x1273, 0x1265, 0x12A0, 0x1290]) // ኢታብአነ
    expect(BOOK.units[196]).toMatchObject({ w: ['ወእማርያም'], li: 4, h: [0] })
    expect(cp(BOOK.units[234].w[0])).toEqual([0x12A5, 0x121D, 0x12A3, 0x1265]) // እምኣብ
    expect(BOOK.units[254]).toMatchObject({ w: ['ትንሣኤ', 'ምውታን'], m: 'tetay', li: 3 })
    expect(BOOK.units[367]).toMatchObject({ w: ['ኲሎ'] })
    expect(TUE.units[15]).toMatchObject({ w: ['ዘእግዚአብሔር'], m: 'tetay', li: 7 })
    expect(TUE.units[179]).toMatchObject({ w: ['ተላዓሊ'] })
    expect(TUE.units[189].w).toEqual(['ነጊረ'])
    expect(TUE.units[190].w).toEqual(['በእንተ', 'ዕበዩ'])
    expect(TUE.units[191].w).toEqual(['ለውእቱ'])
    expect(BOOK.units[368].w).toEqual(['ኃጢአተነ'])
    expect(BOOK.units[415].w[0]).toBe('ጸሎተ')
    expect(BOOK.units[441].w).toEqual(['ለትውልደ', 'ትውልድ'])
    expect(MON.units[86].w).toEqual(['ከመ', 'ይሕየው'])
    const all = books.flatMap((b) => b.units.flatMap((u) => u.w))
    for (const bad of ['ዉስተ', 'ዉስቴታ', 'ዉላጤ', 'ትዉልድ', 'ትዉልደ', 'ዉሉደ', 'ዉእ', 'ዕበዮ', 'ኢትአብአነ', 'የሕየው', 'ትንሣኤሙታን']) {
      expect(all.filter((w) => w !== 'አዕበዮሙ' && w.includes(bad))).toEqual([])
    }
    for (const b of books) for (const u of b.units) {
      if (u.w[u.w.length - 1] === 'እግዚአብሔር' || u.w[u.w.length - 1] === 'ዘእግዚአብሔር') expect(u.m).toBe('tetay')
    }
    expect(all.filter((w) => w === 'ለዘ' || w === 'ጸሎት')).toEqual([])
    expect(all.some((w) => w.includes('ውስተ') || w.includes('ውስቴ'))).toBe(true)
    expect(all).toContain('ውላጤ')
    expect(all).toContain('ወኢውላጤ')
  })
})

describe('spelling check of 2 Jan 2027', () => {
  it('no corrected slip comes back in ጸሎት ዘዘወትር or ውዳሴ ማርያም, and ዘርአ is never ዘርዐ', () => {
    const words = [BOOK, TUE, WED, THU, FRI, SAT, SUN].flatMap((b) => b.units.flatMap((u) => u.w))
    for (const bad of ['ለአሕዱ', 'ለእግዘትነ', 'ላእለ', 'ማኀደረ', 'ርኩስ', 'ሰብሐት', 'ስምእየ', 'ስነ', 'በኅሊናኪ', 'በአንቲአሁ', 'ተማህፀነ', 'ተጽሕፋ', 'ተፈሥኢ', 'ኃጠአተነ', 'ኃጢአትነ', 'ኃጢኣት', 'ኅሊናት', 'ኆኀተ', 'ነብስየ', 'አምኔኪ', 'አምድኅረ', 'አሰርቱ', 'አብርሃ', 'አዕበዩሙ', 'ኣምላክ', 'እግዚአነ', 'ወለመሃይመናን', 'ወለነበያትኒ', 'ወመድኃንየ', 'ወሱራፈል', 'ወተሰገወ', 'ወትትኃሠይ', 'ወኃደረ', 'ወእትመኃጸን', 'ወክመ', 'ወይሰባሕ', 'ውጸልዪ', 'ዘሠረጸ', 'ዘርዐ', 'ዘኢይትዓወቅ', 'ዘይመሰል', 'ዚኣነ', 'ዚኣከ', 'ያንቅሀነ', 'ያጽንአነ', 'ፍስሓ']) expect(words).not.toContain(bad)
    expect(BOOK.units[197]).toMatchObject({ w: ['እምቅድስት'], li: 4 })
    expect(BOOK.units[214]).toMatchObject({ w: ['መጻሕፍት'], li: 3 })
    expect(FRI.units[199]).toMatchObject({ w: ['ወኢምንትኒ'] })
    for (const b of [WED, THU]) expect(b.units.flatMap((u) => u.w)).not.toContain('ርእዮ') // ንዑ ርእዩ, ርእየ ትሕትናነ
  })
})

describe('owner rules', () => {
  const sadis = (c) => { const o = c.codePointAt(0); return (o >= 0x1200 && o <= 0x1357 && (o - 0x1200) % 8 === 5) || 'ቍኍኵጕ'.includes(c) }
  it('ሰያፍ exactly when the last letter of the last word is ሳድስ (else ተነሽ)', () => {
    for (const u of BOOK.units) {
      if (u.m !== 'seyaf' && u.m !== 'tenesh') continue
      const last = [...u.w[u.w.length - 1]].pop()
      expect([u.w.join('‿'), u.m]).toEqual([u.w.join('‿'), sadis(last) ? 'seyaf' : 'tenesh'])
    }
    expect(BOOK.units[88]).toMatchObject({ w: ['አበሳነ'], m: 'tenesh' })
  })
  it('legend names follow the learn language', () => {
    expect(markNames('am')).toMatchObject({ tenesh: 'ተነሽ', tetay: 'ተጣይ', seyaf: 'ሰያፍ', wedaqi: 'ወዳቂ' })
    expect(markNames('ti')).toMatchObject({ tenesh: 'ተለዓሊ', tetay: 'ተዋሓጢ', seyaf: 'ሰያፍ', wedaqi: 'ወዳቂ', tie: 'ተናባቢ', tebqo: 'ጠብቆ' })
  })
})

describe('ውዳሴ ማርያም ዘሰኑይ data', () => {
  it('every unit has a mark on a real letter, a clip on disk, and the ሰያፍ⇔ሳድስ rule holds', () => {
    const sadis = (c) => { const o = c.codePointAt(0); return (o >= 0x1200 && o <= 0x1357 && (o - 0x1200) % 8 === 5) || 'ቍኍኵጕ'.includes(c) }
    expect(MON.units.length).toBe(228)
    for (const [i, u] of MON.units.entries()) {
      expect(MARK_TYPES).toContain(u.m)
      const last = [...u.w[u.w.length - 1]]
      expect(u.li).toBeLessThan(last.length)
      if (u.m === 'seyaf' || u.m === 'tenesh') expect(u.m).toBe(sadis(last[last.length - 1]) ? 'seyaf' : 'tenesh')
      expect(u.a).toBe(`reader/wudase-mon/${String(i).padStart(3, '0')}.mp3`)
      expect(existsSync(`${process.cwd()}/public/audio/fidel/${u.a}`)).toBe(true)
    }
  })
  it('one paragraph per stanza, opener red; Yosief spellings in', () => {
    const paras = MON.units.filter((u) => u.s)
    expect(paras.length).toBe(10)
    for (const u of paras) expect(u.h).toContain(0)
    expect(MON.units[86]).toMatchObject({ w: ['ከመ', 'ይሕየው'], m: 'seyaf' })
    expect(MON.units[124]).toMatchObject({ w: ['መለኮት'], m: 'tetay', li: 3 })
    expect(MON.units[125]).toMatchObject({ w: ['ዘእግዚአብሔር'], m: 'tetay', li: 7 })
    expect(MON.units.flatMap((u) => u.w)).not.toContain('ሕያዉ')
  })
})

describe('ውዳሴ ማርያም ዘሠሉስ data', () => {
  it('every unit has a mark on a real letter, a clip on disk, and the ሰያፍ⇔ሳድስ rule holds', () => {
    const sadis = (c) => { const o = c.codePointAt(0); return (o >= 0x1200 && o <= 0x1357 && (o - 0x1200) % 8 === 5) || 'ቍኍኵጕ'.includes(c) }
    expect(TUE.units.length).toBe(402)
    for (const [i, u] of TUE.units.entries()) {
      expect(MARK_TYPES).toContain(u.m)
      const last = [...u.w[u.w.length - 1]]
      expect(u.li).toBeLessThan(last.length)
      if (u.m === 'seyaf' || u.m === 'tenesh') expect(u.m).toBe(sadis(last[last.length - 1]) ? 'seyaf' : 'tenesh')
      expect(u.a).toBe(`reader/wudase-tue/${String(i).padStart(3, '0')}.mp3`)
      expect(existsSync(`${process.cwd()}/public/audio/fidel/${u.a}`)).toBe(true)
    }
  })
  it('ሙሴ stays ወዳቂ pending review', () => {
    expect(TUE.units[71]).toMatchObject({ w: ['ሙሴ'], m: 'wedaqi' })
  })
})

describe('ውዳሴ ማርያም ረቡዕ–እሁድ', () => {
  const sadis = (c) => { const o = c.codePointAt(0); return (o >= 0x1200 && o <= 0x1357 && (o - 0x1200) % 8 === 5) || 'ቍኍኵጕ'.includes(c) }
  const DAYS = [[WED, 'wudase-wednesday', 420], [THU, 'wudase-thursday', 474], [FRI, 'wudase-friday', 319], [SAT, 'wudase-saturday', 250], [SUN, 'wudase-sunday', 279]]
  // Units with no clip: cut-off first words (ረቡዕ 0, 70, 144), lines the reading skips (ሐሙስ 386–387, 436–438),
  // and ቀዳሚት ፯ (158–175, not recorded yet). ዓርብ is complete; እሁድ has no recording yet.
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k)
  const VOICED = [
    [WED, 'wed', [0, 70, 144]],
    [THU, 'thu', [386, 387, 436, 437, 438]],
    [FRI, 'fri', []],
    [SAT, 'sat', range(158, 175)],
  ]
  it.each(VOICED)('%#: every voiced unit has its clip on disk; the unvoiced list is exact', (B, sh, none) => {
    const missing = []
    for (const [i, u] of B.units.entries()) {
      if (!u.a) { missing.push(i); continue }
      expect(u.a).toBe(`reader/wudase-${sh}/${String(i).padStart(3, '0')}.mp3`)
      expect(existsSync(`${process.cwd()}/public/audio/fidel/${u.a}`)).toBe(true)
    }
    expect(missing).toEqual(none)
  })
  it('ቀዳሚት ፯ is one whole prayer without audio; every other ቀዳሚት prayer is voiced', () => {
    const starts = SAT.units.flatMap((u, i) => (u.s ? [i] : []))
    expect(starts[7]).toBe(158)
    expect(starts[8]).toBe(176)
    starts.forEach((a, k) => {
      const b = (starts[k + 1] ?? SAT.units.length) - 1
      const voiced = SAT.units.slice(a, b + 1).some((u) => u.a)
      expect(voiced).toBe(k !== 7)
    })
  })
  it('እሁድ stays text-only', () => {
    for (const u of SUN.units) expect(u.a).toBeUndefined()
  })
  it.each(DAYS)('%#: marks valid, ሰያፍ⇔ሳድስ, Ge\u2019ez only, paragraphs open red', (B, id, n) => {
    expect(B.id).toBe(id)
    expect(B.units.length).toBe(n)
    expect(B.title.startsWith('ውዳሴ ማርያም ዘ')).toBe(true)
    for (const u of B.units) {
      expect(MARK_TYPES).toContain(u.m)
      for (const w of u.w) expect(/^[\u1200-\u137F]+$/.test(w)).toBe(true)
      const last = [...u.w[u.w.length - 1]]
      expect(u.li).toBeLessThan(last.length)
      if (u.m === 'seyaf' || u.m === 'tenesh') expect(u.m).toBe(sadis(last[last.length - 1]) ? 'seyaf' : 'tenesh')
      if (u.s) expect(u.h).toContain(0)
    }
    expect(B.units.filter((u) => u.s).length).toBeGreaterThan(5)
  })
  it('ወመጠዉ ወከዓዉ keep ዉ (Yosief) in every day; Tuesday reads ተሰዓተ (no numeral guide left)', () => {
    const thu = THU.units.flatMap((u) => u.w)
    expect(thu).toContain('ወመጠዉ'); expect(thu).toContain('ወከዓዉ')
    expect(FRI.units.flatMap((u) => u.w)).toContain('ወቡሩክ')
    for (const B of [MON, TUE, WED, THU, FRI, SAT, SUN]) {
      expect(B.units[0].w[0]).toBe('ውዳሴሃ')
      for (const w of B.units.flatMap((u) => u.w)) {
        if (w === 'ወመጠዉ' || w === 'ወከዓዉ') continue
        expect(w.includes('ዉ')).toBe(false)
      }
    }
    for (const B of [MON, TUE, WED, THU, FRI, SAT, SUN]) { const all = B.units.flatMap((u) => u.w); expect(all).not.toContain('ወመጠው'); expect(all).not.toContain('ወከዓው') }
    expect(TUE.units[268]).toMatchObject({ w: ['ተሰዓተ'], a: 'reader/wudase-tue/268.mp3' })
    for (const u of TUE.units) for (const w of u.w) expect(/^[\u1200-\u137F]+$/.test(w)).toBe(true)
  })
})

describe('round 3: ረቡዕ and ሐሙስ corrections (Yosief)', () => {
  it('ረቡዕ joins, marks and spellings', () => {
    const U = WED.units
    expect(U[13]).toMatchObject({ w: ['ዳግሚት'], m: 'tetay', a: 'reader/wudase-wed/013.mp3' })
    expect(U[14]).toMatchObject({ w: ['ዲበ', 'ምድር'], m: 'tetay', a: 'reader/wudase-wed/014.mp3' })
    expect(U[15]).toMatchObject({ w: ['ኆኅተ', 'ምሥራቅ'], m: 'tetay', a: 'reader/wudase-wed/015.mp3' })
    expect(U[52]).toMatchObject({ w: ['ኲሎሙ'] })
    expect(U[53]).toMatchObject({ w: ['ነገሥተ', 'ምድር'], m: 'tetay' })
    expect(U[129]).toMatchObject({ w: ['ወኃይለ', 'ልዑል'], m: 'tetay' })
    expect(U[202]).toMatchObject({ w: ['እምኅፅነ', 'አቡሁ'] })
    expect(U[342]).toMatchObject({ w: ['ንስግድ'], m: 'seyaf' })
    expect(U[354]).toMatchObject({ w: ['ኆኅተ', 'ምሥራቅ'], m: 'tetay', a: 'reader/wudase-wed/354.mp3' })
    expect(U[412]).toMatchObject({ w: ['ወመፍቀሬ', 'ሰብእ'] })
    expect(U[413].w).toEqual(['አድኃነ'])
    for (const w of ['አሕዛብ', 'ነውር', 'ትጉሃን', 'እምሱራፌል', 'ኢየሩሳሌም']) {
      const hits = U.filter((u) => u.w.length === 1 && u.w[0] === w)
      expect(hits.length).toBeGreaterThan(0)
      for (const u of hits) expect([w, u.m]).toEqual([w, 'tetay'])
    }
    const all = U.flatMap((u) => u.w)
    expect(all).not.toContain('ኲሉሙ'); expect(all).not.toContain('አምሱራፌል')
  })
  it('a ሳድስ ending is never ወዳቂ except after ዝ; ይመጽእ ሰያፍ', () => {
    const sadis = (c) => { const o = c.codePointAt(0); return (o >= 0x1200 && o <= 0x1357 && (o - 0x1200) % 8 === 5) || 'ቍኍኵጕ'.includes(c) }
    for (const B of [BOOK, MON, TUE, WED, THU, FRI, SAT, SUN]) for (const u of B.units) {
      const last = [...u.w[u.w.length - 1]].pop()
      if (u.m === 'wedaqi' && sadis(last)) expect([u.w.join(' '), last]).toEqual([u.w.join(' '), 'ዝ'])
    }
    expect(MON.units[102]).toMatchObject({ w: ['ይመጽእ'], m: 'seyaf' })
  })
  it('አማን is ተጣይ on every day', () => {
    for (const B of [BOOK, MON, TUE, WED, THU, FRI, SAT, SUN]) for (const u of B.units) {
      if (u.w[u.w.length - 1] === 'አማን') expect(u.m).toBe('tetay')
    }
  })
  it('ሐሙስ marks and spellings', () => {
    const U = THU.units
    expect(U[58]).toMatchObject({ w: ['ብእሲት'], m: 'tetay' })
    expect(U[60]).toMatchObject({ w: ['እምዕፅ'], m: 'tetay' })
    expect(U[99]).toMatchObject({ w: ['እምቅድመ', 'ዓለም'], m: 'tetay' })
    expect(U[120]).toMatchObject({ w: ['ብዕለ', 'ጥበቡ'], m: 'tetay' })
    expect(U[251]).toMatchObject({ w: ['ነሥአ'], m: 'tenesh' })
    expect(U[256].w).toEqual(['ወለሐኰ'])
    expect(U[383].w).toEqual(['ምስለ', 'ኄር'])
    expect(U.flatMap((u) => u.w)).not.toContain('ሔር')
  })
})

describe('paginate', () => {
  const pages = paginate(BOOK.units)
  it('covers every unit once, in order', () => {
    expect(pages.flat()).toEqual(BOOK.units.map((_, i) => i))
  })
  it('respects the letter budget', () => {
    for (const p of pages) {
      const n = p.reduce((s, i) => s + unitLetterCount(BOOK.units[i]) + 1, 0)
      expect(p.length === 1 || n <= 96).toBe(true)
    }
  })
  it('finds the page of a unit', () => {
    expect(pageOfUnit(pages, pages[2][0])).toBe(2)
  })
})

describe('helpers', () => {
  it('Ge\u2019ez page numerals', () => {
    expect(geezNumeral(1)).toBe('፩')
    expect(geezNumeral(10)).toBe('፲')
    expect(geezNumeral(12)).toBe('፲፪')
    expect(geezNumeral(30)).toBe('፴')
    expect(geezNumeral(100)).toBe('፻')
    expect(geezNumeral(123)).toBe('፻፳፫')
  })
  it('glow walks letters across the clip', () => {
    const u = { w: ['በከመ', 'በሰማይ'] }
    expect(glowLetter(u, 0)).toBe(0)
    expect(glowLetter(u, 0.999)).toBe(6)
    expect(glowLetter(u, 1)).toBe(6)
  })
  it('skips unrecorded units', () => {
    const units = [{ a: 'x' }, {}, {}, { a: 'y' }]
    expect(nextRecorded(units, 0)).toBe(3)
    expect(nextRecorded(units, 3)).toBe(-1)
  })
  it('leads the next paragraph after ሰአሊ ለነ ቅድስት, and skips a refrain that ends the prayer', () => {
    expect(refrainCrossUnits(BOOK.units)).toEqual([])
    expect(refrainCrossUnits(MON.units)).toEqual([7, 19, 42, 58, 76, 98, 130, 163, 200])
    expect(refrainCrossUnits(TUE.units)).toEqual([7, 36, 67, 85, 115, 143, 171, 199, 219, 253, 280, 301, 324, 342, 375])
    expect(refrainCrossUnits(WED.units)).toEqual([7, 34, 70, 124, 144, 252, 347, 368])
    expect(refrainCrossUnits(THU.units)).toEqual([7, 38, 148, 248, 316, 391, 448])
    expect(refrainCrossUnits(FRI.units)).toEqual([7, 28, 80, 149, 173, 189])
    expect(refrainCrossUnits(SAT.units)).toEqual([7, 24, 52, 74, 97, 115, 158, 176, 200, 221])
    expect(refrainCrossUnits(SUN.units)).toEqual([7, 49, 102, 119, 136, 171, 200, 218, 235])
    expect(MON.units[7].w).toEqual(['ፈቀደ'])
    expect(TUE.units[7].w).toEqual(['አክሊለ', 'ምክሕነ'])
    expect(WED.units[7].w).toEqual(['ኲሉ'])
    expect(THU.units[7].w).toEqual(['ዕፀ'])
    expect(FRI.units[7].w).toEqual(['ቡርክት'])
    expect(SAT.units[7].w).toEqual(['ሰንበት'])
    expect(SUN.units[7].w).toEqual(['ተሰመይኪ'])
    // Closing refrain of each day: no paragraph follows, so no cross.
    for (const [B, end] of [[MON, 227], [TUE, 401], [WED, 419], [THU, 473], [FRI, 318], [SAT, 249], [SUN, 278]]) {
      expect(B.units[end].w).toEqual(['ቅድስት'])
      expect(refrainCrossUnits(B.units)).not.toContain(end)
      expect(end).toBe(B.units.length - 1)
    }
    for (const B of [MON, TUE, WED, THU, FRI, SAT, SUN]) {
      for (const i of refrainCrossUnits(B.units)) expect(B.units[i].s).toBe(1)
    }
    expect(refrainCrossUnits([{ w: ['ሰአሊ'] }, { w: ['ለነ'] }, { w: ['ኀበ'] }, { w: ['ሀ'], s: 1 }])).toEqual([])
    expect(refrainCrossUnits([{ w: ['ሰኣሊ'] }, { w: ['ለነ'] }, { w: ['ቅድስት'] }, { w: ['ሀ'], s: 1 }])).toEqual([3])
    expect(refrainCrossUnits([{ w: ['ሰአሊ'] }, { w: ['ለነ'] }, { w: ['ቅድስት'] }])).toEqual([])
  })
})

import { nextBookId } from './prayerBook'
describe('nextBookId', () => {
  const ids = ['tselot', 'mon', 'tue', 'sun']
  it('follows shelf order and ends after the last book', () => {
    expect(nextBookId(ids, 'mon')).toBe('tue')
    expect(nextBookId(ids, 'tselot')).toBe('mon')
    expect(nextBookId(ids, 'sun')).toBeNull()
    expect(nextBookId(ids, 'nope')).toBeNull()
  })
})

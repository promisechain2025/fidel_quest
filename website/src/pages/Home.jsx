import { useState } from 'react'
import { Sparkles, Users, Smartphone, PenLine } from 'lucide-react'
import { Card, CtaButton, Faq, LetterTile, Picture, Reveal, Section, StoreButtons, detectStore } from '../components.jsx'
import { Mixed } from '../ui.jsx'
import AppGallery from '../components/AppGallery.jsx'
import { nameToFidel } from '../fidel.js'
import { t } from '../i18n.js'
import Seo from '../Seo.jsx'
import { APP_PRICE, APP_STORE_URL, APP_URL, PLAY_STORE_URL, WEB_TRIAL_SESSIONS } from '../config.js'

const HERO_TILES = ['ሀ', 'ለ', 'መ', 'ሠ', 'ረ', 'ሰ', 'በ', 'ተ']

/* The viral teaser: type a name, see it in Ge'ez letters. */
function NameWidget() {
  const [name, setName] = useState('')
  // Until something is typed, an example shows what it does.
  const { geez, ok } = nameToFidel(name || 'Sara')
  return (
    <Card wash className="mx-auto max-w-xl text-center">
      <PenLine className="mx-auto h-7 w-7" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
      <h2 className="display-3 mt-2">{t('nwTitle', 'See your child’s name in Fidel')}</h2>
      <input
        value={name}
        onChange={(e) => setName(e.target.value.slice(0, 20))}
        placeholder={t('nwPlaceholder', 'Type a name - Sara, Daniel, Tsion…')}
        aria-label={t('nwLabel', 'Name to write in Fidel')}
        className="mt-4 w-full max-w-sm rounded-xl px-4 py-3 text-center text-[16px] font-bold"
        style={{ background: 'var(--paper)', border: '2px solid var(--field-line)', color: 'var(--ink)' }}
      />
      <div className="mt-4 flex min-h-[72px] items-center justify-center" aria-live="polite">
        {ok ? (
          <span className="flex flex-wrap items-center justify-center gap-2">
            {!name && <span className="mr-1 text-sm font-bold" style={{ color: 'var(--muted)' }}>{t('nwExample', 'Example: Sara')}</span>}
            <span className="sr-only" lang="am">{geez}</span>
            {[...geez].map((ch, i) => <LetterTile key={i} ch={ch} size={geez.length > 5 ? 44 : 60} />)}
          </span>
        ) : (
          <span className="text-sm font-bold" style={{ color: 'var(--muted)' }}>{t('nwEmpty', 'Their name will appear here, letter by letter.')}</span>
        )}
      </div>
      <p className="mt-3 text-xs" style={{ color: 'var(--muted)' }}>
        {t('nwNote', 'A friendly approximation - real spelling has rules. In the app, kids learn to write it themselves, stroke by stroke.')}
      </p>
      {name && ok && (
        <div className="mt-4">
          <CtaButton to="/pricing" tone="green">{t('nwCta', 'Let them write it for real')}</CtaButton>
        </div>
      )}
    </Card>
  )
}

export default function Home() {
  // On a phone the main button opens that phone's own store. On a computer
  // there is nothing to install, so it opens the pricing page and says so.
  const store = { ios: APP_STORE_URL, android: PLAY_STORE_URL }[detectStore()]
  return (
    <>
      <Seo title="eGeez - the fidel app for families" description="A joyful app that teaches children the fidel: all 231 letters, offline, with no ads and no subscriptions. One-time $12.99." path="/" />
      {/* hero: message left, the real app right */}
      <div className="mx-auto grid max-w-5xl items-center gap-10 px-5 pb-4 pt-8 sm:px-6 md:grid-cols-[1.15fr_0.85fr] md:pt-8 lg:gap-14">
        <div className="text-center md:text-left">
          <Reveal>
            <div className="mb-5 flex flex-wrap items-center justify-center gap-2 md:justify-start" aria-hidden="true">
              {HERO_TILES.map((ch, i) => <LetterTile key={i} className={i > 5 ? 'max-sm:!hidden' : ''} ch={ch} size={i % 3 === 1 ? 48 : 38} float delay={i * 0.06} />)}
            </div>
            <h1 className="display-1">
              {t('heroTitle', 'Their language. Their story.')}{' '}
              <span style={{ color: 'var(--accent-text)' }}>{t('heroTitle2', 'Learned at home.')}</span>
            </h1>
            <p className="lede mx-auto mt-4 max-w-xl md:mx-0" style={{ color: 'var(--muted)' }}>
              {t('heroLede2', 'The app that teaches children the fidel: all 231 letters, first words, stories, and games. One-time $12.99, and you can try it free first.')}
            </p>
            <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-center md:justify-start">
              {store
                ? <CtaButton href={store} tone="green">{t('buyCta', 'Get eGeez - $12.99')}</CtaButton>
                : <CtaButton to="/pricing" >{t('buyCta3', `See what ${APP_PRICE} includes`)}</CtaButton>}
              <CtaButton href={APP_URL} tone={store ? 'ghost' : 'green'} className={store ? '' : 'order-first'}>{t('tryFree', 'Try it free')}</CtaButton>
            </div>
            <StoreButtons className="mt-5" />
            <p className="mt-3 text-xs" style={{ color: 'var(--muted)' }}>{t('heroNote3', `Free: ${WEB_TRIAL_SESSIONS} full sessions in any browser, no account. Then $12.99 once on the App Store and Google Play, with every path and 1 kid profile. No ads, no subscriptions. Works offline. Ages 3-9.`)}</p>
          </Reveal>
        </div>
        <Reveal delay={0.15} className="relative mx-auto w-full max-w-[290px] md:max-w-[320px]">
          <Picture src="/art/anbessa-cheer.png" width={150} height={150} alt="" aria-hidden="true"
            className="absolute -left-20 -top-5 z-10 hidden w-[112px] md:block lg:w-[124px]" />
          {/* On a phone the top of the screen makes the point; the rest is scrolling. */}
          <div className="phone max-md:max-h-[400px] max-md:overflow-hidden">
            <Picture src="/shots/app-journey.png" fetchPriority="high" width={780} height={1688} alt={t('heroShotAlt', 'The eGeez home screen in Amharic: finished letter tiles in gold, and the next step marked Start')} loading="eager" />
          </div>
        </Reveal>
      </div>

      {/* honest trust band - facts, not testimonials */}
      <div className="mx-auto max-w-5xl px-5 pt-8 sm:px-6">
        <Reveal>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ['231', t('tb1', 'letters taught, all voiced')],
              ['100%', t('tb2', 'works offline - any phone')],
              ['0', t('tb3b', 'ads, and no chat')],
              ['1x', t('tb4', 'pay once - never twice')],
            ].map(([big, small], i) => (
              <div key={i} className="rounded-2xl px-4 py-5 text-center" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}>
                <div className="text-3xl font-black" style={{ color: 'var(--accent-text)' }}>{big}</div>
                <div className="mt-1 text-xs font-bold leading-snug" style={{ color: 'var(--muted)' }}>{small}</div>
              </div>
            ))}
          </div>
        </Reveal>
      </div>

      {/* Real screens straight after the promise. */}
      <Section mark="ዐ" eyebrow={t('seeE', 'A look inside')} title={t('seeT', 'This is what your child sees')}>
        <AppGallery pack="am" keys={['learn', 'trace', 'quiz', 'words']} />
      </Section>

      <div className="mx-auto max-w-5xl px-5 py-4 sm:px-6">
        <Reveal><NameWidget /></Reveal>
      </div>

      {/* the two languages */}
      <Section eyebrow={t('langsEyebrow', 'Two languages, one script')} title={t('langsTitle', 'Start with the fidel your family speaks')} mark="ፊ">
        {/* The whole product rests on a word many visitors do not know - and
            on a brand name that is a pun on it. Say both, once, plainly. */}
        <Reveal>
          <p className="mb-6 max-w-3xl text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
            {t('fidelWhat', 'Amharic and Tigrinya are both written in the fidel - the Ge’ez script (say it "GUH-ez"). It is a syllabary, not an alphabet: each of the 33 Amharic letter families has seven forms, one per vowel, which is how 33 letters become 231. That script is where eGeez gets its name.')}
          </p>
        </Reveal>
        <div className="grid gap-5 md:grid-cols-2">
          <Reveal>
            <Card wash className="h-full">
              <div className="flex items-center gap-3">
                <LetterTile ch="አ" size={46} />
                <div>
                  <h3 className="display-3">{t('amCard', 'Amharic')} · <span className="geez" lang="am">አማርኛ</span></h3>
                  <p className="text-xs font-black" style={{ color: 'var(--go-ink)' }}>{t('amStatus', 'Available now')}</p>
                </div>
              </div>
              <p className="mt-3 leading-relaxed" style={{ color: 'var(--muted)' }}>
                {t('amBlurb', 'A complete journey: all 231 letters, first words, read-along stories, tracing, chants, arcade games, and a daily practice loop - taught by Anbessa the lion cub and friends. One-time $12.99, everything included.')}
              </p>
            </Card>
          </Reveal>
          <Reveal delay={0.08}>
            <Card className="h-full">
              <div className="flex items-center gap-3">
                <LetterTile ch="ት" size={46} />
                <div>
                  <h3 className="display-3">{t('tiCard', 'Tigrinya')} · <span className="geez" lang="ti">ትግርኛ</span></h3>
                  <p className="text-xs font-black" style={{ color: 'var(--accent-text)' }}>{t('tiStatus', 'Foundations now · full course coming')}</p>
                </div>
              </div>
              <p className="mt-3 leading-relaxed" style={{ color: 'var(--muted)' }}>
                {t('tiBlurb', 'Tigrinya is written in the Ge’ez script - the letter foundations are ready for kids today. The full Tigrinya course (names, words, stories, audio) is in the works.')}
              </p>
            </Card>
          </Reveal>
        </div>
      </Section>

      {/* How it works, and what happens on easygeez.com/app before a family buys. */}
      <Section eyebrow={t('howEyebrow', 'How it works')} title={t('howTitle', 'A school day that fits in a family day')} mark="ቤ">
        <Card>
          <ul className="grid gap-5 md:grid-cols-3 md:gap-7">
            {[
              [Sparkles, t('how1t', 'Kids play the journey'), t('how1b2', 'One winding path of lessons, games, and stories. Ten joyful minutes a day.')],
              [Users, t('how2t', 'Grown-ups see progress'), t('how2b2', 'What was learned, what needs review, and a ready-made plan for the week.')],
              [Smartphone, t('phoneT', 'Buy it once, on a phone'), t('phoneB2', 'One-time $12.99 on the App Store or Google Play. It works offline, with no ads.')],
            ].map(([Icon, title, body]) => (
              <li key={title} className="flex gap-3 md:block">
                <Icon className="mt-0.5 h-7 w-7 shrink-0" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                <div>
                  <h3 className="text-lg font-black md:mt-2">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card wash className="mt-4 md:flex md:items-center md:gap-8">
          <div className="md:flex-1">
            <h3 className="display-3">{t('trialT', 'Try it free on the web')}</h3>
            <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
              {t('trialB', `Your child gets ${WEB_TRIAL_SESSIONS} full sessions of the real journey in any browser - no account, no card. After that, a grown-up can get the app on a phone. If your teacher gave your class a code, a grown-up can type it there to open the full web app.`)}
            </p>
          </div>
          <CtaButton href={APP_URL} tone="green" className="mt-4 w-full shrink-0 sm:w-auto md:mt-0">{t('tryFree', 'Try it free')}</CtaButton>
        </Card>
      </Section>

      {/* Prayer book: ጸሎት ዘዘወትር and ውዳሴ ማርያም with reading marks. */}
      <Section mark="ጸ" eyebrow={t('prayE', 'ጸሎት · ውዳሴ ማርያም')} title={t('prayT', 'Read the prayers of the Church')}>
        <div className="grid items-center gap-6 md:grid-cols-[1fr_1fr]">
          <Card wash>
            <p className="geez text-center text-3xl font-black leading-snug" lang="gez">ጸሎት ዘዘወትር<br />ውዳሴ ማርያም</p>
            <p className="mt-3 text-center text-sm" style={{ color: 'var(--muted)' }}><Mixed lang="gez">{t('prayDays', 'ዘሰኑይ · ዘሠሉስ · ዘረቡዕ · ዘሐሙስ · ዘዓርብ · ዘቀዳሚት · ዘእሁድ')}</Mixed></p>
          </Card>
          <div className="space-y-3 text-left">
            {[
              t('prayB1', 'The daily prayer and the Praises of Mary for each day of the week, in Ge’ez, page by page.'),
              t('prayB2', 'Traditional reading marks (ተነሽ, ተጣይ, ሰያፍ, ወዳቂ, ተናባቢ) shown above the words, so a child learns how the words are said in church, not just the letters. Tigrinya names (ተለዓሊ, ተዋሓጢ) when learning in Tigrinya.'),
              t('prayB3', 'Read aloud in a church teacher’s own recorded voice, word by word (recordings are still being added).'),
            ].map((x, i) => <p key={i} className="flex gap-2 text-sm leading-relaxed"><span aria-hidden="true" style={{ color: 'var(--accent-text)' }}>✚</span><span><Mixed>{x}</Mixed></span></p>)}
            <div className="pt-2"><CtaButton to="/teachers" tone="ghost">{t('prayTeach', 'Teaching a church class? See the teachers page')}</CtaButton></div>
          </div>
        </div>
      </Section>

      {/* The objections that actually stop a parent. Every answer here is
          checkable against the app: the pace numbers come from the plan
          settings (1/2/4 letter families a week), the price from
          the store listings (paid upfront; extra kids profiles are the only
          in-app purchases). */}
      <Section eyebrow={t('faqE', 'Before you start')} title={t('faqT', 'The questions parents actually ask')} mark="ጥ">
        <div>
          <Faq items={[
            [t('hqQ1', 'I cannot read the fidel myself. Can I still do this with my child?'),
             t('hqA1', 'Yes - that is who it is built for. All 231 letters are real recordings, and any word can be tapped to hear it, so the app does the teaching out loud and your child never needs you to sound anything out. The grown-ups corner then tells you in plain English what was learned, what is fading, and what to do next. Plenty of parents pick up the letters alongside their child.')],
            [t('hqQ2', 'How long does it take to learn all of it?'),
             t('hqA2', 'You choose the pace in the app: one letter family a week is a gentle school year, two a week gets through all 33 Amharic families in about four months, and four a week in about two. Ten minutes a day is the whole ask - the daily warm-up reviews exactly what is starting to fade, so nothing needs cramming.')],
            [t('hqQ3', 'What does it cost?'),
             t('hqA3b', 'eGeez is a one-time $12.99 purchase on the App Store and Google Play: every learning path, the Bible books and 1 kid profile. If more children share the device, a grown-up can add a 2nd child for $4.99 and each child after for $2.49, up to 6 - one-time in-app purchases behind a parental gate. There are no ads and no subscriptions, and nothing inside the app ever asks your child to buy anything.')],
            [t('hqQ4', 'Does my child need to speak Amharic or Tigrinya already?'),
             t('hqA4', 'No. It starts at the sound of a single letter and builds up - first letters, then first words with pictures, then short stories read along with the voice. Children who speak only English at home start at exactly the same place as children who hear Amharic every day.')],
            [t('hqQ5', 'Is it safe to hand my child the phone with this open?'),
             t('hqA5b', 'There are no ads, no chat, and no account to create. Progress lives in the phone itself. It is shared only if a grown-up joins a teacher’s class or connects the app to a parent account: then the teacher sees the nickname you type, practice counts and homework results. Everything that leaves the app (sharing, links, settings) sits behind a hold-and-answer gate a young child cannot pass. And it works fully offline, so it is the same app on a plane as it is at home.')],
          ]} />
        </div>
      </Section>

      <div className="mx-auto max-w-5xl px-5 pb-6 sm:px-6">
        <Reveal>
          <Card wash className="relative overflow-hidden text-center">
            <Picture src="/art/kokeb.png" loading="lazy" decoding="async" width={90} height={90} alt="" aria-hidden="true" className="absolute right-6 top-6 hidden w-20 md:block" />
            <h2 className="display-2">{t('readyT', 'The whole journey is in the app')}</h2>
            <p className="mx-auto mt-2 max-w-xl" style={{ color: 'var(--muted)' }}>
              {t('readyB2', 'One-time $12.99. Works offline, with no ads.')}
            </p>
            <StoreButtons className="mt-5" center />
          </Card>
        </Reveal>
      </div>
    </>
  )
}

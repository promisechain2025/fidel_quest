/* The /pricing page for the free-download store model. */
import { Check, Ban } from 'lucide-react'
import { Card, Faq, Section, StoreButtons } from '../components.jsx'
import { NEW_PRICES, APP_URL, SECOND_PROFILE_PRICE, EXTRA_PROFILE_PRICE, APP_STORE_URL, PLAY_STORE_URL } from '../config.js'
import Seo from '../Seo.jsx'
import { t } from '../i18n.js'

const TIERS = [
  { name: 'eGeez Core', price: NEW_PRICES.core, note: 'one time', items: ['The full course: all 231 fidel, words, stories, tracing, chants and games', 'Grown-ups corner and progress reports', 'Works offline, no ads'] },
  { name: 'Prayer Books', price: NEW_PRICES.prayer, note: 'one time', items: ['The full prayer books for every day', 'Traditional reading marks', 'Read aloud in a church teacher’s voice'] },
  { name: 'Core + Prayer bundle', price: NEW_PRICES.bundle, note: 'one time - save $2.99', items: ['Everything in Core', 'The full Prayer Books'], best: true },
]

const offer = (url, price, name) => ({
  '@type': 'Offer',
  ...(name ? { name } : {}),
  price,
  priceCurrency: 'USD',
  url,
  availability: 'https://schema.org/InStock',
})

const PRICING_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication',
      name: 'eGeez',
      image: 'https://easygeez.com/og.png',
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'iOS, Android',
      description: 'Free to download, with the first unit included. The full course is $12.99, Prayer Books $9.99, or both for $19.99. Extra child profiles are optional one-time in-app purchases. No ads, no subscriptions.',
      offers: [
        offer(APP_STORE_URL, '0', 'Free download'),
        offer(PLAY_STORE_URL, '0', 'Free download'),
        offer(APP_STORE_URL, '12.99', 'Full course'),
        offer(APP_STORE_URL, '9.99', 'Prayer Books'),
        offer(APP_STORE_URL, '19.99', 'Core + Prayer bundle'),
        {
          '@type': 'AggregateOffer',
          name: 'Extra child profiles (in-app purchases, one per child)',
          lowPrice: '2.49',
          highPrice: '4.99',
          priceCurrency: 'USD',
          offerCount: 5,
          offers: [
            offer(APP_STORE_URL, '4.99', '2nd child profile'),
            offer(APP_STORE_URL, '2.49', '3rd, 4th, 5th or 6th child profile (each)'),
          ],
        },
      ],
    },
  ],
}

export default function PricingFree() {
  return (
    <>
      <Seo title="Pricing - eGeez" description="Free to download, first unit included. Full course $12.99, Prayer Books $9.99, extra child profiles optional. No ads, no subscriptions." path="/pricing" jsonLd={PRICING_LD} />
      <div className="mx-auto max-w-3xl px-6 pt-14 text-center">
        <h1 className="display-1">{t('pfTitle', 'Free to download. Pay once for what you use.')}</h1>
        <p className="lede mt-4" style={{ color: 'var(--muted)' }}>{t('pfLede', 'Download eGeez free on the App Store and Google Play. The first unit is included. Unlock the full course, the Prayer Books, or both - one-time purchases, no subscriptions, no ads.')}</p>
        <StoreButtons className="mt-6" center />
      </div>
      <Section>
        <Card wash className="mb-6 text-center">
          <p className="text-xs font-black uppercase tracking-[0.2em]" style={{ color: 'var(--accent-text)' }}>{t('pfFreeE', 'Included free')}</p>
          <p className="mt-1 text-2xl font-black">{t('pfFreeUnit', 'The first unit, plus the daily prayer')}</p>
          <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>{t('pfFreeB', 'Start with the first unit of the course. The daily prayer, and the Praises of Mary for the day of the week, stay free.')}</p>
        </Card>
        <div className="grid gap-4 md:grid-cols-3">
          {TIERS.map((x) => (
            <Card key={x.name} className={x.best ? 'ring-2' : ''}>
              <h2 className="text-lg font-black">{x.name}</h2>
              <p className="mt-1 text-3xl font-black" style={{ color: 'var(--accent-text)' }}>{x.price}</p>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>{x.note}</p>
              <ul className="mt-3 space-y-1.5 text-sm">{x.items.map((i) => <li key={i} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--go)' }} aria-hidden="true" />{i}</li>)}</ul>
            </Card>
          ))}
        </div>
        <Card className="mt-6">
          <h2 className="text-lg font-black">{t('prKidsT', 'More children')}</h2>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
            {t('prKidsB2', 'Optional one-time in-app purchases, one per extra child. Each child gets their own journey, streak and closet on the device.')}
          </p>
          <ul className="mt-4 text-sm font-bold">
            <li className="flex justify-between py-2"><span>{t('prKid1', '1st child')}</span><span style={{ color: 'var(--go-ink)' }}>{t('prKidIncl', 'included')}</span></li>
            <li className="flex justify-between border-t py-2" style={{ borderColor: 'var(--line)' }}><span>{t('prKidRow0', '2nd child')}</span><span>{SECOND_PROFILE_PRICE}</span></li>
            <li className="flex justify-between border-t py-2" style={{ borderColor: 'var(--line)' }}><span>{t('prKidRow1', '3rd to 6th child')}</span><span>{EXTRA_PROFILE_PRICE} each</span></li>
          </ul>
        </Card>
        <ul className="mt-6 grid grid-cols-2 gap-2 text-sm font-bold sm:grid-cols-4">
          {['No ads', 'No subscriptions', 'No account needed', 'Nothing sold on this website'].map((s) => (
            <li key={s} className="flex items-center gap-2">
              {s.startsWith('No ') ? <Ban className="h-4 w-4 shrink-0" style={{ color: 'var(--muted)' }} aria-hidden="true" /> : <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--go-ink)' }} aria-hidden="true" />}
              <span>{s}</span>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-center text-sm" style={{ color: 'var(--muted)' }}>{t('pfWeb', 'On a computer? Try it free at')} <a className="font-bold underline" href={APP_URL}>easygeez.com/app</a>.</p>
      </Section>
      <Section eyebrow={t('prFaqE', 'Questions')} title={t('prFaqT', 'Fair questions, straight answers')} mark="ጥ">
        <Faq items={[
          [t('prQ1b', 'Is there anything to buy inside the app?'), t('prA1z', `The download is free and the first unit is included. The full course is ${NEW_PRICES.core}, Prayer Books are ${NEW_PRICES.prayer}, or both for ${NEW_PRICES.bundle}. Extra child profiles are ${SECOND_PROFILE_PRICE} for a 2nd child and ${EXTRA_PROFILE_PRICE} for each child after, up to 6. All of these are optional one-time purchases. No ads, no subscriptions.`)],
          [t('prQ2', 'How many children can use it?'), t('prA2y', 'Up to 6 kids profiles on one device, each with their own journey, streak and closet. The first is included; each extra child is a one-time in-app purchase.')],
          [t('prQ3', 'Does it work offline?'), t('prA3x', 'Yes. Once it is downloaded, learning does not need a connection and there is no account to create.')],
          [t('prQ4', 'Do I pay again on a new phone?'), t('prA4z', 'Not on the same store account. Download the free app again, then use Restore purchases to bring back the full course, Prayer Books and extra child profiles. Each store keeps its own purchases.')],
          [t('prQ5', 'Refunds?'), t('prA5x', 'Purchases are made through Apple or Google, so refunds follow their policy - request one from your App Store or Google Play account. If something is not working, write to us from the Help page and we will help.')],
        ]} />
      </Section>
    </>
  )
}

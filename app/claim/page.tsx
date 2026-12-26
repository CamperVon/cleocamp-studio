import type { Metadata } from 'next'
import { Claim } from './claim'

export const metadata: Metadata = { title: "Connect your Muse to Studio Mouse", robots: { index: false, follow: false }, referrer: 'no-referrer' }

/** A one-time key hand-over (lib/core/claim.ts), written for someone doing it alone on a phone. */
export default function ClaimPage() {
  return (
    <main className="mx-auto w-full max-w-md px-5 py-10">
      <h1 className="font-serif text-2xl italic text-accent">Connect your Muse to Studio Mouse</h1>
      <Claim />
    </main>
  )
}

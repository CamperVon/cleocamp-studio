'use client'
import { useEffect, useState } from 'react'
import { checkClaim, takeKey } from './actions'

/** What Cleo pastes into her Muse chat. No secret in it. */
const ASK_MUSE = `Please create a custom connector called Studio Mouse. It is a remote MCP server.
Transport: Streamable HTTP
URL: https://admin.cleocamp.com/api/mcp
Sign-in: an API key sent as the header "Authorization: Bearer <key>" (not OAuth)
Ask me for the key with your secure credentials prompt, never in this chat. I will paste only the key, which starts with smk_, so add the word Bearer and a space in front of it yourself.
Once it is saved, list the Studio Mouse tools and look up one product to check that it works, then tell me it's connected. Always show me the exact change and wait for my yes before you change anything or send anything.`

const button = 'w-full rounded-xl bg-ink px-4 py-3.5 text-base font-medium text-bg disabled:opacity-60'

function Copy({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState<string | null>(null)
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setSaid('Copied ✓') } catch { setSaid('Press and hold the text above, then tap Copy') }
  }
  return <button type="button" onClick={copy} className={button}>{said ?? label}</button>
}

export function Claim() {
  const [code, setCode] = useState('')
  const [state, setState] = useState<'checking' | 'ready' | 'claimed' | 'gone' | 'offline'>('checking')
  const [until, setUntil] = useState<string | null>(null)
  const [key, setKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const c = window.location.hash.slice(1)
    checkClaim(c).then((r) => { setCode(c); setState(r.state); setUntil(r.until) }).catch(() => setState('offline'))
  }, [])

  const take = async () => {
    setBusy(true); setFailed(false)
    try {
      const r = await takeKey(code)
      if ('key' in r) setKey(r.key)
      else setState(r.state)
    } catch { setFailed(true) } finally { setBusy(false) }
  }

  if (state === 'checking') return <p className="mt-6 text-base text-muted">One moment…</p>
  if (state === 'offline') return <p className="mt-6 text-base">This didn&rsquo;t load. Check your signal and open the link again.</p>
  if (state !== 'ready') {
    return (
      <p className="mt-6 text-base">
        {state === 'claimed' ? 'This link has already been used. It works only once.' : 'This link has expired or isn’t complete.'} Ask Brandon to send you a new one.
      </p>
    )
  }
  return (
    <ol className="mt-6 space-y-8 text-base">
      <li className="space-y-3">
        <h2 className="font-medium">1. Send this to your Muse</h2>
        <p className="text-sm text-muted">Tap the button, open a chat in the Muse app, paste, and send.</p>
        <pre className="max-h-40 select-all overflow-y-auto whitespace-pre-wrap rounded-xl bg-sunk p-3 font-sans text-xs">{ASK_MUSE}</pre>
        <Copy text={ASK_MUSE} label="Copy the message" />
      </li>
      <li className="space-y-3">
        <h2 className="font-medium">2. When Muse asks for the key, get it here</h2>
        <p className="text-sm text-muted">Muse will open a secure box for it. Come back to this page then. The key shows once, so wait until the box is open.</p>
        {key ? (
          <>
            <p className="select-all break-all rounded-xl bg-sunk p-3 font-mono text-xs">{key}</p>
            <Copy text={key} label="Copy the key" />
            <p className="text-sm">Paste it into Muse&rsquo;s secure box and save. <b>Never paste it into the chat</b>, a text or an email. Keep this page open until Muse says it&rsquo;s connected.</p>
          </>
        ) : (
          <>
            <button type="button" onClick={take} disabled={busy} className={button}>{busy ? 'Getting it…' : 'Muse is asking: show my key'}</button>
            {failed ? <p role="alert" className="text-sm text-urgent">That didn&rsquo;t go through. Tap it again. If it says the link was used, ask Brandon for a new one.</p> : null}
            {until ? <p className="text-sm text-muted">Good until {until}.</p> : null}
          </>
        )}
      </li>
      <li className="space-y-3">
        <h2 className="font-medium">3. Check that it worked</h2>
        <p className="text-sm text-muted">Muse should tell you it&rsquo;s connected. Then try asking: &ldquo;What&rsquo;s in stock in Studio Mouse?&rdquo;</p>
      </li>
    </ol>
  )
}

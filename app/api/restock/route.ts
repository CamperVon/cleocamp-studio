import { NextResponse, type NextRequest } from 'next/server'
import { RESTOCK_ORIGINS, signUp } from '@/lib/restock'

/**
 * The "Notify me when it's back" form on cleocamp.com product pages.
 * Public by design (proxy.ts): it only stores an email against a real,
 * active Shopify size, and sends nothing. See lib/restock.ts.
 */

function cors(origin: string | null): Record<string, string> {
  if (!origin || !RESTOCK_ORIGINS.includes(origin)) return {}
  return { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' }
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: cors(req.headers.get('origin')) })
}

export async function POST(req: NextRequest) {
  const headers = cors(req.headers.get('origin'))
  let body: Record<string, unknown> = {}
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ ok: false, error: 'Please try again.' }, { status: 400, headers })
  }
  // A field people never see; a bot that fills every field gets a quiet "ok".
  if (typeof body.website === 'string' && body.website.trim()) return NextResponse.json({ ok: true }, { headers })
  try {
    const r = await signUp({ email: body.email, variantId: body.variantId })
    return r.ok ? NextResponse.json({ ok: true }, { headers }) : NextResponse.json({ ok: false, error: r.error }, { status: r.status, headers })
  } catch (e) {
    console.error('restock signup failed', e)
    return NextResponse.json({ ok: false, error: 'Sorry, that did not go through. Please try again later.' }, { status: 500, headers })
  }
}

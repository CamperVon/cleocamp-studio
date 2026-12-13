import { db } from '@/lib/db'
import { handleV1 } from '@/lib/core/http'
import { shopifyLiveStock } from '@/lib/mcp/live-stock'

// The REST surface for outside clients (lib/core/http.ts). Outside the app's
// session check in proxy.ts: it takes a client key instead, checked here.
// 300: asking a question on a research task has Mouse answer it in the same request.
export const maxDuration = 300

const handle = (req: Request) => handleV1(req, { db, liveStock: shopifyLiveStock })
export const GET = handle
export const POST = handle
export const PUT = handle
export const PATCH = handle
export const DELETE = handle

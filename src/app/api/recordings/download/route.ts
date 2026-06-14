import { NextRequest, NextResponse } from 'next/server'
import { MINI_SERVICE_URL, INTERNAL_TOKEN } from '@/lib/config'

export async function GET(request: NextRequest) {
  try {
    const file = request.nextUrl.searchParams.get('file')
    if (!file) {
      return NextResponse.json({ error: 'Missing file parameter' }, { status: 400 })
    }

    const res = await fetch(
      `${MINI_SERVICE_URL}/api/recordings/download?file=${encodeURIComponent(file)}`,
      {
        headers: {
          'X-Internal-Token': INTERNAL_TOKEN,
        },
      }
    )

    if (!res.ok) {
      return NextResponse.json({ error: 'Recording not found' }, { status: 404 })
    }

    const headers = new Headers()
    const contentType = res.headers.get('Content-Type')
    const contentDisposition = res.headers.get('Content-Disposition')

    if (contentType) headers.set('Content-Type', contentType)
    if (contentDisposition) headers.set('Content-Disposition', contentDisposition)

    return new Response(res.body, { headers })
  } catch {
    return NextResponse.json({ error: 'Failed to download recording' }, { status: 502 })
  }
}

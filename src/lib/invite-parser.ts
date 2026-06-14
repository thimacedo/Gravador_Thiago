type ParsedInvite = {
  title: string
  rawDate: string
  startTime: string | null
  endTime: string | null
  timezone: string | null
  meetLink: string | null
}

export function parseGoogleInvite(text: string): ParsedInvite {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const firstLine = lines[0] ?? ''

  const timezone = extractTimezone(text)
  const meetLink = extractMeetLink(text)

  const dateRangeMatch = firstLine.match(
    /,\s*(\d{1,2}\s+de\s+\w+(?:\s+de\s+\d{4})?)\s+·\s+(\d{1,2}:\d{2}\s*[ap]m)\s+[–\-]\s+(\d{1,2}:\d{2}\s*[ap]m)/i
  )

  if (!dateRangeMatch) {
    return {
      title: lines[0] ?? '',
      rawDate: lines[1] ?? '',
      startTime: null,
      endTime: null,
      timezone,
      meetLink,
    }
  }

  const title = firstLine
    .slice(0, dateRangeMatch.index)
    .replace(/[-\s]+$/u, '')
    .trim()

  const rawDate = firstLine.slice(dateRangeMatch.index)
  const datePart = dateRangeMatch[1]
  const startPart = `${datePart} ${dateRangeMatch[2]}`
  const endPart = `${datePart} ${dateRangeMatch[3]}`

  return {
    title,
    rawDate,
    startTime: normalizeToIso(startPart) ?? null,
    endTime: normalizeToIso(endPart) ?? null,
    timezone,
    meetLink,
  }
}

function extractMeetLink(text: string): string | null {
  const m = text.match(/https?:\/\/meet\.google\.com\/[^\s)"]+/i)
  return m ? m[0] : null
}

function extractTimezone(text: string): string | null {
  const m = text.match(/Fuso hor[áa]rio:\s*([^\n]+)/i)
  return m ? m[1].trim() : null
}

function normalizeToIso(value: string): string | null {
  const samples = [value, value.replace(/\s+de\s+/g, ' ')]
  for (const sample of samples) {
    const d = new Date(sample)
    if (!Number.isNaN(d.getTime())) return d.toISOString()
  }
  const compact = value.replace(/\s+/g, ' ')
  const d = new Date(compact)
  if (!Number.isNaN(d.getTime())) return d.toISOString()
  return null
}

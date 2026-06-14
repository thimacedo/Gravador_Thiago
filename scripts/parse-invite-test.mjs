function parseGoogleInvite(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const firstLine = lines[0] ?? ''

  const dateRangeMatch = firstLine.match(
    /,\s*(\d{1,2}\s+de\s+\w+(?:\s+de\s+\d{4})?)\s+·\s+(\d{1,2}:\d{2}\s*[ap]m)\s+[–\-]\s+(\d{1,2}:\d{2}\s*[ap]m)/i
  )
  const timezone = extractTimezone(text)
  const meetLink = extractMeetLink(text)

  if (!dateRangeMatch) {
    return {
      title: firstLine || (lines[0] ?? ''),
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

  function extractMeetLink(text) {
    const m = text.match(/https?:\/\/meet\.google\.com\/[^\s)"]+/i)
    return m ? m[0] : null
  }
  function extractTimezone(text) {
    const m = text.match(/Fuso hor[áa]rio:\s*([^\n]+)/i)
    return m ? m[1].trim() : null
  }
  function normalizeToIso(value) {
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
}

const inviteText = `Discurso Jurídico – narrativa, emoção, interação e enunciação - Aula 02Sábado, 13 de junho · 8:00am – 12:00pm
Fuso horário: America/Recife
Como participar do Google Meet
Link da videochamada: https://meet.google.com/din-mdup-pkr
`

const result = parseGoogleInvite(inviteText)
console.log(JSON.stringify(result, null, 2))

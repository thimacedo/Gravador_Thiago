import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { INTERNAL_TOKEN } from '@/lib/config'

const VALID_STATUSES = [
  'scheduled',
  'connecting',
  'recording',
  'processing',
  'completed',
  'failed',
  'cancelled',
]

// POST /api/jobs/sync — called only by mini-service to update job status
export async function POST(request: NextRequest) {
  // Auth: verify internal token
  const token = request.headers.get('X-Internal-Token')
  if (token !== INTERNAL_TOKEN) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()

    const {
      id,
      status,
      recordingPath,
      downloadUrl,
      duration,
      fileSize,
      errorMessage,
      startedAt,
      completedAt,
    } = body

    if (!id || typeof id !== 'string') {
      return NextResponse.json({ error: 'Job ID is required' }, { status: 400 })
    }

    if (!status || typeof status !== 'string') {
      return NextResponse.json({ error: 'Status is required' }, { status: 400 })
    }

    if (!VALID_STATUSES.includes(status)) {
      return NextResponse.json(
        { error: `Invalid status '${status}'. Must be one of: ${VALID_STATUSES.join(', ')}` },
        { status: 400 }
      )
    }

    const existingJob = await db.recordingJob.findUnique({ where: { id } })
    if (!existingJob) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 })
    }

    const updateData: Record<string, unknown> = { status }

    if (recordingPath !== undefined) updateData.recordingPath = recordingPath
    if (downloadUrl !== undefined) updateData.downloadUrl = downloadUrl
    if (duration !== undefined) updateData.duration = duration
    if (fileSize !== undefined) updateData.fileSize = fileSize
    if (errorMessage !== undefined) updateData.errorMessage = errorMessage
    if (startedAt !== undefined) {
      updateData.startedAt = startedAt ? new Date(startedAt) : null
    }
    if (completedAt !== undefined) {
      updateData.completedAt = completedAt ? new Date(completedAt) : null
    }

    const updatedJob = await db.recordingJob.update({
      where: { id },
      data: updateData,
    })

    const { password, ...safeJob } = updatedJob
    return NextResponse.json(safeJob)
  } catch (error) {
    console.error('[API] Error syncing job:', error)
    return NextResponse.json({ error: 'Failed to sync job' }, { status: 500 })
  }
}

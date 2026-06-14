import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { MINI_SERVICE_URL, INTERNAL_TOKEN } from '@/lib/config'

const TERMINAL_STATUSES = ['completed', 'failed', 'cancelled']

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params

    const job = await db.recordingJob.findUnique({ where: { id } })

    if (!job) {
      return NextResponse.json(
        { error: 'Job not found' },
        { status: 404 }
      )
    }

    if (TERMINAL_STATUSES.includes(job.status)) {
      // For terminal jobs: remove recording file then delete the record
      if (job.downloadUrl) {
        const fileParam = new URL(job.downloadUrl, 'http://localhost').searchParams.get('file')
        if (fileParam) {
          fetch(`${MINI_SERVICE_URL}/api/recordings/${encodeURIComponent(fileParam)}`, {
            method: 'DELETE',
            headers: { 'X-Internal-Token': INTERNAL_TOKEN },
          }).catch((err) => {
            console.error('[API] Failed to delete recording file:', err)
          })
        }
      }

      await db.recordingJob.delete({ where: { id } })
      return NextResponse.json({ deleted: true })
    }

    // For non-terminal jobs (scheduled / connecting): cancel
    fetch(`${MINI_SERVICE_URL}/api/jobs/${id}/cancel`, {
      method: 'POST',
      headers: { 'X-Internal-Token': INTERNAL_TOKEN },
    }).catch((err) => {
      console.error('[API] Failed to forward cancel to mini-service:', err)
    })

    const updatedJob = await db.recordingJob.update({
      where: { id },
      data: {
        status: 'cancelled',
        completedAt: new Date(),
      },
    })

    const { password: _, ...safeJob } = updatedJob
    return NextResponse.json(safeJob)
  } catch (error) {
    console.error('[API] Error deleting job:', error)
    return NextResponse.json(
      { error: 'Failed to delete job' },
      { status: 500 }
    )
  }
}

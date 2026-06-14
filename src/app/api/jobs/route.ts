import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { encryptPassword } from '@/lib/crypto'
import { MINI_SERVICE_URL, INTERNAL_TOKEN } from '@/lib/config'

export async function GET() {
  try {
    const jobs = await db.recordingJob.findMany({
      orderBy: { createdAt: 'desc' },
      where: {
        status: {
          in: ['scheduled', 'connecting', 'recording', 'processing'],
        },
      },
    })

    // Remove passwords and sensitive fields
    // Auto-resume: try to recover active jobs that may have been interrupted
    const resumeJobs = await Promise.all(
      jobs.map(async (job) => {
        if (!job.downloadUrl) return job

        try {
          const res = await fetch(job.downloadUrl, {
            method: 'HEAD',
            headers: { 'X-Internal-Token': INTERNAL_TOKEN },
            signal: AbortSignal.timeout(3_000),
          })
          if (!res.ok) return job

          const size = Number(res.headers.get('X-Recording-Size') || '0') || undefined
          const duration = Number(res.headers.get('X-Recording-Duration') || '0') || undefined

          return {
            ...job,
            fileSize: job.fileSize ?? size,
            duration: job.duration ?? duration,
          }
        } catch {
          return job
        }
      })
    )

    const safeJobs = resumeJobs.map(({ password, ...job }) => job)

    return NextResponse.json(safeJobs)
  } catch (error) {
    console.error('[API] Error fetching jobs:', error)
    return NextResponse.json(
      { error: 'Failed to fetch jobs' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { title, meetLink, gmail, password, scheduledAt } = body

    // Validate required fields
    if (!title || !meetLink || !gmail || !password || !scheduledAt) {
      return NextResponse.json(
        { error: 'Missing required fields: title, meetLink, gmail, password, scheduledAt' },
        { status: 400 }
      )
    }

    // Validate meetLink format
    if (!meetLink.includes('meet.google.com/')) {
      return NextResponse.json(
        { error: 'meetLink must be a valid Google Meet URL (meet.google.com/...)' },
        { status: 400 }
      )
    }

    // Encrypt password before persisting
    const encryptedPassword = encryptPassword(password)

    // Create job in database
    const job = await db.recordingJob.create({
      data: {
        title,
        meetLink,
        gmail,
        password: encryptedPassword,
        scheduledAt: new Date(scheduledAt),
        status: 'scheduled',
      },
    })

    // Forward to mini-service with plain password (used only in memory, never persisted there)
    fetch(`${MINI_SERVICE_URL}/api/jobs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Token': INTERNAL_TOKEN,
      },
      body: JSON.stringify({
        id: job.id,
        title: job.title,
        meetLink: job.meetLink,
        gmail: job.gmail,
        password, // plain — mini-service uses it in memory only
        scheduledAt: job.scheduledAt.toISOString(),
      }),
    }).catch((err) => {
      console.error('[API] Failed to forward job to mini-service:', err)
    })

    // Return without password
    const { password: _, ...safeJob } = job
    return NextResponse.json(safeJob, { status: 201 })
  } catch (error) {
    console.error('[API] Error creating job:', error)
    return NextResponse.json(
      { error: 'Failed to create job' },
      { status: 500 }
    )
  }
}

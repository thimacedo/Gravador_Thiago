'use server'

import { db } from '@/lib/db'
import { encryptPassword } from '@/lib/crypto'
import { INTERNAL_TOKEN, MINI_SERVICE_URL } from '@/lib/config'

export async function createJobAction(form: {
  title: string
  meetLink: string
  gmail: string
  password: string
  scheduledAt: string
}) {
  try {
    if (!form.title || !form.meetLink || !form.gmail || !form.password || !form.scheduledAt) {
      return { ok: false as const, error: 'Campos obrigatórios faltando' }
    }
    if (!form.meetLink.includes('meet.google.com/')) {
      return { ok: false as const, error: 'meetLink deve ser um link do Google Meet' }
    }

    const encryptedPassword = encryptPassword(form.password)

    const job = await db.recordingJob.create({
      data: {
        title: form.title,
        meetLink: form.meetLink,
        gmail: form.gmail,
        password: encryptedPassword,
        scheduledAt: new Date(form.scheduledAt),
        status: 'scheduled',
      },
    })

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
        password: form.password,
        scheduledAt: job.scheduledAt.toISOString(),
      }),
    }).catch((err) => {
      console.error('[action] Failed to forward job to mini-service:', err)
    })

    const { password: _, ...safeJob } = job
    return { ok: true as const, data: safeJob }
  } catch (error) {
    console.error('[action] Error creating job:', error)
    return { ok: false as const, error: 'Falha ao criar gravação' }
  }
}

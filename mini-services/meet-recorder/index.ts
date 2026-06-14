import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { v4 as uuidv4 } from 'uuid';
import { readdir, stat, unlink, rm } from 'fs/promises';
import { join } from 'path';

// ============================================================
// Types
// ============================================================

interface JobData {
  id: string;
  title: string;
  meetLink: string;
  gmail: string;
  password: string;
  scheduledAt: Date;
  status: string;
  recordingPath?: string;
  downloadUrl?: string;
  duration?: number;
  fileSize?: number;
  errorMessage?: string;
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface ScheduledTask {
  jobId: string;
  timer: NodeJS.Timeout | null;
  safetyTimeout: NodeJS.Timeout | null;
}

// ============================================================
// Config
// ============================================================

const PORT = 3002;
const RECORDINGS_DIR = join(process.cwd(), '..', '..', 'download', 'recordings');
const MAX_RECORDING_DURATION_MS = 4 * 60 * 60 * 1000; // 4 hours max
const NEXT_BASE_URL = process.env.NEXT_BASE_URL ?? 'http://localhost:3000';
const INTERNAL_TOKEN = process.env.INTERNAL_TOKEN ?? 'dev-internal-token-change-in-production';

// ============================================================
// In-memory job store
// ============================================================

const jobs = new Map<string, JobData>();
const scheduledTasks = new Map<string, ScheduledTask>();

// Active agents — needed for cancellation of in-progress recordings
const activeAgents = new Map<string, MeetRecordingAgent>();

// ============================================================
// Auth helper
// ============================================================

function checkInternalToken(req: Request): boolean {
  return req.headers.get('X-Internal-Token') === INTERNAL_TOKEN;
}

// ============================================================
// Recording Agent
// ============================================================

class MeetRecordingAgent {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private isRecording = false;
  private recordingStartTime: Date | null = null;
  private cancelled = false;

  /** Cancel a recording that is in-progress. */
  public cancel(): void {
    this.cancelled = true;
    this.isRecording = false;
  }

  async recordMeeting(job: JobData): Promise<void> {
    console.log(`[Agent] Starting recording for job: ${job.id} - ${job.title}`);
    updateJobStatus(job.id, 'connecting', { startedAt: new Date() });
    activeAgents.set(job.id, this);

    try {
      // Launch browser
      this.browser = await chromium.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-blink-features=AutomationControlled',
          '--disable-features=IsolateOrigins,site-per-process',
          '--use-fake-ui-for-media-stream',
          '--use-fake-device-for-media-stream',
          '--autoplay-policy=no-user-gesture-required',
          '--disable-web-security',
          '--allow-running-insecure-content',
          '--disable-gpu',
          '--window-size=1280,720',
        ],
      });

      // Create context with video recording
      const recordingId = uuidv4();
      const videoDir = join(RECORDINGS_DIR, recordingId);

      this.context = await this.browser.newContext({
        viewport: { width: 1280, height: 720 },
        recordVideo: {
          dir: videoDir,
          size: { width: 1280, height: 720 },
        },
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        permissions: ['camera', 'microphone'],
      });

      this.page = await this.context.newPage();
      this.page.setDefaultTimeout(30000);
      this.page.setDefaultNavigationTimeout(60000);

      if (this.cancelled) throw new Error('Job cancelled before connecting.');

      // Step 1: Navigate to Google sign-in
      console.log('[Agent] Navigating to Google sign-in...');
      await this.page.goto('https://accounts.google.com/signin');
      await this.page.waitForLoadState('networkidle');
      await this.sleep(2000);

      if (this.cancelled) throw new Error('Job cancelled.');

      // Step 2: Enter email
      console.log('[Agent] Entering email...');
      const emailInput = await this.page.waitForSelector('input[type="email"]', { timeout: 15000 });
      await emailInput.fill(job.gmail);
      await this.page.keyboard.press('Enter');
      await this.sleep(3000);

      if (this.cancelled) throw new Error('Job cancelled.');

      // Step 3: Enter password
      console.log('[Agent] Entering password...');
      const passwordInput = await this.page.waitForSelector('input[type="password"]', { timeout: 15000 });
      await passwordInput.fill(job.password);
      await this.page.keyboard.press('Enter');
      await this.sleep(5000);

      // Check for 2FA or other challenges
      const currentUrl = this.page.url();
      if (currentUrl.includes('challenge') || currentUrl.includes('signin/challenge')) {
        throw new Error('Google requires 2FA/challenge. Please use an account without 2FA or an App Password.');
      }

      if (this.cancelled) throw new Error('Job cancelled.');

      // Step 4: Navigate to Google Meet
      console.log('[Agent] Navigating to Google Meet...');
      await this.page.goto(job.meetLink, { waitUntil: 'networkidle', timeout: 30000 });
      await this.sleep(5000);

      if (this.cancelled) throw new Error('Job cancelled.');

      // Step 5: Turn off camera and microphone before joining
      console.log('[Agent] Turning off camera and microphone...');
      try {
        const micButton = await this.page.$('[data-tooltip="Turn off microphone"]') ||
                          await this.page.$('button[aria-label*="microphone"]') ||
                          await this.page.$('button[jsname="k8C5Pe"]');
        if (micButton) { await micButton.click(); console.log('[Agent] Microphone turned off'); }

        const cameraButton = await this.page.$('[data-tooltip="Turn off camera"]') ||
                             await this.page.$('button[aria-label*="camera"]') ||
                             await this.page.$('button[jsname="R5vIuf"]');
        if (cameraButton) { await cameraButton.click(); console.log('[Agent] Camera turned off'); }
      } catch (e) {
        console.log('[Agent] Could not toggle mic/camera, continuing...');
      }

      await this.sleep(2000);
      if (this.cancelled) throw new Error('Job cancelled.');

      // Step 6: Join the meeting
      console.log('[Agent] Joining the meeting...');
      try {
        const joinButton = await this.page.$('button[jsname="Qx7uuf"]') ||
                          await this.page.$('span:has-text("Join now")') ||
                          await this.page.$('button:has-text("Join now")') ||
                          await this.page.$('[data-tooltip="Join now"]') ||
                          await this.page.$('button[aria-label*="Join"]');
        if (joinButton) {
          await joinButton.click();
          console.log('[Agent] Clicked join button');
        } else {
          await this.page.keyboard.press('Enter');
          console.log('[Agent] Pressed Enter to join');
        }
      } catch (e) {
        console.log('[Agent] Could not find join button, trying Enter...');
        await this.page.keyboard.press('Enter');
      }

      await this.sleep(5000);

      const pageContent = await this.page.content();
      if (pageContent.includes("You can't join this meeting") || pageContent.includes('denied')) {
        throw new Error('Could not join the meeting. Access denied or meeting not found.');
      }

      if (this.cancelled) throw new Error('Job cancelled.');

      // Step 7: Start recording
      console.log('[Agent] Meeting joined! Starting recording...');
      updateJobStatus(job.id, 'recording');
      this.isRecording = true;
      this.recordingStartTime = new Date();

      // Inject audio capture with retry
      await this.injectAudioCaptureScript();

      // Step 8: Wait for meeting to end or cancellation
      console.log('[Agent] Recording in progress... waiting for meeting to end');
      await this.waitForMeetingEnd();

      // Step 9: Stop recording and save
      console.log('[Agent] Meeting ended. Stopping recording...');
      this.isRecording = false;

      try {
        await this.page.evaluate(() => {
          (window as any).__stopAudioCapture?.();
        });
      } catch (e) {
        console.log('[Agent] Could not stop audio capture:', e);
      }

      const duration = this.recordingStartTime
        ? Math.floor((Date.now() - this.recordingStartTime.getTime()) / 1000)
        : 0;

      // Close context to finalise video
      let finalVideoPath: string | null = null;
      try {
        const videoObj = this.page.video();
        await this.context?.close();
        if (videoObj) finalVideoPath = await videoObj.path();
      } catch {}

      // Fallback: search dir for .webm
      if (!finalVideoPath) {
        try {
          const files = await readdir(videoDir);
          const webmFile = files.find(f => f.endsWith('.webm'));
          if (webmFile) finalVideoPath = join(videoDir, webmFile);
        } catch {}
      }

      if (finalVideoPath) {
        try {
          const fileStat = await stat(finalVideoPath);
          updateJobStatus(job.id, 'completed', {
            recordingPath: finalVideoPath,
            downloadUrl: `/api/recordings/download?file=${recordingId}`,
            duration,
            fileSize: fileStat.size,
            completedAt: new Date(),
          });
        } catch {
          updateJobStatus(job.id, 'completed', {
            downloadUrl: `/api/recordings/download?file=${recordingId}`,
            duration,
            completedAt: new Date(),
          });
        }
      } else {
        updateJobStatus(job.id, 'completed', {
          downloadUrl: `/api/recordings/download?file=${recordingId}`,
          duration,
          completedAt: new Date(),
        });
      }

      console.log(`[Agent] Recording completed for job: ${job.id}`);

    } catch (error: any) {
      const isCancelled = error.message?.includes('cancelled');
      console.error(`[Agent] ${isCancelled ? 'Cancelled' : 'Error'} for job ${job.id}:`, error.message);
      if (!isCancelled) {
        updateJobStatus(job.id, 'failed', {
          errorMessage: error.message,
          completedAt: new Date(),
        });
      }
    } finally {
      activeAgents.delete(job.id);
      try {
        if (this.context) await this.context.close();
        if (this.browser) await this.browser.close();
      } catch {}
      this.browser = null;
      this.context = null;
      this.page = null;
      this.isRecording = false;
    }
  }

  /**
   * Injects audio capture with retry — Meet's <video> elements may not
   * exist immediately after joining.
   */
  private async injectAudioCaptureScript(): Promise<void> {
    if (!this.page) return;

    try {
      await this.page.evaluate(() => {
        (window as any).__audioChunks = [];
        (window as any).__stopAudioCapture = null;

        function tryCapture(attempts: number = 0): void {
          const audioElements = document.querySelectorAll('audio, video');
          if (audioElements.length === 0) {
            if (attempts < 20) {
              setTimeout(() => tryCapture(attempts + 1), 1500);
            } else {
              console.log('Audio capture: no media elements found after retries');
            }
            return;
          }

          try {
            const audioContext = new AudioContext();
            const destination = audioContext.createMediaStreamDestination();
            const mediaRecorder = new MediaRecorder(destination.stream, {
              mimeType: 'audio/webm;codecs=opus',
            });

            mediaRecorder.ondataavailable = (event) => {
              if (event.data.size > 0) {
                (window as any).__audioChunks.push(event.data);
              }
            };

            audioElements.forEach((el) => {
              try {
                const source = audioContext.createMediaElementSource(el as HTMLMediaElement);
                source.connect(destination);
                source.connect(audioContext.destination);
              } catch {
                // Already connected
              }
            });

            mediaRecorder.start(1000);
            (window as any).__stopAudioCapture = () => {
              mediaRecorder.stop();
              audioContext.close();
            };

            console.log('Audio capture started');
          } catch (e) {
            console.log('Audio capture setup failed:', e);
          }
        }

        tryCapture();
      });
    } catch (e) {
      console.log('[Agent] Could not inject audio capture script:', e);
    }
  }

  private async waitForMeetingEnd(): Promise<void> {
    if (!this.page) return;

    const startTime = Date.now();

    while (!this.cancelled && this.isRecording && Date.now() - startTime < MAX_RECORDING_DURATION_MS) {
      try {
        const currentUrl = this.page.url();

        // URL-based detection (most reliable)
        const leftByUrl =
          currentUrl.includes('meet.google.com/landing') ||
          !currentUrl.includes('meet.google.com/');

        if (leftByUrl) {
          console.log('[Agent] Meeting ended (URL changed)');
          break;
        }

        // DOM-based detection (more resilient than string matching HTML)
        const leftByDom = await this.page.evaluate(() => {
          // These selectors target Meet's post-call screens
          const endScreenSelectors = [
            '[data-meeting-ended]',
            '.u6vdEc',            // "You left the meeting" container
            '[jsname="CwaK9"]',   // Rejoin button container
          ];
          return endScreenSelectors.some(sel => !!document.querySelector(sel));
        }).catch(() => true); // If evaluate throws, page is gone → meeting ended

        if (leftByDom) {
          console.log('[Agent] Meeting ended (DOM signal)');
          break;
        }

        // Page responsiveness check
        try {
          await this.page.evaluate(() => document.title);
        } catch {
          console.log('[Agent] Page no longer responsive');
          break;
        }

      } catch (e) {
        console.log('[Agent] Error checking meeting status:', e);
        break;
      }

      await this.sleep(5000);
    }

    if (Date.now() - startTime >= MAX_RECORDING_DURATION_MS) {
      console.log('[Agent] Max recording duration reached');
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// ============================================================
// Job Management
// ============================================================

function updateJobStatus(
  jobId: string,
  status: string,
  updates?: Partial<Pick<JobData, 'recordingPath' | 'downloadUrl' | 'duration' | 'fileSize' | 'errorMessage' | 'startedAt' | 'completedAt'>>
): void {
  const job = jobs.get(jobId);
  if (!job) return;

  job.status = status;
  job.updatedAt = new Date();

  if (updates) {
    Object.assign(job, updates);
  }

  notifyJobUpdate(job).catch(err => {
    console.log(`[JobManager] Failed to notify update for ${jobId}:`, err.message);
  });
}

async function notifyJobUpdate(job: JobData): Promise<void> {
  try {
    const response = await fetch(`${NEXT_BASE_URL}/api/jobs/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Token': INTERNAL_TOKEN,
      },
      body: JSON.stringify({
        id: job.id,
        status: job.status,
        recordingPath: job.recordingPath,
        downloadUrl: job.downloadUrl,
        duration: job.duration,
        fileSize: job.fileSize,
        errorMessage: job.errorMessage,
        startedAt: job.startedAt?.toISOString(),
        completedAt: job.completedAt?.toISOString(),
      }),
    });
    if (!response.ok) {
      console.log(`[JobManager] Sync failed for ${job.id}: HTTP ${response.status}`);
    }
  } catch (e: any) {
    console.log(`[JobManager] Sync error for ${job.id}:`, e.message);
  }
}

function startJobNow(job: JobData): void {
  const agent = new MeetRecordingAgent();
  agent.recordMeeting(job).catch(err => {
    console.error(`[Scheduler] Agent error for ${job.id}:`, err);
  });

  // Safety timeout: always set regardless of scheduling mode
  const safetyTimeout = setTimeout(() => {
    const currentJob = jobs.get(job.id);
    if (currentJob && ['scheduled', 'connecting', 'recording'].includes(currentJob.status)) {
      console.log(`[Scheduler] Safety timeout for job ${job.id}`);
      // Cancel the active agent first
      const agent = activeAgents.get(job.id);
      if (agent) agent.cancel();
      updateJobStatus(job.id, 'failed', {
        errorMessage: 'Recording exceeded maximum duration',
        completedAt: new Date(),
      });
    }
  }, MAX_RECORDING_DURATION_MS);

  scheduledTasks.set(job.id, { jobId: job.id, timer: null, safetyTimeout });
}

function scheduleJob(job: JobData): void {
  const now = Date.now();
  const scheduledTime = new Date(job.scheduledAt).getTime();
  const delay = scheduledTime - now;

  if (delay <= 0) {
    console.log(`[Scheduler] Starting job ${job.id} immediately`);
    startJobNow(job);
    return;
  }

  console.log(`[Scheduler] Scheduling job ${job.id} for ${new Date(scheduledTime).toISOString()} (in ${Math.round(delay / 1000)}s)`);

  // Start 30 seconds early for setup
  const setupDelay = Math.max(0, delay - 30000);

  const task: ScheduledTask = {
    jobId: job.id,
    timer: setTimeout(() => {
      console.log(`[Scheduler] Triggering job ${job.id}`);
      startJobNow(job);
    }, setupDelay),
    safetyTimeout: null,
  };

  scheduledTasks.set(job.id, task);
}

function cancelJob(jobId: string): boolean {
  // Clear scheduling timers
  const task = scheduledTasks.get(jobId);
  if (task) {
    if (task.timer) clearTimeout(task.timer);
    if (task.safetyTimeout) clearTimeout(task.safetyTimeout);
    scheduledTasks.delete(jobId);
  }

  // Cancel an in-progress agent (connecting or recording)
  const agent = activeAgents.get(jobId);
  if (agent) {
    agent.cancel();
    activeAgents.delete(jobId);
  }

  const job = jobs.get(jobId);
  if (job && ['scheduled', 'connecting', 'recording'].includes(job.status)) {
    updateJobStatus(jobId, 'cancelled', { completedAt: new Date() });
    return true;
  }
  return false;
}

// ============================================================
// State Hydration — recover pending jobs after restart
// ============================================================

async function hydratePendingJobs(): Promise<void> {
  console.log('[Hydration] Fetching pending jobs from Next.js...');
  try {
    const res = await fetch(`${NEXT_BASE_URL}/api/jobs`, {
      headers: { 'X-Internal-Token': INTERNAL_TOKEN },
    });
    if (!res.ok) {
      console.log(`[Hydration] Could not fetch jobs: HTTP ${res.status}`);
      return;
    }
    const allJobs: JobData[] = await res.json();
    const pending = allJobs.filter(j => j.status === 'scheduled');

    console.log(`[Hydration] Found ${pending.length} pending job(s) to reschedule`);
    for (const job of pending) {
      jobs.set(job.id, job);
      scheduleJob(job);
    }

    // Mark stuck connecting/recording jobs as failed (we lost their agents on restart)
    const stuck = allJobs.filter(j => ['connecting', 'recording'].includes(j.status));
    for (const job of stuck) {
      console.log(`[Hydration] Marking stuck job ${job.id} as failed`);
      jobs.set(job.id, job);
      updateJobStatus(job.id, 'failed', {
        errorMessage: 'Service restarted during recording',
        completedAt: new Date(),
      });
    }
  } catch (e: any) {
    console.log('[Hydration] Error:', e.message, '(Next.js may not be ready yet — continuing)');
  }
}

// ============================================================
// HTTP Server
// ============================================================

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method;

    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Internal-Token',
    };

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // Auth check for all non-health endpoints
    const isHealthCheck = path === '/api/health' && method === 'GET';
    if (!isHealthCheck && !checkInternalToken(req)) {
      return Response.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }

    try {
      // GET /api/jobs
      if (path === '/api/jobs' && method === 'GET') {
        const allJobs = Array.from(jobs.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        return Response.json(allJobs, { headers: corsHeaders });
      }

      // POST /api/jobs
      if (path === '/api/jobs' && method === 'POST') {
        const body = await req.json() as {
          id: string; title: string; meetLink: string;
          gmail: string; password: string; scheduledAt: string;
        };

        const job: JobData = {
          id: body.id,
          title: body.title,
          meetLink: body.meetLink,
          gmail: body.gmail,
          password: body.password, // plain — used in memory only, never persisted here
          scheduledAt: new Date(body.scheduledAt),
          status: 'scheduled',
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        jobs.set(job.id, job);
        scheduleJob(job);

        return Response.json(job, { status: 201, headers: corsHeaders });
      }

      // GET /api/jobs/:id
      const jobMatch = path.match(/^\/api\/jobs\/([^/]+)$/);
      if (jobMatch && method === 'GET') {
        const job = jobs.get(jobMatch[1]);
        if (!job) return Response.json({ error: 'Job not found' }, { status: 404, headers: corsHeaders });
        return Response.json(job, { headers: corsHeaders });
      }

      // POST /api/jobs/:id/cancel
      const cancelMatch = path.match(/^\/api\/jobs\/([^/]+)\/cancel$/);
      if (cancelMatch && method === 'POST') {
        const cancelled = cancelJob(cancelMatch[1]);
        if (!cancelled) {
          return Response.json(
            { error: 'Cannot cancel job (not found or already completed)' },
            { status: 400, headers: corsHeaders }
          );
        }
        return Response.json({ success: true }, { headers: corsHeaders });
      }

      // GET /api/recordings/download?file=<recordingId>
      if (path === '/api/recordings/download' && method === 'GET') {
        const recordingId = url.searchParams.get('file');
        if (!recordingId) {
          return Response.json({ error: 'Missing file parameter' }, { status: 400, headers: corsHeaders });
        }

        const videoDir = join(RECORDINGS_DIR, recordingId);
        try {
          const files = await readdir(videoDir);
          const videoFile = files.find(f => f.endsWith('.webm') || f.endsWith('.mp4'));

          if (videoFile) {
            const filePath = join(videoDir, videoFile);
            const file = Bun.file(filePath);
            if (await file.exists()) {
              return new Response(file, {
                headers: {
                  ...corsHeaders,
                  'Content-Type': 'video/webm',
                  'Content-Disposition': `attachment; filename="recording-${recordingId}.webm"`,
                },
              });
            }
          }
        } catch {}

        return Response.json({ error: 'Recording file not found' }, { status: 404, headers: corsHeaders });
      }

      // DELETE /api/recordings/:recordingId — remove file from disk
      const deleteRecMatch = path.match(/^\/api\/recordings\/([^/]+)$/);
      if (deleteRecMatch && method === 'DELETE') {
        const recordingId = deleteRecMatch[1];
        const videoDir = join(RECORDINGS_DIR, recordingId);
        try {
          await rm(videoDir, { recursive: true, force: true });
          console.log(`[Server] Deleted recording directory: ${videoDir}`);
        } catch (e) {
          console.log(`[Server] Could not delete recording ${recordingId}:`, e);
        }
        return Response.json({ deleted: true }, { headers: corsHeaders });
      }

      // GET /api/health
      if (path === '/api/health' && method === 'GET') {
        return Response.json(
          { status: 'ok', jobs: jobs.size, scheduled: scheduledTasks.size, activeAgents: activeAgents.size },
          { headers: corsHeaders }
        );
      }

      return Response.json({ error: 'Not found' }, { status: 404, headers: corsHeaders });

    } catch (error: any) {
      console.error('[Server] Error:', error);
      return Response.json({ error: error.message }, { status: 500, headers: corsHeaders });
    }
  },
});

console.log(`[MeetRecorder] Server running on port ${PORT}`);
console.log(`[MeetRecorder] Recordings directory: ${RECORDINGS_DIR}`);
console.log(`[MeetRecorder] Next.js base URL: ${NEXT_BASE_URL}`);

// Hydrate state from Next.js (recover after restarts)
await hydratePendingJobs();

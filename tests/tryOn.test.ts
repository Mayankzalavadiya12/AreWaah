import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function setup() {
  vi.stubEnv('VITE_API_BASE_URL', 'http://127.0.0.1:8000')
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const { generatePreview } = await import('../src/services/tryOn')
  const input = {
    person: new Blob(['person']), garment: new Blob(['shirt']),
    type: 'ready-made', style: 'Standard', category: 'tops',
    consent: true, signal: new AbortController().signal
  } as const
  return { request, generatePreview, input }
}

it('keeps photos on device until consent', async () => {
  const { request, generatePreview, input } = await setup()
  await expect(generatePreview({ ...input, consent: false })).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
})

it('submits direct uploads without Firebase and deletes a cancelled job', async () => {
  const { request, generatePreview, input } = await setup()
  const controller = new AbortController()
  const id = 'j'.repeat(24)
  request.mockResolvedValueOnce(Response.json({ token: 'session' }))
    .mockResolvedValueOnce(Response.json({ job_id: id, token: 'k'.repeat(24) }))
    .mockImplementationOnce(async () => {
      controller.abort()
      controller.signal.throwIfAborted()
    })
    .mockResolvedValueOnce(new Response())
  await expect(generatePreview({ ...input, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' })
  const form = request.mock.calls[1][1].body as FormData
  expect(await (form.get('garment') as Blob).text()).toBe('shirt')
  expect(form.has('slug')).toBe(false)
  expect(request).toHaveBeenLastCalledWith('http://127.0.0.1:8000/v1/jobs/' + id,
    expect.objectContaining({ method: 'DELETE' }))
})

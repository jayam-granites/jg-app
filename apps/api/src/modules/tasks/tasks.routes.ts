import { Hono } from 'hono'
import { vValidator } from '@hono/valibot-validator'
import { AddTaskNoteSchema, CreateTaskSchema, UpdateTaskSchema } from '@jg-app/validators'
import { parsePositiveId } from '#/lib/parse-id'
import type { AuthEnvironment } from '#/middleware/authorization'
import { tasksService } from './tasks.service'

export const tasksRoutes = new Hono<AuthEnvironment>()
  .get('/', async (c) => {
    const data = await tasksService.getAll(c.get('user'))
    return c.json({ data })
  })
  .get('/:id', async (c) => {
    const id = parsePositiveId(c.req.param('id'))
    const data = await tasksService.getById(id, c.get('user'))
    return c.json({ data })
  })
  .post('/', vValidator('json', CreateTaskSchema), async (c) => {
    const data = await tasksService.create(c.req.valid('json'), c.get('user'))
    return c.json({ data }, 201)
  })
  .put('/:id', vValidator('json', UpdateTaskSchema), async (c) => {
    const id = parsePositiveId(c.req.param('id'))
    const data = await tasksService.update(id, c.req.valid('json'), c.get('user'))
    return c.json({ data })
  })
  .post('/:id/notes', vValidator('json', AddTaskNoteSchema), async (c) => {
    const id = parsePositiveId(c.req.param('id'))
    const { notes } = c.req.valid('json')
    const data = await tasksService.addNote(id, notes, c.get('user'))
    return c.json({ data }, 201)
  })
  .delete('/:id', async (c) => {
    const id = parsePositiveId(c.req.param('id'))
    await tasksService.archive(id, c.get('user'))
    return c.json({ success: true })
  })

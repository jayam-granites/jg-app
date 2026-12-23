import { createFileRoute } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useNavigate } from '@tanstack/react-router'

function TasksRedirect() {
  const navigate = useNavigate()
  useEffect(() => {
    void navigate({ to: '/enquiries', search: { tab: 'tasks' }, replace: true })
  }, [navigate])
  return null
}

export const Route = createFileRoute('/tasks')({
  component: TasksRedirect,
})

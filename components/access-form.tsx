'use client'

import { useId, useState, type FormEvent } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EMAIL } from '@/components/copy-email'

const FIELD =
  'w-full border border-border-strong bg-(--card) px-4 text-base text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50'

type Status = 'idle' | 'sending' | 'sent' | 'error'

// The early-access request form. Posts to the Worker at /api/access, which
// stores the request. On success the form is replaced by a confirmation.
export function AccessForm() {
  const id = useId()
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (status === 'sending') return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setStatus('sending')
    setError('')
    try {
      const response = await fetch('/api/access', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(values),
      })
      if (response.ok) {
        setStatus('sent')
        return
      }
      const body: { error?: string } | null = await response.json().catch(() => null)
      setError(body?.error ?? '')
      setStatus('error')
    } catch {
      setStatus('error')
    }
  }

  if (status === 'sent') {
    return (
      <div role="status" className="flex flex-col gap-4 border border-border-strong bg-(--card) p-6 sm:p-8">
        <span className="inline-flex size-11 items-center justify-center border border-border-strong">
          <Check className="size-5" strokeWidth={1.6} />
        </span>
        <p className="text-2xl font-medium tracking-[-0.02em]">Request received.</p>
        <p className="max-w-[420px] text-[15px] leading-normal text-muted-foreground">
          Thanks. We read every request and will reply by email.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <label htmlFor={`${id}-name`} className="flex flex-col gap-2">
          <span className="label-mono">Name</span>
          <input
            id={`${id}-name`}
            name="name"
            type="text"
            autoComplete="name"
            required
            maxLength={120}
            className={`${FIELD} h-12`}
          />
        </label>
        <label htmlFor={`${id}-email`} className="flex flex-col gap-2">
          <span className="label-mono">Work email</span>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={200}
            className={`${FIELD} h-12`}
          />
        </label>
      </div>

      <label htmlFor={`${id}-company`} className="flex flex-col gap-2">
        <span className="label-mono">Company</span>
        <input
          id={`${id}-company`}
          name="company"
          type="text"
          autoComplete="organization"
          required
          maxLength={160}
          className={`${FIELD} h-12`}
        />
      </label>

      <label htmlFor={`${id}-message`} className="flex flex-col gap-2">
        <span className="label-mono">What are you building, and what do you need?</span>
        <textarea
          id={`${id}-message`}
          name="message"
          required
          maxLength={2000}
          rows={4}
          placeholder="The robot or hand, the actuators you use today, rough volumes."
          className={`${FIELD} min-h-28 resize-y py-3 leading-normal`}
        />
      </label>

      {/* Left empty by people; filled in by bots, whose requests are dropped. */}
      <div className="hidden" aria-hidden="true">
        <label>
          Website
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button type="submit" size="lg" disabled={status === 'sending'} className="cursor-pointer">
          {status === 'sending' ? 'Sending' : 'Request early access'} <ArrowRight strokeWidth={1.5} />
        </Button>
        {status === 'error' && (
          <p role="alert" className="max-w-[360px] text-sm leading-normal text-destructive">
            {error || 'Something went wrong sending your request.'} You can also email{' '}
            <a href={`mailto:${EMAIL}?subject=Early%20access`} className="underline underline-offset-4">
              {EMAIL}
            </a>
            .
          </p>
        )}
      </div>
    </form>
  )
}

'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import Turnstile from '@/components/Turnstile'
import { CATEGORIES } from '@/lib/categories'
import { bracketPath } from '@/lib/slug'

type Step = 'setup' | 'items' | 'review'
type BracketSize = 8 | 16 | 32 | 64

const SIZE_INFO: Record<BracketSize, { label: string; note: string }> = {
  8:  { label: 'Quick',   note: '3 rounds' },
  16: { label: 'Default', note: '4 rounds' },
  32: { label: 'Deep',    note: '5 rounds' },
  64: { label: 'Epic',    note: '6 rounds' },
}

export default function CreatePage() {
  const router = useRouter()
  const [step, setStep] = useState<Step>('setup')
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('Other')
  const [size, setSize] = useState<BracketSize>(16)
  const [items, setItems] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tsToken, setTsToken] = useState<string | null>(null)

  // Initialize items array when size changes
  function changeSize(s: BracketSize) {
    setSize(s)
    setItems(arr => {
      const next = Array.from({ length: s }, (_, i) => arr[i] ?? '')
      return next
    })
  }

  function goToItems() {
    if (!title.trim() || title.trim().length < 2) return
    if (items.length !== size) {
      setItems(Array.from({ length: size }, (_, i) => items[i] ?? ''))
    }
    setStep('items')
  }

  function updateItem(i: number, val: string) {
    setItems(arr => { const next = [...arr]; next[i] = val; return next })
  }

  const filledItems = items.filter(i => i.trim().length > 0)
  const canReview = filledItems.length === size

  async function submit() {
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/brackets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), category, size, items: items.map(i => i.trim()), turnstileToken: tsToken }),
      })
      if (!res.ok) {
        const body = await res.json() as { error?: string }
        throw new Error(body.error ?? 'Server error')
      }
      const { shareToken } = await res.json() as { shareToken: string }
      router.push(bracketPath(title.trim(), shareToken))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
      setSubmitting(false)
    }
  }

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      {/* Nav */}
      <nav style={{ padding: '0 32px', height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)' }}>
        <Link href="/" style={{ textDecoration: 'none' }}>
          <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>
            RANK<span style={{ color: 'var(--accent)' }}>WORLD</span>
          </span>
        </Link>
        <span className="mono" style={{ fontSize: 11, color: 'var(--text3)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          New bracket
        </span>
      </nav>

      <div style={{ maxWidth: 540, margin: '0 auto', padding: '60px 32px' }}>
        {/* Step indicator */}
        <StepIndicator current={step} />

        <AnimatePresence mode="wait">
          {step === 'setup' && (
            <motion.div key="setup"
              initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.2 }}
            >
              <SetupStep
                title={title} setTitle={setTitle}
                category={category} setCategory={setCategory}
                size={size} changeSize={changeSize}
                onNext={goToItems}
              />
            </motion.div>
          )}
          {step === 'items' && (
            <motion.div key="items"
              initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.2 }}
            >
              <ItemsStep
                size={size} items={items} updateItem={updateItem}
                filledCount={filledItems.length}
                onBack={() => setStep('setup')}
                onNext={() => { if (canReview) setStep('review') }}
                canNext={canReview}
              />
            </motion.div>
          )}
          {step === 'review' && (
            <motion.div key="review"
              initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.2 }}
            >
              <ReviewStep
                title={title} category={category} size={size} items={items}
                submitting={submitting} error={error}
                tsToken={tsToken}
                onTsVerify={setTsToken}
                onBack={() => setStep('items')}
                onSubmit={submit}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

// ── Step indicator ────────────────────────────────────────────────────────────

function StepIndicator({ current }: { current: Step }) {
  const steps: { key: Step; label: string }[] = [
    { key: 'setup', label: 'Setup' },
    { key: 'items', label: 'Add items' },
    { key: 'review', label: 'Review' },
  ]
  const currentIdx = steps.findIndex(s => s.key === current)

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 48 }}>
      {steps.map((s, i) => (
        <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
          }}>
            <div style={{
              width: 24, height: 24, borderRadius: 12,
              background: i < currentIdx ? 'var(--accent)' : i === currentIdx ? 'var(--accent-dim)' : 'var(--surface)',
              border: `1px solid ${i <= currentIdx ? 'var(--accent)' : 'var(--border2)'}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 11, fontWeight: 700, color: i < currentIdx ? '#fff' : i === currentIdx ? 'var(--accent)' : 'var(--text3)',
            }}>
              {i < currentIdx ? '✓' : i + 1}
            </div>
          </div>
          {i < steps.length - 1 && (
            <div style={{ width: 60, height: 1, background: i < currentIdx ? 'var(--accent)' : 'var(--border2)' }} />
          )}
        </div>
      ))}
      <span className="mono" style={{ marginLeft: 8, fontSize: 11, color: 'var(--text3)', letterSpacing: '0.06em' }}>
        Step {currentIdx + 1} — {steps[currentIdx].label}
      </span>
    </div>
  )
}

// ── Setup step ────────────────────────────────────────────────────────────────

function SetupStep({ title, setTitle, category, setCategory, size, changeSize, onNext }: {
  title: string; setTitle: (s: string) => void
  category: string; setCategory: (s: string) => void
  size: BracketSize; changeSize: (s: BracketSize) => void
  onNext: () => void
}) {
  const canNext = title.trim().length >= 2

  return (
    <div>
      <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.5px', marginBottom: 40 }}>New bracket</h1>

      <div style={{ marginBottom: 32 }}>
        <label className="mono" style={{ fontSize: 11, color: 'var(--text2)', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: 10 }}>
          What are you ranking?
        </label>
        <input
          value={title}
          onChange={e => setTitle(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && canNext && onNext()}
          placeholder="Best hip-hop albums, greatest action movies, top pizza toppings…"
          autoFocus
          style={{
            width: '100%', padding: '13px 16px',
            background: 'var(--surface)', border: '1px solid var(--border2)', borderRadius: 4,
            color: 'var(--text)', fontSize: 15, outline: 'none', transition: 'border-color 0.15s',
          }}
        />
      </div>

      <div style={{ marginBottom: 32 }}>
        <label className="mono" style={{ fontSize: 11, color: 'var(--text2)', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: 10 }}>
          How many items?
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
          {([8, 16, 32, 64] as BracketSize[]).map(s => (
            <motion.button
              key={s}
              onClick={() => changeSize(s)}
              whileHover={{ borderColor: s === size ? 'var(--accent)' : 'var(--border2)' }}
              style={{
                padding: '20px 8px', textAlign: 'center', cursor: 'pointer',
                background: s === size ? 'var(--accent-dim)' : 'var(--surface)',
                border: `1px solid ${s === size ? 'var(--accent)' : 'var(--border2)'}`,
                borderRadius: 4,
              }}
            >
              <div style={{ fontSize: 24, fontWeight: 900, color: s === size ? 'var(--accent)' : 'var(--text2)', letterSpacing: '-1px' }}>{s}</div>
              <div className="mono" style={{ fontSize: 10, color: s === size ? 'var(--accent)' : 'var(--text3)', letterSpacing: '0.08em', textTransform: 'uppercase', marginTop: 4 }}>
                {SIZE_INFO[s].label}
              </div>
              <div className="mono" style={{ fontSize: 9, color: 'var(--text3)', letterSpacing: '0.06em', marginTop: 2 }}>
                {SIZE_INFO[s].note}
              </div>
            </motion.button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: 48 }}>
        <label className="mono" style={{ fontSize: 11, color: 'var(--text2)', letterSpacing: '0.08em', textTransform: 'uppercase', display: 'block', marginBottom: 10 }}>
          Category (optional)
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {CATEGORIES.map(c => (
            <motion.button key={c} onClick={() => setCategory(c)}
              whileHover={{ borderColor: c === category ? 'var(--accent)' : 'var(--border2)' }}
              style={{
                padding: '7px 16px', fontSize: 12, fontWeight: 500, cursor: 'pointer',
                background: c === category ? 'var(--accent-dim)' : 'var(--surface)',
                border: `1px solid ${c === category ? 'var(--accent)' : 'var(--border2)'}`,
                borderRadius: 3, color: c === category ? 'var(--text)' : 'var(--text2)',
              }}
            >{c}</motion.button>
          ))}
        </div>
      </div>

      <motion.button
        onClick={onNext}
        disabled={!canNext}
        whileHover={canNext ? { opacity: 0.92 } : {}}
        whileTap={canNext ? { scale: 0.98 } : {}}
        style={{
          width: '100%', padding: 14, fontSize: 14, fontWeight: 700, cursor: canNext ? 'pointer' : 'not-allowed',
          background: canNext ? 'var(--accent)' : 'var(--surface)', color: canNext ? '#fff' : 'var(--text3)',
          border: 'none', borderRadius: 4,
        }}
      >
        Continue to Add Items →
      </motion.button>
    </div>
  )
}

// ── Items step ────────────────────────────────────────────────────────────────

function ItemsStep({ size, items, updateItem, filledCount, onBack, onNext, canNext }: {
  size: BracketSize; items: string[]; updateItem: (i: number, v: string) => void
  filledCount: number; onBack: () => void; onNext: () => void; canNext: boolean
}) {
  return (
    <div>
      <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.5px', marginBottom: 8 }}>Add your items</h1>
      <p style={{ fontSize: 14, color: 'var(--text2)', marginBottom: 32 }}>
        Fill in all {size} items. The bracket will be seeded in the order you enter them.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginBottom: 40 }}>
        {Array.from({ length: size }, (_, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mono" style={{ fontSize: 10, color: 'var(--text3)', width: 20, flexShrink: 0, textAlign: 'right' }}>{i + 1}</span>
            <input
              value={items[i] ?? ''}
              onChange={e => updateItem(i, e.target.value)}
              placeholder={`Item ${i + 1}`}
              style={{
                flex: 1, minWidth: 0, padding: '9px 12px',
                background: 'var(--surface)', border: '1px solid var(--border2)', borderRadius: 3,
                color: 'var(--text)', fontSize: 13, outline: 'none',
              }}
            />
          </div>
        ))}
      </div>

      <div style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ flex: 1, height: 2, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
          <motion.div
            animate={{ width: `${(filledCount / size) * 100}%` }}
            style={{ height: '100%', background: 'var(--accent)', borderRadius: 2 }}
          />
        </div>
        <span className="mono" style={{ fontSize: 11, color: 'var(--text2)' }}>{filledCount}/{size}</span>
      </div>

      <div style={{ display: 'flex', gap: 12 }}>
        <button onClick={onBack}
          style={{ padding: '12px 24px', fontSize: 13, color: 'var(--text2)', background: 'none', border: '1px solid var(--border2)', borderRadius: 4, cursor: 'pointer' }}>
          ← Back
        </button>
        <motion.button
          onClick={onNext} disabled={!canNext}
          whileHover={canNext ? { opacity: 0.92 } : {}}
          style={{
            flex: 1, padding: 12, fontSize: 14, fontWeight: 700,
            background: canNext ? 'var(--accent)' : 'var(--surface)',
            color: canNext ? '#fff' : 'var(--text3)',
            border: 'none', borderRadius: 4, cursor: canNext ? 'pointer' : 'not-allowed',
          }}
        >
          Review bracket →
        </motion.button>
      </div>
    </div>
  )
}

// ── Review step ───────────────────────────────────────────────────────────────

function ReviewStep({ title, category, size, items, submitting, error, tsToken, onTsVerify, onBack, onSubmit }: {
  title: string; category: string; size: BracketSize; items: string[]
  submitting: boolean; error: string | null; tsToken: string | null
  onTsVerify: (t: string) => void; onBack: () => void; onSubmit: () => void
}) {
  return (
    <div>
      <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.5px', marginBottom: 8 }}>Review & create</h1>
      <p style={{ fontSize: 14, color: 'var(--text2)', marginBottom: 32 }}>Everything look right?</p>

      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, padding: 24, marginBottom: 24 }}>
        <div style={{ marginBottom: 20 }}>
          <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>Title</div>
          <div style={{ fontSize: 18, fontWeight: 700, overflowWrap: 'anywhere' }}>{title}</div>
        </div>
        <div style={{ display: 'flex', gap: 24, marginBottom: 20 }}>
          <div>
            <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4 }}>Category</div>
            <div style={{ fontSize: 14, fontWeight: 500 }}>{category}</div>
          </div>
          <div>
            <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4 }}>Size</div>
            <div style={{ fontSize: 14, fontWeight: 500 }}>{size} items</div>
          </div>
        </div>
        <div>
          <div className="mono" style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 10 }}>Items</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4 }}>
            {items.map((item, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className="mono" style={{ fontSize: 10, color: 'var(--text3)', width: 16 }}>{i + 1}</span>
                <span style={{ fontSize: 12, color: 'var(--text2)', minWidth: 0, overflowWrap: 'anywhere' }}>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div style={{ padding: '10px 14px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 4, fontSize: 13, color: '#f87171', marginBottom: 16 }}>
          {error}
        </div>
      )}

      {!tsToken && <div style={{ marginBottom: 16 }}><Turnstile onVerify={onTsVerify} onExpire={() => onTsVerify('')} /></div>}

      <div style={{ display: 'flex', gap: 12 }}>
        <button onClick={onBack}
          style={{ padding: '12px 24px', fontSize: 13, color: 'var(--text2)', background: 'none', border: '1px solid var(--border2)', borderRadius: 4, cursor: 'pointer' }}>
          ← Back
        </button>
        <motion.button
          onClick={onSubmit} disabled={submitting || !tsToken}
          whileHover={!submitting && !!tsToken ? { opacity: 0.92 } : {}}
          style={{
            flex: 1, padding: 14, fontSize: 14, fontWeight: 700,
            background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 4,
            cursor: submitting || !tsToken ? 'not-allowed' : 'pointer', opacity: submitting || !tsToken ? 0.5 : 1,
          }}
        >
          {submitting ? 'Creating…' : 'Create bracket →'}
        </motion.button>
      </div>
    </div>
  )
}

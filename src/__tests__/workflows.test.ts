import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

const dir = path.resolve(__dirname, '../../.github/workflows')
const files = Object.fromEntries(
  readdirSync(dir).filter(f => /\.ya?ml$/.test(f)).map(f => [f, readFileSync(path.join(dir, f), 'utf8')]),
)
// Each job's text, by "file: job". Jobs sit two spaces in, their settings four, their steps six.
const jobs = Object.entries(files).flatMap(([file, text]) =>
  text.slice(text.search(/^jobs:/m)).split(/^ {2}(?=[\w-]+:)/m).slice(1)
    .map((job): [string, string] => [`${file}: ${job.slice(0, job.indexOf(':'))}`, job]))
const minutes = (text: string, indent: number) =>
  Number(text.match(new RegExp(`^ {${indent}}timeout-minutes: (\\d+)$`, 'm'))?.[1] ?? NaN)

describe('workflows', () => {
  it('finds every job', () => {
    expect(jobs).toHaveLength(Object.values(files).join('\n').match(/^ {4}runs-on:/gm)!.length)
  })

  it.each(jobs)('%s states a time limit and its permissions', (_name, job) => {
    expect(minutes(job, 4)).toBeGreaterThan(0)
    expect(job).toMatch(/^ {4}permissions:( \{\}|(\n {6}[\w-]+: \w+)+)$/m)
  })

  it('leaves the rollback at least 8 minutes, whatever the steps before it take', () => {
    const job = jobs.find(([name]) => name === 'ci.yml: deploy-prod')![1]
    const steps = job.split(/^ {6}- /m).slice(1)
    const rollback = steps.findIndex(s => s.startsWith('name: Rollback if live checks failed'))
    expect(rollback).toBe(steps.length - 1)
    const before = steps.slice(0, rollback).reduce((sum, s) => sum + minutes(s, 8), 0)
    expect(minutes(job, 4) - before).toBeGreaterThanOrEqual(8)
  })

  it('scripts take their values from the environment', () => {
    for (const text of Object.values(files))
      for (const [script] of text.matchAll(/^( *)(?:- )?run:.*(?:\n(?:\1 {2,}.*)?(?=\n|$))*/gm)) expect(script).not.toContain('${{')
  })

  it('security-fix.yml takes plain package names and folders', () => {
    const pattern = (name: string) => new RegExp(files['security-fix.yml'].match(new RegExp(`\\b${name}='([^']+)'`))![1])
    for (const ok of ['ws', '@hono/node-server', 'lodash.merge']) expect(ok).toMatch(pattern('package'))
    for (const no of ['', 'a b', '-g', 'a/b/c']) expect(no).not.toMatch(pattern('package'))
    for (const ok of ['.', 'workers/backup', '_x']) expect(ok).toMatch(pattern('folder'))
    for (const no of ['', 'a b', '-f', '../x', 'a/..', '/etc']) expect(no).not.toMatch(pattern('folder'))
  })
})

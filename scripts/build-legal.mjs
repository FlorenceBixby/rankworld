#!/usr/bin/env node
// Makes public/privacy.html and public/terms.html from legal/. Names, dates and the contact address
// are in one place, legal/values.json. After any change there:
//
//   node scripts/build-legal.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = file => readFileSync(join(root, 'legal', file), 'utf8')

const PAGES = {
  privacy: { TITLE: 'Privacy', DESCRIPTION: 'What Rankworld stores when you make a bracket or pick a winner, which cookies it uses, and how to ask us to remove something.' },
  terms: { TITLE: 'Terms', DESCRIPTION: 'The rules for using Rankworld: what you may post, who can pick in your bracket, how moderation works, and how to reach us.' },
}

const escape = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

const plain = v => typeof v === 'string' && v.trim() === v && /\p{L}{2}/u.test(v) && !/[[\]{}<>?]/.test(v) && !/^(tbd|tba|todo|none|name|unknown|n\/a|xxx*)$/i.test(v)
const number = v => typeof v === 'string' && /^[1-9]\d{0,2}$/.test(v)
const CHECKS = {
  LAST_UPDATED: v => {
    const [, month, day, year] = /^([A-Z][a-z]+) (\d{1,2}), (20\d\d)$/.exec(v ?? '') ?? []
    const date = new Date(`${month} ${day}, ${year} 12:00 UTC`)
    return !Number.isNaN(+date) && date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) === v
  },
  CONTACT_EMAIL: v => typeof v === 'string' && /^[\w.+-]+@([a-z\d-]+\.)+[a-z]{2,}$/i.test(v),
  OPERATOR_NAME: plain,
  MINIMUM_AGE: number,
  REPLY_DAYS: number,
  GOVERNING_LAW: plain,
}

/**
 * Names of the values in legal/values.json that are missing, made up or not what they should be.
 * @param {Record<string, unknown>} values
 * @returns {string[]}
 */
export function wrongValues(values) {
  return [...new Set([...Object.keys(CHECKS), ...Object.keys(values)])].filter(name => !CHECKS[name]?.(values[name]))
}

/** @returns {{ privacy: string, terms: string }} */
export function buildLegalPages() {
  const values = Object.fromEntries(Object.entries(JSON.parse(read('values.json'))).map(([k, v]) => [k, escape(v)]))
  // Cloudflare would swap the address for one that needs a script to read; email_off keeps it plain.
  values.CONTACT_LINK = `<!--email_off--><a href="mailto:${values.CONTACT_EMAIL}">${values.CONTACT_EMAIL}</a><!--/email_off-->`
  const fill = (text, more) => text.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    const value = { ...values, ...more }[name]
    if (value === undefined) throw new Error(`legal/: nothing to fill {{${name}}} with`)
    return value
  })
  const pages = {}
  for (const [path, about] of Object.entries(PAGES)) {
    const here = ' aria-current="page"'
    pages[path] = fill(read('page.html'), {
      ...about, PATH: path, BODY: fill(read(`${path}.html`), {}).trim(),
      ON_PRIVACY: path === 'privacy' ? here : '', ON_TERMS: path === 'terms' ? here : '',
    })
  }
  return /** @type {{ privacy: string, terms: string }} */ (pages)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const wrong = wrongValues(JSON.parse(read('values.json')))
  if (wrong.length) {
    console.error(`legal/values.json: put a real value in ${wrong.join(', ')}`)
    process.exit(1)
  }
  for (const [path, html] of Object.entries(buildLegalPages())) writeFileSync(join(root, 'public', `${path}.html`), html)
  console.log('Wrote public/privacy.html and public/terms.html')
}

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
  for (const [path, html] of Object.entries(buildLegalPages())) writeFileSync(join(root, 'public', `${path}.html`), html)
  console.log('Wrote public/privacy.html and public/terms.html')
}

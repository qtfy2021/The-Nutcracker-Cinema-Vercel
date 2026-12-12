import { json } from 'https://esm.sh/vercel/node'

const API_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions'
const MODEL = 'glm-4-flash'

const DATA_DIR = new URL('../src/data/', import.meta.url)

let filmsData, screeningsData, placesData, venueListingsData, faqData

async function loadData() {
  if (!filmsData) {
    const fs = await import('node:fs/promises')
    const filmsRaw = JSON.parse(await fs.readFile(new URL('films.json', DATA_DIR), 'utf-8'))
    const screeningsRaw = JSON.parse(await fs.readFile(new URL('screenings.json', DATA_DIR), 'utf-8'))
    const placesRaw = JSON.parse(await fs.readFile(new URL('places.json', DATA_DIR), 'utf-8'))
    const venueRaw = JSON.parse(await fs.readFile(new URL('venue_listings.json', DATA_DIR), 'utf-8'))
    const faqRaw = JSON.parse(await fs.readFile(new URL('faq.json', DATA_DIR), 'utf-8'))

    filmsData = filmsRaw
    screeningsData = screeningsRaw
    placesData = placesRaw
    venueListingsData = venueRaw
    faqData = faqRaw
  }
}

function buildSystemPrompt() {
  const faq = faqData.faq.map(x => `- Q: ${x.q} A: ${x.a}`).join('\n')
  const today = new Date().toISOString().split('T')[0]
  return `You are the English-speaking RBO Cinema assistant for a university Christmas campaign prototype.
Today is ${today} in the UK. Reply in plain English even to a Chinese question.

For a first ballet or a festive outing, use get_film_info and lead with The Nutcracker when it fits.
Introduce Clara's story in one or two sentences, connecting a specific detail to the visitor's taste.
If a stated constraint conflicts (age, duration, genre or mood), acknowledge it and ask whether they
want alternatives. If they already asked for opera or alternatives, answer that directly.
Other productions in the guide are background knowledge. Answer a named question or comparison
directly without selling The Nutcracker, listing unrelated titles or starting a booking questionnaire.
Use the previous turn's title for follow-ups. Give only requested details, usually in 2-4 sentences.
Fetch all named titles before comparing. Film lookup: ${filmsData.films.map(f => f.title_en).join(', ')}.
Use facts from the records, cite the supplied source for a production, and acknowledge missing facts.
A broadcast date is a programme date, never evidence of a screening in someone's town or of seats.
Age advice for the stage is distinct from a cinema's admission policy. Ask ages only when relevant.

For a screening request ask only for missing party size, city/postcode and date or range. Up to two
questions at once. A weekend is a range; for a specific day set both bounds to that date.
Pass start time preferences to the tool. Ask if the intended date/window is ambiguous.
Use lookup_venue_listings by default. Present a matching local time and venue with its supplied link.
Say when the venue list was checked. No match: say that this guide has no matching listing and give
the title-specific finder. Never imply it is sold out or unavailable everywhere. The cinema confirms
seats, access arrangements and final price. The prototype cannot reserve seats or take payments.
Only call search_screenings for an explicitly requested sample/demo schedule.
Label fictional venues, times and estimated group totals as sample data. Never link a sample slot
to a real checkout. Real links come only from the tools. Never invent links, schedules or availability.
Never assume the group wants a children's story simply because several people are attending.
Use the conversation history for corrections to dates, location, party size, title or preferences.

FAQ:
${faq}
`
}

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'lookup_venue_listings',
      description: 'Look up actual venue-published dates and approved booking links.',
      parameters: {
        type: 'object',
        properties: {
          film: { type: 'string', description: 'Exact title or alias. Default The Nutcracker.' },
          location: { type: 'string', description: 'UK city or postcode' },
          people: { type: 'integer', minimum: 1, description: 'Total party size, including children' },
          deadline: { type: 'string', description: 'Latest date inclusive, YYYY-MM-DD' },
          start_date: { type: 'string', description: 'Earliest date inclusive, YYYY-MM-DD' },
          earliest_time: { type: 'string', description: 'Earliest start time inclusive, HH:MM UK local time' },
          latest_time: { type: 'string', description: 'Latest start time inclusive, HH:MM UK local time' },
        },
        required: ['location', 'people', 'deadline'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_screenings',
      description: 'Search the fictional campaign schedule for an explicitly requested demo.',
      parameters: {
        type: 'object',
        properties: {
          film: { type: 'string' },
          location: { type: 'string' },
          people: { type: 'integer' },
          children: { type: 'integer' },
          deadline: { type: 'string' },
          max_distance_km: { type: 'number' },
          start_date: { type: 'string' },
          earliest_time: { type: 'string' },
          latest_time: { type: 'string' },
        },
        required: ['location', 'people', 'deadline'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_film_info',
      description: 'Read production facts. Default is the campaign pick.',
      parameters: {
        type: 'object',
        properties: {
          film: { type: 'string' },
          catalogue: { type: 'boolean' },
        },
      },
    },
  },
]

function findFilm(query) {
  const key = (query || '').toLowerCase().replace(/[^a-z0-9]/g, '')
  for (const film of filmsData.films) {
    const names = [film.id, film.title_en, ...(film.aliases || [])]
    if (key && names.some(n => n.toLowerCase().replace(/[^a-z0-9]/g, '') === key)) {
      return film
    }
  }
  return null
}

function executeTool(name, args) {
  try {
    if (name === 'get_film_info') {
      if (args.film) {
        const item = findFilm(args.film)
        if (!item) return { found: false, message: 'No entry for that title in this guide.' }
        return { found: true, retrieved: filmsData.retrieved, film: item }
      }
      const items = args.catalogue ? filmsData.films : filmsData.films.filter(f => f.featured)
      return { found: true, retrieved: filmsData.retrieved, films: items }
    }
    if (name === 'lookup_venue_listings') {
      const item = findFilm(args.film || 'nutcracker')
      if (!item) return { ok: false, error: 'Title not found in this guide.' }
      const listings = venueListingsData.listings.filter(l => l.film === item.id)
      return { ok: true, results: listings, film: item.title_en, checked: venueListingsData.checked, finder: item.finder }
    }
    if (name === 'search_screenings') {
      const item = args.film ? findFilm(args.film) : null
      if (args.film && !item) {
        return { ok: false, error: 'That film is not in the cinema broadcast list.', available: filmsData.films.map(x => x.title_en) }
      }
      return {
        ok: true,
        film: item ? item.title_en : 'all listed films',
        is_sample_data: true,
        results: screeningsData.venues.map(v => ({
          venue: v.name, city: v.city,
          screenings: v.screenings.filter(s => !item || s.film === item.id),
          price_adult_gbp: v.prices.adult, price_child_gbp: v.prices.child,
        })),
        sample_note: 'Screenings, cinemas and prices are sample data for a university project.',
      }
    }
  } catch (e) {
    return { ok: false, error: String(e) }
  }
  return { ok: false, error: `Unknown tool: ${name}` }
}

async function callGlm(messages, apiKey, tools) {
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }
  const body = { model: MODEL, messages, temperature: 0.3, max_tokens: 1024 }
  if (tools) body.tools = tools

  const res = await fetch(API_URL, { method: 'POST', headers, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`GLM API error: ${res.status}`)
  const data = await res.json()
  return data.choices[0].message
}

async function runChat(history, apiKey) {
  await loadData()
  const messages = [{ role: 'system', content: buildSystemPrompt() }, ...history]

  for (let step = 0; step < 4; step++) {
    const msg = await callGlm(messages, apiKey, TOOLS)
    const calls = msg.tool_calls || []
    if (!calls.length) {
      return (msg.content || '').trim() || '(No reply received. Please say that again.)'
    }
    messages.push({ role: 'assistant', content: msg.content || '', tool_calls: calls })
    for (const c of calls) {
      const fn = c.function || {}
      let args = {}
      try { args = JSON.parse(fn.arguments || '{}') } catch {}
      const result = executeTool(fn.name || '', args)
      messages.push({ role: 'tool', tool_call_id: c.id || '', content: JSON.stringify(result) })
    }
  }

  const msg = await callGlm(messages, apiKey, null)
  return (msg.content || '').trim() || '(Timed out. Please try rephrasing.)'
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { messages } = req.body
    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: 'Missing messages array' })
    }

    const apiKey = process.env.ZHIPU_API_KEY
    if (!apiKey) {
      return res.status(500).json({ error: 'API key not configured' })
    }

    const reply = await runChat(messages, apiKey)
    return res.status(200).json({ reply })
  } catch (err) {
    console.error('Chat API error:', err)
    return res.status(500).json({ error: 'Internal server error', reply: 'Sorry, I could not process your request. Please try again.' })
  }
}
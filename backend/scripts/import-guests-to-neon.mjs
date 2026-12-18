import 'dotenv/config'
import { Pool } from 'pg'
import XLSX from 'xlsx'

function readRoster(filePath, expectedGender) {
  const workbook = XLSX.readFile(filePath)
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) throw new Error(`No worksheet found in ${filePath}`)
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' })
  return rows.map((row, index) => {
    const guest = {
      fullName: String(row.Name ?? '').trim(),
      gender: String(row.Gender ?? '').trim().toUpperCase(),
      who: String(row.Who ?? '').trim(),
    }
    if (!guest.fullName || guest.fullName.length > 160) {
      throw new Error(`${filePath}, row ${index + 2}: Name is missing or too long.`)
    }
    if (guest.gender !== 'M' && guest.gender !== 'F') {
      throw new Error(`${filePath}, row ${index + 2}: Gender must be M or F.`)
    }
    if (expectedGender && guest.gender !== expectedGender) {
      throw new Error(`${filePath}, row ${index + 2}: Expected gender ${expectedGender}.`)
    }
    if (!guest.who || guest.who.length > 160) {
      throw new Error(`${filePath}, row ${index + 2}: Who is missing or too long.`)
    }
    return guest
  })
}

const connectionString = process.env.NEON_DATABASE_URL
if (!connectionString) throw new Error('Set NEON_DATABASE_URL before running this import.')
const [maleRosterPath, femaleRosterPath, mode] = process.argv.slice(2)
if (!maleRosterPath || !femaleRosterPath || (mode && mode !== '--replace')) {
  throw new Error(
    'Usage: node scripts/import-guests-to-neon.mjs <male-roster.xlsx> <female-roster.xlsx> [--replace]',
  )
}

const replace = mode === '--replace'
const maleGuests = readRoster(maleRosterPath, replace ? 'M' : undefined)
const femaleGuests = readRoster(femaleRosterPath, replace ? 'F' : undefined)
if (replace && (!maleGuests.length || !femaleGuests.length)) {
  throw new Error('Replace import requires non-empty male and female rosters.')
}
const guests = [
  ...maleGuests,
  ...femaleGuests,
]
const pool = new Pool({ connectionString, max: 1 })
const client = await pool.connect()

try {
  await client.query('BEGIN')
  let removed = 0
  if (replace) {
    const result = await client.query('DELETE FROM remote_guests')
    removed = result.rowCount ?? 0
  }

  let inserted = 0
  for (let offset = 0; offset < guests.length; offset += 500) {
    const batch = guests.slice(offset, offset + 500)
    const values = []
    const placeholders = batch.map((guest, index) => {
      const base = index * 3
      values.push(guest.fullName, guest.gender, guest.who)
      return `($${base + 1}, $${base + 2}, $${base + 3})`
    })
    const result = await client.query(
      `INSERT INTO remote_guests (full_name, gender, who)
       VALUES ${placeholders.join(', ')}
       ON CONFLICT DO NOTHING`,
      values,
    )
    inserted += result.rowCount ?? 0
  }
  const counts = await client.query(
    'SELECT gender, COUNT(*)::int AS count FROM remote_guests GROUP BY gender ORDER BY gender',
  )
  await client.query('COMMIT')
  const countSummary = counts.rows.map(({ gender, count }) => `${gender}: ${count}`).join(', ')
  if (replace) {
    console.log(`Replaced ${removed} guest rows. Imported ${inserted}; ${guests.length - inserted} duplicates skipped.`)
  } else {
    console.log(`Imported ${inserted} new guests; ${guests.length - inserted} duplicate entries were skipped.`)
  }
  console.log(`Neon guest counts: ${countSummary || 'no guests'}`)
} catch (error) {
  await client.query('ROLLBACK')
  throw error
} finally {
  client.release()
  await pool.end()
}

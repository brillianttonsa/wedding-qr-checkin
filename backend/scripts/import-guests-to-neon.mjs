import 'dotenv/config'
import { Pool } from 'pg'
import XLSX from 'xlsx'

function readRoster(filePath) {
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
    if (!guest.who || guest.who.length > 160) {
      throw new Error(`${filePath}, row ${index + 2}: Who is missing or too long.`)
    }
    return guest
  })
}

const connectionString = "postgresql://neondb_owner:npg_Vxbm5vsyqK3S@ep-damp-cake-bjhmlajv-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
if (!connectionString) throw new Error('Set NEON_DATABASE_URL before running this import.')
if (process.argv.length !== 4) {
  throw new Error('Usage: node scripts/import-guests-to-neon.mjs <male-roster.xlsx> <female-roster.xlsx>')
}

const guests = [
  ...readRoster(process.argv[2]),
  ...readRoster(process.argv[3]),
]
const pool = new Pool({ connectionString, max: 1 })
const client = await pool.connect()

try {
  await client.query('BEGIN')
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
  await client.query('COMMIT')
  console.log(`Imported ${inserted} new guests; ${guests.length - inserted} duplicate entries were skipped.`)
} catch (error) {
  await client.query('ROLLBACK')
  throw error
} finally {
  client.release()
  await pool.end()
}

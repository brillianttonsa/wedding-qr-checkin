import { neon } from '@neondatabase/serverless'
import bcrypt from 'bcryptjs'

function readHiddenInput(label) {
  const input = process.stdin
  if (!input.isTTY || typeof input.setRawMode !== 'function') {
    throw new Error('Run this script in an interactive terminal.')
  }

  return new Promise((resolve, reject) => {
    let value = ''
    process.stdout.write(label)
    input.setRawMode(true)
    input.resume()
    const finish = (error) => {
      input.removeListener('data', onData)
      input.setRawMode(false)
      input.pause()
      process.stdout.write('\n')
      if (error) reject(error)
      else resolve(value)
    }
    const onData = (chunk) => {
      for (const character of chunk.toString()) {
        if (character === '\u0003') return finish(new Error('Cancelled.'))
        if (character === '\r' || character === '\n') return finish()
        if (character === '\u007f' || character === '\b') {
          value = value.slice(0, -1)
          continue
        }
        value += character
      }
    }
    input.on('data', onData)
  })
}

const connectionString = "postgresql://neondb_owner:npg_Vxbm5vsyqK3S@ep-damp-cake-bjhmlajv-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
if (!connectionString) {
  throw new Error('Set NEON_DATABASE_URL in the environment before running this script.')
}

const pin = String(await readHiddenInput('Shared guard PIN (6–12 digits): '))
const confirmation = String(await readHiddenInput('Confirm PIN: '))
if (!/^\d{6,12}$/.test(pin)) {
  throw new Error('The guard PIN must contain 6–12 digits.')
}
if (pin !== confirmation) throw new Error('PINs do not match.')

const sql = neon(connectionString)
const passwordHash = await bcrypt.hash(pin, 12)
await sql`
  INSERT INTO remote_guards (username, password_hash, role, is_active)
  VALUES ('shared_guard', ${passwordHash}, 'GUARD', TRUE)
  ON CONFLICT (username) DO UPDATE
  SET password_hash = EXCLUDED.password_hash,
      role = EXCLUDED.role,
      is_active = TRUE
`
console.log('Shared guard PIN saved to Neon.')

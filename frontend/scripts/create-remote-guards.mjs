import { neon } from '@neondatabase/serverless'
import bcrypt from 'bcryptjs'

function readInput(label, hidden = false) {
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
        if (!hidden) process.stdout.write(character)
      }
    }
    input.on('data', onData)
  })
}

const connectionString = "postgresql://neondb_owner:npg_Vxbm5vsyqK3S@ep-damp-cake-bjhmlajv-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
if (!connectionString) throw new Error('Set NEON_DATABASE_URL in this terminal environment.')
const sql = neon(connectionString)

async function createAccount(label, defaultUsername, role) {
  const enteredUsername = String(await readInput(`${label} username [${defaultUsername}]: `)).trim()
  const username = (enteredUsername || defaultUsername).toLowerCase()
  if (!/^[a-z0-9._-]{1,80}$/.test(username)) throw new Error('Usernames may contain letters, numbers, dots, underscores, and hyphens.')

  const password = String(await readInput('Password (hidden): ', true))
  const confirmation = String(await readInput('Confirm password (hidden): ', true))
  const passwordBytes = Buffer.byteLength(password, 'utf8')
  if (password.length < 12 || passwordBytes > 72) {
    throw new Error('Use a password of at least 12 characters and no more than 72 UTF-8 bytes.')
  }
  if (password !== confirmation) throw new Error('Passwords do not match.')

  const passwordHash = await bcrypt.hash(password, 12)
  await sql`
    INSERT INTO remote_guards (username, password_hash, role, is_active)
    VALUES (${username}, ${passwordHash}, ${role}, TRUE)
    ON CONFLICT (username) DO UPDATE
    SET password_hash = EXCLUDED.password_hash,
        role = EXCLUDED.role,
        is_active = TRUE
  `
  console.log(`Saved remote guard account: ${username}`)
}

for (let index = 1; index <= 4; index += 1) {
  await createAccount(`Guard ${index}`, `guard${index}`, 'GUARD')
}
await createAccount('Remote admin', 'admin', 'ADMIN')
console.log('Four guard accounts and one remote admin account are ready.')

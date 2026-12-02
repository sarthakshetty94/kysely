import { type Kysely, sql, type JSONColumnType } from '../index.js'
import type { Database } from '../shared.js'
import { expectError } from 'tsd'

async function testJsonContainmentOperators(db: Kysely<Database>) {
  const db2 = db.withTables<{
    asset_meta: {
      asset_id: number
      metadata: JSONColumnType<{
        camera: string
        lens: string
        settings: {
          iso: number
          aperture: number
        }
      }>
    }
  }>()

  // The issue's example: a partial document is accepted for `@>`.
  await db2
    .selectFrom('asset_meta')
    .select('asset_id')
    .where('metadata', '@>', { camera: 'X100' })
    .execute()

  // A deep partial document is accepted for `@>`.
  await db2
    .selectFrom('asset_meta')
    .select('asset_id')
    .where('metadata', '@>', { settings: { iso: 100 } })
    .execute()

  // A full document is still accepted for `@>`.
  await db2
    .selectFrom('asset_meta')
    .select('asset_id')
    .where('metadata', '@>', {
      camera: 'X100',
      lens: '50mm',
      settings: { iso: 100, aperture: 2.8 },
    })
    .execute()

  // `<@` accepts a partial document too.
  await db2
    .selectFrom('asset_meta')
    .select('asset_id')
    .where('metadata', '<@', { camera: 'X100' })
    .execute()

  // `?`, `?|` and `?&` accept a key or a list of keys.
  await db2
    .selectFrom('asset_meta')
    .select('asset_id')
    .where('metadata', '?', 'camera')
    .where('metadata', '?|', ['camera', 'lens'])
    .where('metadata', '?&', ['camera', 'lens'])
    .execute()

  await db2
    .selectFrom('asset_meta')
    .select('asset_id')
    .where('metadata', '?', ['camera'])
    .execute()

  // A raw expression returning a partial document is accepted for `@>`.
  await db2
    .selectFrom('asset_meta')
    .select('asset_id')
    .where('metadata', '@>', sql<{ camera: string }>`'{"camera": "X100"}'`)
    .execute()

  // The expression builder form works too.
  await db2
    .selectFrom('asset_meta')
    .select('asset_id')
    .where((eb) => eb('metadata', '@>', { camera: 'X100' }))
    .execute()

  // Unknown keys are still rejected for `@>`.
  expectError(
    db2
      .selectFrom('asset_meta')
      .select('asset_id')
      .where('metadata', '@>', { unknown_key: 1 }),
  )

  // Wrong value types are still rejected for `@>`, including nested ones.
  expectError(
    db2
      .selectFrom('asset_meta')
      .select('asset_id')
      .where('metadata', '@>', { camera: 1 }),
  )

  expectError(
    db2
      .selectFrom('asset_meta')
      .select('asset_id')
      .where('metadata', '@>', { settings: { iso: 'high' } }),
  )

  // Non-string operands are rejected for the key-existence operators.
  expectError(
    db2.selectFrom('asset_meta').select('asset_id').where('metadata', '?', 1),
  )

  expectError(
    db2
      .selectFrom('asset_meta')
      .select('asset_id')
      .where('metadata', '?|', [1]),
  )

  // `=` still requires a full document: a partial is rejected.
  expectError(
    db2
      .selectFrom('asset_meta')
      .select('asset_id')
      .where('metadata', '=', { camera: 'X100' }),
  )

  await db2
    .selectFrom('asset_meta')
    .select('asset_id')
    .where('metadata', '=', {
      camera: 'X100',
      lens: '50mm',
      settings: { iso: 100, aperture: 2.8 },
    })
    .execute()

  // update/delete where clauses accept partial documents too.
  await db2
    .updateTable('asset_meta')
    .set({ metadata: '{}' })
    .where('metadata', '@>', { camera: 'X100' })
    .execute()

  await db2
    .deleteFrom('asset_meta')
    .where('metadata', '@>', { camera: 'X100' })
    .execute()
}

async function testJsonContainmentOnSharedJsonColumns(db: Kysely<Database>) {
  // A JSON array column: `@>` accepts an array of partial items,
  // and `?` accepts a key.
  await db
    .selectFrom('person_metadata')
    .select('id')
    .where('nicknames', '@>', ['a'])
    .where('nicknames', '?', 'a')
    .execute()

  await db
    .selectFrom('person_metadata')
    .select('id')
    .where('experience', '@>', [{ establishment: 'x' }])
    .where('experience', '@>', [{}])
    .execute()

  expectError(
    db
      .selectFrom('person_metadata')
      .select('id')
      .where('experience', '@>', [{ wrong: 1 }]),
  )

  // A nested object column: deep partials are accepted.
  await db
    .selectFrom('person_metadata')
    .select('id')
    .where('profile', '@>', { auth: { roles: ['admin'] } })
    .where('profile', '@>', { auth: { last_login: { device: 'x' } } })
    .execute()

  expectError(
    db
      .selectFrom('person_metadata')
      .select('id')
      .where('profile', '@>', { auth: { roles: 'admin' } }),
  )

  // A JSON object column: `@>` accepts a subset of its keys.
  await db
    .selectFrom('person_metadata')
    .select('id')
    .where('website', '@>', { url: 'https://example.com' })
    .where('website', '?', 'url')
    .execute()
}

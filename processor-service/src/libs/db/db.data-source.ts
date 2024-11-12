import { join } from 'path'
import { DataSource } from 'typeorm'

// This file is required by typeorm to create migrations, it does not fullfil any other purpose
// Since we are using sqlite for development, and postgres for production, we need to have two data sources
// How to use the file:
// 1. for postgres:
//       set AppDataSource to postgres
//    for sqlite:
//       set AppDataSource to sqlite
// 2. run `npm run typeorm:migration:generate` to generate a migration
// 3. Merge the generated migrations to execute conditionally logic for postgres or sqlite

const _postgres = new DataSource({
  type: 'postgres',
  host: 'localhost',
  port: 5432,
  username: 'postgres',
  password: 'postgres',
  database: 'postgres',
  migrations: ['src/libs/db/migrations/*.ts'],
  synchronize: false,
  entities: [join(__dirname, '../../', '**', '*.entity.{ts,js}')]
})

const sqlite = new DataSource({
  type: 'sqlite',
  database: ':memory:',
  entities: [join(__dirname, '../../', '**', '*.entity.{ts,js}')]
})

export const AppDataSource = sqlite

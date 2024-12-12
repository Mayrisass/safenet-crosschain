import { join } from 'path'
import { DataSource } from 'typeorm'

// This file is required by typeorm to create migrations, it does not fulfill any other purpose
// How to use the file:
// 1. for postgres:
//       set AppDataSource to postgres
// 2. run `npm run typeorm:migration:generate` to generate a migration

const postgres = new DataSource({
  type: 'postgres',
  host: 'localhost',
  port: 5435,
  username: 'postgres',
  password: 'postgres',
  database: 'postgres',
  migrations: ['src/libs/db/migrations/*.ts'],
  synchronize: false,
  entities: [join(__dirname, '../../', '**', '*.entity.{ts,js}')]
})

export const AppDataSource = postgres

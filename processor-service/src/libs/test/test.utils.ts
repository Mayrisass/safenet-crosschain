import { ConfigModuleOptions } from '@nestjs/config'
import { TypeOrmModuleOptions } from '@nestjs/typeorm'
import '../utils'

export const TEST_DB_CONFIG: TypeOrmModuleOptions = {
  type: 'sqlite',
  database: ':memory:',
  autoLoadEntities: true,
  synchronize: true,
  dropSchema: true,
  logging: false
}

export const TEST_CONFIG: ConfigModuleOptions = {
  isGlobal: true,
  envFilePath: '.env.test'
}

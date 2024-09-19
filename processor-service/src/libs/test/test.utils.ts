import { ConfigModuleOptions } from '@nestjs/config'
import { TypeOrmModuleOptions } from '@nestjs/typeorm'

export const TEST_DB_CONFIG: TypeOrmModuleOptions = {
  type: 'sqlite',
  database: ':memory:',
  autoLoadEntities: true,
  synchronize: true,
  dropSchema: true
}

export const TEST_CONFIG: ConfigModuleOptions = {
  isGlobal: true,
  envFilePath: '.env.test'
}

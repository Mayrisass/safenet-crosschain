import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { Logger as PinoLogger } from 'nestjs-pino'
import { ConfigService } from '@nestjs/config'
import { Logger as NestLogger } from '@nestjs/common'

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true })

  const configService = app.get(ConfigService)
  const nodeEnv = configService.get<string>('NODE_ENV')

  // Configure logger
  const logger =
    nodeEnv === 'development' ? new NestLogger() : app.get<PinoLogger>(PinoLogger)
  app.useLogger(logger)

  // Launch
  const port = configService.get<number>('PORT')
  await app.listen(port)

  logger.log(`Server is ready on port ${port}`)
}
bootstrap()

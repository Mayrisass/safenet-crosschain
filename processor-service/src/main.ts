import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { Logger as PinoLogger } from 'nestjs-pino'
import { ConfigService } from '@nestjs/config'
import { Logger as NestLogger } from '@nestjs/common'
import './libs/utils'

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true })

  const configService = app.get(ConfigService)
  const nodeEnv = configService.getOrThrow<string>('NODE_ENV')

  // Enable CORS for development
  if (nodeEnv === 'development') {
    app.enableCors()
  }

  // Configure logger
  const logger = nodeEnv === 'development' ? new NestLogger() : app.get<PinoLogger>(PinoLogger)
  app.useLogger(logger)

  // CORS
  app.enableCors({
    origin: configService.get<string[]>('CORS_ORIGINS')
  })

  // Launch
  const port = configService.getOrThrow<number>('PORT')
  await app.listen(port)

  logger.log(`Server is ready on port ${port}`)
}

bootstrap()

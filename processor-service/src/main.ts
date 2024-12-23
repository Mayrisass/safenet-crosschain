import { Logger as NestLogger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { NestExpressApplication } from '@nestjs/platform-express'
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger'
// Keep this import so the patch to BigInt is applied (JS "executes" the file when imported)
import '@safe-global/safenet-nestjs-shared/dist/utils/bigint-to-string'
import { Logger as PinoLogger } from 'nestjs-pino'
import { join } from 'path'

import { AppModule } from './app.module'
import { GlobalExceptionFilter } from './libs/filter/globalexception.filter'

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true })

  const configService = app.get(ConfigService)
  const nodeEnv = configService.getOrThrow<string>('node_env')

  // Configure logger
  const logger = nodeEnv === 'development' ? new NestLogger() : app.get<PinoLogger>(PinoLogger)
  app.useLogger(logger)

  // Filters
  app.useGlobalFilters(new GlobalExceptionFilter())

  // Process-level exception handlers
  process.on('uncaughtException', (error) => {
    logger.error({ msg: `Uncaught Exception: ${error.message}`, stack: error.stack })
  })
  process.on('unhandledRejection', (reason, _promise) => {
    logger.error({ msg: `Unhandled Rejection: ${reason}` })
  })

  // CORS
  app.enableCors({
    origin: configService.get<string[]>('cors.origins')
  })

  // API
  app.setGlobalPrefix('api/v1')

  // Swagger
  const config = new DocumentBuilder()
    .setTitle('Safenet Processor Service')
    .setVersion(process.env.APPLICATION_VERSION ?? '')
    .build()
  const document = SwaggerModule.createDocument(app, config)
  SwaggerModule.setup('api', app, document)

  // MVC
  app.useStaticAssets(join(__dirname, '..', 'public/assets'))
  app.setBaseViewsDir(join(__dirname, '..', 'public/views'))
  app.setViewEngine('hbs')

  // Launch
  const port = configService.getOrThrow<number>('port')
  await app.listen(port)

  logger.log(`Server is ready on port ${port}`)
}

bootstrap()

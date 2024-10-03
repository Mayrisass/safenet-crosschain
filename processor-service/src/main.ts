import { NestFactory } from '@nestjs/core'
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger'
import { AppModule } from './app.module'
import { Logger as PinoLogger } from 'nestjs-pino'
import { ConfigService } from '@nestjs/config'
import { Logger as NestLogger } from '@nestjs/common'
import './libs/utils'

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true })

  const configService = app.get(ConfigService)
  const nodeEnv = configService.getOrThrow<string>('NODE_ENV')

  // Configure logger
  const logger = nodeEnv === 'development' ? new NestLogger() : app.get<PinoLogger>(PinoLogger)
  app.useLogger(logger)

  // CORS
  app.enableCors({
    origin: configService.get<string[]>('CORS_ORIGINS')
  })

  // Swagger
  const config = new DocumentBuilder()
    .setTitle('Safenet Processor Service')
    .setVersion('0.0.1')
    .addTag('safenet')
    .build()
  const document = SwaggerModule.createDocument(app, config)
  SwaggerModule.setup('api', app, document)

  // Launch
  const port = configService.getOrThrow<number>('PORT')
  await app.listen(port)

  logger.log(`Server is ready on port ${port}`)
}

bootstrap()

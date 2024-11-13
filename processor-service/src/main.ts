import { NestFactory } from '@nestjs/core'
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger'
import { AppModule } from './app.module'
import { Logger as PinoLogger } from 'nestjs-pino'
import { ConfigService } from '@nestjs/config'
import { Logger as NestLogger } from '@nestjs/common'
import { join } from 'path'
import { NestExpressApplication } from '@nestjs/platform-express'
import { version } from '../package.json'

// Keep this import so the patch to BigInt is applied (JS "executes" the file when imported)
import './libs/utils'

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule)

  const configService = app.get(ConfigService)
  const nodeEnv = configService.getOrThrow<string>('node_env')

  // Configure logger
  const logger = nodeEnv === 'development' ? new NestLogger() : app.get<PinoLogger>(PinoLogger)
  app.useLogger(logger)

  // CORS
  app.enableCors({
    origin: configService.get<string[]>('cors.origins')
  })

  // API
  app.setGlobalPrefix('api/v1')

  // Swagger
  const config = new DocumentBuilder().setTitle('Safenet Processor Service').setVersion(version).addTag('toto').build()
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

import { Controller, Get, HttpStatus, INestApplication, UseGuards } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import { TestingModule } from '@nestjs/testing'
import supertest from 'supertest'

import { TestConfigModule } from '../test/test-config.module'
import { BasicAuthGuard } from './guard.basicauth'

@Controller('test')
class TestController {
  @Get()
  @UseGuards(BasicAuthGuard)
  testEndpoint() {
    return { message: 'Access granted' }
  }
}

describe('BasicAuthGuard', () => {
  let app: INestApplication
  let configService: ConfigService

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [TestConfigModule],
      controllers: [TestController],
      providers: []
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    configService = app.get<ConfigService>(ConfigService)
  })

  afterEach(async () => {
    await app.close()
  })

  it('should allow access with valid credentials', async () => {
    const validAuthHeader = `Basic ${Buffer.from('testUser:testPass').toString('base64')}`
    await supertest(app.getHttpServer())
      .get('/test')
      .set('Authorization', validAuthHeader)
      .expect(HttpStatus.OK)
      .expect({ message: 'Access granted' })
  })

  it('should deny access with invalid credentials', async () => {
    const invalidAuthHeader = `Basic ${Buffer.from('invalidUser:invalidPass').toString('base64')}`
    await supertest(app.getHttpServer())
      .get('/test')
      .set('Authorization', invalidAuthHeader)
      .expect(HttpStatus.UNAUTHORIZED)
  })

  it('should deny access when the authorization header is missing', async () => {
    await supertest(app.getHttpServer()).get('/test').expect(HttpStatus.UNAUTHORIZED)
  })

  it('should deny access when the authorization header is malformed', async () => {
    await supertest(app.getHttpServer())
      .get('/test')
      .set('Authorization', 'Bearer someToken')
      .expect(HttpStatus.UNAUTHORIZED)
  })

  it('should allow access when basic auth is disabled', async () => {
    // Mock the ConfigService to disable basic auth
    jest.spyOn(configService, 'getOrThrow').mockImplementation((key) => {
      if (key === 'basic_auth.enabled') return false
      return configService.getOrThrow!(key)
    })

    await supertest(app.getHttpServer()).get('/test').expect(HttpStatus.OK).expect({ message: 'Access granted' })
  })
})

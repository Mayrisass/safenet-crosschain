import { Test, TestingModule } from '@nestjs/testing'
import { HttpStatus, INestApplication } from '@nestjs/common'
import * as request from 'supertest'
import { AppModule } from '../src/app.module'
import { ConfigModule } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { TEST_CONFIG, TEST_DB_CONFIG } from '../src/libs/test/test.utils'

describe('AppController (e2e)', () => {
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(TEST_CONFIG),
        TypeOrmModule.forRoot(TEST_DB_CONFIG),
        AppModule
      ]
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()
  })

  it('/sample (GET)', () => {
    return request(app.getHttpServer())
      .get('/sample')
      .expect(HttpStatus.OK)
      .expect('Hello World!')
  })

  it('/sample/log (GET)', () => {
    const message = 'hey'
    return request(app.getHttpServer())
      .get('/sample/log')
      .query({ message })
      .expect(HttpStatus.OK)
      .expect(message)
  })

  it('/sample/config/PORT (GET)', () => {
    return request(app.getHttpServer())
      .get('/sample/config/PORT')
      .expect(HttpStatus.OK)
      .expect('3000')
  })

  it('/sample/message (GET)', () => {
    return request(app.getHttpServer())
      .get('/sample/message')
      .expect(HttpStatus.OK)
      .expect([])
  })

  it('/sample/message (POST)', async () => {
    const message = 'hey'

    const postResp = await request(app.getHttpServer())
      .post('/sample/message')
      .send({ message })
    expect(postResp.status).toEqual(HttpStatus.CREATED)
    expect(postResp.body.message).toEqual(message)

    const getResp = await request(app.getHttpServer()).get('/sample/message')
    expect(getResp.status).toEqual(HttpStatus.OK)
    expect(getResp.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message,
          id: expect.any(Number)
        })
      ])
    )
  })

  it('/sample/message (POST) fail', async () => {
    const message = 'hey'

    await request(app.getHttpServer())
      .post('/sample/message')
      .send({ invalidProp: message })
      .expect(HttpStatus.BAD_REQUEST)
      .expect({ message: 'Validation failed', error: 'Bad Request', statusCode: 400 })
  })
})

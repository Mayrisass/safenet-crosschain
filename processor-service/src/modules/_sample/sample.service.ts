import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { SampleEntity } from './entities/sample.entity'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'

@Injectable()
export class SampleService {
  private logger: Logger = new Logger(SampleService.name)

  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService,
    @InjectRepository(SampleEntity)
    private sampleRepository: Repository<SampleEntity>
  ) {}

  log(message: string): void {
    this.logger.log({ type: 'log', message })
    this.logger.error({ type: 'error', message })
    this.logger.warn({ type: 'warn', message })
    this.logger.debug({ type: 'debug', message })
  }

  getConfig(key: string): string {
    return this.configService.getOrThrow<string>(key)
  }

  async addMessage(message: string): Promise<SampleEntity> {
    this.logger.log(`Adding message ${message}`)
    const entity = this.sampleRepository.save({ message })
    return entity
  }

  async readMessages(): Promise<SampleEntity[]> {
    return this.sampleRepository.find()
  }
}

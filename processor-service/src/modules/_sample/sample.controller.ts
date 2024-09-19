import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  UsePipes
} from '@nestjs/common'
import { SampleService } from './sample.service'
import { SampleEntity } from './entities/sample.entity'
import { CreateSampleDTO, createSampleDTOSchema } from './dto/create-sample.dto'
import { ZodValidationPipe } from '../../libs/validation/zod.validation.pipeline'

@Controller('sample')
export class SampleController {
  constructor(
    @Inject(SampleService)
    private readonly sampleService: SampleService
  ) {}

  @Get('/')
  hello(): string {
    return 'Hello World!'
  }

  @Get('/log')
  log(@Query('message') message: string): string {
    this.sampleService.log(message)
    return message
  }

  @Get('/config/:key')
  getConfig(@Param('key') key: string): string {
    return this.sampleService.getConfig(key)
  }

  @Post('/message')
  @UsePipes(new ZodValidationPipe(createSampleDTOSchema))
  async addMessage(@Body() body: CreateSampleDTO): Promise<SampleEntity> {
    return this.sampleService.addMessage(body.message)
  }

  @Get('/message')
  async readMessages(): Promise<SampleEntity[]> {
    return this.sampleService.readMessages()
  }
}

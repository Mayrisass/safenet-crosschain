import { Module } from '@nestjs/common'
import { SampleEntity } from './entities/sample.entity'
import { TypeOrmModule } from '@nestjs/typeorm'
import { SampleService } from './sample.service'
import { SampleController } from './sample.controller'

@Module({
  imports: [TypeOrmModule.forFeature([SampleEntity])],
  providers: [SampleService],
  controllers: [SampleController],
  exports: []
})
export class SampleModule {}

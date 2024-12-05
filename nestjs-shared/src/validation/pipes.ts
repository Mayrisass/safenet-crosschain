import { Injectable, PipeTransform } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { zc } from './zod.custom'
import { ZodValidationError } from './zod.error'

@Injectable()
export class ChainIdPipe implements PipeTransform {
  constructor(private configService: ConfigService) {}

  transform(value: any) {
    const chains = this.configService.getOrThrow('chains')
    const validator = zc.allowedNumberValues(chains, 'Invalid chain ID. Supported chains: ' + chains.join(', '))

    const { success, error, data } = validator.safeParse(value)
    if (!success) {
      throw new ZodValidationError(error)
    }

    return data
  }
}

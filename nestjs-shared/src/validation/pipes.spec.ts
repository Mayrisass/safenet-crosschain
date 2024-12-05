import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'

import { ChainIdPipe } from './pipes'
import { ZodValidationError } from './zod.error'

describe('ChainIdPipe', () => {
  let pipe: ChainIdPipe
  let configService: ConfigService

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [ChainIdPipe, ConfigService]
    }).compile()

    pipe = module.get<ChainIdPipe>(ChainIdPipe)
    configService = module.get<ConfigService>(ConfigService)

    jest.spyOn(configService, 'getOrThrow').mockReturnValue([1, 137, 42161])
  })

  it('should be defined', () => {
    expect(pipe).toBeDefined()
  })

  it('should transform valid chain ID', () => {
    expect(pipe.transform(137)).toBe(137)
    expect(pipe.transform('137')).toBe(137) // Tests string input conversion
  })

  it('should throw ZodValidationError for unsupported chain ID', () => {
    expect(() => pipe.transform(999)).toThrow(ZodValidationError)
  })

  it('should throw ZodValidationError for invalid input type', () => {
    expect(() => pipe.transform(null)).toThrow(ZodValidationError)
    expect(() => pipe.transform(undefined)).toThrow(ZodValidationError)
    expect(() => pipe.transform({})).toThrow(ZodValidationError)
  })

  it('should use chain IDs from config service', () => {
    const customChains = [10, 100]
    jest.spyOn(configService, 'getOrThrow').mockReturnValue(customChains)

    expect(pipe.transform(10)).toBe(10)
    expect(() => pipe.transform(137)).toThrow(ZodValidationError)

    expect(configService.getOrThrow).toHaveBeenCalledWith('chains')
  })
})

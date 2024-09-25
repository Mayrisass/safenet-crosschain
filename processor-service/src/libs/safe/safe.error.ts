import { HttpException, HttpStatus } from '@nestjs/common'
import { Address } from 'viem'

export class SafeNotDeployedError extends HttpException {
  constructor(chainId: number, safe: Address) {
    super(`Safe ${safe} not deployed on chain ${chainId}`, HttpStatus.BAD_REQUEST)
  }
}

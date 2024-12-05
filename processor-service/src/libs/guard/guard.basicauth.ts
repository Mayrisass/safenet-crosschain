import { Injectable, CanActivate, ExecutionContext, UnauthorizedException, Inject } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

/**
 * Basic authentication guard for Controller endpoints
 * usage: @UseGuards(BasicAuthGuard)
 */
@Injectable()
export class BasicAuthGuard implements CanActivate {
  private readonly authorization: string

  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService
  ) {
    const username = configService.getOrThrow('basic_auth.username')
    const password = configService.getOrThrow('basic_auth.password')
    this.authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.configService.getOrThrow('basic_auth.enabled')) {
      return true // Authorization successful if basic auth is disabled
    }

    const request = context.switchToHttp().getRequest()

    if (request.headers['authorization'] !== this.authorization) {
      throw new UnauthorizedException('Invalid authorization header')
    }

    return true // Authorization successful
  }
}

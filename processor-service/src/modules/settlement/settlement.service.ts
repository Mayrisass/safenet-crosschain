import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { MetaTransactionData } from '@safe-global/safe-core-sdk-types'
import { Address, Hex } from 'viem'

import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafenetTransactionFundsSettlementEntity } from '../persistence/entity/safenet-transaction.entity'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { RelayerService } from '../relayer/relayer.service'

@Injectable()
export class SettlementService {
  private readonly logger = new Logger(SettlementService.name)

  private readonly processorSafes: Record<number, Address>
  private readonly tokens: Record<string, Record<number, Address>>
  private readonly processorPKey: Hex

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(SettlementPersistence)
    private readonly settlementPersistence: SettlementPersistence,
    @Inject(RelayerService)
    private readonly relayerService: RelayerService
  ) {
    this.processorPKey = configService.getOrThrow<Hex>('processors.signing_key')
    this.processorSafes = configService.getOrThrow<Record<number, Address>>('processors.safes')
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  }

  /**
   * Execute a batch of Safenet settlements.
   * @param chainId
   * @param settlements
   */
  async executeSettlements(chainId: number, settlements: SafenetTransactionFundsSettlementEntity[]): Promise<void> {
    if (settlements.length === 0) {
      return
    }

    const processor = this.processorSafes[chainId]

    // Bundle all settlement txs into a large MultiSend transaction
    //TODO: Optimization - accumulate same-safe/same-token safenet-txs into one single tx
    // TODO: This will fail with out of gas if we have too many txs to settle
    const txs: MetaTransactionData[] = []
    for (const s of settlements) {
      // We do not want to create a 0 value transfer for the 0 funds request,
      // We skip it to avoid unnecessary gas cost and later mark the tx as settled
      // NOTE: This is not the same array which will be used to mark transactions as settled
      // in the database. For that, the one passed as argument to this function will be used.
      if (s.amount === 0n) {
        continue
      }

      txs.push({
        to: this.tokens[s.token][chainId],
        value: '0',
        data: EthereumERC20Service.encodeERC20TransferFrom({
          sender: s.transaction.safe,
          recipient: processor,
          amount: s.amount
        })
      })
    }

    // only create the transaction if there are any txs to settle
    let hash
    if (txs.length > 0) {
      hash = await this.relayerService.relay({
        chainId,
        safeAddress: processor,
        transactions: txs,
        signerKey: this.processorPKey
      })
      this.logger.debug(`settleSafenetTransaction: Transaction submitted - hash: ${hash}`)
    }

    // Mark all the txs as SETTLED
    // TODO: Optimization - Transactionnal Batch update
    await Promise.all(settlements.map(({ id }) => this.settlementPersistence.markAsSettled(id, hash)))
  }
}

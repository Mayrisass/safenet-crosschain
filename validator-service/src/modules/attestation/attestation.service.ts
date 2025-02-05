import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  AttestationV1Struct,
  EthereumEventListenerService,
  Event,
  hashSettlement
} from '@safe-global/safenet-nestjs-shared'
import { SmartContractConfig } from 'src/libs/config/config.schema'
import { Address, parseAbi, parseAbiItem } from 'viem'

import { DebitStatus } from '../persistence/entity/safenet-transaction-debit.entity'
import { TransactionStatus } from '../persistence/entity/safenet-transaction.entity'
import { NewAttestation, PersistenceService } from '../persistence/persistence.service'
import { TokenNotFoundException } from './attestation.error'

export const EntryPointAbi = parseAbi([
  'function executeSafenetAction(SafeTx calldata safeTx, Spend[] calldata spends, Debit[] calldata debits, Record[] calldata records, address liquidityProvider) external nonpayable',
  'event SafenetAttestation(bytes32 indexed attestationHash, AttestationV1 attestation)',
  'struct SafeTx { address safe; address to; uint256 value; bytes data; uint8 operation; uint256 safeTxGas; uint256 baseGas; uint256 gasPrice; address gasToken; address refundReceiver; bytes signatures; }',
  ...AttestationV1Struct
])

/**
 * Find the token config key by its address and chain id from the configuration
 * @param tokens The tokens config
 * @param chainId The chain id
 * @param addr The token address
 * @returns The token config key (e.g USDC)
 */
const findTokenKeyByAddr = (tokens: Record<string, Record<number, Address>>, chainId: number, addr: Address) => {
  for (const [symbol, chainIds] of Object.entries(tokens)) {
    if (chainIds[chainId] === addr) {
      return symbol
    }
  }
  throw new TokenNotFoundException(addr, chainId)
}

@Injectable()
export class AttestationService implements OnModuleInit {
  private readonly logger: Logger = new Logger(AttestationService.name)

  private readonly chainIds: Array<number>
  private readonly entrypoints: Record<number, SmartContractConfig>
  private readonly settlementEngines: Record<number, SmartContractConfig>
  private readonly tokens: Record<string, Record<number, Address>>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(PersistenceService)
    private readonly persistenceService: PersistenceService,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService
  ) {
    this.chainIds = configService.getOrThrow<Array<number>>('chains')
    this.entrypoints = configService.getOrThrow<Record<number, SmartContractConfig>>('entrypoints')
    this.settlementEngines = configService.getOrThrow<Record<number, SmartContractConfig>>('settlement_engine')
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  }

  async onModuleInit() {
    // Register event listener for Safenet Attestation
    for (const chainId of this.chainIds) {
      await this.ethereumEventListenerService.registerEventListener({
        jobName: 'safenet_attestation',
        chainId,
        onEventCallback: this.onSafenetAttestation.bind(this),
        eventDefinition: {
          address: this.entrypoints[chainId].address,
          event: parseAbiItem([
            ...AttestationV1Struct,
            'event SafenetAttestation(bytes32 indexed attestationHash, AttestationV1 attestation)'
          ])
        },
        options: {
          startBlock: this.entrypoints[chainId].start_block
        }
      })
    }
  }

  /**
   * Callback on Safenet attestation event received
   * This event is triggered by the EntryPoint when a Safenet transaction is executed
   * Store the transaction in the DB
   * @param event The event
   */
  async onSafenetAttestation(event: Event<typeof EntryPointAbi, 'SafenetAttestation'>) {
    this.logger.log({ msg: 'onSafenetAttestation', event })

    const chainId = event.chainId
    const attestationHash = event.args.attestationHash
    const attestationTimestamp = event.args.attestation.timestamp
    const safe = event.args.attestation.safe

    // Make transaction object
    const transaction: NewAttestation = {
      safe,
      chainId,
      liquidityProvider: event.args.attestation.liquidityProvider,
      status: TransactionStatus.EXECUTED,
      fulfillmentTxHash: event.transactionHash,
      fulfilledAt: new Date(Number(event.args.attestation.timestamp) * 1000),
      attestationHash,
      spends: event.args.attestation.spends.map(({ token, amount }) => ({
        token: findTokenKeyByAddr(this.tokens, chainId, token),
        amount
      })),
      debits: event.args.attestation.debits.map((d, index) => {
        const debitChainId = Number(d.chainId)
        const debit = {
          safe: d.safe,
          chainId: debitChainId,
          token: d.token,
          amount: d.amount,
          feeBeneficiary: d.feeBeneficiary,
          feeAmount: d.feeAmount,
          index
        }
        return {
          ...debit,
          status: DebitStatus.READY,
          token: findTokenKeyByAddr(this.tokens, debitChainId, d.token),
          settlementHash: hashSettlement({
            chainId: debitChainId,
            settlementEngineAddress: this.settlementEngines[debitChainId].address,
            settlement: {
              attestationHash,
              attestationTimestamp,
              debitIndex: BigInt(index),
              debit,
              liquidityProvider: event.args.attestation.liquidityProvider
            }
          })
        }
      }),
      records: event.args.attestation.records.map(({ kind, recorder, data }) => ({
        kind,
        recorder,
        data
      }))
    }

    // Store in DB
    const tx = await this.persistenceService.storeAttestation(transaction)

    this.logger.log({ msg: 'Safenet transaction recorded', tx })
  }
}

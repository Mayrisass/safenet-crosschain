import { decodeMultiSendData, generatePreValidatedSignature } from '@safe-global/protocol-kit/dist/src/utils'
import {
  Debit,
  EntryPointAbi,
  Safe,
  SafeService,
  Spend,
  Record as SafenetRecord
} from '@safe-global/safenet-nestjs-shared'
import { SafeMultisigTransactionResponse, SafeSignature } from '@safe-global/types-kit'
import { Address, encodeFunctionData, Hash, Hex, slice, toFunctionSelector, zeroAddress } from 'viem'

import { StateObject } from '../simulation/simulation.types'
import { generateOverrides } from '../simulation/simulation.util'
import { InvalidSafenetTransactionError } from './transaction.error'

type Overrides = Record<Address, StateObject>

/**
 * Override the safe for simulation
 * @param safe - The safe
 * @param multisigTx - The multisig transaction
 * @returns The overrides and the owner signature
 */
export const overrideSafeForSimulation = (
  safe: Safe,
  multisigTx: SafeMultisigTransactionResponse
): {
  overrides: Overrides
  ownerSignature: SafeSignature
} => {
  // For now we always override the nonce, threshold and add a on-chain signature such that we can use the pre-validated sig
  const owner = safe.owners[0]
  const overrides: Overrides = {
    [safe.address]: {
      storage: generateOverrides({
        threshold: 1,
        nonce: multisigTx.nonce,
        approvedHashes: [
          {
            owner,
            safeTxHash: multisigTx.safeTxHash as Hash
          }
        ]
      })
    }
  }
  const ownerSignature = generatePreValidatedSignature(owner)

  return { overrides, ownerSignature }
}

/**
 * Encode a Safenet transaction
 * @param chainId - The chain ID
 * @param multisigTx - The multisig transaction
 * @param overrideSignature - The override signature
 * @param spends - The spends
 * @param debits - The debits
 * @param records - The records
 * @param liquidityProvider - The liquidity provider
 * @param tokens - The tokens
 * @returns The encoded bytes of the Safenet transaction
 */
export const encodeSafenetTransaction = ({
  chainId,
  multisigTx,
  overrideSignature,
  spends,
  debits,
  records = [],
  liquidityProvider,
  tokens
}: {
  chainId: number
  multisigTx: SafeMultisigTransactionResponse
  overrideSignature?: Hex
  spends: Spend[]
  debits: Debit[]
  records?: SafenetRecord[]
  liquidityProvider: Address
  tokens: Record<string, Record<string, Address>>
}): Hex => {
  return encodeFunctionData({
    abi: EntryPointAbi,
    functionName: 'executeSafenetAction',
    args: [
      {
        safe: multisigTx.safe,
        to: multisigTx.to,
        value: BigInt(multisigTx.value),
        data: multisigTx.data as Hex,
        baseGas: BigInt(multisigTx.baseGas),
        gasPrice: BigInt(multisigTx.gasPrice),
        gasToken: multisigTx.gasToken,
        operation: Number(multisigTx.operation),
        refundReceiver: multisigTx.refundReceiver || zeroAddress,
        safeTxGas: BigInt(multisigTx.safeTxGas),
        signatures: overrideSignature
          ? overrideSignature
          : SafeService.encodeSafeSignatureBytesFromConfirmations(multisigTx.confirmations || [])
      },
      spends.map((spend) => ({
        ...spend,
        token: tokens[spend.token][chainId]
      })),
      debits.map((debit) => ({
        ...debit,
        chainId: BigInt(debit.chainId),
        token: tokens[debit.token][debit.chainId]
      })),
      records,
      liquidityProvider
    ]
  })
}

/**
 * Check if the transaction is a delegate call to a trusted contract
 * @param chainId - The chain ID
 * @param multisigTx - The multisig transaction
 * @param trustedContracts - The list of trusted contracts (from the config)
 * @throws {InvalidSafenetTransactionError} if the transaction is a delegate call to a non-trusted contract
 */
export const checkDelegateCall = (
  chainId: number,
  multisigTx: SafeMultisigTransactionResponse,
  trustedContracts: Array<Address>
): void => {
  if (Number(multisigTx.operation) === 1) {
    if (!trustedContracts.includes(multisigTx.to)) {
      throw new InvalidSafenetTransactionError(chainId, multisigTx.safeTxHash, 'Non-trusted contract for delegate call')
    }
  }
}

/**
 * Check if the transaction is a forbidden call
 * @param chainId - The chain ID
 * @param safeTxHash - The safe transaction hash
 * @param safeData - The safe transaction data
 * @throws {InvalidSafenetTransactionError} if the transaction is a forbidden call
 */
export const checkForbiddenCall = (chainId: number, safeTxHash: Hash, safeTxData: Hex | undefined): void => {
  if (!safeTxData || safeTxData === '0x') {
    return
  }

  if (slice(safeTxData, 0, 4) === toFunctionSelector('function enableModule(address module)')) {
    throw new InvalidSafenetTransactionError(chainId, safeTxHash, 'Enable a module')
  }
  if (slice(safeTxData, 0, 4) === toFunctionSelector('function setGuard(address guard)')) {
    throw new InvalidSafenetTransactionError(chainId, safeTxHash, 'Set the guard')
  }
  if (slice(safeTxData, 0, 4) === toFunctionSelector('function setFallbackHandler(address handler)')) {
    throw new InvalidSafenetTransactionError(chainId, safeTxHash, 'Set fallback handler')
  }
  if (slice(safeTxData, 0, 4) === toFunctionSelector('function multiSend(bytes memory transactions) public payable')) {
    const innerTxs = decodeMultiSendData(safeTxData)
    for (const innerTx of innerTxs) {
      // recursive call
      checkForbiddenCall(chainId, safeTxHash, innerTx.data as Hex)
    }
  }
}

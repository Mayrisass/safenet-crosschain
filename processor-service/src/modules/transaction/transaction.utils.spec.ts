import { createMock } from '@golevelup/ts-jest'
import { encodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import { randomHex } from '@safe-global/safenet-nestjs-shared'
import {
  safe_1_4_1_ContractArtifacts,
  multisend_1_4_1_ContractArtifacts,
  SafeMultisigTransactionResponse
} from '@safe-global/types-kit'
import { encodeFunctionData, erc20Abi, Hex } from 'viem'

import { InvalidSafenetTransactionError } from './transaction.error'
import { checkDelegateCall, checkForbiddenCall } from './transaction.utils'

describe('TransactionUtils', () => {
  describe('checkDelegateCall', () => {
    it('should success for a non-delegate call', () => {
      const chainId = 1
      const safeTxHash = randomHex()
      const multisigTx = createMock<SafeMultisigTransactionResponse>({
        operation: 0,
        safeTxHash
      })

      expect(() => checkDelegateCall(chainId, multisigTx, [])).not.toThrow()
    })

    it('should succeed if the delegate call targets a trusted contract', () => {
      const chainId = 1
      const safeTxHash = randomHex()
      const multisigTx = createMock<SafeMultisigTransactionResponse>({
        to: '0x0000000000000000000000000000000000000002',
        operation: 1,
        safeTxHash
      })
      const trustedContracts = ['0x0000000000000000000000000000000000000002']

      expect(() => checkDelegateCall(chainId, multisigTx, trustedContracts)).not.toThrow()
    })

    it('should throw an error if the delegate call targets a non-trusted contract', () => {
      const chainId = 1
      const safeTxHash = randomHex()
      const multisigTx = createMock<SafeMultisigTransactionResponse>({
        to: '0x0000000000000000000000000000000000000001',
        operation: 1,
        safeTxHash
      })
      const trustedContracts = ['0x0000000000000000000000000000000000000002']

      expect(() => checkDelegateCall(chainId, multisigTx, trustedContracts)).toThrow(
        new InvalidSafenetTransactionError(chainId, safeTxHash, 'Invalid Safenet transaction')
      )
    })
  })

  describe('checkForbiddenCall', () => {
    it('should success for simple ETH transfer', () => {
      const chainId = 1
      const safeTxHash = randomHex()
      const multisigTx = createMock<SafeMultisigTransactionResponse>({
        value: '10000000000000000',
        data: '0x' as Hex,
        safeTxHash
      })

      expect(() => checkForbiddenCall(chainId, safeTxHash, multisigTx.data as Hex)).not.toThrow()
    })

    it('should success for a ERC20 transfer', () => {
      const chainId = 1
      const safeTxHash = randomHex()
      const multisigTx = createMock<SafeMultisigTransactionResponse>({
        to: '0x0000000000000000000000000000000000000002',
        value: '0',
        data: encodeFunctionData({
          abi: erc20Abi,
          functionName: 'transfer',
          args: ['0x0000000000000000000000000000000000000002', 10000000000000000n]
        }),
        safeTxHash
      })

      expect(() => checkForbiddenCall(chainId, safeTxHash, multisigTx.data as Hex)).not.toThrow()
    })

    it('should success for a MultiSend tx without forbidden calls', () => {
      const chainId = 1
      const safeTxHash = randomHex()
      const multisigTx = createMock<SafeMultisigTransactionResponse>({
        to: '0x0000000000000000000000000000000000000002',
        operation: 1,
        data: encodeFunctionData({
          abi: multisend_1_4_1_ContractArtifacts.abi,
          functionName: 'multiSend',
          args: [
            encodeMultiSendData([
              {
                to: '0x0000000000000000000000000000000000000002',
                value: '0',
                data: encodeFunctionData({
                  abi: erc20Abi,
                  functionName: 'transfer',
                  args: ['0x0000000000000000000000000000000000000003', 10000000000000000n]
                })
              },

              {
                to: '0x0000000000000000000000000000000000000002',
                value: '0',
                data: encodeFunctionData({
                  abi: erc20Abi,
                  functionName: 'transfer',
                  args: ['0x0000000000000000000000000000000000000004', 10000000000000000n]
                })
              }
            ]) as Hex
          ]
        }),
        safeTxHash
      })

      expect(() => checkForbiddenCall(chainId, safeTxHash, multisigTx.data as Hex)).not.toThrow()
    })

    it('should throw an error if the call is enableModule', () => {
      const chainId = 1
      const safeTxHash = randomHex()
      const multisigTx = createMock<SafeMultisigTransactionResponse>({
        to: '0x0000000000000000000000000000000000000002',
        value: '0',
        data: encodeFunctionData({
          abi: safe_1_4_1_ContractArtifacts.abi,
          functionName: 'enableModule',
          args: ['0x0000000000000000000000000000000000000002']
        }),
        safeTxHash
      })

      expect(() => checkForbiddenCall(chainId, safeTxHash, multisigTx.data as Hex)).toThrow(
        new InvalidSafenetTransactionError(chainId, safeTxHash, 'Enable a module')
      )
    })

    it('should throw an error if the call is setGuard', () => {
      const chainId = 1
      const safeTxHash = randomHex()
      const multisigTx = createMock<SafeMultisigTransactionResponse>({
        to: '0x0000000000000000000000000000000000000002',
        value: '0',
        data: encodeFunctionData({
          abi: safe_1_4_1_ContractArtifacts.abi,
          functionName: 'setGuard',
          args: ['0x0000000000000000000000000000000000000002']
        }),
        safeTxHash
      })

      expect(() => checkForbiddenCall(chainId, safeTxHash, multisigTx.data as Hex)).toThrow(
        new InvalidSafenetTransactionError(chainId, safeTxHash, 'Set the guard')
      )
    })

    it('should throw an error if the call is setFallbackHandler', () => {
      const chainId = 1
      const safeTxHash = randomHex()
      const multisigTx = createMock<SafeMultisigTransactionResponse>({
        to: '0x0000000000000000000000000000000000000002',
        value: '0',
        data: encodeFunctionData({
          abi: safe_1_4_1_ContractArtifacts.abi,
          functionName: 'setFallbackHandler',
          args: ['0x0000000000000000000000000000000000000002']
        }),
        safeTxHash
      })

      expect(() => checkForbiddenCall(chainId, safeTxHash, multisigTx.data as Hex)).toThrow(
        new InvalidSafenetTransactionError(chainId, safeTxHash, 'Set fallback handler')
      )
    })

    it('should throw an error if the call is multiSend', () => {
      const chainId = 1
      const safeTxHash = randomHex()
      const multisigTx = createMock<SafeMultisigTransactionResponse>({
        to: '0x0000000000000000000000000000000000000002',
        operation: 1,
        data: encodeFunctionData({
          abi: multisend_1_4_1_ContractArtifacts.abi,
          functionName: 'multiSend',
          args: [
            encodeMultiSendData([
              {
                to: '0x0000000000000000000000000000000000000002',
                value: '0',
                data: encodeFunctionData({
                  abi: erc20Abi,
                  functionName: 'transfer',
                  args: ['0x0000000000000000000000000000000000000003', 10000000000000000n]
                })
              },
              {
                to: '0x0000000000000000000000000000000000000002',
                value: '0',
                data: encodeFunctionData({
                  abi: safe_1_4_1_ContractArtifacts.abi,
                  functionName: 'setFallbackHandler',
                  args: ['0x0000000000000000000000000000000000000002']
                })
              }
            ]) as Hex
          ]
        }),
        safeTxHash
      })

      expect(() => checkForbiddenCall(chainId, safeTxHash, multisigTx.data as Hex)).toThrow(
        new InvalidSafenetTransactionError(chainId, safeTxHash, 'Set fallback handler')
      )
    })
  })
})

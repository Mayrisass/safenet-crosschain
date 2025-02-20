import { createMock } from '@golevelup/ts-jest'
import { Test, TestingModule } from '@nestjs/testing'
import { CHAINS, EthereumERC20Service } from '@safe-global/safenet-nestjs-shared'
import { Address } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { BalanceService } from '../balance/balance.service'
import { FundsSourceNotFoundError } from './transaction.error'
import { FEE_BENEFICIARY, TransactionMultisigTxParser } from './transaction.multisigtx.parser'

const CHAIN_ID_BASE_SEPOLIA = CHAINS.BASE_SEPOLIA
const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA
const CHAIN_ID_CHIADO = CHAINS.CHIADO

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const USDC_SYMBOL = 'USDC'
const USDC_TOKEN_SEPOLIA = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238'
const USDC_TOKEN_BASE_SEPOLIA = '0x036CbD53842c5426634e7929541eC2318f3dCF7e'
const AMOUNT = '10000'
const COW_ORDER_ID =
  '0xb131687c481274b778784f287f20495667f8227159eae4bc9717a98b91f71ca5748accdca2846461c7e569b1c32228126f6d1bbf67012e34'

const makePendingMultisigTx = (to: Address, dataDecoded) => ({
  safe: SAFE_ADDR,
  to,
  value: '0',
  data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
  operation: 0,
  gasToken: '0x0000000000000000000000000000000000000000',
  safeTxGas: 0,
  baseGas: 0,
  gasPrice: '0',
  refundReceiver: '0x0000000000000000000000000000000000000000',
  nonce: 9,
  executionDate: '2024-09-21T13:34:20Z',
  submissionDate: '2024-09-21T13:34:20Z',
  modified: '2024-09-21T13:34:20Z',
  blockNumber: 15578686,
  transactionHash: '0x2f7dd34b2e9eef98e89657552360941138969032af46be2a4332a23d52791038',
  safeTxHash: '0xccd089f07318ec20e17f2144af8654118d0c6202d964a3efeb854cd94323fbea',
  proposer: null,
  executor: '0x734c676a680Abca18230D113E0872E1357107BDc',
  isExecuted: true,
  isSuccessful: true,
  ethGasPrice: '1000262',
  maxFeePerGas: '1000524',
  maxPriorityFeePerGas: '1000000',
  gasUsed: 142383,
  fee: '142420304346',
  origin: '{}',
  dataDecoded,
  confirmationsRequired: 1,
  confirmations: [
    {
      owner: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb',
      submissionDate: '2024-09-21T13:34:20Z',
      transactionHash: null,
      signature:
        '0x280179afcedd891758f954183a775fe9a446461c1366cd6793b592950a22d2df46087bb96e214452a66ca022621e5bf7d72fbf54dba9db3e671df0df684322021f',
      signatureType: 'ETH_SIGN'
    }
  ],
  trusted: true,
  signatures:
    '0x280179afcedd891758f954183a775fe9a446461c1366cd6793b592950a22d2df46087bb96e214452a66ca022621e5bf7d72fbf54dba9db3e671df0df684322021f'
})

describe('SafenetMultisigTxParser', () => {
  let transactionMultisigTxParser: TransactionMultisigTxParser
  let balanceService: BalanceService
  let ethereumERC20Service: EthereumERC20Service

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [TestModules],
      controllers: [],
      providers: [TransactionMultisigTxParser]
    })
      .useMocker(createMock)
      .compile()

    transactionMultisigTxParser = app.get<TransactionMultisigTxParser>(TransactionMultisigTxParser)
    balanceService = app.get<BalanceService>(BalanceService)
    ethereumERC20Service = app.get<EthereumERC20Service>(EthereumERC20Service)
  })

  describe('calculateFee', () => {
    it('should calculate the fee for a given spend', async () => {
      const fee = await transactionMultisigTxParser.calculateFee(SAFE_ADDR, {
        token: USDC_SYMBOL,
        amount: BigInt(AMOUNT)
      })

      expect(fee).toEqual({
        feeBeneficiary: FEE_BENEFICIARY,
        feeAmount: BigInt(0)
      })
    })
  })

  describe('parse', () => {
    it('should fail if there is no available funds on source chains', async () => {
      const pendingTx = makePendingMultisigTx(USDC_TOKEN_BASE_SEPOLIA, {
        method: 'transfer',
        parameters: [
          {
            name: 'to',
            type: 'address',
            value: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'
          },
          {
            name: 'amount',
            type: 'uint256',
            value: AMOUNT
          }
        ]
      })

      jest.spyOn(ethereumERC20Service, 'getToken').mockImplementation(async ({ token }) => ({
        address: token,
        name: 'USDC',
        symbol: 'USDC',
        decimals: 6
      }))

      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValue({
        total: 0n,
        breakdown: {
          [CHAIN_ID_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          },
          [CHAIN_ID_BASE_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          }
        }
      })

      await expect(
        transactionMultisigTxParser.parse({
          safe: SAFE_ADDR,
          chainId: CHAIN_ID_BASE_SEPOLIA,
          tx: pendingTx
        })
      ).rejects.toThrow(FundsSourceNotFoundError)
    })

    it('should fail if there is no available funds on source chains in a more complex case', async () => {
      const pendingTx = makePendingMultisigTx(USDC_TOKEN_BASE_SEPOLIA, {
        method: 'transfer',
        parameters: [
          {
            name: 'to',
            type: 'address',
            value: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'
          },
          {
            name: 'amount',
            type: 'uint256',
            value: AMOUNT
          }
        ]
      })

      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValue({
        total: BigInt(AMOUNT) - 1n,
        breakdown: {
          [CHAIN_ID_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: BigInt(AMOUNT) / 2n,
            balance: BigInt(AMOUNT) / 2n,
            pendingSettlements: 0n,
            allowances: 0n
          },
          [CHAIN_ID_BASE_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: BigInt(AMOUNT) / 2n - 1n,
            balance: BigInt(AMOUNT) / 2n - 1n,
            pendingSettlements: 0n,
            allowances: 0n
          }
        }
      })

      jest.spyOn(ethereumERC20Service, 'getToken').mockImplementation(async ({ token }) => ({
        address: token,
        name: 'USDC',
        symbol: 'USDC',
        decimals: 6
      }))

      await expect(
        transactionMultisigTxParser.parse({
          safe: SAFE_ADDR,
          chainId: CHAIN_ID_BASE_SEPOLIA,
          tx: pendingTx
        })
      ).rejects.toThrow(FundsSourceNotFoundError)
    })

    it('should be able to parse a tx with multiple sources', async () => {
      const pendingTx = makePendingMultisigTx(USDC_TOKEN_BASE_SEPOLIA, {
        method: 'transfer',
        parameters: [
          {
            name: 'to',
            type: 'address',
            value: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'
          },
          {
            name: 'amount',
            type: 'uint256',
            value: AMOUNT
          }
        ]
      })

      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValue({
        total: 10000n,
        breakdown: {
          [CHAIN_ID_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 7000n,
            balance: 7000n,
            pendingSettlements: 0n,
            allowances: 0n
          },
          [CHAIN_ID_CHIADO]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 3000n,
            balance: 3000n,
            pendingSettlements: 0n,
            allowances: 0n
          }
        }
      })

      jest.spyOn(ethereumERC20Service, 'getToken').mockImplementation(async ({ token }) => ({
        address: token,
        name: 'USDC',
        symbol: 'USDC',
        decimals: 6
      }))

      expect(
        await transactionMultisigTxParser.parse({
          safe: SAFE_ADDR,
          chainId: CHAIN_ID_BASE_SEPOLIA,
          tx: pendingTx
        })
      ).toMatchObject({
        spends: [
          {
            token: USDC_SYMBOL,
            amount: BigInt(AMOUNT)
          }
        ],
        debits: [
          {
            chainId: CHAIN_ID_SEPOLIA,
            token: USDC_SYMBOL,
            amount: 7000n,
            feeBeneficiary: FEE_BENEFICIARY,
            feeAmount: BigInt(0)
          },
          {
            chainId: CHAIN_ID_CHIADO,
            token: USDC_SYMBOL,
            amount: 3000n,
            feeBeneficiary: FEE_BENEFICIARY,
            feeAmount: BigInt(0)
          }
        ]
      })
    })

    it('should take into account pending payments', async () => {
      const pendingTx = makePendingMultisigTx(USDC_TOKEN_BASE_SEPOLIA, {
        method: 'transfer',
        parameters: [
          {
            name: 'to',
            type: 'address',
            value: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'
          },
          {
            name: 'amount',
            type: 'uint256',
            value: AMOUNT
          }
        ]
      })

      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValue({
        total: 0n,
        breakdown: {
          [CHAIN_ID_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 10000n,
            balance: 10000n,
            pendingSettlements: 0n,
            allowances: 0n
          },
          [CHAIN_ID_BASE_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 10000n,
            allowances: 0n
          }
        }
      })

      jest.spyOn(ethereumERC20Service, 'getToken').mockImplementation(async ({ token }) => ({
        address: token,
        name: 'USDC',
        symbol: 'USDC',
        decimals: 6
      }))

      //TODO is it a correct test???
      await expect(
        transactionMultisigTxParser.parse({
          safe: SAFE_ADDR,
          chainId: CHAIN_ID_BASE_SEPOLIA,
          tx: pendingTx
        })
      ).rejects.toThrow(FundsSourceNotFoundError)
    })

    it('should succesfully parse a tx with no dataDecoded', async () => {
      const pendingTx = makePendingMultisigTx(USDC_TOKEN_SEPOLIA, {})

      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValue({
        total: 0n,
        breakdown: {
          [CHAIN_ID_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          },
          [CHAIN_ID_BASE_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          }
        }
      })

      const result = await transactionMultisigTxParser.parse({
        safe: SAFE_ADDR,
        chainId: CHAIN_ID_BASE_SEPOLIA,
        tx: pendingTx
      })

      expect(result).toMatchObject({
        spends: [],
        debits: []
      })
    })

    it('should succesfully parse an ERC20.transfer multisig transaction', async () => {
      jest.spyOn(ethereumERC20Service, 'getToken').mockImplementationOnce(async ({ token }) => ({
        address: token,
        name: 'USDC',
        symbol: 'USDC',
        decimals: 6
      }))

      const pendingTx = makePendingMultisigTx(USDC_TOKEN_BASE_SEPOLIA, {
        method: 'transfer',
        parameters: [
          {
            name: 'to',
            type: 'address',
            value: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'
          },
          {
            name: 'amount',
            type: 'uint256',
            value: AMOUNT
          }
        ]
      })

      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValue({
        total: BigInt(AMOUNT),
        breakdown: {
          [CHAIN_ID_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: BigInt(AMOUNT),
            balance: BigInt(AMOUNT),
            pendingSettlements: 0n,
            allowances: 0n
          },
          [CHAIN_ID_BASE_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          }
        }
      })

      const result = await transactionMultisigTxParser.parse({
        safe: SAFE_ADDR,
        chainId: CHAIN_ID_BASE_SEPOLIA,
        tx: pendingTx
      })

      expect(result).toMatchObject({
        spends: [
          {
            token: USDC_SYMBOL,
            amount: BigInt(AMOUNT)
          }
        ],
        debits: [
          {
            chainId: CHAIN_ID_SEPOLIA,
            token: USDC_SYMBOL,
            amount: BigInt(AMOUNT),
            feeBeneficiary: FEE_BENEFICIARY,
            feeAmount: BigInt(0)
          }
        ]
      })
    })

    it('should succesfully parse a MultiSend tx with multiple ERC20.transfer', async () => {
      jest.spyOn(ethereumERC20Service, 'getToken').mockImplementation(async ({ token }) => ({
        address: token,
        name: 'USDC',
        symbol: 'USDC',
        decimals: 6
      }))

      const MULTISEND_ADDRESS = '0x9641d764fc13c8B624c04430C7356C1C7C8102e2'
      const AMOUNT1 = 2000000n
      const AMOUNT2 = 3000000n
      const pendingTx = makePendingMultisigTx(MULTISEND_ADDRESS, {
        method: 'multiSend',
        parameters: [
          {
            name: 'transactions',
            type: 'bytes',
            value:
              '0x001c7d4b196cb0c7b01d743fbc6116a902379c723800000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000044a9059cbb000000000000000000000000b5e64e857bb7b5350196c5bac8d639cec10727450000000000000000000000000000000000000000000000000000000000030d40001c7d4b196cb0c7b01d743fbc6116a902379c723800000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000044a9059cbb000000000000000000000000b5e64e857bb7b5350196c5bac8d639cec1072745000000000000000000000000000000000000000000000000000000000007a120',
            valueDecoded: [
              {
                operation: 0,
                to: USDC_TOKEN_BASE_SEPOLIA,
                value: '0',
                data: '0xa9059cbb000000000000000000000000b5e64e857bb7b5350196c5bac8d639cec10727450000000000000000000000000000000000000000000000000000000000030d40',
                dataDecoded: {
                  method: 'transfer',
                  parameters: [
                    {
                      name: 'to',
                      type: 'address',
                      value: '0xB5E64e857bb7b5350196C5BAc8d639ceC1072745'
                    },
                    {
                      name: 'value',
                      type: 'uint256',
                      value: AMOUNT1
                    }
                  ]
                }
              },
              {
                operation: 0,
                to: USDC_TOKEN_BASE_SEPOLIA,
                value: '0',
                data: '0xa9059cbb000000000000000000000000b5e64e857bb7b5350196c5bac8d639cec1072745000000000000000000000000000000000000000000000000000000000007a120',
                dataDecoded: {
                  method: 'transfer',
                  parameters: [
                    {
                      name: 'to',
                      type: 'address',
                      value: '0xB5E64e857bb7b5350196C5BAc8d639ceC1072745'
                    },
                    {
                      name: 'value',
                      type: 'uint256',
                      value: AMOUNT2
                    }
                  ]
                }
              }
            ]
          }
        ]
      })

      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValue({
        total: 10000000n,
        breakdown: {
          [CHAIN_ID_SEPOLIA]: {
            address: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
            total: 10000000n,
            balance: 10000000n,
            pendingSettlements: 0n,
            allowances: 0n
          },
          [CHAIN_ID_BASE_SEPOLIA]: {
            address: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          }
        }
      })

      const result = await transactionMultisigTxParser.parse({
        safe: SAFE_ADDR,
        chainId: CHAIN_ID_BASE_SEPOLIA,
        tx: pendingTx
      })

      expect(result).toMatchObject({
        spends: [
          {
            token: USDC_SYMBOL,
            amount: AMOUNT1 + AMOUNT2
          }
        ],
        debits: [
          {
            chainId: CHAIN_ID_SEPOLIA,
            token: USDC_SYMBOL,
            amount: AMOUNT1 + AMOUNT2,
            feeBeneficiary: FEE_BENEFICIARY,
            feeAmount: BigInt(0)
          }
        ]
      })
    })

    it('should succesfully parse a MultiSend tx with CowSwap.setPreSignature', async () => {
      jest.spyOn(ethereumERC20Service, 'getToken').mockImplementationOnce(async ({ token }) => ({
        address: token,
        name: 'USDC',
        symbol: 'USDC',
        decimals: 6
      }))

      const AMOUNT_USDC = '100000000'

      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValue({
        total: BigInt(AMOUNT_USDC),
        breakdown: {
          [CHAIN_ID_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          },
          [CHAIN_ID_BASE_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: BigInt(AMOUNT_USDC),
            balance: BigInt(AMOUNT_USDC),
            pendingSettlements: 0n,
            allowances: 0n
          }
        }
      })

      jest.spyOn(transactionMultisigTxParser as any, 'getCowSwapOrder').mockResolvedValue({
        creationDate: '2024-10-07T08:12:04.353524Z',
        owner: '0x7ae26fd7ba5891c2d043541e470207badd0bca94',
        uid: COW_ORDER_ID,
        availableBalance: null,
        executedBuyAmount: '72567862735504851',
        executedSellAmount: '100000000000000000000',
        executedSellAmountBeforeFees: '100000000000000000000',
        executedFeeAmount: '0',
        executedSurplusFee: '1000000000000000000',
        invalidated: false,
        status: 'fulfilled',
        class: 'limit',
        settlementContract: '0x9008d19f58aabd9ed0d60971565aa8510560ab41',
        fullFeeAmount: '0',
        solverFee: '0',
        isLiquidityOrder: false,
        fullAppData:
          '{"appCode":"CoW Swap-SafeApp","environment":"production","metadata":{"orderClass":{"orderClass":"market"},"quote":{"slippageBips":50,"smartSlippage":false}},"version":"1.2.0"}',
        sellToken: USDC_TOKEN_SEPOLIA,
        buyToken: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
        receiver: SAFE_ADDR,
        sellAmount: AMOUNT_USDC,
        buyAmount: '31581980644875444',
        validTo: 1728290521,
        appData: '0xd71f1d9bb3a717ebf2c0e48c4fee1f525d92d124e1d35582b8d3053ed5485ae0',
        feeAmount: '0',
        kind: 'sell',
        partiallyFillable: false,
        sellTokenBalance: 'erc20',
        buyTokenBalance: 'erc20',
        signingScheme: 'presign',
        signature: '0x',
        interactions: {
          pre: [],
          post: []
        }
      })

      const pendingTx = makePendingMultisigTx(USDC_TOKEN_BASE_SEPOLIA, {
        method: 'multiSend',
        parameters: [
          {
            name: 'transactions',
            type: 'bytes',
            value:
              '0x00b4f1737af37711e9a5890d9510c9bb60e170cb0d00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000044095ea7b3000000000000000000000000c92e8bdf79f0507f65a392b0ab4667716bfe0110ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff009008d19f58aabd9ed0d60971565aa8510560ab41000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000a4ec6cb13f000000000000000000000000000000000000000000000000000000000000004000000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000038b131687c481274b778784f287f20495667f8227159eae4bc9717a98b91f71ca5748accdca2846461c7e569b1c32228126f6d1bbf67012e340000000000000000',
            valueDecoded: [
              {
                operation: 0,
                to: USDC_TOKEN_SEPOLIA,
                value: '0',
                data: '0x095ea7b3000000000000000000000000c92e8bdf79f0507f65a392b0ab4667716bfe0110ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
                dataDecoded: {
                  method: 'approve',
                  parameters: [
                    {
                      name: 'spender',
                      type: 'address',
                      value: '0xC92E8bdf79f0507f65a392b0ab4667716BFE0110'
                    },
                    {
                      name: 'amount',
                      type: 'uint256',
                      value: '115792089237316195423570985008687907853269984665640564039457584007913129639935'
                    }
                  ]
                }
              },
              {
                operation: 0,
                to: '0x9008D19f58AAbD9eD0D60971565AA8510560ab41',
                value: '0',
                data: '0xec6cb13f000000000000000000000000000000000000000000000000000000000000004000000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000038b131687c481274b778784f287f20495667f8227159eae4bc9717a98b91f71ca5748accdca2846461c7e569b1c32228126f6d1bbf67012e340000000000000000',
                dataDecoded: {
                  method: 'setPreSignature',
                  parameters: [
                    {
                      name: 'orderUid',
                      type: 'bytes',
                      value: COW_ORDER_ID
                    },
                    {
                      name: 'signed',
                      type: 'bool',
                      value: 'True'
                    }
                  ]
                }
              }
            ]
          }
        ]
      })

      const result = await transactionMultisigTxParser.parse({
        safe: SAFE_ADDR,
        chainId: CHAIN_ID_SEPOLIA,
        tx: pendingTx
      })

      expect(result).toMatchObject({
        spends: [
          {
            token: USDC_SYMBOL,
            amount: BigInt(AMOUNT_USDC)
          }
        ],
        debits: [
          {
            chainId: CHAIN_ID_BASE_SEPOLIA,
            token: USDC_SYMBOL,
            amount: BigInt(AMOUNT_USDC),
            feeBeneficiary: FEE_BENEFICIARY,
            feeAmount: BigInt(0)
          }
        ]
      })
    })
  })
})

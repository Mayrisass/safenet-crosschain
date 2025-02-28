/* eslint-disable no-console */
import { ethers } from 'ethers'
import { setTimeout } from 'timers/promises'

import { hashAttestation, hashRecords, hashSpends } from '../test/utils/attestation'
import { getBlockTimestamp } from '../test/utils/ethereum'
import { EMPTY_SAFE_TX, getSafeTxHash, SignedSafeTxWithSafe, signSafeTx } from '../test/utils/safe'
import { hashDebit, hashDebits, hashSettlement } from '../test/utils/settlement'
import { SafenetSettlementEngine } from '../typechain-types'
import { Attestation } from '../typechain-types/src/SafenetEntryPoint'
import { Settlement } from '../typechain-types/src/SafenetSettlementEngine'
import { cacheTestState, clearTestState, loadTestState } from './cache'
import { getDeterministicTestScene } from './e2e-setup'
import {
  DEBIT_CHAIN_RPC_URL,
  HOME_CHAIN_RPC_URL,
  logAddress,
  logTransactionHash,
  ONE_MINUTE_IN_SECONDS,
  SPEND_CHAIN_RPC_URL
} from './utils'

// If the script is run with the --with-challenge flag, the settlement will be challenged during the settlement process
// Hardhat doesn't allow passing CLI arguments to scripts ran with "hardhat run", so it must be run with "tsx"
const GLOBAL_WITH_CHALLENGE = process.argv.includes('--with-challenge')
if (GLOBAL_WITH_CHALLENGE) {
  console.log('Running the test with a challenge during the settlement process')
}

const CACHE_FILE = GLOBAL_WITH_CHALLENGE
  ? './cache/e2e-tests/testState-proven-with-challenge.json'
  : './cache/e2e-tests/testState-proven.json'

const ERC20_TRANSFER_AMOUNT = ethers.parseEther('100')

// CCIP message takes around 30 minutes to be bridged, take that into account when setting the periods
const SETTLEMENT_ENGINE_PARAMS: SafenetSettlementEngine.SettlementEngineParamsStruct = {
  initPeriod: ONE_MINUTE_IN_SECONDS * 180n,
  proofPeriod: ONE_MINUTE_IN_SECONDS * 180n,
  challengePeriod: ONE_MINUTE_IN_SECONDS * 180n,
  executionPeriod: ONE_MINUTE_IN_SECONDS * 180n,
  collateral: ethers.parseEther('0.0000000001')
}

enum TestState {
  ReceiptBridgedToHomeChain,
  VerificationReceiptBridgedToDebitChain
}

type TestStateCache = {
  attestation: Attestation.V1Struct
  attestationHash: string
  settlement: Settlement.V1Struct
  settlementHash: string
  state: TestState
}

/**
 * Executes an attestation on the spend chain and bridges the receipt to the home chain.
 * Initializes the settlement process on the debit chain.
 */
async function executeAttestationAndBridgeReceipt() {
  const {
    mintableErc20s,
    safes,
    signers,
    entryPoints,
    homeChainId,
    spendChainId,
    debitChainId,
    providers,
    safenetAttestationHandler,
    settlementEngines,
    messageSenders,
    messageReceivers
  } = await getDeterministicTestScene({
    homeChainRpcUrl: HOME_CHAIN_RPC_URL,
    spendChainRpcUrl: SPEND_CHAIN_RPC_URL,
    debitChainRpcUrl: DEBIT_CHAIN_RPC_URL,
    settlementEngineParams: SETTLEMENT_ENGINE_PARAMS,
    erc20TransferAmount: ERC20_TRANSFER_AMOUNT
  })
  const [, spendChainProvider, debitChainProvider] = providers
  const [, spendChainSigner] = signers
  const liquidityProvider = spendChainSigner
  const spendChainEntryPoint = entryPoints[1].entryPoint
  const spendChainToken = mintableErc20s[1].token
  const debitChainToken = mintableErc20s[2].token
  const randomTokenReceiver = ethers.hexlify(ethers.randomBytes(20))
  logAddress(randomTokenReceiver, '\nRandom token receiver')

  // Execute a Safe transaction on Spend Chain
  const safeNonce = await safes[1].nonce()
  const safeTx: SignedSafeTxWithSafe = {
    ...EMPTY_SAFE_TX,
    safe: await safes[1].getAddress(),
    to: spendChainToken.getAddress(),
    data: spendChainToken.interface.encodeFunctionData('transfer', [randomTokenReceiver, ERC20_TRANSFER_AMOUNT]),
    signatures: '0x'
  }
  safeTx.signatures = await signSafeTx(spendChainSigner, await safes[1].getAddress(), {
    ...safeTx,
    nonce: safeNonce
  })
  const safeTxHash = await getSafeTxHash(spendChainId, await safes[1].getAddress(), {
    ...safeTx,
    nonce: safeNonce
  })
  const spends: Attestation.SpendStruct[] = [
    { token: await spendChainToken.getAddress(), amount: ERC20_TRANSFER_AMOUNT }
  ] as const
  const debits: Attestation.DebitStruct[] = [
    {
      chainId: debitChainId,
      safe: await safes[2].getAddress(),
      token: await debitChainToken.getAddress(),
      amount: ERC20_TRANSFER_AMOUNT,
      feeBeneficiary: ethers.ZeroAddress,
      feeAmount: 0
    }
  ] as const
  const records: Attestation.RecordStruct[] = []

  const attestationReceipt = await spendChainEntryPoint
    .executeSafenetAction(safeTx, spends, debits, records, liquidityProvider)
    .then((tx) => tx.wait())
  if (!attestationReceipt) {
    throw new Error('Attestation receipt is null')
  }
  const attestationTimestamp = await getBlockTimestamp(spendChainProvider, attestationReceipt.blockNumber)
  if (!attestationTimestamp) {
    throw new Error('Could not get attestation timestamp')
  }
  console.log('Attestation timestamp', attestationTimestamp)
  console.log('Attestation receipt', attestationReceipt)

  if (attestationReceipt?.logs.length) {
    const decodedAttestationEvent = spendChainEntryPoint.interface.parseLog(
      attestationReceipt.logs[attestationReceipt.logs.length - 1]
    )
    console.log('Decoded attestation event', decodedAttestationEvent)
  }

  let attestationHashFromTheLog
  for (const log of attestationReceipt?.logs ?? []) {
    if (log.address === (await spendChainEntryPoint.getAddress())) {
      const parsedLog = spendChainEntryPoint.interface.parseLog(log)
      if (parsedLog?.name === 'SafenetAttestation') {
        attestationHashFromTheLog = parsedLog.args.attestationHash
      }
    }
  }
  console.log('Attestation hash from the log', attestationHashFromTheLog)

  const attestation: Attestation.V1Struct = {
    entryPoint: await spendChainEntryPoint.getAddress(),
    safe: await safes[0].getAddress(),
    timestamp: attestationTimestamp,
    safeTxHash,
    liquidityProvider: liquidityProvider.address,
    spends,
    debits,
    records
  }

  const attestationHash = await hashAttestation(
    { homeChainId, attestationHandler: await safenetAttestationHandler.attestationHandler.getAddress() },
    attestation
  )
  console.log('Attestation hash', attestationHash)

  if (attestationHashFromTheLog !== attestationHash) {
    throw new Error('Attestation hash from the log does not match the computed hash')
  }

  console.log({ attestationTimestamp })
  console.log({ debitChainBlocktimestamp: await getBlockTimestamp(debitChainProvider) })

  await setTimeout(12000)
  // START THE SETTLEMENT PROCESS ON THE DEBIT CHAIN
  const settlement: Settlement.V1Struct = {
    attestationHash,
    attestationTimestamp,
    debitIndex: 0,
    debit: debits[0],
    liquidityProvider: await liquidityProvider.getAddress()
  }
  const settlementHeader: Settlement.V1HeaderStruct = {
    attestationHash,
    attestationTimestamp,
    debitIndex: 0,
    debitRootHash: hashDebit(debits[0]),
    liquidityProvider: await liquidityProvider.getAddress()
  }

  const debitChainSettlementEngine = settlementEngines[2].settlementEngine
  const settlementInitReceipt = await debitChainSettlementEngine
    .init(settlementHeader, {
      value: SETTLEMENT_ENGINE_PARAMS.collateral
    })
    .then((tx) => tx.wait())
  if (settlementInitReceipt) {
    await logTransactionHash(settlementInitReceipt, 'Initialized the settlement on the debit chain with')
  }
  const settlementHash = await hashSettlement(debitChainId, await debitChainSettlementEngine.getAddress(), settlement)
  const settlementState = await debitChainSettlementEngine.getSettlementState(settlementHash)
  console.log('Settlement state', settlementState)

  if (GLOBAL_WITH_CHALLENGE) {
    // CHALLENGE THE SETTLEMENT
    const settlementChallengeReceipt = await debitChainSettlementEngine
      .challenge(settlementHash, {
        value: SETTLEMENT_ENGINE_PARAMS.collateral
      })
      .then((tx) => tx.wait())
    if (settlementChallengeReceipt) {
      await logTransactionHash(settlementChallengeReceipt, 'Challenged the settlement on the debit chain')
    }
    const settlementStateAfterChallenge = await debitChainSettlementEngine.getSettlementState(settlementHash)
    console.log('Settlement state after challenge', settlementStateAfterChallenge)
  }

  // BRIDGE THE RECEIPT FROM THE ENTRYPOINT TO THE DEBIT CHAIN
  const spendChainMessageSender = messageSenders[1].ccipMessageSender
  const messageData = ethers.AbiCoder.defaultAbiCoder().encode(
    ['address', 'bytes'],
    [
      await safenetAttestationHandler.attestationHandler.getAddress(),
      ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [attestationHash])
    ]
  )
  const messageFee = await spendChainMessageSender.getMessageFee(
    homeChainId,
    await messageReceivers[0].ccipMessageReceiver.getAddress(),
    messageData
  )
  console.log('CCIP Message fee', messageFee)

  const attestationBridgeReceipt = await spendChainEntryPoint
    .sendAttestation(attestationHash, {
      value: messageFee
    })
    .then((tx) => tx.wait())
  if (attestationBridgeReceipt) {
    await logTransactionHash(attestationBridgeReceipt, 'Attestation Receipt to Home Chain')
  }

  cacheTestState(CACHE_FILE, {
    attestation,
    attestationHash,
    settlement,
    settlementHash,
    state: TestState.ReceiptBridgedToHomeChain
  })
}

/**
 * Proves the attestation and bridges the verification receipt to the debit chain.
 * @param attestation - The attestation object containing verification details
 * @param attestationHash - Hash of the attestation
 * @param settlement - The settlement object containing transaction details
 * @param settlementHash - Hash of the settlement
 */
async function proveAndBridgeToDebitChain(
  attestation: Attestation.V1Struct,
  attestationHash: string,
  settlement: Settlement.V1Struct,
  settlementHash: string
) {
  const {
    safenetAttestationHandler,
    settlementEngines,
    messageSenders,
    messageReceivers,
    homeChainId,
    debitChainId,
    providers,
    protocolGuarantees
  } = await getDeterministicTestScene({
    homeChainRpcUrl: HOME_CHAIN_RPC_URL,
    spendChainRpcUrl: SPEND_CHAIN_RPC_URL,
    debitChainRpcUrl: DEBIT_CHAIN_RPC_URL,
    settlementEngineParams: SETTLEMENT_ENGINE_PARAMS,
    erc20TransferAmount: ERC20_TRANSFER_AMOUNT,
    skipTokenRefills: true
  })
  const [, , debitChainProvider] = providers
  const isAttestationRecorded = await safenetAttestationHandler.attestationHandler.attestationRecorded(attestationHash)
  if (!isAttestationRecorded) {
    throw new Error('Attestation is not recorded yet')
  }
  const isAttestationBridged = await safenetAttestationHandler.attestationHandler.attestationBridged(attestationHash)
  if (isAttestationBridged) {
    throw new Error('Attestation is already bridged')
  }

  // Prove the protocol guarantee
  const attestationHandle = {
    attestationHash,
    safe: attestation.safe,
    attestationTimestamp: attestation.timestamp
  }
  if (!(await protocolGuarantees.protocolGuarantees.isAttestationProvenNow(attestationHandle))) {
    const attestationHeaderV1 = {
      domainSeparator: ethers.TypedDataEncoder.hashDomain({
        chainId: homeChainId,
        verifyingContract: await safenetAttestationHandler.attestationHandler.getAddress()
      }),
      entryPoint: attestation.entryPoint,
      safe: attestation.safe,
      timestamp: attestation.timestamp,
      safeTxHash: attestation.safeTxHash,
      liquidityProvider: attestation.liquidityProvider,
      spendsRoot: hashSpends(attestation.spends),
      debitsRoot: hashDebits(attestation.debits),
      recordsRoot: hashRecords(attestation.records)
    }

    const data = ethers.AbiCoder.defaultAbiCoder().encode(
      [
        'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
        'tuple(address token, uint256 amount)[]',
        'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
      ],
      [attestationHeaderV1, attestation.spends, attestation.debits]
    )
    const protocolGuaranteesProofReceipt = await protocolGuarantees.protocolGuarantees
      .prove(attestationHandle, data)
      .then((tx) => tx.wait())
    if (protocolGuaranteesProofReceipt) {
      await logTransactionHash(protocolGuaranteesProofReceipt, 'Protocol Guarantees Proof')
    }
  }

  const homeChainMessageSender = messageSenders[0].ccipMessageSender
  const messageData = ethers.AbiCoder.defaultAbiCoder().encode(
    ['address', 'bytes'],
    [
      await settlementEngines[2].settlementEngine.getAddress(),
      ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [settlementHash])
    ]
  )
  const messageFee = await homeChainMessageSender.getMessageFee(
    debitChainId,
    await messageReceivers[2].ccipMessageReceiver.getAddress(),
    messageData
  )
  console.log('Message fee', messageFee)
  const attestationBridgeReceipt = await safenetAttestationHandler.attestationHandler
    .bridgeVerificationReceipt(attestation, {
      value: messageFee * 2n // for some reason the sender returns lower fee than needed
    })
    .then((tx) => tx.wait())
  if (attestationBridgeReceipt) {
    await logTransactionHash(attestationBridgeReceipt, 'Attestation Receipt to Debit Chain')
  }
  console.log({ debitChainBlocktimestamp: await getBlockTimestamp(debitChainProvider) })

  cacheTestState(CACHE_FILE, {
    attestation,
    attestationHash,
    settlement,
    settlementHash,
    state: TestState.VerificationReceiptBridgedToDebitChain
  })
}

/**
 * Executes the settlement on the debit chain.
 * @param settlement - The settlement object containing settlement details
 * @param settlementHash - Hash of the settlement
 */
async function executeSettlement(settlement: Settlement.V1Struct, settlementHash: string) {
  const { settlementEngines } = await getDeterministicTestScene({
    homeChainRpcUrl: HOME_CHAIN_RPC_URL,
    spendChainRpcUrl: SPEND_CHAIN_RPC_URL,
    debitChainRpcUrl: DEBIT_CHAIN_RPC_URL,
    settlementEngineParams: SETTLEMENT_ENGINE_PARAMS,
    erc20TransferAmount: ERC20_TRANSFER_AMOUNT,
    skipTokenRefills: true
  })
  const debitChainSettlementEngine = settlementEngines[2].settlementEngine

  const settlementState = await debitChainSettlementEngine.getSettlementState(settlementHash)
  console.log('Settlement state', settlementState)
  if (settlementState[3] !== 3n) {
    throw new Error('Settlement is not proven')
  }

  const settlementExecutionReceipt = await debitChainSettlementEngine.execute(settlement).then((tx) => tx.wait())
  if (settlementExecutionReceipt) {
    await logTransactionHash(settlementExecutionReceipt, 'Settlement Executed')
  }

  clearTestState(CACHE_FILE)
}

/**
 * Main function to run the test
 * This test is split into 3 parts:
 * 1. Execute an attestation on the spend chain and bridge the receipt to the home chain. Initiates the settlement process on the debit chain.
 * -- CCIP MESSAGE SENDING: around 30 minutes (OP SEPOLIA TO ETH SEPOLIA) --
 * 2. Prove the attestation and bridge the verification receipt to the debit chain.
 * -- CCIP MESSAGE SENDING: around 20 minutes (ETH SEPOLIA TO BASE SEPOLIA) --
 * 3. Execute the settlement on the debit chain.
 *
 * It must be run manually and its state is cached to a JSON file, located in the ./cache/e2e-tests/testState.json file.
 * Currently, there's no cache invalidation mechanism, it should be manually deleted.
 *
 * The test HEAVILY depends on the determinism of the `getTestScene` function.
 * If the function doesn't return contract istances used in the previous test runs, the test will fail.
 */
async function runTest() {
  const testState = loadTestState<TestStateCache>(CACHE_FILE)

  switch (testState?.state) {
    case TestState.ReceiptBridgedToHomeChain:
      await proveAndBridgeToDebitChain(
        testState.attestation,
        testState.attestationHash,
        testState.settlement,
        testState.settlementHash
      )
      break
    case TestState.VerificationReceiptBridgedToDebitChain:
      await executeSettlement(testState.settlement, testState.settlementHash)
      break
    default:
      await executeAttestationAndBridgeReceipt()
  }
}

// We run this script without a hardhat's test runner because we'll have long timeouts during the test
// For example, when deploying contracts or using CCIP to bridge messages
// The test runner kills the test after a configured period of inactivity
// and we cannot really configure it because our timeouts are non-deterministic
runTest()

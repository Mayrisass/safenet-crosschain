import { loadFixture, impersonateAccount, setBalance, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import {
  deployAttestationHandler,
  deployEntryPoint,
  deployLocalMessageSender,
  deployUserGuaranteesHandler,
  deployProtocolGuarantees,
  deployLocalMessageReceiver
} from '../deploy'
import { Attestation } from '../typechain-types/src/test/TestAttestation'
import { RecordKind } from './utils/attestation'

describe('SafenetProtocolGuarantees', function () {
  async function fixture() {
    const { chainId } = await ethers.provider.getNetwork()
    const [_deployer, manager, other, safe] = await ethers.getSigners()

    const { protocolGuarantees, options: protocolGuaranteesOptions } = await deployProtocolGuarantees({
      DAO: manager.address
    })

    const { userGuaranteesHandler } = await deployUserGuaranteesHandler({
      manager: manager.address
    })

    const { messageSender } = await deployLocalMessageSender({})
    const { messageReceiver } = await deployLocalMessageReceiver({ messageSender: await messageSender.getAddress() })

    const {
      attestationHandler,
      options: { delay }
    } = await deployAttestationHandler({
      manager: manager.address,
      protocolGuarantees: await protocolGuarantees.getAddress(),
      userGuaranteesHandler: await userGuaranteesHandler.getAddress(),
      messageSender: await messageSender.getAddress(),
      messageReceiver: await messageReceiver.getAddress()
    })
    await protocolGuarantees.connect(manager).updateAttestationHandler(attestationHandler)

    const { entryPoint } = await deployEntryPoint({
      attestationHandler: await attestationHandler.getAddress(),
      messageSender: await messageSender.getAddress(),
      messageReceiver: await messageReceiver.getAddress()
    })

    await attestationHandler.connect(manager).scheduleMessageSenderUpdate(messageSender)
    await attestationHandler.connect(manager).scheduleMessageReceiverUpdate(messageReceiver)
    await time.increase(delay)
    await attestationHandler.updateMessageSender()
    await attestationHandler.updateMessageReceiver()

    const messageReceiverAddress = await messageReceiver.getAddress()
    await impersonateAccount(messageReceiverAddress)
    await setBalance(messageReceiverAddress, ethers.parseEther('100'))
    const messageReceiverImpersonator = await ethers.getSigner(messageReceiverAddress)

    const Attestation = await ethers.getContractFactory('TestAttestation')
    const attestation = await Attestation.deploy()

    const spends = [
      {
        token: ethers.hexlify(ethers.randomBytes(20)),
        amount: ethers.parseEther('1')
      },
      {
        token: ethers.hexlify(ethers.randomBytes(20)),
        amount: ethers.parseEther('1')
      }
    ]

    const debits = [
      {
        chainId: 1,
        safe: safe.address,
        token: ethers.hexlify(ethers.randomBytes(20)),
        amount: ethers.parseEther('1'),
        feeBeneficiary: ethers.ZeroAddress,
        feeAmount: 0
      },
      {
        chainId: 2,
        safe: safe.address,
        token: ethers.hexlify(ethers.randomBytes(20)),
        amount: ethers.parseEther('1'),
        feeBeneficiary: ethers.ZeroAddress,
        feeAmount: 0
      }
    ]

    const records = [
      {
        kind: RecordKind.PRE,
        recorder: ethers.hexlify(ethers.randomBytes(20)),
        data: ethers.hexlify(ethers.randomBytes(32))
      },
      {
        kind: RecordKind.POST,
        recorder: ethers.hexlify(ethers.randomBytes(20)),
        data: ethers.hexlify(ethers.randomBytes(32))
      }
    ]

    const attestationV1 = {
      entryPoint: ethers.hexlify(ethers.randomBytes(20)),
      safe: safe.address,
      timestamp: await time.latest(),
      safeTxHash: ethers.hexlify(ethers.randomBytes(32)),
      liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
      spends: spends,
      debits: debits,
      records: records
    }

    const attestationHash = await attestation.getAttestationHash(chainId, attestationHandler, attestationV1)

    const attestationHandleV1 = {
      attestationHash: attestationHash,
      safe: attestationV1.safe,
      attestationTimestamp: attestationV1.timestamp
    }

    const attestationHeaderV1: Attestation.AttestationHeaderStruct & { domainSeparator: string } = {
      domainSeparator: await attestation.getDomainSeparator(chainId, attestationHandler),
      entryPoint: attestationV1.entryPoint,
      safe: attestationV1.safe,
      timestamp: attestationV1.timestamp,
      safeTxHash: attestationV1.safeTxHash,
      liquidityProvider: attestationV1.liquidityProvider,
      spendsRoot: await attestation.hashSpends(attestationV1.spends),
      debitsRoot: await attestation.hashDebits(attestationV1.debits),
      recordsRoot: await attestation.hashRecords(attestationV1.records)
    }

    const feeConfig = {
      beneficiary: other.address,
      flat: ethers.parseEther('1'),
      ratio: ethers.parseEther('0.1')
    }
    const tokenAddress = ethers.resolveAddress(ethers.hexlify(ethers.randomBytes(20)))

    return {
      chainId,
      manager,
      other,
      attestationHandler,
      delay,
      messageSender,
      messageReceiverImpersonator,
      attestation,
      entryPoint,
      protocolGuarantees,
      attestationV1,
      attestationHandleV1,
      attestationHeaderV1,
      feeConfig,
      tokenAddress,
      protocolGuaranteesOptions
    }
  }

  describe('setup', function () {
    it('Should support the ISafenetGuarantee interface', async function () {
      const ISAFENET_GUARANTEE_INTERFACE_ID = '0x7f83688e'

      const { protocolGuarantees } = await loadFixture(fixture)

      expect(await protocolGuarantees.supportsInterface(ISAFENET_GUARANTEE_INTERFACE_ID)).to.be.true
    })
  })

  describe('updateAttestationHandler', function () {
    it('Should update the attestation handler', async function () {
      const { manager, protocolGuarantees, attestationHandler, other } = await loadFixture(fixture)

      expect(await protocolGuarantees.attestationHandler()).to.equal(attestationHandler)
      await protocolGuarantees.connect(manager).updateAttestationHandler(other)
      expect(await protocolGuarantees.attestationHandler()).to.equal(other)
    })

    it('Should emit an event', async function () {
      const { manager, protocolGuarantees, attestationHandler, other } = await loadFixture(fixture)

      await expect(protocolGuarantees.connect(manager).updateAttestationHandler(other))
        .to.emit(protocolGuarantees, 'AttestationHandlerUpdated')
        .withArgs(attestationHandler, other)
    })

    it('Should revert if the caller is not the manager', async function () {
      const { protocolGuarantees, other } = await loadFixture(fixture)

      await expect(protocolGuarantees.connect(other).updateAttestationHandler(other))
        .to.be.revertedWithCustomError(protocolGuarantees, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleFeeUpdate', function () {
    it('Should schedule the fee update', async function () {
      const { chainId, manager, protocolGuarantees, feeConfig, tokenAddress, protocolGuaranteesOptions } =
        await loadFixture(fixture)

      expect(await protocolGuarantees.fees(chainId, tokenAddress)).to.deep.equal([ethers.ZeroAddress, 0, 0])
      await protocolGuarantees.connect(manager).scheduleFeeUpdate(chainId, tokenAddress, feeConfig)

      const latestBlockTimestamp = BigInt(await time.latest())
      const updateValidAt = protocolGuaranteesOptions.delay + latestBlockTimestamp

      const scheduledFeeUpdate = await protocolGuarantees.scheduledFeeUpdates(chainId, tokenAddress)
      expect(scheduledFeeUpdate).to.deep.equal([Object.values(feeConfig), updateValidAt])
    })

    it('Should emit an event', async function () {
      const { chainId, manager, protocolGuarantees, feeConfig, tokenAddress, protocolGuaranteesOptions } =
        await loadFixture(fixture)

      const latestBlockTimestamp = BigInt(await time.latest())

      await expect(protocolGuarantees.connect(manager).scheduleFeeUpdate(chainId, tokenAddress, feeConfig))
        .to.emit(protocolGuarantees, 'FeeUpdateScheduled')
        .withArgs(
          chainId,
          tokenAddress,
          Object.values(feeConfig),
          protocolGuaranteesOptions.delay + latestBlockTimestamp + 1n // 1 for the current block
        )
    })

    it('Should revert if the caller is not the manager', async function () {
      const { chainId, other, protocolGuarantees, feeConfig, tokenAddress } = await loadFixture(fixture)

      await expect(protocolGuarantees.connect(other).scheduleFeeUpdate(chainId, tokenAddress, feeConfig))
        .to.be.revertedWithCustomError(protocolGuarantees, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })

    it('Should revert if the fee update has already been scheduled', async function () {
      const { chainId, manager, protocolGuarantees, feeConfig, tokenAddress } = await loadFixture(fixture)

      await protocolGuarantees.connect(manager).scheduleFeeUpdate(chainId, tokenAddress, feeConfig)
      await expect(
        protocolGuarantees.connect(manager).scheduleFeeUpdate(chainId, tokenAddress, feeConfig)
      ).to.be.revertedWithCustomError(protocolGuarantees, 'FeeUpdateAlreadyScheduled')
    })
  })

  describe('finalizeFeeUpdate', function () {
    it('Should finalize a fee update', async function () {
      const { chainId, manager, protocolGuarantees, feeConfig, tokenAddress } = await loadFixture(fixture)

      expect(await protocolGuarantees.fees(chainId, tokenAddress)).to.deep.equal([ethers.ZeroAddress, 0, 0])
      await protocolGuarantees.connect(manager).scheduleFeeUpdate(chainId, tokenAddress, feeConfig)

      const [, validAt] = await protocolGuarantees.scheduledFeeUpdates(chainId, tokenAddress)
      await time.increaseTo(validAt)

      await protocolGuarantees.connect(manager).finalizeFeeUpdate(chainId, tokenAddress)
      expect(await protocolGuarantees.fees(chainId, tokenAddress)).to.deep.equal(Object.values(feeConfig))
    })

    it('Should cleanup the scheduled fee update', async function () {
      const { chainId, manager, protocolGuarantees, feeConfig, tokenAddress } = await loadFixture(fixture)

      await protocolGuarantees.connect(manager).scheduleFeeUpdate(chainId, tokenAddress, feeConfig)
      const [, validAt] = await protocolGuarantees.scheduledFeeUpdates(chainId, tokenAddress)
      await time.increaseTo(validAt)
      await protocolGuarantees.connect(manager).finalizeFeeUpdate(chainId, tokenAddress)

      const scheduledFeeUpdate = await protocolGuarantees.scheduledFeeUpdates(chainId, tokenAddress)
      expect(scheduledFeeUpdate).to.deep.equal([[ethers.ZeroAddress, 0, 0], 0])
    })

    it('Should revert if the fee update has not been scheduled', async function () {
      const { chainId, manager, protocolGuarantees, tokenAddress } = await loadFixture(fixture)

      await expect(
        protocolGuarantees.connect(manager).finalizeFeeUpdate(chainId, tokenAddress)
      ).to.be.revertedWithCustomError(protocolGuarantees, 'FeeUpdateNotScheduled')
    })

    it('Should revert if the fee update is not ready yet', async function () {
      const { chainId, manager, protocolGuarantees, tokenAddress, feeConfig } = await loadFixture(fixture)

      expect(await protocolGuarantees.fees(chainId, tokenAddress)).to.deep.equal([ethers.ZeroAddress, 0, 0])
      await protocolGuarantees.connect(manager).scheduleFeeUpdate(chainId, tokenAddress, feeConfig)

      const [, validAt] = await protocolGuarantees.scheduledFeeUpdates(chainId, tokenAddress)

      const nextBlockTimestamp = BigInt(await time.latest()) + 1n

      await expect(protocolGuarantees.connect(manager).finalizeFeeUpdate(chainId, tokenAddress))
        .to.be.revertedWithCustomError(protocolGuarantees, 'FeeUpdateNotReadyYet')
        .withArgs(nextBlockTimestamp, validAt)
    })
  })

  describe('prove', function () {
    it('Should prove an attestation correctly', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1,
        attestationHeaderV1
      } = await loadFixture(fixture)

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [attestationHeaderV1, attestationV1.spends, attestationV1.debits]
      )

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      expect(await protocolGuarantees.isAttestationProvenNow(attestationHandleV1)).to.be.false
      await attestationHandler.proveProtocolGuarantee(attestationHandleV1, data)
      expect(await protocolGuarantees.isAttestationProvenNow(attestationHandleV1)).to.be.true
    })

    it('Should emit an event when an attestation is proven', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1,
        attestationHeaderV1
      } = await loadFixture(fixture)

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [attestationHeaderV1, attestationV1.spends, attestationV1.debits]
      )

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await expect(attestationHandler.proveProtocolGuarantee(attestationHandleV1, data))
        .to.emit(protocolGuarantees, 'ProtocolGuaranteeProven')
        .withArgs(attestationHandleV1.attestationHash)
    })

    it('Should not be possible to prove an attestation which is already proved', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1,
        attestationHeaderV1
      } = await loadFixture(fixture)

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [attestationHeaderV1, attestationV1.spends, attestationV1.debits]
      )

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await attestationHandler.proveProtocolGuarantee(attestationHandleV1, data)
      await expect(attestationHandler.proveProtocolGuarantee(attestationHandleV1, data)).to.be.revertedWithCustomError(
        protocolGuarantees,
        'AttestationAlreadyProven'
      )
    })

    it('Should not prove an attestation without attestation known by attestation handler', async function () {
      const { attestationHandler, protocolGuarantees, attestationV1, attestationHandleV1, attestationHeaderV1 } =
        await loadFixture(fixture)

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [attestationHeaderV1, attestationV1.spends, attestationV1.debits]
      )

      await expect(attestationHandler.proveProtocolGuarantee(attestationHandleV1, data)).to.be.revertedWithCustomError(
        protocolGuarantees,
        'AttestationNotFound'
      )
    })

    it('Should not be possible to prove an attestation with wrong spend data', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestation,
        attestationV1,
        attestationHandleV1,
        attestationHeaderV1
      } = await loadFixture(fixture)

      const corruptSpends = [{ ...attestationV1.spends[0] }]

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [attestationHeaderV1, corruptSpends, attestationV1.debits]
      )

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await expect(attestationHandler.proveProtocolGuarantee(attestationHandleV1, data))
        .to.be.revertedWithCustomError(protocolGuarantees, 'InvalidSpendsRoot')
        .withArgs(await attestation.hashSpends(corruptSpends))
    })

    it('Should not be possible to prove an attestation with wrong debit data', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestation,
        attestationV1,
        attestationHandleV1,
        attestationHeaderV1
      } = await loadFixture(fixture)

      const corruptDebits = [{ ...attestationV1.debits[0] }]

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [attestationHeaderV1, attestationV1.spends, corruptDebits]
      )

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await expect(attestationHandler.proveProtocolGuarantee(attestationHandleV1, data))
        .to.be.revertedWithCustomError(protocolGuarantees, 'InvalidDebitsRoot')
        .withArgs(await attestation.hashDebits(corruptDebits))
    })

    it('Should not be possible to prove an attestation with wrong attestation data', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestation,
        attestationV1,
        attestationHandleV1,
        attestationHeaderV1
      } = await loadFixture(fixture)

      const corruptAttestation = { ...attestationHeaderV1 }
      corruptAttestation.safe = ethers.ZeroAddress

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [corruptAttestation, attestationV1.spends, attestationV1.debits]
      )

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await expect(attestationHandler.proveProtocolGuarantee(attestationHandleV1, data))
        .to.be.revertedWithCustomError(protocolGuarantees, 'InvalidAttestationHash')
        .withArgs(await attestation.getAttestationHeaderHash(corruptAttestation))
    })

    it('Should not be possible to prove an attestation with wrong safe address in attestation detail', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1,
        attestationHeaderV1
      } = await loadFixture(fixture)

      const wrongSafeInAttestationHandle = { ...attestationHandleV1 }
      while (wrongSafeInAttestationHandle.safe === attestationHeaderV1.safe) {
        // The address has to be checksummed for the withArgs check to work
        wrongSafeInAttestationHandle.safe = ethers.getAddress(ethers.hexlify(ethers.randomBytes(20)))
      }

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [attestationHeaderV1, attestationV1.spends, attestationV1.debits]
      )

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await expect(attestationHandler.proveProtocolGuarantee(wrongSafeInAttestationHandle, data))
        .to.be.revertedWithCustomError(protocolGuarantees, 'SafeAddressMismatch')
        .withArgs(wrongSafeInAttestationHandle.safe, attestationHeaderV1.safe)
    })

    it('Should not be possible to prove an attestation with wrong safe address in debit detail', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        attestation,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1,
        attestationHeaderV1
      } = await loadFixture(fixture)

      const invalidDebits = [{ ...attestationV1.debits[0] }]
      while (invalidDebits[0].safe === attestationV1.safe) {
        // The address has to be checksummed for the withArgs check to work
        invalidDebits[0].safe = ethers.getAddress(ethers.hexlify(ethers.randomBytes(20)))
      }

      const newAttestationV1 = { ...attestationV1, debits: invalidDebits }

      const newAttestationHash = await attestation.getAttestationHash(chainId, attestationHandler, newAttestationV1)

      const newAttestationHandleV1 = { ...attestationHandleV1, attestationHash: newAttestationHash }

      const newAttestationHeaderV1 = {
        ...attestationHeaderV1,
        debitsRoot: await attestation.hashDebits(newAttestationV1.debits)
      }

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [newAttestationHeaderV1, newAttestationV1.spends, newAttestationV1.debits]
      )

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, newAttestationHandleV1.attestationHash)

      await expect(attestationHandler.proveProtocolGuarantee(newAttestationHandleV1, data))
        .to.be.revertedWithCustomError(protocolGuarantees, 'SafeAddressMismatch')
        .withArgs(invalidDebits[0].safe, newAttestationHeaderV1.safe)
    })

    it('Should not be possible to prove an attestation with wrong fee amount', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1,
        attestationHeaderV1,
        feeConfig
      } = await loadFixture(fixture)

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [attestationHeaderV1, attestationV1.spends, attestationV1.debits]
      )

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await protocolGuarantees
        .connect(manager)
        .scheduleFeeUpdate(attestationV1.debits[0].chainId, attestationV1.debits[0].token, { ...feeConfig, ratio: 0 })

      const [, validAt] = await protocolGuarantees.scheduledFeeUpdates(
        attestationV1.debits[0].chainId,
        attestationV1.debits[0].token
      )
      await time.increaseTo(validAt)
      await protocolGuarantees
        .connect(manager)
        .finalizeFeeUpdate(attestationV1.debits[0].chainId, attestationV1.debits[0].token)

      await expect(attestationHandler.proveProtocolGuarantee(attestationHandleV1, data))
        .to.be.revertedWithCustomError(protocolGuarantees, 'InvalidDebitFee')
        .withArgs(attestationV1.debits[0].feeAmount, feeConfig.flat)
    })

    it('Should not be possible to prove an attestation with wrong fee beneficiary', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1,
        attestationHeaderV1
      } = await loadFixture(fixture)

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [attestationHeaderV1, attestationV1.spends, attestationV1.debits]
      )

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      const feeConfig = {
        beneficiary: ethers.resolveAddress(ethers.hexlify(ethers.randomBytes(20))),
        flat: 0,
        ratio: 0
      }

      await protocolGuarantees
        .connect(manager)
        .scheduleFeeUpdate(attestationV1.debits[0].chainId, attestationV1.debits[0].token, feeConfig)

      const [, validAt] = await protocolGuarantees.scheduledFeeUpdates(
        attestationV1.debits[0].chainId,
        attestationV1.debits[0].token
      )
      await time.increaseTo(validAt)
      await protocolGuarantees
        .connect(manager)
        .finalizeFeeUpdate(attestationV1.debits[0].chainId, attestationV1.debits[0].token)

      await expect(attestationHandler.proveProtocolGuarantee(attestationHandleV1, data))
        .to.be.revertedWithCustomError(protocolGuarantees, 'InvalidDebitFeeBeneficiary')
        .withArgs(attestationV1.debits[0].feeBeneficiary, feeConfig.beneficiary)
    })

    it('Should not be possible to prove an attestation with spend not equal to debit', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        attestation,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1,
        attestationHeaderV1
      } = await loadFixture(fixture)

      const invalidDebits = [{ ...attestationV1.debits[0] }]
      invalidDebits[0].amount = ethers.parseEther('3')

      const newAttestationV1 = { ...attestationV1, debits: invalidDebits }

      const newAttestationHash = await attestation.getAttestationHash(chainId, attestationHandler, newAttestationV1)

      const newAttestationHandleV1 = { ...attestationHandleV1, attestationHash: newAttestationHash }

      const newAttestationHeaderV1 = {
        ...attestationHeaderV1,
        debitsRoot: await attestation.hashDebits(newAttestationV1.debits)
      }

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [newAttestationHeaderV1, newAttestationV1.spends, newAttestationV1.debits]
      )

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, newAttestationHandleV1.attestationHash)

      await expect(attestationHandler.proveProtocolGuarantee(newAttestationHandleV1, data))
        .to.be.revertedWithCustomError(protocolGuarantees, 'InvalidSpendSum')
        .withArgs(
          newAttestationV1.spends.reduce((sum, spend) => sum + spend.amount, 0n),
          newAttestationV1.debits.reduce((sum, debit) => sum + debit.amount, 0n)
        )
    })

    it('Should not be possible to prove an attestation without attestation handler', async function () {
      const { other, protocolGuarantees, attestationV1, attestationHandleV1, attestationHeaderV1 } =
        await loadFixture(fixture)

      const data = ethers.AbiCoder.defaultAbiCoder().encode(
        [
          'tuple(bytes32 domainSeparator, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)',
          'tuple(address token, uint256 amount)[]',
          'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'
        ],
        [attestationHeaderV1, attestationV1.spends, attestationV1.debits]
      )

      await expect(protocolGuarantees.connect(other).prove(attestationHandleV1, data)).to.be.revertedWithCustomError(
        protocolGuarantees,
        'OnlyAttestationHandler'
      ).withArgs
    })
  })
})

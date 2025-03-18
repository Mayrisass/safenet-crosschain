import { loadFixture, impersonateAccount, setBalance, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { OnlyAllowedDebitTokenUserGuarantee } from '../../typechain-types'
import { Attestation } from '../../typechain-types/src/test/TestAttestation'
import {
  deployAttestationHandler,
  deployEntryPoint,
  deployLocalMessageSender,
  deployUserGuaranteesHandler,
  deployProtocolGuarantees,
  deployLocalMessageReceiver
} from '../deploy'
import { deterministicDeployment } from '../deploy/util/create2'
import { debits, onlyAllowedDebitTokenUserGuaranteeDataTypes, records, spends } from '../utils/constants'

describe('OnlyAllowedDebitTokenUserGuarantee', function () {
  async function fixture() {
    const { chainId } = await ethers.provider.getNetwork()
    const [_deployer, owner, other, safe] = await ethers.getSigners()

    const { protocolGuarantees, options: protocolGuaranteesOptions } = await deployProtocolGuarantees({
      owner: owner.address
    })

    const { userGuaranteesHandler } = await deployUserGuaranteesHandler({
      owner: owner.address
    })

    const { messageSender } = await deployLocalMessageSender({})
    const { messageReceiver } = await deployLocalMessageReceiver({ messageSender: await messageSender.getAddress() })

    const {
      attestationHandler,
      options: { delay }
    } = await deployAttestationHandler({
      owner: owner.address,
      protocolGuarantees: await protocolGuarantees.getAddress(),
      userGuaranteesHandler: await userGuaranteesHandler.getAddress(),
      messageSender: await messageSender.getAddress(),
      messageReceiver: await messageReceiver.getAddress()
    })

    const { entryPoint } = await deployEntryPoint({
      attestationHandler: await attestationHandler.getAddress(),
      messageSender: await messageSender.getAddress(),
      messageReceiver: await messageReceiver.getAddress()
    })

    await attestationHandler.connect(owner).scheduleMessageSenderUpdate(messageSender)
    await attestationHandler.connect(owner).scheduleMessageReceiverUpdate(messageReceiver)
    await time.increase(delay)
    await attestationHandler.finalizeMessageSenderUpdate()
    await attestationHandler.finalizeMessageReceiverUpdate()

    const messageReceiverAddress = await messageReceiver.getAddress()
    await impersonateAccount(messageReceiverAddress)
    await setBalance(messageReceiverAddress, ethers.parseEther('100'))
    const messageReceiverImpersonator = await ethers.getSigner(messageReceiverAddress)

    const Attestation = await ethers.getContractFactory('TestAttestation')
    const attestation = await Attestation.deploy()

    const attestationV1 = {
      chainId: chainId,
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
      ...attestationV1,
      domainSeparator: await attestation.getDomainSeparator(chainId, attestationHandler),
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

    const OnlyAllowedDebitTokenUserGuarantee = await ethers.getContractFactory('OnlyAllowedDebitTokenUserGuarantee')
    const onlyAllowedDebitTokenUserGuarantee = (await deterministicDeployment(OnlyAllowedDebitTokenUserGuarantee, [
      debits.map((debit) => debit.chainId),
      debits.map((debit) => debit.token)
    ])) as unknown as OnlyAllowedDebitTokenUserGuarantee

    return {
      chainId,
      owner,
      other,
      safe,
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
      protocolGuaranteesOptions,
      onlyAllowedDebitTokenUserGuarantee
    }
  }

  describe('setup', function () {
    it('Should support the ISafenetGuarantee interface', async function () {
      const ISAFENET_GUARANTEE_INTERFACE_ID = '0x7f83688e'

      const { onlyAllowedDebitTokenUserGuarantee } = await loadFixture(fixture)

      expect(await onlyAllowedDebitTokenUserGuarantee.supportsInterface(ISAFENET_GUARANTEE_INTERFACE_ID)).to.be.true
    })
  })

  describe('prove', function () {
    it('Should prove an attestation correctly', async function () {
      const { attestationV1, attestationHandleV1, attestationHeaderV1, onlyAllowedDebitTokenUserGuarantee } =
        await loadFixture(fixture)

      const data = ethers.AbiCoder.defaultAbiCoder().encode(onlyAllowedDebitTokenUserGuaranteeDataTypes, [
        attestationHeaderV1,
        attestationV1.debits
      ])

      expect(await onlyAllowedDebitTokenUserGuarantee.isAttestationProvenNow(attestationHandleV1)).to.be.false
      await onlyAllowedDebitTokenUserGuarantee.prove(attestationHandleV1, data)
      expect(await onlyAllowedDebitTokenUserGuarantee.isAttestationProvenNow(attestationHandleV1)).to.be.true
    })

    it('Should not be possible to prove an attestation which is already proved', async function () {
      const { attestationV1, attestationHandleV1, attestationHeaderV1, onlyAllowedDebitTokenUserGuarantee } =
        await loadFixture(fixture)

      const data = ethers.AbiCoder.defaultAbiCoder().encode(onlyAllowedDebitTokenUserGuaranteeDataTypes, [
        attestationHeaderV1,
        attestationV1.debits
      ])

      await onlyAllowedDebitTokenUserGuarantee.prove(attestationHandleV1, data)
      await expect(onlyAllowedDebitTokenUserGuarantee.prove(attestationHandleV1, data)).to.be.revertedWith(
        'AttestationAlreadyProven'
      )
    })

    it('Should not be possible to prove an attestation with wrong debit data', async function () {
      const { attestationV1, attestationHandleV1, attestationHeaderV1, onlyAllowedDebitTokenUserGuarantee } =
        await loadFixture(fixture)

      const corruptDebits = [{ ...attestationV1.debits[0] }]

      const data = ethers.AbiCoder.defaultAbiCoder().encode(onlyAllowedDebitTokenUserGuaranteeDataTypes, [
        attestationHeaderV1,
        corruptDebits
      ])

      await expect(onlyAllowedDebitTokenUserGuarantee.prove(attestationHandleV1, data)).to.be.revertedWith(
        'InvalidDebitsRoot'
      )
    })

    it('Should not be possible to prove an attestation with wrong attestation data', async function () {
      const { attestationV1, attestationHandleV1, attestationHeaderV1, onlyAllowedDebitTokenUserGuarantee } =
        await loadFixture(fixture)

      const corruptAttestation = { ...attestationHeaderV1, safe: ethers.ZeroAddress }

      const data = ethers.AbiCoder.defaultAbiCoder().encode(onlyAllowedDebitTokenUserGuaranteeDataTypes, [
        corruptAttestation,
        attestationV1.debits
      ])

      await expect(onlyAllowedDebitTokenUserGuarantee.prove(attestationHandleV1, data)).to.be.revertedWith(
        'InvalidAttestationHash'
      )
    })

    it('Should not be possible to prove an attestation with token not approved earlier', async function () {
      const { chainId, safe, attestation, attestationHandler, onlyAllowedDebitTokenUserGuarantee } =
        await loadFixture(fixture)

      const newDebits = debits.map((debit) => ({
        ...debit,
        chainId: 1n
      }))

      const attestationV1 = {
        chainId: chainId,
        entryPoint: ethers.hexlify(ethers.randomBytes(20)),
        safe: safe.address,
        timestamp: await time.latest(),
        safeTxHash: ethers.hexlify(ethers.randomBytes(32)),
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        spends: spends,
        debits: newDebits,
        records: records
      }

      const attestationHash = await attestation.getAttestationHash(chainId, attestationHandler, attestationV1)

      const attestationHandleV1 = {
        attestationHash: attestationHash,
        safe: attestationV1.safe,
        attestationTimestamp: attestationV1.timestamp
      }

      const attestationHeaderV1: Attestation.AttestationHeaderStruct & { domainSeparator: string } = {
        ...attestationV1,
        domainSeparator: await attestation.getDomainSeparator(chainId, attestationHandler),
        liquidityProvider: attestationV1.liquidityProvider,
        spendsRoot: await attestation.hashSpends(attestationV1.spends),
        debitsRoot: await attestation.hashDebits(attestationV1.debits),
        recordsRoot: await attestation.hashRecords(attestationV1.records)
      }

      const data = ethers.AbiCoder.defaultAbiCoder().encode(onlyAllowedDebitTokenUserGuaranteeDataTypes, [
        attestationHeaderV1,
        attestationV1.debits
      ])

      await expect(onlyAllowedDebitTokenUserGuarantee.prove(attestationHandleV1, data)).to.be.revertedWith(
        'TokenNotAllowed'
      )
    })
  })
})

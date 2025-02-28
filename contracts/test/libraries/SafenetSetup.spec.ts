import { expect } from 'chai'
import hre, { ethers } from 'hardhat'

import { deployGuard, deploySafeContracts, deploySafenetSetup } from '../deploy'
import { createSafe, GUARD_STORAGE_SLOT } from '../utils/safe'
import { sameHexString } from '../utils/strings'

type HardhatTraceLog = {
  depth: number
  gas: number
  gasCost: number
  op: string
  pc: number
  stack: string[]
  storage: { [key: string]: string }
  memory: string
}

type HardhatTrace = {
  failed: boolean
  gas: number
  returnValue: string
  structLogs: HardhatTraceLog[]
}

describe('SafenetSetup', function () {
  async function fixture() {
    const [owner] = await ethers.getSigners()

    // We need to deploy the guard because when the guard is enabled, there's an ERC-165 interface check inside the Safe contract
    const { guard } = await deployGuard({ owner: owner.address })

    // Deploy SafenetSetup
    const { safenetSetup } = await deploySafenetSetup()

    return { safenetSetup, owner, guard }
  }

  describe('optIn', function () {
    it('Should setup a Safe with a guard and a module hardcoded in the SafenetSetup contract', async function () {
      const { safenetSetup, owner, guard } = await fixture()

      const [moduleAddress, guardAddress] = await safenetSetup.getSafenetContracts(
        (await ethers.provider.getNetwork()).chainId
      )
      expect(await guard.getAddress()).to.equal(guardAddress, 'Safenet Setup contract guard address mismatch')

      // Deploy a Safe with Safenet enabled (via SafenetSetup contract)
      const { safeProxyFactory, safe: safeSingleton } = await deploySafeContracts()
      const safe = await createSafe({ owner, safenetSetup, safeProxyFactory, singleton: safeSingleton })

      // Check that the guard is attached to the safe
      const guardAddr = ethers.getAddress(ethers.dataSlice(await safe.getStorageAt(GUARD_STORAGE_SLOT, 1), 12))
      expect(guardAddr).to.equal(guard)

      // Check that the module is enabled
      const moduleEnabled = await safe.isModuleEnabled(moduleAddress)
      expect(moduleEnabled).to.be.true
    })

    it("doesn't touch other storage slots", async function () {
      const { safenetSetup, owner } = await fixture()
      const { safe: safeSingleton, safeProxyFactory } = await deploySafeContracts()
      const safenetSetupAddress = await safenetSetup.getAddress()

      const [moduleAddress, guardAddress] = await safenetSetup.getSafenetContracts(
        (await ethers.provider.getNetwork()).chainId
      )

      const SAFE_MODULES_STORAGE_SLOT = 1
      const expectedModuleSentinelStorageSlot = hre.ethers.keccak256(
        hre.ethers.AbiCoder.defaultAbiCoder().encode(
          ['bytes32', 'uint256'],
          // it will be stored at the sentinel value of the mapping, e.g, safeModules[sentinel(0x1)] = moduleAddress
          [ethers.zeroPadValue('0x01', 32), SAFE_MODULES_STORAGE_SLOT]
        )
      )
      const expectedModuleStorageSlot = hre.ethers.keccak256(
        hre.ethers.AbiCoder.defaultAbiCoder().encode(
          ['bytes32', 'uint256'],
          [ethers.zeroPadValue(moduleAddress, 32), SAFE_MODULES_STORAGE_SLOT]
        )
      )

      // Setup Safenet as part of the Safe creation
      const setupTo = safenetSetup.target
      const setupData = safenetSetup.interface.encodeFunctionData('optIn')

      const initializer = safeSingleton.interface.encodeFunctionData('setup', [
        [await owner.getAddress()],
        1,
        setupTo,
        setupData,
        ethers.ZeroAddress,
        ethers.ZeroAddress,
        0,
        ethers.ZeroAddress
      ])
      const saltNonce = ethers.toBigInt(ethers.randomBytes(32))

      const safeDeploymentTx = await safeProxyFactory
        .createProxyWithNonce(safeSingleton, initializer, saltNonce)
        .then((tx) => tx.wait())
      if (!safeDeploymentTx) {
        throw new Error('Safe deployment transaction not found')
      }

      // I decided to use tracing for this test because it gives an overview of all the storage slots involved in the transaction
      // Alternatively, one could use `eth_getStorageAt` to check storage slots directly
      // But that would not guarantee that other storage slots were not touched during the transaction
      const trace = (await hre.network.provider.send('debug_traceTransaction', [safeDeploymentTx.hash])) as HardhatTrace
      // Hardhat uses the most basic struct/opcode logger tracer: https://geth.ethereum.org/docs/developers/evm-tracing/built-in-tracers#struct-opcode-logger
      // To find the "snapshot" of the storage before the DELEGATECALL into the library, we need to find the first DELEGATECALL opcode calling into the library
      // To do that, we search for the DELEGATECALL opcode with the stack input pointing to the library address
      const delegateCallIntoTheLib = trace.structLogs.findIndex(
        (log) =>
          log.op === 'DELEGATECALL' &&
          sameHexString(log.stack[log.stack.length - 2], ethers.zeroPadValue(safenetSetupAddress, 32).slice(2))
      )
      const preDelegateCallStorage = trace.structLogs[delegateCallIntoTheLib].storage

      // The SafeSetup event is emitted after the Safe is set up
      // To get the storage snapshot after the Safe is set up, we need to find the LOG2 opcode with the topic input on the stack equal the SafeSetup event signature
      const SAFE_SETUP_EVENT_SIGNATURE = safeSingleton.interface.getEvent('SafeSetup')?.topicHash
      if (!SAFE_SETUP_EVENT_SIGNATURE) {
        throw new Error('SafeSetup event not found')
      }

      const postSafeSetup = trace.structLogs.find(
        (log, index) =>
          log.op === 'LOG2' &&
          log.stack[log.stack.length - 3] === SAFE_SETUP_EVENT_SIGNATURE.slice(2) &&
          index > delegateCallIntoTheLib
      )
      if (!postSafeSetup) {
        throw new Error('No SafeSetup event')
      }
      const postSafeSetupStorage = postSafeSetup.storage

      for (const [key, value] of Object.entries(postSafeSetupStorage)) {
        // The guard storage slot must equal the guard address
        if (sameHexString(key, ethers.zeroPadValue(GUARD_STORAGE_SLOT, 32))) {
          expect(sameHexString(ethers.zeroPadValue(guardAddress, 32), value), 'Guard storage slot mismatch').to.be.true
        } else if (sameHexString(key, expectedModuleSentinelStorageSlot)) {
          // The sentinel value of the safeModules mapping must equal the module address
          expect(sameHexString(ethers.zeroPadValue(moduleAddress, 32), value), 'Module storage slot mismatch').to.be
            .true
          // The module storage slot must equal the sentinel value of the safeModules mapping
        } else if (sameHexString(key, expectedModuleStorageSlot)) {
          expect(sameHexString(ethers.zeroPadValue('0x01', 32), value), 'Module storage slot mismatch').to.be.true
        } else {
          // All other storage slots must be the same as before the DELEGATECALL
          if (key in preDelegateCallStorage) {
            expect(sameHexString(preDelegateCallStorage[key], value), `Storage slot ${key} mismatch`).to.be.true
          } else {
            // This special case is needed because the SafeToL2Setup library inherits the SafeStorage library
            // And that makes the tracer report all the storage slots in the SafeStorage library as well
            // Even though if they were not touched during the transaction
            expect(sameHexString(value, '0'.repeat(64)), `Storage slot ${key} mismatch`).to.be.true
          }
        }
      }
    })
  })
})

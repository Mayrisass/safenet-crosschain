import { loadFixture, time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import type { Contract } from "ethers";
import { ethers } from "hardhat";
import { deployGuard, deploySafe } from "../deploy";
import { execTransactionParameters, getSafeTxHash, Operation, signSafeTx } from "./safe";

describe("Guard", function () {
  async function fixture() {
    const [deployer, manager, processor, signer, other] = await ethers.getSigners();

    const {
      guard,
      options: { delay },
    } = await deployGuard({
      manager: manager.address,
    });
    const { safe: singleton, safeProxyFactory } = await deploySafe();

    await guard.connect(manager).approveProcessor(processor);

    const initializer = singleton.interface.encodeFunctionData("setup", [
      [signer.address],
      1,
      ethers.ZeroAddress,
      "0x",
      ethers.ZeroAddress,
      ethers.ZeroAddress,
      0,
      ethers.ZeroAddress,
    ]);
    const saltNonce = 0;
    const safeAddress = await safeProxyFactory.createProxyWithNonce.staticCall(singleton, initializer, saltNonce);
    await safeProxyFactory.createProxyWithNonce(singleton, initializer, saltNonce);
    const safe = singleton.attach(safeAddress).connect(signer) as Contract;

    const safeSignatures = ethers.solidityPacked(["uint256", "uint256", "uint8"], [signer.address, 0, 1]);
    await safe.execTransaction(
      safe,
      0,
      safe.interface.encodeFunctionData("setGuard", [guard.target]),
      0,
      0,
      0,
      0,
      ethers.ZeroAddress,
      ethers.ZeroAddress,
      safeSignatures,
    );
    await deployer.sendTransaction({ to: safe, value: ethers.parseEther("1") });

    return { manager, processor, signer, other, guard, safe, delay, safeSignatures };
  }

  describe("checkTransaction", function () {
    it("Should check the processor signature", async function () {
      const { processor, other, guard, safe, safeSignatures } = await loadFixture(fixture);

      const tx = {
        to: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
        value: ethers.parseEther("0.1"),
        data: "0x",
        operation: Operation.Call,
        safeTxGas: 0,
        baseGas: 0,
        gasPrice: 0,
        gasToken: ethers.ZeroAddress,
        refundReceiver: ethers.ZeroAddress,
      };

      await expect(
        safe.execTransaction(
          ...await execTransactionParameters({
            ...tx,
            signatures: safeSignatures,
          }),
        ),
      ).to.be.revertedWithCustomError(
        {
          interface: new ethers.Interface(["error InvalidSignature()"]),
        },
        "InvalidSignature",
      );
      await expect(
        safe.execTransaction(
          ...await execTransactionParameters({
            ...tx,
            signatures: ethers.concat([
              safeSignatures,
              await signSafeTx(other, safe, { ...tx, nonce: await safe.nonce() }),
            ]),
          }),
        ),
      ).to.be.revertedWithCustomError(guard, "InvalidProcessor");

      await expect(
        safe.execTransaction(
          ...await execTransactionParameters({
            ...tx,
            signatures: ethers.concat([
              safeSignatures,
              await signSafeTx(processor, safe, { ...tx, nonce: await safe.nonce() }),
            ]),
          }),
        ),
      ).to.be.not.be.reverted;
    });

    it("Should allow scheduled transactions", async function () {
      const { guard, safe, safeSignatures, delay } = await loadFixture(fixture);

      const template = {
        value: 0,
        operation: Operation.Call,
        safeTxGas: 0,
        baseGas: 0,
        gasPrice: 0,
        gasToken: ethers.ZeroAddress,
        refundReceiver: ethers.ZeroAddress,
        signatures: safeSignatures,
      };

      const scheduledTxHash = await getSafeTxHash(safe, {
        ...template,
        to: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
        value: ethers.parseEther("0.1"),
        data: "0x",
        nonce: await safe.nonce() + 1n,
      });

      await safe.execTransaction(
        ...await execTransactionParameters({
          ...template,
          to: guard,
          data: guard.interface.encodeFunctionData("approveTxWithDelay", [scheduledTxHash]),
        }),
      );

      const scheduledTx = {
        ...template,
        to: "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
        value: ethers.parseEther("0.1"),
        data: "0x",
        signatures: safeSignatures,
      };

      await expect(
        safe.execTransaction(...await execTransactionParameters(scheduledTx)),
      ).to.be.revertedWithCustomError(guard, "DelayPeriodNotOver");

      await time.increase(delay);
      await expect(
        safe.execTransaction(...await execTransactionParameters(scheduledTx)),
      ).to.not.be.reverted;
    });
  });
});

import cors from "cors";
import { config } from "dotenv";
import { ethers } from "ethers";
import express from "express";

config({ path: '../.env' });

const {
  PAYMASTER_PORT,
  PAYMASTER_PRIVATE_KEY,
} = process.env;

const port = Number(PAYMASTER_PORT ?? 4000);
const host = PAYMASTER_PORT ?? "localhost";

if (!PAYMASTER_PRIVATE_KEY) {
  throw new Error("missing PAYMASTER_PRIVATE_KEY environment variable");
}
const wallet = new ethers.Wallet(PAYMASTER_PRIVATE_KEY);
console.log(`using account ${wallet.address}`);

const paymaster = new ethers.Interface([
  "function releaseFunds(tuple(address,uint256,tuple(uint64,address,address,address,address,uint256)[]) pending)",
]);

express()
  .use(express.json())
  .use(cors())
  .post("/rpc", async (request, response) => {
    try {
      const { jsonrpc, method, params, id } = request.body;
      if (jsonrpc !== "2.0") {
        throw new Error("invalid jsonrpc request");
      }

      console.dir({ jsonrpc, method, params, id }, { depth: null });
      switch (method) {
        case "paymaster_getUserOpPaymasterAndData": {
          const [userOp, { token, amount, fund, chainId }] = params;

          // NOTE: In theory, the paymaster needs to verify A LOT more things than what we are doing
          // here. In particular, we are assuming sufficient locked funds on the source chain but
          // this needs to be verified. Also, we don't really check token addresses either.

          const fee = 1n; // generous...
          const spend = {
            spender: userOp.sender,
            nonce: userOp.nonce,
            token,
            amount,
            funds: [{
              ...fund,
              beneficiary: wallet.address,
              amount: BigInt(amount) + fee,
            }],
            deadline: 0,
            maxCost: ethers.MaxUint256,
            // These probably need to be adjusted to something more reasonable.
            paymasterVerificationGasLimit: 1000000,
            paymasterPostOpGasLimit: 1000000,
          };

          const signature = await wallet.signTypedData(
            {
              chainId,
              verifyingContract: userOp.paymaster,
            },
            {
              Spend: [
                { type: "address", name: "spender" },
                { type: "uint256", name: "nonce" },
                { type: "address", name: "token" },
                { type: "uint256", name: "amount" },
                { type: "Fund[]", name: "funds" },
                { type: "uint48", name: "deadline" },
                { type: "uint256", name: "maxCost" },
                { type: "uint128", name: "paymasterVerificationGasLimit" },
                { type: "uint128", name: "paymasterPostOpGasLimit" },
              ],
              Fund: [
                { type: "uint64", name: "chainSelector" },
                { type: "address", name: "debitor" },
                { type: "address", name: "depositor" },
                { type: "address", name: "beneficiary" },
                { type: "address", name: "token" },
                { type: "uint256", name: "amount" },
              ],
            },
            spend,
          );

          const paymasterData = {
            token: spend.token,
            amount: spend.amount,
            funds: spend.funds,
            deadline: spend.deadline,
            maxCost: spend.maxCost,
            signature,
          };

          const body = {
            jsonrpc,
            result: {
              userOp: {
                ...userOp,
                paymasterVerificationGasLimit: `0x${
                  spend.paymasterVerificationGasLimit.toString(16)
                }`,
                paymasterPostOpGasLimit: `0x${
                  spend.paymasterPostOpGasLimit.toString(16)
                }`,
                paymasterData: ethers.AbiCoder.defaultAbiCoder().encode(
                  ["tuple(address,uint256,tuple(uint64,address,address,address,address,uint256)[],uint48,uint256,bytes)"],
                  [[
                    paymasterData.token,
                    paymasterData.amount,
                    paymasterData.funds.map((fund) => [
                      fund.chainSelector,
                      fund.debitor,
                      fund.depositor,
                      fund.beneficiary,
                      fund.token,
                      fund.amount,
                    ]),
                    paymasterData.deadline,
                    paymasterData.maxCost,
                    paymasterData.signature,
                  ]],
                ),
              },
              releaseFunds: {
                to: userOp.paymaster,
                value: "0x0",
                data: paymaster.encodeFunctionData("releaseFunds", [[
                  paymasterData.token,
                  paymasterData.amount,
                  paymasterData.funds.map((fund) => [
                    fund.chainSelector,
                    fund.debitor,
                    fund.depositor,
                    fund.beneficiary,
                    fund.token,
                    fund.amount,
                  ]),
                ]]),
                operation: 0,
              },
            },
            id,
          };
          console.dir(body, { depth: null });

          response.status(200).json(body);
          return;
        }

        case "paymaster_cosignSafeTransaction": {
          const [safe, transaction, chainId] = params;

          // TODO(nlordell): actually enforce checks here...
          // 1. Safe should be in a known state (no shadow owners or modules)
          // 2. Refund mechanism needs to be accounted when checking for open debits

          const signature = await wallet.signTypedData(
            {
              chainId,
              verifyingContract: safe,
            },
            {
              SafeTx: [
                { type: "address", name: "to" },
                { type: "uint256", name: "value" },
                { type: "bytes", name: "data" },
                { type: "uint8", name: "operation" },
                { type: "uint256", name: "safeTxGas" },
                { type: "uint256", name: "baseGas" },
                { type: "uint256", name: "gasPrice" },
                { type: "address", name: "gasToken" },
                { type: "address", name: "refundReceiver" },
                { type: "uint256", name: "nonce" },
              ]
            },
            transaction,
          );

          const body = {
            jsonrpc,
            result: signature,
            id,
          };
          console.dir(body, { depth: null });

          response.status(200).json(body);
          return
        }

        default:
          throw new Error(`unknown method "${method}"`);
      }
    } catch (err) {
      console.error("ERROR", err);
      response
        .status(400)
        .json({
          error: {
            code: -32000,
            message: "error",
            data: err.message,
          },
        });
    }
  })
  .listen(port, host, () => {
    console.log(`listening on http://${host}:${port}/rpc`);
  });

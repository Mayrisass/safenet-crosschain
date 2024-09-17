import express from "express";
import { ethers } from "ethers";
import { config } from "dotenv";
import {
  calculateSafeTransactionHash,
  calculateModuleTransactionHash,
} from "./utils.mjs";

config({ path: "./.env" });

const { PORT, SIGNER_PRIVATE_KEY } = process.env;

const port = Number(PORT ?? 4000);
const host = PORT ?? "localhost";

if (!SIGNER_PRIVATE_KEY) {
  throw new Error("missing SIGNER_PRIVATE_KEY environment variable");
}
const wallet = new ethers.Wallet(SIGNER_PRIVATE_KEY);
console.log(`using account ${wallet.address}`);

express()
  .use(express.json())
  .post("/rpc", async (request, response) => {
    try {
      const { jsonrpc, method, params, id } = request.body;
      if (jsonrpc !== "2.0") {
        throw new Error("invalid jsonrpc request");
      }

      console.dir({ jsonrpc, method, params, id }, { depth: null });
      switch (method) {
        case "guard_getSignature":
          const safeTxBody = await handleSafeTxSignatureRequest(
            id,
            jsonrpc,
            params
          );
          console.dir(safeTxBody, { depth: null });
          response.status(200).json(safeTxBody);
          return;
        default:
          throw new Error(`unknown method "${method}"`);
      }
    } catch (err) {
      console.error("ERROR", err);
      response.status(400).json({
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

const handleSafeTxSignatureRequest = async (id, jsonrpc, params) => {
  const [{ safeTx, safe }] = params;
  const txHash = calculateSafeTransactionHash(safe, safeTx, 1);
  const signature = await wallet.signMessage(txHash);

  const body = {
    jsonrpc,
    result: {
      safeTx: {
        ...safeTx,
        signatures: ethers.concat([safeTx.signatures, signature]),
      },
      txHash,
    },
    id,
  };
  return body;
};

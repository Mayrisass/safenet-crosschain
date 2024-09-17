async function main() {
  const response = await fetch(
    "http://localhost:4000/rpc",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "paymaster_getUserOpPaymasterAndData",
        params: [
          {
            sender: "0x12A9613e45768f10b19fC9bA24AaE7611c40cEbe",
            nonce: "0x0",
            callData: "0x",
            callGasLimit: "0x20000",
            verificationGasLimit: "0x20000",
            preVerificationGas: "0x20000",
            maxFeePerGas: "0x40000000",
            maxPriorityFeePerGas: "0x40000000",
            paymaster: "0x334C37543e122A9921b47D69BA60d3A39AF91eda",
          },
          {
            token: "0x0bA0E0F4B7A54d4D5628984c95a90592C214F656",
            amount: "0x5f5e100",
            fund: {
              chainSelector: "0x14a34",
              debitor: "0x5dABCEBBECb471dfb7C319539b5c1afcb4894310",
              depositor: "0x62d5dd953B7145D8b006e825873fb00cCEC1e62f",
              token: "0xFf5c6741203768EE6708FBC4785A97E757492EA5",
            },
            chainId: "0xaa36a7",
          },
        ],
        id: 0,
      }),
    },
  );
  const { result: userOp } = await response.json();
  console.log(userOp);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = -1;
});

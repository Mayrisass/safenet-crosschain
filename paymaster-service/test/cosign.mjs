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
        method: "paymaster_cosignSafeTransaction",
        params: [
          "0x12A9613e45768f10b19fC9bA24AaE7611c40cEbe",
          {
            to: "0x334C37543e122A9921b47D69BA60d3A39AF91eda",
            value: "0x0",
            data: "0x",
            operation: 0,
            safeTxGas: "0x0",
            baseGas: "0x0",
            gasPrice: "0x0",
            gasToken: "0x0000000000000000000000000000000000000000",
            refundReceiver: "0x0000000000000000000000000000000000000000",
            nonce: "0x0",
          },
          "0xaa36a7",
        ],
        id: 0,
      }),
    },
  );
  const { result: signature } = await response.json();
  console.log(signature);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = -1;
});

class JsonRpc {
  #url;

  constructor(url) {
    this.#url = url;
  }

  async send(method, params) {
    const response = await fetch(this.#url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        method,
        params,
        id: 0x5afe,
      }),
    });
    const { result, error } = await response.json();
    if (error !== undefined) {
      throw new Error(`JSON RPC error: ${error.message}`);
    }

    return result;
  }
}

export class Paymaster extends JsonRpc {
  cosignTransaction(safe, transaction, chainId) {
    return this.send("paymaster_cosignSafeTransaction", [safe, transaction, chainId]);
  }

  getUserOpPaymasterAndData(userOp, fund) {
    return this.send("paymaster_getUserOpPaymasterAndData", [userOp, fund]);
  }
}

export class Bundler extends JsonRpc {
  sendUserOperation(userOp, entryPoint) {
    return this.send("eth_sendUserOperation", [userOp, entryPoint]);
  }
}

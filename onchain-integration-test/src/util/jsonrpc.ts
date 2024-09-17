export class JsonRpc {
  constructor(public readonly url: string) {
  }

  async send(method: string, params: unknown[]): Promise<any> {
    const response = await fetch(this.url, {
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

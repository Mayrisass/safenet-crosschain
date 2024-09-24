async function send(url: string, method: string, params: unknown[]): Promise<unknown> {
  const response = await fetch(url, {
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
    throw new Error(error.message);
  }

  return result;
}

export { send }

import { useConnect } from "wagmi"
import { Button } from "./ui/button"
import { P } from "./ui/typography"

function ConnectInjected() {
  const { connectors, connect } = useConnect()

  return (
    <div>
      <P>Connect injected wallet</P>

      {connectors.map((connector) => (
        <Button key={connector.uid} onClick={() => connect({ connector })}>
          {connector.name}
        </Button>
      ))}
    </div>
  )
}

export { ConnectInjected }

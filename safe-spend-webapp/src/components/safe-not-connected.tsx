import { P } from "./ui/typography"

function SafeNotConnected() {
  return (
    <div>
      <P>
        The App needs to be launched from the Safe&#123;Wallet&#125; App
        <br />
        Click the link below to get to the Safe App
      </P>
      <a href="https://app.safe.global/" target="_blank">
        Safe&#123;Wallet&#125; App
      </a>
    </div>
  )
}

export { SafeNotConnected }

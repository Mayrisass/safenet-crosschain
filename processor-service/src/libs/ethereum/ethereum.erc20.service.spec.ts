import { EthereumERC20Service } from './ethereum.erc20.service'

describe('Ethereum ERC20', () => {
  describe('encodeERC20Transfer', () => {
    it('should encode an ERC20 transfer into bytescode', () => {
      expect(
        EthereumERC20Service.encodeERC20Transfer({
          recipient: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb',
          amount: 1000n
        })
      ).toBe(
        `0xa9059cbb` +
          `00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab` +
          `00000000000000000000000000000000000000000000000000000000000003e8`
      )
    })
  })

  describe('encodeERC20TransferFrom', () => {
    it('should encode an ERC20 transferFrom into bytescode', () => {
      expect(
        EthereumERC20Service.encodeERC20TransferFrom({
          sender: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb',
          recipient: '0xe126b356879d351A97FC6fb93fcb49A7F0e43675',
          amount: 1000n
        })
      ).toBe(
        `0x23b872dd` +
          `00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab` +
          `000000000000000000000000e126b356879d351a97fc6fb93fcb49a7f0e43675` +
          `00000000000000000000000000000000000000000000000000000000000003e8`
      )
    })
  })
})

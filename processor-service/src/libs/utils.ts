// Fix "JSON.stringify() doesn't know how to serialize a BigInt"
// See https://github.com/GoogleChromeLabs/jsbi/issues/30
;(BigInt.prototype as any).toJSON = function () {
  return this.toString()
}

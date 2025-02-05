export type Maybe<T> = NonNullable<T> | undefined

/**
 * Utility type to omit common TypeORM entity properties from an object recursively
 * @param T The type to omit properties from
 * @param K The extra properties to omit (optional)
 * @returns The type with the specified properties omitted
 */
export type OmitDBKeysRecursively<T, K extends PropertyKey | void = void> = Omit<
  { [P in keyof T]: OmitDistributive<T[P], CommonDBKeys | K> },
  K extends PropertyKey ? CommonDBKeys | K : CommonDBKeys
>
type OmitDistributive<T, K extends PropertyKey | void = void> = T extends Primitive
  ? T
  : T extends object
    ? Id<OmitDBKeysRecursively<T, K>>
    : T
type Id<T> = {} & { [P in keyof T]: T[P] }
type CommonDBKeys = 'id' | 'createdAt' | 'updatedAt'
type Primitive = string | number | boolean | bigint | symbol | null | undefined | Date

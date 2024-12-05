import { z } from 'zod'

import { ZodValidationPipe } from './zod.validation.pipe'

const schema = z
  .object({
    message: z.string().min(3),
    date: z.string().date(),
    likes: z.number().positive()
  })
  .required()

type Schema = z.infer<typeof schema>

const obj: Schema = {
  message: 'my message',
  date: '2024-09-21',
  likes: 10
}

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(schema)

  it('should validate the object"', () => {
    expect(() => pipe.transform(obj)).not.toThrow()
  })
  it('should reject the object for missing propert', () => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { message, ...newobj } = obj
    expect(() => pipe.transform(newobj)).toThrow('Validation failed: message: Required')
  })
  it('should reject the object for invalid message', () => {
    expect(() => pipe.transform({ ...obj, message: 'my' })).toThrow(
      'Validation failed: message: String must contain at least 3 character(s)'
    )
  })
  it('should reject the object for invalid data', () => {
    expect(() => pipe.transform({ ...obj, date: 'invalid' })).toThrow('Validation failed: date: Invalid date')
  })
  it('should reject the object for invalid number', () => {
    expect(() => pipe.transform({ ...obj, likes: -10 })).toThrow(
      'Validation failed: likes: Number must be greater than 0'
    )
  })
})

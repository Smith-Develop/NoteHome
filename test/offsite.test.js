import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { signV4 } from '../server/offsite.js'

// Ejemplo «GET Object» de la documentación de AWS (Signature Version 4).
test('la firma S3 coincide con el ejemplo oficial de AWS', () => {
  const emptyHash = crypto.createHash('sha256').update('').digest('hex')
  const auth = signV4({
    method: 'GET',
    path: '/test.txt',
    headers: {
      host: 'examplebucket.s3.amazonaws.com',
      range: 'bytes=0-9',
      'x-amz-content-sha256': emptyHash,
      'x-amz-date': '20130524T000000Z',
    },
    payloadHash: emptyHash,
    accessKey: 'AKIAIOSFODNN7EXAMPLE',
    secretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    region: 'us-east-1',
    amzDate: '20130524T000000Z',
  })
  assert.match(auth, /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/)
  assert.match(auth, /SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,/)
})

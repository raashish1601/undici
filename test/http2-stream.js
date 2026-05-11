'use strict'

const { tspl } = require('@matteo.collina/tspl')
const { test, after } = require('node:test')
const { createSecureServer, constants } = require('node:http2')
const { once } = require('node:events')

const pem = require('@metcoder95/https-pem')

const { Client } = require('..')

function sleep (ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

test('Should throw informational error on half-closed streams (remote)', async t => {
  t = tspl(t, { plan: 2 })

  const server = createSecureServer(await pem.generate({ opts: { keySize: 2048 } }))

  server.on('stream', (stream, headers) => {
    stream.destroy()
  })

  after(() => server.close())
  await once(server.listen(0), 'listening')

  const client = new Client(`https://localhost:${server.address().port}`, {
    connect: {
      rejectUnauthorized: false
    },
    allowH2: true
  })
  after(() => client.close())

  await t.rejects(client
    .request({
      path: '/',
      method: 'GET'
    }), {
    message: 'HTTP/2: stream half-closed (remote)',
    code: 'UND_ERR_INFO'
  })
  await t.rejects(client
    .request({
      path: '/',
      method: 'GET'
    }), {
    message: 'HTTP/2: stream half-closed (remote)',
    code: 'UND_ERR_INFO'
  })

  await t.completed
})

test('Should reject request when stream closes with internal error code', async t => {
  const planner = tspl(t, { plan: 4 })
  const server = createSecureServer(await pem.generate({ opts: { keySize: 2048 } }))

  server.on('stream', (stream) => {
    stream.close(constants.NGHTTP2_INTERNAL_ERROR)
  })

  after(() => server.close())
  await once(server.listen(0), 'listening')

  const client = new Client(`https://localhost:${server.address().port}`, {
    connect: {
      rejectUnauthorized: false
    },
    allowH2: true
  })
  after(() => client.close())

  const error = await Promise.race([
    client.request({
      path: '/',
      method: 'GET'
    }),
    sleep(1_000).then(() => {
      throw new Error('request timed out')
    })
  ]).then(
    () => {
      throw new Error('request unexpectedly resolved')
    },
    err => err
  )

  planner.ok(error.message !== 'request timed out')
  planner.equal(error.code, 'UND_ERR_INFO')
  planner.match(error.message, /stream error/)
  planner.match(error.message, /code 2/)

  await planner.completed
})

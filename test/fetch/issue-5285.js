/* globals AbortController */

'use strict'

const { setMaxListeners } = require('node:events')
const { createServer } = require('node:http')
const { test } = require('node:test')
const { fetch } = require('../..')

test('reused abort signal does not leak listeners with fetch', async (t) => {
  const server = createServer({ joinDuplicateHeaders: true }, (req, res) => {
    res.end('ok')
  })
  t.after(() => server.close())
  await new Promise((resolve) => server.listen(0, resolve))

  const controller = new AbortController()
  const signal = controller.signal
  const maxWarnings = []
  const onWarning = (warning) => {
    if (warning.name === 'MaxListenersExceededWarning') {
      maxWarnings.push(warning)
    }
  }

  setMaxListeners(1, signal)

  process.on('warning', onWarning)
  try {
    const url = `http://localhost:${server.address().port}`
    for (let i = 0; i < 3; i++) {
      const response = await fetch(url, { signal })
      await response.text()
    }
  } finally {
    process.off('warning', onWarning)
  }

  t.assert.deepStrictEqual(maxWarnings, [])
})

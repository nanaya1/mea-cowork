import { describe, expect, it } from 'vitest'

import { webviewUserAgent } from '../webviewUserAgent'

describe('webviewUserAgent', () => {
  it.each(['MEA Cowork', 'MEACowork', 'meacowork'])('removes %s and a trailing Electron token', (name) => {
    expect(webviewUserAgent(`Mozilla/5.0 ${name}/2.0 Chrome/123 Electron/30`, 'MEA Cowork')).toBe(
      'Mozilla/5.0 Chrome/123'
    )
  })

  it('matches the configured product literally and leaves similar tokens intact', () => {
    expect(webviewUserAgent('A.B+/1.0 OtherA.B+/2 AxB/3 Electron/4 Safari/5', 'A.B+')).toBe(
      'OtherA.B+/2 AxB/3 Safari/5'
    )
  })
})

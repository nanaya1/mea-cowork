import { defineCreator } from './types'

export default defineCreator({
  id: 'xuelang',
  name: '雪浪',
  reasoningFamilies: [
    { pattern: '^mem-1[.-]0$', effort: ['low', 'high', 'max'], toggle: false },
    { pattern: '^mem-1[.-]0-flash$', toggle: true }
  ],
  models: [
    {
      capabilities: [
        'function-call',
        'reasoning',
        'image-recognition',
        'video-recognition',
        'structured-output',
        'file-input'
      ],
      contextWindow: 1_000_000,
      family: 'mem',
      id: 'mem-1-0',
      inputModalities: ['text', 'image', 'video'],
      maxOutputTokens: 131_072,
      name: 'MEM-1.0',
      outputModalities: ['text'],
      reasoning: {
        controls: [{ kind: 'effort', values: ['low', 'high', 'max'] }],
        supportedEfforts: ['low', 'high', 'max']
      }
    },
    {
      capabilities: [
        'function-call',
        'reasoning',
        'image-recognition',
        'video-recognition',
        'structured-output',
        'file-input'
      ],
      contextWindow: 1_000_000,
      family: 'mem',
      id: 'mem-1-0-flash',
      inputModalities: ['text', 'image', 'video'],
      maxOutputTokens: 131_072,
      name: 'MEM-1.0-Flash',
      outputModalities: ['text'],
      reasoning: {
        controls: [
          { kind: 'effort', values: ['none', 'low', 'medium', 'xhigh'] },
          { kind: 'budget', max: 38_912, min: 1_024 }
        ],
        supportedEfforts: ['none', 'low', 'medium', 'xhigh'],
        thinkingTokenLimits: { max: 38_912, min: 1_024 }
      },
      maxInputTokens: 1_000_000
    }
  ]
})

import type { SettingsSearchEntry } from '../settingsSearch/types'

// Indexed rows = statically visible actionable rows (D8): conditional rows
// (custom-proxy inputs, developer client id, context-management and retry
// children behind their master switches) stay out — their anchors may not
// exist on jump.
export const route = '/settings/general'

export const entries: SettingsSearchEntry[] = [
  {
    anchorId: 'display-language',
    titleKey: 'settings.general.interface_language',
    groupKey: 'settings.general.common.sections.display',
    aliases: ['language', '语言']
  },
  {
    anchorId: 'zoom',
    titleKey: 'settings.zoom.title',
    groupKey: 'settings.general.common.sections.display'
  },
  {
    anchorId: 'menu-presentation-mode',
    titleKey: 'settings.general.common.menu.presentation_mode.title',
    groupKey: 'settings.general.common.sections.display'
  },
  {
    anchorId: 'chat-list-position',
    titleKey: 'settings.display.list_position.chat',
    groupKey: 'settings.general.common.sections.display',
    aliases: ['sidebar', '侧边栏']
  },
  {
    anchorId: 'work-list-position',
    titleKey: 'settings.display.list_position.work',
    groupKey: 'settings.general.common.sections.display'
  },
  {
    anchorId: 'font-global',
    titleKey: 'settings.display.font.global',
    groupKey: 'settings.display.font.title'
  },
  {
    anchorId: 'font-code',
    titleKey: 'settings.display.font.code',
    groupKey: 'settings.display.font.title'
  },
  {
    anchorId: 'send-shortcuts',
    titleKey: 'settings.messages.input.send_shortcuts',
    groupKey: 'settings.messages.input.title'
  },
  {
    anchorId: 'newline-shortcuts',
    titleKey: 'settings.messages.input.newline_shortcuts',
    groupKey: 'settings.messages.input.title'
  },
  {
    anchorId: 'steer-shortcuts',
    titleKey: 'settings.messages.input.steer_shortcuts',
    groupKey: 'settings.messages.input.title'
  },
  {
    anchorId: 'spell-check',
    titleKey: 'settings.general.spell_check.label',
    groupKey: 'settings.messages.input.title'
  },
  {
    anchorId: 'show-estimated-tokens',
    titleKey: 'settings.messages.input.show_estimated_tokens',
    groupKey: 'settings.messages.input.title'
  },
  {
    anchorId: 'markdown-rendering-input-message',
    titleKey: 'settings.messages.markdown_rendering_input_message',
    groupKey: 'settings.messages.input.title'
  },
  {
    anchorId: 'confirm-delete-message',
    titleKey: 'settings.messages.input.confirm_delete_message',
    groupKey: 'settings.messages.input.title'
  },
  {
    anchorId: 'wide-mode',
    titleKey: 'settings.messages.wide_mode',
    groupKey: 'settings.messages.title'
  },
  {
    anchorId: 'use-serif-font',
    titleKey: 'settings.messages.use_serif_font',
    groupKey: 'settings.messages.title',
    aliases: ['serif', 'serif font', 'message font', '字体', '衬线']
  },
  {
    anchorId: 'thought-auto-collapse',
    titleKey: 'chat.settings.thought_auto_collapse.label',
    groupKey: 'settings.messages.title',
    aliases: ['thinking', '思维链']
  },
  {
    anchorId: 'user-message-default-expanded',
    titleKey: 'settings.messages.user_content.default_expanded.label',
    descriptionKey: 'settings.messages.user_content.default_expanded.hint',
    groupKey: 'settings.messages.title'
  },
  {
    anchorId: 'scroll-to-bottom-on-send',
    titleKey: 'settings.messages.scroll_to_bottom_on_send.label',
    descriptionKey: 'settings.messages.scroll_to_bottom_on_send.hint',
    groupKey: 'settings.messages.title'
  },
  {
    anchorId: 'show-message-outline',
    titleKey: 'settings.messages.show_message_outline',
    groupKey: 'settings.messages.title'
  },
  {
    anchorId: 'message-style',
    titleKey: 'message.message.style.label',
    groupKey: 'settings.messages.title',
    aliases: ['bubble', 'bubble mode', 'message style', 'conversation bubbles', '气泡', '气泡样式', '对话样式']
  },
  {
    anchorId: 'multi-model-style',
    titleKey: 'message.message.multi_model_style.label',
    groupKey: 'settings.messages.title'
  },
  {
    anchorId: 'message-navigation',
    titleKey: 'settings.messages.navigation.label',
    groupKey: 'settings.messages.title'
  },
  {
    anchorId: 'message-font-size',
    titleKey: 'settings.font_size.title',
    groupKey: 'settings.messages.title'
  },
  {
    anchorId: 'launch-onboot',
    titleKey: 'settings.launch.onboot',
    groupKey: 'settings.general.sections.startup',
    aliases: ['auto start', '开机自启', '开机启动', '自启动']
  },
  {
    anchorId: 'launch-totray',
    titleKey: 'settings.launch.totray',
    groupKey: 'settings.general.sections.startup'
  },
  {
    anchorId: 'tray-show',
    titleKey: 'settings.tray.show',
    groupKey: 'settings.general.sections.startup'
  },
  {
    anchorId: 'tray-onclose',
    titleKey: 'settings.tray.onclose',
    groupKey: 'settings.general.sections.startup'
  },
  {
    anchorId: 'prevent-sleep-when-busy',
    titleKey: 'settings.power.prevent_sleep_when_busy',
    groupKey: 'settings.general.sections.runtime'
  },
  {
    anchorId: 'proxy-mode',
    titleKey: 'settings.proxy.mode.title',
    groupKey: 'settings.general.sections.network',
    aliases: ['proxy', '代理']
  },
  {
    anchorId: 'allow-private-network',
    titleKey: 'settings.fetch.allow_private_network',
    groupKey: 'settings.general.sections.network'
  },
  {
    anchorId: 'hardware-acceleration',
    titleKey: 'settings.hardware_acceleration.title',
    groupKey: 'settings.general.sections.runtime',
    aliases: ['gpu']
  },
  {
    anchorId: 'commit-attribution',
    titleKey: 'settings.general.commit_attribution.title',
    groupKey: 'settings.general.sections.agent',
    descriptionKey: 'settings.general.commit_attribution.description',
    aliases: ['attribution', 'Co-Authored-By', 'Claude Code', '署名', '共同作者']
  },
  {
    anchorId: 'enable-developer-mode',
    titleKey: 'settings.developer.enable_developer_mode',
    groupKey: 'settings.general.sections.developer'
  },
  {
    anchorId: 'debug-tools',
    titleKey: 'settings.about.debug.title',
    groupKey: 'settings.general.sections.developer'
  },
  {
    anchorId: 'context-max-messages',
    titleKey: 'settings.models.context_management.max_messages',
    groupKey: 'settings.models.context_management.title',
    aliases: ['context count', '上下文数量']
  },
  {
    anchorId: 'context-enabled',
    titleKey: 'settings.models.context_management.enabled',
    groupKey: 'settings.models.context_management.title'
  },
  {
    anchorId: 'agent-language',
    titleKey: 'settings.agent.language.label',
    groupKey: 'settings.general.sections.agent',
    descriptionKey: 'settings.agent.language.description',
    aliases: ['language', 'agent language', 'reply language']
  },
  {
    anchorId: 'retry-enabled',
    titleKey: 'settings.general.retry.enabled',
    groupKey: 'settings.general.sections.retry',
    descriptionKey: 'settings.models.retry.description',
    aliases: ['retry', '重试']
  },
  ...([
    {
      anchorId: 'system-center',
      titleKey: 'notification.center.system',
      groupKey: 'settings.notification.center'
    },
    {
      anchorId: 'usage-center',
      titleKey: 'notification.center.usage',
      groupKey: 'settings.notification.center'
    },
    {
      anchorId: 'completion-sound',
      titleKey: 'settings.notification.completion_sound',
      groupKey: 'settings.notification.center'
    },
    {
      anchorId: 'daily-budget',
      titleKey: 'settings.notification.daily_budget',
      groupKey: 'settings.notification.center'
    },
    {
      anchorId: 'daily-threshold',
      titleKey: 'settings.notification.daily_threshold',
      groupKey: 'settings.notification.center'
    },
    {
      anchorId: 'system-popups',
      titleKey: 'settings.notification.system_popups',
      groupKey: 'settings.notification.popups'
    },
    {
      anchorId: 'usage-popups',
      titleKey: 'settings.notification.usage_popups',
      groupKey: 'settings.notification.popups'
    },
    {
      anchorId: 'assistant-notification',
      titleKey: 'settings.notification.assistant',
      groupKey: 'settings.notification.title'
    },
    {
      anchorId: 'backup-notification',
      titleKey: 'settings.notification.backup',
      groupKey: 'settings.notification.title'
    },
    {
      anchorId: 'knowledge-embed-notification',
      titleKey: 'settings.notification.knowledge_embed',
      groupKey: 'settings.notification.title'
    },
    {
      anchorId: 'update-notification',
      titleKey: 'settings.notification.update',
      groupKey: 'settings.notification.title'
    },
    {
      anchorId: 'microphone',
      titleKey: 'settings.voice.microphone.label',
      groupKey: 'settings.voice.recognition.title',
      aliases: ['microphone', '麦克风']
    },
    {
      anchorId: 'recognition-model',
      titleKey: 'settings.voice.recognition.model',
      groupKey: 'settings.voice.recognition.title',
      aliases: ['ASR', 'speech to text', '语音识别', '语音转文字']
    },
    {
      anchorId: 'recognition-language',
      titleKey: 'settings.voice.recognition.language',
      groupKey: 'settings.voice.recognition.title'
    },
    {
      anchorId: 'recognition-status',
      titleKey: 'settings.voice.status.label',
      groupKey: 'settings.voice.recognition.title'
    },
    {
      anchorId: 'dictation-mouse-hold',
      titleKey: 'settings.voice.mouse_hold.label',
      descriptionKey: 'settings.voice.mouse_hold.description',
      groupKey: 'settings.voice.recognition.title',
      aliases: ['mouse hold', 'long press', '长按鼠标', '鼠标听写']
    },
    {
      anchorId: 'dictation-hold',
      titleKey: 'settings.voice.shortcuts.hold.label',
      groupKey: 'settings.voice.recognition.title',
      aliases: ['hold to dictate', '按住听写', 'Alt']
    },
    {
      anchorId: 'dictation-toggle',
      titleKey: 'settings.voice.shortcuts.toggle.label',
      groupKey: 'settings.voice.recognition.title',
      aliases: ['toggle dictation', '切换听写', 'Ctrl Alt']
    },
    {
      anchorId: 'speech-model',
      titleKey: 'settings.voice.speech.model',
      groupKey: 'settings.voice.speech.title',
      aliases: ['TTS', 'text to speech', '语音合成', '文字转语音']
    },
    {
      anchorId: 'speech-voice',
      titleKey: 'settings.voice.speech.voice',
      groupKey: 'settings.voice.speech.title'
    },
    {
      anchorId: 'speech-language',
      titleKey: 'settings.voice.speech.language',
      groupKey: 'settings.voice.speech.title'
    },
    {
      anchorId: 'speech-speed',
      titleKey: 'settings.voice.speech.speed',
      groupKey: 'settings.voice.speech.title'
    },
    {
      anchorId: 'speech-status',
      titleKey: 'settings.voice.status.label',
      groupKey: 'settings.voice.speech.title'
    },
    {
      anchorId: 'speech-test',
      titleKey: 'settings.voice.action.play_preview',
      groupKey: 'settings.voice.speech.title'
    },
    {
      anchorId: 'auto-read',
      titleKey: 'settings.voice.auto_read.label',
      descriptionKey: 'settings.voice.auto_read.description'
    }
  ] as SettingsSearchEntry[])
]

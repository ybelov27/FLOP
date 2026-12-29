import { chromium, webkit } from 'playwright-core'

export const isWebkit = process.env.FLOP_BROWSER === 'webkit'
export const launch = () =>
  isWebkit
    ? webkit.launch({ headless: true })
    : chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] })

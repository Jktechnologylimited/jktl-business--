import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import * as pricing from '../src/lib/website-pricing.ts';
import { createElement } from 'react';
import { load } from './fixtures/lifecycle-db.mjs';
import { resolveProductCapabilities, DEFAULT_PRODUCT_CAPABILITIES } from '../src/lib/product-capability-model.ts';

const disabled = { ...DEFAULT_PRODUCT_CAPABILITIES };
const all = { aiChatbot: true, aiAssistant: true, whatsappClickToChat: true, whatsappAutomation: true, whatsappAi: true };

test('paid AI and automation fail closed, click-to-chat works independently, and invalid public flags cannot enable server features', () => {
  assert.deepEqual(resolveProductCapabilities({}), disabled);
  for (const invalid of ['1', 'yes', '', 'on', 'false', 'TRUEISH']) {
    assert.equal(resolveProductCapabilities({ ENABLE_AI_ASSISTANT: invalid }).aiAssistant, false);
  }
  assert.deepEqual(resolveProductCapabilities({ NEXT_PUBLIC_ENABLE_AI_CHATBOT: 'true', NEXT_PUBLIC_ENABLE_AI_ASSISTANT: 'true' }), disabled);
  assert.equal(resolveProductCapabilities({ ENABLE_WHATSAPP_CLICK_TO_CHAT: 'false' }).whatsappClickToChat, false);
  assert.equal(resolveProductCapabilities({ ENABLE_AI_CHATBOT: 'true', ENABLE_WHATSAPP_AI: 'true' }).whatsappAi, false);
  assert.equal(resolveProductCapabilities({ ENABLE_WHATSAPP_AUTOMATION: 'true', ENABLE_WHATSAPP_AI: 'true' }).whatsappAi, false);
  assert.deepEqual(resolveProductCapabilities({ ENABLE_AI_CHATBOT: ' TRUE ', ENABLE_AI_ASSISTANT: 'true', ENABLE_WHATSAPP_AUTOMATION: 'true', ENABLE_WHATSAPP_AI: 'true' }), all);
});

test('the server capability accessor reads current server configuration and rejects disabled product operations', () => {
  let env = {};
  const capabilityModule = load('src/lib/product-capabilities.ts', { 'server-only': {}, './product-capability-model': { resolveProductCapabilities: () => resolveProductCapabilities(env) } });
  assert.deepEqual(capabilityModule.productCapabilities(), disabled);
  assert.throws(() => capabilityModule.requireProductCapability('aiChatbot'), /CHATBOT_DISABLED/);
  assert.throws(() => capabilityModule.requireProductCapability('aiAssistant'), /FEATURE_DISABLED/);
  env = { ENABLE_AI_CHATBOT: 'true' };
  assert.doesNotThrow(() => capabilityModule.requireProductCapability('aiChatbot'));
  assert.throws(() => capabilityModule.requireProductCapability('aiAssistant'), /FEATURE_DISABLED/);
});

test('completion and streaming transports make zero external requests when disabled, including direct calls and configured keys', async () => {
  let flags = disabled, calls = 0;
  const provider = load('src/lib/deepseek.ts', { 'server-only': {}, './product-capabilities': { productCapabilities: () => flags } });
  const oldFetch = globalThis.fetch, oldKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = 'isolated-not-a-real-key';
  globalThis.fetch = async () => { calls++; throw Error('Must not make paid provider calls'); };
  try {
    assert.equal(provider.isDeepSeekConfigured(), false);
    assert.equal(provider.isDeepSeekConfigured('aiChatbot'), false);
    assert.deepEqual(await provider.chatComplete({ messages: [] }), { ok: false, error: 'AI_FEATURE_DISABLED', retryable: false });
    assert.deepEqual(await provider.chatComplete({ capability: 'aiChatbot', messages: [] }), { ok: false, error: 'AI_FEATURE_DISABLED', retryable: false });
    await assert.rejects(async () => { for await (const event of provider.chatStream({ messages: [], model: 'fixture', maxTokens: 16 })) void event; }, /CHATBOT_DISABLED/);
    flags = { ...disabled, aiChatbot: true };
    assert.equal(provider.isDeepSeekConfigured('aiChatbot'), true);
    assert.equal(provider.isDeepSeekConfigured(), false);
    await provider.chatComplete({ messages: [] });
    assert.equal(calls, 0, 'enabling chatbot must not enable assistant/content-generation spend');
    globalThis.fetch = async () => { calls++; return Response.json({ choices: [{ message: { content: 'Fixture reply' } }], usage: { prompt_tokens: 3, completion_tokens: 2 } }); };
    assert.equal((await provider.chatComplete({ capability: 'aiChatbot', messages: [] })).ok, true);
    assert.equal(calls, 1);
    flags = disabled;
    await provider.chatComplete({ capability: 'aiChatbot', messages: [] });
    assert.equal(calls, 1, 'a runtime pause stops further paid calls');
  } finally {
    globalThis.fetch = oldFetch;
    if (oldKey === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = oldKey;
  }
});

test('disabled public chatbot operations reject before session, tenant data, provider, or notification work', async () => {
  let reads = 0;
  const api = load('src/lib/chatbot/public.ts', {
    'server-only': {}, 'next/server': { after: () => { throw Error('No background notifications'); } },
    '@/lib/product-capabilities': { requireProductCapability: () => { throw Error('CHATBOT_DISABLED'); } },
    './store': new Proxy({}, { get: () => () => { reads++; throw Error('Must not read tenant data'); } }),
    './model': {}, '@/lib/deepseek': {}, './engine': {},
  });
  for (const fn of ['startSession', 'messages', 'sendMessage', 'lead', 'embedTicket']) {
    await assert.rejects(() => api[fn](new Request('https://business.jktl.com.ng/api/chatbots/send', { method: 'POST', body: '{}' }), 'fixture'), /CHATBOT_DISABLED/);
  }
  const response = api.failure(Error('CHATBOT_DISABLED'));
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(reads, 0);
});

test('disabled public site assistant returns no widget configuration without reading business or chatbot data', async () => {
  let reads = 0;
  const assistant = load('src/lib/public-site-assistant.ts', {
    '@/lib/product-capabilities': { productCapabilities: () => disabled },
    '@/lib/chatbot/model': {}, '@/lib/chatbot/store': { query: () => { reads++; } },
    '@/lib/db/receptionist': { getConfig: () => { reads++; } },
    '@/lib/ai/industry-packs': {}, '@/lib/ai/prompt': {},
  });
  assert.deepEqual(await assistant.publicSiteAssistant({ organizationId: 'fixture' }), { enabled: false, packLabel: '', greeting: '' });
  assert.equal(reads, 0);
});

test('disabled legacy receptionist endpoint returns no-store 404 before processing caller data', async () => {
  const route = load('src/app/api/ai/chat/route.ts', {
    '@/lib/product-capabilities': { productCapabilities: () => disabled },
    '@/lib/ai/availability': {}, '@/lib/ai/engine': {}, '@/lib/ai/missed-call': {},
    '@/lib/ai/industry-packs': {}, '@/lib/db/receptionist': {}, '@/lib/db/organizations': {}, '@/lib/db/public': {},
  });
  const response = await route.POST(new Request('https://business.jktl.com.ng/api/ai/chat', { method: 'POST', body: '{}' }));
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('catalogue help and website preview chat do not render a disabled AI entry point', () => {
  const common = { '@/components/features/product-capabilities': { useProductCapabilities: () => disabled } };
  const help = load('src/components/template-help/PublicTemplateHelp.tsx', {
    ...common, 'next/navigation': { usePathname: () => '/templates' }, 'next/dynamic': () => () => null,
  });
  assert.equal(renderToStaticMarkup(help.PublicTemplateHelp()), '');
  const preview = load('src/components/templates/TemplatePreviewChat.tsx', {
    ...common, '@/components/public-site/chat-widget': {}, '@/lib/contact': {},
  });
  assert.equal(renderToStaticMarkup(preview.TemplatePreviewChat({ document: {} })), '');
});

test('the retained WhatsApp transport cannot fall through to paid SMS or send from an unverified connection', async () => {
  let flags = disabled, calls = 0;
  const transport = load('src/lib/twilio.ts', {
    'server-only': {}, '@/lib/product-capabilities': { productCapabilities: () => flags },
    '@/lib/ai/sms': {}, '@/lib/twilio-payload': {}, '@/lib/phone': {},
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; throw Error('No provider request is authorized'); };
  try {
    const input = { to: '+2348031234567', sms: 'Fixture only' };
    assert.equal((await transport.sendWhatsApp(input)).error, 'WHATSAPP_AUTOMATION_DISABLED');
    flags = all;
    assert.equal((await transport.sendWhatsApp(input)).error, 'WHATSAPP_CONNECTION_NOT_VERIFIED');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('pricing hides paused AI and retired blank choices while keeping the five existing plans and prices', () => {
  let flags = disabled;
  const { WebsitePricing } = load('src/components/pricing/WebsitePricing.tsx', {
    react: { useState: initial => [typeof initial === 'boolean' ? true : initial, () => {}] },
    '@/components/features/product-capabilities': { useProductCapabilities: () => flags },
    '@/components/i18n/LanguageProvider': { T: ({ children }) => children, useLanguage: () => ({ t: text => text }) },
    'next/link': { __esModule: true, default: ({ children, ...props }) => createElement('a', props, children) },
    '@/lib/website-pricing': pricing,
    './WebsitePricing.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) },
  });
  const snapshot = JSON.stringify(pricing.WEBSITE_PLANS);
  const paused = renderToStaticMarkup(createElement(WebsitePricing));
  assert.doesNotMatch(paused, /AI products|Limited chatbot|Is AI usage unlimited|blank canvases|\+ blanks/i);
  for (const plan of pricing.WEBSITE_PLANS) assert.ok(paused.includes(plan.name));
  assert.ok(paused.includes('290,000'));
  flags = all;
  assert.match(renderToStaticMarkup(createElement(WebsitePricing)), /AI products/);
  assert.equal(JSON.stringify(pricing.WEBSITE_PLANS), snapshot);
});

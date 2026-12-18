export interface Config {
  nodeEnv: string; botName: string; version: string; mode: 'PUBLIC' | 'PRIVATE'; prefix: string;
  owners: string[]; port: number; publicUrl: string; databaseUrl: string; directUrl: string; btgNgnRate: number;
  ai: { enabled: boolean; autoReply: boolean; groupMentions: boolean; timeoutMs: number; maxTokens: number;
    providers: { name: string; key: string; model: string }[] };
  sessionSecret: string; qrKey: string; ownerKey: string; botEnabled: boolean; pairingNumber: string; supportUrl: string; channelUrl: string;
}
const bool = (v: any, d: boolean) => v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(String(v));
const digits = (s: string) => s.replace(/\D/g, '');
export function loadConfig(e: Record<string, string | undefined> = process.env): Config {
  const owners = [e.OWNER_NUMBER || '', ...(e.OWNERS || '').split(',')].map(s => digits(s.trim())).filter(Boolean);
  return {
    nodeEnv: e.NODE_ENV || 'development', botName: e.BOT_NAME || 'Madoka', version: e.BOT_VERSION || '32.0.0',
    mode: (e.BOT_MODE || 'PUBLIC').toUpperCase() === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC', prefix: e.PREFIX || '.',
    owners: [...new Set(owners)], port: Number(e.PORT || 3000), publicUrl: e.PUBLIC_URL || e.RENDER_EXTERNAL_URL || '',
    databaseUrl: e.DATABASE_URL || '', directUrl: e.DIRECT_URL || '', btgNgnRate: Number(e.BTG_NGN_RATE || 18),
    ai: {
      enabled: bool(e.AI_ENABLED, true), autoReply: bool(e.AI_AUTO_REPLY, true), groupMentions: bool(e.AI_GROUP_MENTIONS, true),
      timeoutMs: Number(e.AI_TIMEOUT_MS || 18000), maxTokens: Number(e.AI_MAX_TOKENS || 220),
      providers: [
        { name: 'openrouter', key: e.OPENROUTER_API_KEY || '', model: e.OPENROUTER_MODEL || 'deepseek/deepseek-chat-v3.1:free' },
        { name: 'openai', key: e.OPENAI_API_KEY || '', model: e.OPENAI_MODEL || 'gpt-4o-mini' },
        { name: 'groq', key: e.GROQ_API_KEY || '', model: e.GROQ_MODEL || 'llama-3.3-70b-versatile' },
        { name: 'gemini', key: e.GEMINI_API_KEY || '', model: e.GEMINI_MODEL || 'gemini-2.0-flash' },
      ],
    },
    sessionSecret: e.SESSION_SECRET || '', qrKey: e.QR_KEY || '', ownerKey: e.OWNER_KEY || '', botEnabled: bool(e.BOT_ENABLED, true),
    pairingNumber: digits(e.PAIRING_NUMBER || ''), supportUrl: e.SUPPORT_URL || '', channelUrl: e.CHANNEL_URL || '',
  };
}

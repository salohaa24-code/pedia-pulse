// Test-only Gemini stand-in. Loaded only when NODE_ENV=test and GEMINI_MOCK=1.
export function mockResponse(parts, schema) {
  const props = schema && schema.properties ? Object.keys(schema.properties) : [];
  if (props.includes('nail')) {
    const text = parts.map((p) => p.text || '').join(' ');
    const bad = /palm/.test(text) && process.env.MOCK_BAD_SITE === 'palm';
    const good = { siteMatch: true, usable: true, quality: 85, issues: [], pallor: 'mild', pallorScore: 40, tip: 'الصورة كويسة' };
    return {
      nail: good,
      palm: bad ? { siteMatch: false, usable: false, quality: 20, issues: ['wrong_site'], pallor: 'unclear', pallorScore: 50, tip: 'صوّر كف إيدك مفتوح' } : good,
      eyelid: good,
    };
  }
  if (props.includes('summary')) return { summary: 'ملخص تجريبي للاختبار.', tips: ['كُل خضار ورقي'] };
  if (props.includes('pong')) return { pong: true };
  return {};
}

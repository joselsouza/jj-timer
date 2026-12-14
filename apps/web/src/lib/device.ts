// Nome do aparelho para a TV mostrar "Conectado a …". O navegador não informa o
// nome que o dono deu ao celular, só o modelo: no Chrome do Android ele vem pelas
// Client Hints (o User-Agent traz só "K"); no iPhone, só "iPhone".

interface UAData {
  getHighEntropyValues?(hints: string[]): Promise<{ model?: string; platform?: string }>;
}

function fromUserAgent(ua: string): string {
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  const android = ua.match(/Android [\d.]+; (?:[a-z]{2}[-_][a-z]{2}; )?([^;)]+?)(?: Build\/[^;)]*)?[;)]/i);
  if (android) return androidModel(android[1].trim());
  if (/Android/.test(ua)) return 'Celular Android';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Computador Windows';
  if (/CrOS/.test(ua)) return 'Chromebook';
  if (/Linux/.test(ua)) return 'Computador Linux';
  return 'Celular';
}

function androidModel(model: string): string {
  if (!model || model === 'K' || /^wv$/i.test(model)) return 'Celular Android';
  if (/^SM-/i.test(model)) return `Samsung ${model.toUpperCase()}`;
  return model;
}

let cached: Promise<string> | null = null;

/** Modelo do aparelho, ex.: "iPhone", "Pixel 7", "Samsung SM-S911B", "moto g54 5G". */
export function deviceName(): Promise<string> {
  cached ??= (async () => {
    const base = fromUserAgent(navigator.userAgent);
    const uaData = (navigator as unknown as { userAgentData?: UAData }).userAgentData;
    if (base === 'Celular Android' && uaData?.getHighEntropyValues) {
      try {
        const { model } = await uaData.getHighEntropyValues(['model']);
        if (model) return androidModel(model);
      } catch {
        /* sem Client Hints: fica o genérico */
      }
    }
    return base;
  })();
  return cached;
}

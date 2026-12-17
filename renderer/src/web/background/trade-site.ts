// Searches are shared by every trade site, so a Portuguese game opens the Brazilian one.
export function tradeSiteUrl(url: string, gameLang: 'en' | 'pt'): string {
  return gameLang === 'pt' ? url.replace(/^https:\/\/www\.pathofexile\.com\/trade2\//, 'https://br.pathofexile.com/trade2/') : url;
}
